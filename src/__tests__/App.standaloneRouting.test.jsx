import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../hooks/useIsMobile', () => ({
  useIsMobile: () => false,
}));

vi.mock('../utils/nativeDrag', () => ({
  installNativeDragGuard: () => () => {},
}));

vi.mock('../store/useStore', () => ({
  default: () => ({
    loadProject: vi.fn(async () => {}),
  }),
}));

vi.mock('../lib/serverApi', () => ({
  beginOidcLogin: vi.fn(),
  bootstrapServerProject: vi.fn(),
  clearServerSession: vi.fn(),
  createShow: vi.fn(),
  createServerProject: vi.fn(),
  deleteServerProject: vi.fn(),
  fetchPlayerGlobalMixes: vi.fn(async () => []),
  fetchPlayerMyDevice: vi.fn(async () => ({
    folders: [],
    playlists: [],
    playlistItemsByPlaylistId: {},
    mixes: [],
  })),
  getCurrentSession: vi.fn(async () => ({
    token: 'test-token',
    user: { id: 'u1', username: 'johan', isAdmin: false },
  })),
  isSessionRecoveryError: () => false,
  listServerProjects: vi.fn(async () => []),
  listShows: vi.fn(async () => []),
  loadServerSession: vi.fn(() => ({
    token: 'test-token',
    user: { id: 'u1', username: 'johan', isAdmin: false },
  })),
  logout: vi.fn(async () => ({})),
  renameShow: vi.fn(),
  renameServerProject: vi.fn(),
  updateServerProjectMusicalNumber: vi.fn(),
  updateVirtualMix: vi.fn(),
  saveServerSession: vi.fn(),
}));

vi.mock('../components/PlayerDashboard', () => ({
  default: () => <div data-testid="player-dashboard">Player Dashboard</div>,
}));
vi.mock('../components/Editor', () => ({
  default: () => <div data-testid="daw-editor" />,
}));
vi.mock('../components/HostedDashboard', () => ({
  default: () => <div data-testid="hosted-dashboard" />,
}));
vi.mock('../components/HostedLogin', () => ({
  default: () => <div data-testid="hosted-login" />,
}));
vi.mock('../components/AdminPanel', () => ({
  default: () => <div data-testid="admin-panel" />,
}));
vi.mock('../components/ProfileDialog', () => ({
  default: () => null,
}));
vi.mock('../components/DistributionLanding', () => ({
  default: () => <div data-testid="distribution-landing">Distribution Landing</div>,
}));
vi.mock('../components/UpdateNotificationModal', () => ({
  default: () => null,
}));
vi.mock('../components/LoadProgressDialog', () => ({
  default: () => null,
}));

import App from '../App';

function LocationReadout() {
  const location = useLocation();
  return <div data-testid="loc">{location.pathname}</div>;
}

function setupMatchMedia(initialStandalone = false) {
  let standalone = initialStandalone;
  const listeners = new Set();

  window.matchMedia = vi.fn((query) => {
    const isStandaloneQuery = query === '(display-mode: standalone)';
    return {
      get matches() {
        return isStandaloneQuery && standalone;
      },
      media: query,
      addEventListener: vi.fn((eventName, cb) => {
        if (eventName === 'change' && isStandaloneQuery) listeners.add(cb);
      }),
      removeEventListener: vi.fn((eventName, cb) => {
        if (eventName === 'change' && isStandaloneQuery) listeners.delete(cb);
      }),
      addListener: vi.fn((cb) => {
        if (isStandaloneQuery) listeners.add(cb);
      }),
      removeListener: vi.fn((cb) => {
        if (isStandaloneQuery) listeners.delete(cb);
      }),
    };
  });

  return {
    setStandalone(next, { emitChange = true } = {}) {
      standalone = Boolean(next);
      if (emitChange) {
        for (const cb of listeners) {
          cb({ matches: standalone, media: '(display-mode: standalone)' });
        }
      }
    },
  };
}

describe('App standalone PWA routing & install reparenting', () => {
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
    vi.restoreAllMocks();
  });

  it('redirects / to /player immediately when a Chrome/Edge desktop tab is reparented into a newly installed PWA window', async () => {
    const media = setupMatchMedia(false);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/']}>
          <LocationReadout />
          <App />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/');
    expect(container.querySelector('[data-testid="distribution-landing"]')).not.toBeNull();

    // Simulate Chrome/Edge reparenting the live tab into the newly opened standalone PWA window
    await act(async () => {
      media.setStandalone(true, { emitChange: true });
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/player');
    expect(container.querySelector('[data-testid="player-dashboard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="distribution-landing"]')).toBeNull();
  });

  it('redirects /download to /player immediately when reparented into a newly installed PWA window', async () => {
    const media = setupMatchMedia(false);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/download']}>
          <LocationReadout />
          <App />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/download');
    expect(container.querySelector('[data-testid="distribution-landing"]')).not.toBeNull();

    // Simulate Chromium reparenting where appinstalled fires alongside standalone mode
    await act(async () => {
      media.setStandalone(true, { emitChange: false });
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/player');
    expect(container.querySelector('[data-testid="player-dashboard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="distribution-landing"]')).toBeNull();
  });

  it('keeps /download open in a normal browser tab if appinstalled fires without entering standalone mode', async () => {
    vi.useFakeTimers();
    setupMatchMedia(false);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/download']}>
          <LocationReadout />
          <App />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/download');

    await act(async () => {
      window.dispatchEvent(new Event('appinstalled'));
      vi.advanceTimersByTime(1000);
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/download');
    expect(container.querySelector('[data-testid="distribution-landing"]')).not.toBeNull();
  });

  it('redirects /download to /player on fresh standalone launch (e.g. Safari Add to Dock / Add to Home Screen or Chrome Link Capturing)', async () => {
    setupMatchMedia(true);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/download']}>
          <LocationReadout />
          <App />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/player');
    expect(container.querySelector('[data-testid="player-dashboard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="distribution-landing"]')).toBeNull();
  });

  it('redirects / to /player on fresh standalone launch', async () => {
    setupMatchMedia(true);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/']}>
          <LocationReadout />
          <App />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/player');
    expect(container.querySelector('[data-testid="player-dashboard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="distribution-landing"]')).toBeNull();
  });
});
