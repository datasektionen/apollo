import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishLoadProgress, getLoadProgress } from '../lib/loadProgress';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockMix = {
  id: 'mix-adv-1',
  projectId: 'proj-1',
  name: 'I Have a Dream - Advanced Mix',
  presetId: 'advanced_mix',
  presetVariantKey: null,
  advancedMix: {},
};

const mockSnapshot = {
  projectId: 'proj-1',
  projectName: 'I Have a Dream',
  tracks: [],
  trackTree: [],
  lyrics: { useSyncedLyrics: false, lines: [] },
};

const mockEditorRender = vi.fn();
const mockPlayerProps = vi.fn();

vi.mock('../hooks/useIsMobile', () => ({
  useIsMobile: () => false,
}));

vi.mock('../utils/platform', () => ({
  isStandaloneApp: () => false,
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
  bootstrapServerProject: vi.fn(async () => ({
    latestSeq: 5,
    project: { id: 'proj-1', name: 'I Have a Dream', showId: 'show-1', showName: 'Show 2026' },
    snapshot: mockSnapshot,
    access: { canOpenProject: true, canCreateMixes: true, canListenTutti: true },
  })),
  clearServerSession: vi.fn(),
  createShow: vi.fn(),
  createServerProject: vi.fn(),
  deleteServerProject: vi.fn(),
  fetchPlayerGlobalMixes: vi.fn(async () => []),
  fetchPlayerMyDevice: vi.fn(async () => ({
    folders: [],
    playlists: [],
    playlistItemsByPlaylistId: {},
    mixes: [mockMix],
  })),
  getCurrentSession: vi.fn(async () => ({
    token: 'test-token',
    user: { id: 'u1', username: 'johan', isAdmin: true },
  })),
  isSessionRecoveryError: () => false,
  listServerProjects: vi.fn(async () => []),
  listShows: vi.fn(async () => []),
  loadServerSession: vi.fn(() => ({
    token: 'test-token',
    user: { id: 'u1', username: 'johan', isAdmin: true },
  })),
  logout: vi.fn(async () => ({})),
  renameShow: vi.fn(),
  renameServerProject: vi.fn(),
  updateServerProjectMusicalNumber: vi.fn(),
  updateVirtualMix: vi.fn(async (_id, updates) => ({ ...mockMix, ...updates })),
  saveServerSession: vi.fn(),
}));

vi.mock('../components/PlayerDashboard', () => ({
  default: function MockPlayerDashboard(props) {
    mockPlayerProps(props);
    return (
      <div data-testid="player-dashboard">
        <button
          type="button"
          data-testid="trigger-open-advanced-mix"
          onClick={() => props.onOpenAdvancedMix?.(mockMix)}
        >
          Open Advanced Mix
        </button>
      </div>
    );
  },
}));

vi.mock('../components/Editor', () => ({
  default: function MockEditor(props) {
    mockEditorRender(props);
    useEffect(() => {
      const active = getLoadProgress();
      if (active?.status === 'running') {
        finishLoadProgress(null, active.id);
      }
    }, [props.advancedMixSession?.mix?.id]);
    return (
      <div data-testid="daw-editor">
        Editor: {props.advancedMixSession?.mix?.name || props.remoteSession?.projectName}
      </div>
    );
  },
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
  default: () => <div data-testid="landing" />,
}));
vi.mock('../components/UpdateNotificationModal', () => ({
  default: () => null,
}));

import App from '../App';

function LocationReadout() {
  const location = useLocation();
  return <div data-testid="loc">{location.pathname}</div>;
}

describe('App Advanced Mix routing & load completion', () => {
  let container;
  let root;

  beforeEach(() => {
    finishLoadProgress();
    mockEditorRender.mockClear();
    mockPlayerProps.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    finishLoadProgress();
    vi.clearAllMocks();
  });

  it('navigates to the mix editor route and finishes loading when opening or creating an Advanced Mix from Player', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/player']}>
          <LocationReadout />
          <App />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[data-testid="player-dashboard"]')).not.toBeNull();

    const triggerBtn = container.querySelector('[data-testid="trigger-open-advanced-mix"]');
    await act(async () => {
      triggerBtn.click();
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/daw/projects/proj-1/mix/mix-adv-1');
    expect(container.querySelector('[data-testid="daw-editor"]')).not.toBeNull();
    expect(container.textContent).toContain('I Have a Dream - Advanced Mix');
    expect(getLoadProgress()?.status).not.toBe('running');
  });

  it('loads a user mix from myDevice.mixes on direct deep-link / reload to /daw/projects/:projectId/mix/:mixId', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/daw/projects/proj-1/mix/mix-adv-1']}>
          <LocationReadout />
          <App />
        </MemoryRouter>
      );
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe('/daw/projects/proj-1/mix/mix-adv-1');
    expect(container.querySelector('[data-testid="daw-editor"]')).not.toBeNull();
    expect(mockEditorRender).toHaveBeenCalledWith(
      expect.objectContaining({
        advancedMixSession: expect.objectContaining({
          mix: expect.objectContaining({ id: 'mix-adv-1' }),
          sourceProjectId: 'proj-1',
        }),
      })
    );
    expect(getLoadProgress()?.status).not.toBe('running');
  });
});
