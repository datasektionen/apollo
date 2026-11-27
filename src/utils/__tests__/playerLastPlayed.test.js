import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PLAYER_COLLECTION_TYPES } from '../../types/player';
import {
  PLAYER_LAST_PLAYED_STORAGE_KEY,
  clearLastPlayedState,
  getLastPlayedUserScope,
  readLastPlayedState,
  resolveRestoredPlayback,
  writeLastPlayedState,
} from '../playerLastPlayed';

describe('playerLastPlayed storage & restoration', () => {
  let store;

  beforeEach(() => {
    store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    };
  });

  afterEach(() => {
    store.clear();
  });

  it('scopes storage per user and clamps saved timestamps', () => {
    const userA = { user: { id: 'user-a', username: 'alice' } };
    const userB = { user: { id: 'user-b', username: 'bob' } };

    expect(getLastPlayedUserScope(userA)).toBe('user-a');
    expect(getLastPlayedUserScope({ user: { username: 'carol' } })).toBe('carol');
    expect(getLastPlayedUserScope(null)).toBe('anonymous');

    writeLastPlayedState(userA, {
      item: {
        id: 'mix-1',
        mixId: 'mix-1',
        projectId: 'proj-1',
        presetId: 'tutti',
        name: 'Opening Number',
        showId: 'show-1',
        showName: 'Show One',
        durationMs: 120000,
      },
      collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
      collectionId: 'show:show-1',
      positionSec: 42.3456,
      durationSec: 120,
    });

    writeLastPlayedState(userB, {
      item: {
        id: 'mix-2',
        mixId: 'mix-2',
        projectId: 'proj-2',
        presetId: 'practice',
        name: 'Tenor Line',
        durationMs: 60000,
      },
      collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
      collectionId: 'pl-1',
      positionSec: 999,
      durationSec: 60,
    });

    const savedA = readLastPlayedState(userA);
    const savedB = readLastPlayedState(userB);

    expect(savedA).toEqual(expect.objectContaining({
      collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
      collectionId: 'show:show-1',
      positionSec: 42.346,
      durationSec: 120,
    }));
    expect(savedA.item.name).toBe('Opening Number');

    expect(savedB).toEqual(expect.objectContaining({
      collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
      collectionId: 'pl-1',
      positionSec: 60,
      durationSec: 60,
    }));

    clearLastPlayedState(userA);
    expect(readLastPlayedState(userA)).toBeNull();
    expect(readLastPlayedState(userB)).not.toBeNull();

    // Invalid item without projectId/presetId should be ignored
    writeLastPlayedState(userA, { item: { id: 'broken' }, positionSec: 10 });
    expect(readLastPlayedState(userA)).toBeNull();
    expect(JSON.parse(store.get(PLAYER_LAST_PLAYED_STORAGE_KEY))).not.toHaveProperty('user-a');
  });

  it('restores a playlist item after reorder using fresh server metadata and saved timestamp', () => {
    const saved = {
      item: {
        id: 'mix-2',
        mixId: 'mix-2',
        projectId: 'proj-2',
        presetId: 'practice',
        name: 'Old Name',
        playlistItemId: 'pi-2',
        durationMs: 90000,
      },
      collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
      collectionId: 'pl-1',
      positionSec: 31.25,
      durationSec: 90,
    };

    const restored = resolveRestoredPlayback(saved, {
      playlists: [{ id: 'pl-1', name: 'Rehearsal' }],
      playlistItemsByPlaylistId: {
        'pl-1': [
          {
            id: 'pi-1',
            mixId: 'mix-1',
            mix: { id: 'mix-1', projectId: 'proj-1', presetId: 'tutti', name: 'Track One', durationMs: 60000 },
          },
          {
            id: 'pi-2',
            mixId: 'mix-2',
            mix: {
              id: 'mix-2',
              projectId: 'proj-2',
              presetId: 'practice',
              name: 'Renamed Tenor Line',
              showId: 'show-2',
              showName: 'Show Two',
              durationMs: 90000,
            },
          },
        ],
      },
    });

    expect(restored).not.toBeNull();
    expect(restored.collectionType).toBe(PLAYER_COLLECTION_TYPES.PLAYLIST);
    expect(restored.collectionId).toBe('pl-1');
    expect(restored.index).toBe(1);
    expect(restored.item.name).toBe('Renamed Tenor Line');
    expect(restored.item.showName).toBe('Show Two');
    expect(restored.positionSec).toBe(31.25);
    expect(restored.durationSec).toBe(90);
    expect(restored.queue).toHaveLength(2);
  });

  it('restores a Tutti show song and falls back cleanly when a root mix moved to a playlist', () => {
    const tuttiRestored = resolveRestoredPlayback({
      item: {
        id: 'tutti-2',
        mixId: 'tutti-2',
        projectId: 'proj-2',
        presetId: 'tutti',
        name: 'Finale',
        showId: 'show-1',
        durationMs: 180000,
      },
      collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
      collectionId: 'show:show-1',
      positionSec: 75,
      durationSec: 180,
    }, {
      tuttiShows: [
        {
          id: 'show-1',
          name: 'Show One',
          mixes: [
            { id: 'tutti-1', projectId: 'proj-1', presetId: 'tutti', name: 'Overture', showId: 'show-1', showName: 'Show One', durationMs: 100000 },
            { id: 'tutti-2', projectId: 'proj-2', presetId: 'tutti', name: 'Finale', showId: 'show-1', showName: 'Show One', durationMs: 180000 },
          ],
        },
      ],
    });

    expect(tuttiRestored).not.toBeNull();
    expect(tuttiRestored.index).toBe(1);
    expect(tuttiRestored.positionSec).toBe(75);
    expect(tuttiRestored.queue).toHaveLength(2);

    const movedMixRestored = resolveRestoredPlayback({
      item: {
        id: 'mix-root',
        mixId: 'mix-root',
        projectId: 'proj-9',
        presetId: 'practice',
        name: 'Moved Mix',
        durationMs: 50000,
      },
      collectionType: PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES,
      collectionId: 'root',
      positionSec: 12,
      durationSec: 50,
    }, {
      myMixes: [],
      playlists: [{ id: 'pl-new', name: 'Destination' }],
      playlistItemsByPlaylistId: {
        'pl-new': [
          {
            id: 'pi-9',
            mixId: 'mix-root',
            mix: { id: 'mix-root', projectId: 'proj-9', presetId: 'practice', name: 'Moved Mix', durationMs: 50000 },
          },
        ],
      },
    });

    expect(movedMixRestored).not.toBeNull();
    expect(movedMixRestored.collectionType).toBe(PLAYER_COLLECTION_TYPES.PLAYLIST);
    expect(movedMixRestored.collectionId).toBe('pl-new');
    expect(movedMixRestored.positionSec).toBe(12);
  });

  it('returns null when the saved song was deleted or access was revoked', () => {
    const restored = resolveRestoredPlayback({
      item: {
        id: 'mix-gone',
        mixId: 'mix-gone',
        projectId: 'proj-gone',
        presetId: 'practice',
        name: 'Deleted Song',
      },
      collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
      collectionId: 'pl-deleted',
      positionSec: 20,
      durationSec: 100,
    }, {
      playlists: [],
      playlistItemsByPlaylistId: {},
      myMixes: [],
      tuttiShows: [],
      globalMixes: [],
    });

    expect(restored).toBeNull();
  });
});
