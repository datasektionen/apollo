import Dexie from 'dexie';
import { createId } from '../utils/id';
import { mediaWaveformRevision, rememberMediaRevision } from './mediaBufferCache';

/**
 * Apollo IndexedDB Database
 * 
 * Stores:
 * - projects: Full project metadata and state
 * - media: Audio blob storage with metadata
 * - undo: Undo/redo history (last 100 actions per project)
 * - exportDirs: Last-used export directory handles
 * - localProjectState: Per-device project UI/playback state
 * - remoteProjects: Remote sync metadata by project id
 * - syncQueue: Pending sync operations for offline replay
 */
class ApolloDB extends Dexie {
  constructor() {
    super('ApolloDB');
    
    this.version(1).stores({
      // Projects table
      // Primary key: projectId
      projects: 'projectId, projectName, lastModified',
      
      // Media blobs table
      // Primary key: blobId
      // Stores audio data as Blob objects
      media: 'blobId, fileName, sampleRate, durationMs, channels, createdAt',
      
      // Undo/redo history table
      // Composite key: [projectId, actionIndex]
      // Stores last 100 actions per project (circular buffer)
      undo: '[projectId+actionIndex], projectId, actionIndex, timestamp',
    });

    this.version(2).stores({
      projects: 'projectId, projectName, lastModified',
      media: 'blobId, fileName, sampleRate, durationMs, channels, createdAt',
      undo: '[projectId+actionIndex], projectId, actionIndex, timestamp',
      exportDirs: 'id, updatedAt',
    });

    this.version(3).stores({
      projects: 'projectId, projectName, lastModified',
      media: 'blobId, fileName, sampleRate, durationMs, channels, createdAt',
      undo: '[projectId+actionIndex], projectId, actionIndex, timestamp',
      exportDirs: 'id, updatedAt',
      remoteProjects: 'projectId, serverProjectId, updatedAt',
      syncQueue: 'id, projectId, status, updatedAt',
    });

    this.version(4).stores({
      projects: 'projectId, projectName, lastModified',
      media: 'blobId, fileName, sampleRate, durationMs, channels, createdAt',
      undo: '[projectId+actionIndex], projectId, actionIndex, timestamp',
      exportDirs: 'id, updatedAt',
      remoteProjects: 'projectId, serverProjectId, updatedAt',
      syncQueue: 'id, projectId, status, updatedAt',
      localProjectState: 'projectId, updatedAt',
    });

    // Rebuildable local derived data, intentionally separate from project/undo/media payloads.
    this.version(5).stores({
      waveformCache: 'key, lastAccess, [lastAccess+key+byteLength]',
    });

    // Offline storage retention metadata, sliding TTL timestamps, and project->blob attribution.
    this.version(6).stores({
      media: 'blobId, fileName, sampleRate, durationMs, channels, createdAt, lastUsedAt',
      waveformCache: 'key, blobId, lastAccess, [lastAccess+key+byteLength]',
      cachedProjectIndex: 'projectId, lastUsedAt',
    }).upgrade(async (tx) => {
      const now = Date.now();
      await tx.table('media').toCollection().modify((row) => {
        if (!Number.isFinite(Number(row.lastUsedAt))) {
          row.lastUsedAt = Number.isFinite(Number(row.createdAt)) ? Number(row.createdAt) : now;
        }
        if (!Number.isFinite(Number(row.byteLength))) {
          row.byteLength = Number(row.blob?.size || 0);
        }
        if (typeof row.remoteBacked !== 'boolean') {
          row.remoteBacked = true;
        }
      });
      await tx.table('waveformCache').toCollection().modify((row) => {
        if (!row.blobId && typeof row.revisionIdentity === 'string') {
          const idx = row.revisionIdentity.indexOf(':');
          if (idx > 0) {
            row.blobId = row.revisionIdentity.slice(0, idx);
          }
        }
      });
    });

    this.waveformCache = this.table('waveformCache');
    this.cachedProjectIndex = this.table('cachedProjectIndex');
    this.projects = this.table('projects');
    this.media = this.table('media');
    this.undo = this.table('undo');
    this.exportDirs = this.table('exportDirs');
    this.remoteProjects = this.table('remoteProjects');
    this.syncQueue = this.table('syncQueue');
    this.localProjectState = this.table('localProjectState');
  }
}

// Singleton instance
export const db = new ApolloDB();

export async function getWaveformCache(key, { signal } = {}) {
  if (!signal) return db.waveformCache.get(key);
  if (signal.aborted) return undefined;
  return db.transaction('r', db.waveformCache, async () => {
    if (signal.aborted) return undefined;
    const transaction = Dexie.currentTransaction;
    const abort = () => transaction?.abort();
    signal.addEventListener('abort', abort, { once: true });
    try {
      const row = await db.waveformCache.get(key);
      return signal.aborted ? undefined : row;
    }
    finally { signal.removeEventListener('abort', abort); }
  });
}

export async function deleteWaveformCache(key) {
  return db.waveformCache.delete(key);
}

export async function touchWaveformCache(key, lastAccess = Date.now()) {
  return db.waveformCache.update(key, { lastAccess });
}

/** Atomic byte-accounted disk LRU. Only small indexed metadata is read during retention. */
export async function putWaveformCache(record, maxBytes = 128 * 1024 * 1024, { signal } = {}) {
  if (signal?.aborted || !Number.isFinite(record.byteLength) || record.byteLength < 0 || record.byteLength > maxBytes) return false;
  return db.transaction('rw', db.waveformCache, async () => {
    if (signal?.aborted) return false;
    const transaction = Dexie.currentTransaction;
    const abort = () => transaction?.abort();
    signal?.addEventListener('abort', abort, { once: true });
    try {
      await db.waveformCache.put(record);
      if (signal?.aborted) return false;
      let bytes = 0;
      const victims = [];
      // Reading full rows here would deserialize every cached pyramid just to evict one.
      await db.waveformCache.orderBy('[lastAccess+key+byteLength]').reverse().eachKey(([, key, byteLength]) => {
        bytes += byteLength;
        if (bytes > maxBytes) victims.push(key);
      });
      if (victims.length) await db.waveformCache.bulkDelete(victims);
      return true;
    } finally { signal?.removeEventListener('abort', abort); }
  });
}

/**
 * Save a project to IndexedDB
 */
export async function saveProject(project) {
  const projectData = {
    ...project,
    lastModified: Date.now(),
  };
  
  await db.projects.put(projectData);
  return projectData;
}

/**
 * Delete a project and its undo history
 */
export async function deleteProject(projectId) {
  await db.transaction('rw', [db.projects, db.undo, db.remoteProjects, db.syncQueue, db.localProjectState], async () => {
    await db.projects.delete(projectId);
    await db.undo.where('projectId').equals(projectId).delete();
    await db.remoteProjects.delete(projectId);
    await db.syncQueue.where('projectId').equals(projectId).delete();
    await db.syncQueue.delete(`${projectId}:pending`);
    await db.localProjectState.delete(projectId);
  });
}

/**
 * Store audio blob in media table
 */
export async function storeMediaBlob(fileName, audioBuffer, blob, blobId = null, options = {}) {
  const id = blobId || createId();
  const now = Date.now();
  
  const mediaData = {
    blobId: id,
    fileName,
    sampleRate: audioBuffer.sampleRate,
    durationMs: (audioBuffer.duration * 1000), // Convert to ms
    channels: audioBuffer.numberOfChannels,
    blob, // Store the actual Blob
    byteLength: Number(blob?.size || 0),
    remoteBacked: options?.remoteBacked !== false,
    waveformRevision: createId(),
    createdAt: now,
    lastUsedAt: now,
  };
  
  await db.media.put(mediaData);
  rememberMediaRevision(audioBuffer, mediaWaveformRevision(mediaData));
  
  return id;
}

export async function touchMediaBlobs(blobIds, now = Date.now()) {
  const uniqueIds = Array.from(new Set((Array.isArray(blobIds) ? blobIds : []).filter(Boolean)));
  if (!uniqueIds.length) return 0;
  let touched = 0;
  await db.transaction('rw', db.media, async () => {
    await Promise.all(uniqueIds.map(async (blobId) => {
      const updated = await db.media.update(blobId, { lastUsedAt: now });
      if (updated) touched += 1;
    }));
  });
  return touched;
}

export async function upsertCachedProjectIndex(entry) {
  if (!entry?.projectId) return null;
  const projectId = String(entry.projectId);
  const now = Number.isFinite(Number(entry.lastUsedAt)) ? Number(entry.lastUsedAt) : Date.now();
  const existing = await db.cachedProjectIndex.get(projectId);
  const mergedBlobIds = Array.from(new Set([
    ...(Array.isArray(entry.blobIds) ? entry.blobIds : (existing?.blobIds || [])),
  ].filter(Boolean)));
  const next = {
    projectId,
    projectName: entry.projectName || existing?.projectName || 'Untitled project',
    musicalNumber: entry.musicalNumber ?? existing?.musicalNumber ?? '',
    showId: entry.showId ?? existing?.showId ?? null,
    showName: entry.showName ?? existing?.showName ?? '',
    blobIds: mergedBlobIds,
    isLocalOnly: typeof entry.isLocalOnly === 'boolean' ? entry.isLocalOnly : Boolean(existing?.isLocalOnly),
    lastUsedAt: Math.max(now, Number(existing?.lastUsedAt || 0)),
    updatedAt: Date.now(),
  };
  await db.cachedProjectIndex.put(next);
  return next;
}

export async function deleteCachedProjectIndex(projectId) {
  if (!projectId) return;
  await db.cachedProjectIndex.delete(String(projectId));
}

/**
 * Retrieve media blob
 */
export async function getMediaBlob(blobId) {
  const media = await db.media.get(blobId);
  if (!media) {
    throw new Error(`Media blob ${blobId} not found`);
  }
  return media;
}

/**
 * Which of these ids already have a media row.
 * Reads primary keys only, so the audio blobs stay unread.
 */
export async function listStoredMediaBlobIds(blobIds) {
  const ids = [];
  const seen = new Set();
  (Array.isArray(blobIds) ? blobIds : []).forEach((blobId) => {
    if (!blobId || seen.has(blobId)) return;
    seen.add(blobId);
    ids.push(blobId);
  });
  if (ids.length === 0) return [];
  return db.media.where('blobId').anyOf(ids).primaryKeys();
}

/**
 * Save undo/redo action (circular buffer, max 100)
 */
export async function saveUndoAction(projectId, action, currentIndex) {
  const actionIndex = currentIndex % 100; // Circular buffer
  
  const undoData = {
    projectId,
    actionIndex,
    action,
    timestamp: Date.now(),
  };
  
  await db.undo.put(undoData);
}

/**
 * Load undo history for a project
 */
export async function loadUndoHistory(projectId) {
  const actions = await db.undo
    .where('projectId')
    .equals(projectId)
    .sortBy('actionIndex');
  
  return actions.map(a => a.action);
}

/**
 * Save directory handle for export location.
 */
export async function saveExportDirectoryHandle(id, handle) {
  await db.exportDirs.put({
    id,
    handle,
    updatedAt: Date.now(),
  });
}

/**
 * Load directory handle for export location.
 */
export async function loadExportDirectoryHandle(id) {
  const row = await db.exportDirs.get(id);
  return row?.handle || null;
}

/**
 * Export utilities
 */

/**
 * Export project as JSON
 * Returns project metadata only (references blobs by ID)
 */
export function exportProjectJSON(project) {
  return JSON.stringify(project, null, 2);
}

/**
 * Save remote project metadata (for hybrid local/server sync)
 */
export async function saveRemoteProjectMeta(meta) {
  if (!meta?.projectId) return;
  await db.remoteProjects.put({
    ...meta,
    updatedAt: Date.now(),
  });
}

export async function loadRemoteProjectMeta(projectId) {
  return await db.remoteProjects.get(projectId);
}

/**
 * Queue or replace pending sync operation for a project.
 * Uses one snapshot-style pending item per project id.
 */
export async function upsertPendingSyncOp(projectId, payload) {
  const id = `${projectId}:pending`;
  await db.syncQueue.put({
    id,
    projectId,
    payload,
    status: 'pending',
    updatedAt: Date.now(),
  });
}

export async function getPendingSyncOp(projectId) {
  const id = `${projectId}:pending`;
  return await db.syncQueue.get(id);
}

export async function clearPendingSyncOp(projectId) {
  const id = `${projectId}:pending`;
  await db.syncQueue.delete(id);
}

export async function loadLocalProjectState(projectId) {
  if (!projectId) return null;
  return await db.localProjectState.get(projectId);
}

export async function saveLocalProjectState(projectId, updates = {}) {
  if (!projectId) return null;
  const existing = await db.localProjectState.get(projectId);
  const next = {
    ...(existing || {}),
    ...updates,
    projectId,
    updatedAt: Date.now(),
  };
  await db.localProjectState.put(next);
  return next;
}
