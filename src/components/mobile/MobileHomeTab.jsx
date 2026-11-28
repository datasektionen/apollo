import React from 'react';
import { Play, Pause, Shuffle, CircleUserRound } from 'lucide-react';
import { BrandMark } from '../BrandLogo';
import { formatDurationMs } from '../../utils/playerTime';
import { formatMusicalNumberForDisplay } from '../../utils/naming';

function formatShowDurationLabel(mixes = []) {
  const totalMs = (mixes || []).reduce((sum, mix) => {
    const ms = Number(mix?.durationMs ?? 0);
    return Number.isFinite(ms) && ms > 0 ? sum + ms : sum;
  }, 0);
  if (totalMs <= 0) return '';
  const mins = Math.round(totalMs / 60000);
  return mins < 1 ? `${Math.max(1, Math.round(totalMs / 1000))} sec` : `${mins} min`;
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
      {/* Sticky Obsidian Top Header: extends frosted surface edge-to-edge under status bar */}
      <div className="sticky top-0 z-20 bg-[var(--player-bg-canvas-translucent)] pt-safe backdrop-blur-md border-b border-[var(--player-border-subtle)]">
        <div className="flex items-center gap-3 px-4 pt-3 pb-3">
          <button
            type="button"
            onClick={onOpenUserMenu}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
            aria-label="User Menu"
          >
            <CircleUserRound size={20} />
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--player-text-primary)]">Home</h1>
          <BrandMark className="ml-auto h-6 w-6 opacity-90" alt="" />
        </div>
      </div>

      {/* Editorial Show Hero (Typography-First, Stacked Parity with Playlist & Desktop) */}
      {!loading && tuttiMixes.length > 0 ? (
        <section className="player-hero-surface border-b border-[var(--player-border-subtle)] px-4 pt-4 pb-4">
          {showName ? (
            <>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-accent-text)]">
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
            const displayNumber = formatMusicalNumberForDisplay(mix.musicalNumber);
            const subtitle = mix.showName && showName && mix.showName !== showName
              ? mix.showName
              : '';
            return (
              <div
                key={mix.id}
                onClick={() => {
                  if (isThisPlaying && onTogglePlay) {
                    onTogglePlay();
                  } else {
                    onPlayMix(mix, null, idx);
                  }
                }}
                data-active={isThisPlaying ? 'true' : 'false'}
                className={`relative flex min-h-[54px] items-center justify-between px-4 py-2 transition-colors cursor-pointer active:bg-[var(--player-pressed)] ${
                  isThisPlaying ? 'bg-[var(--player-row-active)]' : 'hover:bg-[var(--player-hover)]'
                }`}
                role="button"
                tabIndex={0}
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="flex w-9 shrink-0 items-center justify-end">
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
                      {mix.name || mix.projectName}
                    </div>
                    {subtitle ? (
                      <div className="mt-0.5 truncate text-xs leading-4 text-[var(--player-text-secondary)]">
                        {subtitle}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="shrink-0 ml-3">
                  <span className="text-xs text-[var(--player-text-muted)] tabular-nums">
                    {formatDurationMs(mix.durationMs)}
                  </span>
                </div>
              </div>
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
