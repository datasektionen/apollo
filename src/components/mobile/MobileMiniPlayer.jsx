import React from 'react';
import { Play, Pause, Loader2 } from 'lucide-react';
import { formatMusicalNumberForDisplay } from '../../utils/naming';

export function MobileMiniPlayer({
  activeQueueItem,
  isPlaying,
  isRendering,
  currentTimeSec,
  durationSec,
  onTogglePlay,
  onOpenNowPlaying,
}) {
  if (!activeQueueItem) return null;

  const progressPercent = durationSec > 0
    ? Math.min(100, Math.max(0, (currentTimeSec / durationSec) * 100))
    : 0;

  const title = activeQueueItem.name || activeQueueItem.title || 'Untitled Track';
  const showName = activeQueueItem.showName || activeQueueItem.artist || activeQueueItem.projectName || 'Apollo Choir';
  const displayNumber = formatMusicalNumberForDisplay(activeQueueItem.musicalNumber);
  const subline = [
    displayNumber ? `No. ${displayNumber}` : null,
    showName,
  ].filter(Boolean).join(' · ');

  return (
    <div
      onClick={onOpenNowPlaying}
      className="relative mx-4 mb-2 cursor-pointer overflow-hidden rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] shadow-[var(--player-shadow-elevated)] backdrop-blur-md transition-colors select-none"
      role="button"
      tabIndex={0}
      aria-label={`Now playing: ${title}. Tap to open player.`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenNowPlaying();
        }
      }}
    >
      <div className="flex items-center gap-3 pl-3.5 pr-2 pt-2.5 pb-2">
        {/* Track Title and Musical Number / Show */}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-[var(--player-text-primary)]">
            {title}
          </div>
          <div className="truncate text-xs text-[var(--player-text-secondary)]">
            {subline}
          </div>
        </div>

        {/* Right side controls */}
        <div className="flex items-center shrink-0 pr-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePlay();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--player-text-primary)] active:scale-90 transition-transform"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isRendering ? (
              <Loader2 size={20} className="animate-spin" />
            ) : isPlaying ? (
              <Pause size={21} className="fill-current" />
            ) : (
              <Play size={21} className="fill-current translate-x-[1px]" />
            )}
          </button>
        </div>
      </div>

      {/* Inset Pill Resting White Progress Line */}
      <div className="px-3.5 pb-1.5 pt-0">
        <div className="h-[2px] w-full overflow-hidden rounded-full bg-[var(--player-slider-track)]">
          <div
            className="h-full rounded-full bg-[var(--player-slider-fill-rest)] transition-[width] duration-150 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export default MobileMiniPlayer;
