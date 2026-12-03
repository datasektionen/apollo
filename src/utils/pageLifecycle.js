let pageUnloading = false;
let listenersInstalled = false;

function ensureListeners() {
  if (listenersInstalled || typeof window === 'undefined') return;
  listenersInstalled = true;
  const markUnloading = () => {
    pageUnloading = true;
  };
  const clearUnloading = () => {
    pageUnloading = false;
  };
  window.addEventListener('beforeunload', markUnloading);
  window.addEventListener('pagehide', markUnloading);
  window.addEventListener('pageshow', clearUnloading);
}

ensureListeners();

export function isPageUnloading() {
  ensureListeners();
  return pageUnloading;
}

export function resetPageUnloadingForTests() {
  pageUnloading = false;
}
