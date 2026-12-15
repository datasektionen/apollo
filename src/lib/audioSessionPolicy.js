import { isNativePlatform } from '../utils/platform';

const DEBUG_STORAGE_KEY = 'apollo.audioDebugLog';
const MAX_DEBUG_ENTRIES = 80;

let playbackIntent = false;
let captureHolds = 0;

function isAudioDebugEnabled() {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location?.search || '').get('audioDebug') === '1';
  } catch {
    return false;
  }
}

export function recordAudioLifecycleDebug(event, details = {}) {
  if (!isAudioDebugEnabled()) return;
  try {
    const entry = {
      ts: new Date().toISOString(),
      event,
      visibility: typeof document !== 'undefined' ? document.visibilityState : 'unavailable',
      audioSessionType: globalThis.navigator?.audioSession?.type ?? null,
      audioSessionState: globalThis.navigator?.audioSession?.state ?? null,
      mediaSessionPlaybackState: globalThis.navigator?.mediaSession?.playbackState ?? null,
      playbackIntent,
      captureHolds,
      ...details,
    };
    const existingRaw = globalThis.localStorage?.getItem?.(DEBUG_STORAGE_KEY);
    const existing = existingRaw ? JSON.parse(existingRaw) : [];
    const next = Array.isArray(existing) ? existing.slice(-(MAX_DEBUG_ENTRIES - 1)) : [];
    next.push(entry);
    globalThis.localStorage?.setItem?.(DEBUG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage/serialization failures in debug mode.
  }
}

function resolveTargetAudioSessionType() {
  if (captureHolds > 0) return 'auto';
  return playbackIntent ? 'playback' : 'auto';
}

function applyAudioSessionType() {
  const targetType = resolveTargetAudioSessionType();
  if (isNativePlatform()) return targetType;

  const audioSession = globalThis.navigator?.audioSession;
  if (!audioSession || typeof audioSession !== 'object') {
    return targetType;
  }

  try {
    if (audioSession.type !== targetType) {
      audioSession.type = targetType;
      recordAudioLifecycleDebug('audio-session-type-updated', { targetType });
    }
  } catch {
    // Ignore browsers where navigator.audioSession.type is unsupported or read-only.
  }

  return targetType;
}

/**
 * Declare whether Apollo currently intends to play media audio.
 * On iOS WebKit (16.4+), setting navigator.audioSession.type = 'playback'
 * prevents Web Audio from being classified as ambient and interrupted on app exit.
 */
export function setPlaybackIntent(active) {
  playbackIntent = Boolean(active);
  return applyAudioSessionType();
}

/**
 * Hold a capture lock while the microphone is open so WebKit stays in 'auto'
 * mode and allows input capture instead of forcing output-only 'playback'.
 * Returns an idempotent release function.
 */
export function acquireCaptureSession() {
  captureHolds += 1;
  applyAudioSessionType();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    captureHolds = Math.max(0, captureHolds - 1);
    applyAudioSessionType();
  };
}

export function isCaptureSessionHeld() {
  return captureHolds > 0;
}

export function getAudioSessionState() {
  return {
    playbackIntent,
    captureHolds,
    desiredType: resolveTargetAudioSessionType(),
    currentType: globalThis.navigator?.audioSession?.type ?? null,
    state: globalThis.navigator?.audioSession?.state ?? null,
  };
}

export function resetAudioSessionPolicyForTests() {
  playbackIntent = false;
  captureHolds = 0;
  applyAudioSessionType();
}
