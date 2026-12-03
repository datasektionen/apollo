import { useEffect, useState } from 'react';

/**
 * Returns the bottom keyboard occlusion inset (in CSS px) derived from
 * window.visualViewport while `active` is true, so fixed bottom sheets
 * stay visible above iOS Safari / Android WebView virtual keyboards.
 */
export function useVisualViewportInset(active = false) {
  const [bottomInset, setBottomInset] = useState(0);

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setBottomInset(0);
      return undefined;
    }

    const vv = window.visualViewport;
    const update = () => {
      const occluded = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setBottomInset(occluded > 48 ? occluded : 0);
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);

  return bottomInset;
}

export default useVisualViewportInset;
