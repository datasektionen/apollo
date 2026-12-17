import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInRouterContext, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  ChevronsLeftRightEllipsis,
  CircleUserRound,
  Clock,
  Copy,
  Download,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HeadphoneOff,
  Headphones,
  Home,
  Info,
  Library,
  ListMusic,
  ListPlus,
  Loader2,
  LogOut,
  Metronome,
  MicVocal,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat1,
  Repeat,
  Scale,
  Settings,
  Shield,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BrandMark } from './BrandLogo';
import '../styles/player-theme.css';
import { PlayerSearchBar, PlayerSearchResults, usePlayerSearchResults } from './PlayerSearch';
import { PlayerLibrarySidebar } from './PlayerLibrarySidebar';
import { PlayerControlsSidebar } from './PlayerControlsSidebar';
import PlayerRangeSlider from './PlayerRangeSlider';
import { compareMusicalNumbers, formatMusicalNumberForDisplay } from '../utils/naming';
import { isPageUnloading } from '../utils/pageLifecycle';
import { useIsMobile } from '../hooks/useIsMobile';
import { useIsStandalone } from '../hooks/useIsStandalone';
import { usePlayerNavHistory } from '../hooks/usePlayerNavHistory';
import MobilePlayerView from './mobile/MobilePlayerView';
import {
  formatPercentValue,
  formatPlaybackSpeed,
  formatPlaybackSpeedDisplay,
  formatPlaybackTranspose,
  formatPracticeFocusValue,
  getNextPlaybackSpeed,
  parsePercentInput,
  parsePlaybackSpeedInput,
  parsePlaybackTransposeInput,
  parsePracticeFocusInput,
  readControlsSidebarSettings,
  writeControlsSidebarSettings,
} from '../utils/playerControlsSidebar';
import PlayerLyricsView from './PlayerLyricsView';
import { OfflineStorageSettingsPanel, PlaybackDevicesSettingsPanel } from './SettingsPanels';
import { recordProjectMediaUsage, registerActiveOfflineProject } from '../lib/offlineStorage';
import {
  PLAYER_SEARCH_TYPES,
  buildPlayerSearchItems,
} from '../utils/playerSearch';
import {
  buildMyDeviceQueue,
  listLibraryFolderMoveTargets,
  listLibraryPlaylistMoveTargets,
  resolveFirstPlayableEntryInFolder,
} from '../utils/playerLibrary';
import {
  buildPlaylistQueueItems,
  buildShowQueueItems,
  clearLastPlayedState,
  getLastPlayedUserScope,
  readLastPlayedState,
  resolveRestoredPlayback,
  writeLastPlayedState,
} from '../utils/playerLastPlayed';
import {
  addPlayerPlaylistItem,
  bootstrapServerProject,
  createPlayerFolder,
  createPlayerPlaylist,
  createVirtualMix,
  deletePlayerPlaylistItem,
  deletePlayerFolder,
  deletePlayerPlaylist,
  deleteVirtualMix,
  downloadMediaBlob,
  fetchPlayerGlobalMixes,
  fetchPlayerMyDevice,
  fetchPlayerSearchCredits,
  fetchPlayerTuttiMixes,
  getProjectCredits,
  reorderPlayerPlaylistItems,
  updatePlayerFolder,
  updatePlayerPlaylist,
  updateVirtualMix,
} from '../lib/serverApi';
import {
  collectLiveMixBlobIds,
  createEditableMixSource,
  EXPORT_PRESETS,
  getLiveMixableTrackIds,
  hasHighlightedTracksForMix,
  PRACTICE_REALTIME_MODES,
  isGroupMixPresetId,
  isPracticeOmittedPresetId,
  isPracticePresetId,
  listPresetVariants,
  resolveAdvancedMixRealtimeTrackMix,
  resolvePracticeRealtimeTrackMix,
} from '../lib/exportEngine';
import { audioManager } from '../lib/audioManager';
import { getMediaBlob, listStoredMediaBlobIds, storeMediaBlob } from '../lib/db';
import {
  loadStemsIntoMediaCache,
  createStaleAudioLoadError,
  setLocalPcmPersistPaused,
} from '../lib/loadStemAudio';
import { resolvePlayerProjectSnapshot } from '../lib/playerSnapshotCache';
import { getEffectiveTrackMix } from '../utils/trackTree';
import {
  createQueueItemFromMix,
  PLAYER_COLLECTION_TYPES,
  PLAYER_LOOP_MODES,
} from '../types/player';
import { TRACK_ROLE_METRONOME, isMetronomeRole } from '../utils/trackRoles';
import { usePlaybackDeviceSettings, useAudioDeviceAutoPause } from '../hooks/usePlaybackDeviceSettings';
import {
  clearMediaSession,
  setMediaSessionPlaybackState,
  setupMediaSession,
  unlockAudioSession,
  updateMediaSessionMetadata,
  updateMediaSessionPositionState,
} from '../lib/mediaSessionService';
import {
  finishLoadProgress,
  logLoadProgress,
  startLoadProgress,
  summarizeProjectForLoadLog,
  updateLoadProgress,
  withLoadStep,
} from '../lib/loadProgress';
import { reportUserError } from '../utils/errorReporter';
import { dismissNotification, notifyError, notifySuccess, notifyWarning } from '../lib/notifications';
import { CornerNotificationDock } from './LoadProgressDialog';
import { isTextEntryTarget } from '../utils/keyboard';
import {
  getConfiguredShowId,
  getNoAccessMessage,
  SHOW_SETTINGS_MODES,
} from '../utils/showSettings';
import {
  canResumePlayerPlayback,
  resolvePlayerSpaceAction,
} from '../utils/playerSpacePlayback';
import {
  clampPlayerSeek,
  computeSnapshotDurationMs,
  formatClock,
  formatDurationMs,
  seekPreviewFromPointer,
  shouldCommitPlayingSeek,
} from '../utils/playerTime';
import {
  ADVANCED_MIX_PRESET_ID,
  ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX,
  ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX,
  ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX,
  ADVANCED_MIX_PRACTICE_FOCUS_NUMERIC_STEPS,
  ADVANCED_MIX_PRACTICE_FOCUS_SLIDER_POSITIONS,
  ADVANCED_MIX_PRACTICE_FOCUS_STEPS,
  buildAdvancedPlaybackSnapshot,
  isAdvancedMixPreset,
  normalizeAdvancedMixState,
} from '../utils/advancedMix';

const PRACTICE_FOCUS_STEPS = ADVANCED_MIX_PRACTICE_FOCUS_STEPS;
const PRACTICE_FOCUS_SLIDER_POSITIONS = ADVANCED_MIX_PRACTICE_FOCUS_SLIDER_POSITIONS;
const PRACTICE_FOCUS_MIN_INDEX = ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX;
const PRACTICE_FOCUS_MAX_INDEX = ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX;
const PRACTICE_FOCUS_DEFAULT_INDEX = ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX;
const PRACTICE_FOCUS_NUMERIC_STEPS = ADVANCED_MIX_PRACTICE_FOCUS_NUMERIC_STEPS;
const PAN_TRACK_WIDTH_PX = 160;
const PAN_INNER_TRACK_WIDTH_PX = 134;
const APP_SETTINGS_STORAGE_KEY = 'apollo.settings';
const METRONOME_VOLUME_UNITY = 80;
const DEFAULT_PLAYER_PLAYBACK_PREFERENCES = {
  practicePanRange: 100,
  practiceFocusControl: PRACTICE_FOCUS_DEFAULT_INDEX,
  metronomeVolume: METRONOME_VOLUME_UNITY,
};

function clampMetronomeVolume(value, fallback = METRONOME_VOLUME_UNITY) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

function metronomeVolumeToScale(volume) {
  const clamped = clampMetronomeVolume(volume, 0);
  if (clamped <= 0) return 0;
  return clamped / METRONOME_VOLUME_UNITY;
}

function normalizePlayerPlaybackPreferences(settings = {}) {
  const practicePanRange = Number(
    settings.playerPracticePanRange ?? settings.practicePanRange
  );
  const practiceFocusControl = Number(
    settings.playerPracticeFocusControl ?? settings.practiceFocusControl
  );
  const metronomeVolume = Number(
    settings.playerMetronomeVolume ?? settings.metronomeVolume
  );
  const legacyMetronomeMuted = settings.playerMetronomeMuted === true || settings.metronomeMuted === true;
  return {
    practicePanRange: Number.isFinite(practicePanRange)
      ? Math.max(0, Math.min(200, Math.round(practicePanRange)))
      : DEFAULT_PLAYER_PLAYBACK_PREFERENCES.practicePanRange,
    practiceFocusControl: Number.isFinite(practiceFocusControl)
      ? Math.max(PRACTICE_FOCUS_MIN_INDEX, Math.min(PRACTICE_FOCUS_MAX_INDEX, Math.round(practiceFocusControl)))
      : DEFAULT_PLAYER_PLAYBACK_PREFERENCES.practiceFocusControl,
    metronomeVolume: Number.isFinite(metronomeVolume)
      ? clampMetronomeVolume(metronomeVolume)
      : (legacyMetronomeMuted ? 0 : DEFAULT_PLAYER_PLAYBACK_PREFERENCES.metronomeVolume),
  };
}

function hasPlayerLyrics(lyrics) {
  return Array.isArray(lyrics?.lines)
    && lyrics.lines.some((line) => String(line?.text ?? '').trim().length > 0);
}

function pickRandomQueueIndex(currentIndex, totalCount) {
  if (totalCount <= 1) return currentIndex;
  let candidate = currentIndex;
  let guard = 0;
  while (candidate === currentIndex && guard < 20) {
    candidate = Math.floor(Math.random() * totalCount);
    guard += 1;
  }
  if (candidate === currentIndex) {
    candidate = (currentIndex + 1) % totalCount;
  }
  return candidate;
}

function isNoopPlaylistDropSlot(fromIndex, slotIndex) {
  return slotIndex === fromIndex || slotIndex === fromIndex + 1;
}

function reorderPlaylistItems(items, fromIndex, slotIndex) {
  if (!Array.isArray(items) || fromIndex < 0 || fromIndex >= items.length) {
    return Array.isArray(items) ? items : [];
  }
  const nextItems = [...items];
  const [movedItem] = nextItems.splice(fromIndex, 1);
  if (!movedItem) return items;
  const adjustedIndex = slotIndex > fromIndex ? slotIndex - 1 : slotIndex;
  const targetIndex = Math.max(0, Math.min(nextItems.length, adjustedIndex));
  nextItems.splice(targetIndex, 0, movedItem);
  return nextItems.map((item, index) => ({
    ...item,
    orderIndex: index,
  }));
}

function getSnapshotMetronomeTracks(snapshot) {
  const tracks = snapshot?.tracks || [];
  if (!tracks.length) return [];
  const mix = getEffectiveTrackMix(snapshot);
  return tracks.filter((track) => (
    isMetronomeRole(track?.role)
    || mix.statesByTrackId.get(track.id)?.effectiveRole === TRACK_ROLE_METRONOME
  ));
}

function hasSnapshotMetronome(snapshot) {
  return getSnapshotMetronomeTracks(snapshot).length > 0;
}

function withSnapshotMetronomeMuted(snapshot, muted) {
  if (!snapshot || typeof snapshot !== 'object' || !hasSnapshotMetronome(snapshot)) {
    return snapshot;
  }
  return {
    ...snapshot,
    tracks: (snapshot.tracks || []).map((track) => (
      isMetronomeRole(track?.role)
        ? { ...track, muted: Boolean(muted) }
        : track
    )),
  };
}

function applyLiveMetronomeMix(snapshot, volume = METRONOME_VOLUME_UNITY) {
  const mix = getEffectiveTrackMix(snapshot);
  const scale = metronomeVolumeToScale(volume);
  getSnapshotMetronomeTracks(snapshot).forEach((track) => {
    const state = mix.statesByTrackId.get(track.id);
    const baseGain = state?.audible === true && Number.isFinite(state.effectiveGain)
      ? state.effectiveGain
      : 0;
    audioManager.updateTrackMix(
      track.id,
      baseGain * scale,
      Number.isFinite(state?.effectivePan) ? state.effectivePan : 0
    );
  });
}

function computeSliderValueFromClientX(clientX, rect, min, max, step) {
  const width = Number(rect?.width);
  if (!Number.isFinite(width) || width <= 0) return Number(min);
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / width));
  let next = Number(min) + ratio * (Number(max) - Number(min));
  const numericStep = Number(step || 1);
  if (numericStep >= 1) {
    next = Math.round(next / numericStep) * numericStep;
  } else if (numericStep > 0) {
    const factor = Math.round(1 / numericStep);
    next = Math.round(next * factor) / factor;
  }
  return Math.max(Number(min), Math.min(Number(max), next));
}

function buildDefaultMixName(projectLike, mixLabel) {
  const displayNum = formatMusicalNumberForDisplay(projectLike?.musicalNumber);
  return `${displayNum ? `${displayNum} - ` : ''}${projectLike?.name || projectLike?.projectName || 'Mix'}${mixLabel ? ` - ${mixLabel}` : ''}`;
}

function stripLeadingMusicalNumber(rawTitle, musicalNumber) {
  const title = String(rawTitle || '');
  const rawNum = musicalNumber ? String(musicalNumber).trim() : '';
  const displayNum = formatMusicalNumberForDisplay(rawNum);
  if (rawNum && title.startsWith(`${rawNum} - `)) {
    return title.slice(rawNum.length + 3);
  }
  if (displayNum && title.startsWith(`${displayNum} - `)) {
    return title.slice(displayNum.length + 3);
  }
  return title;
}

function buildMixCategoryOptions(snapshot) {
  const groupMixOptions = buildGroupMixOptions(snapshot);
  const partMixSections = buildPartMixSections(snapshot);
  return [
    {
      id: 'tutti',
      label: 'Tutti',
    },
    groupMixOptions.length > 1 ? {
      id: 'group',
      label: 'Group-mix',
    } : null,
    partMixSections.length ? {
      id: 'part',
      label: 'Part-mix',
    } : null,
    {
      id: 'advanced',
      label: 'Advanced mix',
    },
  ].filter(Boolean);
}

function getPlayerPlayOptions(playback = {}, extra = {}) {
  const base = playback || {};
  return {
    useProjectMasterVolume: true,
    liveMixableTrackIds: extra?.liveMixableTrackIds ?? base?.liveMixableTrackIds ?? null,
    playbackRate: extra?.playbackRate ?? base?.playbackRate ?? 1.0,
    ...base,
    ...extra,
  };
}


function formatCollectionTotalDuration(items = []) {
  const totalMs = (items || []).reduce((sum, item) => {
    const ms = Number(item?.durationMs ?? item?.mix?.durationMs ?? 0);
    return Number.isFinite(ms) && ms > 0 ? sum + ms : sum;
  }, 0);
  if (totalMs <= 0) return '';
  const totalMins = Math.round(totalMs / 60000);
  if (totalMins < 1) {
    return `${Math.max(1, Math.round(totalMs / 1000))} sec`;
  }
  return `${totalMins} min`;
}

function CreditsDialog({ state, onClose }) {
  if (!state) return null;
  const data = state.data || null;
  const renderArtists = (artists = []) => (
    <div className="flex flex-wrap gap-1.5">
      {artists.map((artist) => (
        <span
          key={`${artist.type}:${artist.id}`}
          className="rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-popover)] px-2.5 py-1 text-xs font-medium text-[var(--player-text-primary)]"
          title={artist.description || undefined}
        >
          {artist.name}
        </span>
      ))}
      {!artists.length ? <span className="text-sm text-[var(--player-text-muted)]">-</span> : null}
    </div>
  );
  const renderCategory = (title, rows = []) => (
    <section className="space-y-2">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">{title}</h3>
      {!rows.length ? (
        <div className="text-sm text-[var(--player-text-muted)]">No credits.</div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div
              key={`${title}:${row.roleKey || row.partName}`}
              className="grid gap-2 rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-3.5 py-2.5 sm:grid-cols-[150px,1fr]"
            >
              <div className="text-sm font-medium text-[var(--player-text-secondary)]">{row.roleLabel || row.partName}</div>
              {renderArtists(row.artists)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
  const renderPerformerRow = (row, nested = false) => {
    const artist = row.artist || row.artists?.[0] || null;
    const contributionLabel = row.contributionLabel || row.contributionNames?.join(' · ') || row.roleLabel || row.partName || '';
    return (
      <div
        key={`${nested ? 'member' : 'performer'}:${artist?.type || 'unknown'}:${artist?.id || contributionLabel}`}
        className={`${nested ? 'ml-5 border-l border-[var(--player-border-default)] pl-4' : 'rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-3.5 py-2.5'}`}
      >
        <div className="text-sm font-semibold text-[var(--player-text-primary)]" title={artist?.description || undefined}>
          {artist?.name || '-'}
        </div>
        {contributionLabel ? (
          <div className="mt-0.5 text-xs text-[var(--player-text-secondary)]">{contributionLabel}</div>
        ) : null}
        {row.members?.length ? (
          <div className="mt-2 space-y-2">
            {row.members.map((member) => renderPerformerRow(member, true))}
          </div>
        ) : null}
      </div>
    );
  };
  const renderPerformers = (rows = []) => (
    <section className="space-y-2">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">Performers</h3>
      {!rows.length ? (
        <div className="text-sm text-[var(--player-text-muted)]">No credits.</div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => renderPerformerRow(row))}
        </div>
      )}
    </section>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[var(--player-bg-scrim)] backdrop-blur-sm px-4">
      <button type="button" className="absolute inset-0 cursor-default" onClick={onClose} aria-label="Close credits" />
      <div className="relative max-h-[86dvh] w-full max-w-3xl overflow-hidden rounded-2xl border border-[var(--player-border-default)] bg-[var(--player-bg-surface)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-popover)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--player-border-subtle)] px-6 py-4">
          <div>
            <div className="text-lg font-bold tracking-tight">Credits</div>
            <div className="text-sm text-[var(--player-text-secondary)]">{state.title || data?.project?.name || 'Musical number'}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
          >
            Close
          </button>
        </div>
        <div className="max-h-[calc(86dvh-76px)] overflow-y-auto overflow-x-hidden px-6 py-5">
          {state.status === 'loading' ? (
            <div className="py-12 text-center text-sm text-[var(--player-text-secondary)]">Loading credits...</div>
          ) : state.error ? (
            <div className="rounded-xl border border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] px-3.5 py-2.5 text-sm text-[var(--player-danger)]">{state.error}</div>
          ) : (
            <div className="space-y-5">
              {data?.show ? (
                <section className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-4 py-3.5">
                  <div className="text-sm font-bold text-[var(--player-text-primary)]">{data.show.name}</div>
                  {data.show.description ? (
                    <p className="mt-2 text-sm leading-6 text-[var(--player-text-secondary)]">{data.show.description}</p>
                  ) : null}
                  {data.show.producers?.length ? (
                    <div className="mt-3 grid gap-2 sm:grid-cols-[110px,1fr]">
                      <div className="text-sm font-medium text-[var(--player-text-muted)]">Producer</div>
                      {renderArtists(data.show.producers)}
                    </div>
                  ) : null}
                </section>
              ) : null}
              {renderCategory('Artist', data?.credits?.artist || [])}
              {renderCategory('Composition & Lyrics', data?.credits?.compositionLyrics || [])}
              {renderCategory('Production & Engineering', data?.credits?.productionEngineering || [])}
              {renderPerformers(data?.credits?.performers || [])}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function buildGroupMixOptions(snapshot) {
  const options = [];
  if (listPresetVariants(snapshot, EXPORT_PRESETS.INSTRUMENT_PARTS).length) {
    options.push({
      value: 'instruments',
      label: 'Instruments',
      onlyPresetId: EXPORT_PRESETS.INSTRUMENTAL,
      omittedPresetId: EXPORT_PRESETS.ACAPELLA,
    });
  }
  if (listPresetVariants(snapshot, EXPORT_PRESETS.LEAD_PARTS).length) {
    options.push({
      value: 'leads',
      label: 'Leads',
      onlyPresetId: EXPORT_PRESETS.LEAD_ONLY,
      omittedPresetId: EXPORT_PRESETS.NO_LEAD,
    });
  }
  if (listPresetVariants(snapshot, EXPORT_PRESETS.CHOIR_PARTS).length) {
    options.push({
      value: 'choirs',
      label: 'Choirs',
      onlyPresetId: EXPORT_PRESETS.CHOIR_ONLY,
      omittedPresetId: EXPORT_PRESETS.NO_CHOIR,
    });
  }
  return options;
}

function buildPartMixSections(snapshot) {
  const instrumentParts = listPresetVariants(snapshot, EXPORT_PRESETS.INSTRUMENT_PARTS);
  const leadParts = listPresetVariants(snapshot, EXPORT_PRESETS.LEAD_PARTS);
  const choirParts = listPresetVariants(snapshot, EXPORT_PRESETS.CHOIR_PARTS);
  const sections = [];

  if (instrumentParts.length) {
    sections.push({
      label: 'Instruments',
      options: instrumentParts.map((variant) => ({
        value: `${EXPORT_PRESETS.INSTRUMENT_PARTS}:${variant.key}`,
        label: variant.label,
        presetId: EXPORT_PRESETS.INSTRUMENT_PARTS,
        presetVariantKey: variant.key,
      })),
    });
  }
  if (leadParts.length) {
    sections.push({
      label: 'Leads',
      options: leadParts.map((variant) => ({
        value: `${EXPORT_PRESETS.LEAD_PARTS}:${variant.key}`,
        label: variant.label,
        presetId: EXPORT_PRESETS.LEAD_PARTS,
        presetVariantKey: variant.key,
      })),
    });
  }
  if (choirParts.length) {
    sections.push({
      label: 'Choirs',
      options: choirParts.map((variant) => ({
        value: `${EXPORT_PRESETS.CHOIR_PARTS}:${variant.key}`,
        label: variant.label,
        presetId: EXPORT_PRESETS.CHOIR_PARTS,
        presetVariantKey: variant.key,
      })),
    });
  }

  return sections;
}

function resolveGroupMixSelection(groupMixOptions, selectedGroupIds) {
  const normalizedSelection = Array.isArray(selectedGroupIds)
    ? selectedGroupIds.filter(Boolean)
    : [];
  if (!normalizedSelection.length) return null;

  if (normalizedSelection.length === 1) {
    const selectedGroup = groupMixOptions.find((option) => option.value === normalizedSelection[0]);
    if (!selectedGroup) return null;
    return {
      presetId: selectedGroup.onlyPresetId,
      mixLabel: selectedGroup.label,
    };
  }

  if (normalizedSelection.length === 2 && groupMixOptions.length === 3) {
    const selectedSet = new Set(normalizedSelection);
    const omittedGroup = groupMixOptions.find((option) => !selectedSet.has(option.value));
    const selectedLabels = groupMixOptions
      .filter((option) => selectedSet.has(option.value))
      .map((option) => option.label);
    if (!omittedGroup || selectedLabels.length !== 2) return null;
    return {
      presetId: omittedGroup.omittedPresetId,
      mixLabel: selectedLabels.join(' + '),
    };
  }

  return null;
}

const PLAYER_TRACK_TABLE_GRID = 'grid-cols-[56px_minmax(0,1fr)_64px_34px]';

function PlayerDashboard({
  session,
  onLogout,
  onSwitchToDawDashboard,
  onOpenDawProject = null,
  onOpenAdvancedMix = null,
  onOpenAdmin = null,
  onOpenProfile = null,
}) {
  const inRouter = useInRouterContext();
  const location = inRouter ? useLocation() : { key: 'default', pathname: '/player', search: '' };
  const navigate = inRouter ? useNavigate() : null;
  const navigationType = inRouter ? useNavigationType() : 'POP';
  const [routerSearchParams, setRouterSearchParams] = inRouter ? useSearchParams() : [null, null];
  const routeParams = inRouter ? useParams() : {};

  const pathname = inRouter ? location.pathname : '/player';
  const showMatch = pathname.match(/^\/player\/shows\/([^/?#]+)/);
  const playlistMatch = pathname.match(/^\/player\/playlists\/([^/?#]+)/);
  const folderMatch = pathname.match(/^\/player\/folders\/([^/?#]+)/);

  const routeShowId = routeParams.showId || (showMatch ? decodeURIComponent(showMatch[1]) : null);
  const routePlaylistId = routeParams.playlistId || (playlistMatch ? decodeURIComponent(playlistMatch[1]) : null);
  const routeFolderId = routeParams.folderId || (folderMatch ? decodeURIComponent(folderMatch[1]) : null);
  const isSearchRoute = inRouter && pathname.startsWith('/player/search');
  const isExactPlayerRoot = inRouter && (pathname === '/player' || pathname === '/player/');
  const isMobile = useIsMobile();
  const isStandalone = useIsStandalone();
  const { canGoBack, canGoForward } = usePlayerNavHistory({
    inRouter,
    locationKey: location.key,
    navType: navigationType,
  });

  const [libraryWidthChanging, setLibraryWidthChanging] = useState(false);
  const [controlsWidthChanging, setControlsWidthChanging] = useState(false);
  const [suppressMainScrollbar, setSuppressMainScrollbar] = useState(false);
  const mainScrollbarSettleTimerRef = useRef(null);

  useEffect(() => {
    if (libraryWidthChanging || controlsWidthChanging) {
      if (mainScrollbarSettleTimerRef.current) {
        clearTimeout(mainScrollbarSettleTimerRef.current);
        mainScrollbarSettleTimerRef.current = null;
      }
      setSuppressMainScrollbar(true);
      return undefined;
    }
    mainScrollbarSettleTimerRef.current = setTimeout(() => {
      mainScrollbarSettleTimerRef.current = null;
      setSuppressMainScrollbar(false);
    }, 180);
    return () => {
      if (mainScrollbarSettleTimerRef.current) {
        clearTimeout(mainScrollbarSettleTimerRef.current);
        mainScrollbarSettleTimerRef.current = null;
      }
    };
  }, [libraryWidthChanging, controlsWidthChanging]);

  const [loading, setLoading] = useState(() => Boolean(session));
  const [hasLoadedPlayerData, setHasLoadedPlayerData] = useState(() => !session);
  const [error, setErrorState] = useState('');
  const setError = useCallback((nextError) => {
    const text = String(nextError || '').trim();
    setErrorState(text);
    if (text) {
      notifyError(text, '', { id: 'player-dashboard-error' });
    } else {
      dismissNotification('player-dashboard-error');
    }
  }, []);
  const [folders, setFolders] = useState([]);
  const [myMixes, setMyMixes] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [playlistItemsByPlaylistId, setPlaylistItemsByPlaylistId] = useState({});
  const [tuttiMixes, setTuttiMixes] = useState([]);
  const [globalMixes, setGlobalMixes] = useState([]);

  const [selectedFolderId, setSelectedFolderId] = useState(() => (inRouter && routeFolderId ? routeFolderId : null));
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(() => (inRouter && routePlaylistId ? routePlaylistId : null));
  const [activeCollectionType, setActiveCollectionType] = useState(() => (
    inRouter && routePlaylistId
      ? PLAYER_COLLECTION_TYPES.PLAYLIST
      : (inRouter && routeFolderId ? PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES : PLAYER_COLLECTION_TYPES.TUTTI)
  ));
  const [activeCollectionId, setActiveCollectionId] = useState(() => (
    inRouter && routePlaylistId
      ? routePlaylistId
      : (inRouter && routeFolderId
          ? routeFolderId
          : (inRouter && routeShowId ? `show:${routeShowId}` : 'tutti'))
  ));
  const [highlightedRow, setHighlightedRow] = useState(null);
  const [playbackCollectionType, setPlaybackCollectionType] = useState(null);
  const [playbackCollectionId, setPlaybackCollectionId] = useState(null);
  const [playbackIndex, setPlaybackIndex] = useState(-1);
  const [currentPlaybackItem, setCurrentPlaybackItem] = useState(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [volume, setVolume] = useState(80);
  const [shuffleEnabled, setShuffleEnabled] = useState(false);
  const [loopMode, setLoopMode] = useState(PLAYER_LOOP_MODES.OFF);
  const [currentPlaybackLyrics, setCurrentPlaybackLyrics] = useState(null);
  const [practicePanRange, setPracticePanRange] = useState(DEFAULT_PLAYER_PLAYBACK_PREFERENCES.practicePanRange);
  const [practiceFocusControl, setPracticeFocusControl] = useState(DEFAULT_PLAYER_PLAYBACK_PREFERENCES.practiceFocusControl);
  const [hasRealtimeMetronome, setHasRealtimeMetronome] = useState(false);
  const [hasRealtimeHighlightedTracks, setHasRealtimeHighlightedTracks] = useState(null);
  const [metronomeVolume, setMetronomeVolume] = useState(DEFAULT_PLAYER_PLAYBACK_PREFERENCES.metronomeVolume);
  const [playbackSpeed, setPlaybackSpeed] = useState(() => {
    const saved = readControlsSidebarSettings();
    return saved?.playbackSpeed || 1;
  });
  const playbackSpeedRef = useRef(playbackSpeed);

  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
    writeControlsSidebarSettings({ playbackSpeed });
  }, [playbackSpeed]);

  const [playbackTranspose, setPlaybackTranspose] = useState(() => {
    const saved = readControlsSidebarSettings();
    return Number.isFinite(Number(saved?.playbackTranspose)) ? Number(saved.playbackTranspose) : 0;
  });
  const playbackTransposeRef = useRef(playbackTranspose);

  const lastNonZeroTransposeRef = useRef(
    (() => {
      const saved = readControlsSidebarSettings();
      const storedLast = Number(saved?.lastPlaybackTranspose);
      if (Number.isFinite(storedLast) && Math.abs(storedLast) > 1e-4) {
        return storedLast;
      }
      const current = Number(saved?.playbackTranspose);
      if (Number.isFinite(current) && Math.abs(current) > 1e-4) {
        return current;
      }
      return 1;
    })()
  );

  useEffect(() => {
    playbackTransposeRef.current = playbackTranspose;
    writeControlsSidebarSettings({ playbackTranspose });
  }, [playbackTranspose]);

  useEffect(() => {
    void audioManager.setTransposeSemitones(playbackTranspose);
  }, [playbackTranspose]);

  const handleToggleTranspose = useCallback(() => {
    if (isRendering) return 0;
    const current = Number(playbackTransposeRef.current) || 0;
    let nextValue;
    if (Math.abs(current) > 1e-4) {
      lastNonZeroTransposeRef.current = current;
      writeControlsSidebarSettings({ lastPlaybackTranspose: current });
      nextValue = 0;
    } else {
      const stored = Number(lastNonZeroTransposeRef.current);
      nextValue = Number.isFinite(stored) && Math.abs(stored) > 1e-4 ? stored : 1;
    }
    playbackTransposeRef.current = nextValue;
    setPlaybackTranspose(nextValue);
    void audioManager.setTransposeSemitones(nextValue);
    return nextValue;
  }, [isRendering]);


  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mainPanelView, setMainPanelView] = useState('library');
  const effectiveMainPanelView = mainPanelView === 'settings'
    ? 'settings'
    : (inRouter ? (isSearchRoute ? 'search' : 'library') : mainPanelView);
  const [lyricsViewOpen, setLyricsViewOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(() => (
    inRouter && isSearchRoute ? (routerSearchParams?.get('q') || '') : ''
  ));
  const [searchType, setSearchType] = useState(() => (
    inRouter && isSearchRoute ? (routerSearchParams?.get('type') || PLAYER_SEARCH_TYPES.ALL) : PLAYER_SEARCH_TYPES.ALL
  ));
  const [searchCredits, setSearchCredits] = useState([]);

  const searchDebounceTimerRef = useRef(null);
  const lastSyncedSearchQueryRef = useRef(
    inRouter && isSearchRoute ? (routerSearchParams?.get('q') ?? '') : ''
  );
  const lastSyncedSearchTypeRef = useRef(
    inRouter && isSearchRoute ? (routerSearchParams?.get('type') || PLAYER_SEARCH_TYPES.ALL) : PLAYER_SEARCH_TYPES.ALL
  );
  const searchTypeRef = useRef(searchType);
  searchTypeRef.current = searchType;
  const searchDraftRef = useRef(searchDraft);
  searchDraftRef.current = searchDraft;

  useEffect(() => {
    return () => {
      if (searchDebounceTimerRef.current) {
        clearTimeout(searchDebounceTimerRef.current);
      }
    };
  }, []);
  const [searchCreditsLoading, setSearchCreditsLoading] = useState(false);
  const [focusedSearchCreditId, setFocusedSearchCreditId] = useState(null);
  const [libraryScopeFolderId, setLibraryScopeFolderId] = useState(() => (inRouter && routeFolderId ? routeFolderId : null));
  const [libraryContextMenu, setLibraryContextMenu] = useState(null);
  const [activeLibrarySubmenu, setActiveLibrarySubmenu] = useState(null);
  const [projectContextMenu, setProjectContextMenu] = useState(null);
  const [playerSettingsTab, setPlayerSettingsTab] = useState('playback');
  const [creditsDialog, setCreditsDialog] = useState(null);
  const [sliderDragTooltip, setSliderDragTooltip] = useState(null);
  const [sliderEditTooltip, setSliderEditTooltip] = useState(null);
  const [mixDialog, setMixDialog] = useState(null);
  const [playlistDragState, setPlaylistDragState] = useState(null);
  const [playlistReorderPendingId, setPlaylistReorderPendingId] = useState(null);
  const showNoAccessMessage = Boolean(session?.accessSummary?.showNoAccessMessage);
  const noAccessMessage = getNoAccessMessage(
    session?.accessSummary,
    SHOW_SETTINGS_MODES.PLAYER
  );

  const playbackQueueRef = useRef([]);
  const playbackIndexRef = useRef(-1);
  const playbackCollectionRef = useRef({ type: null, id: null });
  const currentPlaybackItemRef = useRef(null);
  const restoredLastPlayedScopeRef = useRef('');
  const lastPersistedAtRef = useRef(0);
  const flushLastPlayedRef = useRef(null);
  const loopModeRef = useRef(loopMode);
  const shuffleEnabledRef = useRef(shuffleEnabled);
  const realtimePlaybackRef = useRef({
    project: null,
    item: null,
    durationMs: 0,
  });
  const realtimeEndInFlightRef = useRef(false);
  const lastNonZeroVolumeRef = useRef(80);
  const lastNonZeroMetronomeVolumeRef = useRef(METRONOME_VOLUME_UNITY);
  const lastNumericPracticeFocusIndexRef = useRef(PRACTICE_FOCUS_DEFAULT_INDEX);
  const playPlaybackQueueIndexRef = useRef(null);
  const hasHydratedPlayerPlaybackPreferencesRef = useRef(false);
  const profileMenuRef = useRef(null);
  const libraryContextMenuRef = useRef(null);
  const projectContextMenuRef = useRef(null);
  const sliderDragRef = useRef(null);
  const lastSliderTapRef = useRef(null);
  const pendingDoubleClickRevertRef = useRef(null);
  const timelineScrubRef = useRef({
    active: false,
    gestureId: 0,
    lastAudioSeekMs: null,
    lastUserSec: null,
  });
  const isPlayingRef = useRef(false);
  const durationSecRef = useRef(0);
  const currentTimeSecRef = useRef(0);
  const volumeRef = useRef(80);
  const playGenerationRef = useRef(0);
  const projectSnapshotCacheRef = useRef(new Map());
  const searchCreditsLoadedRef = useRef(false);
  const {
    audioInputs,
    audioOutputs,
    audioSettings,
    outputChannelCount,
    playbackPanLawDb,
    refreshAudioDevices,
    setAudioSettings,
  } = usePlaybackDeviceSettings({
    errorPrefix: 'player-dashboard',
  });
  useAudioDeviceAutoPause((timeMs) => {
    const sec = (Number(timeMs) || 0) / 1000;
    currentTimeSecRef.current = sec;
    setCurrentTimeSec(sec);
    isPlayingRef.current = false;
    setIsPlaying(false);
    setMediaSessionPlaybackState(false, sec);
  });

  useEffect(() => {
    if (sliderDragRef.current?.kind === 'speed') return;
    const current = realtimePlaybackRef.current;
    void audioManager.setPlaybackRate(playbackSpeed, current?.project);
  }, [playbackSpeed]);

  const lastAppliedPlaybackSpeedSettingsRef = useRef('');

  useEffect(() => {
    if (!audioSettings?.playbackSpeedSettings) return;
    const serialized = JSON.stringify(audioSettings.playbackSpeedSettings);
    if (serialized === lastAppliedPlaybackSpeedSettingsRef.current) return;
    lastAppliedPlaybackSpeedSettingsRef.current = serialized;
    audioManager.setPlaybackSpeedSettings(audioSettings.playbackSpeedSettings);
  }, [audioSettings?.playbackSpeedSettings]);

  const monoOutputActive = audioSettings.forceMonoOutput === true || outputChannelCount <= 1;
  const showNoAccessBanner = (
    showNoAccessMessage
    && !loading
    && !error
    && folders.length === 0
    && myMixes.length === 0
    && playlists.length === 0
    && tuttiMixes.length === 0
    && globalMixes.length === 0
  );

  const applyPlaybackOutputConfig = useCallback(async () => {
    await audioManager.setPlaybackOutputConfig({
      outputDeviceId: audioSettings.outputDeviceId,
      outputChannelCount,
      forceMonoOutput: audioSettings.forceMonoOutput,
      panLawDb: playbackPanLawDb,
    });
  }, [
    audioSettings.forceMonoOutput,
    audioSettings.outputDeviceId,
    outputChannelCount,
    playbackPanLawDb,
  ]);

  const playerDataRequestRef = useRef(0);
  const refreshPlayerData = useCallback(async () => {
    if (!session) {
      setLoading(false);
      setHasLoadedPlayerData(true);
      return;
    }
    const requestId = ++playerDataRequestRef.current;
    setLoading(true);
    setError('');
    try {
      const [myDevice, tutti, global] = await Promise.all([
        fetchPlayerMyDevice(session),
        fetchPlayerTuttiMixes(session),
        fetchPlayerGlobalMixes(session),
      ]);
      if (playerDataRequestRef.current !== requestId || isPageUnloading()) return;
      setFolders(myDevice.folders || []);
      setMyMixes(myDevice.mixes || []);
      setPlaylists(myDevice.playlists || []);
      setPlaylistItemsByPlaylistId(myDevice.playlistItemsByPlaylistId || {});
      setTuttiMixes(tutti || []);
      setGlobalMixes(global || []);
      searchCreditsLoadedRef.current = false;
      setHasLoadedPlayerData(true);
    } catch (loadError) {
      if (playerDataRequestRef.current !== requestId || isPageUnloading()) return;
      setError(loadError.message || 'Failed to load player library');
    } finally {
      if (playerDataRequestRef.current === requestId && !isPageUnloading()) {
        setLoading(false);
      }
    }
  }, [session, setError]);

  useEffect(() => {
    refreshPlayerData();
  }, [refreshPlayerData]);

  const searchCreditsInFlightRef = useRef(false);
  const ensureSearchCredits = useCallback(async () => {
    if (!session || searchCreditsLoadedRef.current || searchCreditsInFlightRef.current) return;
    searchCreditsInFlightRef.current = true;
    setSearchCreditsLoading(true);
    try {
      const credits = await fetchPlayerSearchCredits(session);
      if (isPageUnloading()) return;
      setSearchCredits(credits);
      searchCreditsLoadedRef.current = true;
    } catch (creditsError) {
      if (isPageUnloading()) return;
      setSearchCredits([]);
      console.error('Failed to load searchable credits', creditsError);
    } finally {
      searchCreditsInFlightRef.current = false;
      if (!isPageUnloading()) {
        setSearchCreditsLoading(false);
      }
    }
  }, [session]);

  useEffect(() => {
    if (isSearchRoute && hasLoadedPlayerData && session) {
      void ensureSearchCredits();
    }
  }, [ensureSearchCredits, hasLoadedPlayerData, isSearchRoute, session]);

  useEffect(() => {
    if (!mixDialog) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && mixDialog.status !== 'saving') {
        setMixDialog(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mixDialog]);

  useEffect(() => {
    if (mainPanelView !== 'settings') return;
    refreshAudioDevices();
  }, [mainPanelView, refreshAudioDevices]);

  const getPracticeFocusStep = useCallback(
    (index) => PRACTICE_FOCUS_STEPS[Math.max(PRACTICE_FOCUS_MIN_INDEX, Math.min(PRACTICE_FOCUS_MAX_INDEX, Math.round(Number(index) || 0)))],
    []
  );

  const getPracticeFocusSliderPosition = useCallback(
    (index) => PRACTICE_FOCUS_SLIDER_POSITIONS[
      Math.max(PRACTICE_FOCUS_MIN_INDEX, Math.min(PRACTICE_FOCUS_MAX_INDEX, Math.round(Number(index) || 0)))
    ],
    []
  );

  const resolvePracticeFocusIndexFromSlider = useCallback((sliderValue) => {
    const numeric = Number(sliderValue);
    if (!Number.isFinite(numeric)) return PRACTICE_FOCUS_DEFAULT_INDEX;
    let nearestIndex = 0;
    let nearestDistance = Math.abs(numeric - PRACTICE_FOCUS_SLIDER_POSITIONS[0]);
    PRACTICE_FOCUS_SLIDER_POSITIONS.forEach((position, index) => {
      const distance = Math.abs(numeric - position);
      if (distance < nearestDistance) {
        nearestIndex = index;
        nearestDistance = distance;
      }
    });
    return nearestIndex;
  }, []);

  const resolvePracticeFocusDb = useCallback((index) => {
    const step = getPracticeFocusStep(index);
    return typeof step === 'number' ? step : 0;
  }, [getPracticeFocusStep]);

  const applySliderDragValue = useCallback((kind, next) => {
    if (kind === 'master') {
      setVolume(next);
    } else if (kind === 'metronome') {
      setMetronomeVolume(next);
    } else if (kind === 'focus') {
      const nextFocusIndex = resolvePracticeFocusIndexFromSlider(next);
      setPracticeFocusControl(nextFocusIndex);
      return nextFocusIndex;
    } else if (kind === 'pan') {
      setPracticePanRange(next);
    } else if (kind === 'speed') {
      setPlaybackSpeed(next);
      const current = realtimePlaybackRef.current;
      void audioManager.setPlaybackRate(next, current?.project, { smooth: true });
    } else if (kind === 'transpose') {
      setPlaybackTranspose(next);
      void audioManager.setTransposeSemitones(next);
    }
    return next;
  }, [resolvePracticeFocusIndexFromSlider]);

  const resolvePracticePlaybackMode = useCallback((presetId) => {
    const step = getPracticeFocusStep(practiceFocusControl);
    if (step === 'omitted') return PRACTICE_REALTIME_MODES.OMITTED;
    if (step === 'solo') return PRACTICE_REALTIME_MODES.SOLO;
    return isPracticeOmittedPresetId(presetId)
      ? PRACTICE_REALTIME_MODES.OMITTED
      : PRACTICE_REALTIME_MODES.NORMAL;
  }, [getPracticeFocusStep, practiceFocusControl]);

  const applyRealtimePracticeSettings = useCallback((snapshot, item) => {
    if (!snapshot || !item || !isPracticePresetId(item.presetId)) return false;
    const focusDb = resolvePracticeFocusDb(practiceFocusControl);
    const mixState = resolvePracticeRealtimeTrackMix(
      snapshot,
      item.presetId,
      item.presetVariantKey,
      {
        transformedPanRange: practicePanRange,
        practiceFocusDiffDb: focusDb,
      },
      resolvePracticePlaybackMode(item.presetId)
    );
    if (!mixState?.trackMixByTrackId) return false;
    Object.entries(mixState.trackMixByTrackId).forEach(([trackId, trackMix]) => {
      audioManager.updateTrackMix(trackId, trackMix.gain, trackMix.pan);
    });
    return true;
  }, [practiceFocusControl, practicePanRange, resolvePracticeFocusDb, resolvePracticePlaybackMode]);

  const applyRealtimeAdvancedMixSettings = useCallback((snapshot, item) => {
    if (!snapshot || !item || !isAdvancedMixPreset(item.presetId)) return false;
    const advancedState = normalizeAdvancedMixState(item.advancedMix || {});
    const mixState = resolveAdvancedMixRealtimeTrackMix(
      snapshot,
      advancedState.focus,
      {
        practicePanRange,
        practiceFocusControl,
      }
    );
    if (!mixState?.trackMixByTrackId) return false;
    Object.entries(mixState.trackMixByTrackId).forEach(([trackId, trackMix]) => {
      audioManager.updateTrackMix(trackId, trackMix.gain, trackMix.pan);
    });
    return true;
  }, [practiceFocusControl, practicePanRange]);

  const applyRealtimeGroupMixSettings = useCallback((snapshot, item, controlOverrides = null) => {
    if (!snapshot || !item || !isGroupMixPresetId(item.presetId)) return false;
    const editableSource = createEditableMixSource(snapshot, item);
    const mixState = resolveAdvancedMixRealtimeTrackMix(
      editableSource.snapshot || snapshot,
      editableSource.focus,
      {
        practicePanRange,
        practiceFocusControl,
        ...(controlOverrides || {}),
      }
    );
    if (!mixState?.trackMixByTrackId) return false;
    Object.entries(mixState.trackMixByTrackId).forEach(([trackId, trackMix]) => {
      audioManager.updateTrackMix(trackId, trackMix.gain, trackMix.pan);
    });
    return true;
  }, [practiceFocusControl, practicePanRange]);

  const applyRealtimeMixSettings = useCallback((snapshot, item, controlOverrides = null) => (
    applyRealtimePracticeSettings(snapshot, item)
      || applyRealtimeAdvancedMixSettings(snapshot, item)
      || applyRealtimeGroupMixSettings(snapshot, item, controlOverrides)
  ), [applyRealtimeAdvancedMixSettings, applyRealtimeGroupMixSettings, applyRealtimePracticeSettings]);

  const applyPlaybackMixSettings = useCallback((snapshot, item, controlOverrides = null) => {
    applyRealtimeMixSettings(snapshot, item, controlOverrides);
    if (hasSnapshotMetronome(snapshot)) {
      applyLiveMetronomeMix(snapshot, metronomeVolume);
    }
  }, [applyRealtimeMixSettings, metronomeVolume]);

  const persistLastPlayed = useCallback((itemOverride = null, options = {}) => {
    const item = itemOverride ?? currentPlaybackItemRef.current;
    if (!item || !session) return;
    const collectionType = options.collectionType ?? playbackCollectionRef.current.type ?? item.collectionType ?? null;
    const collectionId = options.collectionId ?? playbackCollectionRef.current.id ?? item.collectionId ?? null;
    const positionSec = options.positionSec !== undefined
      ? Number(options.positionSec)
      : (
          isPlayingRef.current
            ? Math.max(0, Number(audioManager.getCurrentTime() || 0) / 1000)
            : Number(currentTimeSecRef.current || 0)
        );
    const durationSecValue = options.durationSec !== undefined
      ? Number(options.durationSec)
      : Number(durationSecRef.current || 0);
    writeLastPlayedState(session, {
      item,
      collectionType,
      collectionId,
      positionSec,
      durationSec: durationSecValue,
    });
    lastPersistedAtRef.current = Date.now();
  }, [session]);

  useEffect(() => {
    flushLastPlayedRef.current = () => {
      persistLastPlayed();
    };
  }, [persistLastPlayed]);

  useEffect(() => {
    const handleFlush = () => {
      flushLastPlayedRef.current?.();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleFlush();
      }
    };
    window.addEventListener('beforeunload', handleFlush);
    window.addEventListener('pagehide', handleFlush);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleFlush);
      window.removeEventListener('pagehide', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handlePlaybackEnded = useCallback(async () => {
    const queue = playbackQueueRef.current || [];
    const currentIdx = playbackIndexRef.current;
    const mode = loopModeRef.current;
    const shuffle = shuffleEnabledRef.current;
    if (!queue.length || currentIdx < 0) {
      setIsPlaying(false);
      return;
    }

    if (mode === PLAYER_LOOP_MODES.ONE) {
      if (typeof playPlaybackQueueIndexRef.current === 'function') {
        await playPlaybackQueueIndexRef.current(currentIdx);
      }
      return;
    }

    if (shuffle && queue.length > 1) {
      const randomIndex = pickRandomQueueIndex(currentIdx, queue.length);
      if (typeof playPlaybackQueueIndexRef.current === 'function') {
        await playPlaybackQueueIndexRef.current(randomIndex);
      }
      return;
    }

    let nextIndex = currentIdx + 1;
    if (nextIndex >= queue.length) {
      if (mode === PLAYER_LOOP_MODES.ALL) {
        nextIndex = 0;
      } else {
        setIsPlaying(false);
        isPlayingRef.current = false;
        setMediaSessionPlaybackState(false);
        persistLastPlayed(undefined, { positionSec: durationSecRef.current });
        return;
      }
    }

    if (typeof playPlaybackQueueIndexRef.current === 'function') {
      await playPlaybackQueueIndexRef.current(nextIndex);
    }
  }, [persistLastPlayed]);

  useEffect(() => {
    return () => {
      flushLastPlayedRef.current?.();
      audioManager.stop();
      realtimePlaybackRef.current = { project: null, item: null, durationMs: 0 };
    };
  }, []);

  useEffect(() => {
    // Player output must use the same project/master curve and pan-law
    // headroom as DAW playback. The player slider is a separate local output
    // level, applied on top of the project mix master.
    audioManager.setMasterVolumeCurve('legacy');
    audioManager.setMasterHeadroomEnabled(true);
    // Keep Player mode on Chromium's native C++ audio callback thread at 1.0x
    // and skip unused waveform extraction while in Player mode.
    audioManager.setStretchPreload?.(false);
    audioManager.setWaveformTrackingEnabled?.(false);
    return () => {
      setLocalPcmPersistPaused(false);
      audioManager.setStretchPreload?.(true);
      audioManager.setWaveformTrackingEnabled?.(true);
      audioManager.setOutputVolume(100);
      audioManager.setMasterHeadroomEnabled(true);
      audioManager.setMasterVolumeCurve('legacy');
    };
  }, []);

  useEffect(() => {
    setLocalPcmPersistPaused(Boolean(isPlaying));
  }, [isPlaying]);

  useEffect(() => {
    if (typeof audioManager.subscribePlaybackStarted !== 'function') return undefined;
    return audioManager.subscribePlaybackStarted((event) => {
      if (event?.reason !== 'recreate') return;
      const current = realtimePlaybackRef.current;
      if (!current?.project || !current?.item) return;
      try {
        applyPlaybackMixSettings(current.project, current.item);
      } catch (recreateMixError) {
        console.warn('[PlayerDashboard] Failed to re-apply mix after AudioContext recreate:', recreateMixError);
      }
    });
  }, [applyPlaybackMixSettings]);

  useEffect(() => {
    void applyPlaybackOutputConfig();
  }, [applyPlaybackOutputConfig]);

  const effectiveOutputVolume = isMobile ? 100 : Math.max(0, Math.min(100, volume));

  useEffect(() => {
    audioManager.setOutputVolume(effectiveOutputVolume);
  }, [effectiveOutputVolume]);

  useEffect(() => {
    const saved = localStorage.getItem(APP_SETTINGS_STORAGE_KEY);
    if (!saved) {
      hasHydratedPlayerPlaybackPreferencesRef.current = true;
      return;
    }

    try {
      const parsed = JSON.parse(saved);
      const normalized = normalizePlayerPlaybackPreferences(parsed);
      setPracticePanRange(normalized.practicePanRange);
      setPracticeFocusControl(normalized.practiceFocusControl);
      const hydratedFocusStep = PRACTICE_FOCUS_STEPS[
        Math.max(PRACTICE_FOCUS_MIN_INDEX, Math.min(PRACTICE_FOCUS_MAX_INDEX, normalized.practiceFocusControl))
      ];
      if (typeof hydratedFocusStep === 'number') {
        lastNumericPracticeFocusIndexRef.current = normalized.practiceFocusControl;
      }
      setMetronomeVolume(normalized.metronomeVolume);
    } catch (error) {
      reportUserError(
        'Failed to read player playback preferences from local storage. Defaults will be used.',
        error,
        { onceKey: 'player-dashboard:playback-preferences-parse' }
      );
    } finally {
      hasHydratedPlayerPlaybackPreferencesRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!hasHydratedPlayerPlaybackPreferencesRef.current) return;

    let existing = {};
    try {
      existing = JSON.parse(localStorage.getItem(APP_SETTINGS_STORAGE_KEY) || '{}');
    } catch (error) {
      reportUserError(
        'Failed to parse existing player playback preferences from local storage. They will be replaced.',
        error,
        { onceKey: 'player-dashboard:playback-preferences-merge-parse' }
      );
      existing = {};
    }

    const normalized = normalizePlayerPlaybackPreferences({
      playerPracticePanRange: practicePanRange,
      playerPracticeFocusControl: practiceFocusControl,
      playerMetronomeVolume: metronomeVolume,
    });

    localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify({
      ...existing,
      playerPracticePanRange: normalized.practicePanRange,
      playerPracticeFocusControl: normalized.practiceFocusControl,
      playerMetronomeVolume: normalized.metronomeVolume,
    }));
  }, [metronomeVolume, practiceFocusControl, practicePanRange]);

  useEffect(() => {
    const activeProjectId = currentPlaybackItem?.projectId;
    if (!activeProjectId) return undefined;
    return registerActiveOfflineProject(activeProjectId);
  }, [currentPlaybackItem?.projectId]);

  useEffect(() => {
    const handleDocumentClick = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
      if (!libraryContextMenuRef.current?.contains(event.target)) {
        setLibraryContextMenu(null);
        setActiveLibrarySubmenu(null);
      }
      if (!projectContextMenuRef.current?.contains(event.target)) {
        setProjectContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleDocumentClick);
    return () => document.removeEventListener('mousedown', handleDocumentClick);
  }, []);

  useEffect(() => {
    if (volume > 0 && sliderDragRef.current?.kind !== 'master') {
      lastNonZeroVolumeRef.current = Math.max(1, Math.min(100, Math.round(Number(volume) || 0)));
    }
  }, [volume]);

  useEffect(() => {
    if (metronomeVolume > 0 && sliderDragRef.current?.kind !== 'metronome') {
      lastNonZeroMetronomeVolumeRef.current = Math.max(
        1,
        Math.min(100, Math.round(Number(metronomeVolume) || 0))
      );
    }
  }, [metronomeVolume]);

  useEffect(() => {
    const step = getPracticeFocusStep(practiceFocusControl);
    if (typeof step === 'number') {
      lastNumericPracticeFocusIndexRef.current = Math.max(
        PRACTICE_FOCUS_MIN_INDEX,
        Math.min(PRACTICE_FOCUS_MAX_INDEX, Math.round(Number(practiceFocusControl) || 0))
      );
    }
  }, [getPracticeFocusStep, practiceFocusControl]);

  useEffect(() => {
    const handleMove = (event) => {
      const drag = sliderDragRef.current;
      if (!drag) return;
      const {
        left,
        width,
        startX,
        moved,
        min,
        max,
        step,
        kind,
      } = drag;
      const deltaX = event.clientX - startX;
      if (!moved && Math.abs(deltaX) >= 2) {
        drag.moved = true;
        setSliderEditTooltip(null);
      }
      if (!Number.isFinite(width) || width <= 0) return;
      const next = computeSliderValueFromClientX(event.clientX, { left, width }, min, max, step);
      if (Math.abs(next - drag.lastValue) < 1e-6) {
        return;
      }
      drag.lastValue = next;
      const tooltipValue = applySliderDragValue(kind, next);
      setSliderDragTooltip({ kind, value: tooltipValue });
    };

    const rememberNonZeroVolume = (ref, value) => {
      const numeric = Number(value);
      if (!Number.isFinite(numeric) || numeric <= 0) return;
      ref.current = Math.max(1, Math.min(100, Math.round(numeric)));
    };

    const handleUp = () => {
      const drag = sliderDragRef.current;
      if (drag?.kind === 'master' || drag?.kind === 'metronome') {
        const ref = drag.kind === 'master' ? lastNonZeroVolumeRef : lastNonZeroMetronomeVolumeRef;
        const finalValue = Number(drag.lastValue);
        if (finalValue > 0) {
          rememberNonZeroVolume(ref, finalValue);
        } else {
          rememberNonZeroVolume(ref, drag.initialValueBeforeClick ?? drag.startValue);
        }
      }
      if (drag?.kind === 'speed') {
        const current = realtimePlaybackRef.current;
        void audioManager.setPlaybackRate(Number(drag.lastValue) || 1.0, current?.project, { forceReschedule: true });
      }
      if (drag?.kind === 'transpose') {
        const finalValue = Number(drag.lastValue);
        if (Math.abs(finalValue) > 1e-4) {
          lastNonZeroTransposeRef.current = finalValue;
          writeControlsSidebarSettings({ lastPlaybackTranspose: finalValue });
        }
        void audioManager.setTransposeSemitones(finalValue || 0);
      }
      if (drag && !drag.moved) {
        lastSliderTapRef.current = {
          kind: drag.kind,
          initialValue: drag.initialValueBeforeClick,
          timestamp: Date.now(),
        };
      } else {
        lastSliderTapRef.current = null;
      }
      sliderDragRef.current = null;
      setSliderDragTooltip(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [applySliderDragValue]);

  const effectiveSelectedPlaylistId = (inRouter && routePlaylistId)
    ? routePlaylistId
    : (inRouter && (routeShowId || routeFolderId || isExactPlayerRoot) ? null : selectedPlaylistId);

  const selectedPlaylistItems = useMemo(() => {
    if (!effectiveSelectedPlaylistId) return [];
    return playlistItemsByPlaylistId[effectiveSelectedPlaylistId]
      || playlistItemsByPlaylistId[String(effectiveSelectedPlaylistId)]
      || [];
  }, [playlistItemsByPlaylistId, effectiveSelectedPlaylistId]);

  const myDeviceQueue = useMemo(() => (
    buildMyDeviceQueue(myMixes, selectedFolderId)
  ), [myMixes, selectedFolderId]);

  const playlistQueue = useMemo(() => (
    selectedPlaylistItems
      .filter((item) => !item.unavailable && item.mix)
      .map((item) => {
        const queueItem = createQueueItemFromMix(
          item.mix,
          PLAYER_COLLECTION_TYPES.PLAYLIST,
          effectiveSelectedPlaylistId
        );
        return queueItem
          ? { ...queueItem, playlistItemId: String(item.id) }
          : null;
      })
      .filter(Boolean)
  ), [selectedPlaylistItems, effectiveSelectedPlaylistId]);

  const tuttiShows = useMemo(() => {
    const groups = new Map();
    (tuttiMixes || []).forEach((mix) => {
      const showId = String(mix.showId || 'unknown-show');
      if (!groups.has(showId)) {
        groups.set(showId, {
          id: showId,
          name: mix.showName || 'Unknown show',
          orderIndex: Number(mix.showOrderIndex || 0),
          mixes: [],
        });
      }
      groups.get(showId).mixes.push(mix);
    });
    return Array.from(groups.values())
      .map((show) => ({
        ...show,
        mixes: show.mixes.slice().sort((left, right) => (
          compareMusicalNumbers(left?.musicalNumber, right?.musicalNumber)
          || String(left?.name || left?.projectName || '').localeCompare(String(right?.name || right?.projectName || ''), undefined, { numeric: true, sensitivity: 'base' })
        )),
      }))
      .sort((left, right) => (
        left.orderIndex - right.orderIndex
        || left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' })
      ));
  }, [tuttiMixes]);

  const configuredPlayerShowId = getConfiguredShowId(
    session?.accessSummary,
    SHOW_SETTINGS_MODES.PLAYER
  );
  const defaultTuttiShowId = (
    configuredPlayerShowId
    && tuttiShows.some((show) => String(show.id) === String(configuredPlayerShowId))
  )
    ? configuredPlayerShowId
    : (tuttiShows[0]?.id || '');
  const defaultTuttiShow = tuttiShows.find((show) => String(show.id) === String(defaultTuttiShowId)) || tuttiShows[0] || null;

  const searchItems = useMemo(() => {
    const mixById = new Map();
    [...(myMixes || []), ...(globalMixes || [])].forEach((mix) => {
      if (!mix?.id || mixById.has(String(mix.id))) return;
      mixById.set(String(mix.id), mix);
    });
    return buildPlayerSearchItems({
      shows: tuttiShows,
      songs: tuttiMixes,
      mixes: Array.from(mixById.values()),
      playlists,
      folders,
    });
  }, [folders, globalMixes, myMixes, playlists, tuttiMixes, tuttiShows]);
  const searchResults = usePlayerSearchResults(searchItems, searchCredits, searchDraft);
  const searchSongItems = useMemo(
    () => searchItems.filter((item) => item.type === 'song'),
    [searchItems]
  );

  const activeTuttiShowId = (inRouter && routeShowId)
    ? routeShowId
    : (
        activeCollectionType === PLAYER_COLLECTION_TYPES.TUTTI
        && String(activeCollectionId || '').startsWith('show:')
          ? String(activeCollectionId).slice('show:'.length)
          : defaultTuttiShowId
      );
  const activeTuttiShow = (inRouter && routeShowId)
    ? (tuttiShows.find((show) => String(show.id) === String(routeShowId)) || null)
    : (tuttiShows.find((show) => String(show.id) === String(activeTuttiShowId)) || tuttiShows[0] || null);
  const activeTuttiMixes = activeTuttiShow?.mixes || [];

  const tuttiQueue = useMemo(() => (
    (activeTuttiMixes || [])
      .map((mix) => createQueueItemFromMix(
        mix,
        PLAYER_COLLECTION_TYPES.TUTTI,
        activeTuttiShow ? `show:${activeTuttiShow.id}` : 'tutti'
      ))
      .filter(Boolean)
  ), [activeTuttiMixes, activeTuttiShow]);

  const globalQueue = useMemo(() => (
    (globalMixes || [])
      .map((mix) => createQueueItemFromMix(
        mix,
        PLAYER_COLLECTION_TYPES.GLOBAL,
        'global'
      ))
      .filter(Boolean)
  ), [globalMixes]);

  const viewedQueueItems = useMemo(() => {
    if (activeCollectionType === PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES) return myDeviceQueue;
    if (activeCollectionType === PLAYER_COLLECTION_TYPES.PLAYLIST) return playlistQueue;
    if (activeCollectionType === PLAYER_COLLECTION_TYPES.GLOBAL) return globalQueue;
    return tuttiQueue;
  }, [activeCollectionType, myDeviceQueue, playlistQueue, globalQueue, tuttiQueue]);

  const playbackQueueItems = useMemo(() => {
    let items = [];
    if (playbackCollectionType === PLAYER_COLLECTION_TYPES.PLAYLIST && playbackCollectionId) {
      const rawItems = playlistItemsByPlaylistId[playbackCollectionId]
        || playlistItemsByPlaylistId[String(playbackCollectionId)]
        || [];
      items = buildPlaylistQueueItems(rawItems, playbackCollectionId);
    } else if (playbackCollectionType === PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES) {
      const folderId = playbackCollectionId && playbackCollectionId !== 'root' ? playbackCollectionId : null;
      items = buildMyDeviceQueue(myMixes, folderId);
    } else if (playbackCollectionType === PLAYER_COLLECTION_TYPES.TUTTI) {
      const showId = String(playbackCollectionId || '').startsWith('show:')
        ? String(playbackCollectionId).slice('show:'.length)
        : (currentPlaybackItem?.showId || defaultTuttiShowId);
      const show = tuttiShows.find((candidate) => String(candidate.id) === String(showId)) || null;
      items = buildShowQueueItems(show);
    } else if (playbackCollectionType === PLAYER_COLLECTION_TYPES.GLOBAL) {
      items = globalQueue;
    }
    if (!items.length && currentPlaybackItem) {
      return [currentPlaybackItem];
    }
    return items;
  }, [
    currentPlaybackItem,
    defaultTuttiShowId,
    globalQueue,
    myMixes,
    playbackCollectionId,
    playbackCollectionType,
    playlistItemsByPlaylistId,
    tuttiShows,
  ]);

  useEffect(() => {
    playbackQueueRef.current = playbackQueueItems;
  }, [playbackQueueItems]);

  useEffect(() => {
    playbackCollectionRef.current = {
      type: playbackCollectionType,
      id: playbackCollectionId,
    };
  }, [playbackCollectionId, playbackCollectionType]);

  useEffect(() => {
    currentPlaybackItemRef.current = currentPlaybackItem;
  }, [currentPlaybackItem]);

  useEffect(() => {
    if (
      activeCollectionType === PLAYER_COLLECTION_TYPES.TUTTI
      && activeCollectionId === 'tutti'
      && defaultTuttiShowId
    ) {
      setActiveCollectionId(`show:${defaultTuttiShowId}`);
    }
  }, [activeCollectionId, activeCollectionType, defaultTuttiShowId]);

  useEffect(() => {
    playbackIndexRef.current = playbackIndex;
  }, [playbackIndex]);

  useEffect(() => {
    loopModeRef.current = loopMode;
  }, [loopMode]);

  useEffect(() => {
    shuffleEnabledRef.current = shuffleEnabled;
  }, [shuffleEnabled]);

  useEffect(() => {
    if (!currentPlaybackItem || !playbackQueueItems.length) return;
    const matchIndex = playbackQueueItems.findIndex((candidate) => (
      (currentPlaybackItem.playlistItemId && String(candidate.playlistItemId || '') === String(currentPlaybackItem.playlistItemId))
      || (currentPlaybackItem.mixId && String(candidate.mixId || '') === String(currentPlaybackItem.mixId))
      || (currentPlaybackItem.id && String(candidate.id || '') === String(currentPlaybackItem.id))
    ));
    if (matchIndex >= 0 && matchIndex !== playbackIndex) {
      playbackIndexRef.current = matchIndex;
      setPlaybackIndex(matchIndex);
    }
  }, [currentPlaybackItem, playbackIndex, playbackQueueItems]);

  const ensureSnapshotAudioBuffers = useCallback(async (snapshot, blobIds = null, isCancelled = null) => {
    const ids = Array.isArray(blobIds) ? blobIds : collectLiveMixBlobIds(snapshot, { scope: 'daw' });
    logLoadProgress(`Player audio loader starting (${ids.length} unique stems)`);
    const { audioBuffers } = await loadStemsIntoMediaCache(ids, {
      mediaCache: audioManager.mediaCache,
      getMediaBlob,
      loadAudioBuffer: audioManager.loadAudioBuffer.bind(audioManager),
      decodeAudioFile: audioManager.decodeAudioFile.bind(audioManager),
      storeMediaBlob,
      probeStoredBlobIds: listStoredMediaBlobIds,
      download: (blobId) => downloadMediaBlob(blobId, session, {
        projectId: snapshot?.projectId || realtimePlaybackRef.current?.item?.projectId || null,
      }),
      isCancelled,
    });
    return audioBuffers;
  }, [session]);

  const playMixItem = useCallback(async (item, indexForState = null, options = {}) => {
    if (!session) return;
    if (!item?.projectId || !item?.presetId) return;

    const resolvedCollectionType = options.collectionType ?? item.collectionType ?? playbackCollectionRef.current.type ?? null;
    const resolvedCollectionId = options.collectionId !== undefined
      ? (options.collectionId != null ? String(options.collectionId) : null)
      : (item.collectionId != null ? String(item.collectionId) : playbackCollectionRef.current.id ?? null);
    const initialDurationSec = Math.max(0, Number(item.durationMs || 0) / 1000);
    const requestedStartSec = Math.max(0, Number(options.startTimeSec) || 0);
    const initialStartSec = initialDurationSec > 0
      ? Math.min(initialDurationSec, requestedStartSec)
      : requestedStartSec;

    unlockAudioSession();
    updateMediaSessionMetadata({
      title: item.name || item.projectName || 'Mix',
      artist: item.artist || item.groupName || 'Apollo Choir',
      album: 'Apollo Choir Player',
      durationSec: initialDurationSec,
    });

    // Stop existing playback immediately so the previous track does not keep playing during load
    audioManager.stop();
    realtimePlaybackRef.current = { project: null, item: null, durationMs: 0 };
    realtimeEndInFlightRef.current = false;
    currentTimeSecRef.current = initialStartSec;
    durationSecRef.current = initialDurationSec;
    setCurrentTimeSec(initialStartSec);
    setDurationSec(initialDurationSec);
    if (resolvedCollectionType) {
      playbackCollectionRef.current = {
        type: resolvedCollectionType,
        id: resolvedCollectionId,
      };
      setPlaybackCollectionType(resolvedCollectionType);
      setPlaybackCollectionId(resolvedCollectionId);
    }
    if (Array.isArray(options.queueOverride)) {
      playbackQueueRef.current = options.queueOverride;
    }
    if (typeof indexForState === 'number' && indexForState >= 0) {
      playbackIndexRef.current = indexForState;
      setPlaybackIndex(indexForState);
    }
    currentPlaybackItemRef.current = item;
    setCurrentPlaybackItem(item);
    persistLastPlayed(item, {
      collectionType: resolvedCollectionType,
      collectionId: resolvedCollectionId,
      positionSec: initialStartSec,
      durationSec: initialDurationSec,
    });

    setIsRendering(true);
    setCurrentPlaybackLyrics(null);
    setError('');
    setHasRealtimeMetronome(false);
    setHasRealtimeHighlightedTracks(null);
    const generation = ++playGenerationRef.current;
    const isCancelled = () => playGenerationRef.current !== generation;
    const progressId = startLoadProgress({
      kind: 'play',
      title: stripLeadingMusicalNumber(item.name || item.projectName || 'Mix', item.musicalNumber),
      detail: [item.presetId, item.projectId].filter(Boolean).join(' · '),
    });
    let playError = null;
    try {
      updateLoadProgress({ phase: 'Snapshot', current: 'Fetching project snapshot…' });
      const resolved = await withLoadStep(
        'Fetch project snapshot (bootstrap)',
        async () => resolvePlayerProjectSnapshot({
          projectId: item.projectId,
          cache: projectSnapshotCacheRef.current,
          fetchBootstrap: (knownSeq) => bootstrapServerProject(
            item.projectId,
            session,
            knownSeq,
            { purpose: 'player' }
          ),
        })
      );
      if (resolved.reused) {
        logLoadProgress(`Reusing cached project snapshot (seq ${resolved.latestSeq})`);
      }
      const snapshot = resolved?.snapshot;
      if (!snapshot || typeof snapshot !== 'object') {
        throw new Error('Project snapshot missing');
      }
      if (isCancelled()) throw createStaleAudioLoadError();
      summarizeProjectForLoadLog(snapshot, 'Project snapshot');
      void recordProjectMediaUsage({
        projectId: item.projectId,
        projectName: item.projectName || snapshot?.projectName || item.name || '',
        musicalNumber: item.musicalNumber || snapshot?.musicalNumber || '',
        showId: item.showId || snapshot?.showId || null,
        showName: item.showName || snapshot?.showName || '',
        snapshot,
        isLocalOnly: false,
      });
      const songHasMetronome = hasSnapshotMetronome(snapshot);
      audioManager.stop();
      realtimePlaybackRef.current = { project: null, item: null, durationMs: 0 };
      realtimeEndInFlightRef.current = false;

      currentTimeSecRef.current = initialStartSec;
      setCurrentTimeSec(initialStartSec);
      setDurationSec(initialDurationSec);
      if (typeof indexForState === 'number' && indexForState >= 0) {
        playbackIndexRef.current = indexForState;
        setPlaybackIndex(indexForState);
      }
      currentPlaybackItemRef.current = item;
      setCurrentPlaybackItem(item);
      updateMediaSessionMetadata({
        title: item.name || item.projectName || 'Mix',
        artist: item.artist || item.groupName || 'Apollo Choir',
        album: 'Apollo Choir Player',
      });

      const mixSnapshot = await withLoadStep(
        'Build playback mix snapshot',
        async () => buildAdvancedPlaybackSnapshot(snapshot, item)
      );
      summarizeProjectForLoadLog(mixSnapshot, 'Playback mix snapshot');
      const snapshotHasMetronome = songHasMetronome || hasSnapshotMetronome(mixSnapshot);
      const playbackSnapshot = snapshotHasMetronome
        ? withSnapshotMetronomeMuted(mixSnapshot, false)
        : mixSnapshot;
      const durationMs = computeSnapshotDurationMs(playbackSnapshot);
      const resolvedDurationSec = Math.max(0, durationMs / 1000);
      durationSecRef.current = resolvedDurationSec;
      setDurationSec(resolvedDurationSec);
      let startMs = Math.max(0, Math.round(initialStartSec * 1000));
      if (durationMs > 0 && startMs >= Math.max(0, durationMs - 50)) {
        startMs = 0;
      }
      const startSec = startMs / 1000;
      currentTimeSecRef.current = startSec;
      setCurrentTimeSec(startSec);
      const metronomeNote = snapshotHasMetronome
        ? (metronomeVolume <= 0 ? ' · metronome muted' : ` · metronome ${metronomeVolume}`)
        : '';
      logLoadProgress(`Playback duration ${formatDurationMs(durationMs)}${metronomeNote}`);
      const liveMixScope = isAdvancedMixPreset(item.presetId) ? 'advanced-mix' : 'player';
      const liveMixableTrackIds = getLiveMixableTrackIds(playbackSnapshot, {
        scope: liveMixScope,
        presetId: item.presetId,
      });
      const liveMixBlobIds = collectLiveMixBlobIds(playbackSnapshot, {
        scope: liveMixScope,
        presetId: item.presetId,
      });
      const allSnapshotBlobIds = collectLiveMixBlobIds(playbackSnapshot, { scope: 'daw' });
      const skippedStemCount = Math.max(0, allSnapshotBlobIds.length - liveMixBlobIds.length);
      if (skippedStemCount > 0) {
        logLoadProgress(
          `Skipping ${skippedStemCount} stem${skippedStemCount === 1 ? '' : 's'} this mix can never play`
        );
      }
      // Pause background .apcm disk writes while preparing and starting playback,
      // and release decoded PCM from previous songs before decoding new stems.
      setLocalPcmPersistPaused(true);
      audioManager.retainOnly?.(liveMixBlobIds);
      await ensureSnapshotAudioBuffers(playbackSnapshot, liveMixBlobIds, isCancelled);
      setHasRealtimeMetronome(hasSnapshotMetronome(playbackSnapshot));
      setHasRealtimeHighlightedTracks(hasHighlightedTracksForMix(playbackSnapshot, item));

      const realtimeControlOverrides = isGroupMixPresetId(item.presetId)
        ? createEditableMixSource(playbackSnapshot, item).controls
        : null;
      if (Number.isFinite(realtimeControlOverrides?.practiceFocusControl)) {
        setPracticeFocusControl(realtimeControlOverrides.practiceFocusControl);
      }

      await withLoadStep(
        'Configure playback output',
        async () => applyPlaybackOutputConfig()
      );
      audioManager.setOutputVolume(effectiveOutputVolume);
      await withLoadStep(
        'Start Web Audio graph',
        async () => audioManager.play(playbackSnapshot, startMs, getPlayerPlayOptions(null, {
          liveMixableTrackIds,
          playbackRate: playbackSpeedRef.current,
        }))
      );
      if (isCancelled()) {
        audioManager.stop();
        return;
      }
      applyPlaybackMixSettings(playbackSnapshot, item, realtimeControlOverrides);
      realtimePlaybackRef.current = {
        project: playbackSnapshot,
        item,
        durationMs,
        liveMixableTrackIds,
      };
      const playbackLyrics = playbackSnapshot?.lyrics || null;
      setCurrentPlaybackLyrics(playbackLyrics);
      if (!hasPlayerLyrics(playbackLyrics)) setLyricsViewOpen(false);
      isPlayingRef.current = true;
      setIsPlaying(true);
      setMediaSessionPlaybackState(true, startSec);
      updateMediaSessionPositionState({
        durationSec: resolvedDurationSec,
        positionSec: startSec,
        playbackRate: playbackSpeedRef.current,
        force: true,
      });
      persistLastPlayed(item, {
        collectionType: resolvedCollectionType,
        collectionId: resolvedCollectionId,
        positionSec: startSec,
        durationSec: resolvedDurationSec,
      });
    } catch (error) {
      if (error?.name === 'StaleAudioLoad' || isCancelled()) {
        return;
      }
      playError = error;
      console.error('Playback failed.', error);
      audioManager.stop();
      realtimePlaybackRef.current = { project: null, item: null, durationMs: 0 };
      setCurrentPlaybackLyrics(null);
      setLyricsViewOpen(false);
      setHasRealtimeMetronome(false);
      setHasRealtimeHighlightedTracks(null);
      setIsPlaying(false);
      setLocalPcmPersistPaused(false);
      setMediaSessionPlaybackState(false);
      setError(error.message || 'Playback failed');
    } finally {
      if (!isCancelled()) {
        finishLoadProgress(playError, progressId);
        setIsRendering(false);
      }
    }
  }, [applyPlaybackMixSettings, applyPlaybackOutputConfig, effectiveOutputVolume, ensureSnapshotAudioBuffers, metronomeVolume, persistLastPlayed, playbackSpeed, session, setError]);

  const playCollectionAtIndex = useCallback(async ({
    collectionType,
    collectionId = null,
    queue = [],
    index = 0,
    startTimeSec = 0,
  }) => {
    if (!Array.isArray(queue) || index < 0 || index >= queue.length) return;
    const item = queue[index];
    if (!item) return;
    await playMixItem(item, index, {
      startTimeSec,
      collectionType,
      collectionId: collectionId != null ? String(collectionId) : null,
      queueOverride: queue,
    });
  }, [playMixItem]);

  const playPlaybackQueueIndex = useCallback(async (index, { startTimeSec = 0 } = {}) => {
    const queue = playbackQueueRef.current || [];
    if (index < 0 || index >= queue.length) return;
    const item = queue[index];
    await playMixItem(item, index, {
      startTimeSec,
      collectionType: playbackCollectionRef.current.type ?? item?.collectionType ?? null,
      collectionId: playbackCollectionRef.current.id ?? item?.collectionId ?? null,
      queueOverride: queue,
    });
  }, [playMixItem]);

  useEffect(() => {
    playPlaybackQueueIndexRef.current = playPlaybackQueueIndex;
  }, [playPlaybackQueueIndex]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    durationSecRef.current = durationSec;
  }, [durationSec]);

  useEffect(() => {
    currentTimeSecRef.current = currentTimeSec;
  }, [currentTimeSec]);

  useEffect(() => {
    volumeRef.current = effectiveOutputVolume;
  }, [effectiveOutputVolume]);

  useEffect(() => {
    if (!isPlaying) return undefined;
    let lastUiClockUpdateMs = 0;
    const interval = setInterval(() => {
      if (timelineScrubRef.current.active) return;
      const now = Date.now();
      const currentMs = Math.max(0, Number(audioManager.getCurrentTime() || 0));
      const currentSec = currentMs / 1000;
      currentTimeSecRef.current = currentSec;
      if (now - lastUiClockUpdateMs >= 200) {
        lastUiClockUpdateMs = now;
        setCurrentTimeSec(currentSec);
      }

      const duration = durationSecRef.current;
      if (duration > 0) {
        updateMediaSessionPositionState({
          durationSec: duration,
          positionSec: currentSec,
          playbackRate: playbackSpeedRef.current,
        });
      }
      if (now - lastPersistedAtRef.current >= 1000) {
        persistLastPlayed(undefined, {
          positionSec: currentSec,
          durationSec: duration,
        });
      }

      const durationMs = Number(realtimePlaybackRef.current?.durationMs || 0);
      if (durationMs <= 0 || currentMs < durationMs) {
        return;
      }
      if (realtimeEndInFlightRef.current) {
        return;
      }
      realtimeEndInFlightRef.current = true;
      audioManager.stop();
      setCurrentTimeSec(durationMs / 1000);
      setIsPlaying(false);
      void handlePlaybackEnded().finally(() => {
        realtimeEndInFlightRef.current = false;
      });
    }, 50);
    return () => clearInterval(interval);
  }, [handlePlaybackEnded, isPlaying, persistLastPlayed]);

  useEffect(() => {
    const current = realtimePlaybackRef.current;
    if (!current?.project || !current?.item) return;
    try {
      applyPlaybackMixSettings(current.project, current.item);
    } catch (applyError) {
      setError(applyError.message || 'Failed to apply practice mix settings');
    }
  }, [applyPlaybackMixSettings]);

  const handleSelectCollection = useCallback((type, id = null) => {
    setMainPanelView('library');
    setActiveCollectionType(type);
    setActiveCollectionId(id || type);
    setHighlightedRow(null);
  }, []);

  const handleHighlightRow = useCallback((type, collectionId, index) => {
    setHighlightedRow({
      collectionType: type,
      collectionId: collectionId != null ? String(collectionId) : null,
      index,
    });
  }, []);

  const handlePause = useCallback(async () => {
    const generation = ++playGenerationRef.current;
    setIsRendering(false);

    // 1. Freeze current timeline position
    const hasLoadedProject = Boolean(realtimePlaybackRef.current?.project && realtimePlaybackRef.current?.item);
    const actualCurrentMs = hasLoadedProject
      ? Math.max(0, Number(audioManager.getCurrentTime() || 0))
      : Math.max(0, Math.round((Number(currentTimeSecRef.current) || 0) * 1000));
    const actualCurrentSec = actualCurrentMs / 1000;
    currentTimeSecRef.current = actualCurrentSec;
    setCurrentTimeSec(actualCurrentSec);
    persistLastPlayed(undefined, { positionSec: actualCurrentSec });

    // 2. Immediately update playing state synchronously so UI toggles without delay
    isPlayingRef.current = false;
    setIsPlaying(false);
    setMediaSessionPlaybackState(false, actualCurrentSec);

    // 3. Pause audio hardware
    try {
      await audioManager.pause(actualCurrentMs);
    } catch (pauseError) {
      console.warn('[PlayerDashboard] audioManager.pause failed:', pauseError);
    } finally {
      if (playGenerationRef.current === generation) {
        isPlayingRef.current = false;
        setIsPlaying(false);
      }
    }
  }, [persistLastPlayed]);

  const handlePlay = useCallback(async () => {
    unlockAudioSession();
    const current = realtimePlaybackRef.current;
    const hasLoadedProject = Boolean(current?.project && current?.item);
    const preQueuedItem = currentPlaybackItemRef.current;

    if (!hasLoadedProject && !preQueuedItem && !viewedQueueItems.length) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      setMediaSessionPlaybackState(false);
      return;
    }
    if (isPlayingRef.current && audioManager.isPlaying) {
      const ctxState = audioManager.audioContext?.state;
      if (ctxState && ctxState !== 'running' && typeof audioManager.resume === 'function') {
        try {
          await audioManager.resume();
          const resumedSec = Math.max(0, Number(audioManager.getCurrentTime?.() || 0) / 1000);
          setMediaSessionPlaybackState(true, resumedSec);
        } catch (resumeError) {
          console.warn('[PlayerDashboard] Failed to resume AudioContext:', resumeError);
        }
      }
      return;
    }

    const generation = ++playGenerationRef.current;
    const isCancelled = () => playGenerationRef.current !== generation;

    if (hasLoadedProject) {
      let resumeSec = Number(currentTimeSecRef.current) || 0;
      const duration = Number(durationSecRef.current) || 0;
      if (duration > 0 && resumeSec >= Math.max(0, duration - 0.05)) {
        resumeSec = 0;
      }
      const resumeMs = Math.max(0, Math.round(resumeSec * 1000));
      currentTimeSecRef.current = resumeSec;
      setCurrentTimeSec(resumeSec);

      // Optimistically flip in-app play button to Playing immediately
      isPlayingRef.current = true;
      setIsPlaying(true);

      updateMediaSessionMetadata({
        title: current.item.name || current.item.projectName || 'Mix',
        artist: current.item.artist || current.item.groupName || 'Apollo Choir',
        album: 'Apollo Choir Player',
        durationSec: durationSecRef.current,
      });

      try {
        await applyPlaybackOutputConfig();
        if (isCancelled()) return;

        audioManager.setOutputVolume(Math.max(0, Math.min(100, volumeRef.current)));
        await audioManager.play(current.project, resumeMs, getPlayerPlayOptions(current, {
          playbackRate: playbackSpeedRef.current,
        }));
        if (isCancelled()) {
          try {
            await audioManager.pause(resumeMs);
          } catch {}
          return;
        }

        applyPlaybackMixSettings(current.project, current.item);
        isPlayingRef.current = true;
        setIsPlaying(true);
        setMediaSessionPlaybackState(true, resumeSec);
        updateMediaSessionPositionState({
          durationSec: durationSecRef.current,
          positionSec: resumeSec,
          playbackRate: playbackSpeedRef.current,
          force: true,
        });
        persistLastPlayed(current.item, { positionSec: resumeSec });
      } catch (playError) {
        console.error('[PlayerDashboard] handlePlay failed:', playError);
        if (!isCancelled()) {
          isPlayingRef.current = false;
          setIsPlaying(false);
          setMediaSessionPlaybackState(false, resumeSec);
          try {
            await audioManager.pause(resumeMs);
          } catch {}
        }
      }
      return;
    }

    if (preQueuedItem) {
      let resumeSec = Number(currentTimeSecRef.current) || 0;
      const duration = Number(durationSecRef.current) || 0;
      if (duration > 0 && resumeSec >= Math.max(0, duration - 0.05)) {
        resumeSec = 0;
      }
      const queue = playbackQueueRef.current?.length ? playbackQueueRef.current : [preQueuedItem];
      const idx = playbackIndexRef.current >= 0 ? playbackIndexRef.current : 0;
      await playMixItem(preQueuedItem, idx, {
        startTimeSec: resumeSec,
        collectionType: playbackCollectionRef.current.type ?? preQueuedItem.collectionType ?? null,
        collectionId: playbackCollectionRef.current.id ?? preQueuedItem.collectionId ?? null,
        queueOverride: queue,
      });
      return;
    }

    if (viewedQueueItems.length > 0) {
      const targetType = activeCollectionType === PLAYER_COLLECTION_TYPES.PLAYLIST && effectiveSelectedPlaylistId
        ? PLAYER_COLLECTION_TYPES.PLAYLIST
        : activeCollectionType;
      const targetId = targetType === PLAYER_COLLECTION_TYPES.PLAYLIST
        ? effectiveSelectedPlaylistId
        : (targetType === PLAYER_COLLECTION_TYPES.TUTTI
            ? (activeTuttiShow ? `show:${activeTuttiShow.id}` : 'tutti')
            : activeCollectionId);
      await playCollectionAtIndex({
        collectionType: targetType,
        collectionId: targetId,
        queue: viewedQueueItems,
        index: 0,
      });
    }
  }, [
    activeCollectionId,
    activeCollectionType,
    activeTuttiShow,
    applyPlaybackMixSettings,
    applyPlaybackOutputConfig,
    effectiveSelectedPlaylistId,
    persistLastPlayed,
    playCollectionAtIndex,
    playMixItem,
    viewedQueueItems,
  ]);

  const handleTogglePlay = useCallback(async () => {
    if (isPlayingRef.current || isRendering) {
      await handlePause();
    } else {
      await handlePlay();
    }
  }, [handlePause, handlePlay, isRendering]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.code !== 'Space') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTextEntryTarget(event)) return;
      event.preventDefault();
      if (event.repeat || isRendering) return;

      const highlightedIdx = highlightedRow && Number.isInteger(highlightedRow.index)
        ? highlightedRow.index
        : -1;
      const action = resolvePlayerSpaceAction({
        isPlaying,
        canResumeCurrent: canResumePlayerPlayback({
          currentTimeSec,
          durationSec,
          hasRealtimeItem: Boolean(
            (realtimePlaybackRef.current?.project && realtimePlaybackRef.current?.item)
            || currentPlaybackItem
          ),
        }),
        highlightedIndex: highlightedIdx,
      });

      if (action === 'toggle-current') {
        void handleTogglePlay();
        return;
      }
      if (action === 'play-highlighted' && highlightedRow && highlightedIdx >= 0) {
        if (highlightedRow.collectionType === PLAYER_COLLECTION_TYPES.PLAYLIST && highlightedRow.collectionId) {
          const rawItems = playlistItemsByPlaylistId[highlightedRow.collectionId]
            || playlistItemsByPlaylistId[String(highlightedRow.collectionId)]
            || [];
          const queue = buildPlaylistQueueItems(rawItems, highlightedRow.collectionId);
          void playCollectionAtIndex({
            collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
            collectionId: highlightedRow.collectionId,
            queue,
            index: highlightedIdx,
          });
        } else if (highlightedRow.collectionType === PLAYER_COLLECTION_TYPES.TUTTI) {
          const showId = String(highlightedRow.collectionId || '').startsWith('show:')
            ? String(highlightedRow.collectionId).slice('show:'.length)
            : (activeTuttiShow?.id || defaultTuttiShowId);
          const show = tuttiShows.find((candidate) => String(candidate.id) === String(showId)) || activeTuttiShow;
          const queue = buildShowQueueItems(show);
          void playCollectionAtIndex({
            collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
            collectionId: show ? `show:${show.id}` : 'tutti',
            queue,
            index: highlightedIdx,
          });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    activeTuttiShow,
    currentPlaybackItem,
    currentTimeSec,
    defaultTuttiShowId,
    durationSec,
    handleTogglePlay,
    highlightedRow,
    isPlaying,
    isRendering,
    playCollectionAtIndex,
    playlistItemsByPlaylistId,
    tuttiShows,
  ]);

  const handleNext = useCallback(async () => {
    const queue = playbackQueueRef.current || [];
    if (!queue.length) return;
    const currentIdx = playbackIndexRef.current >= 0 ? playbackIndexRef.current : 0;
    let nextIndex;
    if (shuffleEnabledRef.current && queue.length > 1) {
      nextIndex = pickRandomQueueIndex(currentIdx, queue.length);
    } else {
      nextIndex = currentIdx + 1;
      if (nextIndex >= queue.length) {
        if (loopModeRef.current === PLAYER_LOOP_MODES.ALL) {
          nextIndex = 0;
        } else {
          await handlePause();
          return;
        }
      }
    }
    // Update playback index immediately so rapid taps advance 1 -> 2 -> 3
    playbackIndexRef.current = nextIndex;
    setPlaybackIndex(nextIndex);
    await playPlaybackQueueIndexRef.current?.(nextIndex);
  }, [handlePause]);

  const handlePrevious = useCallback(async () => {
    const queue = playbackQueueRef.current || [];
    const currentIdx = playbackIndexRef.current >= 0 ? playbackIndexRef.current : 0;
    const timeSec = currentTimeSecRef.current;
    if (timeSec > 3 && currentPlaybackItemRef.current) {
      const current = realtimePlaybackRef.current;
      currentTimeSecRef.current = 0;
      setCurrentTimeSec(0);
      persistLastPlayed(currentPlaybackItemRef.current, { positionSec: 0 });
      if (current?.project && current?.item) {
        if (isPlayingRef.current) {
          await audioManager.seek(current.project, 0, getPlayerPlayOptions(current, {
            playbackRate: playbackSpeedRef.current,
          }));
          applyPlaybackMixSettings(current.project, current.item);
          updateMediaSessionPositionState({
            durationSec: durationSecRef.current,
            positionSec: 0,
            playbackRate: playbackSpeedRef.current,
            force: true,
          });
        } else {
          await audioManager.pause(0);
          updateMediaSessionPositionState({
            durationSec: durationSecRef.current,
            positionSec: 0,
            playbackRate: 1.0,
            force: true,
          });
        }
      }
      return;
    }
    if (!queue.length) return;
    let previousIndex = currentIdx - 1;
    if (previousIndex < 0) {
      previousIndex = loopModeRef.current === PLAYER_LOOP_MODES.ALL
        ? queue.length - 1
        : 0;
    }
    playbackIndexRef.current = previousIndex;
    setPlaybackIndex(previousIndex);
    await playPlaybackQueueIndexRef.current?.(previousIndex);
  }, [applyPlaybackMixSettings, persistLastPlayed]);

  const previewTimelineTime = useCallback((nextTimeSec) => {
    const { timeSec } = clampPlayerSeek(nextTimeSec, durationSecRef.current);
    timelineScrubRef.current.lastUserSec = timeSec;
    setCurrentTimeSec(timeSec);
    return timeSec;
  }, []);

  const commitTimelineSeek = useCallback(async (nextTimeSec) => {
    const { timeSec, timeMs } = clampPlayerSeek(nextTimeSec, durationSecRef.current);
    timelineScrubRef.current.lastUserSec = timeSec;
    timelineScrubRef.current.lastAudioSeekMs = timeMs;
    currentTimeSecRef.current = timeSec;
    setCurrentTimeSec(timeSec);
    if (currentPlaybackItemRef.current) {
      persistLastPlayed(currentPlaybackItemRef.current, { positionSec: timeSec });
    }

    const current = realtimePlaybackRef.current;
    if (!current?.project || !current?.item) return;

    try {
      if (isPlayingRef.current) {
        await audioManager.seek(current.project, timeMs, getPlayerPlayOptions(current, {
          playbackRate: playbackSpeedRef.current,
        }));
        applyPlaybackMixSettings(current.project, current.item);
        updateMediaSessionPositionState({
          durationSec: durationSecRef.current,
          positionSec: timeSec,
          playbackRate: playbackSpeedRef.current,
          force: true,
        });
      } else {
        await audioManager.pause(timeMs);
        updateMediaSessionPositionState({
          durationSec: durationSecRef.current,
          positionSec: timeSec,
          playbackRate: playbackSpeedRef.current,
          force: true,
        });
      }
    } catch (seekError) {
      setError(seekError.message || 'Seek failed');
    }
  }, [applyPlaybackMixSettings, persistLastPlayed, playbackSpeed, setError]);

  const handleSeek = useCallback((nextTimeSec, event = null) => {
    const scrub = timelineScrubRef.current;
    if (event?.buttons) {
      if (!scrub.active) {
        scrub.gestureId += 1;
        scrub.active = true;
      }
    }
    const timeSec = previewTimelineTime(nextTimeSec);
    if (scrub.active) return;
    const { timeMs } = clampPlayerSeek(timeSec, durationSecRef.current);
    if (!shouldCommitPlayingSeek(scrub.lastAudioSeekMs, timeMs)) return;
    void commitTimelineSeek(timeSec);
  }, [commitTimelineSeek, previewTimelineTime]);

  const beginTimelineScrub = useCallback((event) => {
    const scrub = timelineScrubRef.current;
    scrub.gestureId += 1;
    scrub.active = true;
    const preview = seekPreviewFromPointer(
      event.clientX,
      event.currentTarget.getBoundingClientRect(),
      durationSecRef.current
    );
    previewTimelineTime(preview.timeSec);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort; mouseup still ends the gesture.
    }
  }, [previewTimelineTime]);

  const endTimelineScrub = useCallback((event) => {
    const scrub = timelineScrubRef.current;
    const input = event?.currentTarget;
    if (input && typeof event?.pointerId === 'number') {
      try {
        if (input.hasPointerCapture?.(event.pointerId)) {
          input.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Capture may already have been released.
      }
    }

    const gestureId = scrub.gestureId;
    const userSec = scrub.lastUserSec ?? (input ? Number(input.value) : 0);
    void commitTimelineSeek(userSec).finally(() => {
      if (timelineScrubRef.current.gestureId === gestureId) {
        timelineScrubRef.current.active = false;
      }
    });
  }, [commitTimelineSeek]);

  const handleNextRef = useRef(null);
  const handlePreviousRef = useRef(null);
  const commitTimelineSeekRef = useRef(null);
  const handlePlayRef = useRef(null);
  const handlePauseRef = useRef(null);
  const handleTogglePlayRef = useRef(null);

  useEffect(() => {
    handleNextRef.current = handleNext;
  }, [handleNext]);

  useEffect(() => {
    handlePreviousRef.current = handlePrevious;
  }, [handlePrevious]);

  useEffect(() => {
    commitTimelineSeekRef.current = commitTimelineSeek;
  }, [commitTimelineSeek]);

  useEffect(() => {
    handlePlayRef.current = handlePlay;
  }, [handlePlay]);

  useEffect(() => {
    handlePauseRef.current = handlePause;
  }, [handlePause]);

  useEffect(() => {
    handleTogglePlayRef.current = handleTogglePlay;
  }, [handleTogglePlay]);

  useEffect(() => {
    const cleanup = setupMediaSession({
      onToggle: () => {
        void handleTogglePlayRef.current?.();
      },
      onDeviceConnected: async () => {
        console.log('[PlayerDashboard] Audio output device connected, recreating AudioContext');
        try {
          await audioManager.recreateAudioContext();
        } catch (err) {
          console.warn('[PlayerDashboard] Failed to recreate AudioContext on device connect:', err);
        }
      },
      onPlay: () => {
        void handlePlayRef.current?.();
      },
      onPause: () => {
        void handlePauseRef.current?.();
      },
      onStop: () => {
        audioManager.stop();
        setIsPlaying(false);
        isPlayingRef.current = false;
        setMediaSessionPlaybackState(false);
      },
      onSeekTo: (timeSec) => {
        void commitTimelineSeekRef.current?.(timeSec);
      },
      onPrevious: () => {
        void handlePreviousRef.current?.();
      },
      onNext: () => {
        void handleNextRef.current?.();
      },
    });
    return cleanup;
  }, []);

  useEffect(() => {
    return () => {
      clearMediaSession();
    };
  }, []);

  const restoreStoredVolume = useCallback((ref, fallback) => {
    const stored = Number(ref.current);
    if (Number.isFinite(stored) && stored > 0) {
      return Math.max(1, Math.min(100, Math.round(stored)));
    }
    return fallback;
  }, []);

  const handleToggleMute = useCallback(() => {
    setVolume((previous) => {
      const numeric = Number(previous) || 0;
      if (numeric <= 0) {
        return restoreStoredVolume(lastNonZeroVolumeRef, 80);
      }
      lastNonZeroVolumeRef.current = Math.max(1, Math.min(100, Math.round(numeric)));
      return 0;
    });
  }, [restoreStoredVolume]);

  const handleToggleMetronomeMute = useCallback(() => {
    setMetronomeVolume((previous) => {
      const numeric = Number(previous) || 0;
      if (numeric <= 0) {
        return restoreStoredVolume(lastNonZeroMetronomeVolumeRef, METRONOME_VOLUME_UNITY);
      }
      lastNonZeroMetronomeVolumeRef.current = Math.max(1, Math.min(100, Math.round(numeric)));
      return 0;
    });
  }, [restoreStoredVolume]);

  const handleTogglePracticeFocus = useCallback(() => {
    if (isRendering) return;
    const step = getPracticeFocusStep(practiceFocusControl);
    if (typeof step === 'number') {
      setPracticeFocusControl(PRACTICE_FOCUS_MAX_INDEX);
      return;
    }
    if (step === 'solo') {
      setPracticeFocusControl(PRACTICE_FOCUS_MIN_INDEX);
      return;
    }
    const storedIndex = lastNumericPracticeFocusIndexRef.current;
    setPracticeFocusControl(
      Number.isFinite(storedIndex) ? storedIndex : PRACTICE_FOCUS_DEFAULT_INDEX
    );
  }, [getPracticeFocusStep, isRendering, practiceFocusControl]);

  const handleTogglePracticePanRange = useCallback(() => {
    if (isRendering) return;
    const current = Math.max(0, Math.min(200, Number(practicePanRange) || 0));
    const distToMin = current;
    const distToMax = 200 - current;
    setPracticePanRange(distToMax >= distToMin ? 200 : 0);
  }, [isRendering, practicePanRange]);

  const handleTogglePlaybackSpeed = useCallback(() => {
    if (isRendering) return;
    setPlaybackSpeed((previous) => getNextPlaybackSpeed(previous));
  }, [isRendering]);

  const beginSliderDrag = useCallback((event, config) => {
    if (event.button !== 0) return;
    if (event.detail > 1) {
      const lastTap = lastSliderTapRef.current;
      if (lastTap && lastTap.kind === config.kind && (Date.now() - lastTap.timestamp) < 600) {
        pendingDoubleClickRevertRef.current = {
          kind: config.kind,
          initialValue: lastTap.initialValue,
        };
      }
      lastSliderTapRef.current = null;
      return;
    }
    event.preventDefault();
    pendingDoubleClickRevertRef.current = null;
    const {
      kind,
      value,
      min,
      max,
      step,
      disabled,
    } = config;
    if (disabled) return;
    if (kind === 'speed' || kind === 'transpose') {
      void audioManager.ensureStretchNode?.();
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const numMin = Number(min);
    const numMax = Number(max);
    const numStep = Number(step || 1);
    const initialValue = Number(value);
    const hasWidth = Number.isFinite(rect?.width) && rect.width > 0;
    const clickedValue = hasWidth
      ? computeSliderValueFromClientX(event.clientX, rect, numMin, numMax, numStep)
      : initialValue;
    sliderDragRef.current = {
      left: rect.left,
      width: hasWidth ? rect.width : 0,
      startX: event.clientX,
      initialValueBeforeClick: initialValue,
      startValue: clickedValue,
      lastValue: clickedValue,
      moved: false,
      min: numMin,
      max: numMax,
      step: numStep,
      kind,
    };
    const tooltipValue = hasWidth
      ? applySliderDragValue(kind, clickedValue)
      : (kind === 'focus' ? resolvePracticeFocusIndexFromSlider(clickedValue) : clickedValue);
    setSliderDragTooltip({ kind, value: tooltipValue });
    setSliderEditTooltip(null);
  }, [applySliderDragValue, resolvePracticeFocusIndexFromSlider]);

  const formatSliderValue = useCallback((kind, value) => {
    if (kind === 'master') {
      return formatPercentValue(value, { min: 0, max: 100 });
    }
    if (kind === 'metronome') {
      return formatPercentValue(value, { muted: Number(value) <= 0, min: 0, max: 100 });
    }
    if (kind === 'speed') {
      return formatPlaybackSpeedDisplay(value);
    }
    if (kind === 'transpose') {
      return formatPlaybackTranspose(value);
    }
    if (kind === 'focus') {
      return formatPracticeFocusValue(getPracticeFocusStep(value));
    }
    return formatPercentValue(value, { min: 0, max: 200 });
  }, [getPracticeFocusStep]);

  const parseSliderInput = useCallback((kind, rawText) => {
    const text = String(rawText || '').trim();
    if (kind === 'speed') {
      return parsePlaybackSpeedInput(text);
    }
    if (kind === 'transpose') {
      return parsePlaybackTransposeInput(text);
    }
    if (kind === 'master' || kind === 'metronome') {
      if (text.toLowerCase() === 'muted') return 0;
      return parsePercentInput(text, { min: 0, max: 100 });
    }
    if (kind === 'focus') {
      return parsePracticeFocusInput(text, {
        steps: PRACTICE_FOCUS_STEPS,
        numericSteps: PRACTICE_FOCUS_NUMERIC_STEPS,
        minIndex: PRACTICE_FOCUS_MIN_INDEX,
        maxIndex: PRACTICE_FOCUS_MAX_INDEX,
      });
    }
    return parsePercentInput(text, { min: 0, max: 200 });
  }, []);

  const openSliderEdit = useCallback((kind, value, disabled) => {
    const pendingRevert = pendingDoubleClickRevertRef.current;
    pendingDoubleClickRevertRef.current = null;
    if (disabled) return;
    if (kind === 'speed' || kind === 'transpose') {
      void audioManager.ensureStretchNode?.();
    }
    let effectiveValue = value;
    if (pendingRevert && pendingRevert.kind === kind && Number.isFinite(Number(pendingRevert.initialValue))) {
      effectiveValue = pendingRevert.initialValue;
      if (kind === 'master') setVolume(effectiveValue);
      if (kind === 'metronome') setMetronomeVolume(effectiveValue);
      if (kind === 'pan') setPracticePanRange(effectiveValue);
      if (kind === 'speed') {
        setPlaybackSpeed(effectiveValue);
        const current = realtimePlaybackRef.current;
        void audioManager.setPlaybackRate(Number(effectiveValue) || 1.0, current?.project, { forceReschedule: true });
      }
      if (kind === 'transpose') {
        setPlaybackTranspose(effectiveValue);
        void audioManager.setTransposeSemitones(Number(effectiveValue) || 0);
      }
    }
    const editText = kind === 'metronome' && Number(effectiveValue) <= 0
      ? '0%'
      : formatSliderValue(kind, effectiveValue);
    setSliderEditTooltip({
      kind,
      text: editText,
    });
  }, [formatSliderValue]);

  const commitSliderEdit = useCallback(() => {
    if (!sliderEditTooltip) return;
    const nextValue = parseSliderInput(sliderEditTooltip.kind, sliderEditTooltip.text);
    if (nextValue !== null) {
      if (sliderEditTooltip.kind === 'master') setVolume(nextValue);
      if (sliderEditTooltip.kind === 'metronome') setMetronomeVolume(nextValue);
      if (sliderEditTooltip.kind === 'focus') setPracticeFocusControl(nextValue);
      if (sliderEditTooltip.kind === 'pan') setPracticePanRange(nextValue);
      if (sliderEditTooltip.kind === 'speed') setPlaybackSpeed(nextValue);
      if (sliderEditTooltip.kind === 'transpose') {
        setPlaybackTranspose(nextValue);
        if (Math.abs(nextValue) > 1e-4) {
          lastNonZeroTransposeRef.current = nextValue;
          writeControlsSidebarSettings({ lastPlaybackTranspose: nextValue });
        }
        void audioManager.setTransposeSemitones(nextValue);
      }
    }
    setSliderEditTooltip(null);
  }, [parseSliderInput, sliderEditTooltip]);

  const createFolderByName = useCallback(async (name, parentFolderId = undefined, { notify = false } = {}) => {
    const normalized = String(name || '').trim();
    if (!normalized) return null;
    try {
      const targetParentId = parentFolderId !== undefined ? (parentFolderId || null) : (libraryScopeFolderId || null);
      const created = await createPlayerFolder({ name: normalized, parentFolderId: targetParentId }, session);
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Folder created', `“${normalized}” added to Your Library`);
      }
      return created || { name: normalized };
    } catch (createError) {
      setError(createError.message || 'Failed to create folder');
      return null;
    }
  }, [libraryScopeFolderId, refreshPlayerData, session, setError]);

  const handleCreateFolder = useCallback(async () => {
    const name = window.prompt('Folder name');
    await createFolderByName(name);
  }, [createFolderByName]);

  const renameFolderById = useCallback(async (folder, name, { notify = false } = {}) => {
    const normalized = String(name || '').trim();
    if (!folder?.id || !normalized || normalized === folder?.name) return false;
    try {
      await updatePlayerFolder(folder.id, { name: normalized }, session);
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Folder renamed', `Renamed to “${normalized}”`);
      }
      return true;
    } catch (renameError) {
      setError(renameError.message || 'Failed to rename folder');
      return false;
    }
  }, [refreshPlayerData, session, setError]);

  const handleRenameFolder = useCallback(async (folder) => {
    const name = window.prompt('Rename folder', folder?.name || '');
    await renameFolderById(folder, name);
  }, [renameFolderById]);

  const deleteFolderById = useCallback(async (folder, { notify = false } = {}) => {
    if (!folder?.id) return false;
    try {
      await deletePlayerFolder(folder.id, session);
      if (selectedFolderId === folder.id) {
        setSelectedFolderId(null);
      }
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Folder deleted', `Removed “${folder.name || 'Folder'}”`);
      }
      return true;
    } catch (deleteError) {
      setError(deleteError.message || 'Failed to delete folder');
      return false;
    }
  }, [refreshPlayerData, selectedFolderId, session, setError]);

  const handleDeleteFolder = useCallback(async (folder) => {
    if (!window.confirm(`Delete folder "${folder?.name}"? Folder must be empty.`)) return;
    await deleteFolderById(folder);
  }, [deleteFolderById]);

  const createPlaylistByName = useCallback(async (name, folderId = undefined, { select = true, notify = false } = {}) => {
    const normalized = String(name || '').trim();
    if (!normalized) return null;
    try {
      const targetFolderId = folderId !== undefined ? (folderId || null) : (libraryScopeFolderId || null);
      const playlist = await createPlayerPlaylist({ name: normalized, folderId: targetFolderId }, session);
      if (select) {
        setSelectedPlaylistId(playlist?.id || null);
      }
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Playlist created', `“${normalized}” added to Your Library`);
      }
      return playlist || null;
    } catch (createError) {
      setError(createError.message || 'Failed to create playlist');
      return null;
    }
  }, [libraryScopeFolderId, refreshPlayerData, session, setError]);

  const handleCreatePlaylist = useCallback(async () => {
    const name = window.prompt('Playlist name');
    await createPlaylistByName(name);
  }, [createPlaylistByName]);

  const renamePlaylistById = useCallback(async (playlist, name, { notify = false } = {}) => {
    const normalized = String(name || '').trim();
    if (!playlist?.id || !normalized || normalized === playlist?.name) return false;
    try {
      await updatePlayerPlaylist(playlist.id, { name: normalized }, session);
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Playlist renamed', `Renamed to “${normalized}”`);
      }
      return true;
    } catch (renameError) {
      setError(renameError.message || 'Failed to rename playlist');
      return false;
    }
  }, [refreshPlayerData, session, setError]);

  const handleRenamePlaylist = useCallback(async (playlist) => {
    const name = window.prompt('Rename playlist', playlist?.name || '');
    await renamePlaylistById(playlist, name);
  }, [renamePlaylistById]);

  const deletePlaylistById = useCallback(async (playlist, { notify = false } = {}) => {
    if (!playlist?.id) return false;
    try {
      await deletePlayerPlaylist(playlist.id, session);
      if (selectedPlaylistId === playlist.id) {
        setSelectedPlaylistId(null);
      }
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Playlist deleted', `Removed “${playlist.name || 'Playlist'}”`);
      }
      return true;
    } catch (deleteError) {
      setError(deleteError.message || 'Failed to delete playlist');
      return false;
    }
  }, [refreshPlayerData, selectedPlaylistId, session, setError]);

  const handleDeletePlaylist = useCallback(async (playlist) => {
    if (!window.confirm(`Delete playlist "${playlist?.name}"?`)) return;
    await deletePlaylistById(playlist);
  }, [deletePlaylistById]);

  const groupMixOptions = useMemo(() => (
    mixDialog?.snapshot ? buildGroupMixOptions(mixDialog.snapshot) : []
  ), [mixDialog]);

  const partMixSections = useMemo(() => (
    mixDialog?.snapshot ? buildPartMixSections(mixDialog.snapshot) : []
  ), [mixDialog]);

  const mixTypeOptions = useMemo(() => (
    mixDialog?.snapshot ? buildMixCategoryOptions(mixDialog.snapshot) : []
  ), [mixDialog]);

  const mixPlacementOptions = useMemo(() => ([
    { value: '__root__', label: 'My Library' },
    ...playlists.map((playlist) => ({ value: `playlist:${playlist.id}`, label: playlist.name })),
  ]), [playlists]);

  const mixDialogStep = useMemo(() => {
    if (!mixDialog) return null;
    if (mixDialog.status === 'loading') return 'loading';
    if (mixDialog.status === 'saving') return 'saving';
    if (!mixDialog.mixTypeId) return 'type';
    if (mixDialog.mixTypeId === 'group' && !mixDialog.presetId) return 'group';
    if (mixDialog.mixTypeId === 'part' && !mixDialog.presetId) return 'part';
    return 'details';
  }, [mixDialog]);

  const promptCreateMixFromProject = useCallback(async (projectLike, options = {}) => {
    const projectId = String(projectLike?.projectId || projectLike?.id || '').trim();
    if (!projectId) return false;
    if (projectLike?.canCreateMixes === false) {
      throw new Error('You cannot create mixes from this project');
    }
    const defaultPlacement = String(options?.defaultPlacement || '__root__').trim() || '__root__';
    setMixDialog({
      status: 'loading',
      projectId,
      projectLike,
      snapshot: null,
      mixTypeId: null,
      groupIds: [],
      presetId: null,
      presetVariantKey: null,
      mixLabel: '',
      placement: defaultPlacement,
      name: '',
    });
    try {
      const payload = await bootstrapServerProject(projectId, session, 0, { purpose: 'player' });
      const snapshot = payload?.snapshot || {};
      const availableMixTypes = buildMixCategoryOptions(snapshot);
      if (!availableMixTypes.length) {
        throw new Error('No mix options are available for this project.');
      }
      setMixDialog({
        status: 'ready',
        projectId,
        projectLike,
        snapshot,
        mixTypeId: null,
        groupIds: [],
        presetId: null,
        presetVariantKey: null,
        mixLabel: '',
        placement: defaultPlacement,
        name: '',
      });
      return true;
    } catch (mixError) {
      setMixDialog(null);
      throw mixError;
    }
  }, [session]);

  const handleSelectMixType = useCallback((mixTypeId) => {
    setMixDialog((previous) => {
      if (!previous || previous.status !== 'ready') return previous;
      if (mixTypeId === 'tutti') {
        const mixLabel = 'Tutti';
        return {
          ...previous,
          mixTypeId,
          groupIds: [],
          presetId: EXPORT_PRESETS.TUTTI,
          presetVariantKey: null,
          mixLabel,
          name: buildDefaultMixName(previous.projectLike, mixLabel),
        };
      }
      return {
        ...previous,
        mixTypeId,
        groupIds: [],
        presetId: null,
        presetVariantKey: null,
        mixLabel: '',
        name: '',
      };
    });
  }, []);

  const handleCreateAdvancedMixFromDialog = useCallback(async () => {
    if (!mixDialog || mixDialog.status !== 'ready') return;
    const name = buildDefaultMixName(mixDialog.projectLike, 'Advanced Mix');
    setError('');
    setMixDialog((previous) => (previous ? { ...previous, status: 'saving' } : previous));
    try {
      const createdMix = await createVirtualMix({
        projectId: mixDialog.projectId,
        name,
        presetId: ADVANCED_MIX_PRESET_ID,
        presetVariantKey: null,
        advancedMix: {},
        folderId: null,
      }, session);
      setMixDialog(null);
      await refreshPlayerData();
      if (typeof onOpenAdvancedMix === 'function') {
        audioManager.stop();
        setIsPlaying(false);
        await onOpenAdvancedMix(createdMix);
      }
    } catch (createError) {
      setError(createError.message || 'Failed to create advanced mix');
      setMixDialog((previous) => (previous ? { ...previous, status: 'ready' } : previous));
    }
  }, [mixDialog, onOpenAdvancedMix, refreshPlayerData, session, setError]);

  const handleToggleMixGroup = useCallback((groupId) => {
    setMixDialog((previous) => {
      if (!previous || previous.status !== 'ready') return previous;
      const maxSelection = groupMixOptions.length === 3 ? 2 : 1;
      const currentSelection = Array.isArray(previous.groupIds) ? previous.groupIds : [];
      const isSelected = currentSelection.includes(groupId);
      let nextGroupIds = currentSelection;
      if (isSelected) {
        nextGroupIds = currentSelection.filter((candidate) => candidate !== groupId);
      } else if (currentSelection.length < maxSelection) {
        nextGroupIds = [...currentSelection, groupId];
      } else {
        nextGroupIds = [groupId];
      }
      return {
        ...previous,
        groupIds: nextGroupIds,
        presetId: null,
        presetVariantKey: null,
        mixLabel: '',
        name: '',
      };
    });
  }, [groupMixOptions.length]);

  const handleConfirmGroupSelection = useCallback(() => {
    setMixDialog((previous) => {
      if (!previous || previous.status !== 'ready') return previous;
      const resolved = resolveGroupMixSelection(groupMixOptions, previous.groupIds);
      if (!resolved) return previous;
      return {
        ...previous,
        presetId: resolved.presetId,
        presetVariantKey: null,
        mixLabel: resolved.mixLabel,
        name: buildDefaultMixName(previous.projectLike, resolved.mixLabel),
      };
    });
  }, [groupMixOptions]);

  const handleSelectPartPreset = useCallback((partOption) => {
    if (!partOption) return;
    setMixDialog((previous) => {
      if (!previous || previous.status !== 'ready') return previous;
      return {
        ...previous,
        presetId: partOption.presetId,
        presetVariantKey: partOption.presetVariantKey,
        mixLabel: partOption.label,
        name: buildDefaultMixName(previous.projectLike, partOption.label),
      };
    });
  }, []);

  const handleMixDialogBack = useCallback(() => {
    setMixDialog((previous) => {
      if (!previous || previous.status !== 'ready') return previous;
      if (previous.mixTypeId === 'group' && previous.presetId) {
        return {
          ...previous,
          presetId: null,
          presetVariantKey: null,
          mixLabel: '',
          name: '',
        };
      }
      if (previous.mixTypeId === 'part' && previous.presetId) {
        return {
          ...previous,
          presetId: null,
          presetVariantKey: null,
          mixLabel: '',
          name: '',
        };
      }
      return {
        ...previous,
        mixTypeId: null,
        groupIds: [],
        presetId: null,
        presetVariantKey: null,
        mixLabel: '',
        name: '',
      };
    });
  }, []);

  const handleCreateMixFromDialog = useCallback(async () => {
    if (!mixDialog || mixDialog.status !== 'ready' || !mixDialog.presetId) return;
    const normalizedMixName = String(mixDialog.name || '').trim();
    if (!normalizedMixName) {
      setError('Mix name is required.');
      return;
    }
    const placementRaw = String(mixDialog.placement || '__root__');
    setError('');
    setMixDialog((previous) => (previous ? { ...previous, status: 'saving' } : previous));
    try {
      const createdMix = await createVirtualMix({
        projectId: mixDialog.projectId,
        name: normalizedMixName,
        presetId: mixDialog.presetId,
        presetVariantKey: mixDialog.presetVariantKey,
        folderId: null,
      }, session);

      let destinationLabel = 'My Library';
      let placementWarning = '';
      if (placementRaw.startsWith('playlist:')) {
        const playlistId = placementRaw.slice('playlist:'.length);
        if (playlistId) {
          await addPlayerPlaylistItem(playlistId, createdMix.id, session);
          const targetPl = playlists.find((candidate) => String(candidate.id) === String(playlistId));
          destinationLabel = targetPl?.name || 'playlist';
        }
      } else if (placementRaw.startsWith('newPlaylist:')) {
        const newPlaylistName = placementRaw.slice('newPlaylist:'.length).trim();
        if (newPlaylistName) {
          try {
            const createdPlaylist = await createPlayerPlaylist({ name: newPlaylistName, folderId: null }, session);
            if (createdPlaylist?.id) {
              await addPlayerPlaylistItem(createdPlaylist.id, createdMix.id, session);
              destinationLabel = createdPlaylist.name || newPlaylistName;
            }
          } catch {
            placementWarning = 'Mix saved to My Library, but the new playlist could not be created.';
          }
        }
      }

      setMixDialog(null);
      await refreshPlayerData();
      if (placementWarning) {
        notifyWarning('Mix saved to My Library', placementWarning);
      } else {
        notifySuccess('Mix created', `“${normalizedMixName}” saved to ${destinationLabel}`);
      }
    } catch (createError) {
      setError(createError.message || 'Failed to create mix');
      setMixDialog((previous) => (previous ? { ...previous, status: 'ready' } : previous));
    }
  }, [mixDialog, playlists, refreshPlayerData, session, setError]);

  const deleteMixById = useCallback(async (mix, { notify = false } = {}) => {
    if (!mix?.id) return false;
    try {
      await deleteVirtualMix(mix.id, session);
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Mix deleted', `Removed “${mix.name || 'Mix'}”`);
      }
      return true;
    } catch (deleteError) {
      setError(deleteError.message || 'Failed to delete mix');
      return false;
    }
  }, [refreshPlayerData, session, setError]);

  const handleDeleteMix = useCallback(async (mix) => {
    if (!window.confirm(`Delete mix "${mix?.name}"?`)) return;
    await deleteMixById(mix);
  }, [deleteMixById]);

  const renameMixById = useCallback(async (mix, name, { notify = false } = {}) => {
    const normalized = String(name || '').trim();
    if (!mix?.id || !normalized || normalized === mix?.name) return false;
    try {
      await updateVirtualMix(mix.id, { name: normalized }, session);
      await refreshPlayerData();
      if (notify) {
        notifySuccess('Mix renamed', `Renamed to “${normalized}”`);
      }
      return true;
    } catch (renameError) {
      setError(renameError.message || 'Failed to rename mix');
      return false;
    }
  }, [refreshPlayerData, session, setError]);

  const handleRenameMix = useCallback(async (mix) => {
    const name = window.prompt('Rename mix', mix?.name || '');
    await renameMixById(mix, name);
  }, [renameMixById]);

  const activeQueueItem = currentPlaybackItem;
  const hasCurrentLyrics = hasPlayerLyrics(currentPlaybackLyrics);
  const handleToggleLyricsView = () => {
    if (!hasCurrentLyrics) return;
    if (effectiveMainPanelView === 'settings') {
      setMainPanelView('library');
      if (!lyricsViewOpen) {
        setLyricsViewOpen(true);
      }
      return;
    }
    if (!lyricsViewOpen && !inRouter) setMainPanelView('library');
    setLyricsViewOpen((open) => !open);
  };
  const defaultTuttiCollectionId = defaultTuttiShowId ? `show:${defaultTuttiShowId}` : 'tutti';
  const selectedPlaylist = playlists.find((playlist) => String(playlist.id) === String(effectiveSelectedPlaylistId)) || null;
  const loopLabel = loopMode === PLAYER_LOOP_MODES.OFF
    ? 'Loop off'
    : (loopMode === PLAYER_LOOP_MODES.ALL ? 'Loop all' : 'Loop one');
  const LoopIcon = loopMode === PLAYER_LOOP_MODES.ONE ? Repeat1 : Repeat;
  const loopButtonClass = loopMode === PLAYER_LOOP_MODES.OFF
    ? 'text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)]'
    : 'text-[var(--player-accent-text)] hover:text-[var(--player-accent-hover)]';
  const shuffleButtonClass = shuffleEnabled
    ? 'text-[var(--player-accent-text)] hover:text-[var(--player-accent-hover)]'
    : 'text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)]';
  const isMuted = volume <= 0;
  const isMetronomeMuted = metronomeVolume <= 0;
  const VolumeIcon = isMuted ? VolumeX : Volume2;
  const hasActiveSong = Boolean(
    currentPlaybackItem
    || realtimePlaybackRef.current?.item
  );
  const practiceControlItem = realtimePlaybackRef.current?.item || currentPlaybackItem;
  const practiceControlsEnabled = Boolean(
    hasActiveSong && (
      hasRealtimeHighlightedTracks !== null
        ? hasRealtimeHighlightedTracks
        : hasHighlightedTracksForMix(null, practiceControlItem)
    )
  );
  const metronomeControlsEnabled = Boolean(hasActiveSong && hasRealtimeMetronome);
  const speedControlsEnabled = true;
  const transposeControlsEnabled = Boolean(audioSettings?.playbackSpeedSettings?.showTransposeControl);
  const focusControlDisabled = !practiceControlsEnabled || isRendering;
  const focusStep = getPracticeFocusStep(practiceFocusControl);
  const focusSliderPosition = getPracticeFocusSliderPosition(practiceFocusControl);
  const panControlDisabled = !practiceControlsEnabled
    || isRendering
    || focusStep === 'omitted'
    || focusStep === 'solo';
  const visualPanRangeValue = sliderDragTooltip?.kind === 'pan'
    ? Math.max(0, Math.min(200, Number(sliderDragTooltip.value) || 0))
    : Math.max(0, Math.min(200, Number(practicePanRange) || 0));
  const practicePanRangePercent = (visualPanRangeValue / 200) * 100;
  const practicePanFocusAxisValue = 200 - (visualPanRangeValue / 2);
  const practicePanFocusAxisPercent = (practicePanFocusAxisValue / 200) * 100;
  const practicePanKnobPixel = Math.max(
    0,
    Math.min(PAN_INNER_TRACK_WIDTH_PX, Math.round((practicePanRangePercent / 100) * PAN_INNER_TRACK_WIDTH_PX))
  );
  const practicePanFocusAxisPixel = Math.max(
    0,
    Math.min(PAN_INNER_TRACK_WIDTH_PX, Math.round((practicePanFocusAxisPercent / 100) * PAN_INNER_TRACK_WIDTH_PX))
  );
  const PAN_HIGHLIGHT_LEFT_OFFSET_PERCENT = 8.125;
  const PAN_HIGHLIGHT_INNER_SPAN_PERCENT = 100 - (2 * PAN_HIGHLIGHT_LEFT_OFFSET_PERCENT);
  const practicePanHighlightPercent = Math.max(
    0,
    Math.min(
      100,
      PAN_HIGHLIGHT_LEFT_OFFSET_PERCENT
        + (practicePanRangePercent * (PAN_HIGHLIGHT_INNER_SPAN_PERCENT / 100))
    )
  );
  const practicePanHighlightPixel = Math.max(
    0,
    Math.min(PAN_TRACK_WIDTH_PX, Math.round((practicePanHighlightPercent / 100) * PAN_TRACK_WIDTH_PX))
  );
  const showPanRangeHighlight = sliderDragTooltip?.kind === 'pan' && !panControlDisabled;
  const showPanFocusAxisMarker = sliderDragTooltip?.kind === 'pan' && !panControlDisabled;
  const FocusIcon = focusStep === 'omitted'
    ? HeadphoneOff
    : (focusStep === 'solo' ? Headphones : Scale);

  const handleFocusSliderClick = useCallback((event) => {
    if (focusControlDisabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const relative = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const clamped = Math.max(0, Math.min(100, relative));
    const nextFocusIndex = resolvePracticeFocusIndexFromSlider(clamped);
    setPracticeFocusControl(nextFocusIndex);
    beginSliderDrag(event, {
      kind: 'focus',
      value: getPracticeFocusSliderPosition(nextFocusIndex),
      min: 0,
      max: 100,
      step: 1,
      disabled: false,
    });
  }, [beginSliderDrag, focusControlDisabled, getPracticeFocusSliderPosition, resolvePracticeFocusIndexFromSlider]);

  useEffect(() => {
    if (panControlDisabled && sliderDragTooltip?.kind === 'pan') {
      setSliderDragTooltip(null);
    }
  }, [panControlDisabled, sliderDragTooltip]);

  useEffect(() => {
    setPlaylistDragState(null);
  }, [selectedPlaylistId]);

  const handleCycleLoopMode = useCallback(() => {
    setLoopMode((previous) => {
      if (previous === PLAYER_LOOP_MODES.OFF) return PLAYER_LOOP_MODES.ALL;
      if (previous === PLAYER_LOOP_MODES.ALL) return PLAYER_LOOP_MODES.ONE;
      return PLAYER_LOOP_MODES.OFF;
    });
  }, []);

  const handleLibraryScopeChange = useCallback((folderId) => {
    const nextFolderId = folderId || null;
    setLibraryScopeFolderId(nextFolderId);
    if (!nextFolderId) {
      setSelectedFolderId(null);
      if (inRouter) {
        navigate('/player');
      }
    } else if (inRouter) {
      navigate(`/player/folders/${nextFolderId}`);
    }
  }, [inRouter, navigate]);

  const handlePlayLibraryMix = useCallback(async (mix) => {
    if (!mix) return;
    const mixFolderId = mix.folderId || null;
    const nextQueue = buildMyDeviceQueue(myMixes, mixFolderId);
    const queueIndex = nextQueue.findIndex((candidate) => String(candidate.mixId || '') === String(mix.id));
    if (queueIndex < 0) return;
    await playCollectionAtIndex({
      collectionType: PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES,
      collectionId: mixFolderId || 'root',
      queue: nextQueue,
      index: queueIndex,
    });
  }, [myMixes, playCollectionAtIndex]);

  const handlePlayLibraryPlaylist = useCallback(async (playlist) => {
    if (!playlist?.id) return;
    const rawItems = playlistItemsByPlaylistId[playlist.id]
      || playlistItemsByPlaylistId[String(playlist.id)]
      || [];
    const queue = buildPlaylistQueueItems(rawItems, playlist.id);
    if (!queue.length) return;
    await playCollectionAtIndex({
      collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
      collectionId: String(playlist.id),
      queue,
      index: 0,
    });
  }, [playCollectionAtIndex, playlistItemsByPlaylistId]);

  const handlePlayLibraryFolder = useCallback(async (folder, sortOptions = {}) => {
    if (!folder?.id) return;
    const resolved = resolveFirstPlayableEntryInFolder({
      folderId: folder.id,
      folders,
      playlists,
      myMixes,
      playlistItemsByPlaylistId,
      sort: sortOptions?.sort,
      sortReversed: Boolean(sortOptions?.sortReversed),
    });
    if (!resolved) return;
    if (resolved.kind === 'playlist' && resolved.playlist?.id && resolved.queue?.length) {
      await playCollectionAtIndex({
        collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
        collectionId: String(resolved.playlist.id),
        queue: resolved.queue,
        index: resolved.index || 0,
      });
      return;
    }
    if (resolved.kind === 'mix' && resolved.mix) {
      await handlePlayLibraryMix(resolved.mix);
    }
  }, [folders, handlePlayLibraryMix, myMixes, playCollectionAtIndex, playlistItemsByPlaylistId, playlists]);

  const handleSelectLibraryEntry = useCallback((entry) => {
    if (!entry) return;
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    if (!inRouter) setMainPanelView('library');
    if (searchDraftRef.current) {
      setSearchDraft('');
      lastSyncedSearchQueryRef.current = '';
    }
    if (entry.kind === 'folder') {
      const folderId = entry.folder?.id || null;
      setLibraryScopeFolderId(folderId);
      setSelectedFolderId(folderId);
      setSelectedPlaylistId(null);
      handleSelectCollection(PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES, folderId || 'root');
      if (inRouter && folderId) {
        navigate(`/player/folders/${folderId}`);
      }
      return;
    }
    if (entry.kind === 'playlist' && entry.playlist?.id) {
      setSelectedPlaylistId(entry.playlist.id);
      setSelectedFolderId(null);
      handleSelectCollection(PLAYER_COLLECTION_TYPES.PLAYLIST, entry.playlist.id);
      if (inRouter) {
        navigate(`/player/playlists/${entry.playlist.id}`);
      }
      return;
    }
    if (entry.kind === 'mix' && entry.mix) {
      // A mix saved directly in Library root starts playing directly on single click.
      if (!entry.mix.folderId) {
        void handlePlayLibraryMix(entry.mix);
      }
    }
  }, [handlePlayLibraryMix, handleSelectCollection, inRouter, navigate]);

  const handleClearSearch = useCallback(() => {
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    lastSyncedSearchQueryRef.current = '';
    lastSyncedSearchTypeRef.current = PLAYER_SEARCH_TYPES.ALL;
    setSearchDraft('');
    setSearchType(PLAYER_SEARCH_TYPES.ALL);
    setFocusedSearchCreditId(null);
    if (!inRouter) setMainPanelView('library');
    if (inRouter && !isMobile && isSearchRoute) navigate('/player', { replace: true });
  }, [inRouter, isMobile, isSearchRoute, navigate]);

  const handleSubmitSearch = useCallback((query) => {
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    const nextQuery = String(query || '').trim();
    if (!nextQuery) {
      handleClearSearch();
      return;
    }
    setSearchDraft(nextQuery);
    lastSyncedSearchQueryRef.current = nextQuery;
    if (!inRouter) setMainPanelView('search');
    void ensureSearchCredits();
    if (inRouter && !isMobile) {
      navigate(`/player/search?q=${encodeURIComponent(nextQuery)}&type=${encodeURIComponent(searchTypeRef.current)}`, { replace: isSearchRoute });
    }
  }, [ensureSearchCredits, handleClearSearch, inRouter, isMobile, isSearchRoute, navigate]);

  const handleSearchInputChange = useCallback((next) => {
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    setSearchDraft(next);
    setFocusedSearchCreditId(null);

    const trimmed = String(next || '').trim();
    if (!trimmed) {
      lastSyncedSearchQueryRef.current = '';
      lastSyncedSearchTypeRef.current = PLAYER_SEARCH_TYPES.ALL;
      setSearchType(PLAYER_SEARCH_TYPES.ALL);
      if (!inRouter) setMainPanelView('library');
      if (inRouter && !isMobile && isSearchRoute) navigate('/player', { replace: true });
      return;
    }

    if (!inRouter) setMainPanelView('search');
    void ensureSearchCredits();

    if (inRouter && !isMobile) {
      if (!isSearchRoute) {
        lastSyncedSearchQueryRef.current = trimmed;
        navigate(`/player/search?q=${encodeURIComponent(trimmed)}&type=${encodeURIComponent(searchTypeRef.current)}`);
      } else {
        searchDebounceTimerRef.current = setTimeout(() => {
          lastSyncedSearchQueryRef.current = trimmed;
          navigate(`/player/search?q=${encodeURIComponent(trimmed)}&type=${encodeURIComponent(searchTypeRef.current)}`, { replace: true });
        }, 300);
      }
    }
  }, [ensureSearchCredits, inRouter, isMobile, isSearchRoute, navigate]);

  const handleSearchTypeChange = useCallback((nextType) => {
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    setSearchType(nextType);
    lastSyncedSearchTypeRef.current = nextType;
    if (inRouter && !isMobile) {
      const q = searchDraftRef.current.trim();
      lastSyncedSearchQueryRef.current = q;
      navigate(`/player/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(nextType)}`, { replace: true });
    }
  }, [inRouter, isMobile, navigate]);

  const playSearchMix = useCallback(async (mix, collectionType, collectionId, index) => {
    let queue = [];
    if (collectionType === PLAYER_COLLECTION_TYPES.TUTTI) {
      const showId = String(collectionId || '').startsWith('show:')
        ? String(collectionId).slice('show:'.length)
        : (mix?.showId || '');
      const show = tuttiShows.find((candidate) => String(candidate.id) === String(showId)) || null;
      queue = buildShowQueueItems(show);
    } else if (collectionType === PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES) {
      const folderId = collectionId && collectionId !== 'root' ? collectionId : null;
      queue = buildMyDeviceQueue(myMixes, folderId);
    } else if (collectionType === PLAYER_COLLECTION_TYPES.PLAYLIST && collectionId) {
      const rawItems = playlistItemsByPlaylistId[collectionId]
        || playlistItemsByPlaylistId[String(collectionId)]
        || [];
      queue = buildPlaylistQueueItems(rawItems, collectionId);
    } else if (collectionType === PLAYER_COLLECTION_TYPES.GLOBAL) {
      queue = globalQueue;
    }

    const fallbackItem = createQueueItemFromMix(mix, collectionType, collectionId);
    if (!queue.length && !fallbackItem) return;
    const resolvedQueue = queue.length ? queue : [fallbackItem];
    const resolvedIndex = queue.length
      ? Math.max(0, Math.min(queue.length - 1, Number(index) || 0))
      : 0;

    setMainPanelView('library');
    await playCollectionAtIndex({
      collectionType,
      collectionId,
      queue: resolvedQueue,
      index: resolvedIndex,
    });
  }, [globalQueue, myMixes, playCollectionAtIndex, playlistItemsByPlaylistId, tuttiShows]);

  const handleNavigateToShow = useCallback((showId) => {
    const normalizedShowId = String(showId || '').trim();
    if (!normalizedShowId) return;
    if (!tuttiShows.some((candidate) => String(candidate.id) === normalizedShowId)) return;
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    if (!inRouter) setMainPanelView('library');
    setLyricsViewOpen(false);
    setSearchDraft('');
    lastSyncedSearchQueryRef.current = '';
    setSelectedPlaylistId(null);
    setSelectedFolderId(null);
    setLibraryScopeFolderId(null);
    handleSelectCollection(PLAYER_COLLECTION_TYPES.TUTTI, `show:${normalizedShowId}`);
    if (inRouter) {
      navigate(`/player/shows/${encodeURIComponent(normalizedShowId)}`);
    }
  }, [handleSelectCollection, inRouter, navigate, tuttiShows]);

  const handleSearchSelect = useCallback(async (item) => {
    if (!item) return;
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    if (item.type === 'show' && item.payload?.id) {
      handleNavigateToShow(item.payload.id);
      return;
    }
    if (item.type === 'song' && item.payload) {
      const mix = item.payload;
      const showId = String(mix.showId || 'unknown-show');
      const collectionId = `show:${showId}`;
      const show = tuttiShows.find((candidate) => String(candidate.id) === showId);
      const index = (show?.mixes || tuttiMixes).findIndex((candidate) => (
        String(candidate.projectId || candidate.id) === String(mix.projectId || mix.id)
      ));
      if (!inRouter) setMainPanelView('library');
      setSearchDraft('');
      lastSyncedSearchQueryRef.current = '';
      setSelectedPlaylistId(null);
      setSelectedFolderId(null);
      setLibraryScopeFolderId(null);
      if (inRouter && showId) {
        navigate(`/player/shows/${showId}?play=${mix.projectId || mix.id}`);
        return;
      }
      await playSearchMix(mix, PLAYER_COLLECTION_TYPES.TUTTI, collectionId, index >= 0 ? index : 0);
      return;
    }
    if (item.type === 'mix' && item.payload) {
      if (!inRouter) setMainPanelView('library');
      setSearchDraft('');
      lastSyncedSearchQueryRef.current = '';
      const mix = item.payload;
      const ownedIndex = myMixes.findIndex((candidate) => String(candidate.id) === String(mix.id));
      if (ownedIndex >= 0) {
        const folderId = mix.folderId || null;
        const folderMixes = myMixes.filter((candidate) => (candidate.folderId || null) === folderId);
        const index = folderMixes.findIndex((candidate) => String(candidate.id) === String(mix.id));
        await playSearchMix(mix, PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES, folderId || 'root', index >= 0 ? index : 0);
        return;
      }
      const globalIndex = globalMixes.findIndex((candidate) => String(candidate.id) === String(mix.id));
      if (globalIndex >= 0) {
        await playSearchMix(mix, PLAYER_COLLECTION_TYPES.GLOBAL, 'global', globalIndex);
      }
      return;
    }
    if (item.type === 'playlist' && item.payload?.id) {
      if (!inRouter) setMainPanelView('library');
      setSearchDraft('');
      lastSyncedSearchQueryRef.current = '';
      if (inRouter) {
        navigate(`/player/playlists/${item.payload.id}`);
        return;
      }
      handleSelectLibraryEntry({ kind: 'playlist', playlist: item.payload });
      return;
    }
    if (item.type === 'folder' && item.payload?.id) {
      if (!inRouter) setMainPanelView('library');
      setSearchDraft('');
      lastSyncedSearchQueryRef.current = '';
      if (inRouter) {
        navigate(`/player/folders/${item.payload.id}`);
        return;
      }
      handleSelectLibraryEntry({ kind: 'folder', folder: item.payload });
      return;
    }
    if (item.type === 'credit') {
      setSearchType(PLAYER_SEARCH_TYPES.CREDITS);
      lastSyncedSearchTypeRef.current = PLAYER_SEARCH_TYPES.CREDITS;
      setFocusedSearchCreditId(item.id);
      if (!inRouter) setMainPanelView('search');
      void ensureSearchCredits();
      if (inRouter && !isMobile) {
        const q = searchDraftRef.current.trim();
        lastSyncedSearchQueryRef.current = q;
        navigate(`/player/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(PLAYER_SEARCH_TYPES.CREDITS)}`, { replace: true });
      }
    }
  }, [
    ensureSearchCredits,
    globalMixes,
    handleNavigateToShow,
    handleSelectCollection,
    handleSelectLibraryEntry,
    isMobile,
    myMixes,
    playSearchMix,
    tuttiMixes,
    tuttiShows,
    inRouter,
    navigate,
  ]);

  const handleSearchPlay = useCallback(async (item) => {
    await handleSearchSelect(item);
  }, [handleSearchSelect]);

  const previousPathnameRef = useRef(inRouter ? location.pathname : '/player');
  useEffect(() => {
    if (!inRouter) return;
    if (previousPathnameRef.current !== location.pathname) {
      previousPathnameRef.current = location.pathname;
      if (!isSearchRoute && searchDraftRef.current) {
        setSearchDraft('');
        lastSyncedSearchQueryRef.current = '';
      }
    }
  }, [inRouter, location.pathname, isSearchRoute]);

  useEffect(() => {
    if (!inRouter || loading || !hasLoadedPlayerData) return;

    if (routePlaylistId) {
      const found = playlists.some((p) => String(p.id) === String(routePlaylistId));
      if (found) {
        if (
          String(selectedPlaylistId) !== String(routePlaylistId)
          || activeCollectionType !== PLAYER_COLLECTION_TYPES.PLAYLIST
        ) {
          setSelectedPlaylistId(routePlaylistId);
          setSelectedFolderId(null);
          setLibraryScopeFolderId(null);
          setActiveCollectionType(PLAYER_COLLECTION_TYPES.PLAYLIST);
          setActiveCollectionId(routePlaylistId);
        }
      } else {
        setError('Playlist not found or private.');
        navigate('/player', { replace: true });
      }
      return;
    }

    if (routeFolderId) {
      const found = folders.some((f) => String(f.id) === String(routeFolderId));
      if (found) {
        if (String(selectedFolderId) !== String(routeFolderId) || String(libraryScopeFolderId) !== String(routeFolderId)) {
          setLibraryScopeFolderId(routeFolderId);
          setSelectedFolderId(routeFolderId);
          setSelectedPlaylistId(null);
          setActiveCollectionType(PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES);
          setActiveCollectionId(routeFolderId);
        }
      } else {
        setError('Folder not found or private.');
        navigate('/player', { replace: true });
      }
      return;
    }

    if (routeShowId) {
      const found = tuttiShows.some((s) => String(s.id) === String(routeShowId));
      if (found) {
        const targetId = `show:${routeShowId}`;
        if (activeCollectionId !== targetId || activeCollectionType !== PLAYER_COLLECTION_TYPES.TUTTI) {
          setSelectedPlaylistId(null);
          setSelectedFolderId(null);
          setLibraryScopeFolderId(null);
          setActiveCollectionType(PLAYER_COLLECTION_TYPES.TUTTI);
          setActiveCollectionId(targetId);
        }
      } else {
        navigate('/player', { replace: true });
      }
      return;
    }

    if (isSearchRoute) {
      const q = routerSearchParams?.get('q') ?? '';
      if (q !== lastSyncedSearchQueryRef.current) {
        lastSyncedSearchQueryRef.current = q;
        if (q !== searchDraftRef.current) {
          setSearchDraft(q);
        }
      }
      const t = routerSearchParams?.get('type') || PLAYER_SEARCH_TYPES.ALL;
      if (t !== lastSyncedSearchTypeRef.current) {
        lastSyncedSearchTypeRef.current = t;
        if (t !== searchTypeRef.current) {
          setSearchType(t);
        }
      }
      return;
    }

    if (isExactPlayerRoot) {
      if (selectedPlaylistId || selectedFolderId) {
        setSelectedPlaylistId(null);
        setSelectedFolderId(null);
        setLibraryScopeFolderId(null);
        setActiveCollectionType(PLAYER_COLLECTION_TYPES.TUTTI);
        setActiveCollectionId(defaultTuttiCollectionId);
      }
    }
  }, [
    inRouter,
    loading,
    hasLoadedPlayerData,
    routePlaylistId,
    routeFolderId,
    routeShowId,
    isSearchRoute,
    isExactPlayerRoot,
    playlists,
    folders,
    tuttiShows,
    selectedPlaylistId,
    selectedFolderId,
    libraryScopeFolderId,
    activeCollectionId,
    activeCollectionType,
    routerSearchParams,
    defaultTuttiCollectionId,
    navigate,
    setError,
  ]);

  const playParam = routerSearchParams?.get('play');
  const playHandledRef = useRef('');

  useEffect(() => {
    if (!hasLoadedPlayerData || !session || playParam) return;
    const scope = getLastPlayedUserScope(session);
    if (restoredLastPlayedScopeRef.current === scope) return;
    restoredLastPlayedScopeRef.current = scope;
    if (currentPlaybackItemRef.current || isPlayingRef.current || isRendering) return;

    const saved = readLastPlayedState(session);
    if (!saved) return;
    const restored = resolveRestoredPlayback(saved, {
      playlists,
      playlistItemsByPlaylistId,
      myMixes,
      tuttiShows,
      globalMixes,
    });
    if (!restored) {
      clearLastPlayedState(session);
      return;
    }

    playbackCollectionRef.current = {
      type: restored.collectionType,
      id: restored.collectionId,
    };
    playbackQueueRef.current = restored.queue;
    playbackIndexRef.current = restored.index;
    currentPlaybackItemRef.current = restored.item;
    currentTimeSecRef.current = restored.positionSec;
    durationSecRef.current = restored.durationSec;

    setPlaybackCollectionType(restored.collectionType);
    setPlaybackCollectionId(restored.collectionId);
    setPlaybackIndex(restored.index);
    setCurrentPlaybackItem(restored.item);
    setCurrentTimeSec(restored.positionSec);
    setDurationSec(restored.durationSec);
  }, [
    globalMixes,
    hasLoadedPlayerData,
    isRendering,
    myMixes,
    playParam,
    playlistItemsByPlaylistId,
    playlists,
    session,
    tuttiShows,
  ]);

  useEffect(() => {
    if (!playParam || loading || !inRouter) return;
    if (playHandledRef.current === playParam) return;
    playHandledRef.current = playParam;

    const clearPlayParam = () => {
      if (setRouterSearchParams && routerSearchParams) {
        const next = new URLSearchParams(routerSearchParams);
        next.delete('play');
        setRouterSearchParams(next, { replace: true });
      }
    };

    // 1. Look in viewedQueueItems
    const queueIndex = viewedQueueItems.findIndex((item) => (
      String(item.mixId || item.id || item.projectId) === String(playParam)
    ));
    if (queueIndex >= 0) {
      const targetItem = viewedQueueItems[queueIndex];
      void playCollectionAtIndex({
        collectionType: targetItem.collectionType || activeCollectionType,
        collectionId: targetItem.collectionId || activeCollectionId,
        queue: viewedQueueItems,
        index: queueIndex,
      });
      clearPlayParam();
      return;
    }

    // 2. Look in myMixes or globalMixes
    const userMix = [...myMixes, ...globalMixes].find((m) => (
      String(m.id) === String(playParam) || String(m.projectId) === String(playParam)
    ));
    if (userMix) {
      const isOwned = myMixes.some((m) => String(m.id) === String(userMix.id));
      if (isOwned) {
        const folderId = userMix.folderId || null;
        const queue = buildMyDeviceQueue(myMixes, folderId);
        const idx = Math.max(0, queue.findIndex((c) => String(c.mixId || '') === String(userMix.id)));
        void playCollectionAtIndex({
          collectionType: PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES,
          collectionId: folderId || 'root',
          queue,
          index: idx,
        });
      } else {
        const idx = Math.max(0, globalQueue.findIndex((c) => String(c.mixId || '') === String(userMix.id)));
        void playCollectionAtIndex({
          collectionType: PLAYER_COLLECTION_TYPES.GLOBAL,
          collectionId: 'global',
          queue: globalQueue,
          index: idx,
        });
      }
      clearPlayParam();
      return;
    }

    // 3. Look in tuttiMixes (fallback for private mix)
    const tuttiMatch = tuttiMixes.find((m) => (
      String(m.projectId) === String(playParam) || String(m.id) === String(playParam)
    ));
    if (tuttiMatch) {
      setError('Private mix unavailable. Playing original Tutti track.');
      const showId = String(tuttiMatch.showId || 'unknown-show');
      const show = tuttiShows.find((s) => String(s.id) === showId);
      const idx = (show?.mixes || tuttiMixes).findIndex((candidate) => (
        String(candidate.projectId || candidate.id) === String(tuttiMatch.projectId || tuttiMatch.id)
      ));
      playSearchMix(tuttiMatch, PLAYER_COLLECTION_TYPES.TUTTI, `show:${showId}`, idx >= 0 ? idx : 0);
      clearPlayParam();
      return;
    }

    // Not found
    clearPlayParam();
  }, [
    playParam,
    loading,
    inRouter,
    activeCollectionId,
    activeCollectionType,
    viewedQueueItems,
    globalQueue,
    myMixes,
    globalMixes,
    tuttiMixes,
    tuttiShows,
    playCollectionAtIndex,
    playSearchMix,
    routerSearchParams,
    setRouterSearchParams,
    setError,
  ]);

  const openCreditsForMix = useCallback(async (mix) => {
    if (!mix?.projectId) return;
    const title = `${mix.musicalNumber ? `${mix.musicalNumber} - ` : ''}${mix.projectName || mix.name || 'Musical number'}`;
    setLibraryContextMenu(null);
    setProjectContextMenu(null);
    setCreditsDialog({ status: 'loading', title, data: null, error: '' });
    try {
      const data = await getProjectCredits(mix.projectId, session);
      setCreditsDialog({ status: 'ready', title, data, error: '' });
    } catch (creditsError) {
      setCreditsDialog({ status: 'error', title, data: null, error: creditsError.message || 'Failed to load credits' });
    }
  }, [session]);

  const handleMoveLibraryEntry = useCallback(async (entry, target) => {
    if (!entry || !target) return false;
    setPlaylistDragState(null);
    try {
      if (target.kind === 'folder') {
        const folderId = target.folderId ?? null;
        if (entry.kind === 'folder' && entry.folder) {
          await updatePlayerFolder(entry.folder.id, { parentFolderId: folderId }, session);
        } else if (entry.kind === 'playlist' && entry.playlist) {
          await updatePlayerPlaylist(entry.playlist.id, { folderId }, session);
        } else {
          return false;
        }
        await refreshPlayerData();
        return true;
      }

      if (target.kind === 'playlist') {
        const playlistId = target.playlistId ?? null;
        if (!playlistId || entry.kind !== 'mix' || !entry.mix) return false;
        const sourcePlaylistId = entry.sourcePlaylistId || null;
        const sourcePlaylistItemId = entry.sourcePlaylistItemId || null;
        if (sourcePlaylistId && String(sourcePlaylistId) === String(playlistId)) {
          return false;
        }
        const existingItems = playlistItemsByPlaylistId?.[playlistId] || [];
        const alreadyExists = existingItems.some(
          (item) => String(item?.mixId || '') === String(entry.mix.id)
        );
        if (alreadyExists) {
          setError('Mix already exists in selected playlist.');
          return false;
        }
        if (sourcePlaylistId && sourcePlaylistItemId) {
          await deletePlayerPlaylistItem(sourcePlaylistId, sourcePlaylistItemId, session);
        }
        await addPlayerPlaylistItem(playlistId, entry.mix.id, session);
        if (entry.mix.folderId) {
          await updateVirtualMix(entry.mix.id, { folderId: null }, session);
        }
        await refreshPlayerData();
        return true;
      }

      if (target.kind === 'root') {
        if (entry.kind === 'folder' && entry.folder) {
          await updatePlayerFolder(entry.folder.id, { parentFolderId: null }, session);
        } else if (entry.kind === 'playlist' && entry.playlist) {
          await updatePlayerPlaylist(entry.playlist.id, { folderId: null }, session);
        } else if (entry.kind === 'mix' && entry.mix) {
          if (entry.sourcePlaylistId && entry.sourcePlaylistItemId) {
            await deletePlayerPlaylistItem(entry.sourcePlaylistId, entry.sourcePlaylistItemId, session);
          }
          if (entry.mix.folderId) {
            await updateVirtualMix(entry.mix.id, { folderId: null }, session);
          }
        } else {
          return false;
        }
        await refreshPlayerData();
        return true;
      }
      return false;
    } catch (moveError) {
      setError(moveError.message || 'Failed to move library item');
      return false;
    }
  }, [playlistItemsByPlaylistId, refreshPlayerData, session, setError]);

  const canOpenTargetInDaw = useCallback((mixLike) => {
    if (!mixLike?.projectId) return false;
    if (session?.user?.isAdmin) return true;
    return Boolean(mixLike?.canOpenProject || mixLike?.access?.canOpenProject);
  }, [session?.user?.isAdmin]);

  const canEditMixInDaw = useCallback((mixLike) => {
    if (!canOpenTargetInDaw(mixLike)) return false;
    if (session?.user?.isAdmin) return true;
    if (!mixLike?.ownerUserId) return true;
    return String(mixLike.ownerUserId) === String(session?.user?.id || '');
  }, [canOpenTargetInDaw, session?.user?.id, session?.user?.isAdmin]);

  const openProjectInDawFromPlayer = useCallback(async (target) => {
    const projectId = String(target?.projectId || '').trim();
    if (!projectId || typeof onOpenDawProject !== 'function') return;
    audioManager.stop();
    setIsPlaying(false);
    await onOpenDawProject({
      id: projectId,
      name: target?.projectName || target?.name || '',
      musicalNumber: target?.musicalNumber || '',
      showId: target?.showId || null,
      showName: target?.showName || '',
    }, { returnTo: 'player' });
  }, [onOpenDawProject]);

  const handleLibraryContextAction = useCallback(async (action, payload) => {
    const entry = libraryContextMenu?.entry || null;
    setLibraryContextMenu(null);
    setActiveLibrarySubmenu(null);
    try {
      if (action === 'create_folder') {
        await handleCreateFolder();
        return;
      }
      if (action === 'create_playlist') {
        await handleCreatePlaylist();
        return;
      }
      if (!entry) return;

      if (action === 'move_to_folder') {
        await handleMoveLibraryEntry(entry, payload ? { kind: 'folder', folderId: payload } : { kind: 'root' });
        return;
      }

      if (action === 'move_to_new_folder') {
        const name = window.prompt('Folder name');
        const normalized = String(name || '').trim();
        if (!normalized) return;
        let parentFolderId = libraryScopeFolderId || null;
        if (entry.kind === 'folder' && entry.folder?.id === parentFolderId) {
          parentFolderId = entry.folder.parentFolderId || null;
        }
        const folder = await createPlayerFolder({ name: normalized, parentFolderId }, session);
        if (!folder?.id) return;
        await handleMoveLibraryEntry(entry, { kind: 'folder', folderId: folder.id });
        return;
      }

      if (action === 'move_to_playlist') {
        await handleMoveLibraryEntry(entry, payload ? { kind: 'playlist', playlistId: payload } : { kind: 'root' });
        return;
      }

      if (action === 'move_to_new_playlist') {
        const name = window.prompt('Playlist name');
        const normalized = String(name || '').trim();
        if (!normalized) return;
        const playlist = await createPlayerPlaylist({ name: normalized, folderId: libraryScopeFolderId || null }, session);
        if (!playlist?.id) return;
        await handleMoveLibraryEntry(entry, { kind: 'playlist', playlistId: playlist.id });
        return;
      }

      if (entry.kind === 'folder' && entry.folder) {
        if (action === 'rename') {
          await handleRenameFolder(entry.folder);
          return;
        }
        if (action === 'delete') {
          await handleDeleteFolder(entry.folder);
        }
        return;
      }

      if (entry.kind === 'playlist' && entry.playlist) {
        if (action === 'rename') {
          await handleRenamePlaylist(entry.playlist);
          return;
        }
        if (action === 'delete') {
          await handleDeletePlaylist(entry.playlist);
        }
        return;
      }

      if (entry.kind === 'mix' && entry.mix) {
        if (action === 'credits') {
          await openCreditsForMix(entry.mix);
          return;
        }
        if (action === 'rename') {
          await handleRenameMix(entry.mix);
          return;
        }
        if (action === 'delete') {
          await handleDeleteMix(entry.mix);
          return;
        }
        if (action === 'duplicate') {
          const duplicated = await createVirtualMix({
            projectId: entry.mix.projectId,
            name: `${entry.mix.name || 'Mix'} (Copy)`,
            presetId: entry.mix.presetId,
            presetVariantKey: entry.mix.presetVariantKey ?? null,
            advancedMix: entry.mix.advancedMix || {},
            folderId: null,
          }, session);
          if (entry.sourcePlaylistId) {
            await addPlayerPlaylistItem(entry.sourcePlaylistId, duplicated.id, session);
          }
          await refreshPlayerData();
          return;
        }
        if (action === 'edit_mix') {
          if (typeof onOpenAdvancedMix === 'function' && canEditMixInDaw(entry.mix)) {
            audioManager.stop();
            setIsPlaying(false);
            await onOpenAdvancedMix(entry.mix);
          }
          return;
        }
        if (action === 'edit_project') {
          if (canOpenTargetInDaw(entry.mix)) {
            await openProjectInDawFromPlayer(entry.mix);
          }
          return;
        }
        if (action === 'new_from_project') {
          await promptCreateMixFromProject(entry.mix);
        }
      }
    } catch (contextError) {
      setError(contextError.message || 'Library action failed');
    }
  }, [
    canEditMixInDaw,
    canOpenTargetInDaw,
    handleCreateFolder,
    handleCreatePlaylist,
    handleDeleteFolder,
    handleDeleteMix,
    handleDeletePlaylist,
    handleMoveLibraryEntry,
    handleRenameFolder,
    handleRenameMix,
    handleRenamePlaylist,
    libraryContextMenu,
    libraryScopeFolderId,
    openCreditsForMix,
    openProjectInDawFromPlayer,
    onOpenAdvancedMix,
    promptCreateMixFromProject,
    refreshPlayerData,
    session,
  ]);

  const projectContextMenuStyle = useMemo(() => {
    if (!projectContextMenu) return null;
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 720;
    const x = Math.max(8, Math.min(projectContextMenu.x, viewportWidth - 188));
    const y = Math.max(8, Math.min(projectContextMenu.y, viewportHeight - 148));
    return { left: `${x}px`, top: `${y}px` };
  }, [projectContextMenu]);

  const externalDraggedLibraryEntry = useMemo(() => (
    playlistDragState?.mix
      ? {
          kind: 'mix',
          id: `mix:${playlistDragState.mix.id}`,
          mix: playlistDragState.mix,
          sourcePlaylistId: playlistDragState.playlistId,
          sourcePlaylistItemId: playlistDragState.itemId,
        }
      : null
  ), [playlistDragState]);

  const libraryContextMenuStyle = useMemo(() => {
    if (!libraryContextMenu) return null;
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 720;
    const x = Math.max(8, Math.min(libraryContextMenu.x, viewportWidth - 208));
    const y = Math.max(8, Math.min(libraryContextMenu.y, viewportHeight - 360));
    return { left: `${x}px`, top: `${y}px` };
  }, [libraryContextMenu]);

  const handleCreateMixFromContextMenu = useCallback(async () => {
    const target = projectContextMenu?.mix;
    setProjectContextMenu(null);
    if (!target) return;
    try {
      await promptCreateMixFromProject(target);
    } catch (saveError) {
      setError(saveError.message || 'Failed to create mix');
    }
  }, [projectContextMenu, promptCreateMixFromProject]);

  const handleShowCreditsFromContextMenu = useCallback(async () => {
    const target = projectContextMenu?.mix;
    await openCreditsForMix(target);
  }, [openCreditsForMix, projectContextMenu]);

  const handleEditInDawFromContextMenu = useCallback(async () => {
    const target = projectContextMenu?.mix;
    setProjectContextMenu(null);
    if (!target || !canOpenTargetInDaw(target)) return;
    try {
      await openProjectInDawFromPlayer(target);
    } catch (openError) {
      setError(openError.message || 'Failed to open project in DAW');
    }
  }, [canOpenTargetInDaw, openProjectInDawFromPlayer, projectContextMenu]);

  const activePlaylistRows = useMemo(() => {
    if (!selectedPlaylist) return [];
    const playableItems = selectedPlaylistItems.filter((candidate) => !candidate.unavailable && candidate.mix);
    return selectedPlaylistItems.map((item) => ({
      id: item.id,
      unavailable: Boolean(item.unavailable || !item.mix),
      mix: item.mix || null,
      queueIndex: playableItems.findIndex((candidate) => candidate.id === item.id),
    }));
  }, [selectedPlaylist, selectedPlaylistItems]);

  const handlePlaylistDropHover = useCallback((event, slotIndex) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setPlaylistDragState((previous) => {
      if (!previous) return previous;
      if (isNoopPlaylistDropSlot(previous.fromIndex, slotIndex)) {
        return previous.overSlotIndex === null
          ? previous
          : { ...previous, overSlotIndex: null };
      }
      return previous.overSlotIndex === slotIndex
        ? previous
        : { ...previous, overSlotIndex: slotIndex };
    });
  }, []);

  const handleCommitPlaylistDrop = useCallback(async (slotIndex) => {
    if (!selectedPlaylist?.id) {
      setPlaylistDragState(null);
      return;
    }
    if (playlistReorderPendingId === selectedPlaylist.id) {
      setPlaylistDragState(null);
      return;
    }

    const dragState = playlistDragState;
    if (!dragState || dragState.playlistId !== selectedPlaylist.id) return;
    if (isNoopPlaylistDropSlot(dragState.fromIndex, slotIndex)) {
      setPlaylistDragState(null);
      return;
    }

    const currentItems = selectedPlaylistItems;
    const nextItems = reorderPlaylistItems(currentItems, dragState.fromIndex, slotIndex);
    const nextItemIds = nextItems.map((item) => String(item.id));
    const currentOrderKey = currentItems.map((item) => String(item.id)).join('|');
    const nextOrderKey = nextItemIds.join('|');

    setPlaylistDragState(null);
    if (!nextItems.length || currentOrderKey === nextOrderKey) {
      return;
    }

    const activePlaylistItemId = (
      playbackCollectionType === PLAYER_COLLECTION_TYPES.PLAYLIST
      && String(playbackCollectionId) === String(selectedPlaylist.id)
    )
      ? String(currentPlaybackItem?.playlistItemId || playbackQueueItems[playbackIndex]?.playlistItemId || '')
      : '';
    const previousPlaybackIndex = playbackIndex;
    const nextPlayableItems = nextItems.filter((item) => !item.unavailable && item.mix);
    const nextPlaybackIndex = activePlaylistItemId
      ? nextPlayableItems.findIndex((item) => String(item.id) === activePlaylistItemId)
      : previousPlaybackIndex;

    setPlaylistItemsByPlaylistId((previous) => ({
      ...previous,
      [selectedPlaylist.id]: nextItems,
    }));
    if (activePlaylistItemId && nextPlaybackIndex >= 0) {
      playbackIndexRef.current = nextPlaybackIndex;
      setPlaybackIndex(nextPlaybackIndex);
    }
    setPlaylistReorderPendingId(selectedPlaylist.id);

    try {
      await reorderPlayerPlaylistItems(selectedPlaylist.id, nextItemIds, session);
    } catch (reorderError) {
      setPlaylistItemsByPlaylistId((previous) => ({
        ...previous,
        [selectedPlaylist.id]: currentItems,
      }));
      if (activePlaylistItemId) {
        playbackIndexRef.current = previousPlaybackIndex;
        setPlaybackIndex(previousPlaybackIndex);
      }
      setError(reorderError.message || 'Failed to reorder playlist items');
    } finally {
      setPlaylistReorderPendingId(null);
    }
  }, [
    currentPlaybackItem,
    playbackCollectionId,
    playbackCollectionType,
    playbackIndex,
    playbackQueueItems,
    playlistDragState,
    playlistReorderPendingId,
    selectedPlaylist,
    selectedPlaylistItems,
    session,
    setError,
  ]);

  const handlePlayPlaylistRow = useCallback(async (row) => {
    if (!selectedPlaylist || !row || row.unavailable || row.queueIndex < 0 || !row.mix) return;
    await playCollectionAtIndex({
      collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
      collectionId: String(selectedPlaylist.id),
      queue: playlistQueue,
      index: row.queueIndex,
    });
  }, [playCollectionAtIndex, playlistQueue, selectedPlaylist]);

  const handlePlayMobileMix = useCallback(async (mix, playlist = null, indexInList = null) => {
    if (!mix) return;

    // 1. If playing from a playlist (or mix belongs to a specified playlist)
    if (playlist?.id) {
      const rawItems = playlistItemsByPlaylistId[playlist.id]
        || playlistItemsByPlaylistId[String(playlist.id)]
        || [];
      const queue = buildPlaylistQueueItems(rawItems, playlist.id);
      const qIndex = typeof indexInList === 'number' && indexInList >= 0
        ? indexInList
        : queue.findIndex((it) => String(it.mixId || it.id) === String(mix.id || mix.mixId));
      const targetIndex = qIndex >= 0 && qIndex < queue.length ? qIndex : 0;
      if (queue.length > 0) {
        await playCollectionAtIndex({
          collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
          collectionId: String(playlist.id),
          queue,
          index: targetIndex,
        });
        return;
      }
      const mixPayload = mix.presetId ? mix : { ...mix, presetId: 'tutti' };
      const qItem = createQueueItemFromMix(mixPayload, PLAYER_COLLECTION_TYPES.PLAYLIST, playlist.id);
      if (qItem) {
        await playCollectionAtIndex({
          collectionType: PLAYER_COLLECTION_TYPES.PLAYLIST,
          collectionId: String(playlist.id),
          queue: [qItem],
          index: 0,
        });
      }
      return;
    }

    // 2. Check if it's one of the user's custom/device mixes by exact ID (before falling back to Tutti)
    const matchedMyMix = myMixes.find((c) => String(c.id) === String(mix.id));
    if (matchedMyMix) {
      const folderId = matchedMyMix.folderId || null;
      const queue = buildMyDeviceQueue(myMixes, folderId);
      const folderIndex = Math.max(0, queue.findIndex((c) => String(c.mixId || c.id) === String(matchedMyMix.id)));
      await playCollectionAtIndex({
        collectionType: PLAYER_COLLECTION_TYPES.MY_DEVICE_MIXES,
        collectionId: folderId || 'root',
        queue,
        index: folderIndex,
      });
      return;
    }

    // 3. Check if it's a Tutti show track (or has showId or presetId === 'tutti' or matches tuttiMixes)
    const matchTuttiIdx = tuttiMixes.findIndex(
      (c) => String(c.id) === String(mix.id) || String(c.projectId) === String(mix.projectId || mix.id)
    );
    if (matchTuttiIdx >= 0 || mix.showId || mix.presetId === 'tutti' || mix.presetId === 'all_parts') {
      const target = matchTuttiIdx >= 0 ? tuttiMixes[matchTuttiIdx] : mix;
      const showId = target.showId || activeTuttiShowId || defaultTuttiShowId;
      const show = tuttiShows.find((s) => String(s.id) === String(showId)) || activeTuttiShow;
      const collectionId = show ? `show:${show.id}` : (showId ? `show:${showId}` : 'tutti');
      const queue = show
        ? buildShowQueueItems(show)
        : [createQueueItemFromMix(target.presetId ? target : { ...target, presetId: 'tutti' }, PLAYER_COLLECTION_TYPES.TUTTI, collectionId)].filter(Boolean);
      const matchedShowIdx = queue.findIndex(
        (c) => String(c.mixId || c.id) === String(target.id) || String(c.projectId) === String(target.projectId || target.id)
      );
      const qIndex = matchedShowIdx >= 0
        ? matchedShowIdx
        : (typeof indexInList === 'number' && indexInList >= 0 && indexInList < queue.length ? indexInList : 0);
      if (queue.length > 0) {
        await playCollectionAtIndex({
          collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
          collectionId,
          queue,
          index: qIndex,
        });
      }
      return;
    }

    // 4. Fallback: create queue item with whatever presetId exists or 'tutti'
    const fallbackMix = mix.presetId ? mix : { ...mix, presetId: 'tutti', projectId: mix.projectId || mix.id };
    const qItem = createQueueItemFromMix(fallbackMix, PLAYER_COLLECTION_TYPES.TUTTI, 'tutti');
    if (qItem) {
      await playCollectionAtIndex({
        collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
        collectionId: 'tutti',
        queue: [qItem],
        index: 0,
      });
    }
  }, [activeTuttiShow, activeTuttiShowId, defaultTuttiShowId, myMixes, playCollectionAtIndex, playlistItemsByPlaylistId, tuttiMixes, tuttiShows]);

  const handleMobileSearchSelect = useCallback(async (item) => {
    if (!item) return;
    if (item.type === 'song' || item.type === 'mix' || item.type === 'tutti') {
      const mix = item.payload || item;
      await handlePlayMobileMix(mix);
      return;
    }
    if (item.type === 'playlist' && item.payload) {
      const playlist = item.payload;
      const items = (playlistItemsByPlaylistId[playlist.id] || []).filter((it) => !it.unavailable && (it.mix || it.id));
      if (items.length > 0) {
        await handlePlayMobileMix(items[0].mix || items[0], playlist, 0);
      }
      return;
    }
    await handleSearchSelect(item);
  }, [handlePlayMobileMix, handleSearchSelect, playlistItemsByPlaylistId]);

  const handleMobileSearchPlay = useCallback(async (item) => {
    await handleMobileSearchSelect(item);
  }, [handleMobileSearchSelect]);

  const handleGoHome = useCallback(() => {
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    lastSyncedSearchQueryRef.current = '';
    lastSyncedSearchTypeRef.current = PLAYER_SEARCH_TYPES.ALL;
    setMainPanelView('library');
    setLyricsViewOpen(false);
    setSearchDraft('');
    setSearchType(PLAYER_SEARCH_TYPES.ALL);
    setLibraryScopeFolderId(null);
    setSelectedPlaylistId(null);
    setSelectedFolderId(null);
    setActiveCollectionType(PLAYER_COLLECTION_TYPES.TUTTI);
    setActiveCollectionId(defaultTuttiCollectionId);
    setHighlightedRow(null);
    if (inRouter && (location.pathname !== '/player' || Boolean(location.search))) {
      navigate('/player');
    }
  }, [defaultTuttiCollectionId, inRouter, location.pathname, location.search, navigate]);

  const handleNavBack = useCallback(() => {
    if (!inRouter || !navigate || !canGoBack) return;
    setMainPanelView('library');
    setLyricsViewOpen(false);
    navigate(-1);
  }, [canGoBack, inRouter, navigate]);

  const handleNavForward = useCallback(() => {
    if (!inRouter || !navigate || !canGoForward) return;
    setMainPanelView('library');
    setLyricsViewOpen(false);
    navigate(1);
  }, [canGoForward, inRouter, navigate]);

  const resolvedGroupMixPreview = useMemo(() => (
    mixDialog?.status === 'ready' && mixDialog?.mixTypeId === 'group'
      ? resolveGroupMixSelection(groupMixOptions, mixDialog?.groupIds)
      : null
  ), [groupMixOptions, mixDialog?.groupIds, mixDialog?.mixTypeId, mixDialog?.status]);

  const handleMobileStartCreateMix = useCallback(async (projectLike, options = {}) => {
    try {
      return await promptCreateMixFromProject(projectLike, options);
    } catch (saveError) {
      setError(saveError.message || 'Failed to create mix');
      return false;
    }
  }, [promptCreateMixFromProject, setError]);

  const handleMobileDuplicateMix = useCallback(async (entry) => {
    const mix = entry?.mix;
    if (!mix?.projectId) return false;
    try {
      const duplicateName = `${mix.name || 'Mix'} (Copy)`;
      const duplicated = await createVirtualMix({
        projectId: mix.projectId,
        name: duplicateName,
        presetId: mix.presetId,
        presetVariantKey: mix.presetVariantKey ?? null,
        advancedMix: mix.advancedMix || {},
        folderId: null,
      }, session);
      if (entry.sourcePlaylistId && duplicated?.id) {
        await addPlayerPlaylistItem(entry.sourcePlaylistId, duplicated.id, session);
      }
      await refreshPlayerData();
      notifySuccess('Mix duplicated', `Created “${duplicateName}”`);
      return true;
    } catch (dupError) {
      setError(dupError.message || 'Failed to duplicate mix');
      return false;
    }
  }, [refreshPlayerData, session, setError]);

  const handleMobileRemoveFromPlaylist = useCallback(async (entry) => {
    if (!entry?.sourcePlaylistId || !entry?.sourcePlaylistItemId) return false;
    try {
      await deletePlayerPlaylistItem(entry.sourcePlaylistId, entry.sourcePlaylistItemId, session);
      await refreshPlayerData();
      notifySuccess('Removed from playlist', `“${entry.mix?.name || 'Mix'}” remains in My Library`);
      return true;
    } catch (removeError) {
      setError(removeError.message || 'Failed to remove item from playlist');
      return false;
    }
  }, [refreshPlayerData, session, setError]);

  const handleMobileMoveToPlaylist = useCallback(async (entry, playlistId) => {
    if (!entry?.mix) return false;
    const normalizedEntry = {
      kind: 'mix',
      mix: entry.mix,
      sourcePlaylistId: entry.sourcePlaylistId || null,
      sourcePlaylistItemId: entry.sourcePlaylistItemId || null,
    };
    const ok = await handleMoveLibraryEntry(
      normalizedEntry,
      playlistId ? { kind: 'playlist', playlistId } : { kind: 'root' }
    );
    if (ok) {
      const targetName = playlistId
        ? (playlists.find((p) => String(p.id) === String(playlistId))?.name || 'playlist')
        : 'My Library';
      notifySuccess('Mix moved', `Moved to ${targetName}`);
    }
    return ok;
  }, [handleMoveLibraryEntry, playlists]);

  const handleMobileMoveToNewPlaylist = useCallback(async (entry, playlistName) => {
    const normalized = String(playlistName || '').trim();
    if (!normalized || !entry?.mix) return false;
    try {
      const created = await createPlayerPlaylist({ name: normalized, folderId: null }, session);
      if (!created?.id) return false;
      const ok = await handleMoveLibraryEntry(
        {
          kind: 'mix',
          mix: entry.mix,
          sourcePlaylistId: entry.sourcePlaylistId || null,
          sourcePlaylistItemId: entry.sourcePlaylistItemId || null,
        },
        { kind: 'playlist', playlistId: created.id }
      );
      if (ok) {
        notifySuccess('Mix moved', `Moved to new playlist “${normalized}”`);
      }
      return ok;
    } catch (moveError) {
      setError(moveError.message || 'Failed to create playlist');
      return false;
    }
  }, [handleMoveLibraryEntry, session, setError]);

  const handleMobileMoveToFolder = useCallback(async (entry, folderId) => {
    const normalizedEntry = entry?.kind === 'playlist'
      ? { kind: 'playlist', playlist: entry.playlist }
      : entry?.kind === 'folder'
        ? { kind: 'folder', folder: entry.folder }
        : null;
    if (!normalizedEntry) return false;
    const ok = await handleMoveLibraryEntry(
      normalizedEntry,
      folderId ? { kind: 'folder', folderId } : { kind: 'root' }
    );
    if (ok) {
      const targetName = folderId
        ? (folders.find((f) => String(f.id) === String(folderId))?.name || 'folder')
        : 'Your Library';
      notifySuccess('Moved', `Moved to ${targetName}`);
    }
    return ok;
  }, [folders, handleMoveLibraryEntry]);

  const handleMobileMoveToNewFolder = useCallback(async (entry, folderName) => {
    const normalized = String(folderName || '').trim();
    if (!normalized) return false;
    const normalizedEntry = entry?.kind === 'playlist'
      ? { kind: 'playlist', playlist: entry.playlist }
      : entry?.kind === 'folder'
        ? { kind: 'folder', folder: entry.folder }
        : null;
    if (!normalizedEntry) return false;
    try {
      const created = await createPlayerFolder({ name: normalized, parentFolderId: null }, session);
      if (!created?.id) return false;
      const ok = await handleMoveLibraryEntry(normalizedEntry, { kind: 'folder', folderId: created.id });
      if (ok) {
        notifySuccess('Moved', `Moved to new folder “${normalized}”`);
      }
      return ok;
    } catch (moveError) {
      setError(moveError.message || 'Failed to create folder');
      return false;
    }
  }, [handleMoveLibraryEntry, session, setError]);

  const handleMobileOpenAdvancedMix = useCallback(async (mix) => {
    if (typeof onOpenAdvancedMix !== 'function' || !canEditMixInDaw(mix)) return;
    audioManager.stop();
    setIsPlaying(false);
    await onOpenAdvancedMix(mix);
  }, [canEditMixInDaw, onOpenAdvancedMix]);

  const mobileLibraryActions = useMemo(() => ({
    canOpenTargetInDaw,
    canEditMixInDaw,
    onOpenDawProject: typeof onOpenDawProject === 'function' ? openProjectInDawFromPlayer : null,
    onOpenAdvancedMix: typeof onOpenAdvancedMix === 'function' ? handleMobileOpenAdvancedMix : null,
    onRename: async (entry, nextName) => {
      if (entry?.kind === 'playlist') return renamePlaylistById(entry.playlist, nextName, { notify: true });
      if (entry?.kind === 'folder') return renameFolderById(entry.folder, nextName, { notify: true });
      if (entry?.mix) return renameMixById(entry.mix, nextName, { notify: true });
      return false;
    },
    onDelete: async (entry) => {
      if (entry?.kind === 'playlist') return deletePlaylistById(entry.playlist, { notify: true });
      if (entry?.kind === 'folder') return deleteFolderById(entry.folder, { notify: true });
      if (entry?.mix) return deleteMixById(entry.mix, { notify: true });
      return false;
    },
    onDuplicate: handleMobileDuplicateMix,
    onRemoveFromPlaylist: handleMobileRemoveFromPlaylist,
    onMoveToPlaylist: handleMobileMoveToPlaylist,
    onMoveToNewPlaylist: handleMobileMoveToNewPlaylist,
    onMoveToFolder: handleMobileMoveToFolder,
    onMoveToNewFolder: handleMobileMoveToNewFolder,
    onCreatePlaylist: (name, folderId = null) => createPlaylistByName(name, folderId, { select: false, notify: true }),
    onCreateFolder: (name, parentFolderId = null) => createFolderByName(name, parentFolderId, { notify: true }),
  }), [
    canEditMixInDaw,
    canOpenTargetInDaw,
    createFolderByName,
    createPlaylistByName,
    deleteFolderById,
    deleteMixById,
    deletePlaylistById,
    handleMobileDuplicateMix,
    handleMobileMoveToFolder,
    handleMobileMoveToNewFolder,
    handleMobileMoveToNewPlaylist,
    handleMobileMoveToPlaylist,
    handleMobileOpenAdvancedMix,
    handleMobileRemoveFromPlaylist,
    onOpenAdvancedMix,
    onOpenDawProject,
    openProjectInDawFromPlayer,
    renameFolderById,
    renameMixById,
    renamePlaylistById,
  ]);

  const mixCreator = useMemo(() => ({
    mixDialog,
    mixDialogStep,
    mixTypeOptions,
    groupMixOptions,
    partMixSections,
    mixPlacementOptions,
    resolvedGroupPreview: resolvedGroupMixPreview,
    canOpenAdvancedMix: typeof onOpenAdvancedMix === 'function',
    onStartCreateMix: handleMobileStartCreateMix,
    onSelectType: handleSelectMixType,
    onToggleGroup: handleToggleMixGroup,
    onConfirmGroup: handleConfirmGroupSelection,
    onSelectPart: handleSelectPartPreset,
    onBack: handleMixDialogBack,
    onCancel: () => {
      setMixDialog((previous) => (previous?.status === 'saving' ? previous : null));
    },
    onSetName: (value) => {
      setMixDialog((previous) => (previous ? { ...previous, name: value } : previous));
    },
    onSetPlacement: (value) => {
      setMixDialog((previous) => (previous ? { ...previous, placement: value } : previous));
    },
    onCreate: handleCreateMixFromDialog,
    onCreateAdvanced: handleCreateAdvancedMixFromDialog,
  }), [
    groupMixOptions,
    handleConfirmGroupSelection,
    handleCreateAdvancedMixFromDialog,
    handleCreateMixFromDialog,
    handleMixDialogBack,
    handleMobileStartCreateMix,
    handleSelectMixType,
    handleSelectPartPreset,
    handleToggleMixGroup,
    mixDialog,
    mixDialogStep,
    mixPlacementOptions,
    mixTypeOptions,
    onOpenAdvancedMix,
    partMixSections,
    resolvedGroupMixPreview,
  ]);

  if (isMobile) {
    return (
      <div
        className="player-theme player-mobile-no-scrollbars h-full w-full overflow-hidden bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)]"
        data-player-theme="dark-gold"
      >
        <MobilePlayerView
          session={session}
          onLogout={onLogout}
          onOpenProfile={onOpenProfile}
          onSwitchToDawDashboard={onSwitchToDawDashboard}
          onOpenAdmin={onOpenAdmin}
          // Audio settings
          audioSettings={audioSettings}
          setAudioSettings={setAudioSettings}
          audioInputs={audioInputs}
          audioOutputs={audioOutputs}
          monoOutputActive={monoOutputActive}
          outputChannelCount={outputChannelCount}
          onRefreshAudioDevices={refreshAudioDevices}
          // Playback state & controls
          isPlaying={isPlaying}
          isRendering={isRendering}
          currentTimeSec={currentTimeSec}
          durationSec={durationSec}
          volume={volume}
          onSetVolume={setVolume}
          loopMode={loopMode}
          shuffleEnabled={shuffleEnabled}
          onTogglePlay={handleTogglePlay}
          onPrevious={handlePrevious}
          onNext={handleNext}
          onSeek={handleSeek}
          beginTimelineScrub={beginTimelineScrub}
          endTimelineScrub={endTimelineScrub}
          onCycleLoopMode={handleCycleLoopMode}
          onToggleShuffle={() => setShuffleEnabled((p) => !p)}
          // Active queue
          activeQueueItem={activeQueueItem}
          // Library content
          loading={Boolean(session) && !hasLoadedPlayerData || Boolean(inRouter && routeShowId && !activeTuttiShow)}
          shows={activeTuttiShow ? [activeTuttiShow] : []}
          playlists={playlists}
          folders={folders}
          playlistItemsByPlaylistId={playlistItemsByPlaylistId}
          tuttiMixes={tuttiMixes}
          homeMixes={activeTuttiShow?.mixes || []}
          globalMixes={globalMixes}
          myMixes={myMixes}
          onPlayMix={handlePlayMobileMix}
          onPlayLibraryMix={handlePlayMobileMix}
          onPlayPlaylistRow={(row, playlist, idx) => handlePlayMobileMix(row?.mix || row, playlist, idx)}
          // Search
          searchDraft={searchDraft}
          onSearchDraftChange={handleSearchInputChange}
          onSearchSubmit={handleSubmitSearch}
          searchType={searchType}
          onSearchTypeChange={handleSearchTypeChange}
          searchResults={searchResults}
          searchSongItems={searchSongItems}
          searchCreditsLoading={searchCreditsLoading}
          focusedSearchCreditId={focusedSearchCreditId}
          onFocusedCreditChange={setFocusedSearchCreditId}
          onSelectSearchItem={handleMobileSearchSelect}
          onPlaySearchItem={handleMobileSearchPlay}
          initialPlaylistId={routePlaylistId}
          initialFolderId={routeFolderId}
          initialSearchOpen={isSearchRoute}
          // Stem & Choir controls
          playbackSpeed={playbackSpeed}
          onSetPlaybackSpeed={setPlaybackSpeed}
          onToggleSpeed={handleTogglePlaybackSpeed}
          playbackTranspose={playbackTranspose}
          onSetPlaybackTranspose={setPlaybackTranspose}
          onToggleTranspose={handleToggleTranspose}
          practiceFocusControl={practiceFocusControl}
          onSetPracticeFocusControl={setPracticeFocusControl}
          onTogglePracticeFocus={handleTogglePracticeFocus}
          practicePanRange={practicePanRange}
          onSetPracticePanRange={setPracticePanRange}
          onTogglePracticePanRange={handleTogglePracticePanRange}
          practiceControlsEnabled={practiceControlsEnabled}
          hasRealtimeMetronome={hasRealtimeMetronome}
          metronomeVolume={metronomeVolume}
          onSetMetronomeVolume={setMetronomeVolume}
          onToggleMetronomeMute={handleToggleMetronomeMute}
          // Lyrics & Credits
          currentPlaybackLyrics={currentPlaybackLyrics}
          hasCurrentLyrics={hasCurrentLyrics}
          openCreditsForProject={openCreditsForMix}
          // Mobile mix creation & item actions
          mobileLibraryActions={mobileLibraryActions}
          mixCreator={mixCreator}
        />
        <CreditsDialog
          state={creditsDialog}
          onClose={() => setCreditsDialog(null)}
        />
        <CornerNotificationDock fallback />
      </div>
    );
  }

  const isPlaylistCollectionView = Boolean(
    selectedPlaylist && (
      (inRouter && routePlaylistId)
      || activeCollectionType === PLAYER_COLLECTION_TYPES.PLAYLIST
    )
  );
  const currentShowCollectionId = activeTuttiShow ? `show:${activeTuttiShow.id}` : 'tutti';
  const heroItemsForMeta = isPlaylistCollectionView
    ? activePlaylistRows.filter((row) => !row.unavailable && row.mix)
    : (activeTuttiMixes || []);
  const heroDurationLabel = formatCollectionTotalDuration(heroItemsForMeta);
  const heroCountNoun = isPlaylistCollectionView
    ? (heroItemsForMeta.length === 1 ? 'mix' : 'mixes')
    : (heroItemsForMeta.length === 1 ? 'number' : 'numbers');
  const heroMetaText = [
    `${heroItemsForMeta.length} ${heroCountNoun}`,
    heroDurationLabel,
  ].filter(Boolean).join(' · ');
  const firstPlayablePlaylistRow = isPlaylistCollectionView
    ? activePlaylistRows.find((row) => !row.unavailable && row.queueIndex >= 0 && row.mix) || null
    : null;
  const isHeroCollectionActive = isPlaylistCollectionView
    ? Boolean(
        currentPlaybackItem
        && playbackCollectionType === PLAYER_COLLECTION_TYPES.PLAYLIST
        && String(playbackCollectionId) === String(selectedPlaylist?.id)
      )
    : Boolean(
        currentPlaybackItem
        && playbackCollectionType === PLAYER_COLLECTION_TYPES.TUTTI
        && String(playbackCollectionId) === String(currentShowCollectionId)
      );
  const isHeroPlaying = isHeroCollectionActive && isPlaying;
  const heroCanPlay = isPlaylistCollectionView ? Boolean(firstPlayablePlaylistRow) : tuttiQueue.length > 0;
  const transportHasPlayable = Boolean(currentPlaybackItem || viewedQueueItems.length > 0);
  const transportHasQueue = Boolean(playbackQueueItems.length > 0);
  const timelinePct = durationSec > 0
    ? Math.max(0, Math.min(100, (Math.min(currentTimeSec, durationSec) / durationSec) * 100))
    : 0;
  const masterVolumePct = Math.max(0, Math.min(100, Number(volume) || 0));

  const isInitialPlayerLoading = Boolean(session) && !hasLoadedPlayerData;
  const isAwaitingRouteResolution = Boolean(
    inRouter && (
      (routePlaylistId && !selectedPlaylist)
      || (routeShowId && !activeTuttiShow)
    )
  );
  const isMainPanelPending = isInitialPlayerLoading || isAwaitingRouteResolution;
  const effectiveLibraryScopeFolderId = (inRouter && routeFolderId)
    ? routeFolderId
    : libraryScopeFolderId;
  const isLibrarySidebarLoading = isInitialPlayerLoading || Boolean(
    inRouter && routeFolderId && !folders.some((folder) => String(folder.id) === String(routeFolderId))
  );

  const isHomeActive = (
    effectiveMainPanelView === 'library'
    && !lyricsViewOpen
    && !isPlaylistCollectionView
    && (!activeTuttiShow || !defaultTuttiShowId || String(activeTuttiShow.id) === String(defaultTuttiShowId))
  );

  return (
    <div
      className="player-theme h-full flex flex-col bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)]"
      data-player-theme="dark-gold"
    >
      <div className="relative z-[100] bg-[var(--player-bg-canvas)] px-4 h-16 shrink-0 grid grid-cols-[1fr_minmax(0,560px)_1fr] items-center gap-4">
        {isStandalone ? (
          <div className="flex items-center justify-self-start gap-1.5" role="group" aria-label="Navigation history">
            <button
              type="button"
              onClick={handleNavBack}
              disabled={!canGoBack}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] disabled:opacity-35 disabled:hover:bg-[var(--player-bg-surface)] disabled:hover:text-[var(--player-text-secondary)] disabled:cursor-default transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)]"
              title="Back"
              aria-label="Go back"
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              onClick={handleNavForward}
              disabled={!canGoForward}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] disabled:opacity-35 disabled:hover:bg-[var(--player-bg-surface)] disabled:hover:text-[var(--player-text-secondary)] disabled:cursor-default transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)]"
              title="Forward"
              aria-label="Go forward"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleGoHome}
            className="m-0 justify-self-start inline-flex h-[38px] w-[38px] items-center justify-center rounded-md p-0 hover:brightness-110 transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)]"
            title="Apollo"
            aria-label="Apollo"
          >
            <BrandMark className="h-[38px] w-[38px]" alt="Apollo" />
          </button>
        )}
        <div className="flex w-full min-w-0 items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleGoHome}
            data-active={isHomeActive ? 'true' : 'false'}
            aria-current={isHomeActive ? 'page' : undefined}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)] ${
              isHomeActive
                ? 'border-[var(--player-border-strong)] bg-[var(--player-bg-active-segment)] text-[var(--player-text-primary)]'
                : 'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)]'
            }`}
            title="Home"
            aria-label="Home"
          >
            <Home size={18} />
          </button>
          <div className="flex-1 min-w-0 max-w-lg">
            <PlayerSearchBar
              value={searchDraft}
              onChange={handleSearchInputChange}
              results={searchResults}
              loading={searchCreditsLoading}
              onFocus={() => { void ensureSearchCredits(); }}
              onSubmit={handleSubmitSearch}
              onSelect={handleSearchSelect}
              onPlay={handleSearchPlay}
            />
          </div>
        </div>
        <div className="flex items-center justify-self-end gap-2.5 shrink-0">
          {!isStandalone ? (
            <a
              href="/download"
              onClick={(e) => {
                if (inRouter && navigate) {
                  e.preventDefault();
                  navigate('/download');
                }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] hover:bg-[var(--player-hover)] px-3.5 text-xs font-semibold text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] transition-colors"
              title="Install App"
            >
              <Download size={13} />
              <span>Install App</span>
            </a>
          ) : null}

          <div className="flex h-9 items-center rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] p-0.5">
            <button
              type="button"
              disabled
              className="inline-flex h-full items-center rounded-full px-3.5 text-xs font-semibold bg-[var(--player-bg-active-segment)] text-[var(--player-text-primary)] cursor-default"
              title="Current mode"
            >Player</button>
            <button
              type="button"
              onClick={onSwitchToDawDashboard}
              className="inline-flex h-full items-center rounded-full px-3.5 text-xs font-semibold text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] transition-colors"
              title="Switch to DAW mode"
            >
              DAW
            </button>
          </div>

          <div className="relative" ref={profileMenuRef}>
            <button
              onClick={() => setProfileMenuOpen((previous) => !previous)}
              className={`h-9 w-9 rounded-full border flex items-center justify-center transition-colors ${
                profileMenuOpen
                  ? 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]'
                  : 'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] hover:bg-[var(--player-hover)] text-[var(--player-text-primary)]'
              }`}
              title="User menu"
            >
              <CircleUserRound size={18} />
            </button>
            {profileMenuOpen ? (
              <div className="player-menu absolute right-0 top-full mt-2 min-w-[196px] rounded-xl py-1 z-[110] overflow-hidden">
                {onOpenProfile ? (
                  <button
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
                  onClick={() => {
                    setMainPanelView('settings');
                    setProfileMenuOpen(false);
                    refreshAudioDevices();
                  }}
                  className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
                >
                  <Settings size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                  <span>Settings</span>
                </button>
                {session?.user?.isAdmin ? (
                  <button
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
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onLogout();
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

      <div className="flex-1 overflow-hidden px-3 pb-2 pt-0">
        <div className="h-full flex flex-col gap-2.5">
          {!isInitialPlayerLoading && showNoAccessBanner ? (
            <div className="rounded-xl border border-[var(--player-warning-border)] bg-[var(--player-warning-soft)] px-4 py-3 text-sm text-[var(--player-warning-text)]">
              {noAccessMessage}
            </div>
          ) : null}

          <div className="flex-1 min-h-0 flex gap-2.5">
            <PlayerLibrarySidebar
              loading={isLibrarySidebarLoading}
              folders={folders}
              playlists={playlists}
              myMixes={myMixes}
              playlistItemsByPlaylistId={playlistItemsByPlaylistId}
              libraryScopeFolderId={effectiveLibraryScopeFolderId}
              onLibraryScopeChange={handleLibraryScopeChange}
              activeCollectionType={isPlaylistCollectionView ? PLAYER_COLLECTION_TYPES.PLAYLIST : activeCollectionType}
              activeCollectionId={isPlaylistCollectionView ? selectedPlaylist?.id : activeCollectionId}
              playingCollectionType={playbackCollectionType}
              playingCollectionId={playbackCollectionId}
              activeQueueItem={currentPlaybackItem}
              onSelectEntry={handleSelectLibraryEntry}
              onPlayMix={handlePlayLibraryMix}
              onPlayPlaylist={handlePlayLibraryPlaylist}
              onPlayFolder={handlePlayLibraryFolder}
              onCreateFolder={handleCreateFolder}
              onCreatePlaylist={handleCreatePlaylist}
              contextMenuOpen={Boolean(libraryContextMenu)}
              externalDraggedEntry={externalDraggedLibraryEntry}
              onMoveEntry={handleMoveLibraryEntry}
              onEntryDragStart={() => {
                setLibraryContextMenu(null);
                setActiveLibrarySubmenu(null);
                setProjectContextMenu(null);
              }}
              onContextMenu={(entry, event) => {
                setActiveLibrarySubmenu(null);
                setLibraryContextMenu({ entry, x: event.clientX, y: event.clientY });
              }}
              onWidthChangingChange={setLibraryWidthChanging}
            />

            <div
              data-player-main-panel="true"
              className={`flex-1 min-w-0 rounded-[10px] border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] flex flex-col overflow-hidden ${
                suppressMainScrollbar ? 'player-resizing-hide-scrollbar' : ''
              }`}
            >
              {effectiveMainPanelView === 'settings' ? (
                <>
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--player-border-subtle)]">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
                        {playerSettingsTab === 'storage' ? 'Device Storage' : 'Audio & Devices'}
                      </div>
                      <h2 className="mt-0.5 text-lg font-bold tracking-tight text-[var(--player-text-primary)]">Settings</h2>
                      <p className="text-xs text-[var(--player-text-secondary)] mt-0.5">
                        {playerSettingsTab === 'storage'
                          ? 'Manage offline audio retention and per-project cache on this device.'
                          : 'Playback and device options for the player.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMainPanelView('library')}
                      className="rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
                    >
                      Close
                    </button>
                  </div>
                  <div className="shrink-0 border-b border-[var(--player-border-subtle)] px-6 py-3">
                    <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-1">
                      <button
                        type="button"
                        onClick={() => setPlayerSettingsTab('playback')}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          playerSettingsTab === 'playback'
                            ? 'bg-[var(--player-bg-active-segment)] text-[var(--player-text-primary)] font-semibold'
                            : 'text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)]'
                        }`}
                      >
                        Playback &amp; Devices
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlayerSettingsTab('storage')}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          playerSettingsTab === 'storage'
                            ? 'bg-[var(--player-bg-active-segment)] text-[var(--player-text-primary)] font-semibold'
                            : 'text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)]'
                        }`}
                      >
                        Storage
                      </button>
                    </div>
                  </div>
                  <div className="player-settings-host flex-1 overflow-y-auto overflow-x-hidden p-6">
                    {playerSettingsTab === 'storage' ? (
                      <div className="max-w-2xl">
                        <OfflineStorageSettingsPanel
                          onClearProjectSnapshotCache={(pid) => {
                            projectSnapshotCacheRef.current?.delete?.(String(pid));
                          }}
                          onClearAllSnapshotCache={() => {
                            projectSnapshotCacheRef.current?.clear?.();
                          }}
                        />
                      </div>
                    ) : (
                      <PlaybackDevicesSettingsPanel
                        audioSettings={audioSettings}
                        setAudioSettings={setAudioSettings}
                        audioInputs={audioInputs}
                        audioOutputs={audioOutputs}
                        monoOutputActive={monoOutputActive}
                        outputChannelCount={outputChannelCount}
                        playbackPanLawDb={playbackPanLawDb}
                        showPlaybackSpeedSettings={true}
                        usePlayerSliders={true}
                      />
                    )}
                  </div>
                </>
              ) : lyricsViewOpen ? (
                <PlayerLyricsView
                  lyrics={currentPlaybackLyrics}
                  currentTimeMs={Math.round(currentTimeSec * 1000)}
                  durationMs={Math.round(durationSec * 1000)}
                  isLoading={isRendering}
                  songTitle={stripLeadingMusicalNumber(
                    currentPlaybackItem?.name || currentPlaybackItem?.projectName || '',
                    currentPlaybackItem?.musicalNumber
                  )}
                  onSeek={commitTimelineSeek}
                />
              ) : isInitialPlayerLoading ? (
                <div className="flex-1" />
              ) : effectiveMainPanelView === 'search' ? (
                <PlayerSearchResults
                  query={searchDraft.trim()}
                  results={searchResults}
                  songItems={searchSongItems}
                  activeType={searchType}
                  creditsLoading={searchCreditsLoading}
                  focusedCreditId={focusedSearchCreditId}
                  onFocusedCreditChange={setFocusedSearchCreditId}
                  onTypeChange={handleSearchTypeChange}
                  onSelect={handleSearchSelect}
                  onPlay={handleSearchPlay}
                />
              ) : isMainPanelPending ? (
                <div className="flex-1" />
              ) : !isPlaylistCollectionView && !activeTuttiShow ? (
                <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2">
                  {!showNoAccessBanner ? (
                    <div className="px-4 py-6 text-sm text-[var(--player-text-muted)]">No readable projects found.</div>
                  ) : null}
                </div>
              ) : (
                <>
                  <header className="player-hero-surface shrink-0 border-b border-[var(--player-border-subtle)] px-6 pt-6 pb-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
                        {isPlaylistCollectionView ? 'Playlist' : 'Show'}
                      </span>
                    </div>
                    <h2 className="m-0 mt-1.5 truncate text-3xl lg:text-[2.5rem] font-extrabold leading-[1.08] tracking-[-0.025em] text-[var(--player-text-primary)]">
                      {isPlaylistCollectionView
                        ? selectedPlaylist.name
                        : activeTuttiShow.name}
                    </h2>
                    <div className="mt-2 text-xs font-medium text-[var(--player-text-secondary)] tabular-nums">
                      {heroMetaText}
                    </div>
                    <div className="mt-4 flex items-center gap-3.5">
                      <button
                        type="button"
                        disabled={!heroCanPlay}
                        onClick={() => {
                          if (isHeroCollectionActive) {
                            void handleTogglePlay();
                            return;
                          }
                          if (isPlaylistCollectionView && firstPlayablePlaylistRow) {
                            void handlePlayPlaylistRow(firstPlayablePlaylistRow);
                            return;
                          }
                          if (!isPlaylistCollectionView && tuttiQueue.length) {
                            void playCollectionAtIndex({
                              collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
                              collectionId: currentShowCollectionId,
                              queue: tuttiQueue,
                              index: 0,
                            });
                          }
                        }}
                        className="player-play-cta inline-flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full transition-[transform,filter,box-shadow] duration-150 hover:scale-[1.04] active:scale-[0.97] disabled:hover:scale-100 disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--player-bg-surface)]"
                        aria-label={isHeroPlaying
                          ? `Pause ${isPlaylistCollectionView ? selectedPlaylist.name : activeTuttiShow.name}`
                          : `Play ${isPlaylistCollectionView ? selectedPlaylist.name : activeTuttiShow.name}`}
                        title={isHeroPlaying ? 'Pause' : 'Play'}
                      >
                        {isHeroPlaying ? (
                          <Pause size={21} className="fill-current" />
                        ) : (
                          <Play size={21} className="fill-current translate-x-[1.5px]" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!heroCanPlay}
                        data-active={shuffleEnabled ? 'true' : 'false'}
                        aria-label="Shuffle"
                        aria-pressed={shuffleEnabled}
                        onClick={() => setShuffleEnabled((previous) => !previous)}
                        className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--player-hover)] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--player-bg-surface)] ${
                          shuffleEnabled
                            ? 'text-[var(--player-accent-text)]'
                            : 'text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)]'
                        }`}
                        title={shuffleEnabled ? 'Shuffle on' : 'Shuffle off'}
                      >
                        <Shuffle size={19} />
                        {shuffleEnabled ? (
                          <span className="absolute bottom-1 h-1 w-1 rounded-full bg-[var(--player-accent)]" />
                        ) : null}
                      </button>
                    </div>
                  </header>
                  <div className={`grid h-[38px] min-h-[38px] max-h-[38px] shrink-0 ${PLAYER_TRACK_TABLE_GRID} items-center border-b border-[var(--player-border-subtle)] pl-6 pr-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--player-text-muted)]`}>
                    <div className="pr-4 text-right">#</div>
                    <div>Title</div>
                    <div className="flex items-center justify-end">
                      <span title="Length" aria-label="Length" className="inline-flex items-center">
                        <Clock size={14} />
                      </span>
                    </div>
                    <div />
                  </div>
                  <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2">
                    {isPlaylistCollectionView ? (
                      <>
                        {(() => {
                          const activeDrag = playlistDragState?.playlistId === selectedPlaylist.id
                            ? playlistDragState
                            : null;
                          const playlistRowDragEnabled = activePlaylistRows.length > 1
                            && playlistReorderPendingId !== selectedPlaylist.id;
                          return (
                            <>
                        {activePlaylistRows.map((row, index) => {
                          const rowTitle = row.unavailable
                            ? '[Unavailable]'
                            : `${row.mix?.name || row.mix?.projectName || 'Mix'}`;
                          const isActive = Boolean(
                            !row.unavailable
                            && row.queueIndex >= 0
                            && currentPlaybackItem
                            && playbackCollectionType === PLAYER_COLLECTION_TYPES.PLAYLIST
                            && String(playbackCollectionId) === String(selectedPlaylist.id)
                            && playbackIndex === row.queueIndex
                          );
                          const isSelectedRow = Boolean(
                            !isActive
                            && !row.unavailable
                            && highlightedRow?.collectionType === PLAYER_COLLECTION_TYPES.PLAYLIST
                            && String(highlightedRow?.collectionId) === String(selectedPlaylist.id)
                            && highlightedRow?.index === row.queueIndex
                          );
                          const isDraggedRow = activeDrag?.itemId === row.id;
                          const slotIndexBeforeRow = index;
                          const beforeSlotActive = (
                            activeDrag
                            && !isNoopPlaylistDropSlot(activeDrag.fromIndex, slotIndexBeforeRow)
                            && activeDrag.overSlotIndex === slotIndexBeforeRow
                          );
                          const bottomSlotActive = (
                            activeDrag
                            && index === activePlaylistRows.length - 1
                            && !isNoopPlaylistDropSlot(activeDrag.fromIndex, activePlaylistRows.length)
                            && activeDrag.overSlotIndex === activePlaylistRows.length
                          );
                          const showId = row.mix?.showId ? String(row.mix.showId) : '';
                          const canNavigateToShow = Boolean(
                            showId && tuttiShows.some((candidate) => String(candidate.id) === showId)
                          );
                          return (
                            <div
                              key={row.id}
                              className="relative"
                            >
                              {beforeSlotActive ? (
                                <div className="pointer-events-none absolute left-4 right-4 top-0 z-20 h-0.5 bg-[var(--player-accent)]" />
                              ) : null}
                              {bottomSlotActive ? (
                                <div className="pointer-events-none absolute left-4 right-4 bottom-0 z-20 h-0.5 bg-[var(--player-accent)]" />
                              ) : null}
                              <div
                                draggable={!row.unavailable && Boolean(row.mix) && playlistReorderPendingId !== selectedPlaylist.id}
                                data-active={isActive ? 'true' : 'false'}
                                data-selected={isSelectedRow ? 'true' : 'false'}
                                onDragStart={(event) => {
                                  if (row.unavailable || !row.mix || playlistReorderPendingId === selectedPlaylist.id) return;
                                  event.dataTransfer.effectAllowed = 'move';
                                  event.dataTransfer.setData('text/plain', row.id);
                                  setLibraryContextMenu(null);
                                  setProjectContextMenu(null);
                                  setPlaylistDragState({
                                    playlistId: selectedPlaylist.id,
                                    itemId: row.id,
                                    mix: row.mix,
                                    fromIndex: index,
                                    overSlotIndex: null,
                                  });
                                }}
                                onDragEnd={() => {
                                  setPlaylistDragState((previous) => (
                                    previous?.playlistId === selectedPlaylist.id ? null : previous
                                  ));
                                }}
                                onDragOver={(event) => {
                                  if (!playlistRowDragEnabled || !activeDrag) return;
                                  event.preventDefault();
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  const slotIndex = event.clientY < rect.top + (rect.height / 2)
                                    ? index
                                    : index + 1;
                                  handlePlaylistDropHover(event, slotIndex);
                                }}
                                onDrop={(event) => {
                                  if (!playlistRowDragEnabled || !activeDrag) return;
                                  event.preventDefault();
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  const slotIndex = event.clientY < rect.top + (rect.height / 2)
                                    ? index
                                    : index + 1;
                                  void handleCommitPlaylistDrop(slotIndex);
                                }}
                                onContextMenu={(event) => {
                                  if (row.unavailable || !row.mix) return;
                                  event.preventDefault();
                                  setActiveLibrarySubmenu(null);
                                  setLibraryContextMenu({
                                    entry: {
                                      kind: 'mix',
                                      mix: row.mix,
                                      sourcePlaylistId: selectedPlaylist.id,
                                      sourcePlaylistItemId: row.id,
                                    },
                                    x: event.clientX,
                                    y: event.clientY,
                                  });
                                }}
                                onClick={() => {
                                  if (row.unavailable || row.queueIndex < 0) return;
                                  handleHighlightRow(PLAYER_COLLECTION_TYPES.PLAYLIST, selectedPlaylist.id, row.queueIndex);
                                }}
                                onDoubleClick={async () => {
                                  await handlePlayPlaylistRow(row);
                                }}
                                className={`player-track-row group relative grid ${PLAYER_TRACK_TABLE_GRID} items-center rounded-lg pl-4 pr-0 py-2 min-h-[54px] text-sm cursor-default ${
                                  row.unavailable ? 'text-[var(--player-text-disabled)]' : ''
                                } ${
                                  isDraggedRow ? 'opacity-40 cursor-grabbing' : ''
                                }`}
                              >
                                <div className="flex items-center justify-end pr-4 min-w-0">
                                  {isActive && isPlaying ? (
                                    <span className="group-hover:hidden flex items-end gap-[2px] h-3.5" aria-hidden="true">
                                      <span className="player-eq-bar" />
                                      <span className="player-eq-bar" />
                                      <span className="player-eq-bar" />
                                    </span>
                                  ) : (
                                    <span className={`group-hover:hidden truncate tabular-nums text-xs ${
                                      isActive ? 'text-[var(--player-accent-text)] font-semibold' : 'text-[var(--player-text-secondary)]'
                                    }`}>
                                      {index + 1}
                                    </span>
                                  )}
                                  {!row.unavailable ? (
                                    <button
                                      type="button"
                                      draggable={false}
                                      onClick={async (event) => {
                                        event.stopPropagation();
                                        await handlePlayPlaylistRow(row);
                                      }}
                                      className="hidden group-hover:flex -translate-x-[1px] items-center justify-center rounded cursor-pointer text-[var(--player-text-primary)] hover:text-[var(--player-accent-text)] focus:text-[var(--player-accent-text)]"
                                      title={`Play ${rowTitle}`}
                                    >
                                      <Play size={14} className="fill-current" />
                                    </button>
                                  ) : null}
                                </div>
                                <div className="min-w-0">
                                  <div className={`truncate leading-5 font-medium ${
                                    row.unavailable
                                      ? 'text-[var(--player-text-disabled)]'
                                      : isActive
                                        ? 'text-[var(--player-accent-text)] font-semibold'
                                        : 'text-[var(--player-text-primary)]'
                                  }`}>
                                    {rowTitle}
                                  </div>
                                  {!row.unavailable && row.mix?.showName ? (
                                    canNavigateToShow ? (
                                      <div className="mt-0.5 min-w-0 truncate text-xs leading-4">
                                        <button
                                          type="button"
                                          draggable={false}
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            handleNavigateToShow(showId);
                                          }}
                                          onDoubleClick={(event) => event.stopPropagation()}
                                          className="max-w-full truncate text-left text-xs leading-4 text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] hover:underline cursor-pointer transition-colors"
                                          title={`Open ${row.mix.showName}`}
                                        >
                                          {row.mix.showName}
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="mt-0.5 truncate text-xs leading-4 text-[var(--player-text-secondary)]">
                                        {row.mix.showName}
                                      </div>
                                    )
                                  ) : null}
                                </div>
                                <div className="text-right text-xs text-[var(--player-text-secondary)] tabular-nums">
                                  {formatDurationMs(row.mix?.durationMs, isActive ? durationSec : 0)}
                                </div>
                                <div className="flex items-center justify-center">
                                  {!row.unavailable && row.mix ? (
                                    <button
                                      type="button"
                                      draggable={false}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        const rect = event.currentTarget.getBoundingClientRect();
                                        setActiveLibrarySubmenu(null);
                                        setLibraryContextMenu({
                                          entry: {
                                            kind: 'mix',
                                            mix: row.mix,
                                            sourcePlaylistId: selectedPlaylist.id,
                                            sourcePlaylistItemId: row.id,
                                          },
                                          x: rect.right,
                                          y: rect.bottom + 4,
                                        });
                                      }}
                                      className="cursor-pointer rounded-md p-1 text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] hover:bg-[var(--player-pressed)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                                      title="Options"
                                    >
                                      <MoreHorizontal size={14} />
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                            </>
                          );
                        })()}
                        {!activePlaylistRows.length ? (
                          <div className="px-4 py-6 text-sm text-[var(--player-text-muted)]">No playlist items.</div>
                        ) : null}
                      </>
                    ) : (
                      <>
                        {(activeTuttiMixes || []).map((mix, index) => {
                          const collectionId = activeTuttiShow ? `show:${activeTuttiShow.id}` : 'tutti';
                          const isActive = Boolean(
                            currentPlaybackItem
                            && playbackCollectionType === PLAYER_COLLECTION_TYPES.TUTTI
                            && String(playbackCollectionId) === String(collectionId)
                            && playbackIndex === index
                          );
                          const isSelectedRow = Boolean(
                            !isActive
                            && highlightedRow?.collectionType === PLAYER_COLLECTION_TYPES.TUTTI
                            && String(highlightedRow?.collectionId) === String(collectionId)
                            && highlightedRow?.index === index
                          );
                          const displayNum = formatMusicalNumberForDisplay(mix.musicalNumber);
                          const listTitle = `${displayNum ? `${displayNum} - ` : ''}${mix.projectName || mix.name || 'Untitled Project'}`;
                          return (
                            <div
                              key={mix.id}
                              data-active={isActive ? 'true' : 'false'}
                              data-selected={isSelectedRow ? 'true' : 'false'}
                              onClick={() => handleHighlightRow(PLAYER_COLLECTION_TYPES.TUTTI, collectionId, index)}
                              onDoubleClick={async () => {
                                await playCollectionAtIndex({
                                  collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
                                  collectionId,
                                  queue: tuttiQueue,
                                  index,
                                });
                              }}
                              onContextMenu={(event) => {
                                event.preventDefault();
                                handleHighlightRow(PLAYER_COLLECTION_TYPES.TUTTI, collectionId, index);
                                setProjectContextMenu({ mix, x: event.clientX, y: event.clientY });
                              }}
                              className={`player-track-row group relative grid ${PLAYER_TRACK_TABLE_GRID} items-center rounded-lg pl-4 pr-0 py-2 min-h-[54px] text-sm cursor-default`}
                            >
                              <div className="flex items-center justify-end pr-4 min-w-0">
                                {isActive && isPlaying ? (
                                  <span className="group-hover:hidden flex items-end gap-[2px] h-3.5" aria-hidden="true">
                                    <span className="player-eq-bar" />
                                    <span className="player-eq-bar" />
                                    <span className="player-eq-bar" />
                                  </span>
                                ) : (
                                  <span className={`group-hover:hidden truncate tabular-nums text-xs ${
                                    isActive ? 'text-[var(--player-accent-text)] font-semibold' : 'text-[var(--player-text-secondary)]'
                                  }`}>
                                    {displayNum || (index + 1)}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={async (event) => {
                                    event.stopPropagation();
                                    await playCollectionAtIndex({
                                      collectionType: PLAYER_COLLECTION_TYPES.TUTTI,
                                      collectionId,
                                      queue: tuttiQueue,
                                      index,
                                    });
                                  }}
                                  className="hidden group-hover:flex -translate-x-[1px] items-center justify-center rounded cursor-pointer text-[var(--player-text-primary)] hover:text-[var(--player-accent-text)] focus:text-[var(--player-accent-text)]"
                                  title={`Play ${listTitle}`}
                                >
                                  <Play size={14} className="fill-current" />
                                </button>
                              </div>
                              <div className="min-w-0 truncate">
                                <span className="sr-only">{listTitle}</span>
                                <span
                                  aria-hidden="true"
                                  className={`truncate ${
                                    isActive
                                      ? 'text-[var(--player-accent-text)] font-semibold'
                                      : 'text-[var(--player-text-primary)] font-medium'
                                  }`}
                                >
                                  {mix.projectName || mix.name || 'Untitled Project'}
                                </span>
                              </div>
                              <div className="text-right text-xs text-[var(--player-text-secondary)] tabular-nums">
                                {formatDurationMs(mix.durationMs, isActive ? durationSec : 0)}
                              </div>
                              <div className="flex items-center justify-center">
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    const rect = event.currentTarget.getBoundingClientRect();
                                    setProjectContextMenu({ mix, x: rect.right, y: rect.bottom + 4 });
                                  }}
                                  className="cursor-pointer rounded-md p-1 text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] hover:bg-[var(--player-pressed)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                                  title="Options"
                                >
                                  <MoreHorizontal size={14} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {!activeTuttiMixes.length ? (
                          <div className="px-4 py-6 text-sm text-[var(--player-text-muted)]">No readable projects found.</div>
                        ) : null}
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            <PlayerControlsSidebar
              speedControlsEnabled={speedControlsEnabled}
              playbackSpeed={playbackSpeed}
              onToggleSpeed={handleTogglePlaybackSpeed}
              transposeControlsEnabled={transposeControlsEnabled}
              playbackTranspose={playbackTranspose}
              lastPlaybackTranspose={lastNonZeroTransposeRef.current}
              onToggleTranspose={handleToggleTranspose}
              metronomeControlsEnabled={metronomeControlsEnabled}
              metronomeVolume={metronomeVolume}
              isMetronomeMuted={isMetronomeMuted}
              onToggleMetronomeMute={handleToggleMetronomeMute}
              practiceControlsEnabled={practiceControlsEnabled}
              practiceFocusControl={practiceFocusControl}
              focusControlDisabled={focusControlDisabled}
              focusStep={focusStep}
              focusSliderPosition={focusSliderPosition}
              onTogglePracticeFocus={handleTogglePracticeFocus}
              onSetPracticeFocusControl={setPracticeFocusControl}
              onFocusSliderClick={handleFocusSliderClick}
              onFocusDragTooltipChange={(nextIndex) =>
                setSliderDragTooltip(nextIndex == null ? null : { kind: 'focus', value: nextIndex })
              }
              practicePanRange={practicePanRange}
              visualPanRangeValue={visualPanRangeValue}
              panControlDisabled={panControlDisabled}
              showPanRangeHighlight={showPanRangeHighlight}
              practicePanHighlightPixel={practicePanHighlightPixel}
              practicePanKnobPixel={practicePanKnobPixel}
              showPanFocusAxisMarker={showPanFocusAxisMarker}
              practicePanFocusAxisPixel={practicePanFocusAxisPixel}
              onTogglePracticePanRange={handleTogglePracticePanRange}
              isRendering={isRendering}
              sliderDragTooltip={sliderDragTooltip}
              sliderEditTooltip={sliderEditTooltip}
              beginSliderDrag={beginSliderDrag}
              openSliderEdit={openSliderEdit}
              commitSliderEdit={commitSliderEdit}
              setSliderEditTooltip={setSliderEditTooltip}
              formatSliderValue={formatSliderValue}
              onWidthChangingChange={setControlsWidthChanging}
            />
          </div>
        </div>
      </div>

      {libraryContextMenu ? (() => {
        const contextEntry = libraryContextMenu.entry;
        const flipSubmenuLeft = libraryContextMenu.x > (typeof window !== 'undefined' ? window.innerWidth - 420 : 0);
        const renderLibraryMoveSubmenu = ({
          label,
          createLabel,
          CreateIcon,
          createAction,
          rootAction,
          targets,
          TargetIcon,
          targetAction,
          emptyLabel,
        }) => (
          <div
            className="relative"
            onMouseEnter={() => setActiveLibrarySubmenu('move')}
            onMouseLeave={() => setActiveLibrarySubmenu((current) => (current === 'move' ? null : current))}
          >
            <button
              type="button"
              onClick={() => setActiveLibrarySubmenu((current) => (current === 'move' ? null : 'move'))}
              className="player-menu-item flex w-full items-center justify-between gap-3 px-2.5 py-2 text-left text-sm"
            >
              <span className="flex items-center gap-2.5">
                <FolderInput size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                <span>{label}</span>
              </span>
              <ChevronRight size={14} className="shrink-0 text-[var(--player-text-secondary)]" />
            </button>
            {activeLibrarySubmenu === 'move' ? (
              <div
                className={`absolute -top-1.5 z-[60] ${
                  flipSubmenuLeft ? 'right-full pr-2' : 'left-full pl-2'
                }`}
              >
                <div className="player-menu max-h-64 min-w-[196px] overflow-auto rounded-xl p-1.5">
                  <button
                    type="button"
                    onClick={async () => handleLibraryContextAction(createAction)}
                    className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                  >
                    <CreateIcon size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                    <span className="truncate">{createLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => handleLibraryContextAction(rootAction, null)}
                    className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                  >
                    <Library size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                    <span className="truncate">Library root</span>
                  </button>
                  <div className="my-1 border-t border-[var(--player-border-subtle)]" />
                  {targets.length ? targets.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={async () => handleLibraryContextAction(targetAction, item.id)}
                      className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                    >
                      <TargetIcon size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                      <span className="truncate">{item.name}</span>
                    </button>
                  )) : (
                    <div className="px-2.5 py-1.5 text-xs text-[var(--player-text-muted)]">{emptyLabel}</div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        );

        return (
        <div
          ref={libraryContextMenuRef}
          className="fixed z-50"
          style={libraryContextMenuStyle || undefined}
        >
          <div className="player-menu min-w-[204px] rounded-xl p-1.5">
            <button
              type="button"
              onClick={async () => handleLibraryContextAction('create_playlist')}
              className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
            >
              <ListPlus size={15} className="shrink-0 text-[var(--player-text-muted)]" />
              <span>Create playlist</span>
            </button>
            <button
              type="button"
              onClick={async () => handleLibraryContextAction('create_folder')}
              className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
            >
              <FolderPlus size={15} className="shrink-0 text-[var(--player-text-muted)]" />
              <span>Create folder</span>
            </button>
            {contextEntry ? (
              <div className="my-1 border-t border-[var(--player-border-subtle)]" />
            ) : null}
            {contextEntry?.kind === 'mix' ? (
              <>
                <button
                  type="button"
                  onClick={async () => handleLibraryContextAction('credits')}
                  className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                >
                  <Info size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                  <span>Show Credits</span>
                </button>
                <button
                  type="button"
                  onClick={async () => handleLibraryContextAction('rename')}
                  className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                >
                  <Pencil size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                  <span>Rename</span>
                </button>
                {renderLibraryMoveSubmenu({
                  label: 'Move to playlist',
                  createLabel: 'New playlist',
                  CreateIcon: ListPlus,
                  createAction: 'move_to_new_playlist',
                  rootAction: 'move_to_playlist',
                  targets: listLibraryPlaylistMoveTargets(playlists, contextEntry.sourcePlaylistId),
                  TargetIcon: ListMusic,
                  targetAction: 'move_to_playlist',
                  emptyLabel: 'No playlists',
                })}
                <button
                  type="button"
                  onClick={async () => handleLibraryContextAction('duplicate')}
                  className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                >
                  <Copy size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                  <span>Create duplicate</span>
                </button>
                {canOpenTargetInDaw(contextEntry.mix) ? (
                  <div
                    className="relative"
                    onMouseEnter={() => setActiveLibrarySubmenu('daw')}
                    onMouseLeave={() => setActiveLibrarySubmenu((current) => (current === 'daw' ? null : current))}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveLibrarySubmenu((current) => (current === 'daw' ? null : 'daw'))}
                      className="player-menu-item flex w-full items-center justify-between gap-3 px-2.5 py-2 text-left text-sm"
                    >
                      <span className="flex items-center gap-2.5">
                        <AudioLines size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                        <span>Open in DAW</span>
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-[var(--player-text-secondary)]" />
                    </button>
                    {activeLibrarySubmenu === 'daw' ? (
                      <div
                        className={`absolute -top-1.5 z-[60] ${
                          flipSubmenuLeft ? 'right-full pr-2' : 'left-full pl-2'
                        }`}
                      >
                        <div className="player-menu min-w-[172px] overflow-hidden rounded-xl p-1.5">
                          <button
                            type="button"
                            disabled={!canEditMixInDaw(contextEntry.mix)}
                            title={canEditMixInDaw(contextEntry.mix) ? 'Edit mix in DAW' : 'Only the mix creator can edit this mix'}
                            onClick={async () => handleLibraryContextAction('edit_mix')}
                            className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <SlidersHorizontal size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                            <span>Edit mix</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => handleLibraryContextAction('edit_project')}
                            className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                          >
                            <FolderOpen size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                            <span>Edit project</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={async () => handleLibraryContextAction('new_from_project')}
                  className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                >
                  <Plus size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                  <span>Create new mix from this project</span>
                </button>
                <div className="my-1 border-t border-[var(--player-border-subtle)]" />
                <button
                  type="button"
                  onClick={async () => handleLibraryContextAction('delete')}
                  className="player-menu-item player-menu-item-danger flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                >
                  <Trash2 size={15} className="shrink-0" />
                  <span>Delete</span>
                </button>
              </>
            ) : contextEntry ? (
              <>
                {renderLibraryMoveSubmenu({
                  label: 'Move to folder',
                  createLabel: 'New folder',
                  CreateIcon: FolderPlus,
                  createAction: 'move_to_new_folder',
                  rootAction: 'move_to_folder',
                  targets: listLibraryFolderMoveTargets(
                    folders,
                    contextEntry.kind === 'folder' ? contextEntry.folder?.id : null
                  ),
                  TargetIcon: Folder,
                  targetAction: 'move_to_folder',
                  emptyLabel: 'No folders',
                })}
                <button
                  type="button"
                  onClick={async () => handleLibraryContextAction('rename')}
                  className="player-menu-item flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                >
                  <Pencil size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                  <span>Rename</span>
                </button>
                <div className="my-1 border-t border-[var(--player-border-subtle)]" />
                <button
                  type="button"
                  onClick={async () => handleLibraryContextAction('delete')}
                  className="player-menu-item player-menu-item-danger flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                >
                  <Trash2 size={15} className="shrink-0" />
                  <span>Delete</span>
                </button>
              </>
            ) : null}
          </div>
        </div>
        );
      })() : null}

      {projectContextMenu ? (
        <div
          ref={projectContextMenuRef}
          className="player-menu fixed z-50 min-w-[184px] rounded-xl py-1 overflow-hidden"
          style={projectContextMenuStyle || undefined}
        >
          <button
            onClick={handleShowCreditsFromContextMenu}
            className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
          >
            <Info size={15} className="shrink-0 text-[var(--player-text-muted)]" />
            <span>Show Credits</span>
          </button>
          {projectContextMenu.mix?.canCreateMixes !== false ? (
            <button
              onClick={handleCreateMixFromContextMenu}
              className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
            >
              <SlidersHorizontal size={15} className="shrink-0 text-[var(--player-text-muted)]" />
              <span>Create mix</span>
            </button>
          ) : null}
          {canOpenTargetInDaw(projectContextMenu.mix) && typeof onOpenDawProject === 'function' ? (
            <>
              <div className="my-1 border-t border-[var(--player-border-subtle)]" />
              <button
                onClick={handleEditInDawFromContextMenu}
                className="player-menu-item flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm"
              >
                <AudioLines size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                <span>Edit in DAW</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <CreditsDialog
        state={creditsDialog}
        onClose={() => setCreditsDialog(null)}
      />

      {mixDialog ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--player-bg-scrim)] backdrop-blur-sm px-4"
          onClick={() => {
            if (mixDialog.status === 'saving') return;
            setMixDialog(null);
          }}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--player-border-default)] bg-[var(--player-bg-surface)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-popover)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="player-hero-surface flex items-center justify-between border-b border-[var(--player-border-subtle)] px-6 py-4">
              <div>
                <div className="text-lg font-bold tracking-tight text-[var(--player-text-primary)]">Create Mix</div>
                <div className="text-sm text-[var(--player-text-secondary)]">
                  {mixDialog.projectLike?.musicalNumber ? `${mixDialog.projectLike.musicalNumber} - ` : ''}
                  {mixDialog.projectLike?.name || mixDialog.projectLike?.projectName || 'Project'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {mixDialogStep !== 'type' && mixDialogStep !== 'loading' && mixDialogStep !== 'saving' ? (
                  <button
                    type="button"
                    onClick={handleMixDialogBack}
                    className="rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
                  >
                    Back
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setMixDialog(null)}
                  disabled={mixDialog.status === 'saving'}
                  className="rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] disabled:opacity-50 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="px-6 py-5">
              {mixDialogStep === 'loading' ? (
                <div className="flex min-h-48 items-center justify-center gap-3 text-[var(--player-text-secondary)]">
                  <Loader2 size={20} className="animate-spin text-[var(--player-accent-text)]" />
                  <span>Loading mix options...</span>
                </div>
              ) : null}

              {mixDialogStep === 'saving' ? (
                <div className="flex min-h-48 items-center justify-center gap-3 text-[var(--player-text-secondary)]">
                  <Loader2 size={20} className="animate-spin text-[var(--player-accent-text)]" />
                  <span>Creating mix...</span>
                </div>
              ) : null}

              {mixDialogStep === 'type' ? (
                <div className="space-y-3 text-center">
                  <div className="text-sm font-medium text-[var(--player-text-secondary)]">Choose mix type</div>
                  <div className="grid gap-3 sm:grid-cols-4">
                    {mixTypeOptions.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          if (option.id === 'advanced') {
                            handleCreateAdvancedMixFromDialog();
                            return;
                          }
                          handleSelectMixType(option.id);
                        }}
                        className="rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-4 py-5 text-center text-sm font-semibold text-[var(--player-text-primary)] transition-colors hover:border-[var(--player-accent-border)] hover:bg-[var(--player-bg-popover)]"
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {mixDialogStep === 'group' ? (
                <div className="space-y-4 text-center">
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-[var(--player-text-secondary)]">Choose group</div>
                    <div className="text-xs text-[var(--player-text-muted)]">
                      {groupMixOptions.length === 3 ? 'Select one or two groups' : 'Select one group'}
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {groupMixOptions.map((option) => {
                      const isSelected = (mixDialog?.groupIds || []).includes(option.value);
                      return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => handleToggleMixGroup(option.value)}
                        className={`rounded-xl border px-4 py-5 text-center text-sm font-semibold transition-colors ${
                          isSelected
                            ? 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]'
                            : 'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-primary)] hover:border-[var(--player-border-strong)] hover:bg-[var(--player-bg-popover)]'
                        }`}
                      >
                        {option.label}
                      </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={handleConfirmGroupSelection}
                      disabled={!resolveGroupMixSelection(groupMixOptions, mixDialog?.groupIds)}
                      className="rounded-full bg-[var(--player-accent)] px-5 py-2 text-sm font-bold text-[var(--player-accent-foreground)] transition-colors hover:bg-[var(--player-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Continue
                    </button>
                  </div>
                </div>
              ) : null}

              {mixDialogStep === 'part' ? (
                <div className="space-y-4 text-center">
                  <div className="text-sm font-medium text-[var(--player-text-secondary)]">Choose part</div>
                  <div className="space-y-4">
                    {partMixSections.map((section) => (
                      <div key={section.label} className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-accent-text)]">
                          {section.label}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                          {section.options.map((option) => (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => handleSelectPartPreset(option)}
                              className="rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3 py-2.5 text-center text-sm font-medium text-[var(--player-text-primary)] transition-colors hover:border-[var(--player-accent-border)] hover:bg-[var(--player-bg-popover)]"
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {mixDialogStep === 'details' ? (
                <div className="space-y-5">
                  <div>
                    <div className="text-center text-sm font-medium text-[var(--player-text-secondary)]">Name</div>
                    <input
                      type="text"
                      value={mixDialog.name}
                      onChange={(event) => setMixDialog((previous) => (
                        previous ? { ...previous, name: event.target.value } : previous
                      ))}
                      className="mt-2 w-full rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] px-4 py-3 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
                      placeholder="Mix name"
                      autoFocus
                    />
                  </div>

                  <div className="space-y-3 text-center">
                    <div className="text-sm font-medium text-[var(--player-text-secondary)]">Place in</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {mixPlacementOptions.map((option) => {
                        const isSelected = mixDialog.placement === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => setMixDialog((previous) => (
                              previous ? { ...previous, placement: option.value } : previous
                            ))}
                            className={`rounded-xl border px-4 py-3 text-center text-sm font-semibold transition-colors ${
                              isSelected
                                ? 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]'
                                : 'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-primary)] hover:border-[var(--player-border-strong)] hover:bg-[var(--player-bg-popover)]'
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleCreateMixFromDialog}
                      className="rounded-full bg-[var(--player-accent)] px-5 py-2 text-sm font-bold text-[var(--player-accent-foreground)] transition-colors hover:bg-[var(--player-accent-hover)]"
                    >
                      Create Mix
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div
        data-player-region="transport-bar"
        className="bg-[var(--player-bg-canvas)] px-5 pt-2 pb-2.5 shrink-0"
      >
        <div className="grid min-h-[76px] grid-cols-[minmax(0,1fr)_minmax(380px,660px)_minmax(0,1fr)] items-center gap-4">
          <div className="min-w-0" data-player-region="now-playing">
            {currentPlaybackItem ? (
              (() => {
                const rawTitle = currentPlaybackItem.name || currentPlaybackItem.projectName || '';
                const strippedTitle = stripLeadingMusicalNumber(rawTitle, currentPlaybackItem.musicalNumber);
                return (
                  <>
                    <div
                      className="truncate text-sm font-semibold text-[var(--player-text-primary)]"
                      title={rawTitle}
                    >
                      {strippedTitle}
                    </div>
                    {currentPlaybackItem.showName ? (
                      <div className="truncate text-xs text-[var(--player-text-secondary)]">
                        {currentPlaybackItem.showName}
                      </div>
                    ) : null}
                  </>
                );
              })()
            ) : null}
          </div>

          <div className="flex min-h-[76px] w-full flex-col justify-center">
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setShuffleEnabled((previous) => !previous)}
                className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--player-hover)] disabled:opacity-40 ${shuffleButtonClass}`}
                disabled={!transportHasPlayable || isRendering}
                title={shuffleEnabled ? 'Shuffle on' : 'Shuffle off'}
              >
                <Shuffle size={17} />
                {shuffleEnabled ? (
                  <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[var(--player-accent)]" />
                ) : null}
              </button>
              <button
                type="button"
                onClick={handlePrevious}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors disabled:opacity-40"
                disabled={!transportHasQueue}
                title="Previous"
              >
                <SkipBack size={19} className="fill-current" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                className={`flex h-10 w-10 items-center justify-center rounded-full ${
                  transportHasPlayable
                    ? 'player-transport-play'
                    : 'border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] text-[var(--player-text-muted)] cursor-not-allowed'
                }`}
                disabled={!transportHasPlayable}
                title={isRendering ? 'Loading mix (click to cancel)...' : (isPlaying ? 'Pause' : 'Play')}
              >
                {isRendering ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : isPlaying ? (
                  <Pause size={18} className="fill-current" />
                ) : (
                  <Play size={18} className="fill-current translate-x-[1px]" />
                )}
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors disabled:opacity-40"
                disabled={!transportHasQueue}
                title="Next"
              >
                <SkipForward size={19} className="fill-current" />
              </button>
              <button
                type="button"
                onClick={handleCycleLoopMode}
                className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--player-hover)] disabled:opacity-40 ${loopButtonClass}`}
                title={`${loopLabel} (click to cycle off -> all -> one)`}
                disabled={!transportHasPlayable}
              >
                <LoopIcon size={17} />
                {loopMode !== PLAYER_LOOP_MODES.OFF ? (
                  <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[var(--player-accent)]" />
                ) : null}
              </button>
            </div>

            <div className="mt-1.5 flex items-center gap-3 w-full">
              <span className="w-10 text-right text-[11px] font-medium text-[var(--player-text-muted)] tabular-nums">
                {formatClock(currentTimeSec)}
              </span>
              <PlayerRangeSlider
                min={0}
                max={Math.max(durationSec, 0.001)}
                step={0.01}
                value={Math.min(currentTimeSec, durationSec || 0)}
                percent={timelinePct}
                onPointerDown={beginTimelineScrub}
                onPointerUp={endTimelineScrub}
                onPointerCancel={endTimelineScrub}
                onChange={(e) => handleSeek(Number(e.target.value), e)}
                ariaLabel="Seek playback position"
                className="flex-1 h-5"
              />
              <span className="w-10 text-left text-[11px] font-medium text-[var(--player-text-muted)] tabular-nums">
                {formatClock(durationSec)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleToggleLyricsView}
              disabled={!hasCurrentLyrics}
              className={`relative shrink-0 flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--player-hover)] ${
                !hasCurrentLyrics
                  ? 'text-[var(--player-text-secondary)]'
                  : (lyricsViewOpen && effectiveMainPanelView !== 'settings'
                      ? 'text-[var(--player-accent-text)]'
                      : 'text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)]')
              } disabled:cursor-not-allowed disabled:opacity-50`}
              title="Lyrics"
              aria-label="Lyrics"
              aria-pressed={lyricsViewOpen && hasCurrentLyrics && effectiveMainPanelView !== 'settings'}
            >
              <MicVocal size={18} />
              {lyricsViewOpen && hasCurrentLyrics && effectiveMainPanelView !== 'settings' ? (
                <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-[var(--player-accent)]" />
              ) : null}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMute}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                <VolumeIcon size={18} />
              </button>
              <div className="relative w-40 h-7 flex items-center">
                <PlayerRangeSlider
                  min={0}
                  max={100}
                  step={1}
                  value={volume}
                  percent={masterVolumePct}
                  readOnly
                  isDragging={sliderDragTooltip?.kind === 'master'}
                  onMouseDown={(event) => beginSliderDrag(event, {
                    kind: 'master',
                    value: volume,
                    min: 0,
                    max: 100,
                    step: 1,
                    disabled: isRendering,
                  })}
                  onDoubleClick={() => openSliderEdit('master', volume, isRendering)}
                  ariaLabel="Master volume"
                  title="Master Volume (double-click for numeric input)"
                  className="w-36 h-5"
                />
                {sliderDragTooltip?.kind === 'master' && (
                  <div
                    className="player-menu player-menu-active pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 block h-[22px] min-w-[3.5rem] px-2 py-0.5 text-xs leading-4 font-semibold tabular-nums rounded text-center z-50"
                    style={{ marginBottom: '4px' }}
                  >
                    {formatSliderValue('master', Number(sliderDragTooltip.value))}
                  </div>
                )}
                {sliderEditTooltip?.kind === 'master' && (
                  <input
                    type="text"
                    value={sliderEditTooltip.text}
                    onChange={(event) => setSliderEditTooltip((previous) => (
                      previous ? { ...previous, text: event.target.value } : previous
                    ))}
                    onFocus={(event) => event.target.select()}
                    onBlur={commitSliderEdit}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        event.currentTarget.blur();
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        setSliderEditTooltip(null);
                      }
                    }}
                    className="player-menu player-menu-editing absolute bottom-full left-1/2 -translate-x-1/2 block h-[22px] w-14 px-1.5 py-0.5 text-xs leading-4 font-semibold tabular-nums rounded text-center focus:outline-none z-50"
                    style={{ marginBottom: '4px' }}
                    autoFocus
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <CornerNotificationDock fallback />
    </div>
  );
}

export default PlayerDashboard;
