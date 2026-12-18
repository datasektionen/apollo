import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearLastDawShowId,
  DAW_LAST_SHOW_STORAGE_KEY,
  getDawLastShowUserScope,
  readLastDawShowId,
  resolveSelectedDawShow,
  writeLastDawShowId,
} from '../dawLastShow';

describe('dawLastShow storage & priority resolution', () => {
  let store;

  beforeEach(() => {
    store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        store.set(key, String(value));
      },
      removeItem: (key) => {
        store.delete(key);
      },
    };
  });

  it('persists and reads the last opened DAW show scoped per user', () => {
    const alice = { user: { id: 'user-alice', username: 'alice' } };
    const bob = { user: { id: 'user-bob', username: 'bob' } };

    expect(getDawLastShowUserScope(alice)).toBe('user-alice');
    expect(readLastDawShowId(alice)).toBeNull();

    writeLastDawShowId(alice, 'show-3');
    writeLastDawShowId(bob, 'show-1');

    expect(readLastDawShowId(alice)).toBe('show-3');
    expect(readLastDawShowId(bob)).toBe('show-1');

    clearLastDawShowId(alice);
    expect(readLastDawShowId(alice)).toBeNull();
    expect(readLastDawShowId(bob)).toBe('show-1');
  });

  it('handles malformed localStorage safely without throwing', () => {
    store.set(DAW_LAST_SHOW_STORAGE_KEY, '{not-valid-json');
    expect(readLastDawShowId({ user: { id: 'u1' } })).toBeNull();
  });

  it('resolves priority: accessible URL param > selectedShowId > lastShowId > defaultDawShowId > first accessible show', () => {
    const shows = [
      { id: 'show-1', name: 'Priority 1', orderIndex: 0 },
      { id: 'show-2', name: 'Priority 2', orderIndex: 1 },
      { id: 'show-3', name: 'Priority 3', orderIndex: 2 },
    ];

    // First-time visit (no saved show): admin default wins if accessible
    expect(resolveSelectedDawShow({
      selectableShows: shows,
      defaultDawShowId: 'show-2',
    })?.id).toBe('show-2');

    // First-time visit when admin default is inaccessible: first show in priority order wins
    expect(resolveSelectedDawShow({
      selectableShows: shows,
      defaultDawShowId: 'show-restricted',
    })?.id).toBe('show-1');

    // Returning visit: last opened show wins over admin default
    expect(resolveSelectedDawShow({
      selectableShows: shows,
      lastShowId: 'show-3',
      defaultDawShowId: 'show-2',
    })?.id).toBe('show-3');

    // Returning visit when access to last opened show was revoked: falls back to admin default
    expect(resolveSelectedDawShow({
      selectableShows: shows,
      lastShowId: 'show-revoked',
      defaultDawShowId: 'show-2',
    })?.id).toBe('show-2');

    // Deep link ?show= wins over last opened show when accessible
    expect(resolveSelectedDawShow({
      selectableShows: shows,
      urlShowId: 'show-1',
      lastShowId: 'show-3',
      defaultDawShowId: 'show-2',
    })?.id).toBe('show-1');

    // Deep link ?show= to an inaccessible show is ignored in favor of last opened show
    expect(resolveSelectedDawShow({
      selectableShows: shows,
      urlShowId: 'show-secret',
      lastShowId: 'show-3',
      defaultDawShowId: 'show-2',
    })?.id).toBe('show-3');
  });
});
