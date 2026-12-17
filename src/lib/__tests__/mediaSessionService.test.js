import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMediaSession,
  isMediaSessionSupported,
  setMediaSessionPlaybackState,
  setupMediaSession,
  unlockAudioSession,
  updateMediaSessionMetadata,
  updateMediaSessionPositionState,
} from '../mediaSessionService';
import { resetAudioSessionPolicyForTests } from '../audioSessionPolicy';

describe('MediaSession API & Mobile Background Audio Service', () => {
  let mockMediaSession;
  let mockActionHandlers;
  let originalAudioSessionDescriptor;

  beforeEach(() => {
    vi.restoreAllMocks();
    originalAudioSessionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'audioSession');
    Object.defineProperty(navigator, 'audioSession', {
      value: { type: 'auto', state: 'inactive' },
      writable: true,
      configurable: true,
    });
    resetAudioSessionPolicyForTests();
    mockActionHandlers = {};
    mockMediaSession = {
      metadata: null,
      playbackState: 'none',
      setActionHandler: vi.fn((action, handler) => {
        mockActionHandlers[action] = handler;
      }),
      setPositionState: vi.fn(),
    };

    Object.defineProperty(navigator, 'mediaSession', {
      value: mockMediaSession,
      writable: true,
      configurable: true,
    });

    globalThis.MediaMetadata = class MockMediaMetadata {
      constructor(init) {
        Object.assign(this, init);
      }
    };
  });

  afterEach(() => {
    clearMediaSession();
    resetAudioSessionPolicyForTests();
    if (originalAudioSessionDescriptor) {
      Object.defineProperty(navigator, 'audioSession', originalAudioSessionDescriptor);
    } else {
      delete navigator.audioSession;
    }
  });

  it('detects mediaSession support', () => {
    expect(isMediaSessionSupported()).toBe(true);
  });

  it('registers all standard mediaSession action handlers and invokes callbacks', () => {
    const onPlay = vi.fn();
    const onPause = vi.fn();
    const onStop = vi.fn();
    const onSeekTo = vi.fn();
    const onSeekBy = vi.fn();
    const onPrevious = vi.fn();
    const onNext = vi.fn();

    const cleanup = setupMediaSession({
      onPlay,
      onPause,
      onStop,
      onSeekTo,
      onSeekBy,
      onPrevious,
      onNext,
    });

    expect(mockMediaSession.setActionHandler).toHaveBeenCalledWith('play', expect.any(Function));
    expect(mockMediaSession.setActionHandler).toHaveBeenCalledWith('pause', expect.any(Function));
    expect(mockMediaSession.setActionHandler).toHaveBeenCalledWith('seekto', expect.any(Function));

    // Test invoking handlers
    mockActionHandlers.play();
    expect(onPlay).toHaveBeenCalled();

    mockActionHandlers.pause();
    expect(onPause).toHaveBeenCalled();

    mockActionHandlers.stop();
    expect(onStop).toHaveBeenCalled();

    mockActionHandlers.seekto({ seekTime: 42.5 });
    expect(onSeekTo).toHaveBeenCalledWith(42.5);

    mockActionHandlers.seekforward({ seekOffset: 10 });
    expect(onSeekBy).toHaveBeenCalledWith(10);

    mockActionHandlers.seekbackward({ seekOffset: 5 });
    expect(onSeekBy).toHaveBeenCalledWith(-5);

    mockActionHandlers.previoustrack();
    expect(onPrevious).toHaveBeenCalled();

    mockActionHandlers.nexttrack();
    expect(onNext).toHaveBeenCalled();

    cleanup();
    expect(mockMediaSession.setActionHandler).toHaveBeenCalledWith('play', null);
  });

  it('explicitly disables seekbackward and seekforward when onSeekBy is omitted', () => {
    setupMediaSession({
      onPlay: vi.fn(),
      onPause: vi.fn(),
    });

    expect(mockMediaSession.setActionHandler).toHaveBeenCalledWith('seekbackward', null);
    expect(mockMediaSession.setActionHandler).toHaveBeenCalledWith('seekforward', null);
  });

  it('updates metadata with track title, artist, album, and artwork', () => {
    updateMediaSessionMetadata({
      title: 'Amazing Grace',
      artist: 'Choir Tenors',
      album: 'Rehearsal Set 1',
    });

    expect(mockMediaSession.metadata).toBeDefined();
    expect(mockMediaSession.metadata.title).toBe('Amazing Grace');
    expect(mockMediaSession.metadata.artist).toBe('Choir Tenors');
    expect(mockMediaSession.metadata.album).toBe('Rehearsal Set 1');
    expect(mockMediaSession.metadata.artwork).toHaveLength(6);
  });

  it('updates playback state and manages keep-alive element', () => {
    setMediaSessionPlaybackState(true);
    expect(mockMediaSession.playbackState).toBe('playing');

    setMediaSessionPlaybackState(false);
    expect(mockMediaSession.playbackState).toBe('paused');
  });

  it('updates mediaSession position state', () => {
    updateMediaSessionPositionState({
      durationSec: 180,
      positionSec: 45,
      playbackRate: 1.25,
    });

    expect(mockMediaSession.setPositionState).toHaveBeenCalledWith({
      duration: 180,
      position: 45,
      playbackRate: 1.25,
    });
  });

  it('clears mediaSession state and resets keepAlive on clearMediaSession', () => {
    setMediaSessionPlaybackState(true);
    clearMediaSession();

    expect(mockMediaSession.playbackState).toBe('none');
    expect(mockMediaSession.metadata).toBeNull();
  });

  it('safely attempts unlockAudioSession without throwing', () => {
    expect(() => unlockAudioSession()).not.toThrow();
  });

  it('does not activate media session on initial pause state before any playback', () => {
    clearMediaSession();
    expect(mockMediaSession.playbackState).toBe('none');

    // App mount calls setMediaSessionPlaybackState(false)
    setMediaSessionPlaybackState(false);
    // Should remain none (not paused, no media brick)
    expect(mockMediaSession.playbackState).toBe('none');
  });

  it('keeps media session paused for 10 minutes then automatically dismisses', () => {
    vi.useFakeTimers();
    clearMediaSession();

    // Start playback
    setMediaSessionPlaybackState(true);
    expect(mockMediaSession.playbackState).toBe('playing');

    // Pause playback
    setMediaSessionPlaybackState(false);
    expect(mockMediaSession.playbackState).toBe('paused');

    // 5 minutes in - still paused
    vi.advanceTimersByTime(5 * 60 * 1000);
    expect(mockMediaSession.playbackState).toBe('paused');

    // After 10 minutes total - dismissed!
    vi.advanceTimersByTime(5 * 60 * 1000);
    expect(mockMediaSession.playbackState).toBe('none');

    vi.useRealTimers();
  });

  it('sets navigator.audioSession.type to playback before keep-alive play and resets to auto on pause/clear', () => {
    clearMediaSession();
    const events = [];
    let sessionType = 'auto';
    Object.defineProperty(navigator, 'audioSession', {
      configurable: true,
      value: {
        get type() { return sessionType; },
        set type(next) {
          sessionType = next;
          events.push(`session:${next}`);
        },
      },
    });

    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
      events.push(`play:${sessionType}`);
      return Promise.resolve();
    });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
      events.push('pause');
    });

    // unlockAudioSession sets playback intent BEFORE keep-alive play()
    unlockAudioSession();
    expect(sessionType).toBe('playback');
    expect(events[0]).toBe('session:playback');
    expect(events[1]).toBe('play:playback');

    // Explicit false before hasStartedPlayback still resets audioSession back to auto
    setMediaSessionPlaybackState(false);
    expect(sessionType).toBe('auto');

    // setMediaSessionPlaybackState(true) sets playback before keep-alive play()
    events.length = 0;
    setMediaSessionPlaybackState(true);
    expect(sessionType).toBe('playback');
    expect(events[0]).toBe('session:playback');
    expect(events[1]).toBe('play:playback');

    // clearMediaSession resets to auto
    clearMediaSession();
    expect(sessionType).toBe('auto');
    expect(playSpy).toHaveBeenCalled();
  });
});

describe('Native Android MediaSession bridge throttling', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock('@capacitor/core');
    vi.resetModules();
  });

  it('extrapolates continuous playback without spamming ApolloMedia.setPlaybackState, and sends real seeks and rate changes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    vi.resetModules();

    const setPlaybackStateMock = vi.fn(() => Promise.resolve());
    const setMetadataMock = vi.fn(() => Promise.resolve());
    const clearMock = vi.fn(() => Promise.resolve());

    vi.doMock('@capacitor/core', () => ({
      Capacitor: { isNativePlatform: () => true },
      registerPlugin: () => ({
        setPlaybackState: setPlaybackStateMock,
        setMetadata: setMetadataMock,
        clear: clearMock,
        addListener: vi.fn(),
      }),
    }));

    const nativeService = await import('../mediaSessionService');
    nativeService.clearMediaSession();
    setPlaybackStateMock.mockClear();

    // Start playing at t = 0s
    nativeService.setMediaSessionPlaybackState(true, 0);
    expect(setPlaybackStateMock).toHaveBeenCalledTimes(1);
    expect(setPlaybackStateMock).toHaveBeenLastCalledWith({
      state: 'playing',
      position: 0,
      playbackRate: 1.0,
    });
    setPlaybackStateMock.mockClear();

    // Normal continuous playback ticks across 6 seconds at 1.0x -> zero bridge spam
    for (let sec = 1; sec <= 6; sec += 1) {
      vi.advanceTimersByTime(1000);
      nativeService.updateMediaSessionPositionState({
        durationSec: 180,
        positionSec: sec,
        playbackRate: 1.0,
      });
    }
    expect(setPlaybackStateMock).not.toHaveBeenCalled();

    // Genuine seek jump from ~6s to 45s -> immediately syncs bridge
    vi.advanceTimersByTime(1000);
    nativeService.updateMediaSessionPositionState({
      durationSec: 180,
      positionSec: 45,
      playbackRate: 1.0,
    });
    expect(setPlaybackStateMock).toHaveBeenCalledTimes(1);
    expect(setPlaybackStateMock).toHaveBeenLastCalledWith({
      state: 'playing',
      position: 45,
      playbackRate: 1.0,
    });
    setPlaybackStateMock.mockClear();

    // Playback rate change to 0.85x -> immediately syncs bridge with updated playbackRate
    vi.advanceTimersByTime(1000);
    nativeService.updateMediaSessionPositionState({
      durationSec: 180,
      positionSec: 46,
      playbackRate: 0.85,
    });
    expect(setPlaybackStateMock).toHaveBeenCalledTimes(1);
    expect(setPlaybackStateMock).toHaveBeenLastCalledWith({
      state: 'playing',
      position: 46,
      playbackRate: 0.85,
    });
    setPlaybackStateMock.mockClear();

    // Continuous playback at 0.85x (3s wall time -> ~2.55s timeline) -> zero bridge spam
    vi.advanceTimersByTime(3000);
    nativeService.updateMediaSessionPositionState({
      durationSec: 180,
      positionSec: 46 + (3 * 0.85),
      playbackRate: 0.85,
    });
    expect(setPlaybackStateMock).not.toHaveBeenCalled();

    nativeService.clearMediaSession();
  });
});
