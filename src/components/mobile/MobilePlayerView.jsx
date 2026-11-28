import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { Home, Search, Library } from 'lucide-react';
import MobileHomeTab from './MobileHomeTab';
import MobileSearchTab from './MobileSearchTab';
import MobileLibraryTab from './MobileLibraryTab';
import MobileMiniPlayer from './MobileMiniPlayer';
import MobileNowPlayingModal from './MobileNowPlayingModal';
import MobileUserMenuModal from './MobileUserMenuModal';

export function MobilePlayerView({
  session,
  onLogout,
  onOpenProfile,
  onSwitchToDawDashboard,
  onOpenAdmin,
  // Audio settings
  audioSettings,
  setAudioSettings,
  audioInputs,
  audioOutputs,
  monoOutputActive,
  outputChannelCount,
  onRefreshAudioDevices,
  // Playback state
  isPlaying,
  isRendering,
  currentTimeSec,
  durationSec,
  volume = 80,
  onSetVolume,
  loopMode,
  shuffleEnabled,
  onTogglePlay,
  onPrevious,
  onNext,
  onSeek,
  beginTimelineScrub,
  endTimelineScrub,
  onCycleLoopMode,
  onToggleShuffle,
  // Active queue
  activeQueueItem,
  // Library content
  loading = false,
  shows,
  playlists,
  folders,
  playlistItemsByPlaylistId,
  tuttiMixes,
  homeMixes = null,
  globalMixes,
  myMixes,
  onPlayMix,
  onPlayLibraryMix,
  onPlayPlaylistRow,
  // Search
  searchDraft,
  onSearchDraftChange,
  onSearchSubmit = null,
  searchType,
  onSearchTypeChange,
  searchResults,
  searchSongItems,
  searchCreditsLoading = false,
  focusedSearchCreditId,
  onFocusedCreditChange,
  onSelectSearchItem,
  onPlaySearchItem,
  initialPlaylistId = null,
  initialFolderId = null,
  initialSearchOpen = false,
  // Stem Controls
  playbackSpeed,
  onSetPlaybackSpeed,
  onToggleSpeed,
  playbackTranspose,
  onSetPlaybackTranspose,
  onToggleTranspose,
  practiceFocusControl,
  onSetPracticeFocusControl,
  onTogglePracticeFocus,
  practicePanRange,
  onSetPracticePanRange,
  onTogglePracticePanRange,
  hasRealtimeMetronome,
  metronomeVolume,
  onSetMetronomeVolume,
  onToggleMetronomeMute,
  // Lyrics & Credits
  currentPlaybackLyrics,
  hasCurrentLyrics,
}) {
  const inRouter = useInRouterContext();
  const navigate = inRouter ? useNavigate() : null;
  const location = inRouter ? useLocation() : null;

  const initialTab = (initialPlaylistId || initialFolderId) ? 'library' : (initialSearchOpen ? 'search' : 'home');
  const defaultNavState = useMemo(() => ({
    tab: initialTab,
    folderId: initialFolderId ? String(initialFolderId) : null,
    playlistId: initialPlaylistId ? String(initialPlaylistId) : null,
    creditId: null,
    nowPlayingOpen: false,
    lyricsFullscreenOpen: false,
    userMenuOpen: false,
    userMenuSettings: false,
    depth: 0,
    libraryDepth: 0,
    returnLabel: null,
  }), [initialFolderId, initialPlaylistId, initialTab]);

  const [localNav, setLocalNav] = useState(defaultNavState);
  const pendingTabReplaceRef = useRef(null);
  const navState = inRouter
    ? (location?.state?.mobilePlayer || defaultNavState)
    : localNav;

  const activeTab = navState.tab || 'home';
  const drilledFolderId = navState.folderId ?? null;
  const drilledPlaylistId = navState.playlistId ?? null;
  const navCreditId = navState.creditId ?? null;
  const nowPlayingOpen = Boolean(navState.nowPlayingOpen);
  const lyricsFullscreenOpen = Boolean(navState.nowPlayingOpen && navState.lyricsFullscreenOpen);
  const userMenuOpen = Boolean(navState.userMenuOpen);
  const userMenuSettings = Boolean(navState.userMenuSettings);
  const navDepth = Number(navState.depth) || 0;
  const libraryDepth = Number(navState.libraryDepth) || 0;
  const returnLabel = navState.returnLabel || null;
  const effectiveCreditId = inRouter ? navCreditId : focusedSearchCreditId;

  useEffect(() => {
    if (!inRouter) return;
    if (navCreditId !== focusedSearchCreditId) {
      onFocusedCreditChange?.(navCreditId);
    }
  }, [inRouter, navCreditId, focusedSearchCreditId, onFocusedCreditChange]);

  const currentUrl = inRouter ? `${location.pathname}${location.search}` : '/player';

  const pushNav = useCallback((next) => {
    if (inRouter && navigate) {
      navigate(currentUrl, {
        state: {
          ...(location?.state || {}),
          mobilePlayer: next,
        },
      });
    } else {
      setLocalNav(next);
    }
  }, [currentUrl, inRouter, location?.state, navigate]);

  const replaceNav = useCallback((next) => {
    if (inRouter && navigate) {
      navigate(currentUrl, {
        replace: true,
        state: {
          ...(location?.state || {}),
          mobilePlayer: next,
        },
      });
    } else {
      setLocalNav(next);
    }
  }, [currentUrl, inRouter, location?.state, navigate]);

  const popSteps = useCallback((steps, fallbackState) => {
    if (inRouter && navigate && navDepth >= steps) {
      navigate(-steps);
    } else if (inRouter && navigate) {
      replaceNav({ ...fallbackState, depth: 0 });
    } else {
      setLocalNav(fallbackState);
    }
  }, [inRouter, navDepth, navigate, replaceNav]);

  const handleSelectTab = useCallback((nextTab) => {
    if (nextTab === activeTab) {
      if (activeTab === 'library' && (drilledPlaylistId || drilledFolderId)) {
        if (libraryDepth > 0) {
          popSteps(libraryDepth, {
            ...navState,
            folderId: null,
            playlistId: null,
            libraryDepth: 0,
            returnLabel: null,
          });
        } else {
          replaceNav({
            ...navState,
            tab: 'library',
            folderId: null,
            playlistId: null,
            libraryDepth: 0,
            returnLabel: null,
          });
        }
      } else if (activeTab === 'search' && effectiveCreditId) {
        popSteps(1, { ...navState, creditId: null });
      }
      return;
    }

    if (nextTab === 'home') {
      if (inRouter && navigate && defaultNavState.tab === 'home' && navDepth > 0) {
        navigate(-navDepth);
      } else {
        replaceNav({
          ...defaultNavState,
          tab: 'home',
          folderId: null,
          playlistId: null,
          creditId: null,
          nowPlayingOpen: false,
          userMenuOpen: false,
          userMenuSettings: false,
          depth: 0,
          libraryDepth: 0,
          returnLabel: null,
        });
      }
      return;
    }

    if (activeTab === 'home') {
      pushNav({
        ...defaultNavState,
        tab: nextTab,
        folderId: null,
        playlistId: null,
        creditId: null,
        nowPlayingOpen: false,
        userMenuOpen: false,
        userMenuSettings: false,
        depth: navDepth + 1,
        libraryDepth: 0,
        returnLabel: null,
      });
      return;
    }

    // Switching directly between sibling non-home tabs (Search <-> Library):
    // collapse any deeper drilled entries back to depth 1, then replace the
    // single non-home tab slot so Back always returns cleanly to Home.
    if (inRouter && navigate && defaultNavState.tab === 'home' && navDepth > 1) {
      pendingTabReplaceRef.current = nextTab;
      navigate(-(navDepth - 1));
      return;
    }

    replaceNav({
      ...defaultNavState,
      tab: nextTab,
      folderId: null,
      playlistId: null,
      creditId: null,
      nowPlayingOpen: false,
      userMenuOpen: false,
      userMenuSettings: false,
      depth: navDepth,
      libraryDepth: 0,
      returnLabel: null,
    });
  }, [
    activeTab,
    defaultNavState,
    drilledFolderId,
    drilledPlaylistId,
    effectiveCreditId,
    inRouter,
    libraryDepth,
    navDepth,
    navState,
    navigate,
    popSteps,
    pushNav,
    replaceNav,
  ]);

  useEffect(() => {
    const pendingTab = pendingTabReplaceRef.current;
    if (!pendingTab || !inRouter || navDepth > 1) return;
    pendingTabReplaceRef.current = null;
    replaceNav({
      ...defaultNavState,
      tab: pendingTab,
      folderId: null,
      playlistId: null,
      creditId: null,
      nowPlayingOpen: false,
      userMenuOpen: false,
      userMenuSettings: false,
      depth: navDepth,
      libraryDepth: 0,
      returnLabel: null,
    });
  }, [defaultNavState, inRouter, navDepth, replaceNav]);

  const handleDrilledPlaylistChange = useCallback((nextPlaylistId) => {
    if (nextPlaylistId) {
      pushNav({
        ...navState,
        tab: 'library',
        playlistId: String(nextPlaylistId),
        depth: navDepth + 1,
        libraryDepth: libraryDepth + 1,
        returnLabel: null,
      });
    } else if (inRouter && navigate && (libraryDepth > 0 || returnLabel === 'Search') && navDepth >= 1) {
      navigate(-1);
    } else {
      replaceNav({
        ...navState,
        tab: 'library',
        playlistId: null,
        libraryDepth: Math.max(0, libraryDepth - 1),
        returnLabel: null,
      });
    }
  }, [inRouter, libraryDepth, navDepth, navState, navigate, pushNav, replaceNav, returnLabel]);

  const handleOpenFolder = useCallback((nextFolderId) => {
    if (!nextFolderId) return;
    pushNav({
      ...navState,
      tab: 'library',
      folderId: String(nextFolderId),
      playlistId: null,
      depth: navDepth + 1,
      libraryDepth: libraryDepth + 1,
      returnLabel: null,
    });
  }, [libraryDepth, navDepth, navState, pushNav]);

  const handleBackFolder = useCallback((parentFolderId = null) => {
    if (inRouter && navigate && (libraryDepth > 0 || returnLabel === 'Search') && navDepth >= 1) {
      navigate(-1);
    } else {
      replaceNav({
        ...navState,
        tab: 'library',
        folderId: parentFolderId ? String(parentFolderId) : null,
        playlistId: null,
        libraryDepth: Math.max(0, libraryDepth - 1),
        returnLabel: null,
      });
    }
  }, [inRouter, libraryDepth, navDepth, navState, navigate, replaceNav, returnLabel]);

  const handleMobileSearchSelectItem = useCallback((item) => {
    if (item?.type === 'folder' && item.payload?.id) {
      pushNav({
        ...navState,
        tab: 'library',
        folderId: String(item.payload.id),
        playlistId: null,
        creditId: null,
        depth: navDepth + 1,
        libraryDepth: 0,
        returnLabel: 'Search',
      });
      return;
    }
    if (item?.type === 'playlist' && item.payload?.id) {
      pushNav({
        ...navState,
        tab: 'library',
        folderId: null,
        playlistId: String(item.payload.id),
        creditId: null,
        depth: navDepth + 1,
        libraryDepth: 0,
        returnLabel: 'Search',
      });
      return;
    }
    onSelectSearchItem?.(item);
  }, [navDepth, navState, onSelectSearchItem, pushNav]);

  const handleFocusedCreditChange = useCallback((nextCreditId) => {
    if (nextCreditId) {
      onFocusedCreditChange?.(nextCreditId);
      pushNav({
        ...navState,
        tab: 'search',
        creditId: String(nextCreditId),
        depth: navDepth + 1,
      });
    } else {
      onFocusedCreditChange?.(null);
      popSteps(1, { ...navState, tab: 'search', creditId: null });
    }
  }, [navDepth, navState, onFocusedCreditChange, popSteps, pushNav]);

  const handleOpenNowPlaying = useCallback(() => {
    if (nowPlayingOpen) return;
    pushNav({
      ...navState,
      nowPlayingOpen: true,
      lyricsFullscreenOpen: false,
      depth: navDepth + 1,
    });
  }, [navDepth, navState, nowPlayingOpen, pushNav]);

  const handleCloseNowPlaying = useCallback(() => {
    if (!nowPlayingOpen) return;
    const steps = lyricsFullscreenOpen ? 2 : 1;
    popSteps(steps, { ...navState, nowPlayingOpen: false, lyricsFullscreenOpen: false });
  }, [lyricsFullscreenOpen, navState, nowPlayingOpen, popSteps]);

  const handleLyricsFullscreenChange = useCallback((open) => {
    if (open) {
      if (lyricsFullscreenOpen) return;
      pushNav({
        ...navState,
        nowPlayingOpen: true,
        lyricsFullscreenOpen: true,
        depth: navDepth + 1,
      });
    } else {
      if (!lyricsFullscreenOpen) return;
      popSteps(1, { ...navState, nowPlayingOpen: true, lyricsFullscreenOpen: false });
    }
  }, [lyricsFullscreenOpen, navDepth, navState, popSteps, pushNav]);

  const handleOpenUserMenu = useCallback(() => {
    if (userMenuOpen) return;
    pushNav({
      ...navState,
      userMenuOpen: true,
      userMenuSettings: false,
      depth: navDepth + 1,
    });
  }, [navDepth, navState, pushNav, userMenuOpen]);

  const handleShowUserMenuSettings = useCallback((show) => {
    if (show) {
      if (userMenuSettings) return;
      pushNav({
        ...navState,
        userMenuOpen: true,
        userMenuSettings: true,
        depth: navDepth + 1,
      });
    } else {
      if (!userMenuSettings) return;
      popSteps(1, { ...navState, userMenuOpen: true, userMenuSettings: false });
    }
  }, [navDepth, navState, popSteps, pushNav, userMenuSettings]);

  const handleCloseUserMenu = useCallback(() => {
    if (!userMenuOpen) return;
    const steps = userMenuSettings ? 2 : 1;
    popSteps(steps, { ...navState, userMenuOpen: false, userMenuSettings: false });
  }, [navState, popSteps, userMenuOpen, userMenuSettings]);

  const handleMenuNavigateOut = useCallback((action, externalPath = null) => {
    if (inRouter && navigate) {
      if (externalPath) {
        navigate(externalPath, { replace: true });
      } else {
        action?.({ replace: true });
      }
      return;
    }
    setLocalNav((prev) => ({ ...prev, userMenuOpen: false, userMenuSettings: false }));
    action?.();
  }, [inRouter, navigate]);

  return (
    <div className="relative flex h-full w-full flex-col bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)] overflow-hidden">
      {/* Active Tab Screen */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'home' && (
          <MobileHomeTab
            loading={loading}
            shows={shows}
            tuttiMixes={homeMixes ?? tuttiMixes}
            playlists={playlists}
            activeQueueItem={activeQueueItem}
            isPlaying={isPlaying}
            shuffleEnabled={shuffleEnabled}
            onToggleShuffle={onToggleShuffle}
            onTogglePlay={onTogglePlay}
            onPlayMix={onPlayMix || onPlayLibraryMix}
            onSelectPlaylist={() => handleSelectTab('library')}
            onOpenUserMenu={handleOpenUserMenu}
          />
        )}

        {activeTab === 'search' && (
          <MobileSearchTab
            loading={loading}
            creditsLoading={searchCreditsLoading}
            searchDraft={searchDraft}
            onSearchDraftChange={onSearchDraftChange}
            onSearchSubmit={onSearchSubmit}
            searchType={searchType}
            onSearchTypeChange={onSearchTypeChange}
            searchResults={searchResults}
            searchSongItems={searchSongItems}
            focusedSearchCreditId={effectiveCreditId}
            onFocusedCreditChange={handleFocusedCreditChange}
            onSelectSearchItem={handleMobileSearchSelectItem}
            onPlaySearchItem={onPlaySearchItem}
            onOpenUserMenu={handleOpenUserMenu}
          />
        )}

        {activeTab === 'library' && (
          <MobileLibraryTab
            loading={loading}
            playlists={playlists}
            folders={folders}
            playlistItemsByPlaylistId={playlistItemsByPlaylistId}
            myMixes={myMixes}
            tuttiMixes={tuttiMixes}
            activeQueueItem={activeQueueItem}
            isPlaying={isPlaying}
            shuffleEnabled={shuffleEnabled}
            onToggleShuffle={onToggleShuffle}
            onTogglePlay={onTogglePlay}
            onPlayLibraryMix={onPlayLibraryMix}
            onPlayPlaylistRow={onPlayPlaylistRow}
            onOpenUserMenu={handleOpenUserMenu}
            drilledPlaylistId={drilledPlaylistId}
            onDrilledPlaylistChange={handleDrilledPlaylistChange}
            drilledFolderId={drilledFolderId}
            onOpenFolder={handleOpenFolder}
            onBackFolder={handleBackFolder}
            backLabelOverride={returnLabel}
          />
        )}
      </main>

      {/* Floating Mini Player (Visible above tabs whenever track is active) */}
      <div className="relative z-30 shrink-0">
        {activeQueueItem ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-7 left-0 right-0 h-7 bg-gradient-to-t from-[var(--player-bg-canvas)] via-[var(--player-bg-canvas)]/75 to-transparent"
          />
        ) : null}
        <MobileMiniPlayer
          activeQueueItem={activeQueueItem}
          isPlaying={isPlaying}
          isRendering={isRendering}
          currentTimeSec={currentTimeSec}
          durationSec={durationSec}
          onTogglePlay={onTogglePlay}
          onOpenNowPlaying={handleOpenNowPlaying}
        />
      </div>

      {/* Uniform, Centered Obsidian Bottom Navigation Bar (Home, Search, Your Library) */}
      <nav
        className="relative z-40 flex w-full flex-col items-center justify-start border-t border-[var(--player-border-subtle)] bg-[var(--player-bg-canvas-translucent)] backdrop-blur-md pb-safe select-none shrink-0"
        aria-label="Mobile Navigation"
      >
        <div className="grid h-16 grid-cols-3 w-full max-w-md mx-auto items-stretch">
          {/* Tab 1: Home */}
          <button
            type="button"
            onClick={() => handleSelectTab('home')}
            data-active={activeTab === 'home' ? 'true' : 'false'}
            className={`relative flex h-full flex-col items-center justify-center gap-1 w-full transition-colors active:scale-95 ${
              activeTab === 'home'
                ? 'text-[var(--player-text-primary)] font-semibold'
                : 'text-[var(--player-text-muted)] hover:text-[var(--player-text-secondary)]'
            }`}
            aria-label="Home"
            aria-selected={activeTab === 'home'}
          >
            <Home size={21} className={activeTab === 'home' ? 'stroke-[2.4] text-[var(--player-text-primary)]' : 'stroke-[1.75]'} />
            <span className="text-[11px] leading-none">Home</span>
          </button>

          {/* Tab 2: Search */}
          <button
            type="button"
            onClick={() => handleSelectTab('search')}
            data-active={activeTab === 'search' ? 'true' : 'false'}
            className={`relative flex h-full flex-col items-center justify-center gap-1 w-full transition-colors active:scale-95 ${
              activeTab === 'search'
                ? 'text-[var(--player-text-primary)] font-semibold'
                : 'text-[var(--player-text-muted)] hover:text-[var(--player-text-secondary)]'
            }`}
            aria-label="Search"
            aria-selected={activeTab === 'search'}
          >
            <Search size={21} className={activeTab === 'search' ? 'stroke-[2.4] text-[var(--player-text-primary)]' : 'stroke-[1.75]'} />
            <span className="text-[11px] leading-none">Search</span>
          </button>

          {/* Tab 3: Your Library */}
          <button
            type="button"
            onClick={() => handleSelectTab('library')}
            data-active={activeTab === 'library' ? 'true' : 'false'}
            className={`relative flex h-full flex-col items-center justify-center gap-1 w-full transition-colors active:scale-95 ${
              activeTab === 'library'
                ? 'text-[var(--player-text-primary)] font-semibold'
                : 'text-[var(--player-text-muted)] hover:text-[var(--player-text-secondary)]'
            }`}
            aria-label="Your Library"
            aria-selected={activeTab === 'library'}
          >
            <Library size={21} className={activeTab === 'library' ? 'stroke-[2.4] text-[var(--player-text-primary)]' : 'stroke-[1.75]'} />
            <span className="text-[11px] leading-none">Your Library</span>
          </button>
        </div>
      </nav>

      {/* Full-Screen Now Playing View (with scroll-down practice controls, sliders, lyrics, and credits) */}
      <MobileNowPlayingModal
        isOpen={nowPlayingOpen}
        onClose={handleCloseNowPlaying}
        lyricsFullscreenOpen={lyricsFullscreenOpen}
        onLyricsFullscreenChange={handleLyricsFullscreenChange}
        activeQueueItem={activeQueueItem}
        isPlaying={isPlaying}
        isRendering={isRendering}
        currentTimeSec={currentTimeSec}
        durationSec={durationSec}
        volume={volume}
        onSetVolume={onSetVolume}
        loopMode={loopMode}
        shuffleEnabled={shuffleEnabled}
        onTogglePlay={onTogglePlay}
        onPrevious={onPrevious}
        onNext={onNext}
        onSeek={onSeek}
        beginTimelineScrub={beginTimelineScrub}
        endTimelineScrub={endTimelineScrub}
        onCycleLoopMode={onCycleLoopMode}
        onToggleShuffle={onToggleShuffle}
        // Choir practice sliders
        playbackSpeed={playbackSpeed}
        onSetPlaybackSpeed={onSetPlaybackSpeed}
        onToggleSpeed={onToggleSpeed}
        playbackTranspose={playbackTranspose}
        onSetPlaybackTranspose={onSetPlaybackTranspose}
        onToggleTranspose={onToggleTranspose}
        practiceFocusControl={practiceFocusControl}
        onSetPracticeFocusControl={onSetPracticeFocusControl}
        onTogglePracticeFocus={onTogglePracticeFocus}
        practicePanRange={practicePanRange}
        onSetPracticePanRange={onSetPracticePanRange}
        onTogglePracticePanRange={onTogglePracticePanRange}
        hasRealtimeMetronome={hasRealtimeMetronome}
        metronomeVolume={metronomeVolume}
        onSetMetronomeVolume={onSetMetronomeVolume}
        onToggleMetronomeMute={onToggleMetronomeMute}
        // Lyrics & Session
        currentPlaybackLyrics={currentPlaybackLyrics}
        hasCurrentLyrics={hasCurrentLyrics}
        session={session}
      />

      {/* User Menu Modal / Slide-over */}
      <MobileUserMenuModal
        isOpen={userMenuOpen}
        onClose={handleCloseUserMenu}
        showSettingsView={userMenuSettings}
        onShowSettingsViewChange={handleShowUserMenuSettings}
        session={session}
        onOpenProfile={onOpenProfile ? () => handleMenuNavigateOut(onOpenProfile) : null}
        onSwitchToDawDashboard={onSwitchToDawDashboard ? () => handleMenuNavigateOut(onSwitchToDawDashboard) : null}
        onOpenAdmin={onOpenAdmin ? () => handleMenuNavigateOut(onOpenAdmin) : null}
        onOpenDownload={inRouter ? () => handleMenuNavigateOut(null, '/download') : null}
        onLogout={() => {
          if (!inRouter) {
            setLocalNav((prev) => ({ ...prev, userMenuOpen: false, userMenuSettings: false }));
          }
          onLogout?.();
        }}
        audioSettings={audioSettings}
        setAudioSettings={setAudioSettings}
        audioInputs={audioInputs}
        audioOutputs={audioOutputs}
        monoOutputActive={monoOutputActive}
        outputChannelCount={outputChannelCount}
        onRefreshAudioDevices={onRefreshAudioDevices}
      />
    </div>
  );
}

export default MobilePlayerView;
