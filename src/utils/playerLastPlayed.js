import { createQueueItemFromMix, PLAYER_COLLECTION_TYPES } from '../types/player';
import { buildMyDeviceQueue } from './playerLibrary';

export const PLAYER_LAST_PLAYED_STORAGE_KEY = 'apollo.playerLastPlayed';

export function getLastPlayedUserScope(session) {
  const raw = session?.user?.id || session?.user?.username || '';
  const normalized = String(raw).trim();
  return normalized || 'anonymous';
}

export function serializePlaybackItem(item) {
  if (!item || typeof item !== 'object') return null;
  if (!item.projectId || !item.presetId) return null;
  return {
    id: String(item.id || ''),
    mixId: String(item.mixId || ''),
    projectId: String(item.projectId),
    presetId: String(item.presetId),
    presetVariantKey: item.presetVariantKey ?? null,
    name: String(item.name || item.projectName || ''),
    projectName: String(item.projectName || ''),
    musicalNumber: String(item.musicalNumber || ''),
    showId: String(item.showId || ''),
    showName: String(item.showName || ''),
    durationMs: Math.max(0, Number(item.durationMs) || 0),
    canWrite: Boolean(item.canWrite),
    collectionType: item.collectionType || null,
    collectionId: item.collectionId != null ? String(item.collectionId) : null,
    playlistItemId: item.playlistItemId != null ? String(item.playlistItemId) : null,
  };
}

function readStorageMap() {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return {};
    }
    const raw = localStorage.getItem(PLAYER_LAST_PLAYED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeStorageMap(map) {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return;
    localStorage.setItem(PLAYER_LAST_PLAYED_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/privacy failures; playback still works in memory.
  }
}

export function readLastPlayedState(session) {
  const scope = getLastPlayedUserScope(session);
  const map = readStorageMap();
  const record = map[scope];
  if (!record || typeof record !== 'object' || !record.item?.projectId) {
    return null;
  }
  const durationSec = Math.max(0, Number(record.durationSec) || (Number(record.item.durationMs) || 0) / 1000);
  const rawPositionSec = Math.max(0, Number(record.positionSec) || 0);
  const positionSec = durationSec > 0 ? Math.min(durationSec, rawPositionSec) : rawPositionSec;
  return {
    item: record.item,
    collectionType: record.collectionType || record.item.collectionType || null,
    collectionId: record.collectionId != null
      ? String(record.collectionId)
      : (record.item.collectionId != null ? String(record.item.collectionId) : null),
    positionSec,
    durationSec,
    savedAt: Number(record.savedAt) || 0,
  };
}

export function writeLastPlayedState(session, {
  item,
  collectionType = null,
  collectionId = null,
  positionSec = 0,
  durationSec = 0,
} = {}) {
  const serialized = serializePlaybackItem(item);
  if (!serialized) return;
  const scope = getLastPlayedUserScope(session);
  const safeDuration = Math.max(0, Number(durationSec) || (serialized.durationMs / 1000));
  const rawPosition = Math.max(0, Number(positionSec) || 0);
  const clampedPosition = safeDuration > 0 ? Math.min(safeDuration, rawPosition) : rawPosition;
  const map = readStorageMap();
  map[scope] = {
    item: serialized,
    collectionType: collectionType || serialized.collectionType || null,
    collectionId: collectionId != null
      ? String(collectionId)
      : (serialized.collectionId != null ? String(serialized.collectionId) : null),
    positionSec: Math.round(clampedPosition * 1000) / 1000,
    durationSec: Math.round(safeDuration * 1000) / 1000,
    savedAt: Date.now(),
  };
  writeStorageMap(map);
}

export function clearLastPlayedState(session) {
  const scope = getLastPlayedUserScope(session);
  const map = readStorageMap();
  if (!Object.prototype.hasOwnProperty.call(map, scope)) return;
  delete map[scope];
  writeStorageMap(map);
}

export function buildPlaylistQueueItems(playlistItems = [], playlistId = null) {
  const normalizedPlaylistId = playlistId != null ? String(playlistId) : null;
  return (playlistItems || [])
    .filter((item) => !item?.unavailable && item?.mix)
    .map((item) => {
      const queueItem = createQueueItemFromMix(
        item.mix,
        PLAYER_COLLECTION_TYPES.PLAYLIST,
        normalizedPlaylistId
      );
      return queueItem
        ? { ...queueItem, playlistItemId: String(item.id) }
        : null;
    })
    .filter(Boolean);
}

export function buildShowQueueItems(show) {
  if (!show) return [];
  const collectionId = `show:${show.id}`;
  return (show.mixes || [])
    .map((mix) => createQueueItemFromMix(mix, PLAYER_COLLECTION_TYPES.TUTTI, collectionId))
    .filter(Boolean);
}

function finalizeRestored({
  saved,
  collectionType,
  collectionId,
  queue,
  index,
}) {
  const item = queue[index];
  if (!item) return null;
  const durationSec = Math.max(
    0,
    Number(item.durationMs || 0) / 1000
  ) || Math.max(0, Number(saved.durationSec) || 0);
  const rawPos = Math.max(0, Number(saved.positionSec) || 0);
  const positionSec = durationSec > 0 ? Math.min(durationSec, rawPos) : rawPos;
  return {
    item,
    queue,
    index,
    collectionType,
    collectionId,
    positionSec,
    durationSec,
  };
}

export function resolveRestoredPlayback(saved, {
  playlists = [],
  playlistItemsByPlaylistId = {},
  myMixes = [],
  tuttiShows = [],
  globalMixes = [],
} = {}) {
  if (!saved?.item) return null;
  const target = saved.item;
  const savedType = saved.collectionType || target.collectionType || null;
  const savedCollectionId = saved.collectionId != null
    ? String(saved.collectionId)
    : (target.collectionId != null ? String(target.collectionId) : null);

  // 1. Try exact saved collection first
  if (savedType === PLAYER_COLLECTION_TYPES.PLAYLIST && savedCollectionId) {
    const playlist = playlists.find((p) => String(p.id) === savedCollectionId);
    if (playlist) {
      const rawItems = playlistItemsByPlaylistId[playlist.id]
        || playlistItemsByPlaylistId[String(playlist.id)]
        || [];
      const queue = buildPlaylistQueueItems(rawItems, playlist.id);
      let idx = -1;
      if (target.playlistItemId) {
        idx = queue.findIndex((candidate) => String(candidate.playlistItemId || '') === String(target.playlistItemId));
      }
      if (idx < 0 && target.mixId) {
        idx = queue.findIndex((candidate) => String(candidate.mixId || '') === String(target.mixId));
      }
      if (idx >= 0) {
        return finalizeRestored({
          saved,
          collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
          collectionId: String(playlist.id),
          queue,
          index: idx,
        });
      }
    }
  }

  if (savedType === PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES) {
    const folderId = savedCollectionId && savedCollectionId !== 'root' ? savedCollectionId : null;
    const queue = buildMyDeviceQueue(myMixes, folderId);
    const idx = queue.findIndex((candidate) => (
      (target.mixId && String(candidate.mixId || '') === String(target.mixId))
      || (target.id && String(candidate.id || '') === String(target.id))
    ));
    if (idx >= 0) {
      return finalizeRestored({
        saved,
        collectionType: PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES,
        collectionId: folderId || 'root',
        queue,
        index: idx,
      });
    }
  }

  if (savedType === PLAYER_COLLECTION_TYPES.TUTTI) {
    const showIdFromCollection = savedCollectionId && savedCollectionId.startsWith('show:')
      ? savedCollectionId.slice('show:'.length)
      : (target.showId || '');
    const show = tuttiShows.find((candidate) => String(candidate.id) === String(showIdFromCollection)) || null;
    if (show) {
      const queue = buildShowQueueItems(show);
      const idx = queue.findIndex((candidate) => (
        (target.mixId && String(candidate.mixId || '') === String(target.mixId))
        || String(candidate.projectId || '') === String(target.projectId || '')
      ));
      if (idx >= 0) {
        return finalizeRestored({
          saved,
          collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
          collectionId: `show:${show.id}`,
          queue,
          index: idx,
        });
      }
    }
  }

  if (savedType === PLAYER_COLLECTION_TYPES.GLOBAL) {
    const queue = (globalMixes || [])
      .map((mix) => createQueueItemFromMix(mix, PLAYER_COLLECTION_TYPES.GLOBAL, 'global'))
      .filter(Boolean);
    const idx = queue.findIndex((candidate) => (
      (target.mixId && String(candidate.mixId || '') === String(target.mixId))
      || (target.id && String(candidate.id || '') === String(target.id))
    ));
    if (idx >= 0) {
      return finalizeRestored({
        saved,
        collectionType: PLAYER_COLLECTION_TYPES.GLOBAL,
        collectionId: 'global',
        queue,
        index: idx,
      });
    }
  }

  // 2. Fallback: locate mix if it was moved between folders/playlists
  if (target.mixId) {
    const ownedMix = (myMixes || []).find((m) => String(m.id) === String(target.mixId));
    if (ownedMix) {
      const folderId = ownedMix.folderId || null;
      const queue = buildMyDeviceQueue(myMixes, folderId);
      const idx = queue.findIndex((candidate) => String(candidate.mixId || '') === String(ownedMix.id));
      if (idx >= 0) {
        return finalizeRestored({
          saved,
          collectionType: PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES,
          collectionId: folderId || 'root',
          queue,
          index: idx,
        });
      }
    }

    for (const playlist of playlists || []) {
      const rawItems = playlistItemsByPlaylistId[playlist.id]
        || playlistItemsByPlaylistId[String(playlist.id)]
        || [];
      const queue = buildPlaylistQueueItems(rawItems, playlist.id);
      const idx = queue.findIndex((candidate) => String(candidate.mixId || '') === String(target.mixId));
      if (idx >= 0) {
        return finalizeRestored({
          saved,
          collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
          collectionId: String(playlist.id),
          queue,
          index: idx,
        });
      }
    }
  }

  // 3. Fallback: match Tutti show track by projectId (for tutti presets)
  if (target.projectId && (target.presetId === 'tutti' || target.presetId === 'full' || target.presetId === 'all_parts')) {
    for (const show of tuttiShows || []) {
      const queue = buildShowQueueItems(show);
      const idx = queue.findIndex((candidate) => String(candidate.projectId || '') === String(target.projectId));
      if (idx >= 0) {
        return finalizeRestored({
          saved,
          collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
          collectionId: `show:${show.id}`,
          queue,
          index: idx,
        });
      }
    }
  }

  // 4. Fallback: global mixes
  if (target.mixId) {
    const queue = (globalMixes || [])
      .map((mix) => createQueueItemFromMix(mix, PLAYER_COLLECTION_TYPES.GLOBAL, 'global'))
      .filter(Boolean);
    const idx = queue.findIndex((candidate) => String(candidate.mixId || '') === String(target.mixId));
    if (idx >= 0) {
      return finalizeRestored({
        saved,
        collectionType: PLAYER_COLLECTION_TYPES.GLOBAL,
        collectionId: 'global',
        queue,
        index: idx,
      });
    }
  }

  return null;
}
