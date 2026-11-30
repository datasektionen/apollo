import { beforeEach, describe, expect, it, vi } from 'vitest';

const stores = vi.hoisted(() => ({
  media: new Map(),
  waveformCache: new Map(),
  projects: new Map(),
  cachedProjectIndex: new Map(),
  remoteProjects: new Map(),
  syncQueue: new Map(),
  undo: [],
  localProjectState: new Map(),
}));

function makeMapTable(mapRef) {
  return {
    toArray: vi.fn(async () => Array.from(mapRef.values())),
    get: vi.fn(async (id) => mapRef.get(id)),
    put: vi.fn(async (row) => {
      const key = row.blobId || row.projectId || row.key || row.id;
      mapRef.set(key, row);
      return key;
    }),
    update: vi.fn(async (id, patch) => {
      const existing = mapRef.get(id);
      if (!existing) return 0;
      mapRef.set(id, { ...existing, ...patch });
      return 1;
    }),
    delete: vi.fn(async (id) => { mapRef.delete(id); }),
    bulkDelete: vi.fn(async (ids) => { ids.forEach((id) => mapRef.delete(id)); }),
  };
}

vi.mock('../db', () => {
  const media = makeMapTable(stores.media);
  const waveformCache = makeMapTable(stores.waveformCache);
  const projects = makeMapTable(stores.projects);
  const cachedProjectIndex = makeMapTable(stores.cachedProjectIndex);
  const remoteProjects = makeMapTable(stores.remoteProjects);
  const syncQueue = makeMapTable(stores.syncQueue);
  const localProjectState = makeMapTable(stores.localProjectState);
  const undo = {
    where: () => ({
      equals: (pid) => ({
        delete: async () => {
          for (let i = stores.undo.length - 1; i >= 0; i -= 1) {
            if (stores.undo[i].projectId === pid) stores.undo.splice(i, 1);
          }
        },
      }),
    }),
  };

  return {
    db: {
      media,
      waveformCache,
      projects,
      cachedProjectIndex,
      remoteProjects,
      syncQueue,
      undo,
      localProjectState,
      transaction: vi.fn(async (_mode, _tables, fn) => fn()),
    },
    touchMediaBlobs: vi.fn(async (ids, now) => {
      let count = 0;
      ids.forEach((id) => {
        if (stores.media.has(id)) {
          stores.media.set(id, { ...stores.media.get(id), lastUsedAt: now });
          count += 1;
        }
      });
      return count;
    }),
    upsertCachedProjectIndex: vi.fn(async (entry) => {
      const existing = stores.cachedProjectIndex.get(entry.projectId);
      const next = { ...(existing || {}), ...entry };
      stores.cachedProjectIndex.set(entry.projectId, next);
      return next;
    }),
    deleteCachedProjectIndex: vi.fn(async (id) => {
      stores.cachedProjectIndex.delete(id);
    }),
  };
});

import {
  clearAllOfflineStorage,
  evictProjectOfflineStorage,
  getOfflineStorageBreakdown,
  getOfflineStorageSettings,
  isOfflinePersistenceEnabled,
  resetOfflineStorageTestState,
  setOfflineStorageRetention,
  sweepExpiredOfflineStorage,
  touchMediaUsage,
} from '../offlineStorage';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('offlineStorage retention, sliding TTL, and per-project eviction', () => {
  const memStorage = new Map();
  beforeEach(() => {
    memStorage.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
      setItem: (k, v) => { memStorage.set(k, String(v)); },
      removeItem: (k) => { memStorage.delete(k); },
      clear: () => { memStorage.clear(); },
    });
    stores.media.clear();
    stores.waveformCache.clear();
    stores.projects.clear();
    stores.cachedProjectIndex.clear();
    stores.remoteProjects.clear();
    stores.syncQueue.clear();
    stores.undo.length = 0;
    stores.localProjectState.clear();
    resetOfflineStorageTestState();
  });

  it('defaults to 14 days (2 weeks) and supports No storing and Store forever extremes', () => {
    const initial = getOfflineStorageSettings();
    expect(initial.presetId).toBe('14d');
    expect(initial.retentionMode).toBe('ttl');
    expect(initial.retentionMs).toBe(14 * DAY_MS);
    expect(isOfflinePersistenceEnabled()).toBe(true);

    const none = setOfflineStorageRetention('none');
    expect(none.retentionMode).toBe('none');
    expect(isOfflinePersistenceEnabled()).toBe(false);

    const forever = setOfflineStorageRetention('forever');
    expect(forever.retentionMode).toBe('forever');
    expect(forever.retentionMs).toBeNull();
    expect(isOfflinePersistenceEnabled()).toBe(true);
  });

  it('computes deduplicated total bytes and preserves shared blobs when removing one project', async () => {
    const now = Date.now();
    stores.media.set('b-exclusive', { blobId: 'b-exclusive', byteLength: 5_000_000, lastUsedAt: now, remoteBacked: true });
    stores.media.set('b-shared', { blobId: 'b-shared', byteLength: 3_000_000, lastUsedAt: now, remoteBacked: true });
    stores.waveformCache.set('wf-1', { key: 'wf-1', blobId: 'b-exclusive', byteLength: 200_000, lastAccess: now });
    stores.cachedProjectIndex.set('p1', {
      projectId: 'p1', projectName: 'Song A', musicalNumber: '1.0', showName: 'Show 1',
      blobIds: ['b-exclusive', 'b-shared'], lastUsedAt: now, isLocalOnly: false,
    });
    stores.cachedProjectIndex.set('p2', {
      projectId: 'p2', projectName: 'Song B', musicalNumber: '2.0', showName: 'Show 1',
      blobIds: ['b-shared'], lastUsedAt: now, isLocalOnly: false,
    });

    const before = await getOfflineStorageBreakdown();
    expect(before.totalBytes).toBe(8_200_000);
    expect(before.projects).toHaveLength(2);
    expect(before.projects[0].projectId).toBe('p1');
    expect(before.projects[0].totalBytes).toBe(8_200_000);
    expect(before.projects[0].sharedBytes).toBe(3_000_000);

    await evictProjectOfflineStorage('p1');
    expect(stores.media.has('b-exclusive')).toBe(false);
    expect(stores.waveformCache.has('wf-1')).toBe(false);
    expect(stores.media.has('b-shared')).toBe(true);
    expect(stores.cachedProjectIndex.has('p1')).toBe(false);
    expect(stores.cachedProjectIndex.has('p2')).toBe(true);
  });

  it('resets TTL on clip usage and expires only stale unprotected blobs during sweep', async () => {
    const now = Date.now();
    const stale = now - (20 * DAY_MS);
    stores.media.set('b-stale', { blobId: 'b-stale', byteLength: 1_000_000, lastUsedAt: stale, remoteBacked: true });
    stores.media.set('b-used', { blobId: 'b-used', byteLength: 1_000_000, lastUsedAt: stale, remoteBacked: true });
    stores.media.set('b-dirty', { blobId: 'b-dirty', byteLength: 1_000_000, lastUsedAt: stale, remoteBacked: true });
    stores.syncQueue.set('p-dirty:pending', {
      id: 'p-dirty:pending',
      projectId: 'p-dirty',
      payload: { tracks: [{ clips: [{ blobId: 'b-dirty' }] }] },
    });

    await touchMediaUsage(['b-used'], { force: true });
    expect(stores.media.get('b-used').lastUsedAt).toBeGreaterThan(now - 5000);

    await sweepExpiredOfflineStorage(now);
    expect(stores.media.has('b-stale')).toBe(false);
    expect(stores.media.has('b-used')).toBe(true);
    expect(stores.media.has('b-dirty')).toBe(true);
  });

  it('protects unsynced projects on clearAllOfflineStorage', async () => {
    const now = Date.now();
    stores.media.set('b-ok', { blobId: 'b-ok', byteLength: 2_000_000, lastUsedAt: now, remoteBacked: true });
    stores.media.set('b-dirty', { blobId: 'b-dirty', byteLength: 1_000_000, lastUsedAt: now, remoteBacked: true });
    stores.cachedProjectIndex.set('p-ok', { projectId: 'p-ok', projectName: 'Clean', blobIds: ['b-ok'], lastUsedAt: now });
    stores.cachedProjectIndex.set('p-dirty', { projectId: 'p-dirty', projectName: 'Dirty', blobIds: ['b-dirty'], lastUsedAt: now });
    stores.syncQueue.set('p-dirty:pending', {
      id: 'p-dirty:pending',
      projectId: 'p-dirty',
      payload: { tracks: [{ clips: [{ blobId: 'b-dirty' }] }] },
    });

    const result = await clearAllOfflineStorage();
    expect(result.removedBlobs).toBe(1);
    expect(result.keptProtectedProjects).toBe(1);
    expect(stores.media.has('b-ok')).toBe(false);
    expect(stores.media.has('b-dirty')).toBe(true);
  });
});
