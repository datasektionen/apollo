import React from 'react';
import { Play, Pause, Shuffle, CircleUserRound, MoreVertical } from 'lucide-react';
import { formatDurationMs } from '../../utils/playerTime';
import { formatMusicalNumberForDisplay } from '../../utils/naming';
import { useLongPress } from '../../hooks/useLongPress';

function formatShowDurationLabel(mixes = []) {
  const totalMs = (mixes || []).reduce((sum, mix) => {
    const ms = Number(mix?.durationMs ?? 0);
    return Number.isFinite(ms) && ms > 0 ? sum + ms : sum;
  }, 0);
  if (totalMs <= 0) return '';
  const mins = Math.round(totalMs / 60000);
  return mins < 1 ? `${Math.max(1, Math.round(totalMs / 1000))} sec` : `${mins} min`;
}

function triggerOnActivate(event, handler) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    handler();
  }
}

function MobileHomeTrackRow({
  mix,
  idx,
  showName,
  isThisPlaying,
  activeAndPlaying,
  onActivate,
  onOpenItemActions,
}) {
  const title = mix.name || mix.projectName || 'Track';
  const displayNumber = formatMusicalNumberForDisplay(mix.musicalNumber);
  const subtitle = mix.showName && showName && mix.showName !== showName ? mix.showName : '';

  const canOpenActions = typeof onOpenItemActions === 'function';
  const openActions = () => {
    onOpenItemActions?.({ kind: 'tutti_song', mix, origin: 'home' });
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
        onClick={onActivate}
        onKeyDown={(event) => triggerOnActivate(event, onActivate)}
        className="flex min-h-[54px] min-w-0 flex-1 cursor-pointer items-center justify-between py-2 active:bg-[var(--player-pressed)]"
        role="button"
        tabIndex={0}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="flex w-8 shrink-0 items-center justify-start">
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
                {displayNumber || (idx + 1)}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className={`truncate text-[15px] leading-5 font-semibold ${
              isThisPlaying ? 'text-[var(--player-accent-text)]' : 'text-[var(--player-text-primary)]'
            }`}>
              {title}
            </div>
            {subtitle ? (
              <div className="mt-0.5 truncate text-xs leading-4 text-[var(--player-text-secondary)]">
                {subtitle}
              </div>
            ) : null}
          </div>
        </div>

        <div className="shrink-0 ml-3 min-w-[34px] text-right">
          <span className={`text-xs tabular-nums ${
            isThisPlaying ? 'text-[var(--player-accent-text)] font-medium' : 'text-[var(--player-text-muted)]'
          }`}>
            {formatDurationMs(mix.durationMs)}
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

export function MobileHomeTab({
  loading = false,
  shows = [],
  tuttiMixes = [],
  playlists = [],
  activeQueueItem,
  isPlaying,
  shuffleEnabled = false,
  onToggleShuffle,
  onTogglePlay,
  onPlayMix,
  onSelectPlaylist,
  onOpenUserMenu,
  onOpenItemActions = null,
}) {
  const showName = shows[0]?.name || tuttiMixes[0]?.showName || '';
  const durationLabel = formatShowDurationLabel(tuttiMixes);
  const countLabel = `${tuttiMixes.length} ${tuttiMixes.length === 1 ? 'number' : 'numbers'}`;
  const heroMeta = [countLabel, durationLabel].filter(Boolean).join(' · ');

  const isShowTrackActive = Boolean(
    activeQueueItem && tuttiMixes.some((mix) => (
      activeQueueItem.id === mix.id
      || activeQueueItem.mixId === mix.id
      || String(activeQueueItem.projectId) === String(mix.projectId || mix.id)
    ))
  );
  const isShowPlaying = isShowTrackActive && isPlaying;

  return (
    <div className="flex-1 overflow-y-auto pb-40 select-none">
      {/* Sticky Obsidian Top Header: exact RGB match with top of hero glow so zero seam appears */}
      <div className="sticky top-0 z-20 bg-[var(--player-bg-hero-header)] pt-safe backdrop-blur-md">
        <div className="flex items-center gap-3 px-4 pt-3 pb-2.5">
          <button
            type="button"
            onClick={onOpenUserMenu}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
            aria-label="User Menu"
          >
            <CircleUserRound size={20} />
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--player-text-primary)]">Home</h1>
        </div>
      </div>

      {/* Editorial Show Hero (Typography-First, Stacked Parity with Playlist & Desktop) */}
      {!loading && tuttiMixes.length > 0 ? (
        <section className="player-hero-surface border-b border-[var(--player-border-subtle)] px-4 pt-4 pb-4">
          {showName ? (
            <>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
                Show
              </div>
              <h2 className="mt-1 text-3xl font-extrabold leading-tight tracking-[-0.02em] text-[var(--player-text-primary)]">
                {showName}
              </h2>
            </>
          ) : null}
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-xs font-medium text-[var(--player-text-secondary)] tabular-nums">
              {heroMeta}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              {onToggleShuffle ? (
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label="Shuffle"
                  aria-pressed={shuffleEnabled}
                  title={shuffleEnabled ? 'Shuffle on' : 'Shuffle off'}
                  className={`relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors active:scale-95 ${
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
                onClick={() => {
                  if (isShowTrackActive && onTogglePlay) {
                    onTogglePlay();
                  } else {
                    onPlayMix?.(tuttiMixes[0], null, 0);
                  }
                }}
                className="player-play-cta inline-flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full transition-transform active:scale-95"
                aria-label={isShowPlaying ? (showName ? `Pause ${showName}` : 'Pause') : (showName ? `Play ${showName}` : 'Play')}
                title={isShowPlaying ? 'Pause' : 'Play'}
              >
                {isShowPlaying ? (
                  <Pause size={22} className="fill-current" />
                ) : (
                  <Play size={22} className="fill-current translate-x-[1.5px]" />
                )}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Full-Bleed High-Contrast Tracklist */}
      <div className="divide-y divide-[var(--player-border-subtle)]">
        {!loading && tuttiMixes.length > 0 ? (
          tuttiMixes.map((mix, idx) => {
            const isThisPlaying = Boolean(
              activeQueueItem && (
                activeQueueItem.id === mix.id
                || activeQueueItem.mixId === mix.id
                || String(activeQueueItem.projectId) === String(mix.projectId || mix.id)
              )
            );
            const activeAndPlaying = isThisPlaying && isPlaying;
            return (
              <MobileHomeTrackRow
                key={mix.id}
                mix={mix}
                idx={idx}
                showName={showName}
                isThisPlaying={isThisPlaying}
                activeAndPlaying={activeAndPlaying}
                onActivate={() => {
                  if (isThisPlaying && onTogglePlay) {
                    onTogglePlay();
                  } else {
                    onPlayMix(mix, null, idx);
                  }
                }}
                onOpenItemActions={onOpenItemActions}
              />
            );
          })
        ) : loading ? null : (
          <div className="py-12 px-4 text-center text-sm text-[var(--player-text-muted)]">
            No tracks available in the current show.
          </div>
        )}
      </div>
    </div>
  );
}

export default MobileHomeTab;
