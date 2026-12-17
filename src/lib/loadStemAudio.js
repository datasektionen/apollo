import {
  PLANAR_PCM_EXTENSION,
  PLANAR_PCM_MIME_TYPE,
  decodeRemoteBlobToAudioBuffer,
  persistAudioBufferAsLocalPcm,
} from './mediaEncoding';
import {
  beginPlayStemProgress,
  getLoadProgress,
  isPlayProgressBars,
  logLoadProgress,
  reportPlayStemEvent,
  shortLoadId,
  updateLoadProgress,
  withLoadStep,
} from './loadProgress';

import { mediaWaveformRevision, rememberMediaRevision } from './mediaBufferCache';
import { isOfflinePersistenceEnabled, touchMediaUsage } from './offlineStorage';

export const STEM_LOAD_CONCURRENCY = 4;

const pendingLocalPersists = [];
let persistFlushTimer = null;
let persistDraining = false;
let persistPaused = false;

export function createStaleAudioLoadError() {
  const error = new Error('stale-audio-load');
  error.name = 'StaleAudioLoad';
  return error;
}

export function throwIfCancelled(isCancelled) {
  if (typeof isCancelled === 'function' && isCancelled()) {
    throw createStaleAudioLoadError();
  }
}

export function createEphemeralMediaEntry(blobId, fileName, audioBuffer, blob) {
  return {
    blobId,
    fileName,
    sampleRate: audioBuffer?.sampleRate,
    durationMs: (Number(audioBuffer?.duration) || 0) * 1000,
    channels: audioBuffer?.numberOfChannels,
    blob,
    createdAt: Date.now(),
  };
}

export async function mapPool(items, worker, {
  concurrency = STEM_LOAD_CONCURRENCY,
  isCancelled = null,
} = {}) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];

  const results = new Array(list.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(Number(concurrency) || STEM_LOAD_CONCURRENCY, list.length));

  async function runWorker() {
    while (true) {
      throwIfCancelled(isCancelled);
      const index = nextIndex;
      nextIndex += 1;
      if (index >= list.length) return;
      results[index] = await worker(list[index], index);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function localPcmFileName(blobId, fileName = null) {
  return fileName || `${blobId}.${PLANAR_PCM_EXTENSION}`;
}

function localCacheFallbackOptions({ inMemory = false } = {}) {
  return {
    failureLevel: 'warn',
    formatFailure: (error, label) => {
      const detail = String(error?.message || error || '');
      if (/not found/i.test(detail)) {
        return inMemory
          ? `${label}: not cached locally, using in-memory audio`
          : `${label}: not cached locally`;
      }
      return inMemory
        ? `${label}: local cache unavailable, using in-memory audio (${detail})`
        : `${label}: local cache unavailable (${detail})`;
    },
  };
}

function isPlanarPcmMediaEntry(media) {
  const fileName = String(media?.fileName || '').toLowerCase();
  const mimeType = String(media?.blob?.type || '').toLowerCase();
  return fileName.endsWith(`.${PLANAR_PCM_EXTENSION}`)
    || mimeType === PLANAR_PCM_MIME_TYPE
    || mimeType.includes('planar-pcm');
}

async function drainLocalPcmPersistQueue() {
  if (persistDraining || persistPaused) return;
  persistDraining = true;
  try {
    while (pendingLocalPersists.length > 0 && !persistPaused) {
      const job = pendingLocalPersists.shift();
      try {
        const result = await persistAudioBufferAsLocalPcm(job);
        if (!result?.storedLocally && typeof job.onPersistFailed === 'function') {
          job.onPersistFailed(result?.storeError || new Error('Failed to persist downloaded media locally'), job.blobId);
        }
      } catch (error) {
        if (typeof job.onPersistFailed === 'function') {
          job.onPersistFailed(error, job.blobId);
        }
      }
    }
  } finally {
    persistDraining = false;
    if (pendingLocalPersists.length > 0 && !persistPaused) {
      flushLocalPcmPersistSoon();
    }
  }
}

export function setLocalPcmPersistPaused(paused) {
  persistPaused = Boolean(paused);
  if (persistPaused && persistFlushTimer != null) {
    clearTimeout(persistFlushTimer);
    persistFlushTimer = null;
  }
  if (!persistPaused && pendingLocalPersists.length > 0) {
    flushLocalPcmPersistSoon();
  }
}

export function enqueueLocalPcmPersist(job) {
  pendingLocalPersists.push(job);
}

export function resetLocalPcmPersistForTests() {
  pendingLocalPersists.length = 0;
  if (persistFlushTimer != null) {
    clearTimeout(persistFlushTimer);
    persistFlushTimer = null;
  }
  persistDraining = false;
  persistPaused = false;
}

export function flushLocalPcmPersistSoon() {
  if (persistPaused) return;
  if (persistFlushTimer != null) return;
  if (persistDraining) return;
  if (pendingLocalPersists.length === 0) return;
  persistFlushTimer = setTimeout(() => {
    persistFlushTimer = null;
    void drainLocalPcmPersistQueue();
  }, 0);
}

export function scheduleLocalPcmPersist({
  blobId,
  audioBuffer,
  storeMediaBlob,
  fileName = null,
  onPersistFailed = null,
  defer = false,
}) {
  enqueueLocalPcmPersist({
    blobId,
    audioBuffer,
    storeMediaBlob,
    fileName: localPcmFileName(blobId, fileName),
    onPersistFailed,
  });
  if (!defer) {
    flushLocalPcmPersistSoon();
  }
}

export async function ensureStemInMediaCache({
  blobId,
  mediaCache,
  getMediaBlob,
  loadAudioBuffer,
  decodeAudioFile,
  storeMediaBlob,
  download = null,
  isCancelled = null,
  needMediaEntry = false,
  onPersistFailed = null,
  deferPersist = false,
  progressMode = null,
  progressSessionId = null,
  expectedSource = null,
} = {}) {
  throwIfCancelled(isCancelled);

  if (mediaCache?.has(blobId)) {
    void touchMediaUsage([blobId]);
    logLoadProgress(`RAM AudioBuffer cache hit (${shortLoadId(blobId)})`, {
      depth: 1,
      level: 'ok',
    });
    const audioBuffer = mediaCache.get(blobId);
    if (!needMediaEntry) {
      return { source: 'ram', audioBuffer, media: null };
    }
    try {
      const media = await withLoadStep(
        `IndexedDB metadata for media map (${shortLoadId(blobId)})`,
        async () => getMediaBlob(blobId),
        {
          depth: 1,
          bytesFrom: (entry) => entry?.blob?.size,
          ...localCacheFallbackOptions({ inMemory: true }),
        }
      );
      throwIfCancelled(isCancelled);
      rememberMediaRevision(audioBuffer, mediaWaveformRevision(media));
      return { source: 'ram', audioBuffer, media };
    } catch (error) {
      if (error?.name === 'StaleAudioLoad') throw error;
      return {
        source: 'ram',
        audioBuffer,
        media: createEphemeralMediaEntry(blobId, localPcmFileName(blobId), audioBuffer, null),
      };
    }
  }

  const canDownload = typeof download === 'function';
  try {
    const media = await withLoadStep(
      `IndexedDB lookup (${shortLoadId(blobId)})`,
      async () => getMediaBlob(blobId),
      {
        depth: 1,
        bytesFrom: (entry) => entry?.blob?.size,
        ...(canDownload ? localCacheFallbackOptions() : {}),
      }
    );
    throwIfCancelled(isCancelled);
    logLoadProgress(`IndexedDB hit (${shortLoadId(blobId)})`, { depth: 1, level: 'ok' });
    const audioBuffer = await withLoadStep(
      `Ensure AudioBuffer in RAM (${shortLoadId(blobId)})`,
      async () => loadAudioBuffer(blobId, media.blob, media),
      {
        depth: 1,
        ...(canDownload ? {
          failureLevel: 'warn',
          formatFailure: (error, label) => (
            `${label}: local audio unusable, downloading compressed file (${error?.message || error})`
          ),
        } : {}),
      }
    );
    throwIfCancelled(isCancelled);
    void touchMediaUsage([blobId]);
    rememberMediaRevision(audioBuffer, mediaWaveformRevision(media));
    if (typeof storeMediaBlob === 'function' && !isPlanarPcmMediaEntry(media) && isOfflinePersistenceEnabled()) {
      scheduleLocalPcmPersist({
        blobId,
        audioBuffer,
        storeMediaBlob,
        fileName: localPcmFileName(blobId),
        onPersistFailed,
        defer: deferPersist,
      });
    }
    if (progressMode === 'split') {
      reportPlayStemEvent('idb-loaded', progressSessionId);
    } else if (progressMode === 'combined') {
      reportPlayStemEvent('settled', progressSessionId);
    }
    return { source: 'idb', audioBuffer, media };
  } catch (localError) {
    if (localError?.name === 'StaleAudioLoad') throw localError;
    if (!canDownload) {
      throw localError;
    }
    if (progressMode === 'split' && expectedSource === 'idb') {
      reportPlayStemEvent('idb-missed', progressSessionId);
    }

    if (progressMode === 'split') reportPlayStemEvent('download-start', progressSessionId);
    let remoteBlob;
    try {
      remoteBlob = await withLoadStep(
        `Download compressed file (${shortLoadId(blobId)})`,
        async () => download(blobId),
        {
          depth: 1,
          bytesFrom: (blob) => blob?.size,
        }
      );
      throwIfCancelled(isCancelled);
    } catch (error) {
      if (progressMode === 'split') reportPlayStemEvent('download-stop', progressSessionId);
      throw error;
    }
    if (progressMode === 'split') {
      reportPlayStemEvent('fetched', progressSessionId);
      reportPlayStemEvent('convert-start', progressSessionId);
    }

    let audioBuffer;
    try {
      audioBuffer = await withLoadStep(
        `Decode compressed audio for RAM (${shortLoadId(blobId)})`,
        async () => decodeRemoteBlobToAudioBuffer({
          blobId,
          remoteBlob,
          decodeAudioFile,
        }),
        { depth: 1 }
      );
      throwIfCancelled(isCancelled);
    } catch (error) {
      if (progressMode === 'split') reportPlayStemEvent('convert-stop', progressSessionId);
      throw error;
    }
    if (progressMode === 'split') {
      reportPlayStemEvent('converted', progressSessionId);
    } else if (progressMode === 'combined') {
      reportPlayStemEvent('settled', progressSessionId);
    }
    mediaCache.set(blobId, audioBuffer);
    if (progressMode === 'split') {
      reportPlayStemEvent('server-cached', progressSessionId);
    }

    if (isOfflinePersistenceEnabled()) {
      scheduleLocalPcmPersist({
        blobId,
        audioBuffer,
        storeMediaBlob,
        fileName: localPcmFileName(blobId),
        onPersistFailed,
        defer: deferPersist,
      });
    }

    return {
      source: 'download',
      audioBuffer,
      media: createEphemeralMediaEntry(blobId, localPcmFileName(blobId), audioBuffer, remoteBlob),
    };
  }
}

async function classifyStemSources({
  ids,
  mediaCache,
  probeStoredBlobIds,
  isCancelled,
}) {
  const cached = [];
  const pending = [];
  ids.forEach((blobId) => {
    if (mediaCache?.has?.(blobId)) cached.push(blobId);
    else pending.push(blobId);
  });

  const sourceById = new Map();
  cached.forEach((blobId) => sourceById.set(blobId, 'ram'));
  const baseCounts = {
    total: ids.length,
    cached: cached.length,
  };

  if (pending.length === 0) {
    return {
      mode: 'split',
      sourceById,
      counts: {
        ...baseCounts,
        classified: true,
        idbTotal: 0,
        fetchTotal: 0,
      },
    };
  }

  let storedIds = null;
  if (typeof probeStoredBlobIds === 'function') {
    try {
      const stored = await probeStoredBlobIds(pending);
      throwIfCancelled(isCancelled);
      storedIds = new Set(Array.isArray(stored) ? stored : []);
    } catch (error) {
      if (error?.name === 'StaleAudioLoad') throw error;
      storedIds = null;
    }
  }

  if (!storedIds) {
    pending.forEach((blobId) => sourceById.set(blobId, 'pending'));
    return {
      mode: 'combined',
      sourceById,
      counts: {
        ...baseCounts,
        classified: false,
        idbTotal: 0,
        fetchTotal: 0,
      },
    };
  }

  let idbTotal = 0;
  let fetchTotal = 0;
  pending.forEach((blobId) => {
    if (storedIds.has(blobId)) {
      sourceById.set(blobId, 'idb');
      idbTotal += 1;
    } else {
      sourceById.set(blobId, 'fetch');
      fetchTotal += 1;
    }
  });

  return {
    mode: 'split',
    sourceById,
    counts: {
      ...baseCounts,
      classified: true,
      idbTotal,
      fetchTotal,
    },
  };
}

export async function loadStemsIntoMediaCache(blobIds, options = {}) {
  const ids = Array.isArray(blobIds) ? blobIds : [];
  const {
    isCancelled = null,
    onStemComplete = null,
    onStemError = null,
    probeStoredBlobIds = null,
    mediaCache = null,
  } = options;

  const progressSessionId = getLoadProgress()?.id ?? null;
  const trackPlayBars = isPlayProgressBars();
  let progressMode = null;
  let sourceById = null;

  let completed = 0;
  const audioBuffers = new Map();
  const mediaEntries = new Map();

  function noteStemFinished(blobId) {
    completed += 1;
    if (!progressMode) {
      updateLoadProgress({
        stemIndex: completed,
        stemTotal: ids.length,
        current: `Loaded ${completed}/${ids.length} stems`,
      });
    }
    onStemComplete?.(completed, ids.length, blobId);
  }

  try {
    if (trackPlayBars) {
      const plan = await classifyStemSources({
        ids,
        mediaCache,
        probeStoredBlobIds,
        isCancelled,
      });
      if (getLoadProgress()?.id === progressSessionId) {
        beginPlayStemProgress(plan.counts, progressSessionId);
        progressMode = plan.mode;
        sourceById = plan.sourceById;
      }
    } else {
      updateLoadProgress({
        phase: 'Audio',
        stemIndex: 0,
        stemTotal: ids.length,
        current: ids.length ? `Loading ${ids.length} stems…` : 'No stems to load',
      });
    }

    await mapPool(ids, async (blobId) => {
      throwIfCancelled(isCancelled);
      let result = null;
      try {
        result = await ensureStemInMediaCache({
          ...options,
          blobId,
          isCancelled,
          deferPersist: true,
          progressMode,
          progressSessionId,
          expectedSource: sourceById?.get(blobId) || null,
        });
      } catch (error) {
        if (error?.name === 'StaleAudioLoad') throw error;
        if (typeof onStemError === 'function') {
          onStemError(error, blobId);
          noteStemFinished(blobId);
          return null;
        }
        throw error;
      }
      if (result?.audioBuffer) {
        audioBuffers.set(blobId, result.audioBuffer);
      }
      if (result?.media) {
        mediaEntries.set(blobId, result.media);
      }
      noteStemFinished(blobId);
      return result;
    }, {
      concurrency: options.concurrency,
      isCancelled,
    });
  } finally {
    flushLocalPcmPersistSoon();
  }

  return { audioBuffers, mediaEntries };
}
