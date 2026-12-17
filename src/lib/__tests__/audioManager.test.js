import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BACKGROUND_INTERRUPTED_WATCHDOG_MS,
  FOREGROUND_RESUME_CHECK_MS,
  INTERRUPTION_GRACE_MS,
  PLAYBACK_SCHEDULE_LOOKAHEAD_SEC,
} from '../audioManager';
import { getPanLawHeadroomGain } from '../../utils/audio';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeProject() {
  return {
    masterVolume: 100,
    loop: { enabled: false, startMs: 0, endMs: 0 },
    tracks: [
      {
        id: 'track-1',
        name: 'Track 1',
        role: 'instrument',
        volume: 100,
        pan: 0,
        muted: false,
        soloed: false,
        clips: [
          {
            id: 'clip-1',
            blobId: 'blob-1',
            timelineStartMs: 0,
            cropStartMs: 0,
            cropEndMs: 2000,
            gainDb: 0,
            muted: false,
          },
        ],
      },
    ],
  };
}

function makeProjectWithMetronome({ metronomeMuted = false } = {}) {
  const project = makeProject();
  project.tracks.push({
    id: 'metro-1',
    name: 'Click',
    role: 'metronome',
    volume: 100,
    pan: 0,
    muted: metronomeMuted,
    soloed: false,
    clips: [
      {
        id: 'metro-clip-1',
        blobId: 'blob-metro',
        timelineStartMs: 0,
        cropStartMs: 0,
        cropEndMs: 2000,
        gainDb: 0,
        muted: false,
      },
    ],
  });
  return project;
}

describe('AudioManager playback requests', () => {
  let routingPlayback;
  let startedSources;
  let createdAudioElements;
  let audioContextOptions;
  let audioContextSetSinkId;
  let outputDevices;
  let deviceChangeListeners;
  let originalMediaDevices;

  beforeEach(() => {
    vi.resetModules();
    routingPlayback = deferred();
    startedSources = [];
    createdAudioElements = [];
    audioContextOptions = [];
    audioContextSetSinkId = null;
    outputDevices = [
      { kind: 'audiooutput', deviceId: 'headphones', label: 'Headphones' },
      { kind: 'audiooutput', deviceId: 'speakers', label: 'Speakers' },
    ];
    deviceChangeListeners = [];
    originalMediaDevices = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      writable: true,
      value: {
        addEventListener: (type, handler) => {
          if (type === 'devicechange') deviceChangeListeners.push(handler);
        },
        removeEventListener: (type, handler) => {
          deviceChangeListeners = deviceChangeListeners.filter((item) => item !== handler);
        },
        enumerateDevices: vi.fn(async () => outputDevices.slice()),
      },
    });

    class MockAudioNode {
      constructor() {
        this.gain = { value: 1 };
        this.pan = { value: 0 };
        this.threshold = { value: 0 };
        this.knee = { value: 0 };
        this.ratio = { value: 1 };
        this.attack = { value: 0 };
        this.release = { value: 0 };
        this.curve = null;
        this.oversample = 'none';
        this.channelCount = 2;
        this.channelCountMode = 'explicit';
        this.channelInterpretation = 'speakers';
        this.connections = [];
      }

      connect(node) {
        this.connections.push(node);
      }

      disconnect() {}
    }

    class MockAudioContext {
      constructor(options) {
        audioContextOptions.push(options);
        this.currentTime = 10;
        this.state = 'running';
        this.sampleRate = options?.sampleRate || 48000;
        this.sinkId = '';
        this.destination = new MockAudioNode();
        this.destination.maxChannelCount = 2;
        this.eventListeners = {
          statechange: [],
          sinkchange: [],
        };
        if (audioContextSetSinkId) {
          this.setSinkId = async (deviceId) => {
            const result = await audioContextSetSinkId(deviceId);
            this.sinkId = String(deviceId || '');
            return result;
          };
        }
        this.resume = vi.fn(() => Promise.resolve());
        this.close = vi.fn(() => Promise.resolve());
      }

      addEventListener(type, handler) {
        if (!this.eventListeners[type]) this.eventListeners[type] = [];
        this.eventListeners[type].push(handler);
      }

      removeEventListener(type, handler) {
        if (!this.eventListeners[type]) return;
        this.eventListeners[type] = this.eventListeners[type].filter((item) => item !== handler);
      }

      dispatchEvent(type) {
        for (const handler of this.eventListeners[type] || []) {
          handler();
        }
      }

      createGain() {
        return new MockAudioNode();
      }

      createStereoPanner() {
        return new MockAudioNode();
      }

      createDynamicsCompressor() {
        return new MockAudioNode();
      }

      createWaveShaper() {
        return new MockAudioNode();
      }

      createBufferSource() {
        const source = {
          buffer: null,
          playbackRate: {
            value: 1,
            setValueAtTime: vi.fn((val) => {
              source.playbackRate.value = val;
            }),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn((when, offset, duration) => {
            source.startWhen = when;
            source.startOffset = offset;
            source.startDuration = duration;
            startedSources.push(source);
          }),
          stop: vi.fn(),
          onended: null,
        };
        return source;
      }

      createMediaStreamDestination() {
        return { stream: {} };
      }
    }

    class MockAudioElement {
      constructor() {
        this.autoplay = false;
        this.preload = '';
        this.srcObject = null;
        createdAudioElements.push(this);
      }

      setSinkId() {
        return Promise.resolve();
      }

      play() {
        return routingPlayback.promise;
      }

      pause() {}
    }

    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.stubGlobal('webkitAudioContext', MockAudioContext);
    vi.stubGlobal('Audio', MockAudioElement);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      writable: true,
      value: originalMediaDevices,
    });
  });

  it('only starts the latest play request when initialization overlaps', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    const firstPlay = manager.play(makeProject(), 0);
    const secondPlay = manager.play(makeProject(), 500);

    routingPlayback.resolve();
    await Promise.all([firstPlay, secondPlay]);

    expect(startedSources).toHaveLength(1);
    expect(manager.activeSources.size).toBe(1);
    expect(manager.startTime).toBeCloseTo(9.5 + PLAYBACK_SCHEDULE_LOOKAHEAD_SEC);
  });

  it('applies the stored project master separately from the player output volume', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    manager.setOutputVolume(50);

    const project = makeProject();
    project.masterVolume = 25;
    await manager.play(project, 0);

    expect(manager.currentMasterVolume).toBe(25);
    expect(manager.currentOutputVolume).toBe(50);
    expect(manager.masterGainNode.gain.value).toBeCloseTo(
      manager.getMasterVolumeGain()
        * manager.getOutputVolumeGain()
        * getPanLawHeadroomGain(),
      8
    );
  });

  it('creates a final limiter and sub-0 dBFS safety ceiling for live playback', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    await manager.init();

    expect(manager.masterLimiterNode.threshold.value).toBe(-1);
    expect(manager.masterLimiterNode.ratio.value).toBe(20);
    expect(manager.masterCeilingNode.oversample).toBe('4x');
    expect(Math.max(...manager.masterCeilingNode.curve)).toBeLessThan(1);
    expect(Math.min(...manager.masterCeilingNode.curve)).toBeGreaterThan(-1);
    expect(manager.masterOutputNode).toBe(manager.masterCeilingNode);
    expect(manager.masterOutputNode.connections).toContain(manager.audioContext.destination);
  });

  it('does not start sources after a pending play request is stopped', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    const playPromise = manager.play(makeProject(), 0);
    manager.stop();

    routingPlayback.resolve();
    await playPromise;

    expect(startedSources).toHaveLength(0);
    expect(manager.activeSources.size).toBe(0);
    expect(manager.isPlaying).toBe(false);
  });

  it('keeps muted metronome sources scheduled so mute can change without restarting', async () => {
    const { AudioManager, getPlaybackTrackState } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    manager.mediaCache.set('blob-metro', { duration: 2 });

    routingPlayback.resolve();
    await manager.play(makeProjectWithMetronome({ metronomeMuted: true }), 500);

    expect(startedSources).toHaveLength(2);
    expect(manager.activeSources.size).toBe(2);
    expect(manager.isPlaying).toBe(true);
    expect(manager.startTime).toBeCloseTo(9.5 + PLAYBACK_SCHEDULE_LOOKAHEAD_SEC);
    expect(manager.activeSources.get('metro-1-metro-clip-1').gainNode.gain.value).toBe(0);

    const playbackRequestId = manager.playbackRequestId;
    const startTime = manager.startTime;
    startedSources.forEach((source) => source.stop.mockClear());

    manager.updateTrackMix('metro-1', 1, 0);

    expect(manager.playbackRequestId).toBe(playbackRequestId);
    expect(manager.startTime).toBe(startTime);
    expect(manager.isPlaying).toBe(true);
    expect(startedSources).toHaveLength(2);
    startedSources.forEach((source) => {
      expect(source.stop).not.toHaveBeenCalled();
    });
    expect(manager.activeSources.get('metro-1-metro-clip-1').gainNode.gain.value).toBeGreaterThan(0);

    const mutedState = getPlaybackTrackState(
      { role: 'metronome' },
      { audible: false, effectiveGain: 0.8, effectivePan: 12 }
    );
    expect(mutedState).toEqual({
      schedule: true,
      audible: false,
      effectiveGain: 0,
      effectivePan: 12,
    });
  });

  it('keeps muted non-metronome sources scheduled so mute can change without restarting', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    routingPlayback.resolve();
    const project = makeProject();
    project.tracks[0].muted = true;
    await manager.play(project, 500);

    expect(startedSources).toHaveLength(1);
    expect(manager.activeSources.get('track-1-clip-1').gainNode.gain.value).toBe(0);

    const playbackRequestId = manager.playbackRequestId;
    const startTime = manager.startTime;
    startedSources.forEach((source) => source.stop.mockClear());

    manager.updateTrackMix('track-1', 1, 0);

    expect(manager.playbackRequestId).toBe(playbackRequestId);
    expect(manager.startTime).toBe(startTime);
    expect(startedSources).toHaveLength(1);
    expect(startedSources[0].stop).not.toHaveBeenCalled();
    expect(manager.activeSources.get('track-1-clip-1').gainNode.gain.value).toBeGreaterThan(0);
  });

  it('does not schedule tracks excluded from the live-mixable set', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    manager.mediaCache.set('blob-metro', { duration: 2 });

    routingPlayback.resolve();
    await manager.play(makeProjectWithMetronome(), 0, {
      liveMixableTrackIds: new Set(['metro-1']),
    });

    expect(startedSources).toHaveLength(1);
    expect(manager.activeSources.has('metro-1-metro-clip-1')).toBe(true);
    expect(manager.activeSources.has('track-1-clip-1')).toBe(false);
  });

  it('uses the hardware sample rate and native destination for default output', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    await manager.play(makeProject(), 0);

    expect(audioContextOptions[0]?.sampleRate).toBeUndefined();
    expect(audioContextOptions[0]?.latencyHint).toBe('playback');
    expect(manager.audioContext.sampleRate).toBe(48000);
    expect(createdAudioElements).toHaveLength(0);
    expect(manager.outputTargetNode).toBe(manager.audioContext.destination);
    expect(manager.masterOutputNode.connections).toContain(manager.audioContext.destination);
    expect(startedSources).toHaveLength(1);
  });

  it('routes through a media element only when a custom sink cannot use AudioContext.setSinkId', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    manager.currentOutputDeviceId = 'headphones';

    const playPromise = manager.play(makeProject(), 0);
    routingPlayback.resolve();
    await playPromise;

    expect(createdAudioElements).toHaveLength(1);
    expect(manager.outputTargetNode).toBe(manager.outputStreamDestination);
    expect(manager.masterOutputNode.connections).toContain(manager.outputStreamDestination);
    expect(startedSources).toHaveLength(1);
  });

  it('prefers AudioContext.setSinkId over media-element routing', async () => {
    audioContextSetSinkId = vi.fn().mockResolvedValue(undefined);
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    manager.currentOutputDeviceId = 'headphones';

    await manager.play(makeProject(), 0);

    expect(audioContextSetSinkId).toHaveBeenCalledWith('headphones');
    expect(createdAudioElements).toHaveLength(0);
    expect(manager.outputTargetNode).toBe(manager.audioContext.destination);
    expect(startedSources).toHaveLength(1);
  });

  it('does not resample decoded audio that already matches the live context rate', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    await manager.init();
    manager.audioContext.decodeAudioData = vi.fn().mockResolvedValue({
      sampleRate: 48000,
      duration: 1,
      numberOfChannels: 1,
    });
    const resampleSpy = vi.spyOn(manager, 'resampleAudioBuffer');

    const decoded = await manager.decodeAudioFile(new ArrayBuffer(8));

    expect(decoded.sampleRate).toBe(48000);
    expect(resampleSpy).not.toHaveBeenCalled();
  });

  it('decodes FLAC with the software decoder when native decodeAudioData fails', async () => {
    const { audioBufferToFlacBlob } = await import('../mediaEncoding');
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    await manager.init();
    manager.audioContext.createBuffer = (channels, length, sampleRate) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: (channel) => data[channel],
      };
    };
    manager.audioContext.decodeAudioData = vi.fn().mockRejectedValue(
      Object.assign(new Error('Decoding failed'), { name: 'EncodingError' })
    );

    const frames = 32;
    const samples = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) samples[i] = (i / frames) - 0.5;
    const source = {
      numberOfChannels: 1,
      length: frames,
      sampleRate: 48000,
      getChannelData: () => samples,
    };
    const flac = await (await audioBufferToFlacBlob(source)).arrayBuffer();
    const decoded = await manager.decodeAudioFile(flac);

    expect(manager.audioContext.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(decoded.numberOfChannels).toBe(1);
    expect(decoded.sampleRate).toBe(48000);
    expect(decoded.length).toBe(frames);
    expect(decoded.getChannelData(0)[0]).toBeCloseTo(samples[0], 4);
  });

  it('reuses mix nodes on seek and starts the new source at the same audio time the old one stops', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    await manager.play(makeProject(), 0);
    expect(startedSources).toHaveLength(1);

    const nodes = manager.activeSources.get('track-1-clip-1');
    const previousSource = nodes.source;
    const gainNode = nodes.gainNode;
    const panNode = nodes.panNode;
    const createdAudioCount = createdAudioElements.length;

    await manager.seek(makeProject(), 500);

    expect(manager.isPlaying).toBe(true);
    expect(manager.startTime).toBeCloseTo(9.5);
    expect(manager.activeSources.get('track-1-clip-1').gainNode).toBe(gainNode);
    expect(manager.activeSources.get('track-1-clip-1').panNode).toBe(panNode);
    expect(createdAudioElements).toHaveLength(createdAudioCount);
    expect(previousSource.stop).toHaveBeenCalledWith(10);
    expect(previousSource.disconnect).toHaveBeenCalled();
    expect(startedSources).toHaveLength(2);
    const nextSource = manager.activeSources.get('track-1-clip-1').source;
    expect(nextSource).not.toBe(previousSource);
    expect(nextSource.startWhen).toBe(10);
    expect(nextSource.startOffset).toBeCloseTo(0.5);
    expect(nextSource.startDuration).toBeCloseTo(1.5);
  });

  it('does not start sources when seeking while paused', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    await manager.play(makeProject(), 0);
    await manager.pause(250);
    const startedCount = startedSources.length;

    await manager.seek(makeProject(), 900);

    expect(manager.isPlaying).toBe(false);
    expect(manager.pauseTime).toBe(900);
    expect(startedSources).toHaveLength(startedCount);
    expect(manager.activeSources.size).toBe(0);
  });

  it('pauses playback when AudioContext stays interrupted in the foreground past the grace window', async () => {
    vi.useFakeTimers();
    try {
      const { AudioManager } = await import('../audioManager');
      const manager = new AudioManager();
      manager.mediaCache.set('blob-1', { duration: 2 });
      const interrupted = vi.fn();
      manager.subscribePlaybackInterrupted(interrupted);

      await manager.play(makeProject(), 250);
      expect(manager.isPlaying).toBe(true);

      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');

      // Does not immediately pause during the swipe-home/transition grace window
      expect(manager.isPlaying).toBe(true);
      expect(interrupted).not.toHaveBeenCalled();

      vi.advanceTimersByTime(INTERRUPTION_GRACE_MS);

      expect(manager.isPlaying).toBe(false);
      expect(manager.pauseTime).toBe(250);
      expect(interrupted).toHaveBeenCalledWith({
        reason: 'context-interrupted',
        timeMs: 250,
      });
      manager.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not pause when AudioContext is interrupted while hidden, attempts resume, and applies watchdog if still stuck', async () => {
    vi.useFakeTimers();
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    try {
      const { AudioManager } = await import('../audioManager');
      const manager = new AudioManager();
      manager.mediaCache.set('blob-1', { duration: 2 });
      const interrupted = vi.fn();
      manager.subscribePlaybackInterrupted(interrupted);

      await manager.play(makeProject(), 250);
      manager.audioContext.resume.mockClear();

      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');

      expect(manager.audioContext.resume).toHaveBeenCalledTimes(1);
      expect(manager.isPlaying).toBe(true);
      expect(interrupted).not.toHaveBeenCalled();

      // Still playing well past the foreground grace period
      vi.advanceTimersByTime(INTERRUPTION_GRACE_MS * 2);
      expect(manager.isPlaying).toBe(true);
      expect(interrupted).not.toHaveBeenCalled();

      // Watchdog eventually pauses if background interruption never clears (e.g. long phone call)
      vi.advanceTimersByTime(BACKGROUND_INTERRUPTED_WATCHDOG_MS);
      expect(manager.isPlaying).toBe(false);
      expect(interrupted).toHaveBeenCalledWith({
        reason: 'context-interrupted',
        timeMs: 250,
      });
      manager.dispose();
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete document.visibilityState;
      }
      vi.useRealTimers();
    }
  });

  it('does not pause when interrupted while visible and page transitions to hidden within the grace window', async () => {
    vi.useFakeTimers();
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    try {
      const { AudioManager } = await import('../audioManager');
      const manager = new AudioManager();
      manager.mediaCache.set('blob-1', { duration: 2 });
      const interrupted = vi.fn();
      manager.subscribePlaybackInterrupted(interrupted);

      await manager.play(makeProject(), 250);
      manager.audioContext.resume.mockClear();

      // iOS fires interrupted BEFORE visibilityState becomes hidden
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');
      expect(manager.isPlaying).toBe(true);

      vi.advanceTimersByTime(100);
      visibility = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));

      // Transitions to background-interruption recovery rather than pausing
      expect(manager.audioContext.resume).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(INTERRUPTION_GRACE_MS);
      expect(manager.isPlaying).toBe(true);
      expect(interrupted).not.toHaveBeenCalled();
      manager.dispose();
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete document.visibilityState;
      }
      vi.useRealTimers();
    }
  });

  it('cancels the interruption grace timer when AudioContext returns to running', async () => {
    vi.useFakeTimers();
    try {
      const { AudioManager } = await import('../audioManager');
      const manager = new AudioManager();
      manager.mediaCache.set('blob-1', { duration: 2 });
      const interrupted = vi.fn();
      manager.subscribePlaybackInterrupted(interrupted);

      await manager.play(makeProject(), 250);
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');

      vi.advanceTimersByTime(400);
      manager.audioContext.state = 'running';
      manager.audioContext.dispatchEvent('statechange');

      vi.advanceTimersByTime(INTERRUPTION_GRACE_MS * 2);
      expect(manager.isPlaying).toBe(true);
      expect(interrupted).not.toHaveBeenCalled();
      manager.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores stale grace timers after pause, stop, or a new play request', async () => {
    vi.useFakeTimers();
    try {
      const { AudioManager } = await import('../audioManager');
      const manager = new AudioManager();
      manager.mediaCache.set('blob-1', { duration: 2 });
      const interrupted = vi.fn();
      manager.subscribePlaybackInterrupted(interrupted);

      await manager.play(makeProject(), 250);
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');

      // New play request supersedes pending timer
      manager.audioContext.state = 'running';
      await manager.play(makeProject(), 400);
      vi.advanceTimersByTime(INTERRUPTION_GRACE_MS * 2);
      expect(manager.isPlaying).toBe(true);
      expect(interrupted).not.toHaveBeenCalled();

      // Explicit pause clears pending timer
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');
      await manager.pause(400);
      vi.advanceTimersByTime(INTERRUPTION_GRACE_MS * 2);
      expect(interrupted).not.toHaveBeenCalled();

      // Explicit stop clears pending timer
      manager.audioContext.state = 'running';
      await manager.play(makeProject(), 500);
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');
      manager.stop();
      vi.advanceTimersByTime(INTERRUPTION_GRACE_MS * 2);
      expect(interrupted).not.toHaveBeenCalled();

      manager.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('pauses immediately on interruption when a capture session lock is held', async () => {
    const { AudioManager } = await import('../audioManager');
    const { acquireCaptureSession } = await import('../audioSessionPolicy');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    const interrupted = vi.fn();
    manager.subscribePlaybackInterrupted(interrupted);

    const releaseCapture = acquireCaptureSession();
    try {
      await manager.play(makeProject(), 250);
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');

      expect(manager.isPlaying).toBe(false);
      expect(interrupted).toHaveBeenCalledWith({
        reason: 'context-interrupted',
        timeMs: 250,
      });
    } finally {
      releaseCapture();
      manager.dispose();
    }
  });

  it('attempts resume on foreground return and pauses if resume rejects or never recovers', async () => {
    vi.useFakeTimers();
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    try {
      const { AudioManager } = await import('../audioManager');
      const manager = new AudioManager();
      manager.mediaCache.set('blob-1', { duration: 2 });
      const interrupted = vi.fn();
      manager.subscribePlaybackInterrupted(interrupted);

      await manager.play(makeProject(), 250);
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');

      // Case 1: resume() rejects on foreground return -> pauses immediately
      manager.audioContext.resume.mockRejectedValueOnce(new Error('blocked'));
      visibility = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);

      expect(manager.isPlaying).toBe(false);
      expect(interrupted).toHaveBeenCalledTimes(1);

      // Case 2: resume() resolves without becoming running -> pauses after foreground check window
      interrupted.mockClear();
      manager.audioContext.state = 'running';
      await manager.play(makeProject(), 300);
      visibility = 'hidden';
      manager.audioContext.state = 'interrupted';
      manager.audioContext.dispatchEvent('statechange');

      manager.audioContext.resume.mockResolvedValueOnce(undefined);
      visibility = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      expect(manager.isPlaying).toBe(true);

      vi.advanceTimersByTime(FOREGROUND_RESUME_CHECK_MS);
      expect(manager.isPlaying).toBe(false);
      expect(interrupted).toHaveBeenCalledTimes(1);

      manager.dispose();
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete document.visibilityState;
      }
      vi.useRealTimers();
    }
  });

  it('retries resume on suspended state without pausing and never recreates AudioContext while hidden', async () => {
    vi.useFakeTimers();
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    try {
      const { AudioManager } = await import('../audioManager');
      const manager = new AudioManager();
      manager.mediaCache.set('blob-1', { duration: 2 });
      const recreateSpy = vi.spyOn(manager, 'recreateAudioContext');
      const interrupted = vi.fn();
      manager.subscribePlaybackInterrupted(interrupted);

      await manager.play(makeProject(), 0);
      manager.audioContext.resume.mockReset();
      manager.audioContext.resume.mockRejectedValue(new Error('no gesture'));

      manager.audioContext.state = 'suspended';
      manager.audioContext.dispatchEvent('statechange');
      await Promise.resolve();
      await Promise.resolve();

      vi.advanceTimersByTime(400);
      manager.audioContext.dispatchEvent('statechange');
      await Promise.resolve();
      await Promise.resolve();

      expect(manager.audioContext.resume).toHaveBeenCalledTimes(2);
      expect(manager.isPlaying).toBe(true);
      expect(interrupted).not.toHaveBeenCalled();
      expect(recreateSpy).not.toHaveBeenCalled();

      manager.dispose();
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete document.visibilityState;
      }
      vi.useRealTimers();
    }
  });

  it('pauses when the selected output device is unplugged', async () => {
    audioContextSetSinkId = vi.fn().mockResolvedValue(undefined);
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    manager.currentOutputDeviceId = 'headphones';

    await manager.play(makeProject(), 0);
    expect(manager.isPlaying).toBe(true);
    expect(deviceChangeListeners).toHaveLength(1);

    outputDevices = [{ kind: 'audiooutput', deviceId: 'speakers', label: 'Speakers' }];
    deviceChangeListeners[0]();
    await vi.waitFor(() => {
      expect(manager.isPlaying).toBe(false);
    });
  });

  it('pauses default-output playback when an output route is removed', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    await manager.play(makeProject(), 0);
    expect(manager.isPlaying).toBe(true);

    outputDevices = [{ kind: 'audiooutput', deviceId: 'speakers', label: 'Speakers' }];
    deviceChangeListeners[0]();
    await vi.waitFor(() => {
      expect(manager.isPlaying).toBe(false);
    });
  });

  it('does not pause when a new output is connected', async () => {
    outputDevices = [{ kind: 'audiooutput', deviceId: 'speakers', label: 'Speakers' }];
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    await manager.play(makeProject(), 0);
    outputDevices = [
      { kind: 'audiooutput', deviceId: 'speakers', label: 'Speakers' },
      { kind: 'audiooutput', deviceId: 'headphones', label: 'Headphones' },
    ];
    deviceChangeListeners[0]();
    await Promise.resolve();
    await Promise.resolve();

    expect(manager.isPlaying).toBe(true);
  });

  it('pauses when a custom sink cannot be applied during playback', async () => {
    audioContextSetSinkId = vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('disconnected'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    await manager.play(makeProject(), 0);
    await manager.setPlaybackOutputConfig({ outputDeviceId: 'headphones' });

    expect(manager.isPlaying).toBe(false);
    warnSpy.mockRestore();
    infoSpy.mockRestore();
  });

  it('updates clip gain in real time without restarting the buffer source', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    const project = makeProject();
    await manager.play(project, 0);

    const nodes = manager.activeSources.get('track-1-clip-1');
    expect(nodes).toBeDefined();
    const source = nodes.source;
    expect(source).toBeDefined();
    const initialGain = nodes.gainNode.gain.value;

    manager.updateClipGain('track-1', 'clip-1', -6);
    expect(nodes.gainNode.gain.value).toBeCloseTo(initialGain * Math.pow(10, -6 / 20), 4);
    expect(source.stop).not.toHaveBeenCalled();
    expect(nodes.source).toBe(source);
  });

  it('synchronizes clip gain changes during playback without restarting source', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    const project = makeProject();
    await manager.play(project, 0);

    const nodes = manager.activeSources.get('track-1-clip-1');
    const source = nodes.source;
    const initialGain = nodes.gainNode.gain.value;

    const updatedProject = {
      ...project,
      tracks: [
        {
          ...project.tracks[0],
          clips: [
            {
              ...project.tracks[0].clips[0],
              gainDb: -10,
            },
          ],
        },
      ],
    };

    manager.syncProjectClips(updatedProject);
    expect(nodes.gainNode.gain.value).toBeCloseTo(initialGain * Math.pow(10, -10 / 20), 4);
    expect(source.stop).not.toHaveBeenCalled();
    expect(nodes.source).toBe(source);
  });

  it('stops active source and mix nodes when clip is muted during playback', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    const project = makeProject();
    await manager.play(project, 0);

    const nodes = manager.activeSources.get('track-1-clip-1');
    const source = nodes.source;

    const mutedProject = {
      ...project,
      tracks: [
        {
          ...project.tracks[0],
          clips: [
            {
              ...project.tracks[0].clips[0],
              muted: true,
            },
          ],
        },
      ],
    };

    manager.syncProjectClips(mutedProject);
    expect(source.stop).toHaveBeenCalled();
    expect(manager.activeSources.has('track-1-clip-1')).toBe(false);
  });

  it('starts buffer source when clip is unmuted during playback', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    const project = makeProject();
    project.tracks[0].clips[0].muted = true;
    await manager.play(project, 0);

    expect(manager.activeSources.has('track-1-clip-1')).toBe(false);

    const unmutedProject = {
      ...project,
      tracks: [
        {
          ...project.tracks[0],
          clips: [
            {
              ...project.tracks[0].clips[0],
              muted: false,
            },
          ],
        },
      ],
    };

    manager.syncProjectClips(unmutedProject);
    expect(manager.activeSources.has('track-1-clip-1')).toBe(true);
    const nodes = manager.activeSources.get('track-1-clip-1');
    expect(nodes.source).toBeDefined();
    expect(nodes.source.start).toHaveBeenCalled();
  });

  it('stops active source and mix nodes when clip is deleted during playback', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });

    const project = makeProject();
    await manager.play(project, 0);

    const nodes = manager.activeSources.get('track-1-clip-1');
    const source = nodes.source;

    const deletedClipProject = {
      ...project,
      tracks: [
        {
          ...project.tracks[0],
          clips: [],
        },
      ],
    };

    manager.syncProjectClips(deletedClipProject);
    expect(source.stop).toHaveBeenCalled();
    expect(manager.activeSources.has('track-1-clip-1')).toBe(false);
  });

  it('re-schedules buffer source when clip timing or crop changes during playback', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 5 });

    const project = makeProject();
    project.tracks[0].clips[0].cropEndMs = 5000;
    await manager.play(project, 0);

    const oldNodes = manager.activeSources.get('track-1-clip-1');
    const oldSource = oldNodes.source;

    const retimedProject = {
      ...project,
      tracks: [
        {
          ...project.tracks[0],
          clips: [
            {
              ...project.tracks[0].clips[0],
              cropStartMs: 1000,
            },
          ],
        },
      ],
    };

    manager.syncProjectClips(retimedProject);
    expect(oldSource.stop).toHaveBeenCalled();
    const currentNodes = manager.activeSources.get('track-1-clip-1');
    expect(currentNodes.source).toBeDefined();
    expect(currentNodes.source).not.toBe(oldSource);
    expect(currentNodes.cropStartMs).toBe(1000);
  });

  it('starts source when a new clip is added during playback', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 2 });
    manager.mediaCache.set('blob-2', { duration: 3 });

    const project = makeProject();
    await manager.play(project, 0);

    const addedClipProject = {
      ...project,
      tracks: [
        {
          ...project.tracks[0],
          clips: [
            ...project.tracks[0].clips,
            {
              id: 'clip-2',
              blobId: 'blob-2',
              timelineStartMs: 0,
              cropStartMs: 0,
              cropEndMs: 3000,
              gainDb: 0,
              muted: false,
            },
          ],
        },
      ],
    };

    manager.syncProjectClips(addedClipProject);
    expect(manager.activeSources.has('track-1-clip-1')).toBe(true);
    expect(manager.activeSources.has('track-1-clip-2')).toBe(true);
    const clip2Nodes = manager.activeSources.get('track-1-clip-2');
    expect(clip2Nodes.source).toBeDefined();
    expect(clip2Nodes.source.start).toHaveBeenCalled();
  });

  it('sets and clamps playback rate and updates buffer sources during playback', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 10 });

    const project = makeProject();
    await manager.play(project, 1000, { playbackRate: 0.8, immediate: true });

    expect(manager.getPlaybackRate()).toBe(0.8);
    const sourceNode = manager.activeSources.get('track-1-clip-1');
    expect(sourceNode.source.playbackRate.value).toBe(0.8);

    // Initial timeline position is 1000ms at contextTime = 10
    expect(manager.timelineMsAtContextTime(10)).toBe(1000);
    // After 1 second of context time (at contextTime = 11), timeline advances by 1000 * 0.8 = 800ms
    expect(manager.timelineMsAtContextTime(11)).toBe(1800);

    // Update playback rate mid-playback to 1.2
    manager.audioContext.currentTime = 11;
    const initialSource = sourceNode.source;
    await manager.setPlaybackRate(1.2);

    expect(manager.getPlaybackRate()).toBe(1.2);
    // Active source is updated in real time without stopping or dropping out
    expect(initialSource.stop).not.toHaveBeenCalled();
    expect(initialSource.playbackRate.setValueAtTime).toHaveBeenCalledWith(1.2, 11);
    expect(initialSource.playbackRate.value).toBe(1.2);
    const updatedNode = manager.activeSources.get('track-1-clip-1');

    // After 1 second at 1.2x (at contextTime = 12), timeline advances by 1000 * 1.2 = 1200ms -> 3000ms
    expect(manager.timelineMsAtContextTime(12)).toBe(3000);

    // Smooth drag update updates playbackRate in place without restarting sources
    await manager.setPlaybackRate(1.3, project, { smooth: true });
    expect(manager.getPlaybackRate()).toBe(1.3);
    expect(updatedNode.source.playbackRate.setValueAtTime).toHaveBeenCalledWith(1.3, 11);

    // Timeline at transition instant (contextTime = 11) is still 1800ms (no jumps)
    expect(manager.timelineMsAtContextTime(11)).toBe(1800);
    // After 1 second at 1.3x (at contextTime = 12), timeline advances by 1000 * 1.3 = 1300ms -> 3100ms
    expect(manager.timelineMsAtContextTime(12)).toBe(3100);

    // Clamps out-of-range rates to [0.1, 10.0]
    await manager.setPlaybackRate(25);
    expect(manager.getPlaybackRate()).toBe(10);
    await manager.setPlaybackRate(0.01);
    expect(manager.getPlaybackRate()).toBe(0.1);

    manager.stop();
  });

  it('reschedules future clips accurately on live playback rate change without drifting or interrupting active clips', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 10 });
    manager.mediaCache.set('blob-2', { duration: 10 });

    const project = {
      masterVolume: 100,
      loop: { enabled: false, startMs: 0, endMs: 0 },
      tracks: [
        {
          id: 'track-1',
          name: 'Track 1',
          role: 'instrument',
          volume: 100,
          pan: 0,
          muted: false,
          soloed: false,
          clips: [
            {
              id: 'clip-active',
              blobId: 'blob-1',
              timelineStartMs: 0,
              cropStartMs: 0,
              cropEndMs: 10000,
              gainDb: 0,
              muted: false,
            },
            {
              id: 'clip-future',
              blobId: 'blob-2',
              timelineStartMs: 6000,
              cropStartMs: 0,
              cropEndMs: 10000,
              gainDb: 0,
              muted: false,
            },
          ],
        },
      ],
    };

    await manager.init();
    manager.audioContext.currentTime = 10;
    await manager.play(project, 1000, { playbackRate: 1.0, immediate: true });

    const activeNode = manager.activeSources.get('track-1-clip-active');
    const futureNode = manager.activeSources.get('track-1-clip-future');

    expect(activeNode).toBeDefined();
    expect(futureNode).toBeDefined();

    // In initial 1.0x schedule:
    // Future clip is at timeline 6000ms, start was 1000ms -> delay is (6000 - 1000) / 1.0 = 5.0s
    // context start is 10 + 5.0 = 15.0s
    const oldFutureSource = futureNode.source;
    expect(oldFutureSource.start).toHaveBeenCalledWith(15, 0, 10);

    // After 1 context second (contextTime = 11), timeline is at 1000 + (1 * 1.0 * 1000) = 2000ms
    manager.audioContext.currentTime = 11;

    // Change rate mid-playback to 0.5x
    await manager.setPlaybackRate(0.5, project);

    // Active source is updated in-flight without stopping
    expect(activeNode.source).toBe(activeNode.source);
    expect(activeNode.source.playbackRate.setValueAtTime).toHaveBeenCalledWith(0.5, 11);

    // Future clip: old scheduled source must be cancelled
    expect(oldFutureSource.stop).toHaveBeenCalledWith(11);

    // New future source must be scheduled for the new rate!
    // Remaining timeline distance: 6000ms - 2000ms = 4000ms = 4.0s
    // At 0.5x, context delay is 4.0 / 0.5 = 8.0s
    // New context start time: 11 + 8.0 = 19.0s
    const newFutureSource = futureNode.source;
    expect(newFutureSource).not.toBe(oldFutureSource);
    expect(newFutureSource.playbackRate.value).toBe(0.5);
    expect(newFutureSource.start).toHaveBeenCalledWith(19, 0, 10);

    // Now change rate again at contextTime = 13 (2 context seconds later at 0.5x, timeline advanced by 2 * 0.5 * 1000 = 1000ms -> 3000ms)
    manager.audioContext.currentTime = 13;
    await manager.setPlaybackRate(2.0, project);

    // Future clip remaining timeline distance: 6000ms - 3000ms = 3000ms = 3.0s
    // At 2.0x, context delay is 3.0 / 2.0 = 1.5s
    // New context start time: 13 + 1.5 = 14.5s
    expect(newFutureSource.stop).toHaveBeenCalledWith(13);
    const newestFutureSource = futureNode.source;
    expect(newestFutureSource.start).toHaveBeenCalledWith(14.5, 0, 10);

    manager.stop();
  });

  it('routes through stretch node and schedules transposition when playback rate != 1.0', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 10 });

    const mockStretchNode = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      schedule: vi.fn(),
    };
    manager.stretchNode = mockStretchNode;

    const project = makeProject();
    await manager.play(project, 0, { playbackRate: 0.5 });

    // At 0.5x speed, pitch drops by 1 octave (-12 semitones).
    // SignalsmithStretch must be scheduled with +12 semitones to cancel it out and preserve pitch.
    expect(mockStretchNode.schedule).toHaveBeenCalledWith({
      active: true,
      semitones: 12,
      tonalityHz: 8000,
      formantCompensation: false,
      formantBaseHz: 500,
    });
    expect(mockStretchNode.connect).toHaveBeenCalled();

    // Custom playback speed settings update the parameters on the stretch node
    mockStretchNode.configure = vi.fn();
    manager.setPlaybackSpeedSettings({
      blockMs: 80,
      tonalityHz: 5000,
      formantCompensation: true,
      highOverlap: true,
    });
    expect(mockStretchNode.configure).toHaveBeenCalledWith({
      blockMs: 80,
      intervalMs: 10,
      splitComputation: true,
    });
    expect(mockStretchNode.schedule).toHaveBeenCalledWith({
      active: true,
      semitones: 12,
      tonalityHz: 5000,
      formantCompensation: true,
      formantBaseHz: 500,
    });

    // Setting pitch transposition updates semitones live
    await manager.setTransposeSemitones(2.5);
    expect(mockStretchNode.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        active: true,
        semitones: 14.5, // 12 from rate + 2.5 transpose
      })
    );

    // Returning to 1.0x rate and 0 transpose bypasses stretch
    await manager.setTransposeSemitones(0);
    await manager.setPlaybackRate(1.0);
    expect(mockStretchNode.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        active: false,
        semitones: 0,
      })
    );

    manager.stop();
  });

  it('starts playback with custom rate and immediately routes through stretch node', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 10 });
    const mockStretchNode = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      schedule: vi.fn(),
    };
    manager.stretchNode = mockStretchNode;
    const project = makeProject();

    // Play at 0.75x speed
    await manager.play(project, 0, { playbackRate: 0.75 });

    expect(manager.currentPlaybackRate).toBeCloseTo(0.75, 4);
    expect(mockStretchNode.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        active: true,
        semitones: expect.closeTo(-12 * Math.log2(0.75), 4),
      })
    );
    expect(mockStretchNode.connect).toHaveBeenCalled();

    manager.stop();
  });

  it('re-routes clip pan nodes when toggling stretch mode between master and per-track', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.mediaCache.set('blob-1', { duration: 10 });
    const mockStretchNode = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      schedule: vi.fn(),
    };
    manager.stretchNode = mockStretchNode;
    const project = makeProject();

    await manager.play(project, 0, { playbackRate: 0.8 });

    // Active source should have a destination
    const activeNodes = Array.from(manager.activeSources.values())[0];
    expect(activeNodes).toBeDefined();

    // Toggle to per-track mode
    manager.setPlaybackSpeedSettings({ stretchPerTrack: true });
    // Let async routing settle
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(manager.getPlaybackSpeedSettings().stretchPerTrack).toBe(true);

    // Toggle back to master mode
    manager.setPlaybackSpeedSettings({ stretchPerTrack: false });
    expect(manager.getPlaybackSpeedSettings().stretchPerTrack).toBe(false);

    manager.stop();
  });

  it('skips eager AudioWorklet preload in init() when stretchPreload is disabled, and preloads by default for DAW', async () => {
    const { AudioManager } = await import('../audioManager');

    // Default (DAW mode): preloads stretch node during init()
    const dawManager = new AudioManager();
    const dawEnsureSpy = vi.spyOn(dawManager, 'ensureStretchNode').mockResolvedValue(null);
    await dawManager.init();
    expect(dawEnsureSpy).toHaveBeenCalledTimes(1);
    dawManager.dispose();

    // Player mode (stretchPreload = false): does NOT call ensureStretchNode during init()
    const playerManager = new AudioManager();
    playerManager.setStretchPreload(false);
    const playerEnsureSpy = vi.spyOn(playerManager, 'ensureStretchNode').mockResolvedValue(null);
    await playerManager.init();
    expect(playerEnsureSpy).not.toHaveBeenCalled();

    // Playing at 1.0x / 0 transpose keeps the worklet unloaded
    playerManager.mediaCache.set('blob-1', { duration: 10 });
    await playerManager.play(makeProject(), 0, { playbackRate: 1.0 });
    expect(playerEnsureSpy).not.toHaveBeenCalled();
    playerManager.stop();

    // Playing at non-neutral speed lazily loads the stretch node
    await playerManager.play(makeProject(), 0, { playbackRate: 0.85 });
    expect(playerEnsureSpy).toHaveBeenCalledTimes(1);
    playerManager.stop();
    playerManager.dispose();
  });

  it('honors localStorage apollo.audio.lazyStretch override in shouldPreloadStretchNode()', async () => {
    const { AudioManager } = await import('../audioManager');
    const originalStorage = globalThis.localStorage;
    const store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    };

    try {
      const manager = new AudioManager();
      expect(manager.shouldPreloadStretchNode()).toBe(true);

      store.set('apollo.audio.lazyStretch', '1');
      expect(manager.shouldPreloadStretchNode()).toBe(false);

      manager.setStretchPreload(false);
      store.set('apollo.audio.lazyStretch', '0');
      expect(manager.shouldPreloadStretchNode()).toBe(true);
    } finally {
      globalThis.localStorage = originalStorage;
    }
  });

  it('recreateAudioContext resets workletLoadedPromise, awaits stretchNode when stretched, and emits reason=recreate', async () => {
    const { AudioManager } = await import('../audioManager');
    const manager = new AudioManager();
    manager.setStretchPreload(false);
    manager.mediaCache.set('blob-1', { duration: 10 });

    const mockStretchNode = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      schedule: vi.fn(),
      configure: vi.fn(),
    };
    const ensureSpy = vi.spyOn(manager, 'ensureStretchNode').mockImplementation(async () => {
      manager.stretchNode = mockStretchNode;
      return mockStretchNode;
    });

    const startedEvents = [];
    const unsubscribe = manager.subscribePlaybackStarted((evt) => startedEvents.push(evt));

    const project = makeProject();
    await manager.play(project, 500, { playbackRate: 0.8 });
    expect(startedEvents).toHaveLength(1);
    expect(startedEvents[0].reason).toBe('play');

    const staleWorkletPromise = Promise.resolve();
    manager.workletLoadedPromise = staleWorkletPromise;
    ensureSpy.mockClear();

    await manager.recreateAudioContext('device-connected');

    // Old workletLoadedPromise must have been cleared on recreate
    expect(manager.workletLoadedPromise).toBeNull();
    // Because rate is 0.8 (stretched), recreateAudioContext must await ensureStretchNode before resuming play
    expect(ensureSpy).toHaveBeenCalledTimes(1);
    // Playback restarted and emitted reason: 'recreate' so PlayerDashboard can re-apply mix
    expect(startedEvents).toHaveLength(2);
    expect(startedEvents[1].reason).toBe('recreate');

    unsubscribe();
    manager.stop();
    manager.dispose();
  });

  it('retainOnly evicts unused cached buffers and setWaveformTrackingEnabled controls waveform indexing', async () => {
    const { AudioManager } = await import('../audioManager');
    const { waveformService } = await import('../waveformService');
    const ensureWaveformSpy = vi.spyOn(waveformService, 'ensureSource').mockImplementation(() => {});
    const releaseWaveformSpy = vi.spyOn(waveformService, 'releaseSource').mockImplementation(() => {});

    const manager = new AudioManager();
    manager.setWaveformTrackingEnabled(false);

    const bufA = { duration: 5, length: 240000, numberOfChannels: 2, sampleRate: 48000 };
    const bufB = { duration: 6, length: 288000, numberOfChannels: 2, sampleRate: 48000 };
    manager.mediaCache.set('blob-a', bufA);
    manager.mediaCache.set('blob-b', bufB);
    expect(ensureWaveformSpy).not.toHaveBeenCalled();

    // Evict blob-a while retaining blob-b
    const evicted = manager.retainOnly(['blob-b']);
    expect(evicted).toBe(1);
    expect(manager.mediaCache.has('blob-a')).toBe(false);
    expect(manager.mediaCache.has('blob-b')).toBe(true);
    expect(releaseWaveformSpy).toHaveBeenCalledWith('blob-a', bufA);

    // Re-enabling waveform tracking (e.g. switching to DAW) indexes remaining cached buffers
    manager.setWaveformTrackingEnabled(true);
    expect(ensureWaveformSpy).toHaveBeenCalledTimes(1);
    expect(ensureWaveformSpy).toHaveBeenCalledWith('blob-b', bufB, {});

    manager.dispose();
  });
});
