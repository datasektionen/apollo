import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import PlayerDashboard from '../PlayerDashboard';
import * as useIsMobileModule from '../../hooks/useIsMobile';
import * as serverApiModule from '../../lib/serverApi';
import { resolvePlayerProjectSnapshot } from '../../lib/playerSnapshotCache';
import { audioManager } from '../../lib/audioManager';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../lib/serverApi', () => ({
  fetchPlayerMyDevice: vi.fn(async () => ({
    folders: [],
    playlists: [],
    playlistItemsByPlaylistId: {},
    mixes: [],
  })),
  fetchPlayerTuttiMixes: vi.fn(async () => [
    {
      id: 'mix-tutti-1',
      projectId: 'proj-1',
      presetId: 'tutti',
      name: 'Choir Opening Song',
      musicalNumber: '01.0',
      showId: 'show-1',
      showName: 'Show One',
      durationMs: 180000,
    },
  ]),
  fetchPlayerGlobalMixes: vi.fn(async () => []),
  fetchPlayerSearchCredits: vi.fn(async () => []),
  getProjectCredits: vi.fn(async () => ({})),
  bootstrapServerProject: vi.fn(async () => ({
    seq: 1,
    snapshot: { durationMs: 180000, tracks: [] },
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

vi.mock('../../lib/audioManager', () => ({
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

vi.mock('../../lib/playerSnapshotCache', () => ({
  resolvePlayerProjectSnapshot: vi.fn(async () => ({
    snapshot: { durationMs: 180000, tracks: [] },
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

describe('PlayerDashboard mobile layout detection', () => {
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
    vi.restoreAllMocks();
  });

  it('renders mobile layout with Spotify tabs when useIsMobile returns true', async () => {
    vi.spyOn(useIsMobileModule, 'useIsMobile').mockReturnValue(true);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PlayerDashboard
            session={{ user: { id: 'u1', name: 'Test User' }, accessSummary: {} }}
            onLogout={() => {}}
          />
        </MemoryRouter>
      );
    });

    // Check for mobile navigation bar with 3 tabs
    const nav = container.querySelector('nav[aria-label="Mobile Navigation"]');
    expect(nav).not.toBeNull();
    expect(nav.textContent).toContain('Home');
    expect(nav.textContent).toContain('Search');
    expect(nav.textContent).toContain('Your Library');
    expect(nav.textContent).not.toContain('Create');

    // Desktop 3-column elements should NOT be rendered in mobile view
    expect(container.querySelector('[data-player-region="transport-bar"]')).toBeNull(); // desktop bottom player bar region
  });

  it('renders desktop layout when useIsMobile returns false', async () => {
    vi.spyOn(useIsMobileModule, 'useIsMobile').mockReturnValue(false);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PlayerDashboard
            session={{ user: { id: 'u1', name: 'Test User' }, accessSummary: {} }}
            onLogout={() => {}}
          />
        </MemoryRouter>
      );
    });

    // Mobile nav should NOT be rendered
    expect(container.querySelector('nav[aria-label="Mobile Navigation"]')).toBeNull();

    // Desktop bottom player bar should be rendered
    expect(container.querySelector('[data-player-region="transport-bar"]')).not.toBeNull();
  });

  it('starts playback when clicking a song row in mobile Home tab', async () => {
    vi.spyOn(useIsMobileModule, 'useIsMobile').mockReturnValue(true);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PlayerDashboard
            session={{ user: { id: 'u1', name: 'Test User' }, accessSummary: {} }}
            onLogout={() => {}}
          />
        </MemoryRouter>
      );
    });

    // Verify mobile Home header omits decorative BrandMark
    const mobileHeader = container.querySelector('h1')?.parentElement;
    expect(mobileHeader?.querySelector('img')).toBeNull();

    // Verify mobile hero renders icon-only circular Play & Shuffle buttons on the metadata row
    const heroPlayBtn = container.querySelector('section.player-hero-surface button.player-play-cta');
    const heroShuffleBtn = container.querySelector('section.player-hero-surface button[aria-label="Shuffle"]');
    expect(heroPlayBtn).not.toBeNull();
    expect(heroPlayBtn.textContent.trim()).toBe('');
    expect(heroPlayBtn.className).toContain('h-[52px]');
    expect(heroPlayBtn.className).toContain('w-[52px]');
    expect(heroShuffleBtn).not.toBeNull();
    expect(heroShuffleBtn.textContent.trim()).toBe('');

    // Verify track rendered on Home without repeating the show name inside the row
    expect(container.textContent).toContain('Choir Opening Song');

    // Click on the song row to trigger mobile playback
    const songRow = Array.from(container.querySelectorAll('div[role="button"]'))
      .find((el) => el.textContent.includes('Choir Opening Song'));
    expect(songRow).not.toBeNull();
    expect(songRow.textContent).not.toContain('Show One');

    await act(async () => {
      songRow.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // audioManager.play should be invoked
    expect(audioManager.play).toHaveBeenCalled();
  });

  it('shows only usable Controls in mobile Now Playing based on highlighted tracks and metronome presence', async () => {
    vi.spyOn(useIsMobileModule, 'useIsMobile').mockReturnValue(true);

    const snapshotWithPianoAndClick = {
      durationMs: 180000,
      tracks: [
        {
          id: 't-piano',
          name: 'Piano',
          role: 'instrument',
          volume: 100,
          pan: 0,
          muted: false,
          soloed: false,
          clips: [{ id: 'c1', blobId: 'b1', timelineStartMs: 0, cropStartMs: 0, cropEndMs: 180000 }],
        },
        {
          id: 't-click',
          name: 'Click',
          role: 'metronome',
          volume: 100,
          pan: 0,
          muted: true,
          soloed: false,
          clips: [{ id: 'c2', blobId: 'b2', timelineStartMs: 0, cropStartMs: 0, cropEndMs: 180000 }],
        },
      ],
    };

    const snapshotNoClick = {
      durationMs: 180000,
      tracks: [snapshotWithPianoAndClick.tracks[0]],
    };

    serverApiModule.fetchPlayerMyDevice.mockResolvedValue({
      folders: [],
      playlists: [],
      playlistItemsByPlaylistId: {},
      mixes: [
        {
          id: 'mix-adv-plain',
          projectId: 'proj-1',
          presetId: 'advanced_mix',
          name: 'Plain Advanced Mix',
          showId: 'show-1',
          showName: 'Show One',
          durationMs: 180000,
          advancedMix: {
            snapshot: snapshotNoClick,
            focus: { highlightedTrackIds: [], highlightedGroupIds: [] },
          },
        },
        {
          id: 'mix-adv-hl',
          projectId: 'proj-1',
          presetId: 'advanced_mix',
          name: 'Highlighted Advanced Mix',
          showId: 'show-1',
          showName: 'Show One',
          durationMs: 180000,
          advancedMix: {
            snapshot: snapshotWithPianoAndClick,
            focus: { highlightedTrackIds: ['t-piano'], highlightedGroupIds: [] },
          },
        },
      ],
    });

    resolvePlayerProjectSnapshot.mockResolvedValue({
      snapshot: snapshotNoClick,
      latestSeq: 1,
      reused: false,
    });

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PlayerDashboard
            session={{ user: { id: 'u1', name: 'Test User' }, accessSummary: {} }}
            onLogout={() => {}}
          />
        </MemoryRouter>
      );
    });

    // 1. Play Tutti song (no metronome, no highlighted tracks)
    const tuttiRow = Array.from(container.querySelectorAll('div[role="button"]'))
      .find((el) => el.textContent.includes('Choir Opening Song'));
    await act(async () => {
      tuttiRow.click();
    });

    await act(async () => {
      container.querySelector('[aria-label^="Now playing:"]').click();
    });

    expect(container.querySelector('input[aria-label="Metronome Volume Slider"]')).toBeNull();
    expect(container.querySelector('input[aria-label="Practice Focus Slider"]')).toBeNull();
    expect(container.querySelector('input[aria-label="Practice Pan Range Slider"]')).toBeNull();
    expect(container.querySelector('input[aria-label="Playback Speed Slider"]')).not.toBeNull();

    // Collapse Now Playing and switch to Your Library
    await act(async () => {
      container.querySelector('button[aria-label="Collapse player"]').click();
    });
    const libraryTabBtn = Array.from(container.querySelectorAll('nav button'))
      .find((b) => b.textContent.includes('Your Library'));
    await act(async () => {
      libraryTabBtn.click();
    });

    // 2. Play Advanced Mix with 0 highlighted tracks & no metronome -> Practice Focus/Pan & Metronome stay hidden
    const plainAdvRow = Array.from(container.querySelectorAll('div[role="button"]'))
      .find((el) => el.textContent.includes('Plain Advanced Mix'));
    await act(async () => {
      plainAdvRow.click();
    });
    await act(async () => {
      container.querySelector('[aria-label^="Now playing:"]').click();
    });
    expect(container.querySelector('input[aria-label="Metronome Volume Slider"]')).toBeNull();
    expect(container.querySelector('input[aria-label="Practice Focus Slider"]')).toBeNull();
    expect(container.querySelector('input[aria-label="Practice Pan Range Slider"]')).toBeNull();

    // 3. Play Advanced Mix WITH highlighted track + metronome -> all 3 controls appear
    await act(async () => {
      container.querySelector('button[aria-label="Collapse player"]').click();
    });
    const hlAdvRow = Array.from(container.querySelectorAll('div[role="button"]'))
      .find((el) => el.textContent.includes('Highlighted Advanced Mix'));
    await act(async () => {
      hlAdvRow.click();
    });
    await act(async () => {
      container.querySelector('[aria-label^="Now playing:"]').click();
    });
    expect(container.querySelector('input[aria-label="Metronome Volume Slider"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Practice Focus Slider"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Practice Pan Range Slider"]')).not.toBeNull();
  });
});
