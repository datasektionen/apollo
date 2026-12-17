import { useEffect, useState } from 'react';

function readNativeImeInsetPx() {
  if (typeof window === 'undefined') return 0;
  const fromWindow = Number(window.__apolloImeBottomPx);
  if (Number.isFinite(fromWindow) && fromWindow > 0) {
    return Math.round(fromWindow);
  }
  try {
    const raw = window.getComputedStyle(document.documentElement).getPropertyValue('--apollo-ime-bottom');
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed);
    }
  } catch {
    // Ignore computed style failures in headless environments.
  }
  return 0;
}

/**
 * Returns the bottom keyboard occlusion inset (in CSS px) derived from
 * window.visualViewport and the native Android IME bridge while `active` is
 * true, so fixed bottom sheets and scroll containers can stay clear of the
 * virtual keyboard even while the app chrome stays anchored underneath it.
 */
export function useVisualViewportInset(active = false) {
  const [bottomInset, setBottomInset] = useState(0);

  useEffect(() => {
    if (!active || typeof window === 'undefined') {
      setBottomInset(0);
      return undefined;
    }

    const vv = window.visualViewport;
    const update = (event = null) => {
      const vvOccluded = vv
        ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
        : 0;
      const eventIme = Number(event?.detail?.bottom);
      const nativeIme = Number.isFinite(eventIme) && eventIme >= 0
        ? Math.round(eventIme)
        : readNativeImeInsetPx();
      const occluded = Math.max(vvOccluded, nativeIme);
      setBottomInset(occluded > 48 ? occluded : 0);
    };

    update();
    if (vv) {
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
    }
    window.addEventListener('apollo:ime-inset-change', update);
    return () => {
      if (vv) {
        vv.removeEventListener('resize', update);
        vv.removeEventListener('scroll', update);
      }
      window.removeEventListener('apollo:ime-inset-change', update);
    };
  }, [active]);

  return bottomInset;
}

export default useVisualViewportInset;
