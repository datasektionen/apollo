import { useEffect, useRef, useState } from 'react';
import { useInRouterContext, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Download,
  FileAudio,
  FolderPlus,
  Loader2,
  LogOut,
  Music,
  Pencil,
  Plus,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import '../styles/player-theme.css';
import { dismissNotification, notifyError, notifyWarning } from '../lib/notifications';
import { CornerNotificationDock } from './LoadProgressDialog';
import ResourceAccessModal from './ResourceAccessModal';
import {
  formatMusicalNumberForDisplay,
  isValidMusicalNumber,
  musicalNumberUniquenessKey,
  normalizeMusicalNumber,
  normalizeProjectName,
  suggestNextUniqueMusicalNumber,
} from '../utils/naming';
import { OfflineStorageSettingsPanel, PlaybackDevicesSettingsPanel } from './SettingsPanels';
import { usePlaybackDeviceSettings } from '../hooks/usePlaybackDeviceSettings';
import { useIsStandalone } from '../hooks/useIsStandalone';
import { BrandMark } from './BrandLogo';
import CreditsEditorDialog from './CreditsEditorDialog';
import { getProjectCredits, getShowMetadata, saveProjectCredits, saveShowMetadata } from '../lib/serverApi';
import { formatDurationMs } from '../utils/playerTime';
import {
  getConfiguredShowId,
  getNoAccessMessage,
  SHOW_SETTINGS_MODES,
} from '../utils/showSettings';
import {
  getDawLastShowUserScope,
  readLastDawShowId,
  resolveSelectedDawShow,
  writeLastDawShowId,
} from '../utils/dawLastShow';

function formatCollectionMinutes(projects = []) {
  const totalMs = (projects || []).reduce((sum, project) => sum + Math.max(0, Number(project?.durationMs || 0)), 0);
  if (totalMs <= 0) return '';
  const totalMinutes = Math.max(1, Math.round(totalMs / 60000));
  return `${totalMinutes} min`;
}

function HostedDashboard({
  session,
  shows = [],
  projects,
  onOpenProject,
  onCreateProject,
  onCreateShow = null,
  onRenameShow = null,
  onLogout,
  onImportProject,
  onDeleteProject,
  onRenameProject,
  onUpdateMusicalNumber,
  loading = false,
  initialLoading = false,
  error = '',
  onSwitchToPlayerMode = null,
  onOpenAdmin = null,
  onOpenProfile = null,
}) {
  const inRouter = useInRouterContext();
  const navigate = inRouter ? useNavigate() : null;
  const isStandalone = useIsStandalone();
  const [routerSearchParams, setRouterSearchParams] = inRouter ? useSearchParams() : [null, null];
  const urlShowId = routerSearchParams ? routerSearchParams.get('show') : null;
  const userScope = getDawLastShowUserScope(session);
  const [newProjectName, setNewProjectName] = useState('');
  const [newMusicalNumber, setNewMusicalNumber] = useState('0.0');
  const [selectedShowState, setSelectedShowState] = useState(() => ({
    scope: userScope,
    showId: '',
  }));
  const selectedShowId = selectedShowState.scope === userScope ? selectedShowState.showId : '';
  const [showNewProjectDialog, setShowNewProjectDialog] = useState(false);
  const [showDropdownOpen, setShowDropdownOpen] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const canCreateShows = Boolean(session?.accessSummary?.canCreateShows && onCreateShow);
  const [contextMenu, setContextMenu] = useState(null);
  const [creditsEditor, setCreditsEditor] = useState(null);
  const [accessModal, setAccessModal] = useState(null);
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [editingProjectName, setEditingProjectName] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('playback');
  const profileMenuRef = useRef(null);
  const showSelectorRef = useRef(null);
  const createMenuRef = useRef(null);
  const importInputRef = useRef(null);
  const {
    audioInputs,
    audioOutputs,
    audioSettings,
    outputChannelCount,
    playbackPanLawDb,
    refreshAudioDevices,
    setAudioSettings,
  } = usePlaybackDeviceSettings({
    errorPrefix: 'hosted-dashboard',
  });
  const showNoAccessMessage = Boolean(session?.accessSummary?.showNoAccessMessage);
  const noAccessMessage = getNoAccessMessage(
    session?.accessSummary,
    SHOW_SETTINGS_MODES.DAW
  );
  const defaultDawShowId = getConfiguredShowId(
    session?.accessSummary,
    SHOW_SETTINGS_MODES.DAW
  );
  const projectShowIds = new Set((projects || []).map((project) => project.showId).filter(Boolean));
  const selectableShows = (shows || []).filter((show) => (
    show.canSeeShow || show.canCreateProjects || show.canManageShow || projectShowIds.has(show.id)
  ));
  const selectableShowIds = selectableShows.map((show) => show.id).join('|');
  const lastOpenedShowId = readLastDawShowId(session);
  const selectedShow = resolveSelectedDawShow({
    selectableShows,
    urlShowId,
    selectedShowId,
    lastShowId: lastOpenedShowId,
    defaultDawShowId,
  });
  const canCreateProjectsInSelectedShow = Boolean(selectedShow?.canCreateProjects);
  const canRenameSelectedShow = Boolean(selectedShow?.canManageShow && onRenameShow);
  const visibleProjects = (projects || []).filter((project) => (
    selectedShow ? project.showId === selectedShow.id : false
  ));
  const duplicateNewMusicalNumber = isValidMusicalNumber(newMusicalNumber) && visibleProjects.some((project) => (
    musicalNumberUniquenessKey(project.musicalNumber) === musicalNumberUniquenessKey(newMusicalNumber)
  ));
  const totalMinutesLabel = formatCollectionMinutes(visibleProjects);
  const totalTrackCount = visibleProjects.reduce((sum, project) => sum + Math.max(0, Number(project?.trackCount || 0)), 0);
  const heroSubtitleParts = [
    `${visibleProjects.length} ${visibleProjects.length === 1 ? 'number' : 'numbers'}`,
    totalMinutesLabel || null,
    totalTrackCount > 0 ? `${totalTrackCount} tracks` : null,
  ].filter(Boolean);

  const openNewProjectDialog = () => {
    setNewMusicalNumber(
      suggestNextUniqueMusicalNumber(visibleProjects.map((project) => project.musicalNumber), '0.0')
    );
    setShowNewProjectDialog(true);
  };

  const handleSelectShow = (showId) => {
    const normalizedShowId = String(showId || '');
    setSelectedShowState({ scope: userScope, showId: normalizedShowId });
    if (normalizedShowId) {
      writeLastDawShowId(session, normalizedShowId);
    }
    if (inRouter && setRouterSearchParams) {
      const next = new URLSearchParams(routerSearchParams);
      if (normalizedShowId) {
        next.set('show', normalizedShowId);
      } else {
        next.delete('show');
      }
      setRouterSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    if (!selectableShows.length) {
      setSelectedShowState((current) => (
        current.scope === userScope && current.showId === ''
          ? current
          : { scope: userScope, showId: '' }
      ));
      return;
    }

    const matchedUrlShow = urlShowId
      ? selectableShows.find((show) => String(show.id) === String(urlShowId))
      : null;
    if (matchedUrlShow) {
      writeLastDawShowId(session, matchedUrlShow.id);
      setSelectedShowState((current) => (
        current.scope === userScope && String(current.showId) === String(matchedUrlShow.id)
          ? current
          : { scope: userScope, showId: matchedUrlShow.id }
      ));
      return;
    }

    const storedShowId = readLastDawShowId(session);
    setSelectedShowState((current) => {
      const currentForUser = current.scope === userScope ? current.showId : '';
      const resolved = resolveSelectedDawShow({
        selectableShows,
        urlShowId: null,
        selectedShowId: currentForUser,
        lastShowId: storedShowId,
        defaultDawShowId,
      });
      const nextId = resolved?.id || '';
      if (current.scope === userScope && String(current.showId) === String(nextId)) {
        return current;
      }
      return { scope: userScope, showId: nextId };
    });
  }, [defaultDawShowId, selectableShowIds, urlShowId, userScope]);

  const formatRelativeTime = (timestamp) => {
    const numeric = Number(timestamp);
    const value = Number.isFinite(numeric)
      ? numeric
      : Date.parse(String(timestamp || ''));
    if (!Number.isFinite(value)) return '—';

    const diffMs = Date.now() - value;
    if (diffMs < 0) return 'just now';

    const minuteMs = 60 * 1000;
    const hourMs = 60 * minuteMs;
    const dayMs = 24 * hourMs;
    const weekMs = 7 * dayMs;
    const monthMs = 30 * dayMs;
    const yearMs = 365 * dayMs;

    if (diffMs < minuteMs) return 'just now';
    if (diffMs < hourMs) return `${Math.floor(diffMs / minuteMs)} min ago`;
    if (diffMs < dayMs) return `${Math.floor(diffMs / hourMs)} h ago`;
    if (diffMs < weekMs) return `${Math.floor(diffMs / dayMs)} d ago`;
    if (diffMs < monthMs) return `${Math.floor(diffMs / weekMs)} w ago`;
    if (diffMs < yearMs) return `${Math.floor(diffMs / monthMs)} mo ago`;
    return `${Math.floor(diffMs / yearMs)} y ago`;
  };

  const handleCreateProject = async () => {
    const normalizedName = normalizeProjectName(newProjectName);
    const normalizedMusicalNumber = normalizeMusicalNumber(newMusicalNumber);
    const isDuplicate = isValidMusicalNumber(normalizedMusicalNumber) && visibleProjects.some((project) => (
      musicalNumberUniquenessKey(project.musicalNumber) === musicalNumberUniquenessKey(normalizedMusicalNumber)
    ));
    if (!normalizedName || !isValidMusicalNumber(normalizedMusicalNumber) || isDuplicate || !selectedShow?.id) return;
    const created = await onCreateProject(normalizedName, normalizedMusicalNumber, selectedShow.id);
    if (created !== false) {
      setNewProjectName('');
      setNewMusicalNumber('0.0');
      setShowNewProjectDialog(false);
    }
  };

  const promptCreateShow = async () => {
    if (!onCreateShow) return;
    const name = window.prompt('New show name');
    const normalized = normalizeProjectName(name || '');
    if (!normalized) return;
    const created = await onCreateShow(normalized);
    if (created?.id) {
      handleSelectShow(created.id);
      setShowDropdownOpen(false);
    }
  };

  const promptRenameShow = async (show) => {
    if (!show?.id || !onRenameShow) return;
    const name = window.prompt('Rename show', show.name || '');
    if (name === null) return;
    const normalized = normalizeProjectName(name || '');
    if (!normalized || normalized === show.name) return;
    const updated = await onRenameShow(show, normalized);
    if (updated?.id) handleSelectShow(updated.id);
  };

  const openShowCreditsEditor = async (show) => {
    if (!show?.id) return;
    setContextMenu(null);
    try {
      const payload = await getShowMetadata(show.id, session);
      setCreditsEditor({
        mode: 'show',
        title: `Show credits - ${show.name}`,
        showId: show.id,
        description: payload?.show?.description || '',
        producerRefs: payload?.show?.producerRefs || payload?.show?.producers || [],
      });
    } catch (loadError) {
      notifyError('Failed to load show credits', loadError.message || '');
    }
  };

  const openProjectCreditsEditor = async (project) => {
    if (!project?.id) return;
    setContextMenu(null);
    try {
      const payload = await getProjectCredits(project.id, session);
      setCreditsEditor({
        mode: 'project',
        title: `Credits - ${project.musicalNumber || '0.0'} ${project.name || ''}`.trim(),
        projectId: project.id,
        credits: payload?.credits || {},
        creditRoleOptions: payload?.creditRoleOptions || null,
      });
    } catch (loadError) {
      notifyError('Failed to load project credits', loadError.message || '');
    }
  };

  useEffect(() => {
    const text = String(error || '').trim();
    if (text) {
      notifyError(text, '', { id: 'hosted-dashboard-error' });
    } else {
      dismissNotification('hosted-dashboard-error');
    }
    return () => dismissNotification('hosted-dashboard-error');
  }, [error]);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  useEffect(() => {
    const handleDocumentClick = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
      if (!showSelectorRef.current?.contains(event.target)) {
        setShowDropdownOpen(false);
      }
      if (!createMenuRef.current?.contains(event.target)) {
        setCreateMenuOpen(false);
      }
    };
    const handleDocumentKeyDown = (event) => {
      if (event.key === 'Escape') {
        setCreateMenuOpen(false);
        setShowDropdownOpen(false);
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, []);

  const beginProjectRename = (project) => {
    setEditingProjectId(project.id);
    setEditingProjectName(project.name || '');
  };

  const commitProjectRename = async () => {
    if (!editingProjectId) return;
    const project = (projects || []).find((p) => p.id === editingProjectId);
    if (!project) {
      setEditingProjectId(null);
      setEditingProjectName('');
      return;
    }
    const normalized = normalizeProjectName(editingProjectName);
    if (normalized && normalized !== project.name) {
      await onRenameProject(project, normalized);
    }
    setEditingProjectId(null);
    setEditingProjectName('');
  };

  const cancelProjectRename = () => {
    setEditingProjectId(null);
    setEditingProjectName('');
  };

  const canShowNewShow = canCreateShows;
  const canShowNewMusicalNumber = Boolean(selectedShow && canCreateProjectsInSelectedShow && onCreateProject);
  const canShowImportMusicalNumber = Boolean(selectedShow && canCreateProjectsInSelectedShow && onImportProject);
  const hasAnyCreateOption = canShowNewShow || canShowNewMusicalNumber || canShowImportMusicalNumber;
  const isNewShowOnly = canShowNewShow && !canShowNewMusicalNumber && !canShowImportMusicalNumber;
  const canShowAccessButton = Boolean(selectedShow?.canManageShow);
  const hasAnyHeroAction = hasAnyCreateOption || canShowAccessButton;
  const createButtonDisabled = loading || isImporting;

  useEffect(() => {
    setCreateMenuOpen(false);
  }, [selectedShow?.id, isNewShowOnly, hasAnyCreateOption]);

  const neutralHeroPillBase =
    'inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold text-[var(--player-text-primary)] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)] disabled:opacity-45 disabled:cursor-not-allowed';
  const neutralHeroPillIdle =
    'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] hover:bg-[var(--player-hover)]';
  const neutralHeroPillOpen =
    'border-[var(--player-border-strong)] bg-[var(--player-hover)]';

  return (
    <div
      className="player-theme h-full flex flex-col bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)]"
      data-player-theme="dark-gold"
    >
      {/* Unified Top Bar matching /player and /admin (extends dark surface under Android status bar) */}
      <header className="relative z-30 shrink-0 border-b border-[var(--player-border-subtle)] bg-[var(--player-bg-canvas)] pt-safe">
        <div className="flex h-16 items-center justify-between gap-2 sm:gap-2.5 px-4">
          <div className="hidden sm:flex items-center">
            {!isStandalone ? (
              <button
                type="button"
                onClick={() => {
                  if (onSwitchToPlayerMode) {
                    onSwitchToPlayerMode();
                  } else if (inRouter && navigate) {
                    navigate('/player');
                  }
                }}
                className="m-0 inline-flex h-[38px] w-[38px] items-center justify-center rounded-md p-0 hover:brightness-110 transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)]"
                title="Apollo"
                aria-label="Apollo"
              >
                <BrandMark className="h-[38px] w-[38px]" alt="Apollo" />
              </button>
            ) : null}
          </div>
          <div className="flex flex-1 sm:flex-initial items-center justify-between sm:justify-end gap-2 sm:gap-2.5">
          {!isStandalone ? (
            <a
              href="/download"
              onClick={(e) => {
                if (inRouter && navigate) {
                  e.preventDefault();
                  navigate('/download');
                }
              }}
              className="hidden md:inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 text-xs font-semibold text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
              title="Install App"
            >
              <Download size={13} />
              <span>Install App</span>
            </a>
          ) : null}

          <div className="flex h-9 items-center rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] p-0.5">
            {onSwitchToPlayerMode ? (
              <button
                type="button"
                onClick={onSwitchToPlayerMode}
                className="inline-flex h-full items-center rounded-full px-3 sm:px-3.5 text-xs font-semibold text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] transition-colors"
                title="Switch to Player mode"
              >
                Player
              </button>
            ) : (
              <span className="inline-flex h-full items-center rounded-full px-3 sm:px-3.5 text-xs font-semibold text-[var(--player-text-secondary)]">
                Player
              </span>
            )}
            <button
              type="button"
              disabled
              className="inline-flex h-full items-center rounded-full bg-[var(--player-bg-active-segment)] px-3 sm:px-3.5 text-xs font-semibold text-[var(--player-text-primary)] cursor-default"
              title="Current mode"
            >
              DAW
            </button>
          </div>

          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen((previous) => !previous)}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                profileMenuOpen
                  ? 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]'
                  : 'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-primary)] hover:bg-[var(--player-hover)]'
              }`}
              title="User menu"
              aria-label="User menu"
            >
              <CircleUserRound size={18} />
            </button>
            {profileMenuOpen ? (
              <div className="player-menu absolute right-0 top-full z-[110] mt-2 min-w-[196px] overflow-hidden rounded-xl py-1">
                {onOpenProfile ? (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenProfile();
                    }}
                    className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
                  >
                    <User size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                    <span>My Profile</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setSettingsOpen(true);
                    refreshAudioDevices();
                  }}
                  className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
                >
                  <Settings size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                  <span>Settings</span>
                </button>
                {session?.user?.isAdmin ? (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenAdmin?.();
                    }}
                    className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
                  >
                    <Shield size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                    <span>Admin</span>
                  </button>
                ) : null}
                <div className="my-1 border-t border-[var(--player-border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onLogout?.();
                  }}
                  className="player-menu-item player-menu-item-danger flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
                >
                  <LogOut size={15} className="shrink-0" />
                  <span>Log out</span>
                </button>
              </div>
            ) : null}
          </div>
          </div>
        </div>
      </header>

      {/* Main Studio Projects Canvas */}
      <main className="flex-1 overflow-auto px-4 pt-6 pb-[calc(1.5rem+max(env(safe-area-inset-bottom,0px),var(--apollo-safe-bottom,0px)))] sm:px-8 sm:py-8">
        {initialLoading ? null : (
        <div className="mx-auto max-w-6xl space-y-6">
          {/* Editorial Show Hero & Studio Actions */}
          {selectedShow || hasAnyHeroAction ? (
          <section className={`flex flex-col gap-4 sm:flex-row sm:items-end ${selectedShow ? 'sm:justify-between' : 'sm:justify-end'}`}>
            {selectedShow ? (
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="relative max-w-full" ref={showSelectorRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (selectableShows.length > 1) {
                      setShowDropdownOpen((previous) => !previous);
                    }
                  }}
                  onContextMenu={(event) => {
                    if (!selectedShow?.canManageShow) return;
                    event.preventDefault();
                    setContextMenu({
                      type: 'show',
                      x: event.clientX,
                      y: event.clientY,
                      show: selectedShow,
                    });
                  }}
                  className={`group inline-flex max-w-full items-center gap-2.5 rounded-xl text-left transition-colors ${
                    selectableShows.length > 1
                      ? '-ml-2 px-2 py-0.5 hover:bg-[var(--player-hover)] cursor-pointer'
                      : 'cursor-default'
                  }`}
                  title={selectableShows.length > 1 ? 'Switch show' : selectedShow.name}
                >
                  <span className="truncate text-2xl font-extrabold tracking-tight text-[var(--player-text-primary)] sm:text-4xl">
                    {selectedShow.name}
                  </span>
                  {selectableShows.length > 1 ? (
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-surface)] text-[var(--player-text-secondary)] transition-colors group-hover:border-[var(--player-accent-border)] group-hover:text-[var(--player-accent-text)]">
                      <ChevronDown
                        size={15}
                        className={`transition-transform duration-150 ${showDropdownOpen ? 'rotate-180' : ''}`}
                      />
                    </span>
                  ) : null}
                </button>

                {showDropdownOpen && selectableShows.length > 1 ? (
                  <div className="player-menu absolute left-0 top-full z-40 mt-2 max-h-80 min-w-[260px] overflow-y-auto rounded-xl p-1.5">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--player-text-muted)]">
                      Switch Show
                    </div>
                    {selectableShows.map((show) => {
                      const active = show.id === selectedShow?.id;
                      return (
                        <button
                          key={show.id}
                          type="button"
                          onClick={() => {
                            handleSelectShow(show.id);
                            setShowDropdownOpen(false);
                          }}
                          onContextMenu={(event) => {
                            if (!show?.canManageShow) return;
                            event.preventDefault();
                            setContextMenu({
                              type: 'show',
                              x: event.clientX,
                              y: event.clientY,
                              show,
                            });
                          }}
                          className={`player-menu-item flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm ${
                            active ? 'bg-[var(--player-accent-soft)] text-[var(--player-accent-text)] font-semibold' : ''
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Check
                              size={14}
                              className={`shrink-0 ${active ? 'text-[var(--player-accent-text)] opacity-100' : 'opacity-0'}`}
                            />
                            <span className="truncate">{show.name}</span>
                          </span>
                          <span className="shrink-0 rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--player-text-secondary)]">
                            {show.projectCount || 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <p className="text-sm font-medium tabular-nums text-[var(--player-text-secondary)]">
                {heroSubtitleParts.join(' · ')}
              </p>
            </div>
            ) : null}

            {/* Studio Action Buttons */}
            {hasAnyHeroAction ? (
            <div className="flex w-full items-center gap-2.5 sm:w-auto shrink-0">
              {hasAnyCreateOption ? (
              <div className="relative min-w-0 flex-1 sm:flex-none" ref={createMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (isNewShowOnly) {
                      promptCreateShow();
                      return;
                    }
                    setCreateMenuOpen((previous) => !previous);
                  }}
                  className={`${neutralHeroPillBase} ${!isNewShowOnly && createMenuOpen ? neutralHeroPillOpen : neutralHeroPillIdle}`}
                  disabled={createButtonDisabled}
                  aria-haspopup={!isNewShowOnly ? 'menu' : undefined}
                  aria-expanded={!isNewShowOnly ? createMenuOpen : undefined}
                  aria-busy={isImporting || undefined}
                  title={
                    isImporting
                      ? 'Importing musical number...'
                      : isNewShowOnly
                        ? 'Create new show'
                        : selectedShow
                          ? `Create in ${selectedShow.name}`
                          : 'Create'
                  }
                >
                  {isImporting ? (
                    <Loader2 size={15} className="shrink-0 animate-spin text-[var(--player-text-secondary)]" />
                  ) : (
                    <Plus size={15} className="shrink-0 text-[var(--player-text-secondary)]" />
                  )}
                  <span>{isImporting ? 'Importing...' : isNewShowOnly ? 'New Show' : 'Create'}</span>
                  {!isNewShowOnly && !isImporting ? (
                    <ChevronDown
                      size={14}
                      className={`shrink-0 text-[var(--player-text-muted)] transition-transform duration-150 ${createMenuOpen ? 'rotate-180' : ''}`}
                    />
                  ) : null}
                </button>

                {canShowImportMusicalNumber ? (
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".zip"
                    className="hidden"
                    disabled={loading || isImporting}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !selectedShow?.id || !onImportProject || isImporting) return;
                      setIsImporting(true);
                      try {
                        await onImportProject(file, selectedShow.id);
                      } finally {
                        setIsImporting(false);
                        e.target.value = '';
                      }
                    }}
                  />
                ) : null}

                {createMenuOpen && !isNewShowOnly ? (
                  <div
                    role="menu"
                    className="player-menu absolute left-0 sm:left-auto sm:right-0 top-full z-40 mt-2 min-w-[232px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl p-1.5"
                  >
                    {canShowNewShow ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={loading}
                        onClick={() => {
                          setCreateMenuOpen(false);
                          promptCreateShow();
                        }}
                        className="player-menu-item flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <FolderPlus size={15} className="shrink-0 text-[var(--player-text-secondary)]" />
                        <span>New Show</span>
                      </button>
                    ) : null}
                    {canShowNewShow && (canShowNewMusicalNumber || canShowImportMusicalNumber) ? (
                      <div className="my-1 border-t border-[var(--player-border-subtle)]" />
                    ) : null}
                    {canShowNewMusicalNumber ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={loading}
                        onClick={() => {
                          setCreateMenuOpen(false);
                          openNewProjectDialog();
                        }}
                        className="player-menu-item flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Music size={15} className="shrink-0 text-[var(--player-text-secondary)]" />
                        <span>New Musical Number</span>
                      </button>
                    ) : null}
                    {canShowImportMusicalNumber ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={loading || isImporting}
                        onClick={() => {
                          setCreateMenuOpen(false);
                          importInputRef.current?.click();
                        }}
                        className="player-menu-item flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Download size={15} className="shrink-0 text-[var(--player-text-secondary)]" />
                        <span>{isImporting ? 'Importing...' : 'Import Musical Number'}</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              ) : null}

              {canShowAccessButton ? (
                <button
                  type="button"
                  onClick={() => setAccessModal({ type: 'show', id: selectedShow.id, title: selectedShow.name })}
                  className={`${neutralHeroPillBase} ${neutralHeroPillIdle} min-w-0 flex-1 sm:flex-none`}
                  title="Manage show access"
                >
                  <Users size={15} className="shrink-0 text-[var(--player-text-secondary)]" />
                  <span>Access</span>
                </button>
              ) : null}
            </div>
            ) : null}
          </section>
          ) : null}

          {/* Inline Create New Project Card */}
          {showNewProjectDialog && (
            <section className="rounded-2xl border border-[var(--player-accent-border)] bg-[var(--player-bg-surface)] p-5 sm:p-6 shadow-[var(--player-shadow-elevated)]">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold tracking-tight text-[var(--player-text-primary)]">
                    Create New Project
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--player-text-secondary)]">
                    Show: <span className="font-semibold text-[var(--player-accent-text)]">{selectedShow?.name || 'No show selected'}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewProjectDialog(false);
                    setNewProjectName('');
                    setNewMusicalNumber('0.0');
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--player-text-muted)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
                  aria-label="Close create project dialog"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleCreateProject();
                    }
                  }}
                  placeholder="Enter project name..."
                  className="w-full rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
                  autoFocus
                />
                <input
                  type="text"
                  maxLength={9}
                  value={newMusicalNumber}
                  onChange={(e) => setNewMusicalNumber(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleCreateProject();
                    }
                  }}
                  placeholder="Number (e.g. 2.1)"
                  className={`w-full rounded-xl border bg-[var(--player-bg-canvas)] px-3.5 py-2.5 text-sm tabular-nums text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:outline-none ${
                    isValidMusicalNumber(newMusicalNumber) && !duplicateNewMusicalNumber
                      ? 'border-[var(--player-border-default)] focus:border-[var(--player-accent-border)]'
                      : 'border-[var(--player-danger-border)] focus:border-[var(--player-danger)]'
                  }`}
                />
              </div>
              {duplicateNewMusicalNumber ? (
                <p className="mt-2.5 text-xs text-[var(--player-danger)]">
                  Musical number "{formatMusicalNumberForDisplay(newMusicalNumber)}" is already used in this show (underscores and letter case are ignored).
                </p>
              ) : (
                <p className="mt-2.5 text-xs text-[var(--player-text-muted)]">
                  Unique per show, 1 to 9 characters (underscores sort first and are hidden when displayed).
                </p>
              )}
              <div className="mt-4 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewProjectDialog(false);
                    setNewProjectName('');
                    setNewMusicalNumber('0.0');
                  }}
                  className="rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateProject}
                  className="player-play-cta rounded-full px-5 py-2 text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                  disabled={
                    !normalizeProjectName(newProjectName)
                    || !isValidMusicalNumber(newMusicalNumber)
                    || duplicateNewMusicalNumber
                    || !selectedShow?.id
                    || loading
                  }
                >
                  Create
                </button>
              </div>
            </section>
          )}

          {/* Projects Surface */}
          {!selectedShow ? (
            <div className="rounded-2xl border border-dashed border-[var(--player-border-default)] bg-[var(--player-bg-surface)] px-6 py-14 text-center">
              <FileAudio size={40} className="mx-auto mb-3 text-[var(--player-text-muted)] opacity-60" />
              <p className="text-sm font-medium text-[var(--player-text-secondary)]">
                {showNoAccessMessage ? noAccessMessage : 'Select or create a show to begin.'}
              </p>
            </div>
          ) : visibleProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--player-border-default)] bg-[var(--player-bg-surface)] px-6 py-14 text-center">
              <FileAudio size={40} className="mx-auto mb-3 text-[var(--player-text-muted)] opacity-60" />
              <p className="text-sm font-medium text-[var(--player-text-secondary)]">
                {showNoAccessMessage ? noAccessMessage : 'No projects yet.'}
              </p>
            </div>
          ) : (
            <section className="overflow-hidden rounded-2xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)]">
              {/* Desktop Table Header */}
              <div className="hidden sm:grid grid-cols-[64px_minmax(0,1fr)_104px_112px_132px] items-center border-b border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--player-text-muted)]">
                <div className="pr-4 text-right">No.</div>
                <div>Original Title</div>
                <div className="text-right">Length</div>
                <div className="text-center">Tracks</div>
                <div className="text-right">Last Modified</div>
              </div>

              {/* Project Rows (Desktop Grid + Clean Mobile Stacked Cards) */}
              <div className="divide-y divide-[var(--player-border-subtle)]">
                {visibleProjects.map((project) => {
                  const displayNumber = formatMusicalNumberForDisplay(project.musicalNumber) || '0.0';
                  const durationText = formatDurationMs(project.durationMs);
                  const trackCount = project.trackCount ?? 0;
                  const modifiedText = formatRelativeTime(project.updatedAt);
                  const canOpen = Boolean(project?.canOpenProject);
                  const rowClick = () => {
                    if (editingProjectId === project.id) return;
                    if (!canOpen) return;
                    onOpenProject(project);
                  };
                  const rowContextMenu = (e) => {
                    if (!project?.canManageProject && !project?.canManageAccess) return;
                    e.preventDefault();
                    setContextMenu({
                      type: 'project',
                      x: e.clientX,
                      y: e.clientY,
                      project,
                    });
                  };

                  return (
                    <div
                      key={project.id}
                      onClick={rowClick}
                      onContextMenu={rowContextMenu}
                      title={canOpen ? undefined : 'You do not have access to open this'}
                      className={`group transition-colors ${
                        canOpen
                          ? 'hover:bg-[var(--player-hover)] cursor-pointer'
                          : 'opacity-45 cursor-not-allowed'
                      }`}
                    >
                      {/* Desktop Row */}
                      <div className="hidden sm:grid grid-cols-[64px_minmax(0,1fr)_104px_112px_132px] items-center px-5 py-3.5">
                        <div className="pr-4 text-right text-xs font-medium tabular-nums text-[var(--player-text-secondary)] group-hover:text-[var(--player-accent-text)] transition-colors">
                          {displayNumber}
                        </div>
                        <div className="min-w-0 pr-4">
                          {editingProjectId === project.id ? (
                            <input
                              type="text"
                              value={editingProjectName}
                              autoFocus
                              onChange={(e) => setEditingProjectName(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              onBlur={commitProjectRename}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  commitProjectRename();
                                } else if (e.key === 'Escape') {
                                  cancelProjectRename();
                                }
                              }}
                              className="w-full border-b border-[var(--player-accent)] bg-transparent px-0 py-0 text-[15px] font-semibold leading-tight text-[var(--player-text-primary)] focus:outline-none"
                            />
                          ) : (
                            <h3 className="truncate text-[15px] font-semibold text-[var(--player-text-primary)] group-hover:text-[var(--player-accent-text)] transition-colors">
                              {project.name}
                            </h3>
                          )}
                        </div>
                        <div className="text-right text-sm tabular-nums text-[var(--player-text-secondary)]">
                          {durationText}
                        </div>
                        <div className="text-center">
                          <span className="inline-flex min-w-[2.25rem] items-center justify-center rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-2 py-0.5 text-xs font-medium tabular-nums text-[var(--player-text-secondary)]">
                            {trackCount}
                          </span>
                        </div>
                        <div className="text-right text-xs font-medium tabular-nums text-[var(--player-text-muted)]">
                          {modifiedText}
                        </div>
                      </div>

                      {/* Mobile Compact Row */}
                      <div className="flex sm:hidden items-center justify-between gap-3 px-4 py-3.5">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="w-9 shrink-0 text-right text-xs font-medium tabular-nums text-[var(--player-text-secondary)]">
                            {displayNumber}
                          </span>
                          <div className="min-w-0 flex-1">
                            {editingProjectId === project.id ? (
                              <input
                                type="text"
                                value={editingProjectName}
                                autoFocus
                                onChange={(e) => setEditingProjectName(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                onBlur={commitProjectRename}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    commitProjectRename();
                                  } else if (e.key === 'Escape') {
                                    cancelProjectRename();
                                  }
                                }}
                                className="w-full border-b border-[var(--player-accent)] bg-transparent px-0 py-0 text-[15px] font-semibold leading-tight text-[var(--player-text-primary)] focus:outline-none"
                              />
                            ) : (
                              <h3 className="truncate text-[15px] font-semibold text-[var(--player-text-primary)]">
                                {project.name}
                              </h3>
                            )}
                            <p className="mt-0.5 truncate text-xs tabular-nums text-[var(--player-text-secondary)]">
                              {trackCount} {trackCount === 1 ? 'track' : 'tracks'} · {modifiedText}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-xs font-medium tabular-nums text-[var(--player-text-secondary)]">
                            {durationText}
                          </span>
                          {canOpen ? (
                            <ChevronRight size={15} className="text-[var(--player-text-muted)]" />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
        )}
      </main>

      {/* Show Context Menu */}
      {contextMenu?.type === 'show' && (
        <div
          className="player-menu fixed z-50 min-w-[180px] rounded-xl py-1"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          {onRenameShow ? (
            <button
              type="button"
              className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
              onClick={() => {
                const show = contextMenu.show;
                setContextMenu(null);
                promptRenameShow(show);
              }}
            >
              <Pencil size={14} className="shrink-0 text-[var(--player-text-muted)]" />
              <span>Rename show</span>
            </button>
          ) : null}
          <button
            type="button"
            className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
            onClick={() => openShowCreditsEditor(contextMenu.show)}
          >
            <SlidersHorizontal size={14} className="shrink-0 text-[var(--player-text-muted)]" />
            <span>Edit show credits</span>
          </button>
          {contextMenu.show?.canManageShow ? (
            <button
              type="button"
              className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
              onClick={() => {
                const show = contextMenu.show;
                setContextMenu(null);
                setAccessModal({ type: 'show', id: show.id, title: show.name });
              }}
            >
              <Users size={14} className="shrink-0 text-[var(--player-text-muted)]" />
              <span>Manage access</span>
            </button>
          ) : null}
        </div>
      )}

      {/* Project Context Menu */}
      {contextMenu?.type === 'project' && (
        <div
          className="player-menu fixed z-50 min-w-[196px] rounded-xl py-1"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            type="button"
            className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
            onClick={() => {
              beginProjectRename(contextMenu.project);
              setContextMenu(null);
            }}
          >
            <Pencil size={14} className="shrink-0 text-[var(--player-text-muted)]" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
            onClick={async () => {
              const project = contextMenu.project;
              setContextMenu(null);
              const nextRaw = window.prompt(
                'Set musical number (1 to 9 characters; underscores sort first and are hidden when displayed)',
                project.musicalNumber || '0.0'
              );
              if (nextRaw === null) return;
              const normalized = normalizeMusicalNumber(nextRaw);
              if (!isValidMusicalNumber(normalized)) {
                notifyWarning('Invalid musical number', 'Musical number must be 1 to 9 characters and include at least one non-underscore character.');
                return;
              }
              const targetKey = musicalNumberUniquenessKey(normalized);
              const conflicting = visibleProjects.find((candidate) => (
                candidate.id !== project.id && musicalNumberUniquenessKey(candidate.musicalNumber) === targetKey
              ));
              if (conflicting) {
                notifyWarning('Duplicate musical number', `Musical number "${formatMusicalNumberForDisplay(normalized)}" is already used in this show.`);
                return;
              }
              await onUpdateMusicalNumber?.(project, normalized);
            }}
          >
            <Music size={14} className="shrink-0 text-[var(--player-text-muted)]" />
            <span>Set Musical Number</span>
          </button>
          <button
            type="button"
            className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
            onClick={() => openProjectCreditsEditor(contextMenu.project)}
          >
            <SlidersHorizontal size={14} className="shrink-0 text-[var(--player-text-muted)]" />
            <span>Edit credits</span>
          </button>
          {(contextMenu.project?.canManageAccess || contextMenu.project?.canManageProjectUnconditionally || session?.user?.isAdmin) ? (
            <button
              type="button"
              className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
              onClick={() => {
                const project = contextMenu.project;
                setContextMenu(null);
                setAccessModal({
                  type: 'project',
                  id: project.id,
                  title: `${project.musicalNumber ? `${formatMusicalNumberForDisplay(project.musicalNumber)} - ` : ''}${project.name}`,
                });
              }}
            >
              <Users size={14} className="shrink-0 text-[var(--player-text-muted)]" />
              <span>Manage access</span>
            </button>
          ) : null}
          <div className="my-1 border-t border-[var(--player-border-subtle)]" />
          <button
            type="button"
            className="player-menu-item player-menu-item-danger flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
            onClick={async () => {
              setContextMenu(null);
              const confirmed = window.confirm(`Delete project "${contextMenu.project.name}"?`);
              if (!confirmed) return;
              await onDeleteProject(contextMenu.project);
            }}
          >
            <Trash2 size={14} className="shrink-0" />
            <span>Delete</span>
          </button>
        </div>
      )}

      <CreditsEditorDialog
        open={Boolean(creditsEditor)}
        mode={creditsEditor?.mode || 'project'}
        title={creditsEditor?.title || 'Credits'}
        session={session}
        initialDescription={creditsEditor?.description || ''}
        initialProducerRefs={creditsEditor?.producerRefs || []}
        initialCredits={creditsEditor?.credits || null}
        creditRoleOptions={creditsEditor?.creditRoleOptions || null}
        resetKey={
          creditsEditor?.mode === 'show'
            ? `show:${creditsEditor?.showId || ''}`
            : `project:${creditsEditor?.projectId || ''}`
        }
        onClose={() => setCreditsEditor(null)}
        onSave={async (payload) => {
          if (creditsEditor?.mode === 'show') {
            await saveShowMetadata(creditsEditor.showId, payload, session);
          } else if (creditsEditor?.mode === 'project') {
            await saveProjectCredits(creditsEditor.projectId, payload, session);
          }
        }}
      />

      {settingsOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--player-bg-scrim)] backdrop-blur-sm px-4 pt-4 sm:pt-[min(10vh,72px)] pb-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="flex flex-col w-full max-w-lg h-[min(600px,calc(100dvh-2rem))] sm:h-[min(600px,calc(100dvh-min(20vh,144px)))] overflow-hidden rounded-2xl border border-[var(--player-border-default)] bg-[var(--player-bg-surface)] shadow-[var(--player-shadow-popover)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between border-b border-[var(--player-border-subtle)] px-5 py-3.5">
              <div className="text-sm font-bold tracking-tight text-[var(--player-text-primary)]">Settings</div>
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--player-text-muted)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
              >
                <X size={16} />
              </button>
            </div>
            <div className="shrink-0 border-b border-[var(--player-border-subtle)] px-5 pt-3.5 pb-3">
              <div className="flex items-center gap-1 rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => setSettingsTab('playback')}
                  className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs sm:text-sm font-medium transition-colors ${
                    settingsTab === 'playback'
                      ? 'bg-[var(--player-bg-active-segment)] text-[var(--player-text-primary)] font-semibold'
                      : 'text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)]'
                  }`}
                >
                  Playback &amp; Devices
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsTab('storage')}
                  className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs sm:text-sm font-medium transition-colors ${
                    settingsTab === 'storage'
                      ? 'bg-[var(--player-bg-active-segment)] text-[var(--player-text-primary)] font-semibold'
                      : 'text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)]'
                  }`}
                >
                  Storage
                </button>
              </div>
            </div>
            <div key={settingsTab} className="flex-1 min-h-0 overflow-y-auto px-5 py-4 [scrollbar-gutter:stable]">
              {settingsTab === 'storage' ? (
                <OfflineStorageSettingsPanel />
              ) : (
                <PlaybackDevicesSettingsPanel
                  audioSettings={audioSettings}
                  setAudioSettings={setAudioSettings}
                  audioInputs={audioInputs}
                  audioOutputs={audioOutputs}
                  monoOutputActive={audioSettings.forceMonoOutput === true || outputChannelCount <= 1}
                  outputChannelCount={outputChannelCount}
                  playbackPanLawDb={playbackPanLawDb}
                />
              )}
            </div>
            <div className="shrink-0 flex justify-end border-t border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] px-5 py-3">
              <button
                type="button"
                className="rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-4 py-1.5 text-xs font-semibold text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
                onClick={() => setSettingsOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <ResourceAccessModal
        isOpen={Boolean(accessModal)}
        resourceType={accessModal?.type}
        resourceId={accessModal?.id}
        resourceTitle={accessModal?.title || ''}
        session={session}
        onClose={() => setAccessModal(null)}
        onSwitchToShowAccess={(show) => setAccessModal({ type: 'show', id: show.id, title: show.name })}
      />

      <CornerNotificationDock fallback />
    </div>
  );
}

export default HostedDashboard;
