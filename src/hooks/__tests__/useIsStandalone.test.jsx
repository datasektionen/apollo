import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useIsStandalone } from '../useIsStandalone';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function createMockMatchMedia(initialMatches = {}) {
  const state = {
    '(display-mode: standalone)': Boolean(initialMatches.standalone),
    '(display-mode: window-controls-overlay)': Boolean(initialMatches.windowControlsOverlay),
    '(display-mode: minimal-ui)': Boolean(initialMatches.minimalUi),
  };
  const listenersByQuery = new Map();

  const matchMedia = vi.fn((query) => {
    if (!listenersByQuery.has(query)) {
      listenersByQuery.set(query, new Set());
    }
    const listeners = listenersByQuery.get(query);
    return {
      get matches() {
        return Boolean(state[query]);
      },
      media: query,
      addEventListener: vi.fn((eventName, cb) => {
        if (eventName === 'change') listeners.add(cb);
      }),
      removeEventListener: vi.fn((eventName, cb) => {
        if (eventName === 'change') listeners.delete(cb);
      }),
      addListener: vi.fn((cb) => listeners.add(cb)),
      removeListener: vi.fn((cb) => listeners.delete(cb)),
    };
  });

  const setQueryMatch = (query, matches, { emitChange = false } = {}) => {
    state[query] = Boolean(matches);
    if (emitChange && listenersByQuery.has(query)) {
      for (const cb of listenersByQuery.get(query)) {
        cb({ matches: Boolean(matches), media: query });
      }
    }
  };

  return { matchMedia, setQueryMatch };
}

function Probe() {
  const standalone = useIsStandalone();
  return <div data-testid="standalone">{standalone ? 'true' : 'false'}</div>;
}

describe('useIsStandalone', () => {
  let container;
  let root;
  let originalMatchMedia;

  beforeEach(() => {
    originalMatchMedia = window.matchMedia;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    if (root) {
      await act(async () => {
        root.unmount();
      });
    }
    container?.remove();
    window.matchMedia = originalMatchMedia;
    delete window.Capacitor;
    vi.restoreAllMocks();
  });

  it('reacts immediately when display-mode flips to standalone via matchMedia change (desktop PWA install reparenting)', async () => {
    const { matchMedia, setQueryMatch } = createMockMatchMedia({ standalone: false });
    window.matchMedia = matchMedia;

    await act(async () => {
      root.render(<Probe />);
    });
    expect(container.textContent).toBe('false');

    await act(async () => {
      setQueryMatch('(display-mode: standalone)', true, { emitChange: true });
    });
    expect(container.textContent).toBe('true');
  });

  it('catches standalone reparenting via appinstalled even when matchMedia change does not fire', async () => {
    const { matchMedia, setQueryMatch } = createMockMatchMedia({ standalone: false });
    window.matchMedia = matchMedia;

    await act(async () => {
      root.render(<Probe />);
    });
    expect(container.textContent).toBe('false');

    await act(async () => {
      setQueryMatch('(display-mode: standalone)', true, { emitChange: false });
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(container.textContent).toBe('true');
  });

  it('catches delayed Chromium reparenting when display-mode flips shortly after appinstalled', async () => {
    vi.useFakeTimers();
    const { matchMedia, setQueryMatch } = createMockMatchMedia({ standalone: false });
    window.matchMedia = matchMedia;

    await act(async () => {
      root.render(<Probe />);
    });
    expect(container.textContent).toBe('false');

    await act(async () => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(container.textContent).toBe('false');

    // Simulate Chromium finishing tab reparenting ~100ms after appinstalled
    await act(async () => {
      setQueryMatch('(display-mode: standalone)', true, { emitChange: false });
      vi.advanceTimersByTime(250);
    });
    expect(container.textContent).toBe('true');
  });

  it('does NOT flip to standalone when appinstalled fires in a non-reparented browser tab (e.g. Android Chrome)', async () => {
    vi.useFakeTimers();
    const { matchMedia } = createMockMatchMedia({ standalone: false });
    window.matchMedia = matchMedia;

    await act(async () => {
      root.render(<Probe />);
    });
    expect(container.textContent).toBe('false');

    await act(async () => {
      window.dispatchEvent(new Event('appinstalled'));
      vi.advanceTimersByTime(1000);
    });
    expect(container.textContent).toBe('false');
  });

  it('catches display-mode transition on window focus/resize fallback', async () => {
    const { matchMedia, setQueryMatch } = createMockMatchMedia({ standalone: false });
    window.matchMedia = matchMedia;

    await act(async () => {
      root.render(<Probe />);
    });
    expect(container.textContent).toBe('false');

    await act(async () => {
      setQueryMatch('(display-mode: minimal-ui)', true, { emitChange: false });
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.textContent).toBe('true');
  });
});
