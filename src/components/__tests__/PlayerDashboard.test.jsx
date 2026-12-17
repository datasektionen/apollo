import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlayerDashboard from '../PlayerDashboard';
import { fetchPlayerMyDevice, fetchPlayerTuttiMixes } from '../../lib/serverApi';
import { audioManager } from '../../lib/audioManager';
import { setLocalPcmPersistPaused } from '../../lib/loadStemAudio';
import { resolvePlayerProjectSnapshot } from '../../lib/playerSnapshotCache';
import { PLAYER_COLLECTION_TYPES } from '../../types/player';
import { readLastPlayedState, writeLastPlayedState } from '../../utils/playerLastPlayed';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

const mockSnapshot = {
  durationMs: 30000,
  tracks: [],
  lyrics: {
    useSyncedLyrics: true,
    lines: [
      { id: 'line-1', text: 'First line of lyrics', startMs: 0 },
      { id: 'line-2', text: 'Second line of lyrics', startMs: 2000 },
    ],
  },
};

vi.mock('../../lib/serverApi', () => ({
  fetchPlayerMyDevice: vi.fn(async () => ({
    folders: [],
    playlists: [],
    playlistItemsByPlaylistId: {},
    myMixes: [],
  })),
  fetchPlayerTuttiMixes: vi.fn(async () => [
    {
      id: 'mix-1',
      projectId: 'proj-1',
      presetId: 'full',
      name: 'Song with Lyrics',
      showId: 'show-1',
      showName: 'Show One',
      durationMs: 30000,
    },
  ]),
  fetchPlayerGlobalMixes: vi.fn(async () => []),
  fetchPlayerSearchCredits: vi.fn(async () => []),
  getProjectCredits: vi.fn(async () => ({})),
  bootstrapServerProject: vi.fn(async () => ({
    seq: 1,
    snapshot: mockSnapshot,
  })),
  createVirtualMix: vi.fn(),
  updateVirtualMix: vi.fn(),
  deleteVirtualMix: vi.fn(),
  createPlayerFolder: vi.fn(),
  updatePlayerFolder: vi.fn(),
  deletePlayerFolder: vi.fn(),
  createPlayerPlaylist: vi.fn(),
  updatePlayerPlaylist: vi.fn(),
  deletePlayerPlaylist: vi.fn(),
  addPlayerPlaylistItem: vi.fn(),
  deletePlayerPlaylistItem: vi.fn(),
  reorderPlayerPlaylistItems: vi.fn(),
  downloadMediaBlob: vi.fn(),
}));

vi.mock('../../lib/playerSnapshotCache', () => ({
  resolvePlayerProjectSnapshot: vi.fn(async () => ({
    snapshot: mockSnapshot,
    latestSeq: 1,
    reused: false,
  })),
  readCachedProjectSnapshot: vi.fn(() => null),
  writeCachedProjectSnapshot: vi.fn(),
}));

vi.mock('../../lib/loadStemAudio', () => ({
  loadStemsIntoMediaCache: vi.fn(async () => ({
    audioBuffers: new Map(),
    failedBlobIds: [],
  })),
  setLocalPcmPersistPaused: vi.fn(),
  createStaleAudioLoadError: () => {
    const error = new Error('StaleAudioLoad');
    error.name = 'StaleAudioLoad';
    return error;
  },
}));

vi.mock('../../lib/audioManager', () => ({
  audioManager: {
    mediaCache: new Map(),
    audioContext: { state: 'running' },
    isPlaying: false,
    play: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    stop: vi.fn(),
    pause: vi.fn(async () => {}),
    seek: vi.fn(async () => {}),
    getCurrentTime: vi.fn(() => 0),
    loadAudioBuffer: vi.fn(async () => null),
    decodeAudioFile: vi.fn(async () => null),
    updateTrackMix: vi.fn(),
    setOutputVolume: vi.fn(),
    setPlaybackRate: vi.fn(async () => {}),
    setTransposeSemitones: vi.fn(async () => {}),
    setPlaybackSpeedSettings: vi.fn(),
    setPlaybackOutputConfig: vi.fn(async () => {}),
    setMasterVolumeCurve: vi.fn(),
    setMasterHeadroomEnabled: vi.fn(),
    setPanLawStereoDb: vi.fn(),
    applyOutputDeviceAndPanLaw: vi.fn(async () => {}),
    setOutputDevice: vi.fn(async () => {}),
    getAudioContext: vi.fn(() => ({ destination: {} })),
    subscribePlaybackInterrupted: vi.fn(() => () => {}),
    subscribePlaybackStarted: vi.fn(() => () => {}),
    setStretchPreload: vi.fn(),
    setWaveformTrackingEnabled: vi.fn(),
    retainOnly: vi.fn(() => 0),
    ensureStretchNode: vi.fn(async () => null),
  },
}));

function render(ui) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('PlayerDashboard - Settings and Lyrics View Priority', () => {
  let view;
  const session = {
    user: { id: 'user-1', name: 'Test User', isAdmin: false },
  };

  beforeEach(() => {
    audioManager.play.mockClear();
    audioManager.resume.mockClear();
    audioManager.pause.mockClear();
    audioManager.stop.mockClear();
    audioManager.updateTrackMix.mockClear();
    audioManager.setStretchPreload.mockClear();
    audioManager.setWaveformTrackingEnabled.mockClear();
    audioManager.retainOnly.mockClear();
    audioManager.subscribePlaybackStarted.mockClear();
    audioManager.ensureStretchNode.mockClear();
    setLocalPcmPersistPaused.mockClear();
    audioManager.isPlaying = false;
    audioManager.audioContext = { state: 'running' };
    audioManager.getCurrentTime.mockReturnValue(0);
    const store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    };
    if (!navigator.mediaDevices) {
      navigator.mediaDevices = {
        enumerateDevices: vi.fn(async () => []),
        getUserMedia: vi.fn(async () => ({ getTracks: () => [] })),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };
    } else {
      navigator.mediaDevices.getUserMedia = vi.fn(async () => ({ getTracks: () => [] }));
    }
    window.alert = vi.fn();
  });

  afterEach(() => {
    view?.unmount();
    view = null;
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('allows opening settings when lyrics is open and returns to lyrics when closing settings', async () => {
    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    // Wait for initial data to load and render the song in the table
    const songRow = Array.from(view.container.querySelectorAll('div')).find(
      (el) => el.textContent.includes('Song with Lyrics') && el.className.includes('grid-cols-')
    );
    expect(songRow).toBeTruthy();

    // Double-click to play the song
    await act(async () => {
      songRow.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    // Now currentPlaybackLyrics is set. Let's find the lyrics toggle button in the bottom bar
    const lyricsButton = view.container.querySelector('button[title="Lyrics"][aria-label="Lyrics"]');
    expect(lyricsButton).toBeTruthy();
    expect(lyricsButton.disabled).toBe(false);

    // Toggle lyrics open
    await act(async () => {
      lyricsButton.click();
    });

    // Verify lyrics view is open
    expect(view.container.querySelector('[aria-label="Lyrics lines"]')).toBeTruthy();
    expect(lyricsButton.getAttribute('aria-pressed')).toBe('true');

    // Open User profile menu
    const userMenuButton = view.container.querySelector('button[title="User menu"]');
    expect(userMenuButton).toBeTruthy();
    await act(async () => {
      userMenuButton.click();
    });

    // Click "Settings" in the user menu dropdown
    const settingsMenuItem = Array.from(view.container.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Settings'
    );
    expect(settingsMenuItem).toBeTruthy();
    await act(async () => {
      settingsMenuItem.click();
    });

    // Verify Settings panel IS OPEN and lyrics view is NOT visible
    expect(view.container.querySelector('[aria-label="Lyrics lines"]')).toBeNull();
    const settingsHeader = Array.from(view.container.querySelectorAll('h2')).find(
      (h) => h.textContent.trim() === 'Settings'
    );
    expect(settingsHeader).toBeTruthy();
    expect(view.container.textContent).toContain('Playback and device options for the player.');
    // In settings, the footer lyrics button should not show active state
    expect(lyricsButton.getAttribute('aria-pressed')).toBe('false');

    // Click the "Close" button inside the Settings panel
    const closeSettingsButton = Array.from(view.container.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Close' && b.closest('.border-b')
    );
    expect(closeSettingsButton).toBeTruthy();
    await act(async () => {
      closeSettingsButton.click();
    });

    // Verify we are back on the Lyrics screen!
    expect(view.container.querySelector('[aria-label="Lyrics lines"]')).toBeTruthy();
    expect(lyricsButton.getAttribute('aria-pressed')).toBe('true');
    expect(Array.from(view.container.querySelectorAll('h2')).some((h) => h.textContent.trim() === 'Settings')).toBe(false);
  });

  it('closes settings and returns to lyrics when clicking the lyrics button while settings is open', async () => {
    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    const songRow = Array.from(view.container.querySelectorAll('div')).find(
      (el) => el.textContent.includes('Song with Lyrics') && el.className.includes('grid-cols-')
    );
    expect(songRow).toBeTruthy();
    await act(async () => {
      songRow.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    const lyricsButton = view.container.querySelector('button[title="Lyrics"][aria-label="Lyrics"]');
    await act(async () => {
      lyricsButton.click();
    });

    expect(view.container.querySelector('[aria-label="Lyrics lines"]')).toBeTruthy();

    // Open settings
    const userMenuButton = view.container.querySelector('button[title="User menu"]');
    await act(async () => {
      userMenuButton.click();
    });
    const settingsMenuItem = Array.from(view.container.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'Settings'
    );
    await act(async () => {
      settingsMenuItem.click();
    });

    // Settings is visible
    expect(view.container.textContent).toContain('Playback and device options for the player.');
    expect(view.container.querySelector('[aria-label="Lyrics lines"]')).toBeNull();

    // Click lyrics button while in settings
    await act(async () => {
      lyricsButton.click();
    });

    // Verify settings closed and lyrics view is shown
    expect(view.container.querySelector('[aria-label="Lyrics lines"]')).toBeTruthy();
    expect(lyricsButton.getAttribute('aria-pressed')).toBe('true');
  });

  it('renders Install App button to the left of the Player/DAW toggle in browser mode and hides it in standalone mode', async () => {
    // 1. Browser mode: should render Install App link
    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    const installBtn = view.container.querySelector('a[href="/download"]');
    expect(installBtn).toBeTruthy();
    expect(installBtn.textContent).toContain('Install App');

    // Verify it is placed before the Player/DAW toggle in the DOM
    const dawBtn = Array.from(view.container.querySelectorAll('button')).find(
      (b) => b.textContent.trim() === 'DAW'
    );
    expect(dawBtn).toBeTruthy();
    expect(installBtn.compareDocumentPosition(dawBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    view.unmount();
    view = null;

    // 2. Standalone mode: should NOT render Install App button
    window.Capacitor = { isNativePlatform: () => true };
    try {
      await act(async () => {
        view = render(
          <PlayerDashboard
            session={session}
            onLogout={vi.fn()}
            onSwitchToDawDashboard={vi.fn()}
          />
        );
      });

      expect(view.container.querySelector('a[href="/download"]')).toBeNull();
    } finally {
      delete window.Capacitor;
    }
  });

  it('uses default cursor on show and playlist rows, centers 3-dots column, and opens Move submenus', async () => {
    const promptSpy = vi.spyOn(window, 'prompt');
    fetchPlayerTuttiMixes.mockResolvedValueOnce([
      {
        id: 'mix-tutti-1',
        projectId: 'proj-1',
        presetId: 'tutti',
        name: 'Opening Number',
        projectName: 'Opening Number',
        musicalNumber: '1.0',
        showId: 'show-1',
        showName: 'Show One',
        durationMs: 30000,
      },
      {
        id: 'mix-tutti-2',
        projectId: 'proj-2',
        presetId: 'tutti',
        name: 'Finale',
        projectName: 'Finale',
        musicalNumber: '2.0',
        showId: 'show-2',
        showName: 'Show Two',
        durationMs: 45000,
      },
    ]);
    fetchPlayerMyDevice.mockResolvedValueOnce({
      folders: [{ id: 'folder-1', name: 'Practice Folder', parentFolderId: null }],
      playlists: [
        { id: 'pl-1', name: 'Rehearsal A', folderId: null },
        { id: 'pl-2', name: 'Rehearsal B', folderId: null },
      ],
      playlistItemsByPlaylistId: {
        'pl-1': [
          {
            id: 'pi-1',
            mixId: 'mix-saved-1',
            mix: {
              id: 'mix-saved-1',
              projectId: 'proj-2',
              presetId: 'practice',
              name: 'Tenor Line',
              projectName: 'Finale',
              musicalNumber: '2.0',
              showId: 'show-2',
              showName: 'Show Two',
              durationMs: 45000,
            },
          },
        ],
        'pl-2': [],
      },
      mixes: [
        {
          id: 'mix-saved-1',
          projectId: 'proj-2',
          presetId: 'practice',
          name: 'Tenor Line',
          projectName: 'Finale',
          musicalNumber: '2.0',
          showId: 'show-2',
          showName: 'Show Two',
          durationMs: 45000,
        },
        {
          id: 'mix-saved-root',
          projectId: 'proj-1',
          presetId: 'practice',
          name: 'Root Saved Mix',
          projectName: 'Opening Number',
          musicalNumber: '1.0',
          showId: 'show-1',
          showName: 'Show One',
          folderId: null,
          durationMs: 30000,
        },
      ],
    });

    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    // 1. Show row uses cursor-default, unified grid & 54px height, and centered 3-dots cell in 34px trailing column
    const showRow = Array.from(view.container.querySelectorAll('.player-track-row')).find((el) => (
      el.textContent.includes('Opening Number')
    ));
    expect(showRow).toBeTruthy();
    expect(showRow.className).toContain('cursor-default');
    expect(showRow.className).not.toContain('cursor-pointer');
    expect(showRow.className).toContain('grid-cols-[56px_minmax(0,1fr)_64px_34px]');
    expect(showRow.className).toContain('min-h-[54px]');
    expect(showRow.className).toContain('pr-0');
    const showDotsBtn = showRow.querySelector('button[title="Options"]');
    expect(showDotsBtn.parentElement.className).toContain('justify-center');

    // 2. Right-clicking root saved mix opens "Move to playlist" submenu (NOT window.prompt)
    const rootMixSidebarBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find((el) => (
      el.textContent.includes('Root Saved Mix')
    ));
    expect(rootMixSidebarBtn).toBeTruthy();
    await act(async () => {
      rootMixSidebarBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 }));
    });
    const moveToPlaylistBtn = Array.from(view.container.querySelectorAll('button')).find((b) => (
      b.textContent.includes('Move to playlist')
    ));
    expect(moveToPlaylistBtn).toBeTruthy();
    await act(async () => {
      moveToPlaylistBtn.click();
    });
    expect(promptSpy).not.toHaveBeenCalled();
    expect(view.container.textContent).toContain('New playlist');
    expect(view.container.textContent).toContain('Library root');
    const newPlNode = Array.from(view.container.querySelectorAll('button')).find((b) => b.textContent.trim() === 'New playlist');
    const rootNode = Array.from(view.container.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Library root');
    expect(newPlNode.nextElementSibling).toBe(rootNode);
    expect(rootNode.nextElementSibling?.className).toContain('border-t');

    // 3. Right-clicking a playlist opens "Move to folder" starting with "New folder", "Library root", separator
    const playlistSidebarBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find((el) => (
      el.textContent.includes('Rehearsal A')
    ));
    await act(async () => {
      playlistSidebarBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 80, clientY: 160 }));
    });
    const moveToFolderBtn = Array.from(view.container.querySelectorAll('button')).find((b) => (
      b.textContent.includes('Move to folder')
    ));
    expect(moveToFolderBtn).toBeTruthy();
    await act(async () => {
      moveToFolderBtn.click();
    });
    const newFolderNode = Array.from(view.container.querySelectorAll('button')).find((b) => b.textContent.trim() === 'New folder');
    const folderRootNode = Array.from(view.container.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Library root');
    expect(newFolderNode).toBeTruthy();
    expect(newFolderNode.nextElementSibling).toBe(folderRootNode);
    expect(folderRootNode.nextElementSibling?.className).toContain('border-t');

    // 4. Open Rehearsal A playlist: rows use cursor-default, show name is clickable cursor-pointer -> navigates to Show Two
    await act(async () => {
      playlistSidebarBtn.click();
    });
    const playlistRow = Array.from(view.container.querySelectorAll('.player-track-row')).find((el) => (
      el.textContent.includes('Tenor Line')
    ));
    expect(playlistRow).toBeTruthy();
    expect(playlistRow.className).toContain('cursor-default');
    expect(playlistRow.className).not.toContain('cursor-grab');
    expect(playlistRow.className).toContain('grid-cols-[56px_minmax(0,1fr)_64px_34px]');
    expect(playlistRow.className).toContain('min-h-[54px]');
    expect(playlistRow.className).toContain('pr-0');
    const playlistDotsBtn = playlistRow.querySelector('button[title="Options"]');
    expect(playlistDotsBtn.parentElement.className).toContain('justify-center');

    const showLinkBtn = Array.from(playlistRow.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Show Two');
    expect(showLinkBtn).toBeTruthy();
    expect(showLinkBtn.className).toContain('cursor-pointer');
    await act(async () => {
      showLinkBtn.click();
    });
    expect(view.container.querySelector('h2')?.textContent).toBe('Show Two');
  });

  it('pre-queues the last-played song at its saved timestamp on launch without auto-playing, then resumes from that timestamp', async () => {
    writeLastPlayedState(session, {
      item: {
        id: 'mix-1',
        mixId: 'mix-1',
        projectId: 'proj-1',
        presetId: 'full',
        name: 'Song with Lyrics',
        showId: 'show-1',
        showName: 'Show One',
        durationMs: 30000,
      },
      collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
      collectionId: 'show:show-1',
      positionSec: 17.5,
      durationSec: 30,
    });

    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    // Should be pre-queued in paused state, never auto-playing on launch
    expect(audioManager.play).not.toHaveBeenCalled();

    const nowPlaying = view.container.querySelector('[data-player-region="now-playing"]');
    expect(nowPlaying).toBeTruthy();
    expect(nowPlaying.textContent).toContain('Song with Lyrics');
    expect(nowPlaying.textContent).toContain('Show One');

    const transportBar = view.container.querySelector('[data-player-region="transport-bar"]');
    expect(transportBar.textContent).toContain('0:17');
    expect(transportBar.textContent).toContain('0:30');

    // Clicking Play starts Web Audio from the saved timestamp (17500 ms)
    const playButton = view.container.querySelector('button[title="Play"]');
    expect(playButton).toBeTruthy();
    expect(playButton.disabled).toBe(false);
    await act(async () => {
      playButton.click();
    });

    expect(audioManager.play).toHaveBeenCalledTimes(1);
    expect(audioManager.play.mock.calls[0][1]).toBe(17500);
    expect(readLastPlayedState(session)?.positionSec).toBeCloseTo(17.5, 1);
  });

  it('keeps bottom-left Now Playing locked to the active song when hovering, single-clicking rows, or browsing other playlists', async () => {
    fetchPlayerTuttiMixes.mockResolvedValueOnce([
      {
        id: 'mix-tutti-1',
        projectId: 'proj-1',
        presetId: 'tutti',
        name: 'Opening Number',
        projectName: 'Opening Number',
        musicalNumber: '1.0',
        showId: 'show-1',
        showName: 'Show One',
        durationMs: 30000,
      },
      {
        id: 'mix-tutti-2',
        projectId: 'proj-2',
        presetId: 'tutti',
        name: 'Second Number',
        projectName: 'Second Number',
        musicalNumber: '1.2',
        showId: 'show-1',
        showName: 'Show One',
        durationMs: 40000,
      },
      {
        id: 'mix-tutti-3',
        projectId: 'proj-3',
        presetId: 'tutti',
        name: 'Finale',
        projectName: 'Finale',
        musicalNumber: '2.0',
        showId: 'show-2',
        showName: 'Show Two',
        durationMs: 45000,
      },
    ]);
    fetchPlayerMyDevice.mockResolvedValueOnce({
      folders: [],
      playlists: [
        { id: 'pl-1', name: 'Rehearsal A', folderId: null },
      ],
      playlistItemsByPlaylistId: {
        'pl-1': [
          {
            id: 'pi-1',
            mixId: 'mix-saved-1',
            mix: {
              id: 'mix-saved-1',
              projectId: 'proj-3',
              presetId: 'practice',
              name: 'Tenor Line',
              projectName: 'Finale',
              musicalNumber: '2.0',
              showId: 'show-2',
              showName: 'Show Two',
              durationMs: 45000,
            },
          },
        ],
      },
      mixes: [],
    });

    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    // Double-click Opening Number to start playing it
    const openingRow = Array.from(view.container.querySelectorAll('.player-track-row')).find(
      (el) => el.textContent.includes('Opening Number')
    );
    const secondRow = Array.from(view.container.querySelectorAll('.player-track-row')).find(
      (el) => el.textContent.includes('Second Number')
    );
    expect(openingRow).toBeTruthy();
    expect(secondRow).toBeTruthy();

    await act(async () => {
      openingRow.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    const nowPlaying = view.container.querySelector('[data-player-region="now-playing"]');
    expect(nowPlaying.textContent).toContain('Opening Number');
    expect(nowPlaying.textContent).toContain('Show One');

    // Hover and single-click Second Number -> selection moves, but Now Playing stays locked
    await act(async () => {
      secondRow.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      secondRow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(secondRow.getAttribute('data-selected')).toBe('true');
    expect(secondRow.getAttribute('data-active')).toBe('false');
    expect(openingRow.getAttribute('data-active')).toBe('true');
    expect(nowPlaying.textContent).toContain('Opening Number');
    expect(nowPlaying.textContent).not.toContain('Second Number');

    // Browse to Rehearsal A playlist and single-click Tenor Line -> Now Playing must STILL show Opening Number / Show One
    const playlistBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (el) => el.textContent.includes('Rehearsal A')
    );
    await act(async () => {
      playlistBtn.click();
    });

    const tenorRow = Array.from(view.container.querySelectorAll('.player-track-row')).find(
      (el) => el.textContent.includes('Tenor Line')
    );
    expect(tenorRow).toBeTruthy();
    await act(async () => {
      tenorRow.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      tenorRow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(tenorRow.getAttribute('data-selected')).toBe('true');
    expect(tenorRow.getAttribute('data-active')).toBe('false');
    expect(nowPlaying.textContent).toContain('Opening Number');
    expect(nowPlaying.textContent).toContain('Show One');
    expect(nowPlaying.textContent).not.toContain('Tenor Line');
    expect(nowPlaying.textContent).not.toContain('Show Two');
  });

  it('plays root mixes on single-click, playlists on double-click, and folder first playlists on double-click', async () => {
    fetchPlayerTuttiMixes.mockResolvedValueOnce([]);
    fetchPlayerMyDevice.mockResolvedValueOnce({
      folders: [
        { id: 'folder-1', name: 'Practice Folder', parentFolderId: null, createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      ],
      playlists: [
        { id: 'pl-root', name: 'Root Playlist', folderId: null, createdAt: '2026-01-02', updatedAt: '2026-02-01' },
        { id: 'pl-folder', name: 'Folder Playlist', folderId: 'folder-1', createdAt: '2026-01-03', updatedAt: '2026-03-01' },
      ],
      playlistItemsByPlaylistId: {
        'pl-root': [
          {
            id: 'pi-root-1',
            mixId: 'mix-pl-1',
            mix: {
              id: 'mix-pl-1',
              projectId: 'proj-pl-1',
              presetId: 'practice',
              name: 'Playlist First Track',
              showId: 'show-1',
              showName: 'Show One',
              durationMs: 30000,
            },
          },
        ],
        'pl-folder': [
          {
            id: 'pi-folder-1',
            mixId: 'mix-folder-1',
            mix: {
              id: 'mix-folder-1',
              projectId: 'proj-folder-1',
              presetId: 'practice',
              name: 'Folder Playlist Opener',
              showId: 'show-2',
              showName: 'Show Two',
              durationMs: 30000,
            },
          },
        ],
      },
      mixes: [
        {
          id: 'mix-root-1',
          projectId: 'proj-root-1',
          presetId: 'practice',
          name: 'Root Saved Mix',
          showId: 'show-1',
          showName: 'Show One',
          folderId: null,
          durationMs: 30000,
          createdAt: '2026-01-04',
          updatedAt: '2026-04-01',
        },
      ],
    });

    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    const nowPlaying = view.container.querySelector('[data-player-region="now-playing"]');

    // 1. Single-click a root mix -> plays immediately
    const rootMixBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (el) => el.textContent.includes('Root Saved Mix')
    );
    expect(rootMixBtn).toBeTruthy();
    await act(async () => {
      rootMixBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 60, clientY: 120 }));
    });
    expect(audioManager.play).toHaveBeenCalledTimes(1);
    expect(nowPlaying.textContent).toContain('Root Saved Mix');

    // 2. Double-click a playlist -> plays its first playable song
    const rootPlaylistBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (el) => el.textContent.includes('Root Playlist')
    );
    expect(rootPlaylistBtn).toBeTruthy();
    await act(async () => {
      rootPlaylistBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(audioManager.play).toHaveBeenCalledTimes(2);
    expect(nowPlaying.textContent).toContain('Playlist First Track');

    // 3. Double-click a folder -> opens folder on click 1 and plays first song in first playlist on click 2
    const folderBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (el) => el.textContent.includes('Practice Folder')
    );
    expect(folderBtn).toBeTruthy();
    await act(async () => {
      folderBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 70, clientY: 220 }));
    });
    const innerPlaylistBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (el) => el.textContent.includes('Folder Playlist')
    );
    expect(innerPlaylistBtn).toBeTruthy();
    await act(async () => {
      innerPlaylistBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2, clientX: 70, clientY: 220 }));
    });
    expect(audioManager.play).toHaveBeenCalledTimes(3);
    expect(nowPlaying.textContent).toContain('Folder Playlist Opener');
    expect(nowPlaying.textContent).toContain('Show Two');
  });

  it('renders fixed-size icon-only circular Play/Pause and Shuffle controls in the hero without shifting layout on toggle', async () => {
    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    const heroHeader = view.container.querySelector('header.player-hero-surface');
    expect(heroHeader).toBeTruthy();

    const heroPlayBtn = heroHeader.querySelector('button.player-play-cta');
    const heroShuffleBtn = heroHeader.querySelector('button[aria-label="Shuffle"]');
    expect(heroPlayBtn).toBeTruthy();
    expect(heroShuffleBtn).toBeTruthy();

    // Fixed circular dimensions & icon-only (no text that could resize the button)
    expect(heroPlayBtn.className).toContain('h-[50px]');
    expect(heroPlayBtn.className).toContain('w-[50px]');
    expect(heroPlayBtn.textContent.trim()).toBe('');
    expect(heroPlayBtn.getAttribute('aria-label')).toBe('Play Show One');

    expect(heroShuffleBtn.className).toContain('h-10');
    expect(heroShuffleBtn.className).toContain('w-10');
    expect(heroShuffleBtn.textContent.trim()).toBe('');
    expect(heroShuffleBtn.getAttribute('aria-pressed')).toBe('false');

    // Toggling Play keeps exact same icon-only dimensions and updates aria-label/title
    await act(async () => {
      heroPlayBtn.click();
    });
    expect(heroPlayBtn.textContent.trim()).toBe('');
    expect(heroPlayBtn.getAttribute('aria-label')).toBe('Pause Show One');
    expect(heroPlayBtn.getAttribute('title')).toBe('Pause');

    // Toggling Shuffle sets aria-pressed and shows the active dot indicator
    await act(async () => {
      heroShuffleBtn.click();
    });
    expect(heroShuffleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(heroShuffleBtn.querySelector('span.rounded-full')).toBeTruthy();
  });

  it('shows 38px lyre in browser mode and tracked Back/Forward in standalone desktop mode', async () => {
    fetchPlayerMyDevice.mockResolvedValue({
      folders: [],
      playlists: [
        { id: 'pl-1', name: 'Rehearsal A', folderId: null },
      ],
      playlistItemsByPlaylistId: {
        'pl-1': [
          {
            id: 'pi-1',
            mixId: 'mix-saved-1',
            mix: {
              id: 'mix-saved-1',
              projectId: 'proj-1',
              presetId: 'practice',
              name: 'Tenor Line',
              showId: 'show-1',
              showName: 'Show One',
              durationMs: 30000,
            },
          },
        ],
      },
      mixes: [],
    });

    // 1. Browser mode: 38px lyre mark (not wide wordmark) + active Home icon beside Search, no Back/Forward
    await act(async () => {
      view = render(
        <MemoryRouter initialEntries={['/player']}>
          <Routes>
            <Route
              path="/player/*"
              element={(
                <PlayerDashboard
                  session={session}
                  onLogout={vi.fn()}
                  onSwitchToDawDashboard={vi.fn()}
                />
              )}
            />
          </Routes>
        </MemoryRouter>
      );
    });

    const lyreBtn = view.container.querySelector('button[aria-label="Apollo"]');
    expect(lyreBtn).toBeTruthy();
    const lyreImg = lyreBtn.querySelector('img');
    expect(lyreImg).toBeTruthy();
    expect(lyreImg.className).toContain('h-[38px]');
    expect(lyreImg.className).toContain('w-[38px]');
    expect(lyreImg.getAttribute('src')).toContain('mark.svg');
    expect(view.container.querySelector('button[aria-label="Go back"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Go forward"]')).toBeNull();

    const homeBtn = view.container.querySelector('button[aria-label="Home"]');
    expect(homeBtn).toBeTruthy();
    expect(homeBtn.getAttribute('data-active')).toBe('true');

    // Navigating to a playlist clears Home active state; clicking Home returns cleanly
    const playlistBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (el) => el.textContent.includes('Rehearsal A')
    );
    await act(async () => {
      playlistBtn.click();
    });
    expect(homeBtn.getAttribute('data-active')).toBe('false');
    await act(async () => {
      homeBtn.click();
    });
    expect(homeBtn.getAttribute('data-active')).toBe('true');

    view.unmount();
    view = null;

    // 2. Standalone desktop mode: no lyre mark; Back/Forward buttons track in-app navigation accurately
    window.Capacitor = { isNativePlatform: () => true };
    try {
      await act(async () => {
        view = render(
          <MemoryRouter initialEntries={['/player']}>
            <Routes>
              <Route
                path="/player/*"
                element={(
                  <PlayerDashboard
                    session={session}
                    onLogout={vi.fn()}
                    onSwitchToDawDashboard={vi.fn()}
                  />
                )}
              />
            </Routes>
          </MemoryRouter>
        );
      });

      expect(view.container.querySelector('button[aria-label="Apollo"]')).toBeNull();
      const backBtn = view.container.querySelector('button[aria-label="Go back"]');
      const forwardBtn = view.container.querySelector('button[aria-label="Go forward"]');
      expect(backBtn).toBeTruthy();
      expect(forwardBtn).toBeTruthy();
      expect(backBtn.disabled).toBe(true);
      expect(forwardBtn.disabled).toBe(true);

      // Navigate into playlist -> Back becomes enabled, Forward still disabled
      const standalonePlaylistBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
        (el) => el.textContent.includes('Rehearsal A')
      );
      await act(async () => {
        standalonePlaylistBtn.click();
      });
      expect(view.container.querySelector('h2')?.textContent).toBe('Rehearsal A');
      expect(backBtn.disabled).toBe(false);
      expect(forwardBtn.disabled).toBe(true);

      // Click Back -> returns to Show One; Back disabled at root, Forward enabled
      await act(async () => {
        backBtn.click();
      });
      expect(view.container.querySelector('h2')?.textContent).toBe('Show One');
      expect(backBtn.disabled).toBe(true);
      expect(forwardBtn.disabled).toBe(false);

      // Click Forward -> returns to Rehearsal A; Back enabled, Forward disabled
      await act(async () => {
        forwardBtn.click();
      });
      expect(view.container.querySelector('h2')?.textContent).toBe('Rehearsal A');
      expect(backBtn.disabled).toBe(false);
      expect(forwardBtn.disabled).toBe(true);
    } finally {
      delete window.Capacitor;
      fetchPlayerMyDevice.mockResolvedValue({
        folders: [],
        playlists: [],
        playlistItemsByPlaylistId: {},
        myMixes: [],
      });
    }
  });

  it('resumes an interrupted AudioContext when MediaSession Play fires while player state is still playing', async () => {
    const handlers = {};
    const originalMediaSession = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      writable: true,
      value: {
        metadata: null,
        playbackState: 'none',
        setActionHandler: vi.fn((action, fn) => {
          handlers[action] = fn;
        }),
        setPositionState: vi.fn(),
      },
    });
    fetchPlayerMyDevice.mockResolvedValue({
      folders: [],
      playlists: [],
      playlistItemsByPlaylistId: {},
      mixes: [
        {
          id: 'mix-bg-1',
          projectId: 'proj-1',
          presetId: 'tutti',
          name: 'Background Test Mix',
          showId: 'show-1',
          showName: 'Show One',
          folderId: null,
          durationMs: 30000,
        },
      ],
    });

    try {
      await act(async () => {
        view = render(
          <PlayerDashboard
            session={session}
            onLogout={vi.fn()}
            onSwitchToDawDashboard={vi.fn()}
          />
        );
      });

      const mixBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
        (el) => el.textContent.includes('Background Test Mix')
      );
      expect(mixBtn).toBeTruthy();

      await act(async () => {
        mixBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      });
      expect(audioManager.play).toHaveBeenCalledTimes(1);

      // Simulate iOS background interruption leaving player state as playing while AudioContext is interrupted
      audioManager.isPlaying = true;
      audioManager.audioContext = { state: 'interrupted' };
      audioManager.resume.mockClear();

      expect(typeof handlers.play).toBe('function');
      await act(async () => {
        handlers.play();
      });

      expect(audioManager.resume).toHaveBeenCalledTimes(1);
    } finally {
      if (originalMediaSession) {
        Object.defineProperty(navigator, 'mediaSession', originalMediaSession);
      } else {
        delete navigator.mediaSession;
      }
      fetchPlayerMyDevice.mockResolvedValue({
        folders: [],
        playlists: [],
        playlistItemsByPlaylistId: {},
        myMixes: [],
      });
    }
  });

  it('disables eager worklet/waveform overhead on mount, evicts old stems, pauses local PCM persist during playback, and re-applies mix after AudioContext recreate', async () => {
    let playbackStartedListener = null;
    audioManager.subscribePlaybackStarted.mockImplementation((cb) => {
      playbackStartedListener = cb;
      return () => {
        if (playbackStartedListener === cb) playbackStartedListener = null;
      };
    });

    const snapshotWithTrack = {
      durationMs: 30000,
      tracks: [
        {
          id: 'track-choir-1',
          name: 'Soprano',
          role: 'choir',
          volume: 100,
          pan: 0,
          muted: false,
          soloed: false,
          clips: [{ id: 'c1', blobId: 'blob-soprano-1', timelineStartMs: 0, cropStartMs: 0, cropEndMs: 30000 }],
        },
        {
          id: 'track-metro-1',
          name: 'Click',
          role: 'metronome',
          volume: 100,
          pan: 0,
          muted: false,
          soloed: false,
          clips: [{ id: 'c2', blobId: 'blob-metro-1', timelineStartMs: 0, cropStartMs: 0, cropEndMs: 30000 }],
        },
      ],
      lyrics: { useSyncedLyrics: false, lines: [] },
    };
    resolvePlayerProjectSnapshot.mockResolvedValueOnce({
      snapshot: snapshotWithTrack,
      latestSeq: 1,
      reused: false,
    });

    await act(async () => {
      view = render(
        <PlayerDashboard
          session={session}
          onLogout={vi.fn()}
          onSwitchToDawDashboard={vi.fn()}
        />
      );
    });

    // Mount configures Player mode for native C++ rendering & no waveform extraction
    expect(audioManager.setStretchPreload).toHaveBeenCalledWith(false);
    expect(audioManager.setWaveformTrackingEnabled).toHaveBeenCalledWith(false);

    const songRow = Array.from(view.container.querySelectorAll('div')).find(
      (el) => el.textContent.includes('Song with Lyrics') && el.className.includes('grid-cols-')
    );
    expect(songRow).toBeTruthy();

    await act(async () => {
      songRow.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    // Playing a song evicts unrelated stems and pauses background IndexedDB PCM writes
    expect(audioManager.retainOnly).toHaveBeenCalledWith(['blob-soprano-1', 'blob-metro-1']);
    expect(setLocalPcmPersistPaused).toHaveBeenCalledWith(true);

    // Simulating an AudioContext recreate re-applies the active Player realtime mix
    audioManager.updateTrackMix.mockClear();
    expect(typeof playbackStartedListener).toBe('function');
    await act(async () => {
      playbackStartedListener({ reason: 'recreate', contextTime: 10, timelineMs: 1500 });
    });
    expect(audioManager.updateTrackMix).toHaveBeenCalled();

    // Unmount restores DAW defaults and unpauses local PCM persistence
    view.unmount();
    view = null;
    expect(setLocalPcmPersistPaused).toHaveBeenLastCalledWith(false);
    expect(audioManager.setStretchPreload).toHaveBeenLastCalledWith(true);
    expect(audioManager.setWaveformTrackingEnabled).toHaveBeenLastCalledWith(true);
  });
});
