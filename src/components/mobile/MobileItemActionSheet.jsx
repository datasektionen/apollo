import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Folder,
  FolderInput,
  FolderPlus,
  Info,
  Layers,
  Library,
  ListMinus,
  ListMusic,
  ListPlus,
  Loader2,
  Music,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { formatMusicalNumberForDisplay } from '../../utils/naming';
import {
  listLibraryFolderMoveTargets,
  listLibraryPlaylistMoveTargets,
} from '../../utils/playerLibrary';
import { useVisualViewportInset } from '../../hooks/useVisualViewportInset';
import { useMobileSheetGestures } from './mobileSheetUtils';

function formatChildSummary({ folderCount = 0, playlistCount = 0, mixCount = 0 }) {
  const parts = [];
  if (folderCount > 0) parts.push(`${folderCount} ${folderCount === 1 ? 'folder' : 'folders'}`);
  if (playlistCount > 0) parts.push(`${playlistCount} ${playlistCount === 1 ? 'playlist' : 'playlists'}`);
  if (mixCount > 0) parts.push(`${mixCount} ${mixCount === 1 ? 'mix' : 'mixes'}`);
  return parts.join(', ');
}

function SheetRow({
  icon: Icon,
  label,
  caption = '',
  accent = false,
  danger = false,
  disabled = false,
  busy = false,
  hasSubView = false,
  trailing = null,
  onClick,
}) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 text-left transition-colors active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${
        caption ? 'min-h-[58px] py-2.5' : 'min-h-[50px] py-2.5'
      } ${
        danger
          ? 'text-[var(--player-danger)] active:bg-[var(--player-danger-soft)]'
          : 'text-[var(--player-text-primary)] active:bg-[var(--player-pressed)]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center ${
            danger
              ? 'text-[var(--player-danger)]'
              : accent
                ? 'text-[var(--player-accent-text)]'
                : 'text-[var(--player-text-secondary)]'
          }`}
        >
          {busy ? <Loader2 size={18} className="animate-spin text-[var(--player-accent-text)]" /> : <Icon size={19} strokeWidth={1.85} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium leading-5">{label}</div>
          {caption ? (
            <div className="mt-0.5 truncate text-xs leading-4 text-[var(--player-text-muted)]">
              {caption}
            </div>
          ) : null}
        </div>
      </div>
      {trailing ? (
        <span className="shrink-0">{trailing}</span>
      ) : hasSubView ? (
        <ChevronRight size={18} className="shrink-0 text-[var(--player-text-muted)]" />
      ) : null}
    </button>
  );
}

export function MobileItemActionSheet({
  isOpen,
  target = null,
  view = 'root',
  onViewChange,
  onClose,
  playlists = [],
  folders = [],
  playlistItemsByPlaylistId = {},
  myMixes = [],
  availableSongs = [],
  canOpenDaw = false,
  canEditMixInDaw = false,
  onStartCreateMix,
  onShowCredits,
  onOpenDawProject,
  onOpenAdvancedMix,
  onRename,
  onDelete,
  onDuplicate,
  onMoveToPlaylist,
  onMoveToNewPlaylist,
  onMoveToFolder,
  onMoveToNewFolder,
  onRemoveFromPlaylist,
  onCreatePlaylist,
  onCreateFolder,
}) {
  const [nameInput, setNameInput] = useState('');
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateName, setQuickCreateName] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [busyAction, setBusyAction] = useState(null);
  const nameInputRef = useRef(null);
  const quickInputRef = useRef(null);

  const keyboardInset = useVisualViewportInset(isOpen);

  const {
    dragOffsetY,
    isDraggingSheet,
    handleBackdropPointerDown,
    handleBackdropClick,
    dragHandlers,
  } = useMobileSheetGestures({
    isOpen,
    canDismiss: !busyAction,
    onClose,
  });

  const itemKind = target?.kind || null;
  const itemMix = target?.mix || null;
  const itemPlaylist = target?.playlist || null;
  const itemFolder = target?.folder || null;
  const origin = target?.origin || 'list';

  const itemTitle = useMemo(() => {
    if (itemKind === 'create') {
      return target?.folder?.name ? `Add to ${target.folder.name}` : 'Add to Your Library';
    }
    if (itemKind === 'playlist') return itemPlaylist?.name || 'Playlist';
    if (itemKind === 'folder') return itemFolder?.name || 'Folder';
    if (itemMix) return itemMix.name || itemMix.projectName || 'Track';
    return 'Options';
  }, [itemFolder?.name, itemKind, itemMix, itemPlaylist?.name, target?.folder?.name]);

  const itemSubtitle = useMemo(() => {
    if (itemKind === 'create') {
      return target?.folder?.name ? 'Create inside this folder' : 'Create a mix, playlist, or folder';
    }
    if (itemKind === 'tutti_song') {
      return [itemMix?.showName, 'Song'].filter(Boolean).join(' · ');
    }
    if (itemKind === 'library_mix' || itemKind === 'playlist_mix') {
      if (target?.unavailable) return 'Unavailable playlist item';
      return [itemMix?.showName, 'Mix'].filter(Boolean).join(' · ');
    }
    if (itemKind === 'playlist') {
      const count = (playlistItemsByPlaylistId?.[itemPlaylist?.id] || []).length;
      return `Playlist · ${count} ${count === 1 ? 'mix' : 'mixes'}`;
    }
    if (itemKind === 'folder') {
      return 'Folder';
    }
    return '';
  }, [itemKind, itemMix?.showName, itemPlaylist?.id, playlistItemsByPlaylistId, target?.folder?.name, target?.unavailable]);

  const folderChildCounts = useMemo(() => {
    if (itemKind !== 'folder' || !itemFolder?.id) {
      return { folderCount: 0, playlistCount: 0, mixCount: 0, total: 0 };
    }
    const key = String(itemFolder.id);
    const playlistMixIds = new Set(
      Object.values(playlistItemsByPlaylistId || {})
        .flat()
        .map((item) => item?.mixId || item?.mix?.id)
        .filter(Boolean)
        .map((id) => String(id))
    );
    const folderCount = (folders || []).filter((f) => String(f.parentFolderId || '') === key).length;
    const playlistCount = (playlists || []).filter((p) => String(p.folderId || '') === key).length;
    const mixCount = (myMixes || []).filter(
      (m) => String(m.folderId || '') === key && !playlistMixIds.has(String(m.id))
    ).length;
    return { folderCount, playlistCount, mixCount, total: folderCount + playlistCount + mixCount };
  }, [folders, itemFolder?.id, itemKind, myMixes, playlistItemsByPlaylistId, playlists]);

  // Reset form state whenever the sheet view or target changes.
  useEffect(() => {
    if (!isOpen) {
      setBusyAction(null);
      setQuickCreateOpen(false);
      setQuickCreateName('');
      setFilterQuery('');
      return;
    }
    setBusyAction(null);
    setQuickCreateOpen(false);
    setQuickCreateName('');
    setFilterQuery('');
    if (view === 'rename') {
      setNameInput(itemTitle);
    } else if (view === 'create-playlist' || view === 'create-folder') {
      setNameInput('');
    }
  }, [isOpen, view, itemTitle]);

  useEffect(() => {
    if (isOpen && (view === 'rename' || view === 'create-playlist' || view === 'create-folder')) {
      const id = setTimeout(() => {
        nameInputRef.current?.focus();
        if (view === 'rename') {
          nameInputRef.current?.select();
        }
      }, 60);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [isOpen, view]);

  useEffect(() => {
    if (quickCreateOpen) {
      const id = setTimeout(() => {
        quickInputRef.current?.focus();
      }, 40);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [quickCreateOpen]);

  const playlistMoveTargets = useMemo(() => {
    if (view !== 'move-playlist') return [];
    const list = listLibraryPlaylistMoveTargets(playlists, null);
    const q = filterQuery.trim().toLowerCase();
    return q ? list.filter((p) => String(p.name || '').toLowerCase().includes(q)) : list;
  }, [filterQuery, playlists, view]);

  const folderMoveTargets = useMemo(() => {
    if (view !== 'move-folder') return [];
    const excludeId = itemKind === 'folder' ? itemFolder?.id : null;
    const list = listLibraryFolderMoveTargets(folders, excludeId);
    const q = filterQuery.trim().toLowerCase();
    return q ? list.filter((f) => String(f.name || '').toLowerCase().includes(q)) : list;
  }, [filterQuery, folders, itemFolder?.id, itemKind, view]);

  const filteredSongs = useMemo(() => {
    if (view !== 'pick-song') return [];
    const eligible = (availableSongs || []).filter((song) => song?.projectId && song?.canCreateMixes !== false);
    const q = filterQuery.trim().toLowerCase();
    if (!q) return eligible;
    return eligible.filter((song) => {
      const text = `${song.musicalNumber || ''} ${song.name || ''} ${song.projectName || ''} ${song.showName || ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [availableSongs, filterQuery, view]);

  if (!isOpen || !target) return null;

  const canCreateMix = Boolean(itemMix?.projectId) && itemMix?.canCreateMixes !== false;
  const isNowPlaying = origin === 'now_playing';
  const isUnavailable = Boolean(target.unavailable);

  const runAsync = async (actionKey, fn) => {
    if (busyAction) return;
    setBusyAction(actionKey);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const renderIdentityIcon = () => {
    if (itemKind === 'create') {
      return <Plus size={20} className="text-[var(--player-accent-text)]" />;
    }
    if (itemKind === 'playlist') {
      return <ListMusic size={20} className="text-[var(--player-text-secondary)]" />;
    }
    if (itemKind === 'folder') {
      return <Folder size={20} className="text-[var(--player-text-secondary)]" />;
    }
    if (itemKind === 'tutti_song') {
      const num = formatMusicalNumberForDisplay(itemMix?.musicalNumber);
      if (num) {
        return (
          <span className="text-xs font-bold tabular-nums text-[var(--player-text-secondary)]">
            {num}
          </span>
        );
      }
      return <Music size={19} className="text-[var(--player-text-secondary)]" />;
    }
    return <AudioLines size={19} className="text-[var(--player-text-secondary)]" />;
  };

  const subViewTitle = {
    rename: itemKind === 'playlist' ? 'Rename Playlist' : itemKind === 'folder' ? 'Rename Folder' : 'Rename Mix',
    'create-playlist': 'New Playlist',
    'create-folder': 'New Folder',
    'move-playlist': itemKind === 'playlist_mix' ? 'Move to Playlist' : 'Add to Playlist',
    'move-folder': 'Move to Folder',
    delete: itemKind === 'playlist' ? 'Delete Playlist' : itemKind === 'folder' ? 'Delete Folder' : 'Delete Mix',
    'pick-song': 'Choose a Song',
  }[view] || '';

  const currentFolderParentId = itemKind === 'folder'
    ? (itemFolder?.parentFolderId ? String(itemFolder.parentFolderId) : null)
    : itemKind === 'playlist'
      ? (itemPlaylist?.folderId ? String(itemPlaylist.folderId) : null)
      : null;

  const currentSourcePlaylistId = target?.sourcePlaylistId ? String(target.sourcePlaylistId) : null;

  const trimmedName = nameInput.trim();
  const isRenameUnchanged = view === 'rename' && trimmedName === itemTitle;
  const canSubmitName = Boolean(trimmedName) && !isRenameUnchanged && !busyAction;

  const handleSubmitNameForm = async (event) => {
    event?.preventDefault?.();
    if (!canSubmitName) return;
    if (view === 'rename') {
      await runAsync('rename', async () => {
        const ok = await onRename?.(target, trimmedName);
        if (ok) onClose?.();
      });
    } else if (view === 'create-playlist') {
      await runAsync('create-playlist', async () => {
        const folderId = target?.folder?.id || target?.parentFolderId || null;
        const created = await onCreatePlaylist?.(trimmedName, folderId);
        if (created) onClose?.();
      });
    } else if (view === 'create-folder') {
      await runAsync('create-folder', async () => {
        const parentFolderId = target?.folder?.id || target?.parentFolderId || null;
        const created = await onCreateFolder?.(trimmedName, parentFolderId);
        if (created) onClose?.();
      });
    }
  };

  const handleQuickCreateMove = async (event) => {
    event?.preventDefault?.();
    const trimmed = quickCreateName.trim();
    if (!trimmed || busyAction) return;
    if (view === 'move-playlist') {
      await runAsync('move-new-playlist', async () => {
        const ok = await onMoveToNewPlaylist?.(target, trimmed);
        if (ok) onClose?.();
      });
    } else if (view === 'move-folder') {
      await runAsync('move-new-folder', async () => {
        const ok = await onMoveToNewFolder?.(target, trimmed);
        if (ok) onClose?.();
      });
    }
  };

  const sheetAriaLabel = view === 'root'
    ? (itemKind === 'create' ? 'Create library item' : `Options for ${itemTitle}`)
    : subViewTitle;

  return (
    <div
      className="fixed inset-0 z-[65] flex flex-col justify-end bg-[var(--player-bg-scrim)] backdrop-blur-sm select-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-label={sheetAriaLabel}
      onPointerDown={handleBackdropPointerDown}
      onClick={handleBackdropClick}
    >
      <div
        className="player-mobile-sheet mx-auto flex w-full max-w-lg max-h-[85dvh] flex-col overflow-hidden rounded-t-3xl border-t border-[var(--player-border-default)] bg-[var(--player-bg-surface)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-sheet)]"
        style={{
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: isDraggingSheet ? 'none' : 'transform 180ms var(--player-ease)',
          paddingBottom: keyboardInset > 0 ? `${keyboardInset}px` : undefined,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Drag Handle + Header */}
        <div
          className="shrink-0 player-hero-surface border-b border-[var(--player-border-subtle)]"
          {...dragHandlers}
        >
          <div className="flex justify-center pt-3 pb-1.5">
            <div className="h-1 w-9 rounded-full bg-[var(--player-border-strong)]" />
          </div>

          {view === 'root' ? (
            <div className="flex items-center justify-between gap-3 px-5 pt-1 pb-3.5">
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)]">
                  {renderIdentityIcon()}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-bold leading-5 text-[var(--player-text-primary)]">
                    {itemTitle}
                  </h2>
                  {itemSubtitle ? (
                    <div className="mt-0.5 truncate text-xs font-medium text-[var(--player-text-secondary)]">
                      {itemSubtitle}
                    </div>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={onClose}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] active:bg-[var(--player-pressed)] active:text-[var(--player-text-primary)] disabled:opacity-45 transition-colors"
                aria-label="Close options"
              >
                <X size={18} />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-3 px-5 pt-1 pb-3.5">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => onViewChange?.('root')}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] active:bg-[var(--player-pressed)] active:text-[var(--player-text-primary)] disabled:opacity-45 transition-colors"
                aria-label="Back"
              >
                <ChevronLeft size={19} />
              </button>
              <h2 className="truncate text-center text-[15px] font-bold tracking-tight text-[var(--player-text-primary)]">
                {subViewTitle}
              </h2>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={onClose}
                className="flex h-10 w-10 justify-self-end items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] active:bg-[var(--player-pressed)] active:text-[var(--player-text-primary)] disabled:opacity-45 transition-colors"
                aria-label="Close options"
              >
                <X size={18} />
              </button>
            </div>
          )}
        </div>

        {/* Body (px-2 + row px-3 = 20px flush icon alignment with header tile; generous bottom safe-area inset) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 pt-2.5 pb-[calc(1.5rem+max(env(safe-area-inset-bottom,0px),var(--apollo-safe-bottom,0px)))]">
          {view === 'root' && itemKind === 'create' ? (
            <div className="space-y-0.5">
              {availableSongs.some((song) => song?.projectId && song?.canCreateMixes !== false) ? (
                <SheetRow
                  icon={SlidersHorizontal}
                  label="Create mix…"
                  caption="Customize a rehearsal mix from a song"
                  accent
                  hasSubView
                  onClick={() => onViewChange?.('pick-song')}
                />
              ) : null}
              <SheetRow
                icon={ListPlus}
                label="New playlist"
                caption={target?.folder?.name ? `Inside ${target.folder.name}` : 'Group mixes for rehearsal'}
                hasSubView
                onClick={() => onViewChange?.('create-playlist')}
              />
              <SheetRow
                icon={FolderPlus}
                label="New folder"
                caption={target?.folder?.name ? `Inside ${target.folder.name}` : 'Organize playlists and folders'}
                hasSubView
                onClick={() => onViewChange?.('create-folder')}
              />
            </div>
          ) : null}

          {view === 'root' && itemKind === 'tutti_song' ? (
            <div className="space-y-0.5">
              {canCreateMix ? (
                <SheetRow
                  icon={SlidersHorizontal}
                  label="Create mix"
                  accent
                  onClick={() => onStartCreateMix?.(itemMix, { origin })}
                />
              ) : null}
              {itemMix?.projectId ? (
                <SheetRow
                  icon={Info}
                  label="Show credits"
                  onClick={() => onShowCredits?.(itemMix, { origin })}
                />
              ) : null}
              {canOpenDaw && typeof onOpenDawProject === 'function' ? (
                <>
                  <div className="my-1.5 mx-3 border-t border-[var(--player-border-subtle)]" />
                  <SheetRow
                    icon={AudioLines}
                    label="Edit in DAW"
                    onClick={() => runAsync('daw-project', () => onOpenDawProject(itemMix))}
                    busy={busyAction === 'daw-project'}
                  />
                </>
              ) : null}
            </div>
          ) : null}

          {view === 'root' && (itemKind === 'library_mix' || itemKind === 'playlist_mix') ? (
            isUnavailable ? (
              <div className="space-y-0.5">
                <SheetRow
                  icon={ListMinus}
                  label="Remove from playlist"
                  danger
                  busy={busyAction === 'remove-playlist'}
                  onClick={() => runAsync('remove-playlist', async () => {
                    const ok = await onRemoveFromPlaylist?.(target);
                    if (ok) onClose?.();
                  })}
                />
              </div>
            ) : (
              <div className="space-y-0.5">
                {canCreateMix ? (
                  <SheetRow
                    icon={SlidersHorizontal}
                    label="Create new mix from song"
                    accent
                    onClick={() => onStartCreateMix?.(itemMix, {
                      origin,
                      defaultPlacement: currentSourcePlaylistId ? `playlist:${currentSourcePlaylistId}` : '__root__',
                    })}
                  />
                ) : null}
                {itemMix?.projectId ? (
                  <SheetRow
                    icon={Info}
                    label="Show credits"
                    onClick={() => onShowCredits?.(itemMix, { origin })}
                  />
                ) : null}
                <SheetRow
                  icon={Pencil}
                  label="Rename"
                  hasSubView
                  onClick={() => onViewChange?.('rename')}
                />
                <SheetRow
                  icon={FolderInput}
                  label={itemKind === 'playlist_mix' ? 'Move to playlist' : 'Add to playlist'}
                  hasSubView
                  onClick={() => onViewChange?.('move-playlist')}
                />
                <SheetRow
                  icon={Copy}
                  label="Create duplicate"
                  busy={busyAction === 'duplicate'}
                  onClick={() => runAsync('duplicate', async () => {
                    const ok = await onDuplicate?.(target);
                    if (ok) onClose?.();
                  })}
                />
                {canOpenDaw ? (
                  <>
                    <div className="my-1.5 mx-3 border-t border-[var(--player-border-subtle)]" />
                    {typeof onOpenAdvancedMix === 'function' ? (
                      <SheetRow
                        icon={AudioLines}
                        label="Edit mix in DAW"
                        caption={!canEditMixInDaw ? 'Only the mix creator can edit this mix' : ''}
                        disabled={!canEditMixInDaw}
                        busy={busyAction === 'edit-mix'}
                        onClick={() => runAsync('edit-mix', () => onOpenAdvancedMix(itemMix))}
                      />
                    ) : null}
                    {typeof onOpenDawProject === 'function' ? (
                      <SheetRow
                        icon={Layers}
                        label="Edit project in DAW"
                        busy={busyAction === 'edit-project'}
                        onClick={() => runAsync('edit-project', () => onOpenDawProject(itemMix))}
                      />
                    ) : null}
                  </>
                ) : null}
                {(itemKind === 'playlist_mix' || !isNowPlaying) ? (
                  <div className="my-1.5 mx-3 border-t border-[var(--player-border-subtle)]" />
                ) : null}
                {itemKind === 'playlist_mix' ? (
                  <SheetRow
                    icon={ListMinus}
                    label="Remove from playlist"
                    busy={busyAction === 'remove-playlist'}
                    onClick={() => runAsync('remove-playlist', async () => {
                      const ok = await onRemoveFromPlaylist?.(target);
                      if (ok) onClose?.();
                    })}
                  />
                ) : null}
                {!isNowPlaying ? (
                  <SheetRow
                    icon={Trash2}
                    label="Delete mix"
                    danger
                    onClick={() => onViewChange?.('delete')}
                  />
                ) : null}
              </div>
            )
          ) : null}

          {view === 'root' && itemKind === 'playlist' ? (
            <div className="space-y-0.5">
              <SheetRow
                icon={Pencil}
                label="Rename"
                hasSubView
                onClick={() => onViewChange?.('rename')}
              />
              <SheetRow
                icon={FolderInput}
                label="Move to folder"
                hasSubView
                onClick={() => onViewChange?.('move-folder')}
              />
              <div className="my-1.5 mx-3 border-t border-[var(--player-border-subtle)]" />
              <SheetRow
                icon={Trash2}
                label="Delete playlist"
                danger
                onClick={() => onViewChange?.('delete')}
              />
            </div>
          ) : null}

          {view === 'root' && itemKind === 'folder' ? (
            <div className="space-y-0.5">
              {origin === 'drilled_folder' ? (
                <>
                  <SheetRow
                    icon={ListPlus}
                    label="New playlist here"
                    hasSubView
                    onClick={() => onViewChange?.('create-playlist')}
                  />
                  <SheetRow
                    icon={FolderPlus}
                    label="New folder here"
                    hasSubView
                    onClick={() => onViewChange?.('create-folder')}
                  />
                  <div className="my-1.5 mx-3 border-t border-[var(--player-border-subtle)]" />
                </>
              ) : null}
              <SheetRow
                icon={Pencil}
                label="Rename"
                hasSubView
                onClick={() => onViewChange?.('rename')}
              />
              <SheetRow
                icon={FolderInput}
                label="Move to folder"
                hasSubView
                onClick={() => onViewChange?.('move-folder')}
              />
              <div className="my-1.5 mx-3 border-t border-[var(--player-border-subtle)]" />
              <SheetRow
                icon={Trash2}
                label="Delete folder"
                danger
                onClick={() => onViewChange?.('delete')}
              />
            </div>
          ) : null}

          {/* Rename / Create Name Sub-View */}
          {(view === 'rename' || view === 'create-playlist' || view === 'create-folder') ? (
            <form onSubmit={handleSubmitNameForm} className="space-y-4 px-2 py-2">
              <div className="space-y-2">
                <label
                  htmlFor="mobile-sheet-name-input"
                  className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]"
                >
                  {view === 'create-playlist' ? 'Playlist name' : view === 'create-folder' ? 'Folder name' : 'Name'}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="mobile-sheet-name-input"
                    ref={nameInputRef}
                    type="text"
                    enterKeyHint="done"
                    value={nameInput}
                    onChange={(event) => setNameInput(event.target.value)}
                    disabled={Boolean(busyAction)}
                    placeholder={
                      view === 'create-playlist'
                        ? 'e.g. Act 1 Rehearsal'
                        : view === 'create-folder'
                          ? 'e.g. Spring 2026'
                          : 'Enter name'
                    }
                    className="h-12 w-full rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] pl-4 pr-10 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none disabled:opacity-50"
                  />
                  {nameInput ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNameInput('');
                        nameInputRef.current?.focus();
                      }}
                      className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-full text-[var(--player-text-muted)] active:text-[var(--player-text-primary)]"
                      aria-label="Clear text"
                    >
                      <X size={16} />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => onViewChange?.('root')}
                  className="h-12 rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-sm font-semibold text-[var(--player-text-primary)] active:bg-[var(--player-pressed)] disabled:opacity-45"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canSubmitName}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[var(--player-accent)] text-sm font-bold text-[var(--player-accent-foreground)] active:bg-[var(--player-accent-pressed)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busyAction ? <Loader2 size={16} className="animate-spin" /> : null}
                  <span>{view === 'rename' ? 'Save' : 'Create'}</span>
                </button>
              </div>
            </form>
          ) : null}

          {/* Move to Playlist Sub-View */}
          {view === 'move-playlist' ? (
            <div className="space-y-1.5 pb-1">
              {quickCreateOpen ? (
                <form onSubmit={handleQuickCreateMove} className="flex items-center gap-2 px-1.5 py-1.5">
                  <input
                    ref={quickInputRef}
                    type="text"
                    enterKeyHint="done"
                    value={quickCreateName}
                    onChange={(event) => setQuickCreateName(event.target.value)}
                    disabled={Boolean(busyAction)}
                    placeholder="New playlist name"
                    className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--player-accent-border)] bg-[var(--player-bg-popover)] px-3.5 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!quickCreateName.trim() || Boolean(busyAction)}
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[var(--player-accent)] px-4 text-sm font-bold text-[var(--player-accent-foreground)] disabled:opacity-45"
                  >
                    {busyAction === 'move-new-playlist' ? <Loader2 size={16} className="animate-spin" /> : 'Add'}
                  </button>
                </form>
              ) : (
                <SheetRow
                  icon={ListPlus}
                  label="New playlist"
                  accent
                  onClick={() => setQuickCreateOpen(true)}
                />
              )}

              <SheetRow
                icon={Library}
                label="Your Library"
                caption={currentSourcePlaylistId ? 'Move out of playlist to library root' : 'Already in Your Library'}
                disabled={!currentSourcePlaylistId}
                busy={busyAction === 'move-playlist-root'}
                trailing={!currentSourcePlaylistId ? <Check size={18} className="text-[var(--player-accent-text)]" /> : null}
                onClick={() => runAsync('move-playlist-root', async () => {
                  const ok = await onMoveToPlaylist?.(target, null);
                  if (ok) onClose?.();
                })}
              />

              {(playlists || []).length > 8 ? (
                <div className="px-1.5 pt-1">
                  <div className="relative flex items-center">
                    <Search size={15} className="pointer-events-none absolute left-3.5 text-[var(--player-text-muted)]" />
                    <input
                      type="search"
                      value={filterQuery}
                      onChange={(event) => setFilterQuery(event.target.value)}
                      placeholder="Filter playlists"
                      className="h-10 w-full rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] pl-9 pr-4 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              <div className="my-1.5 mx-2 border-t border-[var(--player-border-subtle)]" />

              {playlistMoveTargets.length === 0 ? (
                <div className="px-3.5 py-6 text-center text-sm text-[var(--player-text-muted)]">
                  No playlists yet. Create one above.
                </div>
              ) : (
                playlistMoveTargets.map((playlist) => {
                  const playlistIdStr = String(playlist.id);
                  const isCurrent = currentSourcePlaylistId === playlistIdStr;
                  const alreadyContains = !isCurrent && (playlistItemsByPlaylistId?.[playlist.id] || []).some(
                    (item) => String(item?.mixId || item?.mix?.id || '') === String(itemMix?.id || '')
                  );
                  return (
                    <SheetRow
                      key={playlist.id}
                      icon={ListMusic}
                      label={playlist.name}
                      disabled={isCurrent || alreadyContains}
                      busy={busyAction === `move-pl-${playlist.id}`}
                      trailing={
                        isCurrent ? (
                          <Check size={18} className="text-[var(--player-accent-text)]" />
                        ) : alreadyContains ? (
                          <span className="rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--player-text-muted)]">
                            Added
                          </span>
                        ) : null
                      }
                      onClick={() => runAsync(`move-pl-${playlist.id}`, async () => {
                        const ok = await onMoveToPlaylist?.(target, playlist.id);
                        if (ok) onClose?.();
                      })}
                    />
                  );
                })
              )}
            </div>
          ) : null}

          {/* Move to Folder Sub-View */}
          {view === 'move-folder' ? (
            <div className="space-y-1.5 pb-1">
              {quickCreateOpen ? (
                <form onSubmit={handleQuickCreateMove} className="flex items-center gap-2 px-1.5 py-1.5">
                  <input
                    ref={quickInputRef}
                    type="text"
                    enterKeyHint="done"
                    value={quickCreateName}
                    onChange={(event) => setQuickCreateName(event.target.value)}
                    disabled={Boolean(busyAction)}
                    placeholder="New folder name"
                    className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--player-accent-border)] bg-[var(--player-bg-popover)] px-3.5 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!quickCreateName.trim() || Boolean(busyAction)}
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[var(--player-accent)] px-4 text-sm font-bold text-[var(--player-accent-foreground)] disabled:opacity-45"
                  >
                    {busyAction === 'move-new-folder' ? <Loader2 size={16} className="animate-spin" /> : 'Add'}
                  </button>
                </form>
              ) : (
                <SheetRow
                  icon={FolderPlus}
                  label="New folder"
                  accent
                  onClick={() => setQuickCreateOpen(true)}
                />
              )}

              <SheetRow
                icon={Library}
                label="Your Library (top level)"
                disabled={!currentFolderParentId}
                busy={busyAction === 'move-folder-root'}
                trailing={!currentFolderParentId ? <Check size={18} className="text-[var(--player-accent-text)]" /> : null}
                onClick={() => runAsync('move-folder-root', async () => {
                  const ok = await onMoveToFolder?.(target, null);
                  if (ok) onClose?.();
                })}
              />

              {(folders || []).length > 8 ? (
                <div className="px-1.5 pt-1">
                  <div className="relative flex items-center">
                    <Search size={15} className="pointer-events-none absolute left-3.5 text-[var(--player-text-muted)]" />
                    <input
                      type="search"
                      value={filterQuery}
                      onChange={(event) => setFilterQuery(event.target.value)}
                      placeholder="Filter folders"
                      className="h-10 w-full rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] pl-9 pr-4 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              <div className="my-1.5 mx-2 border-t border-[var(--player-border-subtle)]" />

              {folderMoveTargets.length === 0 ? (
                <div className="px-3.5 py-6 text-center text-sm text-[var(--player-text-muted)]">
                  No other folders available.
                </div>
              ) : (
                folderMoveTargets.map((folder) => {
                  const isCurrent = currentFolderParentId === String(folder.id);
                  return (
                    <SheetRow
                      key={folder.id}
                      icon={Folder}
                      label={folder.name}
                      disabled={isCurrent}
                      busy={busyAction === `move-folder-${folder.id}`}
                      trailing={isCurrent ? <Check size={18} className="text-[var(--player-accent-text)]" /> : null}
                      onClick={() => runAsync(`move-folder-${folder.id}`, async () => {
                        const ok = await onMoveToFolder?.(target, folder.id);
                        if (ok) onClose?.();
                      })}
                    />
                  );
                })
              )}
            </div>
          ) : null}

          {/* Delete Confirmation Sub-View */}
          {view === 'delete' ? (
            <div className="space-y-4 px-2 py-2.5">
              <div className="space-y-1.5">
                <div className="text-base font-bold text-[var(--player-text-primary)] break-words">
                  Delete “{itemTitle}”?
                </div>
                {itemKind === 'folder' && folderChildCounts.total > 0 ? (
                  <p className="rounded-xl border border-[var(--player-warning-border)] bg-[var(--player-warning-soft)] px-3.5 py-2.5 text-xs leading-5 text-[var(--player-warning-text)]">
                    This folder isn’t empty ({formatChildSummary(folderChildCounts)}). Move or remove its contents first.
                  </p>
                ) : (
                  <p className="text-sm leading-relaxed text-[var(--player-text-secondary)]">
                    {itemKind === 'playlist'
                      ? 'This removes the playlist. Your mixes will remain in Your Library.'
                      : itemKind === 'folder'
                        ? 'This permanently deletes this empty folder. This can’t be undone.'
                        : 'This permanently removes this mix from your library and any playlists. This can’t be undone.'}
                  </p>
                )}
              </div>

              <div className="space-y-2.5 pt-1">
                {!(itemKind === 'folder' && folderChildCounts.total > 0) ? (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAsync('delete', async () => {
                      await onDelete?.(target);
                    })}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--player-danger-solid)] text-sm font-bold text-[var(--player-danger-foreground)] active:bg-[var(--player-danger-solid-hover)] disabled:opacity-45"
                  >
                    {busyAction === 'delete' ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                    <span>
                      {itemKind === 'playlist' ? 'Delete Playlist' : itemKind === 'folder' ? 'Delete Folder' : 'Delete Mix'}
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => onViewChange?.('root')}
                  className="h-12 w-full rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-sm font-semibold text-[var(--player-text-primary)] active:bg-[var(--player-pressed)] disabled:opacity-45"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          {/* Pick Song Sub-View (Library '+' -> Create mix...) */}
          {view === 'pick-song' ? (
            <div className="space-y-2 pb-1">
              {(availableSongs || []).length > 8 ? (
                <div className="px-1.5 pt-0.5">
                  <div className="relative flex items-center">
                    <Search size={15} className="pointer-events-none absolute left-3.5 text-[var(--player-text-muted)]" />
                    <input
                      type="search"
                      value={filterQuery}
                      onChange={(event) => setFilterQuery(event.target.value)}
                      placeholder="Filter songs"
                      className="h-10 w-full rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] pl-9 pr-4 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              {filteredSongs.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-[var(--player-text-muted)]">
                  No songs available for mix creation.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredSongs.map((song) => {
                    const num = formatMusicalNumberForDisplay(song.musicalNumber);
                    return (
                      <button
                        key={song.id || song.projectId}
                        type="button"
                        onClick={() => onStartCreateMix?.(song, { origin: 'library_create' })}
                        className="flex min-h-[52px] w-full items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-left transition-colors active:bg-[var(--player-pressed)]"
                      >
                        <span className="flex w-9 shrink-0 items-center justify-end text-xs font-semibold tabular-nums text-[var(--player-text-secondary)]">
                          {num || <Music size={15} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px] font-semibold text-[var(--player-text-primary)]">
                            {song.name || song.projectName}
                          </div>
                          {song.showName ? (
                            <div className="mt-0.5 truncate text-xs text-[var(--player-text-secondary)]">
                              {song.showName}
                            </div>
                          ) : null}
                        </div>
                        <ChevronRight size={17} className="shrink-0 text-[var(--player-text-muted)]" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default MobileItemActionSheet;
