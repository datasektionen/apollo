const listeners = new Set();
const hostListeners = new Set();

let nextToastSeq = 1;
let toasts = [];
let activeHostId = null;
const registeredHosts = [];

export const DEFAULT_TOAST_DURATIONS = {
  error: 7000,
  warning: 5500,
  info: 4200,
  success: 3600,
};

const MAX_VISIBLE_TOASTS = 4;

function emit() {
  const snapshot = toasts.slice();
  listeners.forEach((listener) => listener(snapshot));
}

function emitHost() {
  hostListeners.forEach((listener) => listener(activeHostId));
}

function selectActiveHost() {
  // Prefer the latest primary (non-fallback) host such as App.jsx over fallback hosts in standalone pages.
  let chosen = null;
  for (let i = registeredHosts.length - 1; i >= 0; i -= 1) {
    if (!registeredHosts[i].fallback) {
      chosen = registeredHosts[i];
      break;
    }
  }
  if (!chosen && registeredHosts.length > 0) {
    chosen = registeredHosts[registeredHosts.length - 1];
  }
  const nextId = chosen ? chosen.id : null;
  if (nextId !== activeHostId) {
    activeHostId = nextId;
    emitHost();
  }
}

export function registerNotificationHost(id, { fallback = false } = {}) {
  registeredHosts.push({ id, fallback: Boolean(fallback) });
  selectActiveHost();
  return () => {
    const idx = registeredHosts.findIndex((entry) => entry.id === id);
    if (idx >= 0) registeredHosts.splice(idx, 1);
    selectActiveHost();
  };
}

export function subscribeActiveNotificationHost(listener) {
  hostListeners.add(listener);
  listener(activeHostId);
  return () => hostListeners.delete(listener);
}

export function subscribeNotifications(listener) {
  listeners.add(listener);
  listener(toasts.slice());
  return () => listeners.delete(listener);
}

export function getNotifications() {
  return toasts.slice();
}

export function pushNotification({
  id = null,
  tone = 'info',
  title = '',
  detail = '',
  durationMs = undefined,
  dedupeKey = null,
} = {}) {
  const normalizedTitle = String(title || '').trim();
  const normalizedDetail = String(detail || '').trim();
  if (!normalizedTitle && !normalizedDetail) return null;

  const safeTone = (tone === 'error' || tone === 'warning' || tone === 'success') ? tone : 'info';
  const resolvedDuration = durationMs === undefined
    ? DEFAULT_TOAST_DURATIONS[safeTone]
    : Math.max(0, Number(durationMs) || 0);
  const matchKey = id ? String(id) : (dedupeKey ? `key:${dedupeKey}` : null);
  const now = Date.now();

  const existingIndex = matchKey
    ? toasts.findIndex((item) => item.id === matchKey || (item.dedupeKey && `key:${item.dedupeKey}` === matchKey))
    : toasts.findIndex(
        (item) => item.tone === safeTone && item.title === normalizedTitle && item.detail === normalizedDetail
      );

  if (existingIndex >= 0) {
    const existing = toasts[existingIndex];
    const updated = {
      ...existing,
      tone: safeTone,
      title: normalizedTitle,
      detail: normalizedDetail,
      durationMs: resolvedDuration,
      updatedAt: now,
      exiting: false,
    };
    toasts = [
      ...toasts.slice(0, existingIndex),
      ...toasts.slice(existingIndex + 1),
      updated,
    ];
    emit();
    return updated.id;
  }

  const toastId = id ? String(id) : `toast-${nextToastSeq++}`;
  const entry = {
    id: toastId,
    dedupeKey: dedupeKey ? String(dedupeKey) : null,
    tone: safeTone,
    title: normalizedTitle,
    detail: normalizedDetail,
    durationMs: resolvedDuration,
    createdAt: now,
    updatedAt: now,
    exiting: false,
  };

  toasts = [...toasts, entry];
  if (toasts.length > MAX_VISIBLE_TOASTS) {
    toasts = toasts.slice(toasts.length - MAX_VISIBLE_TOASTS);
  }
  emit();
  return toastId;
}

export function notifyError(title, detail = '', options = {}) {
  return pushNotification({ ...options, tone: 'error', title, detail });
}

export function notifyWarning(title, detail = '', options = {}) {
  return pushNotification({ ...options, tone: 'warning', title, detail });
}

export function notifyInfo(title, detail = '', options = {}) {
  return pushNotification({ ...options, tone: 'info', title, detail });
}

export function notifySuccess(title, detail = '', options = {}) {
  return pushNotification({ ...options, tone: 'success', title, detail });
}

export function dismissNotification(id) {
  if (!id) return;
  const target = String(id);
  const next = toasts.filter((item) => item.id !== target && item.dedupeKey !== target);
  if (next.length === toasts.length) return;
  toasts = next;
  emit();
}

export function clearNotifications() {
  if (!toasts.length) return;
  toasts = [];
  emit();
}
