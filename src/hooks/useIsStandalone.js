import { useEffect, useState } from 'react';
import { isStandaloneApp } from '../utils/platform';

const STANDALONE_MEDIA_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: window-controls-overlay)',
];

export function useIsStandalone() {
  const [standalone, setStandalone] = useState(() => isStandaloneApp());

  useEffect(() => {
    setStandalone(isStandaloneApp());
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const handleChange = () => {
      setStandalone(isStandaloneApp());
    };
    const mediaLists = STANDALONE_MEDIA_QUERIES
      .map((query) => window.matchMedia(query))
      .filter(Boolean);
    mediaLists.forEach((mql) => {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(handleChange);
      }
    });
    return () => {
      mediaLists.forEach((mql) => {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', handleChange);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(handleChange);
        }
      });
    };
  }, []);

  return standalone;
}

export default useIsStandalone;
