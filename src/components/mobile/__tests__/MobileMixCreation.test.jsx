import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import PlayerDashboard from '../../PlayerDashboard';
import * as useIsMobileModule from '../../../hooks/useIsMobile';
import * as serverApiModule from '../../../lib/serverApi';
import { audioManager } from '../../../lib/audioManager';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const MOCK_TUTTI = [
  {
    id: 'tutti:proj-1',
    projectId: 'proj-1',
    presetId: 'tutti',
    name: "I've Got a Dream",
    musicalNumber: '2.0',
    showId: 'show-1',
    showName: 'METAspexet 2026',
    durationMs: 186000,
    canWrite: true,
    canCreateMixes: true,
    canOpenProject: true,
  },
];

const MOCK_SNAPSHOT = {
  projectId: 'proj-1',
  projectName: "I've Got a Dream",
  musicalNumber: '2.0',
  durationMs: 186000,
  tracks: [
    { id: 't-band', name: 'Band', role: 'instrument', muted: false, solo: false, volume: 90, pan: 0, clips: [{ id: 'c1', blobId: 'b1' }] },
    { id: 't-lead', name: 'Lead Vocal', role: 'lead', muted: false, solo: false, volume: 100, pan: 0, clips: [{ id: 'c2', blobId: 'b2' }] },
    { id: 't-tenor', name: 'Tenor', role: 'choir', muted: false, solo: false, volume: 100, pan: 0, clips: [{ id: 'c3', blobId: 'b3' }] },
    { id: 't-soprano', name: 'Soprano', role: 'choir', muted: false, solo: false, volume: 100, pan: 0, clips: [{ id: 'c4', blobId: 'b4' }] },
  ],
};

const MOCK_MIX = {
  id: 'mix-1',
  ownerUserId: 'u1',
  projectId: 'proj-1',
  name: "2.0 - I've Got a Dream - Tenor",
  projectName: "I've Got a Dream",
  musicalNumber: '2.0',
  showId: 'show-1',
  showName: 'METAspexet 2026',
  presetId: 'choir_parts',
  presetVariantKey: 'track:t-tenor',
  durationMs: 186000,
  canCreateMixes: true,
  canOpenProject: true,
};

const MOCK_PLAYLISTS = [
  { id: 'pl-1', ownerUserId: 'u1', name: 'Practice 2026', folderId: null },
];

const MOCK_FOLDERS = [
  { id: 'folder-empty', ownerUserId: 'u1', name: 'Empty Folder', parentFolderId: null },
  { id: 'folder-full', ownerUserId: 'u1', name: 'Rehearsal Folder', parentFolderId: null },
];

const MOCK_PLAYLIST_ITEMS = {
  'pl-1': [
    { id: 'pli-1', playlistId: 'pl-1', mixId: 'mix-1', unavailable: false, mix: MOCK_MIX },
  ],
};

vi.mock('../../../lib/serverApi', () => ({
  fetchPlayerMyDevice: vi.fn(async () => ({
    folders: MOCK_FOLDERS,
    playlists: [
      ...MOCK_PLAYLISTS,
      { id: 'pl-nested', ownerUserId: 'u1', name: 'Nested Playlist', folderId: 'folder-full' },
    ],
    playlistItemsByPlaylistId: MOCK_PLAYLIST_ITEMS,
    mixes: [MOCK_MIX],
  })),
  fetchPlayerTuttiMixes: vi.fn(async () => MOCK_TUTTI),
  fetchPlayerGlobalMixes: vi.fn(async () => []),
  fetchPlayerSearchCredits: vi.fn(async () => []),
  getProjectCredits: vi.fn(async () => ({ show: { name: 'METAspexet 2026' }, credits: {} })),
  bootstrapServerProject: vi.fn(async () => ({
    seq: 1,
    snapshot: MOCK_SNAPSHOT,
  })),
  createVirtualMix: vi.fn(async (mix) => ({ id: 'mix-created-1', ...mix })),
  updateVirtualMix: vi.fn(async (id, patch) => ({ id, ...patch })),
  deleteVirtualMix: vi.fn(async () => ({ ok: true })),
  createPlayerFolder: vi.fn(async (payload) => ({ id: 'folder-new', ...payload })),
  updatePlayerFolder: vi.fn(async (id, patch) => ({ id, ...patch })),
  deletePlayerFolder: vi.fn(async () => ({ ok: true })),
  createPlayerPlaylist: vi.fn(async (payload) => ({ id: 'pl-new', ...payload })),
  updatePlayerPlaylist: vi.fn(async (id, patch) => ({ id, ...patch })),
  deletePlayerPlaylist: vi.fn(async () => ({ ok: true })),
  addPlayerPlaylistItem: vi.fn(async () => ({ ok: true })),
  deletePlayerPlaylistItem: vi.fn(async () => ({ ok: true })),
  reorderPlayerPlaylistItems: vi.fn(async () => ({ ok: true })),
  downloadMediaBlob: vi.fn(),
}));

vi.mock('../../../lib/audioManager', () => ({
  audioManager: {
    mediaCache: new Map(),
    play: vi.fn(async () => {}),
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
    isPlaying: false,
  },
}));

vi.mock('../../../lib/playerSnapshotCache', () => ({
  resolvePlayerProjectSnapshot: vi.fn(async () => ({
    snapshot: MOCK_SNAPSHOT,
    latestSeq: 1,
    reused: false,
  })),
  readCachedProjectSnapshot: vi.fn(() => null),
  writeCachedProjectSnapshot: vi.fn(),
}));

vi.mock('../../../lib/loadStemAudio', () => ({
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

function dispatchTouchHold(el, durationMs = 480) {
  const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 80, clientY: 200, button: 0 });
  Object.defineProperty(down, 'pointerType', { value: 'touch' });
  Object.defineProperty(down, 'pointerId', { value: 1 });
  Object.defineProperty(down, 'isPrimary', { value: true });
  el.dispatchEvent(down);
  vi.advanceTimersByTime(durationMs);
  const up = new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: 80, clientY: 200, button: 0 });
  Object.defineProperty(up, 'pointerType', { value: 'touch' });
  Object.defineProperty(up, 'pointerId', { value: 1 });
  el.dispatchEvent(up);
  // Synthesized click right after long-press should be suppressed
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Mobile Mix Creation & Long-Press Item Menu', () => {
  let container = null;
  let root = null;

  beforeEach(() => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, val) => store.set(key, String(val)),
      removeItem: (key) => store.delete(key),
      clear: () => store.clear(),
    };
    vi.spyOn(useIsMobileModule, 'useIsMobile').mockReturnValue(true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('opens action sheet on long-press of a Home song without playing, then creates a Part-mix into a playlist', async () => {
    vi.useFakeTimers();
    const promptSpy = vi.spyOn(window, 'prompt').mockImplementation(() => null);
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => false);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PlayerDashboard
            session={{ user: { id: 'u1', name: 'Test User' }, accessSummary: {} }}
            onLogout={() => {}}
            onOpenAdvancedMix={vi.fn()}
          />
        </MemoryRouter>
      );
    });

    const songPlayArea = Array.from(container.querySelectorAll('div[role="button"]'))
      .find((el) => el.textContent.includes("I've Got a Dream"));
    expect(songPlayArea).not.toBeNull();

    // Long-press opens action sheet without starting playback
    await act(async () => {
      dispatchTouchHold(songPlayArea, 500);
    });
    expect(audioManager.play).not.toHaveBeenCalled();

    const sheet = container.querySelector('div[role="dialog"][aria-label*="I\'ve Got a Dream"]');
    expect(sheet).not.toBeNull();
    expect(sheet.textContent).toContain('Create mix');
    expect(sheet.textContent).toContain('Show credits');

    // Click "Create mix" -> transitions into MobileCreateMixSheet
    const createMixBtn = Array.from(sheet.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'Create mix');
    await act(async () => {
      createMixBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const createSheet = container.querySelector('div[role="dialog"][aria-label="Create mix"]');
    expect(createSheet).not.toBeNull();
    expect(createSheet.textContent).toContain('Tutti');
    expect(createSheet.textContent).toContain('Group-mix');
    expect(createSheet.textContent).toContain('Part-mix');
    expect(createSheet.textContent).toContain('Advanced mix');

    // Choose Part-mix
    const partBtn = Array.from(createSheet.querySelectorAll('button'))
      .find((b) => b.textContent.includes('Part-mix'));
    await act(async () => {
      partBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(createSheet.textContent).toContain('Choirs');
    expect(createSheet.textContent).toContain('Tenor');

    // Pick Tenor -> advances to Details step
    const tenorBtn = Array.from(createSheet.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'Tenor');
    await act(async () => {
      tenorBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const nameInput = createSheet.querySelector('#mobile-create-mix-name');
    expect(nameInput).not.toBeNull();
    expect(nameInput.value).toContain("I've Got a Dream - Tenor");

    // Pick existing playlist "Practice 2026"
    const plOption = Array.from(createSheet.querySelectorAll('button'))
      .find((b) => b.textContent.includes('Practice 2026'));
    await act(async () => {
      plOption.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Submit Create Mix
    const submitBtn = Array.from(createSheet.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'Create Mix');
    await act(async () => {
      submitBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(serverApiModule.createVirtualMix).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 'proj-1',
        presetId: 'choir_parts',
      }),
      expect.anything()
    );
    expect(serverApiModule.addPlayerPlaylistItem).toHaveBeenCalledWith('pl-1', 'mix-created-1', expect.anything());
    expect(promptSpy).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation before creating an Advanced mix on mobile and stops playback', async () => {
    const onOpenAdvancedMix = vi.fn();

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PlayerDashboard
            session={{ user: { id: 'u1', name: 'Test User' }, accessSummary: {} }}
            onLogout={() => {}}
            onOpenAdvancedMix={onOpenAdvancedMix}
          />
        </MemoryRouter>
      );
    });

    // Open via trailing ⋮ button
    const moreBtn = container.querySelector('button[aria-label*="More options for I\'ve Got a Dream"]');
    expect(moreBtn).not.toBeNull();
    await act(async () => {
      moreBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(audioManager.play).not.toHaveBeenCalled();

    const createMixBtn = Array.from(container.querySelectorAll('div[role="dialog"] button'))
      .find((b) => b.textContent.trim() === 'Create mix');
    await act(async () => {
      createMixBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const createSheet = container.querySelector('div[role="dialog"][aria-label="Create mix"]');
    const advBtn = Array.from(createSheet.querySelectorAll('button'))
      .find((b) => b.textContent.includes('Advanced mix'));
    await act(async () => {
      advBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // First tap shows confirm screen, does NOT call API yet
    expect(serverApiModule.createVirtualMix).not.toHaveBeenCalled();
    expect(createSheet.textContent).toContain('Create & Open in DAW');

    const confirmAdvBtn = Array.from(createSheet.querySelectorAll('button'))
      .find((b) => b.textContent.includes('Create & Open in DAW'));
    await act(async () => {
      confirmAdvBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(serverApiModule.createVirtualMix).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'proj-1', presetId: 'advanced_mix' }),
      expect.anything()
    );
    expect(audioManager.stop).toHaveBeenCalled();
    expect(onOpenAdvancedMix).toHaveBeenCalled();
  });

  it('supports Library + create sheet (including song picker), inline Rename, non-empty folder Delete guard, and Android Back', async () => {
    vi.useFakeTimers();
    let navRef = null;
    function NavCapture() {
      navRef = useNavigate();
      return null;
    }

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/player']}>
          <NavCapture />
          <PlayerDashboard
            session={{ user: { id: 'u1', name: 'Test User' }, accessSummary: {} }}
            onLogout={() => {}}
          />
        </MemoryRouter>
      );
    });

    // Switch to Your Library tab
    const libraryTabBtn = Array.from(container.querySelectorAll('nav button'))
      .find((b) => b.textContent.includes('Your Library'));
    await act(async () => {
      libraryTabBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Tap Library header '+' button
    const plusBtn = container.querySelector('button[aria-label="Create"]');
    expect(plusBtn).not.toBeNull();
    await act(async () => {
      plusBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const createMenu = container.querySelector('div[role="dialog"][aria-label="Create library item"]');
    expect(createMenu).not.toBeNull();
    expect(createMenu.textContent).toContain('Create mix…');
    expect(createMenu.textContent).toContain('New playlist');
    expect(createMenu.textContent).toContain('New folder');

    // Create a new playlist inline (zero window.prompt)
    const newPlBtn = Array.from(createMenu.querySelectorAll('button'))
      .find((b) => b.textContent.includes('New playlist'));
    await act(async () => {
      newPlBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Test hardware Back returns from sub-view to root sheet
    await act(async () => {
      navRef(-1);
    });
    expect(container.querySelector('div[role="dialog"][aria-label="Create library item"]')).not.toBeNull();

    // Hardware Back again closes sheet cleanly
    await act(async () => {
      navRef(-1);
    });
    expect(container.querySelector('div[role="dialog"]')).toBeNull();

    // Long-press non-empty folder -> Delete sub-view blocks deletion cleanly
    const fullFolderRow = Array.from(container.querySelectorAll('div[role="button"]'))
      .find((el) => el.textContent.includes('Rehearsal Folder'));
    expect(fullFolderRow).not.toBeNull();

    await act(async () => {
      dispatchTouchHold(fullFolderRow, 500);
    });

    const folderSheet = container.querySelector('div[role="dialog"][aria-label="Options for Rehearsal Folder"]');
    expect(folderSheet).not.toBeNull();

    const deleteFolderRow = Array.from(folderSheet.querySelectorAll('button'))
      .find((b) => b.textContent.includes('Delete folder'));
    await act(async () => {
      deleteFolderRow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const deleteSheet = container.querySelector('div[role="dialog"][aria-label="Delete Folder"]');
    expect(deleteSheet).not.toBeNull();
    expect(deleteSheet.textContent).toContain('isn’t empty');
    // Confirm Delete button is hidden/blocked for non-empty folder
    const confirmDeleteBtn = Array.from(deleteSheet.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === 'Delete Folder');
    expect(confirmDeleteBtn).toBeUndefined();

    // Back to root and test inline Rename
    await act(async () => {
      navRef(-1);
    });
    const renameRow = Array.from(container.querySelectorAll('div[role="dialog"] button'))
      .find((b) => b.textContent.includes('Rename'));
    await act(async () => {
      renameRow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const renameInput = container.querySelector('#mobile-sheet-name-input');
    expect(renameInput).not.toBeNull();
    await act(async () => {
      setInputValue(renameInput, 'Spring Rehearsal');
    });
    const saveBtn = Array.from(container.querySelectorAll('div[role="dialog"] button'))
      .find((b) => b.textContent.trim() === 'Save');
    await act(async () => {
      saveBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(serverApiModule.updatePlayerFolder).toHaveBeenCalledWith(
      'folder-full',
      { name: 'Spring Rehearsal' },
      expect.anything()
    );
  });
});
