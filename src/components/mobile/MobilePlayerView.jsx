import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { Home, Search, Library } from 'lucide-react';
import MobileHomeTab from './MobileHomeTab';
import MobileSearchTab from './MobileSearchTab';
import MobileLibraryTab from './MobileLibraryTab';
import MobileMiniPlayer from './MobileMiniPlayer';
import MobileNowPlayingModal from './MobileNowPlayingModal';
import MobileUserMenuModal from './MobileUserMenuModal';
import MobileItemActionSheet from './MobileItemActionSheet';
import MobileCreateMixSheet from './MobileCreateMixSheet';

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
  practiceControlsEnabled = false,
  hasRealtimeMetronome,
  metronomeVolume,
  onSetMetronomeVolume,
  onToggleMetronomeMute,
  // Lyrics & Credits
  currentPlaybackLyrics,
  hasCurrentLyrics,
  openCreditsForProject = null,
  // Mobile mix creation & item actions
  mobileLibraryActions = null,
  mixCreator = null,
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
    itemSheetOpen: false,
    itemSheetView: 'root',
    createMixOpen: false,
    createMixPopSteps: 1,
    depth: 0,
    libraryDepth: 0,
    returnLabel: null,
  }), [initialFolderId, initialPlaylistId, initialTab]);

  const [localNav, setLocalNav] = useState(defaultNavState);
  const [itemSheetDescriptor, setItemSheetDescriptor] = useState(null);
  const [scrollToCreditsSignal, setScrollToCreditsSignal] = useState(0);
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
  const itemSheetOpen = Boolean(navState.itemSheetOpen && itemSheetDescriptor);
  const itemSheetView = navState.itemSheetView || 'root';
  const createMixOpen = Boolean(navState.createMixOpen);
  const createMixPopSteps = Math.max(1, Number(navState.createMixPopSteps) || 1);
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
    setLocalNav((prev) => ({
      ...prev,
      userMenuOpen: false,
      userMenuSettings: false,
      itemSheetOpen: false,
      itemSheetView: 'root',
      createMixOpen: false,
    }));
    action?.();
  }, [inRouter, navigate]);

  const hasMobileActions = Boolean(mobileLibraryActions || mixCreator || openCreditsForProject);

  // Resolve canonical item metadata live from latest state so renames/moves stay synced
  // and Now Playing / Search items carry full permission flags (canCreateMixes, canOpenProject, ownerUserId).
  const resolveCanonicalMix = useCallback((mixLike) => {
    if (!mixLike) return null;
    const idCandidates = [mixLike.mixId, mixLike.id].filter(Boolean).map(String);
    const projectId = mixLike.projectId ? String(mixLike.projectId) : null;

    const myMatch = (myMixes || []).find((m) => idCandidates.includes(String(m.id)));
    if (myMatch) {
      return { kind: 'library_mix', mix: myMatch };
    }
    const allTutti = [...(homeMixes || []), ...(tuttiMixes || []), ...(globalMixes || [])];
    const tuttiMatch = allTutti.find((m) => (
      idCandidates.includes(String(m.id))
      || (projectId && String(m.projectId || '') === projectId && (mixLike.presetId === 'tutti' || !mixLike.presetId))
    ));
    if (tuttiMatch) {
      return { kind: 'tutti_song', mix: tuttiMatch };
    }
    return { kind: 'tutti_song', mix: mixLike };
  }, [globalMixes, homeMixes, myMixes, tuttiMixes]);

  const resolvedItemSheetTarget = useMemo(() => {
    if (!itemSheetDescriptor) return null;
    const desc = itemSheetDescriptor;
    if (desc.kind === 'create') {
      const liveFolder = desc.folderId
        ? ((folders || []).find((f) => String(f.id) === String(desc.folderId)) || desc.fallbackFolder || null)
        : null;
      return {
        kind: 'create',
        folder: liveFolder,
        parentFolderId: liveFolder?.id || desc.folderId || null,
        origin: desc.origin || 'library_create',
      };
    }
    if (desc.kind === 'playlist') {
      const livePlaylist = (playlists || []).find((p) => String(p.id) === String(desc.id)) || desc.fallbackPlaylist || null;
      return livePlaylist ? { kind: 'playlist', playlist: livePlaylist, origin: desc.origin } : null;
    }
    if (desc.kind === 'folder') {
      const liveFolder = (folders || []).find((f) => String(f.id) === String(desc.id)) || desc.fallbackFolder || null;
      return liveFolder ? { kind: 'folder', folder: liveFolder, origin: desc.origin } : null;
    }
    if (desc.kind === 'playlist_mix') {
      const playlistRows = playlistItemsByPlaylistId?.[desc.sourcePlaylistId] || [];
      const liveRow = playlistRows.find((r) => String(r.id) === String(desc.sourcePlaylistItemId));
      const liveMix = liveRow?.mix
        || (myMixes || []).find((m) => String(m.id) === String(desc.id))
        || desc.fallbackMix
        || null;
      return liveMix
        ? {
            kind: 'playlist_mix',
            mix: liveMix,
            sourcePlaylistId: desc.sourcePlaylistId,
            sourcePlaylistItemId: desc.sourcePlaylistItemId,
            unavailable: Boolean(liveRow ? (liveRow.unavailable || !liveRow.mix) : desc.unavailable),
            origin: desc.origin,
          }
        : null;
    }
    if (desc.kind === 'library_mix') {
      const liveMix = (myMixes || []).find((m) => String(m.id) === String(desc.id)) || desc.fallbackMix || null;
      return liveMix ? { kind: 'library_mix', mix: liveMix, origin: desc.origin } : null;
    }
    if (desc.kind === 'tutti_song') {
      const allTutti = [...(homeMixes || []), ...(tuttiMixes || []), ...(globalMixes || [])];
      const liveMix = allTutti.find((m) => String(m.id) === String(desc.id))
        || allTutti.find((m) => desc.projectId && String(m.projectId || '') === String(desc.projectId))
        || desc.fallbackMix
        || null;
      return liveMix ? { kind: 'tutti_song', mix: liveMix, origin: desc.origin } : null;
    }
    return null;
  }, [folders, globalMixes, homeMixes, itemSheetDescriptor, myMixes, playlistItemsByPlaylistId, playlists, tuttiMixes]);

  const handleOpenItemActions = useCallback((rawTarget) => {
    if (!hasMobileActions || !rawTarget) return;
    let descriptor = null;
    if (rawTarget.kind === 'create') {
      descriptor = {
        kind: 'create',
        folderId: rawTarget.folder?.id || null,
        fallbackFolder: rawTarget.folder || null,
        origin: rawTarget.origin || 'library_create',
      };
    } else if (rawTarget.kind === 'playlist' && rawTarget.playlist) {
      descriptor = {
        kind: 'playlist',
        id: rawTarget.playlist.id,
        fallbackPlaylist: rawTarget.playlist,
        origin: rawTarget.origin || 'library_list',
      };
    } else if (rawTarget.kind === 'folder' && rawTarget.folder) {
      descriptor = {
        kind: 'folder',
        id: rawTarget.folder.id,
        fallbackFolder: rawTarget.folder,
        origin: rawTarget.origin || 'library_list',
      };
    } else if (rawTarget.kind === 'playlist_mix') {
      descriptor = {
        kind: 'playlist_mix',
        id: rawTarget.mix?.id || rawTarget.sourcePlaylistItemId,
        sourcePlaylistId: rawTarget.sourcePlaylistId,
        sourcePlaylistItemId: rawTarget.sourcePlaylistItemId,
        unavailable: Boolean(rawTarget.unavailable),
        fallbackMix: rawTarget.mix || null,
        origin: rawTarget.origin || 'drilled_playlist',
      };
    } else if (rawTarget.kind === 'library_mix' && rawTarget.mix) {
      descriptor = {
        kind: 'library_mix',
        id: rawTarget.mix.id,
        fallbackMix: rawTarget.mix,
        origin: rawTarget.origin || 'library_list',
      };
    } else if (rawTarget.kind === 'tutti_song' && rawTarget.mix) {
      descriptor = {
        kind: 'tutti_song',
        id: rawTarget.mix.id,
        projectId: rawTarget.mix.projectId,
        fallbackMix: rawTarget.mix,
        origin: rawTarget.origin || 'home',
      };
    }
    if (!descriptor) return;

    setItemSheetDescriptor(descriptor);
    if (navState.itemSheetOpen) {
      replaceNav({
        ...navState,
        itemSheetOpen: true,
        itemSheetView: 'root',
        createMixOpen: false,
      });
    } else {
      pushNav({
        ...navState,
        itemSheetOpen: true,
        itemSheetView: 'root',
        createMixOpen: false,
        depth: navDepth + 1,
      });
    }
  }, [hasMobileActions, navDepth, navState, pushNav, replaceNav]);

  const handleOpenCreateSheet = useCallback((folder = null) => {
    handleOpenItemActions({
      kind: 'create',
      folder,
      origin: folder ? 'drilled_folder' : 'library_create',
    });
  }, [handleOpenItemActions]);

  const handleOpenSearchItemActions = useCallback((searchItem) => {
    if (!hasMobileActions || !searchItem) return;
    if (searchItem.type === 'playlist' && searchItem.payload) {
      handleOpenItemActions({ kind: 'playlist', playlist: searchItem.payload, origin: 'search' });
      return;
    }
    if (searchItem.type === 'folder' && searchItem.payload) {
      handleOpenItemActions({ kind: 'folder', folder: searchItem.payload, origin: 'search' });
      return;
    }
    if ((searchItem.type === 'mix' || searchItem.type === 'song') && searchItem.payload) {
      const resolved = resolveCanonicalMix(searchItem.payload);
      if (resolved) {
        handleOpenItemActions({ kind: resolved.kind, mix: resolved.mix, origin: 'search' });
      }
    }
  }, [handleOpenItemActions, hasMobileActions, resolveCanonicalMix]);

  const handleOpenNowPlayingActions = useCallback((queueItem) => {
    if (!hasMobileActions || !queueItem) return;
    const resolved = resolveCanonicalMix(queueItem);
    if (!resolved) return;

    if (resolved.kind === 'library_mix' && queueItem.collectionType === 'playlist' && queueItem.collectionId) {
      const rows = playlistItemsByPlaylistId?.[queueItem.collectionId] || [];
      const matchingRow = rows.find((r) => (
        String(r.mixId || r.mix?.id || '') === String(resolved.mix.id)
      ));
      if (matchingRow) {
        handleOpenItemActions({
          kind: 'playlist_mix',
          mix: resolved.mix,
          sourcePlaylistId: queueItem.collectionId,
          sourcePlaylistItemId: matchingRow.id,
          origin: 'now_playing',
        });
        return;
      }
    }
    handleOpenItemActions({
      kind: resolved.kind,
      mix: resolved.mix,
      origin: 'now_playing',
    });
  }, [handleOpenItemActions, hasMobileActions, playlistItemsByPlaylistId, resolveCanonicalMix]);

  const handleItemSheetViewChange = useCallback((nextView) => {
    const normalizedNext = nextView || 'root';
    if (normalizedNext === itemSheetView) return;
    if (normalizedNext === 'root') {
      popSteps(1, { ...navState, itemSheetOpen: true, itemSheetView: 'root' });
    } else if (itemSheetView === 'root') {
      pushNav({
        ...navState,
        itemSheetOpen: true,
        itemSheetView: normalizedNext,
        depth: navDepth + 1,
      });
    } else {
      replaceNav({
        ...navState,
        itemSheetOpen: true,
        itemSheetView: normalizedNext,
      });
    }
  }, [itemSheetView, navDepth, navState, popSteps, pushNav, replaceNav]);

  const handleCloseItemSheet = useCallback(() => {
    if (!navState.itemSheetOpen) {
      setItemSheetDescriptor(null);
      return;
    }
    const steps = itemSheetView && itemSheetView !== 'root' ? 2 : 1;
    popSteps(steps, {
      ...navState,
      itemSheetOpen: false,
      itemSheetView: 'root',
    });
  }, [itemSheetView, navState, popSteps]);

  const createMixActiveRef = useRef(false);

  const handleStartCreateMix = useCallback(async (projectLike, options = {}) => {
    if (!mixCreator?.onStartCreateMix || !projectLike) return;
    const stepsFromUnderneath = navState.itemSheetOpen
      ? (itemSheetView && itemSheetView !== 'root' ? 2 : 1)
      : 1;

    createMixActiveRef.current = true;
    if (navState.itemSheetOpen) {
      replaceNav({
        ...navState,
        itemSheetOpen: false,
        itemSheetView: 'root',
        createMixOpen: true,
        createMixPopSteps: stepsFromUnderneath,
      });
    } else {
      pushNav({
        ...navState,
        itemSheetOpen: false,
        itemSheetView: 'root',
        createMixOpen: true,
        createMixPopSteps: 1,
        depth: navDepth + 1,
      });
    }

    const ok = await mixCreator.onStartCreateMix(projectLike, options);
    if (!ok && createMixActiveRef.current) {
      createMixActiveRef.current = false;
      popSteps(stepsFromUnderneath, {
        ...navState,
        itemSheetOpen: false,
        itemSheetView: 'root',
        createMixOpen: false,
        createMixPopSteps: 1,
      });
    }
  }, [itemSheetView, mixCreator, navDepth, navState, popSteps, pushNav, replaceNav]);

  const handleCloseCreateMix = useCallback(() => {
    if (mixCreator?.mixDialog?.status === 'saving') return;
    createMixActiveRef.current = false;
    mixCreator?.onCancel?.();
    if (createMixOpen) {
      popSteps(createMixPopSteps, {
        ...navState,
        itemSheetOpen: false,
        itemSheetView: 'root',
        createMixOpen: false,
        createMixPopSteps: 1,
      });
    }
  }, [createMixOpen, createMixPopSteps, mixCreator, navState, popSteps]);

  // Sync hardware Back / external dialog completion cleanly (only on true -> false transitions
  // so React Router transitions never clear freshly opened sheets before navigation commits).
  const prevItemSheetOpenRef = useRef(Boolean(navState.itemSheetOpen));
  useEffect(() => {
    const prev = prevItemSheetOpenRef.current;
    const curr = Boolean(navState.itemSheetOpen);
    prevItemSheetOpenRef.current = curr;
    if (prev && !curr && !createMixOpen && itemSheetDescriptor) {
      setItemSheetDescriptor(null);
    }
  }, [createMixOpen, itemSheetDescriptor, navState.itemSheetOpen]);

  const prevCreateMixOpenRef = useRef(createMixOpen);
  useEffect(() => {
    const prev = prevCreateMixOpenRef.current;
    prevCreateMixOpenRef.current = createMixOpen;
    if (prev && !createMixOpen && mixCreator?.mixDialog && mixCreator.mixDialog.status !== 'saving') {
      createMixActiveRef.current = false;
      mixCreator.onCancel?.();
    }
  }, [createMixOpen, mixCreator]);

  const prevMixDialogRef = useRef(mixCreator?.mixDialog || null);
  useEffect(() => {
    const prev = prevMixDialogRef.current;
    const curr = mixCreator?.mixDialog || null;
    prevMixDialogRef.current = curr;
    if (prev && !curr && createMixOpen && createMixActiveRef.current) {
      createMixActiveRef.current = false;
      popSteps(createMixPopSteps, {
        ...navState,
        itemSheetOpen: false,
        itemSheetView: 'root',
        createMixOpen: false,
        createMixPopSteps: 1,
      });
    }
  }, [createMixOpen, createMixPopSteps, mixCreator?.mixDialog, navState, popSteps]);

  const handleActionShowCredits = useCallback((mix, { origin } = {}) => {
    handleCloseItemSheet();
    if (origin === 'now_playing') {
      setScrollToCreditsSignal((count) => count + 1);
      return;
    }
    openCreditsForProject?.(mix);
  }, [handleCloseItemSheet, openCreditsForProject]);

  const handleActionDelete = useCallback(async (targetEntry) => {
    if (!mobileLibraryActions?.onDelete) return;
    const isDeletingDrilledPlaylist = targetEntry?.kind === 'playlist'
      && drilledPlaylistId
      && String(targetEntry.playlist?.id) === String(drilledPlaylistId);
    const isDeletingDrilledFolder = targetEntry?.kind === 'folder'
      && drilledFolderId
      && String(targetEntry.folder?.id) === String(drilledFolderId);

    const ok = await mobileLibraryActions.onDelete(targetEntry);
    if (!ok) return;

    const sheetSteps = itemSheetView && itemSheetView !== 'root' ? 2 : 1;
    if (isDeletingDrilledPlaylist) {
      popSteps(sheetSteps + 1, {
        ...navState,
        itemSheetOpen: false,
        itemSheetView: 'root',
        playlistId: null,
        libraryDepth: Math.max(0, libraryDepth - 1),
      });
    } else if (isDeletingDrilledFolder) {
      popSteps(sheetSteps + 1, {
        ...navState,
        itemSheetOpen: false,
        itemSheetView: 'root',
        folderId: targetEntry.folder?.parentFolderId ? String(targetEntry.folder.parentFolderId) : null,
        playlistId: null,
        libraryDepth: Math.max(0, libraryDepth - 1),
      });
    } else {
      handleCloseItemSheet();
    }
  }, [drilledFolderId, drilledPlaylistId, handleCloseItemSheet, itemSheetView, libraryDepth, mobileLibraryActions, navState, popSteps]);

  const availableSongsForCreate = useMemo(() => {
    const primary = Array.isArray(homeMixes) && homeMixes.length > 0 ? homeMixes : (tuttiMixes || []);
    return primary;
  }, [homeMixes, tuttiMixes]);

  // Belt-and-suspenders guard for older WebViews / mobile browsers that resize
  // the layout viewport when the virtual keyboard opens on the Search tab:
  // lock the shell height to the resting full-screen height so the mini player
  // and bottom navigation stay anchored underneath the keyboard instead of
  // jumping up above it.
  const [searchInputFocused, setSearchInputFocused] = useState(false);
  const restingViewportRef = useRef({
    width: typeof window !== 'undefined' ? window.innerWidth : 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 0,
  });
  const [lockedShellHeightPx, setLockedShellHeightPx] = useState(null);
  const [layoutKeyboardShrinkPx, setLayoutKeyboardShrinkPx] = useState(0);

  useEffect(() => {
    if (activeTab !== 'search') {
      setSearchInputFocused(false);
    }
  }, [activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const syncViewportHeight = () => {
      const w = Number(window.innerWidth) || 0;
      const h = Number(window.innerHeight) || 0;
      const prev = restingViewportRef.current;

      if (w !== prev.width || prev.height <= 0) {
        restingViewportRef.current = { width: w, height: h };
        setLockedShellHeightPx(null);
        setLayoutKeyboardShrinkPx(0);
        return;
      }

      if (activeTab === 'search' && searchInputFocused) {
        const shrink = prev.height - h;
        if (shrink > 120) {
          setLockedShellHeightPx(prev.height);
          setLayoutKeyboardShrinkPx(shrink);
          return;
        }
      }

      if (h >= prev.height || !(activeTab === 'search' && searchInputFocused)) {
        restingViewportRef.current = { width: w, height: h };
        setLockedShellHeightPx(null);
        setLayoutKeyboardShrinkPx(0);
      }
    };

    syncViewportHeight();
    window.addEventListener('resize', syncViewportHeight);
    window.addEventListener('orientationchange', syncViewportHeight);
    return () => {
      window.removeEventListener('resize', syncViewportHeight);
      window.removeEventListener('orientationchange', syncViewportHeight);
    };
  }, [activeTab, searchInputFocused]);

  return (
    <div
      data-mobile-player-shell="true"
      className="relative flex h-full w-full flex-col bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)] overflow-hidden"
      style={lockedShellHeightPx ? { height: `${lockedShellHeightPx}px`, minHeight: `${lockedShellHeightPx}px` } : undefined}
    >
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
            onOpenItemActions={hasMobileActions ? handleOpenItemActions : null}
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
            onItemLongPress={hasMobileActions ? handleOpenSearchItemActions : null}
            onSearchFocusChange={setSearchInputFocused}
            keyboardShrinkPx={layoutKeyboardShrinkPx}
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
            onOpenItemActions={hasMobileActions ? handleOpenItemActions : null}
            onOpenCreateSheet={hasMobileActions ? handleOpenCreateSheet : null}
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
        className="relative z-40 flex w-full flex-col items-center justify-start border-t border-[var(--player-border-subtle)] bg-[var(--player-bg-canvas-translucent)] backdrop-blur-md pb-[calc(0.375rem+max(env(safe-area-inset-bottom,0px),var(--apollo-safe-bottom,0px)))] select-none shrink-0"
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
        practiceControlsEnabled={practiceControlsEnabled}
        hasRealtimeMetronome={hasRealtimeMetronome}
        metronomeVolume={metronomeVolume}
        onSetMetronomeVolume={onSetMetronomeVolume}
        onToggleMetronomeMute={onToggleMetronomeMute}
        // Lyrics & Session
        currentPlaybackLyrics={currentPlaybackLyrics}
        hasCurrentLyrics={hasCurrentLyrics}
        session={session}
        onOpenTrackActions={hasMobileActions ? handleOpenNowPlayingActions : null}
        scrollToCreditsSignal={scrollToCreditsSignal}
      />

      {/* Item Action Sheet (long-press / ⋮ / Library +) */}
      <MobileItemActionSheet
        isOpen={itemSheetOpen}
        target={resolvedItemSheetTarget}
        view={itemSheetView}
        onViewChange={handleItemSheetViewChange}
        onClose={handleCloseItemSheet}
        playlists={playlists}
        folders={folders}
        playlistItemsByPlaylistId={playlistItemsByPlaylistId}
        myMixes={myMixes}
        availableSongs={availableSongsForCreate}
        canOpenDaw={Boolean(resolvedItemSheetTarget?.mix && mobileLibraryActions?.canOpenTargetInDaw?.(resolvedItemSheetTarget.mix))}
        canEditMixInDaw={Boolean(resolvedItemSheetTarget?.mix && mobileLibraryActions?.canEditMixInDaw?.(resolvedItemSheetTarget.mix))}
        onStartCreateMix={handleStartCreateMix}
        onShowCredits={handleActionShowCredits}
        onOpenDawProject={mobileLibraryActions?.onOpenDawProject ? async (mix) => {
          handleCloseItemSheet();
          await mobileLibraryActions.onOpenDawProject(mix);
        } : null}
        onOpenAdvancedMix={mobileLibraryActions?.onOpenAdvancedMix ? async (mix) => {
          handleCloseItemSheet();
          await mobileLibraryActions.onOpenAdvancedMix(mix);
        } : null}
        onRename={mobileLibraryActions?.onRename}
        onDelete={handleActionDelete}
        onDuplicate={mobileLibraryActions?.onDuplicate}
        onMoveToPlaylist={mobileLibraryActions?.onMoveToPlaylist}
        onMoveToNewPlaylist={mobileLibraryActions?.onMoveToNewPlaylist}
        onMoveToFolder={mobileLibraryActions?.onMoveToFolder}
        onMoveToNewFolder={mobileLibraryActions?.onMoveToNewFolder}
        onRemoveFromPlaylist={mobileLibraryActions?.onRemoveFromPlaylist}
        onCreatePlaylist={mobileLibraryActions?.onCreatePlaylist}
        onCreateFolder={mobileLibraryActions?.onCreateFolder}
      />

      {/* Mobile Create Mix Bottom Sheet */}
      <MobileCreateMixSheet
        isOpen={Boolean(mixCreator?.mixDialog)}
        mixDialog={mixCreator?.mixDialog || null}
        mixDialogStep={mixCreator?.mixDialogStep || null}
        mixTypeOptions={mixCreator?.mixTypeOptions || []}
        groupMixOptions={mixCreator?.groupMixOptions || []}
        partMixSections={mixCreator?.partMixSections || []}
        mixPlacementOptions={mixCreator?.mixPlacementOptions || []}
        resolvedGroupPreview={mixCreator?.resolvedGroupPreview || null}
        canOpenAdvancedMix={Boolean(mixCreator?.canOpenAdvancedMix)}
        onSelectType={mixCreator?.onSelectType}
        onToggleGroup={mixCreator?.onToggleGroup}
        onConfirmGroup={mixCreator?.onConfirmGroup}
        onSelectPart={mixCreator?.onSelectPart}
        onBack={mixCreator?.onBack}
        onCancel={handleCloseCreateMix}
        onSetName={mixCreator?.onSetName}
        onSetPlacement={mixCreator?.onSetPlacement}
        onCreate={mixCreator?.onCreate}
        onCreateAdvanced={mixCreator?.onCreateAdvanced}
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
