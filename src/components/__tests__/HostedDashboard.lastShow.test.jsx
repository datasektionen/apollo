// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HostedDashboard from '../HostedDashboard';
import { writeLastDawShowId } from '../../utils/dawLastShow';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../hooks/usePlaybackDeviceSettings', () => ({
  usePlaybackDeviceSettings: () => ({
    audioInputs: [],
    audioOutputs: [],
    audioSettings: {},
    outputChannelCount: 2,
    playbackPanLawDb: -3,
    refreshAudioDevices: vi.fn(),
    setAudioSettings: vi.fn(),
  }),
}));

vi.mock('../../hooks/useIsStandalone', () => ({
  useIsStandalone: () => false,
}));

describe('HostedDashboard last-opened show persistence & access filtering', () => {
  let container;
  let root;
  let store;

  const shows = [
    { id: 'show-1', name: 'Priority First Show', orderIndex: 0, canSeeShow: true },
    { id: 'show-2', name: 'Configured Default Show', orderIndex: 1, canSeeShow: true },
    { id: 'show-3', name: 'Archive Show', orderIndex: 2, canSeeShow: true },
    { id: 'show-secret', name: 'Restricted Secret Show', orderIndex: 3, canSeeShow: false, canCreateProjects: false, canManageShow: false },
  ];

  const projects = [
    { id: 'p1', name: 'Song One', showId: 'show-1', musicalNumber: '1.0' },
    { id: 'p2', name: 'Song Two', showId: 'show-2', musicalNumber: '2.0' },
    { id: 'p3', name: 'Song Three', showId: 'show-3', musicalNumber: '3.0' },
  ];

  const buildSession = (id, defaultDawShowId = 'show-2') => ({
    user: { id, username: id },
    accessSummary: {
      canCreateShows: false,
      showSettings: {
        splitPlayerDawDefaults: true,
        dawDefaultShowId: defaultDawShowId,
      },
    },
  });

  beforeEach(() => {
    store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        store.set(key, String(value));
      },
      removeItem: (key) => {
        store.delete(key);
      },
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  const renderAt = async (initialEntry, props = {}) => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[initialEntry]}>
          <HostedDashboard
            session={buildSession('user-a')}
            shows={shows}
            projects={projects}
            onOpenProject={vi.fn()}
            onLogout={vi.fn()}
            {...props}
          />
        </MemoryRouter>
      );
    });
  };

  it('uses priority default on first visit, restores last opened show on subsequent visits, and preserves priority order while hiding inaccessible shows', async () => {
    // 1. First visit: opens admin-configured default show (show-2)
    await renderAt('/daw');
    expect(container.textContent).toContain('Configured Default Show');
    expect(container.textContent).toContain('Song Two');
    expect(container.textContent).not.toContain('Restricted Secret Show');

    // Open Switch Show dropdown: verify priority ordering and that inaccessible show is excluded
    const switchBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('title') === 'Switch show'
    );
    expect(switchBtn).toBeTruthy();

    await act(async () => {
      switchBtn.click();
    });

    const dropdownButtons = Array.from(container.querySelectorAll('.player-menu button'));
    expect(dropdownButtons.map((b) => b.textContent?.replace(/\d+$/, '').trim())).toEqual([
      'Priority First Show',
      'Configured Default Show',
      'Archive Show',
    ]);
    expect(container.textContent).not.toContain('Restricted Secret Show');

    // Select Archive Show (show-3)
    await act(async () => {
      dropdownButtons[2].click();
    });
    expect(container.textContent).toContain('Archive Show');
    expect(container.textContent).toContain('Song Three');

    // 2. Unmount and revisit /daw (without ?show=): restores Archive Show (show-3)
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);

    await renderAt('/daw');
    expect(container.textContent).toContain('Archive Show');
    expect(container.textContent).toContain('Song Three');

    // Verify dropdown ordering is still priority order, not reordered by recency
    const reopenedSwitchBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('title') === 'Switch show'
    );
    await act(async () => {
      reopenedSwitchBtn.click();
    });
    const reopenedDropdownButtons = Array.from(container.querySelectorAll('.player-menu button'));
    expect(reopenedDropdownButtons.map((b) => b.textContent?.replace(/\d+$/, '').trim())).toEqual([
      'Priority First Show',
      'Configured Default Show',
      'Archive Show',
    ]);
  });

  it('falls back to priority default if user loses access to their previously opened show', async () => {
    const session = buildSession('user-a');
    writeLastDawShowId(session, 'show-secret');

    await renderAt('/daw', { session });
    expect(container.textContent).toContain('Configured Default Show');
    expect(container.textContent).not.toContain('Restricted Secret Show');
  });

  it('falls back to first accessible show in priority order when neither saved show nor configured default is accessible', async () => {
    const restrictedShows = [
      { id: 'show-1', name: 'Priority First Show', orderIndex: 0, canSeeShow: true },
      { id: 'show-3', name: 'Archive Show', orderIndex: 2, canSeeShow: true },
    ];
    const session = buildSession('user-a', 'show-2');
    writeLastDawShowId(session, 'show-secret');

    await renderAt('/daw', { session, shows: restrictedShows });
    expect(container.textContent).toContain('Priority First Show');
    expect(container.textContent).toContain('Song One');
  });

  it('respects accessible ?show= deep link and persists it, while ignoring inaccessible ?show=', async () => {
    const session = buildSession('user-a');
    writeLastDawShowId(session, 'show-3');

    // Inaccessible ?show= is ignored; saved accessible show-3 is opened
    await renderAt('/daw?show=show-secret', { session });
    expect(container.textContent).toContain('Archive Show');
    expect(container.textContent).not.toContain('Restricted Secret Show');

    // Accessible ?show= overrides saved show and updates last opened show
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await renderAt('/daw?show=show-1', { session });
    expect(container.textContent).toContain('Priority First Show');

    // Subsequent plain /daw opens show-1
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await renderAt('/daw', { session });
    expect(container.textContent).toContain('Priority First Show');
  });

  it('isolates saved last-opened show per user', async () => {
    const alice = buildSession('alice');
    const bob = buildSession('bob');
    writeLastDawShowId(alice, 'show-3');

    await renderAt('/daw', { session: bob });
    expect(container.textContent).toContain('Configured Default Show');
  });
});
