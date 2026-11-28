import { useEffect, useState } from 'react';

export function stepPlayerNavHistory(state, { key, navType } = {}) {
  const safeKey = String(key || 'default');
  if (!state || !Array.isArray(state.entries) || state.entries.length === 0) {
    return { entries: [safeKey], index: 0 };
  }
  const { entries, index } = state;
  if (entries[index] === safeKey) {
    return state;
  }
  if (navType === 'REPLACE') {
    const nextEntries = [...entries];
    nextEntries[index] = safeKey;
    return { entries: nextEntries, index };
  }
  if (navType === 'POP') {
    const foundIndex = entries.lastIndexOf(safeKey);
    if (foundIndex >= 0) {
      return { entries, index: foundIndex };
    }
    return { entries: [safeKey], index: 0 };
  }
  const nextEntries = [...entries.slice(0, index + 1), safeKey];
  return { entries: nextEntries, index: nextEntries.length - 1 };
}

export function usePlayerNavHistory({ inRouter = false, locationKey = 'default', navType = 'POP' } = {}) {
  const [historyState, setHistoryState] = useState(() => ({
    entries: [String(locationKey || 'default')],
    index: 0,
  }));

  useEffect(() => {
    if (!inRouter) return;
    setHistoryState((previous) => stepPlayerNavHistory(previous, {
      key: locationKey,
      navType,
    }));
  }, [inRouter, locationKey, navType]);

  return {
    canGoBack: inRouter && historyState.index > 0,
    canGoForward: inRouter && historyState.index < historyState.entries.length - 1,
    index: historyState.index,
    length: historyState.entries.length,
  };
}

export default usePlayerNavHistory;
