import { db, touchMediaBlobs, upsertCachedProjectIndex, deleteCachedProjectIndex } from './db';
import { detectPlatform, isNativePlatform, isStandaloneApp } from '../utils/platform';

const STORAGE_SETTINGS_KEY = 'apollo.offlineStorage.v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const SAFARI_ITP_MAX_RETENTION_MS = 7 * DAY_MS;
const TOUCH_COOLDOWN_MS = 5 * 60 * 1000;

export const OFFLINE_STORAGE_RETENTION_PRESETS = [
  { id: 'none', label: 'No storing', mode: 'none', retentionMs: 0 },
  { id: '1d', label: '1 day', mode: 'ttl', retentionMs: 1 * DAY_MS },
  { id: '3d', label: '3 days', mode: 'ttl', retentionMs: 3 * DAY_MS },
  { id: '7d', label: '1 week', mode: 'ttl', retentionMs: 7 * DAY_MS },
  { id: '14d', label: '2 weeks (Default)', mode: 'ttl', retentionMs: 14 * DAY_MS },
  { id: '30d', label: '1 month', mode: 'ttl', retentionMs: 30 * DAY_MS },
  { id: '90d', label: '3 months', mode: 'ttl', retentionMs: 90 * DAY_MS },
  { id: 'forever', label: 'Store forever', mode: 'forever', retentionMs: null },
];

export const DEFAULT_OFFLINE_RETENTION_PRESET_ID = '14d';
export const SAFARI_WEB_DEFAULT_RETENTION_PRESET_ID = '7d';

const PRESET_BY_ID = new Map(OFFLINE_STORAGE_RETENTION_PRESETS.map((preset) => [preset.id, preset]));
const settingsListeners = new Set();
const changeListeners = new Set();
const lastBlobTouchById = new Map();
const activeProjectIds = new Set();
let runtimeStorageUnavailable = false;

function isJsdomEnvironment() {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
}

function isIndexedDbSupportedByBrowser() {
  if (typeof window === 'undefined') return true;
  if (isJsdomEnvironment()) return true;
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

export function getOfflineStorageCapabilities(envOverride = null) {
  const detected = envOverride?.platform || detectPlatform();
  const os = envOverride?.os ?? detected.os;
  const browser = envOverride?.browser ?? detected.browser;
  const isNative = envOverride?.isNative ?? isNativePlatform();
  const isStandalone = envOverride?.isStandalone ?? isStandaloneApp();
  const indexedDBAvailable = envOverride?.indexedDBAvailable ?? (!runtimeStorageUnavailable && isIndexedDbSupportedByBrowser());

  if (!indexedDBAvailable) {
    return {
      os,
      browser,
      isNative,
      isStandalone,
      canStore: false,
      canConfigure: false,
      isSafariWebKitCapped: false,
      maxRetentionMs: 0,
      defaultPresetId: 'none',
      availablePresets: [],
      limitationReason: 'unavailable',
      limitationTitle: 'Offline storage isn\'t available in this browser',
      limitationMessage: 'This browser session is blocking persistent site storage (for example, in Private Browsing or with site data disabled). Audio stays in memory while Apollo is open and is cleared when you leave.',
    };
  }

  // Non-standalone Safari on macOS and all non-standalone iOS/iPadOS browsers (all use WebKit)
  // enforce WebKit ITP 7-day script-writable storage eviction.
  const isSafariWebKitCapped = !isNative && !isStandalone && (os === 'ios' || browser === 'safari');
  const maxRetentionMs = isSafariWebKitCapped ? SAFARI_ITP_MAX_RETENTION_MS : null;
  const defaultPresetId = isSafariWebKitCapped
    ? SAFARI_WEB_DEFAULT_RETENTION_PRESET_ID
    : DEFAULT_OFFLINE_RETENTION_PRESET_ID;

  const availablePresets = OFFLINE_STORAGE_RETENTION_PRESETS
    .filter((preset) => {
      if (maxRetentionMs == null) return true;
      if (preset.mode === 'none') return true;
      if (preset.mode === 'forever') return false;
      return Number(preset.retentionMs) <= maxRetentionMs;
    })
    .map((preset) => {
      const baseLabel = preset.label.replace(/\s*\(Default\)$/i, '');
      return {
        ...preset,
        label: preset.id === defaultPresetId ? `${baseLabel} (Default)` : baseLabel,
      };
    });

  let limitationReason = null;
  let limitationTitle = null;
  let limitationMessage = null;
  if (isSafariWebKitCapped) {
    limitationReason = os === 'ios' ? 'safari-ios-browser' : 'safari-macos-browser';
    limitationTitle = 'Limited to 7 days in Safari web tabs';
    limitationMessage = os === 'ios'
      ? 'Safari and iOS browsers automatically clear website storage after 7 days of inactivity, so longer options aren\'t available here. Add Apollo to your Home Screen to store audio for longer or forever.'
      : 'Safari automatically clears website storage after 7 days of inactivity, so longer options aren\'t available here. Add Apollo to your Dock or use Chrome/Firefox to store audio for longer or forever.';
  }

  return {
    os,
    browser,
    isNative,
    isStandalone,
    canStore: true,
    canConfigure: true,
    isSafariWebKitCapped,
    maxRetentionMs,
    defaultPresetId,
    availablePresets,
    limitationReason,
    limitationTitle,
    limitationMessage,
  };
}

export async function probeOfflineStorageAvailability() {
  let available = isIndexedDbSupportedByBrowser();
  if (available && typeof db?.open === 'function' && !isJsdomEnvironment()) {
    try {
      await db.open();
    } catch {
      available = false;
    }
  }
  if (available && typeof localStorage !== 'undefined') {
    try {
      const probeKey = 'apollo.offlineStorage.probe';
      localStorage.setItem(probeKey, '1');
      localStorage.removeItem(probeKey);
    } catch {
      available = false;
    }
  }

  const prevUnavailable = runtimeStorageUnavailable;
  runtimeStorageUnavailable = !available;
  if (prevUnavailable !== runtimeStorageUnavailable) {
    notifySettingsChanged(getOfflineStorageSettings());
  }

  let persisted = false;
  if (available && typeof navigator !== 'undefined' && typeof navigator.storage?.persisted === 'function') {
    try {
      persisted = Boolean(await navigator.storage.persisted());
    } catch {
      persisted = false;
    }
  }

  return {
    available,
    persisted,
    capabilities: getOfflineStorageCapabilities(),
  };
}

function resolvePreset(presetId, capabilities = getOfflineStorageCapabilities()) {
  if (!capabilities.canStore) {
    return PRESET_BY_ID.get('none');
  }
  const allowedById = new Map(capabilities.availablePresets.map((preset) => [preset.id, preset]));
  if (allowedById.has(presetId)) {
    return allowedById.get(presetId);
  }
  const requested = PRESET_BY_ID.get(presetId);
  if (requested && capabilities.maxRetentionMs != null) {
    // Clamp previously saved longer/forever presets to the maximum honest preset for this browser
    return allowedById.get(capabilities.defaultPresetId) || capabilities.availablePresets[capabilities.availablePresets.length - 1];
  }
  return allowedById.get(capabilities.defaultPresetId) || PRESET_BY_ID.get(DEFAULT_OFFLINE_RETENTION_PRESET_ID);
}

export function getOfflineStorageSettings(envOverride = null) {
  const capabilities = getOfflineStorageCapabilities(envOverride);
  if (!capabilities.canStore) {
    const none = PRESET_BY_ID.get('none');
    return {
      presetId: none.id,
      retentionMode: none.mode,
      retentionMs: none.retentionMs,
      label: none.label,
    };
  }
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_SETTINGS_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      const preset = resolvePreset(parsed?.presetId, capabilities);
      return {
        presetId: preset.id,
        retentionMode: preset.mode,
        retentionMs: preset.retentionMs,
        label: preset.label,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  const fallback = resolvePreset(capabilities.defaultPresetId, capabilities);
  return {
    presetId: fallback.id,
    retentionMode: fallback.mode,
    retentionMs: fallback.retentionMs,
    label: fallback.label,
  };
}

export function isOfflinePersistenceEnabled(envOverride = null) {
  const capabilities = getOfflineStorageCapabilities(envOverride);
  if (!capabilities.canStore) return false;
  return getOfflineStorageSettings(envOverride).retentionMode !== 'none';
}

export function subscribeOfflineStorageSettings(listener) {
  if (typeof listener !== 'function') return () => {};
  settingsListeners.add(listener);
  return () => settingsListeners.delete(listener);
}

export function subscribeOfflineStorageChanges(listener) {
  if (typeof listener !== 'function') return () => {};
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

function notifySettingsChanged(nextSettings) {
  settingsListeners.forEach((listener) => {
    try { listener(nextSettings); } catch { /* ignore */ }
  });
}

function notifyStorageChanged(event = {}) {
  changeListeners.forEach((listener) => {
    try { listener(event); } catch { /* ignore */ }
  });
}

export function setOfflineStorageRetention(presetId, envOverride = null) {
  const capabilities = getOfflineStorageCapabilities(envOverride);
  const prev = getOfflineStorageSettings(envOverride);
  const preset = resolvePreset(presetId, capabilities);
  const next = {
    presetId: preset.id,
    retentionMode: preset.mode,
    retentionMs: preset.retentionMs,
    label: preset.label,
  };
  if (capabilities.canStore) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify({ presetId: preset.id }));
      }
    } catch {
      // Ignore storage write errors
    }
  }
  if (preset.mode === 'forever' && typeof navigator !== 'undefined' && typeof navigator.storage?.persist === 'function') {
    Promise.resolve(navigator.storage.persist()).catch(() => {});
  }
  notifySettingsChanged(next);

  const shortenedTtl = (
    next.retentionMode === 'ttl'
    && (
      prev.retentionMode === 'forever'
      || (prev.retentionMode === 'ttl' && next.retentionMs < prev.retentionMs)
    )
  );
  if (shortenedTtl) {
    void sweepExpiredOfflineStorage();
  }
  return next;
}

export function registerActiveOfflineProject(projectId) {
  if (!projectId) return () => {};
  const id = String(projectId);
  activeProjectIds.add(id);
  return () => activeProjectIds.delete(id);
}

export function extractSnapshotBlobIds(snapshot) {
  const ids = new Set();
  const tracks = Array.isArray(snapshot?.tracks) ? snapshot.tracks : [];
  for (const track of tracks) {
    const clips = Array.isArray(track?.clips) ? track.clips : [];
    for (const clip of clips) {
      if (clip?.blobId) ids.add(String(clip.blobId));
    }
  }
  return Array.from(ids);
}

export function touchMediaUsage(blobIds, { force = false } = {}) {
  const now = Date.now();
  const toTouch = [];
  for (const rawId of (Array.isArray(blobIds) ? blobIds : [])) {
    if (!rawId) continue;
    const blobId = String(rawId);
    const last = lastBlobTouchById.get(blobId) || 0;
    if (force || (now - last) >= TOUCH_COOLDOWN_MS) {
      lastBlobTouchById.set(blobId, now);
      toTouch.push(blobId);
    }
  }
  if (!toTouch.length) return Promise.resolve(0);
  return touchMediaBlobs(toTouch, now).catch(() => 0);
}

export async function recordProjectMediaUsage({
  projectId,
  projectName = '',
  musicalNumber = '',
  showId = null,
  showName = '',
  snapshot = null,
  blobIds = null,
  isLocalOnly = false,
} = {}) {
  const normalizedProjectId = String(projectId || snapshot?.projectId || '').trim();
  const collectedBlobIds = Array.from(new Set([
    ...(Array.isArray(blobIds) ? blobIds : []),
    ...(snapshot ? extractSnapshotBlobIds(snapshot) : []),
  ].filter(Boolean).map(String)));

  if (collectedBlobIds.length) {
    void touchMediaUsage(collectedBlobIds);
  }

  if (!normalizedProjectId || !isOfflinePersistenceEnabled()) return null;
  try {
    const entry = await upsertCachedProjectIndex({
      projectId: normalizedProjectId,
      projectName: projectName || snapshot?.projectName || 'Untitled project',
      musicalNumber: musicalNumber || snapshot?.musicalNumber || '',
      showId: showId ?? snapshot?.showId ?? null,
      showName: showName || snapshot?.showName || '',
      blobIds: collectedBlobIds,
      isLocalOnly,
      lastUsedAt: Date.now(),
    });
    return entry;
  } catch {
    return null;
  }
}

export function formatStorageBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value === 0) return '0 B';
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let scaled = value / 1024;
  let unitIdx = 0;
  while (scaled >= 1024 && unitIdx < units.length - 1) {
    scaled /= 1024;
    unitIdx += 1;
  }
  const decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${scaled.toFixed(decimals)} ${units[unitIdx]}`;
}

export function formatRelativeStorageTime(timestamp, now = Date.now()) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return 'Unknown';
  const diffMs = Math.max(0, now - ts);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export function formatTimeUntilExpiry(expiresAt, now = Date.now()) {
  if (expiresAt === null) return 'Never expires';
  if (expiresAt === 0) return 'Not stored';
  const remainingMs = expiresAt - now;
  if (remainingMs <= 0) return 'Expiring soon';
  const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (hours < 24) return `Expires in ${hours}h`;
  const days = Math.ceil(remainingMs / DAY_MS);
  return `Expires in ${days}d`;
}

function resolveWaveformBlobId(row) {
  if (row?.blobId) return String(row.blobId);
  if (typeof row?.revisionIdentity === 'string') {
    const idx = row.revisionIdentity.indexOf(':');
    if (idx > 0) return row.revisionIdentity.slice(0, idx);
  }
  return null;
}

async function readStorageSnapshot() {
  const [
    mediaRows,
    waveformRows,
    projectRows,
    indexedRows,
    remoteRows,
    syncRows,
  ] = await Promise.all([
    db.media.toArray().catch(() => []),
    db.waveformCache.toArray().catch(() => []),
    db.projects.toArray().catch(() => []),
    db.cachedProjectIndex.toArray().catch(() => []),
    db.remoteProjects.toArray().catch(() => []),
    db.syncQueue.toArray().catch(() => []),
  ]);

  const pendingSyncProjectIds = new Set();
  const pendingSyncBlobIds = new Set();
  for (const row of syncRows) {
    if (row?.projectId) pendingSyncProjectIds.add(String(row.projectId));
    extractSnapshotBlobIds(row?.payload?.snapshot || row?.payload).forEach((id) => pendingSyncBlobIds.add(id));
  }

  const remoteProjectIdSet = new Set(
    remoteRows.flatMap((row) => [row?.projectId, row?.serverProjectId].filter(Boolean).map(String))
  );

  const mediaByBlobId = new Map();
  for (const row of mediaRows) {
    if (!row?.blobId) continue;
    const blobId = String(row.blobId);
    mediaByBlobId.set(blobId, {
      blobId,
      byteLength: Number.isFinite(Number(row.byteLength)) ? Number(row.byteLength) : Number(row.blob?.size || 0),
      lastUsedAt: Number.isFinite(Number(row.lastUsedAt)) ? Number(row.lastUsedAt) : Number(row.createdAt || 0),
      createdAt: Number(row.createdAt || 0),
      remoteBacked: row.remoteBacked !== false,
    });
  }

  const waveformBytesByBlobId = new Map();
  let unattributedWaveformBytes = 0;
  let totalWaveformBytes = 0;
  for (const row of waveformRows) {
    const size = Number(row?.byteLength || 0);
    totalWaveformBytes += size;
    const blobId = resolveWaveformBlobId(row);
    if (blobId && mediaByBlobId.has(blobId)) {
      waveformBytesByBlobId.set(blobId, (waveformBytesByBlobId.get(blobId) || 0) + size);
    } else {
      unattributedWaveformBytes += size;
    }
  }

  // Merge indexed projects + db.projects
  const projectMap = new Map();
  for (const row of indexedRows) {
    if (!row?.projectId) continue;
    const projectId = String(row.projectId);
    projectMap.set(projectId, {
      projectId,
      projectName: row.projectName || 'Untitled project',
      musicalNumber: row.musicalNumber || '',
      showId: row.showId || null,
      showName: row.showName || '',
      blobIds: new Set((row.blobIds || []).filter(Boolean).map(String)),
      lastUsedAt: Number(row.lastUsedAt || row.updatedAt || 0),
      isLocalOnly: Boolean(row.isLocalOnly) && !remoteProjectIdSet.has(projectId),
      hasStoredProjectRow: false,
    });
  }

  for (const row of projectRows) {
    if (!row?.projectId) continue;
    const projectId = String(row.projectId);
    const existing = projectMap.get(projectId) || {
      projectId,
      projectName: row.projectName || 'Untitled project',
      musicalNumber: row.musicalNumber || '',
      showId: row.showId || null,
      showName: row.showName || '',
      blobIds: new Set(),
      lastUsedAt: Number(row.lastModified || 0),
      isLocalOnly: !remoteProjectIdSet.has(projectId),
      hasStoredProjectRow: true,
    };
    existing.hasStoredProjectRow = true;
    if (row.projectName && existing.projectName === 'Untitled project') {
      existing.projectName = row.projectName;
    }
    if (row.musicalNumber && !existing.musicalNumber) {
      existing.musicalNumber = row.musicalNumber;
    }
    existing.lastUsedAt = Math.max(existing.lastUsedAt, Number(row.lastModified || 0));
    extractSnapshotBlobIds(row).forEach((id) => existing.blobIds.add(id));
    projectMap.set(projectId, existing);
  }

  return {
    mediaByBlobId,
    waveformRows,
    waveformBytesByBlobId,
    unattributedWaveformBytes,
    totalWaveformBytes,
    projectMap,
    pendingSyncProjectIds,
    pendingSyncBlobIds,
    remoteProjectIdSet,
  };
}

export async function getOfflineStorageBreakdown() {
  const settings = getOfflineStorageSettings();
  const snap = await readStorageSnapshot();
  const {
    mediaByBlobId,
    waveformBytesByBlobId,
    unattributedWaveformBytes,
    totalWaveformBytes,
    projectMap,
    pendingSyncProjectIds,
  } = snap;

  // Compute reference counts across projects for blobs that actually exist in db.media
  const refCountByBlobId = new Map();
  for (const proj of projectMap.values()) {
    for (const blobId of proj.blobIds) {
      if (!mediaByBlobId.has(blobId)) continue;
      refCountByBlobId.set(blobId, (refCountByBlobId.get(blobId) || 0) + 1);
    }
  }

  let totalMediaBytes = 0;
  let unassignedMediaBytes = 0;
  for (const [blobId, meta] of mediaByBlobId.entries()) {
    totalMediaBytes += meta.byteLength;
    if (!refCountByBlobId.has(blobId)) {
      unassignedMediaBytes += meta.byteLength + (waveformBytesByBlobId.get(blobId) || 0);
    }
  }

  const projects = [];
  for (const proj of projectMap.values()) {
    let audioBytes = 0;
    let waveformBytes = 0;
    let exclusiveBytes = 0;
    let sharedBytes = 0;
    let blobCount = 0;
    let latestBlobTouch = proj.lastUsedAt;

    for (const blobId of proj.blobIds) {
      const meta = mediaByBlobId.get(blobId);
      if (!meta) continue;
      const wfBytes = waveformBytesByBlobId.get(blobId) || 0;
      const combined = meta.byteLength + wfBytes;
      audioBytes += meta.byteLength;
      waveformBytes += wfBytes;
      blobCount += 1;
      latestBlobTouch = Math.max(latestBlobTouch, meta.lastUsedAt || 0);
      if ((refCountByBlobId.get(blobId) || 0) > 1) {
        sharedBytes += combined;
      } else {
        exclusiveBytes += combined;
      }
    }

    const totalBytes = audioBytes + waveformBytes;
    if (totalBytes <= 0 && !proj.hasStoredProjectRow) continue;

    const expiresAt = settings.retentionMode === 'forever'
      ? null
      : settings.retentionMode === 'none'
        ? 0
        : (latestBlobTouch > 0 ? latestBlobTouch + settings.retentionMs : null);

    projects.push({
      projectId: proj.projectId,
      projectName: proj.projectName,
      musicalNumber: proj.musicalNumber,
      showName: proj.showName,
      totalBytes,
      audioBytes,
      waveformBytes,
      exclusiveBytes,
      sharedBytes,
      blobCount,
      lastUsedAt: latestBlobTouch,
      expiresAt,
      hasPendingSync: pendingSyncProjectIds.has(proj.projectId),
      isLocalOnly: proj.isLocalOnly,
      isOpen: activeProjectIds.has(proj.projectId),
    });
  }

  projects.sort((a, b) => b.totalBytes - a.totalBytes || b.lastUsedAt - a.lastUsedAt);

  let browserQuotaBytes = null;
  let browserUsageBytes = null;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.storage?.estimate === 'function') {
      const est = await navigator.storage.estimate();
      if (Number.isFinite(est?.quota)) browserQuotaBytes = est.quota;
      if (Number.isFinite(est?.usage)) browserUsageBytes = est.usage;
    }
  } catch {
    // Ignore estimate errors
  }

  return {
    settings,
    totalBytes: totalMediaBytes + totalWaveformBytes,
    totalMediaBytes,
    totalWaveformBytes,
    unassignedBytes: unassignedMediaBytes + unattributedWaveformBytes,
    projects,
    browserQuotaBytes,
    browserUsageBytes,
  };
}

export async function evictProjectOfflineStorage(projectId, { force = false, onClearSnapshotCache = null } = {}) {
  const id = String(projectId || '').trim();
  if (!id) return { removedBlobs: 0, freedBytes: 0 };

  const snap = await readStorageSnapshot();
  if (!force && snap.pendingSyncProjectIds.has(id)) {
    throw new Error('This project has unsynced local changes. Wait for changes to sync before removing offline cache.');
  }

  const target = snap.projectMap.get(id);
  const protectedBlobIds = new Set(snap.pendingSyncBlobIds);

  // Protect blobs referenced by ANY OTHER project or non-remote-backed local-only blobs
  for (const [otherId, proj] of snap.projectMap.entries()) {
    if (otherId === id) continue;
    proj.blobIds.forEach((blobId) => protectedBlobIds.add(blobId));
  }
  for (const [blobId, meta] of snap.mediaByBlobId.entries()) {
    if (!meta.remoteBacked && !force) protectedBlobIds.add(blobId);
  }

  const blobIdsToDelete = [];
  let freedBytes = 0;
  if (target) {
    for (const blobId of target.blobIds) {
      if (protectedBlobIds.has(blobId)) continue;
      const meta = snap.mediaByBlobId.get(blobId);
      if (meta) {
        blobIdsToDelete.push(blobId);
        freedBytes += meta.byteLength + (snap.waveformBytesByBlobId.get(blobId) || 0);
      }
    }
  }

  const waveformKeysToDelete = [];
  if (blobIdsToDelete.length) {
    const deleteSet = new Set(blobIdsToDelete);
    for (const row of snap.waveformRows) {
      const wfBlobId = resolveWaveformBlobId(row);
      if (wfBlobId && deleteSet.has(wfBlobId)) {
        waveformKeysToDelete.push(row.key);
      }
    }
  }

  const isLocalOnlyProject = Boolean(target?.isLocalOnly) && !snap.remoteProjectIdSet.has(id);

  await db.transaction(
    'rw',
    [db.media, db.waveformCache, db.cachedProjectIndex, db.projects, db.undo, db.remoteProjects, db.localProjectState],
    async () => {
      if (blobIdsToDelete.length) await db.media.bulkDelete(blobIdsToDelete);
      if (waveformKeysToDelete.length) await db.waveformCache.bulkDelete(waveformKeysToDelete);
      await db.cachedProjectIndex.delete(id);
      if (!isLocalOnlyProject || force) {
        await db.projects.delete(id);
        await db.undo.where('projectId').equals(id).delete();
        await db.remoteProjects.delete(id);
        await db.localProjectState.delete(id);
      }
    }
  );

  blobIdsToDelete.forEach((blobId) => lastBlobTouchById.delete(blobId));
  onClearSnapshotCache?.(id);
  notifyStorageChanged({ type: 'evict-project', projectId: id, freedBytes, removedBlobs: blobIdsToDelete.length });
  return { removedBlobs: blobIdsToDelete.length, freedBytes };
}

export async function clearUnassignedOfflineStorage() {
  const snap = await readStorageSnapshot();
  const referenced = new Set(snap.pendingSyncBlobIds);
  for (const proj of snap.projectMap.values()) {
    proj.blobIds.forEach((blobId) => referenced.add(blobId));
  }

  const blobIdsToDelete = [];
  let freedBytes = 0;
  for (const [blobId, meta] of snap.mediaByBlobId.entries()) {
    if (referenced.has(blobId) || !meta.remoteBacked) continue;
    blobIdsToDelete.push(blobId);
    freedBytes += meta.byteLength;
  }

  const deleteSet = new Set(blobIdsToDelete);
  const waveformKeysToDelete = [];
  for (const row of snap.waveformRows) {
    const wfBlobId = resolveWaveformBlobId(row);
    if (!wfBlobId || deleteSet.has(wfBlobId) || !snap.mediaByBlobId.has(wfBlobId)) {
      waveformKeysToDelete.push(row.key);
      freedBytes += Number(row?.byteLength || 0);
    }
  }

  await db.transaction('rw', [db.media, db.waveformCache], async () => {
    if (blobIdsToDelete.length) await db.media.bulkDelete(blobIdsToDelete);
    if (waveformKeysToDelete.length) await db.waveformCache.bulkDelete(waveformKeysToDelete);
  });

  blobIdsToDelete.forEach((blobId) => lastBlobTouchById.delete(blobId));
  notifyStorageChanged({ type: 'clear-unassigned', freedBytes });
  return { removedBlobs: blobIdsToDelete.length, freedBytes };
}

export async function clearAllOfflineStorage({ includeUnsynced = false, onClearAllSnapshots = null } = {}) {
  const snap = await readStorageSnapshot();
  const protectedProjectIds = new Set();
  const protectedBlobIds = new Set();

  if (!includeUnsynced) {
    snap.pendingSyncProjectIds.forEach((id) => protectedProjectIds.add(id));
    snap.pendingSyncBlobIds.forEach((id) => protectedBlobIds.add(id));
    for (const [projId, proj] of snap.projectMap.entries()) {
      if (proj.isLocalOnly && !snap.remoteProjectIdSet.has(projId)) {
        protectedProjectIds.add(projId);
        proj.blobIds.forEach((blobId) => protectedBlobIds.add(blobId));
      }
    }
    for (const [blobId, meta] of snap.mediaByBlobId.entries()) {
      if (!meta.remoteBacked) protectedBlobIds.add(blobId);
    }
  }

  const blobIdsToDelete = [];
  let freedBytes = 0;
  for (const [blobId, meta] of snap.mediaByBlobId.entries()) {
    if (protectedBlobIds.has(blobId)) continue;
    blobIdsToDelete.push(blobId);
    freedBytes += meta.byteLength;
  }

  const waveformKeysToDelete = [];
  for (const row of snap.waveformRows) {
    const wfBlobId = resolveWaveformBlobId(row);
    if (wfBlobId && protectedBlobIds.has(wfBlobId)) continue;
    waveformKeysToDelete.push(row.key);
    freedBytes += Number(row?.byteLength || 0);
  }

  const projectIdsToDelete = Array.from(snap.projectMap.keys()).filter((id) => !protectedProjectIds.has(id));

  await db.transaction(
    'rw',
    [db.media, db.waveformCache, db.cachedProjectIndex, db.projects, db.undo, db.remoteProjects, db.localProjectState],
    async () => {
      if (blobIdsToDelete.length) await db.media.bulkDelete(blobIdsToDelete);
      if (waveformKeysToDelete.length) await db.waveformCache.bulkDelete(waveformKeysToDelete);
      for (const id of projectIdsToDelete) {
        await db.cachedProjectIndex.delete(id);
        await db.projects.delete(id);
        await db.undo.where('projectId').equals(id).delete();
        await db.remoteProjects.delete(id);
        await db.localProjectState.delete(id);
      }
    }
  );

  blobIdsToDelete.forEach((blobId) => lastBlobTouchById.delete(blobId));
  onClearAllSnapshots?.();
  notifyStorageChanged({ type: 'clear-all', freedBytes, keptProtectedProjects: protectedProjectIds.size });
  return {
    removedBlobs: blobIdsToDelete.length,
    freedBytes,
    keptProtectedProjects: protectedProjectIds.size,
  };
}

async function runSweepUnlocked(now = Date.now()) {
  const settings = getOfflineStorageSettings();
  if (settings.retentionMode === 'forever') {
    return { removedBlobs: 0, freedBytes: 0 };
  }

  const cutoff = settings.retentionMode === 'none'
    ? Infinity
    : (now - settings.retentionMs);

  const snap = await readStorageSnapshot();
  const protectedBlobIds = new Set(snap.pendingSyncBlobIds);
  const protectedProjectIds = new Set([...snap.pendingSyncProjectIds, ...activeProjectIds]);

  for (const [projId, proj] of snap.projectMap.entries()) {
    const isLocalOnly = proj.isLocalOnly && !snap.remoteProjectIdSet.has(projId);
    if (isLocalOnly || protectedProjectIds.has(projId)) {
      protectedProjectIds.add(projId);
      proj.blobIds.forEach((blobId) => protectedBlobIds.add(blobId));
      continue;
    }
    if (settings.retentionMode === 'ttl' && proj.lastUsedAt >= cutoff) {
      proj.blobIds.forEach((blobId) => protectedBlobIds.add(blobId));
    }
  }

  const blobIdsToDelete = [];
  let freedBytes = 0;
  for (const [blobId, meta] of snap.mediaByBlobId.entries()) {
    if (!meta.remoteBacked || protectedBlobIds.has(blobId)) continue;
    const expired = settings.retentionMode === 'none' || meta.lastUsedAt < cutoff;
    if (expired) {
      blobIdsToDelete.push(blobId);
      freedBytes += meta.byteLength;
    }
  }

  const deletedBlobSet = new Set(blobIdsToDelete);
  const waveformKeysToDelete = [];
  for (const row of snap.waveformRows) {
    const wfBlobId = resolveWaveformBlobId(row);
    if (wfBlobId && protectedBlobIds.has(wfBlobId)) continue;
    const lastAccess = Number(row?.lastAccess || 0);
    if (
      (wfBlobId && deletedBlobSet.has(wfBlobId))
      || settings.retentionMode === 'none'
      || lastAccess < cutoff
    ) {
      waveformKeysToDelete.push(row.key);
      freedBytes += Number(row?.byteLength || 0);
    }
  }

  const projectIdsToPrune = [];
  for (const [projId, proj] of snap.projectMap.entries()) {
    if (protectedProjectIds.has(projId)) continue;
    const hasRemainingBlob = Array.from(proj.blobIds).some(
      (blobId) => snap.mediaByBlobId.has(blobId) && !deletedBlobSet.has(blobId)
    );
    if (!hasRemainingBlob && (settings.retentionMode === 'none' || proj.lastUsedAt < cutoff)) {
      projectIdsToPrune.push(projId);
    }
  }

  if (!blobIdsToDelete.length && !waveformKeysToDelete.length && !projectIdsToPrune.length) {
    return { removedBlobs: 0, freedBytes: 0 };
  }

  await db.transaction(
    'rw',
    [db.media, db.waveformCache, db.cachedProjectIndex, db.projects, db.undo, db.remoteProjects, db.localProjectState],
    async () => {
      if (blobIdsToDelete.length) await db.media.bulkDelete(blobIdsToDelete);
      if (waveformKeysToDelete.length) await db.waveformCache.bulkDelete(waveformKeysToDelete);
      for (const projId of projectIdsToPrune) {
        await db.cachedProjectIndex.delete(projId);
        await db.projects.delete(projId);
        await db.undo.where('projectId').equals(projId).delete();
        await db.remoteProjects.delete(projId);
        await db.localProjectState.delete(projId);
      }
    }
  );

  blobIdsToDelete.forEach((blobId) => lastBlobTouchById.delete(blobId));
  notifyStorageChanged({ type: 'sweep', freedBytes, removedBlobs: blobIdsToDelete.length });
  return { removedBlobs: blobIdsToDelete.length, freedBytes };
}

export async function sweepExpiredOfflineStorage(now = Date.now()) {
  if (typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function') {
    return navigator.locks.request('apollo-offline-storage-gc', { ifAvailable: true }, async (lock) => {
      if (!lock) return { removedBlobs: 0, freedBytes: 0, skipped: true };
      return runSweepUnlocked(now);
    });
  }
  return runSweepUnlocked(now);
}

export function resetOfflineStorageTestState() {
  lastBlobTouchById.clear();
  activeProjectIds.clear();
  runtimeStorageUnavailable = false;
}
