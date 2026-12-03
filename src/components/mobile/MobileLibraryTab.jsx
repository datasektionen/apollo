import React, { useMemo, useState } from 'react';
import {
  AudioLines,
  Folder,
  ListMusic,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Shuffle,
  CircleUserRound,
  MoreVertical,
  Plus,
} from 'lucide-react';
import { formatDurationMs } from '../../utils/playerTime';
import { formatMusicalNumberForDisplay } from '../../utils/naming';
import { useLongPress } from '../../hooks/useLongPress';

function formatPlaylistDurationLabel(items = []) {
  const totalMs = (items || []).reduce((sum, row) => {
    const ms = Number(row?.mix?.durationMs ?? row?.durationMs ?? 0);
    return Number.isFinite(ms) && ms > 0 ? sum + ms : sum;
  }, 0);
  if (totalMs <= 0) return '';
  const mins = Math.round(totalMs / 60000);
  return mins < 1 ? `${Math.max(1, Math.round(totalMs / 1000))} sec` : `${mins} min`;
}

function formatFolderCountParts({ folderCount = 0, playlistCount = 0, mixCount = 0 }) {
  const parts = [];
  if (folderCount > 0) parts.push(`${folderCount} ${folderCount === 1 ? 'folder' : 'folders'}`);
  if (playlistCount > 0) parts.push(`${playlistCount} ${playlistCount === 1 ? 'playlist' : 'playlists'}`);
  if (mixCount > 0) parts.push(`${mixCount} ${mixCount === 1 ? 'mix' : 'mixes'}`);
  return parts;
}

function triggerOnActivate(event, handler) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    handler();
  }
}

function MobileLibraryFolderRow({ folder, subtitle, onOpen, onOpenItemActions }) {
  const canOpenActions = typeof onOpenItemActions === 'function';
  const { handlers: longPressHandlers, isPressing } = useLongPress(
    () => onOpenItemActions?.({ kind: 'folder', folder, origin: 'library_list' }),
    { disabled: !canOpenActions }
  );

  return (
    <div
      onClick={() => onOpen(folder)}
      onKeyDown={(event) => {
        longPressHandlers.onKeyDown?.(event);
        if (!event.defaultPrevented) triggerOnActivate(event, () => onOpen(folder));
      }}
      data-pressing={isPressing ? 'true' : 'false'}
      className="player-longpress flex min-h-[64px] items-center justify-between px-4 py-3 hover:bg-[var(--player-hover)] active:bg-[var(--player-pressed)] transition-colors cursor-pointer"
      role="button"
      tabIndex={0}
      onPointerDown={longPressHandlers.onPointerDown}
      onPointerMove={longPressHandlers.onPointerMove}
      onPointerUp={longPressHandlers.onPointerUp}
      onPointerCancel={longPressHandlers.onPointerCancel}
      onPointerLeave={longPressHandlers.onPointerLeave}
      onClickCapture={longPressHandlers.onClickCapture}
      onContextMenu={longPressHandlers.onContextMenu}
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)]">
          <Folder size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-[var(--player-text-primary)]">
            {folder.name}
          </div>
          <div className="truncate text-xs text-[var(--player-text-secondary)] mt-0.5 tabular-nums">
            {subtitle}
          </div>
        </div>
      </div>
      <ChevronRight size={18} className="shrink-0 text-[var(--player-text-muted)]" />
    </div>
  );
}

function MobileLibraryPlaylistRow({ playlist, subtitle, onOpen, onOpenItemActions }) {
  const canOpenActions = typeof onOpenItemActions === 'function';
  const { handlers: longPressHandlers, isPressing } = useLongPress(
    () => onOpenItemActions?.({ kind: 'playlist', playlist, origin: 'library_list' }),
    { disabled: !canOpenActions }
  );

  return (
    <div
      onClick={() => onOpen(playlist)}
      onKeyDown={(event) => {
        longPressHandlers.onKeyDown?.(event);
        if (!event.defaultPrevented) triggerOnActivate(event, () => onOpen(playlist));
      }}
      data-pressing={isPressing ? 'true' : 'false'}
      className="player-longpress flex min-h-[64px] items-center justify-between px-4 py-3 hover:bg-[var(--player-hover)] active:bg-[var(--player-pressed)] transition-colors cursor-pointer"
      role="button"
      tabIndex={0}
      onPointerDown={longPressHandlers.onPointerDown}
      onPointerMove={longPressHandlers.onPointerMove}
      onPointerUp={longPressHandlers.onPointerUp}
      onPointerCancel={longPressHandlers.onPointerCancel}
      onPointerLeave={longPressHandlers.onPointerLeave}
      onClickCapture={longPressHandlers.onClickCapture}
      onContextMenu={longPressHandlers.onContextMenu}
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)]">
          <ListMusic size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-[var(--player-text-primary)]">
            {playlist.name}
          </div>
          <div className="truncate text-xs text-[var(--player-text-secondary)] mt-0.5 tabular-nums">
            {subtitle}
          </div>
        </div>
      </div>
      <ChevronRight size={18} className="shrink-0 text-[var(--player-text-muted)]" />
    </div>
  );
}

function MobileLibraryStandaloneMixRow({
  mix,
  subtitle,
  isThisPlaying,
  activeAndPlaying,
  onPlay,
  onOpenItemActions,
}) {
  const title = mix.name || mix.projectName || 'Mix';
  const canOpenActions = typeof onOpenItemActions === 'function';
  const openActions = () => {
    onOpenItemActions?.({ kind: 'library_mix', mix, origin: 'library_list' });
  };
  const { handlers: longPressHandlers, isPressing } = useLongPress(openActions, {
    disabled: !canOpenActions,
  });

  return (
    <div
      data-active={isThisPlaying ? 'true' : 'false'}
      data-pressing={isPressing ? 'true' : 'false'}
      className={`player-longpress flex min-h-[64px] items-center justify-between pl-4 ${
        canOpenActions ? 'pr-2' : 'pr-4'
      } transition-colors ${
        isThisPlaying ? 'bg-[var(--player-row-active)]' : 'hover:bg-[var(--player-hover)]'
      }`}
      {...longPressHandlers}
    >
      <div
        onClick={onPlay}
        onKeyDown={(event) => triggerOnActivate(event, onPlay)}
        className="flex min-h-[64px] min-w-0 flex-1 cursor-pointer items-center justify-between py-3 active:bg-[var(--player-pressed)]"
        role="button"
        tabIndex={0}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] ${
            isThisPlaying ? 'text-[var(--player-accent-text)]' : 'text-[var(--player-text-secondary)]'
          }`}>
            {activeAndPlaying ? (
              <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                <span className="player-eq-bar" />
                <span className="player-eq-bar" />
                <span className="player-eq-bar" />
              </span>
            ) : (
              <AudioLines size={18} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className={`truncate text-[15px] font-semibold ${
              isThisPlaying ? 'text-[var(--player-accent-text)]' : 'text-[var(--player-text-primary)]'
            }`}>
              {title}
            </div>
            <div className="truncate text-xs text-[var(--player-text-secondary)] mt-0.5">
              {subtitle}
            </div>
          </div>
        </div>
        {mix.durationMs ? (
          <div className="shrink-0 ml-3 min-w-[34px] text-right">
            <span className="text-xs text-[var(--player-text-muted)] tabular-nums">
              {formatDurationMs(mix.durationMs)}
            </span>
          </div>
        ) : null}
      </div>

      {canOpenActions ? (
        <button
          type="button"
          data-no-long-press="true"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            openActions();
          }}
          aria-label={`More options for ${title}`}
          className="ml-1 flex h-10 w-9 shrink-0 items-center justify-center rounded-full text-[var(--player-text-muted)] transition-colors active:bg-[var(--player-pressed)] active:text-[var(--player-text-primary)]"
        >
          <MoreVertical size={17} />
        </button>
      ) : null}
    </div>
  );
}

function MobilePlaylistTrackRow({
  row,
  idx,
  playlist,
  isThisPlaying,
  activeAndPlaying,
  onActivate,
  onOpenItemActions,
}) {
  const title = row.mix?.name || row.mix?.projectName || row.name || 'Mix Track';
  const unavailable = Boolean(row.unavailable || !row.mix);
  const canOpenActions = typeof onOpenItemActions === 'function';
  const openActions = () => {
    onOpenItemActions?.({
      kind: 'playlist_mix',
      mix: row.mix || { id: row.mixId || row.id, name: title },
      sourcePlaylistId: playlist?.id,
      sourcePlaylistItemId: row.id,
      unavailable,
      origin: 'drilled_playlist',
    });
  };
  const { handlers: longPressHandlers, isPressing } = useLongPress(openActions, {
    disabled: !canOpenActions,
  });

  return (
    <div
      data-active={isThisPlaying ? 'true' : 'false'}
      data-pressing={isPressing ? 'true' : 'false'}
      className={`player-longpress relative flex min-h-[54px] items-center justify-between pl-4 ${
        canOpenActions ? 'pr-2' : 'pr-4'
      } transition-colors ${
        isThisPlaying ? 'bg-[var(--player-row-active)]' : 'hover:bg-[var(--player-hover)]'
      }`}
      {...longPressHandlers}
    >
      <div
        onClick={() => {
          if (!unavailable) onActivate();
        }}
        onKeyDown={(event) => {
          if (!unavailable) triggerOnActivate(event, onActivate);
        }}
        className={`flex min-h-[54px] min-w-0 flex-1 items-center justify-between py-2 ${
          unavailable ? 'cursor-default opacity-55' : 'cursor-pointer active:bg-[var(--player-pressed)]'
        }`}
        role="button"
        tabIndex={0}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="flex w-5 shrink-0 items-center justify-start">
            {activeAndPlaying ? (
              <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                <span className="player-eq-bar" />
                <span className="player-eq-bar" />
                <span className="player-eq-bar" />
              </span>
            ) : (
              <span className={`truncate text-xs font-medium tabular-nums ${
                isThisPlaying ? 'text-[var(--player-accent-text)] font-semibold' : 'text-[var(--player-text-secondary)]'
              }`}>
                {idx + 1}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className={`truncate text-[15px] leading-5 font-semibold ${
              isThisPlaying ? 'text-[var(--player-accent-text)]' : 'text-[var(--player-text-primary)]'
            }`}>
              {title}
            </div>
            <div className="mt-0.5 truncate text-xs leading-4 text-[var(--player-text-secondary)]">
              {unavailable ? 'Unavailable mix' : (row.mix?.showName || 'Playlist item')}
            </div>
          </div>
        </div>

        <div className="shrink-0 ml-3 min-w-[34px] text-right">
          <span className={`text-xs tabular-nums ${
            isThisPlaying ? 'text-[var(--player-accent-text)] font-medium' : 'text-[var(--player-text-muted)]'
          }`}>
            {formatDurationMs(row.mix?.durationMs)}
          </span>
        </div>
      </div>

      {canOpenActions ? (
        <button
          type="button"
          data-no-long-press="true"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            openActions();
          }}
          aria-label={`More options for ${title}`}
          className="ml-1 flex h-10 w-9 shrink-0 items-center justify-center rounded-full text-[var(--player-text-muted)] transition-colors active:bg-[var(--player-pressed)] active:text-[var(--player-text-primary)]"
        >
          <MoreVertical size={17} />
        </button>
      ) : null}
    </div>
  );
}

function MobileHeroTitleLongPress({ onLongPress, disabled = false, children }) {
  const { handlers, isPressing } = useLongPress(onLongPress, { disabled });
  return (
    <div
      data-pressing={isPressing ? 'true' : 'false'}
      className="player-longpress rounded-xl -mx-1.5 px-1.5 py-0.5"
      {...handlers}
    >
      {children}
    </div>
  );
}

export function MobileLibraryTab({
  loading = false,
  playlists = [],
  folders = [],
  playlistItemsByPlaylistId = {},
  myMixes = [],
  tuttiMixes = [],
  activeQueueItem,
  isPlaying,
  shuffleEnabled = false,
  onToggleShuffle,
  onTogglePlay,
  onPlayLibraryMix,
  onPlayPlaylistRow,
  onOpenUserMenu,
  onOpenItemActions = null,
  onOpenCreateSheet = null,
  drilledPlaylistId = undefined,
  onDrilledPlaylistChange = null,
  drilledFolderId = undefined,
  onOpenFolder = null,
  onBackFolder = null,
  backLabelOverride = null,
}) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [localDrilledPlaylist, setLocalDrilledPlaylist] = useState(null);
  const [localDrilledFolderId, setLocalDrilledFolderId] = useState(null);

  const folderById = useMemo(
    () => new Map((folders || []).map((folder) => [String(folder.id), folder])),
    [folders]
  );

  const playlistMixIds = useMemo(() => new Set(
    Object.values(playlistItemsByPlaylistId || {})
      .flat()
      .map((item) => item?.mixId || item?.mix?.id)
      .filter(Boolean)
      .map((mixId) => String(mixId))
  ), [playlistItemsByPlaylistId]);

  const activeFolderId = drilledFolderId !== undefined ? drilledFolderId : localDrilledFolderId;
  const drilledFolder = activeFolderId
    ? (folderById.get(String(activeFolderId)) || null)
    : null;

  const drilledPlaylist = drilledPlaylistId !== undefined
    ? (playlists.find((playlist) => String(playlist.id) === String(drilledPlaylistId)) || null)
    : localDrilledPlaylist;

  const setDrilledPlaylist = (nextPlaylist) => {
    if (onDrilledPlaylistChange) {
      onDrilledPlaylistChange(nextPlaylist ? String(nextPlaylist.id) : null);
    } else {
      setLocalDrilledPlaylist(nextPlaylist || null);
    }
  };

  const openFolder = (folder) => {
    if (!folder?.id) return;
    if (onOpenFolder) {
      onOpenFolder(String(folder.id));
    } else {
      setLocalDrilledFolderId(String(folder.id));
    }
  };

  const navigateBackFromFolder = (folder) => {
    const parentId = folder?.parentFolderId && folderById.has(String(folder.parentFolderId))
      ? String(folder.parentFolderId)
      : null;
    if (onBackFolder) {
      onBackFolder(parentId);
    } else {
      setLocalDrilledFolderId(parentId);
    }
  };

  const getFolderContents = (folderId) => {
    const key = String(folderId);
    const childFolders = (folders || []).filter((folder) => String(folder.parentFolderId || '') === key);
    const childPlaylists = (playlists || []).filter((playlist) => String(playlist.folderId || '') === key);
    const childMixes = (myMixes || []).filter(
      (mix) => String(mix.folderId || '') === key && !playlistMixIds.has(String(mix.id))
    );
    return { childFolders, childPlaylists, childMixes };
  };

  const renderFolderRow = (folder) => {
    const { childFolders, childPlaylists, childMixes } = getFolderContents(folder.id);
    const countParts = formatFolderCountParts({
      folderCount: childFolders.length,
      playlistCount: childPlaylists.length,
      mixCount: childMixes.length,
    });
    const subtitle = countParts.length > 0 ? `Folder · ${countParts.join(' · ')}` : 'Folder';
    return (
      <MobileLibraryFolderRow
        key={folder.id}
        folder={folder}
        subtitle={subtitle}
        onOpen={openFolder}
        onOpenItemActions={onOpenItemActions}
      />
    );
  };

  const renderPlaylistRow = (playlist, { showParentFolder = false } = {}) => {
    const count = (playlistItemsByPlaylistId[playlist.id] || []).length;
    const parentFolder = showParentFolder && playlist.folderId
      ? folderById.get(String(playlist.folderId))
      : null;
    const subtitleParts = [
      parentFolder ? parentFolder.name : 'Playlist',
      `${count} ${count === 1 ? 'mix' : 'mixes'}`,
    ];
    return (
      <MobileLibraryPlaylistRow
        key={playlist.id}
        playlist={playlist}
        subtitle={subtitleParts.join(' · ')}
        onOpen={setDrilledPlaylist}
        onOpenItemActions={onOpenItemActions}
      />
    );
  };

  const renderStandaloneMixRow = (mix) => {
    const isThisPlaying = Boolean(
      activeQueueItem && (
        String(activeQueueItem.id || '') === String(mix.id)
        || String(activeQueueItem.mixId || '') === String(mix.id)
      )
    );
    const activeAndPlaying = isThisPlaying && isPlaying;
    const num = formatMusicalNumberForDisplay(mix.musicalNumber || '');
    const subtitle = mix.showName || (num ? `${num} · Mix` : 'Mix');
    const handlePlay = () => {
      if (isThisPlaying && onTogglePlay) {
        onTogglePlay();
      } else {
        onPlayLibraryMix?.(mix);
      }
    };
    return (
      <MobileLibraryStandaloneMixRow
        key={mix.id}
        mix={mix}
        subtitle={subtitle}
        isThisPlaying={isThisPlaying}
        activeAndPlaying={activeAndPlaying}
        onPlay={handlePlay}
        onOpenItemActions={onOpenItemActions}
      />
    );
  };

  if (drilledPlaylist) {
    const items = playlistItemsByPlaylistId[drilledPlaylist.id] || [];
    const durationLabel = formatPlaylistDurationLabel(items);
    const metaText = [`${items.length} ${items.length === 1 ? 'mix' : 'mixes'}`, durationLabel].filter(Boolean).join(' · ');
    const firstPlayableIndex = items.findIndex((row) => !row.unavailable && (row.mix || row.id));
    const firstPlayable = firstPlayableIndex >= 0 ? items[firstPlayableIndex] : null;
    const isPlaylistActive = Boolean(
      activeQueueItem && items.some((row) => (
        activeQueueItem.id === row.mix?.id
        || activeQueueItem.mixId === row.mix?.id
        || activeQueueItem.id === row.id
      ))
    );
    const isPlaylistPlaying = isPlaylistActive && isPlaying;
    const backLabel = backLabelOverride || drilledFolder?.name || 'Your Library';
    const openPlaylistOptions = () => {
      onOpenItemActions?.({ kind: 'playlist', playlist: drilledPlaylist, origin: 'drilled_playlist' });
    };

    return (
      <div className="flex-1 overflow-y-auto pb-36 select-none">
        {/* Sticky Back Header: exact RGB match with top of hero glow so zero seam appears */}
        <div className="sticky top-0 z-20 bg-[var(--player-bg-hero-header)] pt-safe backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 px-4 pt-2.5 pb-2">
            <button
              type="button"
              onClick={() => setDrilledPlaylist(null)}
              className="inline-flex min-w-0 items-center gap-1 -ml-1.5 py-1.5 pr-2 text-sm font-semibold text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
            >
              <ChevronLeft size={20} className="shrink-0" />
              <span className="truncate">{backLabel}</span>
            </button>
            {onOpenItemActions ? (
              <button
                type="button"
                onClick={openPlaylistOptions}
                aria-label={`More options for ${drilledPlaylist.name}`}
                className="flex h-9 w-9 -mr-1.5 shrink-0 items-center justify-center rounded-full text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:bg-[var(--player-pressed)] transition-colors"
              >
                <MoreVertical size={19} />
              </button>
            ) : null}
          </div>
        </div>

        {/* Editorial Typographic Playlist Hero (Zero Fake Artwork) */}
        <section className="player-hero-surface border-b border-[var(--player-border-subtle)] px-4 pt-4 pb-4">
          <MobileHeroTitleLongPress
            onLongPress={openPlaylistOptions}
            disabled={!onOpenItemActions}
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
              Playlist
            </div>
            <h1 className="mt-1 text-3xl font-extrabold leading-tight tracking-[-0.02em] text-[var(--player-text-primary)] break-words">
              {drilledPlaylist.name}
            </h1>
          </MobileHeroTitleLongPress>
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-xs font-medium text-[var(--player-text-secondary)] tabular-nums">
              {metaText}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              {onToggleShuffle ? (
                <button
                  type="button"
                  disabled={!firstPlayable}
                  onClick={onToggleShuffle}
                  aria-label="Shuffle"
                  aria-pressed={shuffleEnabled}
                  title={shuffleEnabled ? 'Shuffle on' : 'Shuffle off'}
                  className={`relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors active:scale-95 disabled:opacity-40 ${
                    shuffleEnabled
                      ? 'text-[var(--player-accent-text)]'
                      : 'text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)]'
                  }`}
                >
                  <Shuffle size={20} />
                  {shuffleEnabled ? (
                    <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-[var(--player-accent)]" />
                  ) : null}
                </button>
              ) : null}
              <button
                type="button"
                disabled={!firstPlayable}
                onClick={() => {
                  if (isPlaylistActive && onTogglePlay) {
                    onTogglePlay();
                  } else if (firstPlayable) {
                    onPlayPlaylistRow(firstPlayable, drilledPlaylist, firstPlayableIndex);
                  }
                }}
                className="player-play-cta inline-flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-40"
                aria-label={isPlaylistPlaying ? `Pause ${drilledPlaylist.name}` : `Play ${drilledPlaylist.name}`}
                title={isPlaylistPlaying ? 'Pause' : 'Play'}
              >
                {isPlaylistPlaying ? (
                  <Pause size={22} className="fill-current" />
                ) : (
                  <Play size={22} className="fill-current translate-x-[1.5px]" />
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Playlist Tracks List */}
        {items.length === 0 ? (
          <div className="py-12 px-4 text-center text-sm text-[var(--player-text-muted)]">
            This playlist is empty.
          </div>
        ) : (
          <div className="divide-y divide-[var(--player-border-subtle)]">
            {items.map((row, idx) => {
              const isThisPlaying = Boolean(
                activeQueueItem && (
                  activeQueueItem.id === row.mix?.id
                  || activeQueueItem.mixId === row.mix?.id
                  || activeQueueItem.id === row.id
                )
              );
              const activeAndPlaying = isThisPlaying && isPlaying;
              return (
                <MobilePlaylistTrackRow
                  key={row.id}
                  row={row}
                  idx={idx}
                  playlist={drilledPlaylist}
                  isThisPlaying={isThisPlaying}
                  activeAndPlaying={activeAndPlaying}
                  onActivate={() => {
                    if (isThisPlaying && onTogglePlay) {
                      onTogglePlay();
                    } else {
                      onPlayPlaylistRow(row, drilledPlaylist, idx);
                    }
                  }}
                  onOpenItemActions={onOpenItemActions}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (drilledFolder) {
    const parentFolder = drilledFolder.parentFolderId
      ? (folderById.get(String(drilledFolder.parentFolderId)) || null)
      : null;
    const backLabel = backLabelOverride || parentFolder?.name || 'Your Library';
    const { childFolders, childPlaylists, childMixes } = getFolderContents(drilledFolder.id);
    const countParts = formatFolderCountParts({
      folderCount: childFolders.length,
      playlistCount: childPlaylists.length,
      mixCount: childMixes.length,
    });
    const metaText = countParts.length > 0 ? countParts.join(' · ') : 'Empty folder';
    const hasItems = childFolders.length > 0 || childPlaylists.length > 0 || childMixes.length > 0;
    const openFolderOptions = () => {
      onOpenItemActions?.({ kind: 'folder', folder: drilledFolder, origin: 'drilled_folder' });
    };

    return (
      <div className="flex-1 overflow-y-auto pb-36 select-none">
        {/* Sticky Back Header: exact RGB match with top of hero glow so zero seam appears */}
        <div className="sticky top-0 z-20 bg-[var(--player-bg-hero-header)] pt-safe backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 px-4 pt-2.5 pb-2">
            <button
              type="button"
              onClick={() => navigateBackFromFolder(drilledFolder)}
              className="inline-flex min-w-0 items-center gap-1 -ml-1.5 py-1.5 pr-2 text-sm font-semibold text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
            >
              <ChevronLeft size={20} className="shrink-0" />
              <span className="truncate">{backLabel}</span>
            </button>
            <div className="flex shrink-0 items-center gap-1 -mr-1.5">
              {onOpenCreateSheet ? (
                <button
                  type="button"
                  onClick={() => onOpenCreateSheet(drilledFolder)}
                  aria-label="Create in folder"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
                >
                  <Plus size={18} />
                </button>
              ) : null}
              {onOpenItemActions ? (
                <button
                  type="button"
                  onClick={openFolderOptions}
                  aria-label={`More options for ${drilledFolder.name}`}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:bg-[var(--player-pressed)] transition-colors"
                >
                  <MoreVertical size={19} />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Editorial Typographic Folder Hero */}
        <section className="player-hero-surface border-b border-[var(--player-border-subtle)] px-4 pt-4 pb-4">
          <MobileHeroTitleLongPress
            onLongPress={openFolderOptions}
            disabled={!onOpenItemActions}
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
              Folder
            </div>
            <h1 className="mt-1 text-3xl font-extrabold leading-tight tracking-[-0.02em] text-[var(--player-text-primary)] break-words">
              {drilledFolder.name}
            </h1>
          </MobileHeroTitleLongPress>
          <p className="mt-1.5 text-xs font-medium text-[var(--player-text-secondary)] tabular-nums">
            {metaText}
          </p>
        </section>

        {/* Folder Contents: Subfolders, Playlists, and Standalone Mixes */}
        {!hasItems ? (
          <div className="py-12 px-4 text-center text-sm text-[var(--player-text-muted)]">
            This folder is empty.
          </div>
        ) : (
          <div className="divide-y divide-[var(--player-border-subtle)]">
            {childFolders.map((subfolder) => renderFolderRow(subfolder))}
            {childPlaylists.map((playlist) => renderPlaylistRow(playlist))}
            {childMixes.map((mix) => renderStandaloneMixRow(mix))}
          </div>
        )}
      </div>
    );
  }

  if ((drilledPlaylistId && !drilledPlaylist) || (activeFolderId && !drilledFolder)) {
    return <div className="flex-1 overflow-y-auto pb-36 select-none" />;
  }

  const rootFolders = (folders || []).filter(
    (folder) => !folder.parentFolderId || !folderById.has(String(folder.parentFolderId))
  );
  const rootPlaylists = (playlists || []).filter(
    (playlist) => !playlist.folderId || !folderById.has(String(playlist.folderId))
  );
  const rootMixes = (myMixes || []).filter(
    (mix) => (!mix.folderId || !folderById.has(String(mix.folderId))) && !playlistMixIds.has(String(mix.id))
  );

  const filteredPlaylists = activeFilter === 'folders'
    ? []
    : (activeFilter === 'playlists' ? playlists : rootPlaylists);
  const filteredFolders = activeFilter === 'playlists' ? [] : rootFolders;
  const filteredMixes = activeFilter === 'all' ? rootMixes : [];

  return (
    <div className="flex-1 overflow-y-auto pb-36 select-none">
      {/* Top Header: extends frosted surface edge-to-edge under status bar */}
      <div className="sticky top-0 z-20 bg-[var(--player-bg-canvas-translucent)] pt-safe backdrop-blur-md border-b border-[var(--player-border-subtle)]">
        <div className="px-4 pt-3 pb-3 space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenUserMenu}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
              aria-label="User Menu"
            >
              <CircleUserRound size={20} />
            </button>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--player-text-primary)]">Your Library</h1>
            {onOpenCreateSheet ? (
              <button
                type="button"
                onClick={() => onOpenCreateSheet(null)}
                className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
                aria-label="Create"
              >
                <Plus size={19} />
              </button>
            ) : null}
          </div>

          {/* Category Pills */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hidden py-0.5">
            {[
              { id: 'all', label: 'All' },
              { id: 'playlists', label: 'Playlists' },
              { id: 'folders', label: 'Folders' },
            ].map((pill) => {
              const active = activeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  aria-pressed={active}
                  onClick={() => setActiveFilter(pill.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                    active
                      ? 'bg-[var(--player-pill-active-bg)] text-[var(--player-pill-active-fg)]'
                      : 'border border-[var(--player-border-subtle)] bg-[var(--player-pill-bg)] text-[var(--player-pill-fg)] hover:text-[var(--player-text-primary)]'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Playlists, Folders, and Standalone Mixes List */}
      <div className="divide-y divide-[var(--player-border-subtle)]">
        {filteredPlaylists.map((playlist) => renderPlaylistRow(playlist, { showParentFolder: activeFilter === 'playlists' }))}
        {filteredFolders.map((folder) => renderFolderRow(folder))}
        {filteredMixes.map((mix) => renderStandaloneMixRow(mix))}

        {!loading && filteredPlaylists.length === 0 && filteredFolders.length === 0 && filteredMixes.length === 0 && (
          <div className="py-12 px-4 text-center text-sm text-[var(--player-text-muted)]">
            No library items found.
          </div>
        )}
      </div>
    </div>
  );
}

export default MobileLibraryTab;
