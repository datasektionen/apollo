import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Loader2,
  MicVocal,
  Sliders,
  Info,
  Gauge,
  Music,
  Metronome,
  ChevronsLeftRightEllipsis,
  Headphones,
  HeadphoneOff,
  Scale,
  Maximize2,
} from 'lucide-react';
import { formatClock } from '../../utils/playerTime';
import { formatMusicalNumberForDisplay } from '../../utils/naming';
import { PLAYER_LOOP_MODES } from '../../types/player';
import {
  ADVANCED_MIX_PRACTICE_FOCUS_STEPS,
  ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX,
} from '../../utils/advancedMix';
import {
  PLAYBACK_SPEED_DRAG_BOUNDS,
  PLAYBACK_TRANSPOSE_BOUNDS,
  formatPlaybackSpeed,
  formatPlaybackTranspose,
  getNextPlaybackSpeed,
} from '../../utils/playerControlsSidebar';
import { getPlacedLyricLines } from '../../utils/lyricTimeline';
import { getProjectCredits } from '../../lib/serverApi';
import PlayerLyricsView from '../PlayerLyricsView';
import PlayerRangeSlider from '../PlayerRangeSlider';
import PracticeFocusSlider from '../PracticeFocusSlider';

function formatFocusBadge(step) {
  if (step === 'omitted') return 'Omitted';
  if (step === 'solo') return 'Solo';
  const numeric = Number(step);
  if (!Number.isFinite(numeric)) return '0 dB';
  if (numeric === 0) return '0 dB';
  return `${numeric > 0 ? '+' : ''}${numeric} dB`;
}

function MobileSliderControl({
  label,
  readout,
  active = false,
  danger = false,
  icon: Icon,
  iconLabel,
  onIconClick,
  children,
  divider = false,
}) {
  return (
    <div className={`space-y-1 ${divider ? 'border-t border-[var(--player-border-subtle)] pt-2.5' : ''}`}>
      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onIconClick}
            aria-label={iconLabel}
            title={iconLabel}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors active:scale-95 ${
              danger
                ? 'text-[var(--player-danger)]'
                : active
                  ? 'text-[var(--player-accent-text)]'
                  : 'text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)]'
            }`}
          >
            <Icon size={16} />
          </button>
          <span className="truncate text-[var(--player-text-secondary)]">{label}</span>
        </div>
        <span
          className={`shrink-0 tabular-nums font-bold ${
            danger
              ? 'text-[var(--player-danger)]'
              : active
                ? 'text-[var(--player-accent-text)]'
                : 'text-[var(--player-text-primary)]'
          }`}
        >
          {readout}
        </span>
      </div>
      <div className="relative flex min-w-0 items-center px-0.5">
        {children}
      </div>
    </div>
  );
}

function MobileLyricsPreviewCard({ lyrics, currentTimeMs, onOpenFullscreen }) {
  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const lineElementsRef = useRef(new Map());
  const touchStartRef = useRef(null);
  const suppressOpenRef = useRef(false);
  const hasMeasuredRef = useRef(false);
  const [translateY, setTranslateY] = useState(0);

  const rawLines = Array.isArray(lyrics?.lines) ? lyrics.lines : [];
  const isSynced = lyrics?.useSyncedLyrics === true;
  const placedLines = useMemo(() => getPlacedLyricLines(rawLines), [rawLines]);
  const currentEntry = isSynced
    ? placedLines.reduce((curr, entry) => (entry.startMs <= currentTimeMs ? entry : curr), null)
    : null;
  const currentLineId = currentEntry?.line?.id || null;
  const currentStartMs = currentEntry?.startMs ?? null;
  const firstPlacedId = placedLines[0]?.line?.id || null;

  useEffect(() => {
    const computeOffset = () => {
      const viewport = viewportRef.current;
      const track = trackRef.current;
      if (!viewport || !track) return;
      const viewportH = viewport.clientHeight;
      const trackH = track.scrollHeight;
      const maxOffset = Math.max(0, trackH - viewportH);

      if (!isSynced || !currentLineId || currentLineId === firstPlacedId) {
        setTranslateY(0);
        hasMeasuredRef.current = true;
        return;
      }

      const activeEl = lineElementsRef.current.get(currentLineId);
      if (!activeEl) {
        setTranslateY(0);
        hasMeasuredRef.current = true;
        return;
      }
      const desired = activeEl.offsetTop - ((viewportH - activeEl.offsetHeight) / 2);
      const clamped = Math.max(0, Math.min(maxOffset, desired));
      setTranslateY(clamped);
      hasMeasuredRef.current = true;
    };

    computeOffset();
    if (typeof ResizeObserver !== 'undefined' && viewportRef.current) {
      const ro = new ResizeObserver(computeOffset);
      ro.observe(viewportRef.current);
      return () => ro.disconnect();
    }
    return undefined;
  }, [currentLineId, firstPlacedId, isSynced, rawLines]);

  return (
    <section className="space-y-3 rounded-2xl bg-[var(--player-bg-surface)] border border-[var(--player-border-subtle)] p-5">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--player-border-subtle)] pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <MicVocal size={17} className="shrink-0 text-[var(--player-accent-text)]" />
          <h2 className="text-[15px] font-bold tracking-tight text-[var(--player-text-primary)]">
            Lyrics
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenFullscreen}
          aria-label="Open fullscreen lyrics"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--player-text-secondary)] hover:border-[var(--player-accent-border)] hover:text-[var(--player-text-primary)] transition-colors"
        >
          <Maximize2 size={12} />
          <span>Fullscreen</span>
        </button>
      </div>

      {/* Non-scrollable viewport: smooth GPU-translated active line with 52px top/bottom padding so first & last lines sit completely clear of the 44px edge fade */}
      <button
        ref={viewportRef}
        type="button"
        aria-label="Tap to open lyrics in fullscreen"
        data-lyrics-preview="true"
        onTouchStart={(event) => {
          suppressOpenRef.current = false;
          const pt = event.touches?.[0];
          touchStartRef.current = pt ? { x: pt.clientX, y: pt.clientY } : null;
        }}
        onTouchMove={(event) => {
          const start = touchStartRef.current;
          const pt = event.touches?.[0];
          if (!start || !pt) return;
          if (Math.abs(pt.clientX - start.x) > 10 || Math.abs(pt.clientY - start.y) > 10) {
            suppressOpenRef.current = true;
          }
        }}
        onClick={() => {
          if (suppressOpenRef.current) {
            suppressOpenRef.current = false;
            return;
          }
          onOpenFullscreen();
        }}
        className="player-lyrics-preview-fade relative block h-[228px] w-full overflow-hidden rounded-xl text-left touch-pan-y focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)]"
        style={{ touchAction: 'pan-y' }}
      >
        <div
          ref={trackRef}
          data-lyrics-preview-track="true"
          className="space-y-3.5 pt-[52px] pb-[52px]"
          style={{
            transform: `translate3d(0, ${-translateY}px, 0)`,
            transition: hasMeasuredRef.current ? 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
            willChange: 'transform',
          }}
        >
          {rawLines.map((line, index) => {
            const text = String(line?.text ?? '').trim();
            if (!text) {
              return <div key={line?.id || `blank-${index}`} className="h-3" aria-hidden="true" />;
            }
            const lineStartMs = line?.startMs == null || line.startMs === '' ? null : Number(line.startMs);
            const isCurrent = isSynced && line.id === currentLineId;
            const isPast = isSynced
              && currentStartMs != null
              && Number.isFinite(lineStartMs)
              && lineStartMs < currentStartMs;
            const state = !isSynced ? 'static' : (isCurrent ? 'current' : (isPast ? 'past' : 'upcoming'));
            const lineClass = state === 'current' || state === 'static'
              ? 'font-extrabold text-[var(--player-text-primary)]'
              : (state === 'past'
                  ? 'font-semibold text-[var(--player-lyric-past)]'
                  : 'font-semibold text-[var(--player-lyric-upcoming)]');
            return (
              <p
                key={line?.id || `line-${index}`}
                ref={(el) => {
                  if (!line?.id) return;
                  if (el) lineElementsRef.current.set(line.id, el);
                  else lineElementsRef.current.delete(line.id);
                }}
                data-lyric-preview-state={state}
                className={`text-lg leading-snug tracking-tight transition-colors duration-200 ${lineClass}`}
              >
                {text}
              </p>
            );
          })}
        </div>
      </button>
    </section>
  );
}

export function MobileNowPlayingModal({
  isOpen,
  onClose,
  lyricsFullscreenOpen: controlledLyricsFullscreen = undefined,
  onLyricsFullscreenChange = null,
  activeQueueItem,
  isPlaying,
  isRendering,
  currentTimeSec,
  durationSec,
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
  // Choir stem controls
  playbackSpeed = 1,
  onSetPlaybackSpeed,
  onToggleSpeed,
  playbackTranspose = 0,
  onSetPlaybackTranspose,
  onToggleTranspose,
  practiceFocusControl = ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX,
  onSetPracticeFocusControl,
  onTogglePracticeFocus,
  practicePanRange = 100,
  onSetPracticePanRange,
  onTogglePracticePanRange,
  hasRealtimeMetronome = false,
  metronomeVolume = 80,
  onSetMetronomeVolume,
  onToggleMetronomeMute,
  // Lyrics & Session
  currentPlaybackLyrics,
  hasCurrentLyrics,
  session,
}) {
  const previousMetronomeRef = useRef(metronomeVolume || 80);
  const previousTransposeRef = useRef(1);
  const previousNumericFocusRef = useRef(ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX);
  const [creditsState, setCreditsState] = useState({ status: 'idle', data: null, error: '' });
  const [localLyricsFullscreen, setLocalLyricsFullscreen] = useState(false);

  const isLyricsFullscreen = controlledLyricsFullscreen !== undefined
    ? Boolean(controlledLyricsFullscreen)
    : localLyricsFullscreen;
  const setLyricsFullscreen = (next) => {
    const nextOpen = Boolean(next);
    if (onLyricsFullscreenChange) {
      onLyricsFullscreenChange(nextOpen);
    } else {
      setLocalLyricsFullscreen(nextOpen);
    }
  };

  useEffect(() => {
    if (!isOpen && localLyricsFullscreen) {
      setLocalLyricsFullscreen(false);
    }
  }, [isOpen, localLyricsFullscreen]);

  // Load credits automatically for the active project
  useEffect(() => {
    if (!activeQueueItem?.projectId) {
      setCreditsState({ status: 'idle', data: null, error: '' });
      return;
    }
    let cancelled = false;
    setCreditsState({ status: 'loading', data: null, error: '' });
    getProjectCredits(activeQueueItem.projectId, session)
      .then((data) => {
        if (!cancelled) {
          setCreditsState({ status: 'ready', data, error: '' });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCreditsState({
            status: 'error',
            data: null,
            error: err.message || 'Failed to load credits',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeQueueItem?.projectId, session]);

  const currentTimeMs = Math.max(0, Number(currentTimeSec || 0) * 1000);
  const hasVisibleLyrics = useMemo(() => {
    if (!hasCurrentLyrics) return false;
    const rawLines = Array.isArray(currentPlaybackLyrics?.lines) ? currentPlaybackLyrics.lines : [];
    return rawLines.some((line) => String(line?.text ?? '').trim().length > 0);
  }, [currentPlaybackLyrics, hasCurrentLyrics]);

  if (!isOpen || !activeQueueItem) return null;

  const title = activeQueueItem.name || activeQueueItem.title || 'Untitled Track';
  const subtitle = activeQueueItem.showName || activeQueueItem.artist || activeQueueItem.projectName || 'Apollo Choir';
  const musicalNumber = formatMusicalNumberForDisplay(activeQueueItem.musicalNumber || '');
  const collectionName = activeQueueItem.collectionName || activeQueueItem.showName || 'Queue';

  const isLoopOne = loopMode === PLAYER_LOOP_MODES.ONE;
  const isLoopAll = loopMode === PLAYER_LOOP_MODES.ALL;

  const focusSteps = ADVANCED_MIX_PRACTICE_FOCUS_STEPS;
  const clampedFocusIdx = Math.max(
    0,
    Math.min(
      focusSteps.length - 1,
      Number.isFinite(Number(practiceFocusControl))
        ? Number(practiceFocusControl)
        : ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX
    )
  );
  const focusStep = focusSteps[clampedFocusIdx];
  const focusLabel = formatFocusBadge(focusStep);
  const FocusIcon = focusStep === 'omitted'
    ? HeadphoneOff
    : (focusStep === 'solo' ? Headphones : Scale);

  const clampedSpeed = Math.max(
    PLAYBACK_SPEED_DRAG_BOUNDS.MIN,
    Math.min(PLAYBACK_SPEED_DRAG_BOUNDS.MAX, Number(playbackSpeed) || 1)
  );
  const speedPct =
    ((clampedSpeed - PLAYBACK_SPEED_DRAG_BOUNDS.MIN) /
      (PLAYBACK_SPEED_DRAG_BOUNDS.MAX - PLAYBACK_SPEED_DRAG_BOUNDS.MIN)) *
    100;

  const clampedTranspose = Math.max(
    PLAYBACK_TRANSPOSE_BOUNDS.MIN,
    Math.min(PLAYBACK_TRANSPOSE_BOUNDS.MAX, Number(playbackTranspose) || 0)
  );
  const transposePct =
    ((clampedTranspose - PLAYBACK_TRANSPOSE_BOUNDS.MIN) /
      (PLAYBACK_TRANSPOSE_BOUNDS.MAX - PLAYBACK_TRANSPOSE_BOUNDS.MIN)) *
    100;

  const clampedPan = Math.max(0, Math.min(200, Number(practicePanRange) ?? 100));
  const panPct = (clampedPan / 200) * 100;
  const panFocusAxisPct = ((200 - (clampedPan / 2)) / 200) * 100;

  const isFocusActive = focusStep === 'omitted' || focusStep === 'solo' || Number(focusStep) !== 0;
  const isPanActive = clampedPan !== 100;
  const isSpeedActive = Math.abs((Number(playbackSpeed) || 1) - 1) > 0.005;
  const isTransposeActive = Math.abs(Number(playbackTranspose) || 0) > 1e-4;
  const effectiveMetronome = Math.max(0, Math.min(100, Number(metronomeVolume) || 0));
  const isMetronomeMuted = effectiveMetronome <= 0;

  const seekMax = Math.max(durationSec, 0.001);
  const seekVal = Math.min(currentTimeSec, durationSec || 0);
  const seekPct = durationSec > 0 ? Math.min(100, Math.max(0, (seekVal / durationSec) * 100)) : 0;

  const handleFocusIconClick = () => {
    if (onTogglePracticeFocus) {
      onTogglePracticeFocus();
      return;
    }
    if (typeof focusStep === 'number') {
      previousNumericFocusRef.current = clampedFocusIdx;
      onSetPracticeFocusControl?.(focusSteps.length - 1);
      return;
    }
    if (focusStep === 'solo') {
      onSetPracticeFocusControl?.(0);
      return;
    }
    onSetPracticeFocusControl?.(previousNumericFocusRef.current ?? ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX);
  };

  const handlePanIconClick = () => {
    if (onTogglePracticePanRange) {
      onTogglePracticePanRange();
      return;
    }
    const distToMax = 200 - clampedPan;
    onSetPracticePanRange?.(distToMax >= clampedPan ? 200 : 0);
  };

  const handleSpeedIconClick = () => {
    if (onToggleSpeed) {
      onToggleSpeed();
      return;
    }
    onSetPlaybackSpeed?.(getNextPlaybackSpeed(playbackSpeed));
  };

  const handleTransposeIconClick = () => {
    if (onToggleTranspose) {
      onToggleTranspose();
      return;
    }
    const current = Number(playbackTranspose) || 0;
    if (Math.abs(current) > 1e-4) {
      previousTransposeRef.current = current;
      onSetPlaybackTranspose?.(0);
    } else {
      onSetPlaybackTranspose?.(previousTransposeRef.current || 1);
    }
  };

  const handleMetronomeIconClick = () => {
    if (onToggleMetronomeMute) {
      onToggleMetronomeMute();
      return;
    }
    if (isMetronomeMuted) {
      onSetMetronomeVolume?.(previousMetronomeRef.current || 80);
    } else {
      previousMetronomeRef.current = effectiveMetronome;
      onSetMetronomeVolume?.(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)] select-none animate-in fade-in slide-in-from-bottom-8 duration-200 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
    >
      {/* Top Header: frosted obsidian extends cleanly behind top status bar */}
      <header className="sticky top-0 z-20 shrink-0 bg-[var(--player-bg-canvas-translucent)] pt-safe backdrop-blur-md border-b border-[var(--player-border-subtle)]">
        <div className="flex h-14 items-center justify-between px-4">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
            aria-label="Collapse player"
          >
            <ChevronDown size={24} />
          </button>

          <div className="min-w-0 flex-1 px-2 text-center">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--player-accent-text)]">
              Playing from
            </div>
            <div className="truncate text-xs font-semibold text-[var(--player-text-primary)]">
              {collectionName}
            </div>
          </div>

          <div className="w-10" />
        </div>
      </header>

      {/* Main View Area */}
      <div className="px-5 pt-5 pb-[calc(4rem+max(env(safe-area-inset-bottom,0px),var(--apollo-safe-bottom,0px)))] space-y-6 max-w-lg mx-auto w-full">
        {/* ============================================================ */}
        {/* 1. TOP FOLD: Track Title, Scrubber, Media Transport          */}
        {/* ============================================================ */}
        <section className="space-y-5">
          {/* Track Info */}
          <div>
            {musicalNumber ? (
              <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-accent-text)] tabular-nums">
                No. {musicalNumber}
              </div>
            ) : null}
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--player-text-primary)] line-clamp-2">
              {title}
            </h1>
            <p className="mt-1 text-sm font-medium text-[var(--player-text-secondary)] truncate">
              {subtitle}
            </p>
          </div>

          {/* Scrubber / Progress Bar */}
          <div className="space-y-1.5">
            <PlayerRangeSlider
              touch
              min={0}
              max={seekMax}
              step={0.01}
              value={seekVal}
              percent={seekPct}
              onPointerDown={beginTimelineScrub}
              onPointerUp={endTimelineScrub}
              onPointerCancel={endTimelineScrub}
              onChange={(e) => onSeek?.(Number(e.target.value))}
              ariaLabel="Seek track position"
              className="w-full h-6"
            />
            <div className="flex justify-between text-[11px] font-medium text-[var(--player-text-secondary)] tabular-nums">
              <span>{formatClock(currentTimeSec)}</span>
              <span>{formatClock(durationSec)}</span>
            </div>
          </div>

          {/* Media Transport Controls */}
          <div className="flex items-center justify-between px-1">
            {/* Shuffle */}
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-pressed={shuffleEnabled}
              className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors active:scale-90 ${
                shuffleEnabled
                  ? 'text-[var(--player-accent-text)]'
                  : 'text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)]'
              }`}
              aria-label={shuffleEnabled ? 'Shuffle enabled' : 'Shuffle disabled'}
            >
              <Shuffle size={20} />
              {shuffleEnabled ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 h-1 w-1 rounded-full bg-[var(--player-accent)]"
                />
              ) : null}
            </button>

            {/* Previous */}
            <button
              type="button"
              onClick={onPrevious}
              className="flex h-12 w-12 items-center justify-center text-[var(--player-text-primary)] hover:text-[var(--player-accent-text)] active:scale-90 transition-all"
              aria-label="Previous track"
            >
              <SkipBack size={30} className="fill-current" />
            </button>

            {/* Primary Apollo Gold Play/Pause CTA */}
            <button
              type="button"
              onClick={onTogglePlay}
              className="player-play-cta flex h-16 w-16 items-center justify-center rounded-full"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isRendering ? (
                <Loader2 size={28} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={30} className="fill-current" />
              ) : (
                <Play size={30} className="fill-current translate-x-0.5" />
              )}
            </button>

            {/* Next */}
            <button
              type="button"
              onClick={onNext}
              className="flex h-12 w-12 items-center justify-center text-[var(--player-text-primary)] hover:text-[var(--player-accent-text)] active:scale-90 transition-all"
              aria-label="Next track"
            >
              <SkipForward size={30} className="fill-current" />
            </button>

            {/* Loop Mode */}
            <button
              type="button"
              onClick={onCycleLoopMode}
              className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors active:scale-90 ${
                isLoopAll || isLoopOne
                  ? 'text-[var(--player-accent-text)]'
                  : 'text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)]'
              }`}
              aria-label={`Loop mode: ${loopMode}`}
            >
              {isLoopOne ? <Repeat1 size={20} /> : <Repeat size={20} />}
              {isLoopAll || isLoopOne ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 h-1 w-1 rounded-full bg-[var(--player-accent)]"
                />
              ) : null}
            </button>
          </div>
        </section>

        {/* ============================================================ */}
        {/* 2. SCROLL SECTION: Controls                                  */}
        {/* ============================================================ */}
        <section className="space-y-2.5 rounded-2xl bg-[var(--player-bg-surface)] border border-[var(--player-border-subtle)] p-4">
          <div className="flex items-center gap-2 border-b border-[var(--player-border-subtle)] pb-2.5">
            <Sliders size={17} className="shrink-0 text-[var(--player-accent-text)]" />
            <h2 className="text-[15px] font-bold tracking-tight text-[var(--player-text-primary)] whitespace-nowrap">
              Controls
            </h2>
          </div>

          {hasRealtimeMetronome && (
            <MobileSliderControl
              label="Metronome"
              readout={isMetronomeMuted ? 'Muted' : `${Math.round(effectiveMetronome)}%`}
              active={!isMetronomeMuted}
              icon={Metronome}
              iconLabel={isMetronomeMuted ? 'Unmute metronome' : 'Mute metronome'}
              onIconClick={handleMetronomeIconClick}
            >
              <PlayerRangeSlider
                touch
                min={0}
                max={100}
                step={1}
                value={effectiveMetronome}
                percent={effectiveMetronome}
                onChange={(e) => onSetMetronomeVolume?.(Number(e.target.value))}
                ariaLabel="Metronome Volume Slider"
                className="w-full h-6"
              />
            </MobileSliderControl>
          )}

          <MobileSliderControl
            divider={hasRealtimeMetronome}
            label="Practice Focus"
            readout={focusLabel}
            active={isFocusActive}
            icon={FocusIcon}
            iconLabel="Cycle practice focus"
            onIconClick={handleFocusIconClick}
          >
            <PracticeFocusSlider
              touch
              valueIndex={clampedFocusIdx}
              onChangeIndex={(idx) => onSetPracticeFocusControl?.(idx)}
              ariaLabel="Practice Focus"
              inputAriaLabel="Practice Focus Slider"
              className="w-full"
            />
          </MobileSliderControl>

          <MobileSliderControl
            divider
            label="Practice Pan"
            readout={`${clampedPan}%`}
            active={isPanActive}
            icon={ChevronsLeftRightEllipsis}
            iconLabel="Jump practice pan to extreme"
            onIconClick={handlePanIconClick}
          >
            <PlayerRangeSlider
              touch
              min={0}
              max={200}
              step={5}
              value={clampedPan}
              percent={panPct}
              secondaryDotPercent={focusStep === 'omitted' || focusStep === 'solo' ? null : panFocusAxisPct}
              onChange={(e) => onSetPracticePanRange?.(Number(e.target.value))}
              ariaLabel="Practice Pan Range Slider"
              className="w-full h-6"
            />
          </MobileSliderControl>

          <MobileSliderControl
            divider
            label="Playback Speed"
            readout={`${formatPlaybackSpeed(playbackSpeed)}x`}
            active={isSpeedActive}
            icon={Gauge}
            iconLabel="Step playback speed"
            onIconClick={handleSpeedIconClick}
          >
            <PlayerRangeSlider
              touch
              bipolar
              min={PLAYBACK_SPEED_DRAG_BOUNDS.MIN}
              max={PLAYBACK_SPEED_DRAG_BOUNDS.MAX}
              step={PLAYBACK_SPEED_DRAG_BOUNDS.STEP}
              value={clampedSpeed}
              percent={speedPct}
              onChange={(e) => onSetPlaybackSpeed?.(Number(e.target.value))}
              ariaLabel="Playback Speed Slider"
              className="w-full h-6"
            />
          </MobileSliderControl>

          <MobileSliderControl
            divider
            label="Pitch Transpose"
            readout={formatPlaybackTranspose(playbackTranspose)}
            active={isTransposeActive}
            icon={Music}
            iconLabel={isTransposeActive ? 'Reset pitch transpose to 0 st' : 'Restore previous pitch transpose'}
            onIconClick={handleTransposeIconClick}
          >
            <PlayerRangeSlider
              touch
              bipolar
              min={PLAYBACK_TRANSPOSE_BOUNDS.MIN}
              max={PLAYBACK_TRANSPOSE_BOUNDS.MAX}
              step={PLAYBACK_TRANSPOSE_BOUNDS.STEP}
              value={clampedTranspose}
              percent={transposePct}
              onChange={(e) => onSetPlaybackTranspose?.(Number(e.target.value))}
              ariaLabel="Pitch Transpose Slider"
              className="w-full h-6"
            />
          </MobileSliderControl>
        </section>

        {/* ============================================================ */}
        {/* 3. SCROLL SECTION: Lyrics Preview (omitted when no lyrics)   */}
        {/* ============================================================ */}
        {hasVisibleLyrics ? (
          <MobileLyricsPreviewCard
            lyrics={currentPlaybackLyrics}
            currentTimeMs={currentTimeMs}
            onOpenFullscreen={() => setLyricsFullscreen(true)}
          />
        ) : null}

        {/* ============================================================ */}
        {/* 4. SCROLL SECTION: Credits                                   */}
        {/* ============================================================ */}
        <section className="space-y-4 rounded-2xl bg-[var(--player-bg-surface)] border border-[var(--player-border-subtle)] p-5">
          <div className="flex items-center gap-2 border-b border-[var(--player-border-subtle)] pb-3">
            <Info size={17} className="shrink-0 text-[var(--player-accent-text)]" />
            <h2 className="text-[15px] font-bold tracking-tight text-[var(--player-text-primary)]">
              Credits
            </h2>
          </div>

          {creditsState.status === 'loading' ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-[var(--player-text-secondary)]">
              <Loader2 size={18} className="animate-spin text-[var(--player-accent-text)]" />
              <span>Loading credits...</span>
            </div>
          ) : creditsState.error ? (
            <div className="rounded-lg border border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] p-3 text-xs text-[var(--player-danger)]">
              {creditsState.error}
            </div>
          ) : creditsState.data ? (
            <div className="space-y-4 text-sm">
              {/* Show Header */}
              {creditsState.data.show ? (
                <div className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] p-3.5 space-y-1">
                  <div className="font-bold text-[var(--player-text-primary)]">
                    {creditsState.data.show.name}
                  </div>
                  {creditsState.data.show.description && (
                    <p className="text-xs text-[var(--player-text-secondary)] leading-relaxed">
                      {creditsState.data.show.description}
                    </p>
                  )}
                </div>
              ) : null}

              {/* Composition & Lyrics */}
              {creditsState.data.credits?.compositionLyrics?.length ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--player-text-muted)]">
                    Composition & Lyrics
                  </div>
                  <div className="divide-y divide-[var(--player-border-subtle)] rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] px-3">
                    {creditsState.data.credits.compositionLyrics.map((item, idx) => (
                      <div key={idx} className="py-2.5 flex justify-between items-center gap-3">
                        <span className="font-medium text-[var(--player-text-primary)]">
                          {item.artist?.name || item.name}
                        </span>
                        <span className="text-xs text-[var(--player-text-secondary)]">
                          {item.role || 'Writer'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Performers */}
              {creditsState.data.credits?.performers?.length ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--player-text-muted)]">
                    Performers & Choir
                  </div>
                  <div className="divide-y divide-[var(--player-border-subtle)] rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] px-3 max-h-60 overflow-y-auto">
                    {creditsState.data.credits.performers.map((item, idx) => (
                      <div key={idx} className="py-2.5 flex justify-between items-center gap-3">
                        <span className="font-medium text-[var(--player-text-primary)]">
                          {item.artist?.name || item.name}
                        </span>
                        <span className="text-xs text-[var(--player-accent-text)] font-mono">
                          {item.role || 'Performer'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Production */}
              {creditsState.data.credits?.productionEngineering?.length ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--player-text-muted)]">
                    Production & Engineering
                  </div>
                  <div className="divide-y divide-[var(--player-border-subtle)] rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] px-3">
                    {creditsState.data.credits.productionEngineering.map((item, idx) => (
                      <div key={idx} className="py-2.5 flex justify-between items-center gap-3">
                        <span className="font-medium text-[var(--player-text-primary)]">
                          {item.artist?.name || item.name}
                        </span>
                        <span className="text-xs text-[var(--player-text-secondary)]">
                          {item.role || 'Engineer'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-[var(--player-text-muted)]">
              No credits recorded for this project.
            </div>
          )}
        </section>
      </div>

      {/* ============================================================ */}
      {/* FULLSCREEN SCROLLABLE LYRICS MODAL                           */}
      {/* ============================================================ */}
      {isLyricsFullscreen && hasVisibleLyrics ? (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)] select-none animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen Lyrics"
        >
          <header className="shrink-0 border-b border-[var(--player-border-subtle)] bg-[var(--player-bg-canvas-translucent)] pt-safe backdrop-blur-md">
            <div className="flex h-14 items-center justify-between px-4">
              <button
                type="button"
                onClick={() => setLyricsFullscreen(false)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
                aria-label="Close fullscreen lyrics"
              >
                <ChevronDown size={24} />
              </button>
              <div className="min-w-0 flex-1 px-2 text-center">
                <div className="truncate text-sm font-bold text-[var(--player-text-primary)]">
                  {title}
                </div>
                <div className="truncate text-[11px] font-medium text-[var(--player-text-secondary)]">
                  {subtitle}
                </div>
              </div>
              <div className="w-10 shrink-0" />
            </div>
          </header>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <PlayerLyricsView
              lyrics={currentPlaybackLyrics}
              currentTimeMs={currentTimeSec * 1000}
              durationMs={durationSec * 1000}
              songTitle={title}
              showHeader={false}
              contentClassName="px-6"
              onSeek={onSeek}
            />
          </div>

          <div className="shrink-0 border-t border-[var(--player-border-subtle)] bg-[var(--player-bg-canvas-translucent)] px-5 pt-3 pb-[calc(1rem+max(env(safe-area-inset-bottom,0px),var(--apollo-safe-bottom,0px)))] backdrop-blur-md">
            <div className="mx-auto max-w-lg space-y-2.5">
              <div className="space-y-1">
                <PlayerRangeSlider
                  touch
                  min={0}
                  max={seekMax}
                  step={0.01}
                  value={seekVal}
                  percent={seekPct}
                  onPointerDown={beginTimelineScrub}
                  onPointerUp={endTimelineScrub}
                  onPointerCancel={endTimelineScrub}
                  onChange={(e) => onSeek?.(Number(e.target.value))}
                  ariaLabel="Seek track position in fullscreen lyrics"
                  className="w-full h-5"
                />
                <div className="flex justify-between text-[11px] font-medium text-[var(--player-text-secondary)] tabular-nums">
                  <span>{formatClock(currentTimeSec)}</span>
                  <span>{formatClock(durationSec)}</span>
                </div>
              </div>
              <div className="flex items-center justify-center gap-6">
                <button
                  type="button"
                  onClick={onPrevious}
                  className="flex h-10 w-10 items-center justify-center text-[var(--player-text-primary)] hover:text-[var(--player-accent-text)] active:scale-90 transition-all"
                  aria-label="Previous track"
                >
                  <SkipBack size={24} className="fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="player-play-cta flex h-12 w-12 items-center justify-center rounded-full"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isRendering ? (
                    <Loader2 size={22} className="animate-spin" />
                  ) : isPlaying ? (
                    <Pause size={24} className="fill-current" />
                  ) : (
                    <Play size={24} className="fill-current translate-x-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  className="flex h-10 w-10 items-center justify-center text-[var(--player-text-primary)] hover:text-[var(--player-accent-text)] active:scale-90 transition-all"
                  aria-label="Next track"
                >
                  <SkipForward size={24} className="fill-current" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default MobileNowPlayingModal;
