import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import MobilePlayerView from '../MobilePlayerView';
import MobileMiniPlayer from '../MobileMiniPlayer';
import MobileNowPlayingModal from '../MobileNowPlayingModal';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('MobilePlayerView & Spotify-like UI Enhancements', () => {
  let container = null;
  let root = null;

  beforeEach(() => {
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

  const mockQueueItem = {
    id: 'mix-1',
    name: 'Dear Bill',
    title: 'Dear Bill',
    projectName: 'Dear Bill',
    showName: 'Operation Mincemeat',
    musicalNumber: '01.0',
    durationMs: 351000,
  };

  it('renders top headers for Home, Search, and Your Library with uniform font size and user symbol on left', async () => {
    await act(async () => {
      root.render(
        <MobilePlayerView
          session={{ user: { name: 'Alice' } }}
          activeQueueItem={null}
          isPlaying={false}
          shows={[]}
          playlists={[]}
          folders={[]}
          tuttiMixes={[{ id: 'm1', name: 'Song 1', musicalNumber: '1.0' }]}
        />
      );
    });

    // 1. Home Tab Header
    const homeHeaderTitle = container.querySelector('h1');
    expect(homeHeaderTitle).not.toBeNull();
    expect(homeHeaderTitle.textContent).toBe('Home');
    expect(homeHeaderTitle.className).toContain('text-2xl font-bold');

    // User symbol button on left
    const userButtonHome = container.querySelector('button[aria-label="User Menu"]');
    expect(userButtonHome).not.toBeNull();

    // 2. Switch to Search Tab
    const searchTabButton = Array.from(container.querySelectorAll('nav button')).find((b) =>
      b.textContent.includes('Search')
    );
    await act(async () => {
      searchTabButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const searchHeaderTitle = container.querySelector('h1');
    expect(searchHeaderTitle).not.toBeNull();
    expect(searchHeaderTitle.textContent).toBe('Search');
    expect(searchHeaderTitle.className).toContain('text-2xl font-bold');
    expect(container.querySelector('button[aria-label="User Menu"]')).not.toBeNull();

    // 3. Switch to Your Library Tab
    const libraryTabButton = Array.from(container.querySelectorAll('nav button')).find((b) =>
      b.textContent.includes('Your Library')
    );
    await act(async () => {
      libraryTabButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const libraryHeaderTitle = container.querySelector('h1');
    expect(libraryHeaderTitle).not.toBeNull();
    expect(libraryHeaderTitle.textContent).toBe('Your Library');
    expect(libraryHeaderTitle.className).toContain('text-2xl font-bold');
    expect(container.querySelector('button[aria-label="User Menu"]')).not.toBeNull();
  });

  it('opens user menu with all desktop options when clicking user symbol', async () => {
    const handleLogout = vi.fn();
    const handleProfile = vi.fn();
    const handleSwitchDaw = vi.fn();
    const handleOpenAdmin = vi.fn();

    await act(async () => {
      root.render(
        <MobilePlayerView
          session={{ user: { name: 'Alice', email: 'alice@example.com', isAdmin: true } }}
          activeQueueItem={null}
          isPlaying={false}
          shows={[]}
          playlists={[]}
          folders={[]}
          tuttiMixes={[]}
          onLogout={handleLogout}
          onOpenProfile={handleProfile}
          onSwitchToDawDashboard={handleSwitchDaw}
          onOpenAdmin={handleOpenAdmin}
        />
      );
    });

    // Click user symbol
    const userButton = container.querySelector('button[aria-label="User Menu"]');
    expect(userButton).not.toBeNull();

    await act(async () => {
      userButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // User menu opens without user title (no "Apollo User" or user title header)
    const userMenu = container.querySelector('div[role="dialog"][aria-label="User Menu"]');
    expect(userMenu).not.toBeNull();
    expect(userMenu.textContent).not.toContain('Apollo User');
    expect(userMenu.textContent).toContain('alice@example.com');

    // Check desktop options are present in mobile menu
    expect(userMenu.textContent).toContain('My Profile');
    expect(userMenu.textContent).toContain('Audio & Device Settings');
    expect(userMenu.textContent).toContain('Switch to DAW');
    expect(userMenu.textContent).toContain('Admin Panel');
    expect(userMenu.textContent).toContain('Log out');
  });

  it('renders bottom 3 tabs centered and uniform in a 3-column grid', async () => {
    await act(async () => {
      root.render(
        <MobilePlayerView
          session={{ user: { name: 'Alice' } }}
          activeQueueItem={null}
          isPlaying={false}
          shows={[]}
          playlists={[]}
          folders={[]}
          tuttiMixes={[]}
        />
      );
    });

    const nav = container.querySelector('nav[aria-label="Mobile Navigation"]');
    expect(nav).not.toBeNull();

    // Check uniform grid container
    const grid = nav.querySelector('.grid-cols-3');
    expect(grid).not.toBeNull();
    expect(grid.className).toContain('max-w-md mx-auto');

    const buttons = grid.querySelectorAll('button');
    expect(buttons.length).toBe(3);
    expect(buttons[0].textContent).toContain('Home');
    expect(buttons[1].textContent).toContain('Search');
    expect(buttons[2].textContent).toContain('Your Library');
  });

  it('renders default playlist / show repertoire tracks on Home screen without 6-brick, continue, or All Songs title', async () => {
    const mockTuttiMixes = Array.from({ length: 8 }).map((_, i) => ({
      id: `mix-${i}`,
      name: `Song ${i + 1}`,
      musicalNumber: `0${i + 1}.0`,
      durationMs: 180000,
    }));
    let playedMix = null;

    await act(async () => {
      root.render(
        <MobilePlayerView
          session={{ user: { name: 'Alice' } }}
          activeQueueItem={null}
          isPlaying={false}
          shows={[]}
          playlists={[]}
          folders={[]}
          tuttiMixes={mockTuttiMixes}
          onPlayMix={(mix) => {
            playedMix = mix;
          }}
        />
      );
    });

    // 6-brick grid is removed
    const bricksGrid = container.querySelector('.grid-cols-2');
    expect(bricksGrid).toBeNull();

    // Continue where you left off carousel is removed
    expect(container.textContent).not.toContain('Continue where you left off');

    // "All Songs" title is removed
    expect(container.textContent).not.toContain('All Songs');

    // Default playlist / show tracks are cleanly rendered
    expect(container.textContent).toContain('Song 1');
    expect(container.textContent).toContain('Song 8');

    // Clicking a track starts playback
    const firstSong = container.querySelector('div[role="button"]');
    expect(firstSong).not.toBeNull();
    await act(async () => {
      firstSong.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(playedMix).not.toBeNull();
    expect(playedMix.id).toBe('mix-0');
  });

  it('displays Controls without master volume, single non-scrollable lyrics preview opening fullscreen lyrics, no 3-tab bar, and no duplicate top lyrics/settings', async () => {
    await act(async () => {
      root.render(
        <MobileNowPlayingModal
          isOpen={true}
          onClose={() => {}}
          activeQueueItem={mockQueueItem}
          isPlaying={true}
          currentTimeSec={51}
          durationSec={351}
          loopMode="off"
          shuffleEnabled={false}
          onTogglePlay={() => {}}
          onPrevious={() => {}}
          onNext={() => {}}
          playbackSpeed={1.0}
          onSetPlaybackSpeed={() => {}}
          playbackTranspose={0}
          onSetPlaybackTranspose={() => {}}
          practiceFocusControl={2}
          onSetPracticeFocusControl={() => {}}
          practicePanRange={100}
          onSetPracticePanRange={() => {}}
          practiceControlsEnabled={true}
          currentPlaybackLyrics={{
            useSyncedLyrics: true,
            lines: [
              { id: 'l1', text: 'Please devote all your time to their care', startMs: 50000 },
              { id: 'l2', text: 'Every harmony held with precision', startMs: 56000 },
            ],
          }}
          hasCurrentLyrics={true}
        />
      );
    });

    const modal = container.querySelector('div[role="dialog"][aria-label="Now Playing"]');
    expect(modal).not.toBeNull();

    // 1. Fold 1: Track title, times, and media controls (no 3-tab selector, no top settings summary)
    expect(modal.textContent).toContain('Dear Bill');
    expect(modal.textContent).toContain('Operation Mincemeat');
    expect(modal.textContent).toContain('0:51');
    expect(modal.textContent).toContain('5:51');
    expect(modal.textContent).not.toContain('Balanced Mix');
    expect(modal.textContent).not.toContain('Live Lyric');
    const practiceTabBtn = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent === 'Practice');
    expect(practiceTabBtn).toBeUndefined();

    // 2. Controls section named "Controls", with NO Master Volume slider on mobile
    const headings = Array.from(modal.querySelectorAll('h2')).map((h) => h.textContent);
    expect(headings).toContain('Controls');
    expect(modal.textContent).not.toContain('Choir Practice & Sound Controls');
    expect(modal.querySelector('input[aria-label="Practice Focus Slider"]')).not.toBeNull();
    expect(modal.querySelector('input[aria-label="Practice Pan Range Slider"]')).not.toBeNull();
    expect(modal.querySelector('input[aria-label="Playback Speed Slider"]')).not.toBeNull();
    expect(modal.querySelector('input[aria-label="Pitch Transpose Slider"]')).not.toBeNull();
    expect(modal.querySelector('input[aria-label="Master Volume Slider"]')).toBeNull();

    // 3. Lyrics shown ONLY ONCE (under Controls, never above title) and NOT scrollable in default view
    const lyricMatches = modal.textContent.match(/Please devote all your time to their care/g) || [];
    expect(lyricMatches.length).toBe(1);
    expect(modal.querySelector('[aria-label="Lyrics lines"]')).toBeNull();

    // 4. Opening Fullscreen Lyrics renders scrollable PlayerLyricsView without Synced badge, and suppresses clicks during scroll
    const fullscreenBtn = modal.querySelector('button[aria-label="Open fullscreen lyrics"]');
    expect(fullscreenBtn).not.toBeNull();
    await act(async () => {
      fullscreenBtn.click();
    });
    const fullscreenDialog = container.querySelector('div[role="dialog"][aria-label="Fullscreen Lyrics"]');
    expect(fullscreenDialog).not.toBeNull();
    expect(fullscreenDialog.textContent).not.toContain('Synced');
    expect(fullscreenDialog.querySelector('[aria-label="Lyrics lines"]')).not.toBeNull();
    expect(fullscreenDialog.textContent).toContain('Please devote all your time to their care');

    // Closing Fullscreen Lyrics returns cleanly to Now Playing
    const closeFullscreenBtn = fullscreenDialog.querySelector('button[aria-label="Close fullscreen lyrics"]');
    await act(async () => {
      closeFullscreenBtn.click();
    });
    expect(container.querySelector('div[role="dialog"][aria-label="Fullscreen Lyrics"]')).toBeNull();

    // 5. Credits section accessible in scroll
    expect(modal.textContent).toContain('Credits');
  });

  it('hides mobile Lyrics card completely when no lyrics are available and suppresses line clicks while scrolling fullscreen lyrics', async () => {
    const onSeek = vi.fn();
    await act(async () => {
      root.render(
        <MobileNowPlayingModal
          isOpen={true}
          onClose={() => {}}
          activeQueueItem={mockQueueItem}
          isPlaying={true}
          currentTimeSec={10}
          durationSec={180}
          onSeek={onSeek}
          currentPlaybackLyrics={{ useSyncedLyrics: false, lines: [] }}
          hasCurrentLyrics={false}
        />
      );
    });
    const modalWithoutLyrics = container.querySelector('div[role="dialog"][aria-label="Now Playing"]');
    expect(modalWithoutLyrics).not.toBeNull();
    expect(Array.from(modalWithoutLyrics.querySelectorAll('h2')).map((h) => h.textContent)).not.toContain('Lyrics');
    expect(modalWithoutLyrics.textContent).not.toContain('No lyrics available');

    // Re-render with lyrics, open fullscreen, simulate touch drag/scroll over a lyric button -> must NOT seek
    await act(async () => {
      root.render(
        <MobileNowPlayingModal
          isOpen={true}
          onClose={() => {}}
          activeQueueItem={mockQueueItem}
          isPlaying={true}
          currentTimeSec={10}
          durationSec={180}
          onSeek={onSeek}
          currentPlaybackLyrics={{
            useSyncedLyrics: true,
            lines: [
              { id: 'l1', text: 'First lyric line', startMs: 0 },
              { id: 'l2', text: 'Second lyric line', startMs: 15000 },
            ],
          }}
          hasCurrentLyrics={true}
        />
      );
    });
    await act(async () => {
      container.querySelector('button[aria-label="Open fullscreen lyrics"]').click();
    });
    const scroller = container.querySelector('[aria-label="Lyrics lines"]');
    const secondLineBtn = container.querySelector('button[data-lyric-id="l2"]');
    expect(scroller).not.toBeNull();
    expect(secondLineBtn).not.toBeNull();

    // Simulate finger touching down and dragging vertically > 8px before click fires -> suppressed
    await act(async () => {
      const pd = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 100, clientY: 200 });
      Object.defineProperty(pd, 'pointerType', { value: 'touch' });
      const pm = new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: 100, clientY: 160 });
      Object.defineProperty(pm, 'pointerType', { value: 'touch' });
      const pu = new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: 100, clientY: 160 });
      Object.defineProperty(pu, 'pointerType', { value: 'touch' });
      secondLineBtn.dispatchEvent(pd);
      secondLineBtn.dispatchEvent(pm);
      secondLineBtn.dispatchEvent(pu);
      secondLineBtn.click();
    });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('keeps MobileMiniPlayer card size stable on click without active scale classes', async () => {
    const onTogglePlay = vi.fn();
    const onOpenNowPlaying = vi.fn();
    await act(async () => {
      root.render(
        <MobileMiniPlayer
          activeQueueItem={mockQueueItem}
          isPlaying={false}
          isRendering={false}
          currentTimeSec={30}
          durationSec={180}
          onTogglePlay={onTogglePlay}
          onOpenNowPlaying={onOpenNowPlaying}
        />
      );
    });
    const card = container.querySelector('[aria-label^="Now playing:"]');
    expect(card).not.toBeNull();
    expect(card.className).not.toContain('active:scale');
    const playBtn = card.querySelector('button[aria-label="Play"]');
    await act(async () => {
      playBtn.click();
    });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(onOpenNowPlaying).not.toHaveBeenCalled();
  });

  it('handles mobile back navigation across Now Playing, drilled playlist, User Menu settings, and tabs', async () => {
    let navRef = null;
    function NavCapture() {
      navRef = useNavigate();
      return null;
    }
    const handleSwitchDaw = vi.fn();

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/player']}>
          <NavCapture />
          <MobilePlayerView
            session={{ user: { name: 'Alice', email: 'alice@example.com', isAdmin: true } }}
            activeQueueItem={mockQueueItem}
            isPlaying={true}
            shows={[]}
            playlists={[{ id: 'pl-1', name: 'Practice List' }]}
            folders={[]}
            playlistItemsByPlaylistId={{ 'pl-1': [{ id: 'item-1', mix: mockQueueItem }] }}
            tuttiMixes={[mockQueueItem]}
            currentPlaybackLyrics={{
              useSyncedLyrics: true,
              lines: [{ id: 'l1', text: 'Please devote all your time to their care', startMs: 0 }],
            }}
            hasCurrentLyrics={true}
            audioSettings={{
              inputDeviceId: '',
              outputDeviceId: '',
              forceMonoOutput: false,
              stereoPanLawDb: -3,
              recordingLatencyMs: 0,
            }}
            setAudioSettings={vi.fn()}
            audioInputs={[]}
            audioOutputs={[]}
            onSwitchToDawDashboard={handleSwitchDaw}
          />
        </MemoryRouter>
      );
    });

    // 1. Home -> Your Library -> Playlist -> Now Playing
    const libraryBtn = Array.from(container.querySelectorAll('nav button')).find((b) =>
      b.textContent.includes('Your Library')
    );
    await act(async () => { libraryBtn.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Your Library');

    const playlistRow = Array.from(container.querySelectorAll('div[role="button"]')).find((el) =>
      el.textContent.includes('Practice List')
    );
    await act(async () => { playlistRow.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Practice List');

    const miniPlayer = container.querySelector('[aria-label^="Now playing:"]');
    await act(async () => { miniPlayer.click(); });
    expect(container.querySelector('div[role="dialog"][aria-label="Now Playing"]')).not.toBeNull();

    // Open Fullscreen Lyrics -> Back closes Fullscreen Lyrics while keeping Now Playing open
    const fullscreenBtn = container.querySelector('button[aria-label="Open fullscreen lyrics"]');
    expect(fullscreenBtn).not.toBeNull();
    await act(async () => { fullscreenBtn.click(); });
    expect(container.querySelector('div[role="dialog"][aria-label="Fullscreen Lyrics"]')).not.toBeNull();

    await act(async () => { navRef(-1); });
    expect(container.querySelector('div[role="dialog"][aria-label="Fullscreen Lyrics"]')).toBeNull();
    expect(container.querySelector('div[role="dialog"][aria-label="Now Playing"]')).not.toBeNull();

    // Back #1: closes Now Playing, stays inside Practice List
    await act(async () => { navRef(-1); });
    expect(container.querySelector('div[role="dialog"][aria-label="Now Playing"]')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toBe('Practice List');

    // Back #2: exits Practice List back to Your Library
    await act(async () => { navRef(-1); });
    expect(container.querySelector('h1')?.textContent).toBe('Your Library');

    // Back #3: exits Your Library back to Home
    await act(async () => { navRef(-1); });
    expect(container.querySelector('h1')?.textContent).toBe('Home');

    // 1b. Home -> Library -> Playlist -> tap Search -> Back returns straight to Home (no duplicate Library)
    await act(async () => { libraryBtn.click(); });
    const playlistRowAgain = Array.from(container.querySelectorAll('div[role="button"]')).find((el) =>
      el.textContent.includes('Practice List')
    );
    await act(async () => { playlistRowAgain.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Practice List');

    const searchBtn = Array.from(container.querySelectorAll('nav button')).find((b) =>
      b.textContent.includes('Search')
    );
    await act(async () => { searchBtn.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Search');

    await act(async () => { navRef(-1); });
    expect(container.querySelector('h1')?.textContent).toBe('Home');

    // 2. Home -> User Menu -> Audio Settings -> Back -> User Menu -> Back -> Home
    await act(async () => { container.querySelector('button[aria-label="User Menu"]').click(); });
    expect(container.querySelector('div[role="dialog"][aria-label="User Menu"]')).not.toBeNull();

    const audioSettingsBtn = Array.from(container.querySelectorAll('div[role="dialog"] button')).find((b) =>
      b.textContent.includes('Audio & Device Settings')
    );
    await act(async () => { audioSettingsBtn.click(); });
    expect(container.textContent).toContain('Audio Settings');

    await act(async () => { navRef(-1); });
    expect(container.querySelector('div[role="dialog"][aria-label="User Menu"]')).not.toBeNull();
    expect(container.textContent).toContain('Switch to DAW');

    // Switching to DAW from mobile User Menu passes { replace: true } so Back skips the closed menu
    const switchDawBtn = Array.from(container.querySelectorAll('div[role="dialog"] button')).find((b) =>
      b.textContent.includes('Switch to DAW')
    );
    await act(async () => { switchDawBtn.click(); });
    expect(handleSwitchDaw).toHaveBeenCalledWith({ replace: true });
  });

  it('opens folders, nested subfolders, playlists, and mixes in mobile Your Library with step-by-step Back navigation', async () => {
    let navRef = null;
    function NavCapture() {
      navRef = useNavigate();
      return null;
    }
    const handlePlayLibraryMix = vi.fn();
    const handlePlayPlaylistRow = vi.fn();

    const folders = [
      { id: 'folder-root', name: 'Rehearsal 2026', parentFolderId: null },
      { id: 'folder-sub', name: 'Act 1', parentFolderId: 'folder-root' },
    ];
    const playlists = [
      { id: 'pl-root', name: 'Top Playlist', folderId: null },
      { id: 'pl-sub', name: 'Tenor Cuts', folderId: 'folder-sub' },
    ];
    const myMixes = [
      { id: 'mix-in-folder', name: 'Solo Tenor Mix', folderId: 'folder-root', durationMs: 120000, showName: 'Show 2026' },
      { id: 'mix-in-pl', name: 'Playlist Song', folderId: null, durationMs: 90000, showName: 'Show 2026' },
    ];
    const playlistItemsByPlaylistId = {
      'pl-root': [],
      'pl-sub': [{ id: 'item-sub-1', mixId: 'mix-in-pl', mix: myMixes[1] }],
    };

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/player']}>
          <NavCapture />
          <MobilePlayerView
            session={{ user: { name: 'Alice' } }}
            activeQueueItem={null}
            isPlaying={false}
            shows={[]}
            playlists={playlists}
            folders={folders}
            myMixes={myMixes}
            playlistItemsByPlaylistId={playlistItemsByPlaylistId}
            tuttiMixes={[]}
            onPlayLibraryMix={handlePlayLibraryMix}
            onPlayPlaylistRow={handlePlayPlaylistRow}
          />
        </MemoryRouter>
      );
    });

    // Switch to Your Library
    const libraryBtn = Array.from(container.querySelectorAll('nav button')).find((b) =>
      b.textContent.includes('Your Library')
    );
    await act(async () => { libraryBtn.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Your Library');

    // Root shows top-level folder & playlist, hiding nested subfolder & nested playlist from root
    expect(container.textContent).toContain('Rehearsal 2026');
    expect(container.textContent).toContain('Top Playlist');
    expect(container.textContent).not.toContain('Act 1');
    expect(container.textContent).not.toContain('Tenor Cuts');

    // Open Rehearsal 2026 folder
    const rootFolderRow = Array.from(container.querySelectorAll('div[role="button"]')).find((el) =>
      el.textContent.includes('Rehearsal 2026')
    );
    expect(rootFolderRow).toBeDefined();
    await act(async () => { rootFolderRow.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Rehearsal 2026');
    expect(container.textContent).toContain('Act 1');
    expect(container.textContent).toContain('Solo Tenor Mix');

    // Playing a standalone mix inside the folder calls onPlayLibraryMix
    const folderMixRow = Array.from(container.querySelectorAll('div[role="button"]')).find((el) =>
      el.textContent.includes('Solo Tenor Mix')
    );
    await act(async () => { folderMixRow.click(); });
    expect(handlePlayLibraryMix).toHaveBeenCalledWith(expect.objectContaining({ id: 'mix-in-folder' }));

    // Open nested subfolder "Act 1"
    const subFolderRow = Array.from(container.querySelectorAll('div[role="button"]')).find((el) =>
      el.textContent.includes('Act 1')
    );
    await act(async () => { subFolderRow.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Act 1');
    expect(container.textContent).toContain('Rehearsal 2026');
    expect(container.textContent).toContain('Tenor Cuts');

    // Open playlist "Tenor Cuts" inside subfolder "Act 1"
    const subPlaylistRow = Array.from(container.querySelectorAll('div[role="button"]')).find((el) =>
      el.textContent.includes('Tenor Cuts')
    );
    await act(async () => { subPlaylistRow.click(); });
    expect(container.querySelector('h1')?.textContent).toBe('Tenor Cuts');
    expect(container.textContent).toContain('Act 1');
    expect(container.textContent).toContain('Playlist Song');

    // Back #1: Playlist -> Subfolder "Act 1"
    await act(async () => { navRef(-1); });
    expect(container.querySelector('h1')?.textContent).toBe('Act 1');

    // Back #2: Subfolder "Act 1" -> Parent folder "Rehearsal 2026"
    await act(async () => { navRef(-1); });
    expect(container.querySelector('h1')?.textContent).toBe('Rehearsal 2026');

    // Back #3: Parent folder -> Your Library
    await act(async () => { navRef(-1); });
    expect(container.querySelector('h1')?.textContent).toBe('Your Library');

    // Back #4: Your Library -> Home
    await act(async () => { navRef(-1); });
    expect(container.querySelector('h1')?.textContent).toBe('Home');
  });

  it('supports inline tap-to-edit on mobile readouts, gold pulse on icon tap, and Fixed Pan parity when Focus is Solo/Omitted', async () => {
    vi.useFakeTimers();
    const onSetPlaybackSpeed = vi.fn();
    const onToggleSpeed = vi.fn();

    await act(async () => {
      root.render(
        <MobileNowPlayingModal
          isOpen={true}
          onClose={() => {}}
          activeQueueItem={mockQueueItem}
          isPlaying={true}
          currentTimeSec={12}
          durationSec={180}
          playbackSpeed={1}
          onSetPlaybackSpeed={onSetPlaybackSpeed}
          onToggleSpeed={onToggleSpeed}
          practiceFocusControl={0}
          practicePanRange={100}
          practiceControlsEnabled={true}
        />
      );
    });

    // When practiceFocusControl is 0 ('omitted'), Practice Pan shows 'Fixed' and is disabled
    const panReadout = container.querySelector('[data-mobile-control-readout="pan"]');
    expect(panReadout?.textContent).toBe('Fixed');
    expect(container.querySelector('input[aria-label="Practice Pan Range Slider"]')?.disabled).toBe(true);

    // Tapping speed icon pulses the readout gold
    const speedReadout = container.querySelector('[data-mobile-control-readout="speed"]');
    expect(speedReadout?.getAttribute('data-active-feedback')).toBe('false');
    await act(async () => {
      container.querySelector('button[aria-label="Step playback speed"]').click();
    });
    expect(onToggleSpeed).toHaveBeenCalledTimes(1);
    expect(speedReadout?.getAttribute('data-active-feedback')).toBe('true');

    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(speedReadout?.getAttribute('data-active-feedback')).toBe('false');

    // Tapping speed readout opens inline numeric input and commits parsed value on blur
    await act(async () => {
      speedReadout.click();
    });
    const speedInput = container.querySelector('input[data-mobile-control-edit="speed"]');
    expect(speedInput).not.toBeNull();
    expect(speedInput.value).toBe('1.00x');

    await act(async () => {
      const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
      descriptor.set.call(speedInput, '0.85x');
      speedInput.dispatchEvent(new Event('input', { bubbles: true }));
      speedInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      speedInput.blur();
    });
    expect(onSetPlaybackSpeed).toHaveBeenCalledWith(0.85);

    vi.useRealTimers();
  });

  it('hides Practice Focus, Practice Pan, and Metronome in mobile Controls unless the active mix supports them', async () => {
    // 1. Neither highlighted tracks nor metronome (e.g. Tutti song without metronome)
    await act(async () => {
      root.render(
        <MobileNowPlayingModal
          isOpen={true}
          onClose={() => {}}
          activeQueueItem={mockQueueItem}
          isPlaying={true}
          currentTimeSec={12}
          durationSec={180}
          practiceControlsEnabled={false}
          hasRealtimeMetronome={false}
          playbackSpeed={1}
          playbackTranspose={0}
        />
      );
    });

    const controlsCard = container.querySelector('[data-mobile-controls-card="true"]');
    expect(controlsCard).not.toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Metronome Volume Slider"]')).toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Practice Focus Slider"]')).toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Practice Pan Range Slider"]')).toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Playback Speed Slider"]')).not.toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Pitch Transpose Slider"]')).not.toBeNull();
    // Playback Speed is the first control row so it should not render a top divider border
    const speedReadout = controlsCard.querySelector('[data-mobile-control-readout="speed"]');
    expect(speedReadout?.closest('.border-t')).toBeNull();

    // 2. Metronome present, still no highlighted tracks
    await act(async () => {
      root.render(
        <MobileNowPlayingModal
          isOpen={true}
          onClose={() => {}}
          activeQueueItem={mockQueueItem}
          isPlaying={true}
          currentTimeSec={12}
          durationSec={180}
          practiceControlsEnabled={false}
          hasRealtimeMetronome={true}
          playbackSpeed={1}
          playbackTranspose={0}
        />
      );
    });
    expect(controlsCard.querySelector('input[aria-label="Metronome Volume Slider"]')).not.toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Practice Focus Slider"]')).toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Practice Pan Range Slider"]')).toBeNull();

    // 3. Highlighted tracks present, no metronome
    await act(async () => {
      root.render(
        <MobileNowPlayingModal
          isOpen={true}
          onClose={() => {}}
          activeQueueItem={mockQueueItem}
          isPlaying={true}
          currentTimeSec={12}
          durationSec={180}
          practiceControlsEnabled={true}
          hasRealtimeMetronome={false}
          playbackSpeed={1}
          playbackTranspose={0}
        />
      );
    });
    expect(controlsCard.querySelector('input[aria-label="Metronome Volume Slider"]')).toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Practice Focus Slider"]')).not.toBeNull();
    expect(controlsCard.querySelector('input[aria-label="Practice Pan Range Slider"]')).not.toBeNull();
  });

  it('keeps MobileMiniPlayer and bottom navigation anchored beneath the soft keyboard in Search tab and passes keyboard padding to results', async () => {
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 844 });

    try {
      await act(async () => {
        root.render(
          <MobilePlayerView
            session={{ user: { name: 'Alice' } }}
            activeQueueItem={mockQueueItem}
            isPlaying={true}
            shows={[]}
            playlists={[]}
            folders={[]}
            tuttiMixes={[mockQueueItem]}
            initialSearchOpen={true}
          />
        );
      });

      const shell = container.querySelector('[data-mobile-player-shell="true"]');
      const searchInput = container.querySelector('input[type="search"]');
      expect(shell).not.toBeNull();
      expect(searchInput).not.toBeNull();
      // 16px (text-base) avoids iOS Safari auto-zoom on focus
      expect(searchInput.className).toContain('text-base');

      // Focus search input and simulate a host viewport shrink (e.g. older WebView keyboard open)
      await act(async () => {
        searchInput.focus();
      });
      await act(async () => {
        Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 520 });
        window.dispatchEvent(new Event('resize'));
      });

      // Shell remains locked at resting 844px so Mini Player & bottom nav stay anchored beneath the keyboard
      expect(shell.style.height).toBe('844px');

      // Blur search input + keyboard closes -> height lock releases cleanly
      await act(async () => {
        searchInput.blur();
        Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 844 });
        window.dispatchEvent(new Event('resize'));
      });
      expect(shell.style.height).toBe('');

      // Native Android IME overlay event still delivers padding to search results scroll area
      await act(async () => {
        window.__apolloImeBottomPx = 300;
        window.dispatchEvent(new CustomEvent('apollo:ime-inset-change', { detail: { bottom: 300 } }));
      });
      const resultsScroll = container.querySelector('[data-mobile-search-results="true"] .overflow-y-auto');
      expect(resultsScroll?.style.paddingBottom).toBe('252px');
    } finally {
      delete window.__apolloImeBottomPx;
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: origHeight });
    }
  });
});
