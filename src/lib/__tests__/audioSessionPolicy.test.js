import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acquireCaptureSession,
  getAudioSessionState,
  isCaptureSessionHeld,
  resetAudioSessionPolicyForTests,
  setPlaybackIntent,
} from '../audioSessionPolicy';

describe('audioSessionPolicy', () => {
  let originalAudioSessionDescriptor;
  let originalCapacitor;

  beforeEach(() => {
    originalAudioSessionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'audioSession');
    originalCapacitor = window.Capacitor;
    delete window.Capacitor;
    Object.defineProperty(navigator, 'audioSession', {
      value: { type: 'auto', state: 'inactive' },
      writable: true,
      configurable: true,
    });
    resetAudioSessionPolicyForTests();
  });

  afterEach(() => {
    resetAudioSessionPolicyForTests();
    if (originalAudioSessionDescriptor) {
      Object.defineProperty(navigator, 'audioSession', originalAudioSessionDescriptor);
    } else {
      delete navigator.audioSession;
    }
    if (originalCapacitor === undefined) {
      delete window.Capacitor;
    } else {
      window.Capacitor = originalCapacitor;
    }
  });

  it('switches navigator.audioSession.type between playback and auto with playback intent', () => {
    expect(navigator.audioSession.type).toBe('auto');

    setPlaybackIntent(true);
    expect(navigator.audioSession.type).toBe('playback');
    expect(getAudioSessionState()).toMatchObject({
      playbackIntent: true,
      captureHolds: 0,
      desiredType: 'playback',
      currentType: 'playback',
    });

    setPlaybackIntent(false);
    expect(navigator.audioSession.type).toBe('auto');
    expect(getAudioSessionState().desiredType).toBe('auto');
  });

  it('forces auto while any capture hold is active and restores playback on release', () => {
    setPlaybackIntent(true);
    expect(navigator.audioSession.type).toBe('playback');

    const releaseFirst = acquireCaptureSession();
    expect(isCaptureSessionHeld()).toBe(true);
    expect(navigator.audioSession.type).toBe('auto');

    const releaseSecond = acquireCaptureSession();
    expect(getAudioSessionState().captureHolds).toBe(2);

    // Calling release twice is safe and idempotent.
    releaseFirst();
    releaseFirst();
    expect(isCaptureSessionHeld()).toBe(true);
    expect(getAudioSessionState().captureHolds).toBe(1);
    expect(navigator.audioSession.type).toBe('auto');

    releaseSecond();
    expect(isCaptureSessionHeld()).toBe(false);
    expect(navigator.audioSession.type).toBe('playback');
  });

  it('does nothing when navigator.audioSession is unavailable', () => {
    delete navigator.audioSession;

    expect(() => setPlaybackIntent(true)).not.toThrow();
    const release = acquireCaptureSession();
    expect(isCaptureSessionHeld()).toBe(true);
    expect(() => release()).not.toThrow();
    expect(isCaptureSessionHeld()).toBe(false);
  });

  it('does not touch navigator.audioSession on native Capacitor platforms', () => {
    window.Capacitor = { isNativePlatform: () => true };
    const setter = vi.fn();
    Object.defineProperty(navigator, 'audioSession', {
      value: {
        get type() { return 'auto'; },
        set type(value) { setter(value); },
      },
      configurable: true,
    });

    setPlaybackIntent(true);
    const release = acquireCaptureSession();
    release();

    expect(setter).not.toHaveBeenCalled();
  });

  it('swallows errors thrown by a read-only or rejecting audioSession.type setter', () => {
    Object.defineProperty(navigator, 'audioSession', {
      value: {
        get type() { return 'auto'; },
        set type(_value) {
          throw new TypeError('read-only');
        },
      },
      configurable: true,
    });

    expect(() => setPlaybackIntent(true)).not.toThrow();
    const release = acquireCaptureSession();
    expect(() => release()).not.toThrow();
  });
});
