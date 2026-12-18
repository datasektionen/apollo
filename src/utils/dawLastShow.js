export const DAW_LAST_SHOW_STORAGE_KEY = 'apollo.dawLastShow';

export function getDawLastShowUserScope(session) {
  const raw = session?.user?.id || session?.user?.username || '';
  const normalized = String(raw).trim();
  return normalized || 'anonymous';
}

function normalizeShowId(value) {
  const normalized = String(value ?? '').trim();
  return normalized || null;
}

function readStorageMap() {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return {};
    }
    const raw = localStorage.getItem(DAW_LAST_SHOW_STORAGE_KEY);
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
    localStorage.setItem(DAW_LAST_SHOW_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/privacy failures; DAW still works in memory.
  }
}

export function readLastDawShowId(session) {
  const scope = getDawLastShowUserScope(session);
  const map = readStorageMap();
  const entry = map[scope];
  if (typeof entry === 'string') {
    return normalizeShowId(entry);
  }
  if (entry && typeof entry === 'object') {
    return normalizeShowId(entry.showId);
  }
  return null;
}

export function writeLastDawShowId(session, showId) {
  const normalizedShowId = normalizeShowId(showId);
  if (!normalizedShowId) return;
  const scope = getDawLastShowUserScope(session);
  const map = readStorageMap();
  map[scope] = {
    showId: normalizedShowId,
    savedAt: Date.now(),
  };
  writeStorageMap(map);
}

export function clearLastDawShowId(session) {
  const scope = getDawLastShowUserScope(session);
  const map = readStorageMap();
  if (!Object.prototype.hasOwnProperty.call(map, scope)) return;
  delete map[scope];
  writeStorageMap(map);
}

export function resolveSelectedDawShow({
  selectableShows = [],
  urlShowId = null,
  selectedShowId = '',
  lastShowId = null,
  defaultDawShowId = null,
} = {}) {
  if (!Array.isArray(selectableShows) || selectableShows.length === 0) {
    return null;
  }

  const findAccessible = (candidateId) => {
    const normalized = normalizeShowId(candidateId);
    if (!normalized) return null;
    return selectableShows.find((show) => String(show?.id || '') === normalized) || null;
  };

  return (
    findAccessible(urlShowId)
    || findAccessible(selectedShowId)
    || findAccessible(lastShowId)
    || findAccessible(defaultDawShowId)
    || selectableShows[0]
    || null
  );
}
