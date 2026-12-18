import { useEffect, useState } from 'react';
import { isStandaloneApp } from '../utils/platform';

const STANDALONE_MEDIA_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: window-controls-overlay)',
  '(display-mode: minimal-ui)',
];

const APP_INSTALLED_RECHECK_DELAYS_MS = [50, 250, 750];

export function useIsStandalone() {
  const [standalone, setStandalone] = useState(() => isStandaloneApp());

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const pendingTimers = new Set();
    const clearPendingTimers = () => {
      pendingTimers.forEach((timerId) => {
        window.clearTimeout(timerId);
      });
      pendingTimers.clear();
    };

    const syncStandalone = () => {
      const next = isStandaloneApp();
      if (next) {
        clearPendingTimers();
      }
      setStandalone((prev) => (prev === next ? prev : next));
      return next;
    };

    const handleAppInstalled = () => {
      if (syncStandalone()) {
        return;
      }
      clearPendingTimers();
      APP_INSTALLED_RECHECK_DELAYS_MS.forEach((delayMs) => {
        const timerId = window.setTimeout(() => {
          pendingTimers.delete(timerId);
          syncStandalone();
        }, delayMs);
        pendingTimers.add(timerId);
      });
    };

    syncStandalone();

    const mediaLists = typeof window.matchMedia === 'function'
      ? STANDALONE_MEDIA_QUERIES
        .map((query) => window.matchMedia(query))
        .filter(Boolean)
      : [];

    mediaLists.forEach((mql) => {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', syncStandalone);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(syncStandalone);
      }
    });

    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('focus', syncStandalone);
    window.addEventListener('resize', syncStandalone);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', syncStandalone);
    }

    return () => {
      clearPendingTimers();
      mediaLists.forEach((mql) => {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', syncStandalone);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(syncStandalone);
        }
      });
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('focus', syncStandalone);
      window.removeEventListener('resize', syncStandalone);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', syncStandalone);
      }
    };
  }, []);

  return standalone;
}

export default useIsStandalone;
