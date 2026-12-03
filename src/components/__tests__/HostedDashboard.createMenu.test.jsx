// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HostedDashboard from '../HostedDashboard';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../hooks/usePlaybackDeviceSettings', () => ({
  usePlaybackDeviceSettings: () => ({
    audioInputs: [],
    audioOutputs: [],
    audioSettings: {},
    outputChannelCount: 2,
    playbackPanLawDb: -3,
    refreshAudioDevices: vi.fn(),
    updateAudioSettings: vi.fn(),
    updatePlaybackPanLawDb: vi.fn(),
    updatePlaybackSpeedSettings: vi.fn(),
  }),
}));

vi.mock('../../hooks/useIsStandalone', () => ({
  useIsStandalone: () => false,
}));

describe('HostedDashboard hero eyebrow & unified Create menu', () => {
  let container;
  let root;

  beforeEach(() => {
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

  const renderDashboard = async (props) => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/daw']}>
          <HostedDashboard
            projects={[]}
            onOpenProject={vi.fn()}
            onLogout={vi.fn()}
            {...props}
          />
        </MemoryRouter>
      );
    });
  };

  it('omits "DAW Studio" eyebrow and hides the Create button when user has access to none of the 3 options', async () => {
    await renderDashboard({
      session: { user: { username: 'singer' }, accessSummary: { canCreateShows: false } },
      shows: [{ id: 's1', name: 'METAspexet 2026', canSeeShow: true, canCreateProjects: false, canManageShow: false }],
      onCreateShow: vi.fn(),
      onCreateProject: vi.fn(),
      onImportProject: vi.fn(),
    });

    expect(container.textContent).not.toMatch(/DAW Studio/i);
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.find((b) => /Create|New Show/i.test(b.textContent || ''))).toBeUndefined();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it('renders a direct neutral "New Show" button with no dropdown when New Show is the only allowed option', async () => {
    const onCreateShow = vi.fn(async () => {});
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Autumn Show');

    await renderDashboard({
      session: { user: { username: 'creator' }, accessSummary: { canCreateShows: true } },
      shows: [{ id: 's1', name: 'METAspexet 2026', canSeeShow: true, canCreateProjects: false, canManageShow: false }],
      onCreateShow,
      onCreateProject: vi.fn(),
      onImportProject: vi.fn(),
    });

    const newShowBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'New Show'
    );
    expect(newShowBtn).toBeTruthy();
    expect(newShowBtn.getAttribute('aria-haspopup')).toBeNull();
    expect(newShowBtn.className).not.toContain('player-play-cta');
    expect(container.querySelector('[role="menu"]')).toBeNull();

    await act(async () => {
      newShowBtn.click();
    });
    expect(promptSpy).toHaveBeenCalledTimes(1);
    expect(onCreateShow).toHaveBeenCalledWith('Autumn Show');
  });

  it('renders neutral "+ Create" menu with New Musical Number and Import Musical Number (omitting New Show) when user can only create projects', async () => {
    const onImportProject = vi.fn(async () => {});

    await renderDashboard({
      session: { user: { username: 'editor' }, accessSummary: { canCreateShows: false } },
      shows: [{ id: 's1', name: 'METAspexet 2026', canSeeShow: true, canCreateProjects: true, canManageShow: false }],
      onCreateShow: vi.fn(),
      onCreateProject: vi.fn(),
      onImportProject,
    });

    const createBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Create'
    );
    expect(createBtn).toBeTruthy();
    expect(createBtn.getAttribute('aria-haspopup')).toBe('menu');
    expect(createBtn.className).not.toContain('player-play-cta');

    await act(async () => {
      createBtn.click();
    });

    const menuItems = Array.from(container.querySelectorAll('[role="menuitem"]'));
    expect(menuItems.map((el) => el.textContent?.trim())).toEqual([
      'New Musical Number',
      'Import Musical Number',
    ]);
    menuItems.forEach((el) => {
      expect(el.innerHTML).not.toContain('--player-accent-text');
    });

    // Clicking Import Musical Number closes the menu while keeping the hidden .zip input mounted
    const fileInput = container.querySelector('input[type="file"][accept=".zip"]');
    expect(fileInput).toBeTruthy();
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {});

    await act(async () => {
      menuItems[1].click();
    });
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(container.querySelector('input[type="file"][accept=".zip"]')).toBe(fileInput);
  });

  it('renders all 3 uniform neutral options in order when user has full create permissions', async () => {
    await renderDashboard({
      session: { user: { username: 'admin' }, accessSummary: { canCreateShows: true } },
      shows: [{ id: 's1', name: 'METAspexet 2026', canSeeShow: true, canCreateProjects: true, canManageShow: true }],
      onCreateShow: vi.fn(),
      onCreateProject: vi.fn(),
      onImportProject: vi.fn(),
    });

    const createBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Create'
    );
    expect(createBtn).toBeTruthy();
    expect(createBtn.className).not.toContain('player-play-cta');

    await act(async () => {
      createBtn.click();
    });

    const menuItems = Array.from(container.querySelectorAll('[role="menuitem"]'));
    expect(menuItems.map((el) => el.textContent?.trim())).toEqual([
      'New Show',
      'New Musical Number',
      'Import Musical Number',
    ]);
    menuItems.forEach((el) => {
      expect(el.innerHTML).not.toContain('--player-accent-text');
      expect(el.innerHTML).not.toContain('player-play-cta');
    });
  });
});
