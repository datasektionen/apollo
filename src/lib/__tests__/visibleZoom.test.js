import { afterEach, expect, it, vi } from 'vitest';
import { createWaveformBuilder } from '../waveformData';
import { waveformRasterBudget } from '../waveformRenderer';
import { waveformScheduler } from '../waveformScheduler';
import {
  hasZoomBitmap,
  mergeZoomBitmaps,
  prepareVisibleZoom,
  releaseStoredZoomBitmaps,
  releaseZoomBitmaps,
  takeZoomBitmap,
  visibleZoomViews,
} from '../visibleZoom';

let frames;
afterEach(() => {
  frames?.clear();
  vi.unstubAllGlobals();
  expect(waveformScheduler.getStats().pending).toBe(0);
  expect(waveformRasterBudget.getStats()).toMatchObject({ surfaces: 0, bytes: 0 });
});

function installFrame() {
  frames = new Map();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (callback) => { frames.set(++id, callback); return id; });
  vi.stubGlobal('cancelAnimationFrame', (key) => frames.delete(key));
  const context = new Proxy({}, { get: (target, prop) => target[prop] || (target[prop] = () => {}) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
}

async function flush() {
  for (let i = 0; frames.size && i < 50; i += 1) {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(0));
  }
  expect(frames.size).toBe(0);
}

it('commits immediately when nothing on screen can be painted', () => {
  const ready = vi.fn();
  const cancel = prepareVisibleZoom({
    rows: [{ kind: 'track', height: 80, track: { id: 'track', clips: [] } }],
    rowTops: [0], vertical: { top: 0, height: 0 }, segment: { origin: 0, left: 0, logical: 0, width: 800 },
    pixelsPerMs: 0.2, viewportWidth: 800, onReady: ready,
  });
  expect(ready).toHaveBeenCalledWith(null);
  cancel();
});

it('holds the zoom until the visible window has been painted', async () => {
  installFrame();
  const pcm = new Float32Array(1024).fill(0.25);
  const pyramid = createWaveformBuilder({ sampleRate: 8000, length: 1024, numberOfChannels: 1 });
  pyramid.append(0, 0, pcm);
  const ready = vi.fn();
  const cancel = prepareVisibleZoom({
    views: [{
      key: 'clip', leftPx: 0, widthPx: 32, height: 8, pixelsPerMs: 1, dpr: 1, cropStartMs: 0,
      displayMode: 'linear', showRms: false, globalPeakAmplitude: 1,
      clips: [{
        buffer: { sampleRate: 8000, length: 1024, numberOfChannels: 1, getChannelData: () => pcm },
        pyramid: pyramid.finish(), blobId: 'clip', cropStartMs: 0, cropEndMs: 128,
        clipLeftPx: 0, clipWidthPx: 32, color: '#fff',
      }],
    }],
    onReady: ready,
  });
  expect(ready).not.toHaveBeenCalled();
  await flush();
  expect(ready).toHaveBeenCalledTimes(1);
  const bitmaps = ready.mock.calls[0][0];
  expect(bitmaps.get('clip').canvas.width).toBeGreaterThan(0);
  expect(bitmaps.get('clip').leftPx).toBe(0);
  releaseZoomBitmaps(bitmaps);
  cancel();
});

it('resolves per-row/per-clip colors and rejects cached bitmaps whose color does not match', async () => {
  installFrame();
  const pcm = new Float32Array(1024).fill(0.25);
  const pyramid = createWaveformBuilder({ sampleRate: 8000, length: 1024, numberOfChannels: 1 });
  pyramid.append(0, 0, pcm);
  const finishedPyramid = pyramid.finish();
  const audioBuffer = { sampleRate: 8000, length: 1024, numberOfChannels: 1, getChannelData: () => pcm };

  const ready = vi.fn();
  const cancel = prepareVisibleZoom({
    views: [{
      key: 'group:choir', leftPx: 0, widthPx: 32, height: 64, pixelsPerMs: 1, dpr: 1, cropStartMs: null,
      displayMode: 'linear', showRms: false, globalPeakAmplitude: 1, stereo: false,
      clips: [{
        buffer: audioBuffer, pyramid: finishedPyramid, blobId: 'b1', cropStartMs: 0, cropEndMs: 128,
        clipLeftPx: 0, clipWidthPx: 32, color: 'rgba(52, 211, 153, 0.78)',
      }],
    }],
    onReady: ready,
  });
  await flush();
  const bitmaps = ready.mock.calls[0][0];
  mergeZoomBitmaps(bitmaps);

  expect(hasZoomBitmap('group:choir', 1, null, 'rgba(52, 211, 153, 0.78)', false)).toBe(true);
  expect(hasZoomBitmap('group:choir', 1, null, 'rgba(123, 173, 255, 0.75)', false)).toBe(false);

  // Taking with a mismatched color rejects and releases the bitmap instead of painting wrong color.
  expect(takeZoomBitmap('group:choir', 1, null, 'rgba(192, 132, 252, 0.78)', false)).toBeNull();
  releaseStoredZoomBitmaps();
  cancel();

  // Verify visibleZoomViews uses per-row/per-clip color callbacks when provided.
  const views = visibleZoomViews({
    rows: [
      { kind: 'group', nodeId: 'g1', height: 80, role: 'choir' },
      { kind: 'track', height: 80, track: { id: 't1', clips: [{ id: 'c1', blobId: 'b1', timelineStartMs: 0, cropStartMs: 0, cropEndMs: 100 }] } },
    ],
    rowTops: [0, 80],
    vertical: { top: 0, height: 200 },
    groupClipsByNode: new Map([['g1', [{ blobId: 'b1', startMs: 0, durationMs: 100, cropStartMs: 0, cropEndMs: 100 }]]]),
    segment: { origin: 0, left: 0, logical: 0, width: 800 },
    pixelsPerMs: 10,
    viewportWidth: 800,
    dpr: 1,
    display: {
      getGroupColor: () => 'rgba(52, 211, 153, 0.78)',
      getClipColor: () => 'rgba(192, 132, 252, 0.90)',
      groupColor: 'rgba(0, 0, 0, 0)',
      clipColor: 'rgba(0, 0, 0, 0)',
    },
    getBuffer: () => audioBuffer,
  });
  expect(views.find((v) => v.key === 'group:g1')?.clips[0].color).toBe('rgba(52, 211, 153, 0.78)');
  expect(views.find((v) => v.key.startsWith('c1'))?.clips[0].color).toBe('rgba(192, 132, 252, 0.90)');
});
