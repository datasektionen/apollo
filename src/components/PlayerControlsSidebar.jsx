import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronsLeftRightEllipsis,
  Gauge,
  HeadphoneOff,
  Headphones,
  Metronome,
  Music2,
  PanelRightClose,
  PanelRightOpen,
  Scale,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CONTROLS_SIDEBAR,
  CONTROLS_SIDEBAR_MODES,
  PLAYBACK_SPEED_DRAG_BOUNDS,
  PLAYBACK_TRANSPOSE_BOUNDS,
  clampControlsSidebarWidth,
  commitControlsSidebarDrag,
  controlsSidebarProgress,
  formatPercentValue,
  formatPlaybackSpeed,
  formatPlaybackSpeedDisplay,
  formatPlaybackTranspose,
  formatPracticeFocusValue,
  getNextPlaybackSpeed,
  lerp,
  readControlsSidebarSettings,
  resolveControlsSidebarDrag,
  writeControlsSidebarSettings,
} from '../utils/playerControlsSidebar';
import PlayerRangeSlider from './PlayerRangeSlider';
import PracticeFocusSlider from './PracticeFocusSlider';

const HEADER_ICON_SIZE = 20;
const RESIZE_GAP_PX = 10;
const EXPANDED_PULSE_MS = 650;
const COLLAPSED_FLASH_HOLD_MS = 900;
const COLLAPSED_FLASH_FADE_MS = 250;

function HeaderToggleIcon({ progress, hovering, instant, animating }) {
  const showHover = hovering && !instant;
  const snap = instant;
  const minimized = progress <= 0;

  const slidersOpacity = snap
    ? (minimized ? 1 : 0.72)
    : (showHover ? 0 : Math.max(0.72, 1 - progress));
  const openOpacity = snap
    ? 0
    : (showHover ? 1 - progress : 0);
  const closeOpacity = snap
    ? 0
    : (showHover ? progress : 0);
  const iconMotion = snap || animating ? 'none' : 'opacity 150ms linear';

  return (
    <span className="relative h-5 w-5 shrink-0 overflow-hidden">
      <SlidersHorizontal
        size={HEADER_ICON_SIZE}
        className="pointer-events-none absolute left-0 top-0"
        style={{ opacity: slidersOpacity, transition: iconMotion }}
      />
      <PanelRightOpen
        size={HEADER_ICON_SIZE}
        className="pointer-events-none absolute left-0 top-0"
        style={{ opacity: openOpacity, transition: iconMotion }}
      />
      <PanelRightClose
        size={HEADER_ICON_SIZE}
        className="pointer-events-none absolute left-0 top-0"
        style={{ opacity: closeOpacity, transition: iconMotion }}
      />
    </span>
  );
}

function ControlValueReadout({
  kind,
  label,
  displayValue,
  muted = false,
  disabled = false,
  isDragging = false,
  isPulsing = false,
  isEditing = false,
  editText = '',
  onStartEdit,
  onEditChange,
  onCommitEdit,
  onCancelEdit,
}) {
  if (isEditing) {
    return (
      <input
        type="text"
        value={editText}
        onChange={(event) => onEditChange?.(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={onCommitEdit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onCancelEdit?.();
          }
        }}
        aria-label={`Edit ${label}`}
        data-control-edit-input={kind}
        className="h-5 w-16 shrink-0 rounded border border-[var(--player-accent-border)] bg-[var(--player-bg-elevated)] px-1.5 text-right text-xs font-semibold tabular-nums text-[var(--player-text-primary)] focus:outline-none"
        autoFocus
      />
    );
  }

  const isHighlighted = isDragging || isPulsing;
  const colorClass = isHighlighted
    ? 'text-[var(--player-accent-text)]'
    : muted
      ? 'text-[var(--player-text-muted)]'
      : 'text-[var(--player-text-primary)]';

  if (disabled || !onStartEdit) {
    return (
      <span
        data-control-readout={kind}
        data-active-feedback={isHighlighted ? 'true' : 'false'}
        className={`shrink-0 tabular-nums font-semibold transition-colors duration-200 ${colorClass}`}
      >
        {displayValue}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onStartEdit}
      data-control-readout={kind}
      data-active-feedback={isHighlighted ? 'true' : 'false'}
      title={`Click to enter exact ${label.toLowerCase()}`}
      className={`shrink-0 rounded px-1 -mr-1 tabular-nums font-semibold transition-colors duration-200 cursor-text hover:bg-[var(--player-hover)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--player-focus-ring)] ${colorClass}`}
    >
      {displayValue}
    </button>
  );
}

function CollapsedActiveDot({ active }) {
  if (!active) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[var(--player-accent)]"
    />
  );
}

export function PlayerControlsSidebar({
  speedControlsEnabled = true,
  playbackSpeed = 1,
  onToggleSpeed,
  transposeControlsEnabled = false,
  playbackTranspose = 0,
  lastPlaybackTranspose = 1,
  onToggleTranspose,
  metronomeControlsEnabled = false,
  metronomeVolume = 80,
  isMetronomeMuted = false,
  onToggleMetronomeMute,
  practiceControlsEnabled = false,
  practiceFocusControl = 0,
  focusControlDisabled = false,
  focusStep = 0,
  focusSliderPosition = 50,
  onTogglePracticeFocus,
  onSetPracticeFocusControl,
  onFocusSliderClick,
  onFocusDragTooltipChange,
  practicePanRange = 100,
  visualPanRangeValue,
  panControlDisabled = false,
  showPanRangeHighlight = false,
  practicePanHighlightPixel = 0,
  practicePanKnobPixel = 0,
  showPanFocusAxisMarker = false,
  practicePanFocusAxisPixel = 0,
  onTogglePracticePanRange,
  isRendering = false,
  sliderDragTooltip = null,
  sliderEditTooltip = null,
  beginSliderDrag,
  openSliderEdit,
  commitSliderEdit,
  setSliderEditTooltip,
  formatSliderValue,
  playerTheme = 'dark-gold',
  onWidthChangingChange = null,
}) {
  const saved = useMemo(() => readControlsSidebarSettings(), []);
  const [mode, setMode] = useState(saved.mode);
  const [width, setWidth] = useState(saved.width);
  const [viewWidth, setViewWidth] = useState(null);
  const [isResizing, setIsResizing] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [resizeHover, setResizeHover] = useState(false);
  const [headerHover, setHeaderHover] = useState(false);
  const [expandedPulseKind, setExpandedPulseKind] = useState(null);
  const [collapsedFlash, setCollapsedFlash] = useState(null);
  const [collapsedHover, setCollapsedHover] = useState(null);

  const resizeRef = useRef(null);
  const animRef = useRef(null);
  const sidebarWidthRef = useRef(null);
  const sidebarRootRef = useRef(null);
  const resizingRef = useRef(false);
  const expandedPulseTimerRef = useRef(null);
  const collapsedFlashHoldTimerRef = useRef(null);
  const collapsedFlashFadeTimerRef = useRef(null);
  const lastNumericFocusReadoutRef = useRef('0 dB');
  const lastNonZeroMetronomeRef = useRef(80);

  const committedWidth = mode === CONTROLS_SIDEBAR_MODES.MINIMIZED
    ? CONTROLS_SIDEBAR.MINIMIZED_WIDTH
    : clampControlsSidebarWidth(width);
  const sidebarWidth = viewWidth ?? committedWidth;
  sidebarWidthRef.current = sidebarWidth;

  const progress = controlsSidebarProgress(sidebarWidth);
  const fullyMinimized = progress <= 0;
  const instantChrome = isResizing;
  const showResizeLine = isResizing || resizeHover;

  const stopAnimation = useCallback(() => {
    if (animRef.current != null) {
      window.cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    setIsAnimating(false);
  }, []);

  const animateToWidth = useCallback((targetWidth, targetMode, { onComplete } = {}) => {
    stopAnimation();
    const from = sidebarWidthRef.current;
    const start = performance.now();
    setIsAnimating(true);
    const step = (now) => {
      const t = Math.min(1, (now - start) / CONTROLS_SIDEBAR.TOGGLE_ANIMATION_MS);
      setViewWidth(from + (targetWidth - from) * t);
      if (t < 1) {
        animRef.current = window.requestAnimationFrame(step);
        return;
      }
      animRef.current = null;
      setMode(targetMode);
      if (targetMode === CONTROLS_SIDEBAR_MODES.DEFAULT) {
        setWidth(clampControlsSidebarWidth(targetWidth));
      }
      setIsAnimating(false);
      onComplete?.(targetWidth, targetMode);
      if (!resizingRef.current) {
        setViewWidth(null);
      }
    };
    animRef.current = window.requestAnimationFrame(step);
  }, [stopAnimation]);

  const clearCollapsedFlashTimers = useCallback(() => {
    if (collapsedFlashHoldTimerRef.current != null) {
      clearTimeout(collapsedFlashHoldTimerRef.current);
      collapsedFlashHoldTimerRef.current = null;
    }
    if (collapsedFlashFadeTimerRef.current != null) {
      clearTimeout(collapsedFlashFadeTimerRef.current);
      collapsedFlashFadeTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    if (animRef.current != null) window.cancelAnimationFrame(animRef.current);
    if (expandedPulseTimerRef.current != null) clearTimeout(expandedPulseTimerRef.current);
    clearCollapsedFlashTimers();
  }, [clearCollapsedFlashTimers]);

  useEffect(() => {
    if (typeof focusStep === 'number') {
      lastNumericFocusReadoutRef.current = formatPracticeFocusValue(focusStep);
    }
  }, [focusStep]);

  useEffect(() => {
    const numeric = Number(metronomeVolume);
    if (!isMetronomeMuted && Number.isFinite(numeric) && numeric > 0) {
      lastNonZeroMetronomeRef.current = Math.round(numeric);
    }
  }, [isMetronomeMuted, metronomeVolume]);

  useEffect(() => {
    if (!fullyMinimized) {
      setCollapsedHover(null);
      setCollapsedFlash(null);
      clearCollapsedFlashTimers();
    }
  }, [clearCollapsedFlashTimers, fullyMinimized]);

  const measureCollapsedFlyoutPosition = useCallback((buttonEl) => {
    const btnRect = buttonEl?.getBoundingClientRect?.();
    const sidebarRect = sidebarRootRef.current?.getBoundingClientRect?.();
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const top = btnRect && btnRect.height > 0 ? btnRect.top + (btnRect.height / 2) : 80;
    const anchorLeft = sidebarRect && sidebarRect.width > 0
      ? sidebarRect.left
      : (btnRect?.left ?? (winW - CONTROLS_SIDEBAR.MINIMIZED_WIDTH));
    const right = Math.max(8, winW - anchorLeft + 8);
    return { top, right };
  }, []);

  const triggerExpandedPulse = useCallback((kind) => {
    if (expandedPulseTimerRef.current != null) {
      clearTimeout(expandedPulseTimerRef.current);
    }
    setExpandedPulseKind(kind);
    expandedPulseTimerRef.current = setTimeout(() => {
      setExpandedPulseKind(null);
      expandedPulseTimerRef.current = null;
    }, EXPANDED_PULSE_MS);
  }, []);

  const triggerCollapsedFlash = useCallback((kind, label, predictedValue, initialRawKey, buttonEl) => {
    clearCollapsedFlashTimers();
    const pos = measureCollapsedFlyoutPosition(buttonEl);
    setCollapsedFlash({
      kind,
      label,
      predictedValue,
      initialRawKey,
      top: pos.top,
      right: pos.right,
      fading: false,
    });
    collapsedFlashHoldTimerRef.current = setTimeout(() => {
      setCollapsedFlash((prev) => (prev ? { ...prev, fading: true } : prev));
      collapsedFlashFadeTimerRef.current = setTimeout(() => {
        setCollapsedFlash(null);
        collapsedFlashFadeTimerRef.current = null;
      }, COLLAPSED_FLASH_FADE_MS);
      collapsedFlashHoldTimerRef.current = null;
    }, COLLAPSED_FLASH_HOLD_MS);
  }, [clearCollapsedFlashTimers, measureCollapsedFlyoutPosition]);

  const openCollapsedHover = useCallback((kind, label, value, muted, buttonEl) => {
    if (!fullyMinimized) return;
    const pos = measureCollapsedFlyoutPosition(buttonEl);
    setCollapsedHover({
      kind,
      label,
      value,
      muted,
      top: pos.top,
      right: pos.right,
    });
  }, [fullyMinimized, measureCollapsedFlyoutPosition]);

  const closeCollapsedHover = useCallback((kind) => {
    setCollapsedHover((prev) => (prev?.kind === kind ? null : prev));
  }, []);

  const speedFormatted = formatPlaybackSpeed(playbackSpeed);
  const speedDisplay = formatPlaybackSpeedDisplay(playbackSpeed);
  const nextSpeedFormatted = formatPlaybackSpeed(getNextPlaybackSpeed(playbackSpeed));
  const transposeFormatted = formatPlaybackTranspose(playbackTranspose);
  const focusReadout = formatPracticeFocusValue(focusStep);
  const metronomeReadout = formatPercentValue(metronomeVolume, { muted: isMetronomeMuted });
  const panReadout = formatPercentValue(practicePanRange, { fixed: panControlDisabled, max: 200 });

  const liveReadoutsByKind = {
    metronome: { value: metronomeReadout, muted: isMetronomeMuted, rawKey: `${isMetronomeMuted}:${Math.round(Number(metronomeVolume) || 0)}` },
    focus: { value: focusReadout, muted: false, rawKey: `${focusStep}:${practiceFocusControl}` },
    pan: { value: panReadout, muted: panControlDisabled, rawKey: `${panControlDisabled}:${Math.round(Number(practicePanRange) || 0)}` },
    speed: { value: speedDisplay, muted: false, rawKey: String(playbackSpeed) },
    transpose: { value: transposeFormatted, muted: false, rawKey: String(playbackTranspose) },
  };

  const handleMetronomeButtonClick = useCallback((event) => {
    if (isRendering) return;
    const predictedNext = isMetronomeMuted
      ? formatPercentValue(lastNonZeroMetronomeRef.current || 80)
      : 'Muted';
    if (fullyMinimized) {
      triggerCollapsedFlash('metronome', 'Metronome', predictedNext, liveReadoutsByKind.metronome.rawKey, event.currentTarget);
    } else {
      triggerExpandedPulse('metronome');
    }
    onToggleMetronomeMute?.(event);
  }, [fullyMinimized, isMetronomeMuted, isRendering, liveReadoutsByKind.metronome.rawKey, onToggleMetronomeMute, triggerCollapsedFlash, triggerExpandedPulse]);

  const handleFocusButtonClick = useCallback((event) => {
    if (focusControlDisabled) return;
    let predictedNext = 'Solo';
    if (focusStep === 'solo') predictedNext = 'Omitted';
    else if (focusStep === 'omitted') predictedNext = lastNumericFocusReadoutRef.current || '0 dB';
    if (fullyMinimized) {
      triggerCollapsedFlash('focus', 'Focus', predictedNext, liveReadoutsByKind.focus.rawKey, event.currentTarget);
    } else {
      triggerExpandedPulse('focus');
    }
    onTogglePracticeFocus?.(event);
  }, [focusControlDisabled, focusStep, fullyMinimized, liveReadoutsByKind.focus.rawKey, onTogglePracticeFocus, triggerCollapsedFlash, triggerExpandedPulse]);

  const handlePanButtonClick = useCallback((event) => {
    if (panControlDisabled || isRendering) return;
    const current = Math.max(0, Math.min(200, Number(practicePanRange) || 0));
    const predictedNext = (200 - current) >= current ? '200%' : '0%';
    if (fullyMinimized) {
      triggerCollapsedFlash('pan', 'Pan', predictedNext, liveReadoutsByKind.pan.rawKey, event.currentTarget);
    } else {
      triggerExpandedPulse('pan');
    }
    onTogglePracticePanRange?.(event);
  }, [fullyMinimized, isRendering, liveReadoutsByKind.pan.rawKey, onTogglePracticePanRange, panControlDisabled, practicePanRange, triggerCollapsedFlash, triggerExpandedPulse]);

  const handleSpeedButtonClick = useCallback((event) => {
    if (isRendering) return;
    const nextSpeed = getNextPlaybackSpeed(playbackSpeed);
    const predictedNext = formatPlaybackSpeedDisplay(nextSpeed);
    if (fullyMinimized) {
      triggerCollapsedFlash('speed', 'Speed', predictedNext, liveReadoutsByKind.speed.rawKey, event.currentTarget);
    } else {
      triggerExpandedPulse('speed');
    }
    onToggleSpeed?.(event);
  }, [fullyMinimized, isRendering, liveReadoutsByKind.speed.rawKey, onToggleSpeed, playbackSpeed, triggerCollapsedFlash, triggerExpandedPulse]);

  const handleTransposeButtonClick = useCallback((event) => {
    if (isRendering) return;
    const next = onToggleTranspose?.(event);
    const resolvedNext = next !== undefined
      ? next
      : (Math.abs(Number(playbackTranspose) || 0) > 1e-4 ? 0 : (lastPlaybackTranspose || 1));
    const predictedNext = formatPlaybackTranspose(resolvedNext);
    if (fullyMinimized) {
      triggerCollapsedFlash('transpose', 'Transpose', predictedNext, liveReadoutsByKind.transpose.rawKey, event.currentTarget);
    } else {
      triggerExpandedPulse('transpose');
    }
  }, [fullyMinimized, isRendering, lastPlaybackTranspose, liveReadoutsByKind.transpose.rawKey, onToggleTranspose, playbackTranspose, triggerCollapsedFlash, triggerExpandedPulse]);

  useEffect(() => {
    if (isResizing || isAnimating) return;
    writeControlsSidebarSettings({ mode, width });
  }, [isAnimating, isResizing, mode, width]);

  useEffect(() => {
    onWidthChangingChange?.(Boolean(isResizing || isAnimating));
  }, [isAnimating, isResizing, onWidthChangingChange]);

  useEffect(() => () => {
    onWidthChangingChange?.(false);
  }, [onWidthChangingChange]);

  useEffect(() => {
    if (!isResizing) return undefined;
    const applyDragPosition = (clientX) => {
      const drag = resizeRef.current;
      if (!drag || drag.modeAnimating) return;
      const pointerWidth = drag.originRight - clientX - drag.grabOffset;
      const next = resolveControlsSidebarDrag({ pointerWidth });
      if (next.mode !== drag.mode) {
        const targetWidth = next.mode === CONTROLS_SIDEBAR_MODES.MINIMIZED
          ? CONTROLS_SIDEBAR.MINIMIZED_WIDTH
          : CONTROLS_SIDEBAR.DEFAULT_MIN_WIDTH;
        drag.modeAnimating = true;
        drag.last = { mode: next.mode, width: targetWidth };
        animateToWidth(targetWidth, next.mode, {
          onComplete: (finishedWidth, finishedMode) => {
            const active = resizeRef.current;
            if (!active) return;
            active.mode = finishedMode;
            active.modeAnimating = false;
            active.last = { mode: finishedMode, width: finishedWidth };
            if (resizingRef.current) {
              applyDragPosition(active.lastClientX);
            }
          },
        });
        return;
      }
      drag.last = next;
      setViewWidth(next.width);
      setMode(next.mode);
      if (next.mode === CONTROLS_SIDEBAR_MODES.DEFAULT) {
        setWidth(next.width);
      }
    };

    const handleMove = (event) => {
      const drag = resizeRef.current;
      if (!drag) return;
      drag.lastClientX = event.clientX;
      applyDragPosition(event.clientX);
    };

    const handleUp = () => {
      const drag = resizeRef.current;
      resizingRef.current = false;
      setIsResizing(false);
      if (drag?.modeAnimating) {
        return;
      }
      const next = drag?.last || {
        mode: drag?.mode,
        width: sidebarWidthRef.current,
      };
      const committed = commitControlsSidebarDrag({
        mode: next.mode,
        width: next.width,
      });
      setMode(committed.mode);
      if (committed.mode === CONTROLS_SIDEBAR_MODES.DEFAULT) {
        setWidth(committed.width);
      }
      setViewWidth(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [animateToWidth, isResizing]);

  const toggleMode = () => {
    if (fullyMinimized) {
      animateToWidth(clampControlsSidebarWidth(width), CONTROLS_SIDEBAR_MODES.DEFAULT);
      return;
    }
    animateToWidth(CONTROLS_SIDEBAR.MINIMIZED_WIDTH, CONTROLS_SIDEBAR_MODES.MINIMIZED);
  };

  const startResize = (event) => {
    event.preventDefault();
    stopAnimation();
    const startMode = fullyMinimized
      ? CONTROLS_SIDEBAR_MODES.MINIMIZED
      : CONTROLS_SIDEBAR_MODES.DEFAULT;
    const startWidth = fullyMinimized
      ? CONTROLS_SIDEBAR.MINIMIZED_WIDTH
      : Math.max(CONTROLS_SIDEBAR.DEFAULT_MIN_WIDTH, sidebarWidth);
    const rect = sidebarRootRef.current?.getBoundingClientRect();
    const originRight = rect?.right ?? window.innerWidth;
    const grabOffset = (rect?.left ?? event.clientX) - event.clientX;
    resizingRef.current = true;
    resizeRef.current = {
      mode: startMode,
      originRight,
      grabOffset,
      lastClientX: event.clientX,
      modeAnimating: false,
      last: {
        mode: startMode,
        width: startWidth,
      },
    };
    setViewWidth(sidebarWidth);
    setIsResizing(true);
    setHeaderHover(false);
  };

  const FocusIcon = focusStep === 'omitted'
    ? HeadphoneOff
    : (focusStep === 'solo' ? Headphones : Scale);

  const rowPaddingLeft = lerp(15, 16, progress);
  const rowGap = lerp(0, 12, progress);
  const sliderWidth = fullyMinimized ? 0 : lerp(0, 160, progress);
  const sliderOpacity = Math.max(0, (progress - 0.25) / 0.75);

  const speedRangeValue = Math.max(
    PLAYBACK_SPEED_DRAG_BOUNDS.MIN,
    Math.min(PLAYBACK_SPEED_DRAG_BOUNDS.MAX, Number(playbackSpeed) || 1)
  );
  const transposeRangeValue = Math.max(
    PLAYBACK_TRANSPOSE_BOUNDS.MIN,
    Math.min(PLAYBACK_TRANSPOSE_BOUNDS.MAX, Number(playbackTranspose) || 0)
  );
  const isTransposeActive = Math.abs(Number(playbackTranspose) || 0) > 1e-4;
  const isSpeedActive = Math.abs((Number(playbackSpeed) || 1) - 1) > 0.005;
  const isFocusActive = focusStep === 'omitted' || focusStep === 'solo' || Number(focusStep) !== 0;
  const isPanActive = practicePanRange !== 100 && !panControlDisabled;
  const labelRowHeight = fullyMinimized ? 0 : lerp(0, 20, progress);

  const metronomePct = Math.max(0, Math.min(100, Number(metronomeVolume) || 0));
  const effectivePanRange = sliderDragTooltip?.kind === 'pan'
    ? Math.max(0, Math.min(200, Number(sliderDragTooltip.value) || 0))
    : Math.max(0, Math.min(200, Number(visualPanRangeValue ?? practicePanRange) || 0));
  const panPct = (effectivePanRange / 200) * 100;
  const panFocusAxisPct = ((200 - (effectivePanRange / 2)) / 200) * 100;
  const speedPct = Math.max(
    0,
    Math.min(
      100,
      ((speedRangeValue - PLAYBACK_SPEED_DRAG_BOUNDS.MIN)
        / (PLAYBACK_SPEED_DRAG_BOUNDS.MAX - PLAYBACK_SPEED_DRAG_BOUNDS.MIN)) * 100
    )
  );
  const transposePct = Math.max(
    0,
    Math.min(
      100,
      ((transposeRangeValue - PLAYBACK_TRANSPOSE_BOUNDS.MIN)
        / (PLAYBACK_TRANSPOSE_BOUNDS.MAX - PLAYBACK_TRANSPOSE_BOUNDS.MIN)) * 100
    )
  );
  const iconButtonClass = 'relative h-8 w-8 shrink-0 flex items-center justify-center rounded-md text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors';

  const getExpandedDisplayValue = (kind, fallback) => {
    if (sliderDragTooltip?.kind === kind) {
      const formatted = formatSliderValue?.(kind, Number(sliderDragTooltip.value));
      if (formatted) return formatted;
    }
    return fallback;
  };

  const handleInlineEditChange = useCallback((nextText) => {
    setSliderEditTooltip?.((previous) => (
      previous ? { ...previous, text: nextText } : previous
    ));
  }, [setSliderEditTooltip]);

  const handleInlineEditCancel = useCallback(() => {
    setSliderEditTooltip?.(null);
  }, [setSliderEditTooltip]);

  const activeCollapsedFlyout = useMemo(() => {
    if (!fullyMinimized) return null;
    if (collapsedFlash) {
      const live = liveReadoutsByKind[collapsedFlash.kind];
      const hasLiveUpdated = live && live.rawKey !== collapsedFlash.initialRawKey;
      return {
        mode: 'flash',
        kind: collapsedFlash.kind,
        label: collapsedFlash.label,
        value: hasLiveUpdated ? live.value : collapsedFlash.predictedValue,
        muted: false,
        top: collapsedFlash.top,
        right: collapsedFlash.right,
        fading: collapsedFlash.fading,
      };
    }
    if (collapsedHover) {
      const live = liveReadoutsByKind[collapsedHover.kind];
      return {
        mode: 'hover',
        kind: collapsedHover.kind,
        label: collapsedHover.label,
        value: live ? live.value : collapsedHover.value,
        muted: live ? live.muted : collapsedHover.muted,
        top: collapsedHover.top,
        right: collapsedHover.right,
        fading: false,
      };
    }
    return null;
  }, [collapsedFlash, collapsedHover, fullyMinimized, liveReadoutsByKind]);

  return (
    <div
      ref={sidebarRootRef}
      className="relative shrink-0 min-h-0"
      style={{ width: sidebarWidth }}
    >
      <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-[10px] border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)]">
        {/* Header */}
        <div className={`relative z-10 flex h-11 min-h-11 max-h-11 shrink-0 items-center border-b border-[var(--player-border-subtle)] ${
          fullyMinimized ? 'justify-center px-1' : 'pl-2 pr-[15px]'
        }`}>
          <button
            type="button"
            onClick={toggleMode}
            onMouseEnter={() => setHeaderHover(true)}
            onMouseLeave={() => setHeaderHover(false)}
            className={`group/toggle flex items-center rounded-md py-1 text-left text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors ${
              fullyMinimized ? 'h-8 w-8 justify-center px-0' : 'min-w-0 flex-1 justify-between pl-2 pr-1.5'
            }`}
            title={fullyMinimized ? 'Expand Controls' : 'Collapse Controls'}
            aria-label={fullyMinimized ? 'Expand Controls' : 'Collapse Controls'}
          >
            {fullyMinimized ? null : (
              <span
                className="truncate text-[15px] font-bold leading-none tracking-tight text-[var(--player-text-primary)]"
                style={{
                  opacity: progress,
                  maxWidth: lerp(0, 180, progress),
                  minWidth: 0,
                  flexGrow: 0,
                  flexShrink: 1,
                  overflow: 'hidden',
                }}
              >
                Controls
              </span>
            )}
            <HeaderToggleIcon
              progress={progress}
              hovering={headerHover}
              instant={instantChrome}
              animating={isAnimating}
            />
          </button>
        </div>

        {/* Content list */}
        <div className="relative z-30 flex-1 overflow-y-auto pt-3 pb-3 flex flex-col gap-3.5">
          {/* 1. Metronome */}
          {metronomeControlsEnabled ? (
            <div className="flex flex-col">
              {!fullyMinimized ? (
                <div
                  className="flex items-center justify-between gap-2 overflow-hidden text-xs font-medium"
                  style={{
                    paddingLeft: rowPaddingLeft,
                    paddingRight: 16,
                    height: labelRowHeight,
                    opacity: sliderOpacity,
                  }}
                >
                  <span className="truncate text-[var(--player-text-secondary)]">Metronome</span>
                  <ControlValueReadout
                    kind="metronome"
                    label="Metronome"
                    displayValue={getExpandedDisplayValue('metronome', metronomeReadout)}
                    muted={isMetronomeMuted && sliderDragTooltip?.kind !== 'metronome'}
                    disabled={isRendering}
                    isDragging={sliderDragTooltip?.kind === 'metronome'}
                    isPulsing={expandedPulseKind === 'metronome'}
                    isEditing={sliderEditTooltip?.kind === 'metronome'}
                    editText={sliderEditTooltip?.text ?? ''}
                    onStartEdit={() => openSliderEdit?.('metronome', metronomeVolume, isRendering)}
                    onEditChange={handleInlineEditChange}
                    onCommitEdit={commitSliderEdit}
                    onCancelEdit={handleInlineEditCancel}
                  />
                </div>
              ) : null}
              <div
                className="flex items-center h-8"
                style={{
                  paddingLeft: rowPaddingLeft,
                  gap: rowGap,
                }}
              >
                <button
                  type="button"
                  onClick={handleMetronomeButtonClick}
                  onMouseEnter={(event) => openCollapsedHover('metronome', 'Metronome', metronomeReadout, isMetronomeMuted, event.currentTarget)}
                  onMouseLeave={() => closeCollapsedHover('metronome')}
                  onFocus={(event) => openCollapsedHover('metronome', 'Metronome', metronomeReadout, isMetronomeMuted, event.currentTarget)}
                  onBlur={() => closeCollapsedHover('metronome')}
                  disabled={isRendering}
                  data-active={isMetronomeMuted ? 'false' : 'true'}
                  className={`${iconButtonClass} ${fullyMinimized && isMetronomeMuted ? 'opacity-45' : ''}`}
                  title={fullyMinimized ? undefined : (isMetronomeMuted ? 'Unmute metronome' : 'Mute metronome')}
                  aria-label="Metronome"
                >
                  <Metronome size={20} />
                </button>

                <div
                  className="relative h-7 shrink-0 flex items-center"
                  style={{
                    width: sliderWidth,
                    maxWidth: 160,
                    opacity: sliderOpacity,
                    overflow: progress < 1 ? 'hidden' : 'visible',
                    pointerEvents: progress > 0.8 ? 'auto' : 'none',
                  }}
                >
                  <PlayerRangeSlider
                    min={0}
                    max={100}
                    step={1}
                    value={metronomeVolume}
                    percent={metronomePct}
                    disabled={isRendering}
                    isDragging={sliderDragTooltip?.kind === 'metronome'}
                    readOnly
                    onMouseDown={(event) => beginSliderDrag?.(event, {
                      kind: 'metronome',
                      value: metronomeVolume,
                      min: 0,
                      max: 100,
                      step: 1,
                      disabled: isRendering,
                    })}
                    onDoubleClick={() => openSliderEdit?.('metronome', metronomeVolume, isRendering)}
                    title="Metronome level (double-click for numeric input)"
                    className="w-40 h-5"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {/* 2. Practice Focus */}
          {practiceControlsEnabled ? (
            <div className="flex flex-col">
              {!fullyMinimized ? (
                <div
                  className="flex items-center justify-between gap-2 overflow-hidden text-xs font-medium"
                  style={{
                    paddingLeft: rowPaddingLeft,
                    paddingRight: 16,
                    height: labelRowHeight,
                    opacity: sliderOpacity,
                  }}
                >
                  <span className="truncate text-[var(--player-text-secondary)]">Practice Focus</span>
                  <ControlValueReadout
                    kind="focus"
                    label="Practice Focus"
                    displayValue={getExpandedDisplayValue('focus', focusReadout)}
                    disabled={focusControlDisabled}
                    isDragging={sliderDragTooltip?.kind === 'focus'}
                    isPulsing={expandedPulseKind === 'focus'}
                    isEditing={sliderEditTooltip?.kind === 'focus'}
                    editText={sliderEditTooltip?.text ?? ''}
                    onStartEdit={() => openSliderEdit?.('focus', practiceFocusControl, focusControlDisabled)}
                    onEditChange={handleInlineEditChange}
                    onCommitEdit={commitSliderEdit}
                    onCancelEdit={handleInlineEditCancel}
                  />
                </div>
              ) : null}
              <div
                className="flex items-center h-8"
                style={{
                  paddingLeft: rowPaddingLeft,
                  gap: rowGap,
                }}
              >
                <button
                  type="button"
                  onClick={handleFocusButtonClick}
                  onMouseEnter={(event) => openCollapsedHover('focus', 'Focus', focusReadout, false, event.currentTarget)}
                  onMouseLeave={() => closeCollapsedHover('focus')}
                  onFocus={(event) => openCollapsedHover('focus', 'Focus', focusReadout, false, event.currentTarget)}
                  onBlur={() => closeCollapsedHover('focus')}
                  disabled={focusControlDisabled}
                  data-active={isFocusActive ? 'true' : 'false'}
                  className={iconButtonClass}
                  title={fullyMinimized ? undefined : 'Cycle practice focus: stored dB → Solo → Omitted'}
                  aria-label="Practice focus"
                >
                  <FocusIcon size={20} />
                  {fullyMinimized ? <CollapsedActiveDot active={isFocusActive} /> : null}
                </button>

                <div
                  className="relative h-7 shrink-0 flex items-center"
                  style={{
                    width: sliderWidth,
                    maxWidth: 160,
                    opacity: sliderOpacity,
                    overflow: progress < 1 ? 'hidden' : 'visible',
                    pointerEvents: progress > 0.8 ? 'auto' : 'none',
                  }}
                >
                  <div className="relative w-40 h-7 flex items-center">
                    <PracticeFocusSlider
                      valueIndex={practiceFocusControl}
                      disabled={focusControlDisabled}
                      onChangeIndex={onSetPracticeFocusControl}
                      onDragIndexChange={onFocusDragTooltipChange}
                      onDoubleClick={(restoredIndex) => openSliderEdit?.('focus', restoredIndex ?? practiceFocusControl, focusControlDisabled)}
                      title="Practice focus (double-click for numeric input)"
                      className="w-40"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* 3. Transformed Pan Range */}
          {practiceControlsEnabled ? (
            <div className="flex flex-col">
              {!fullyMinimized ? (
                <div
                  className="flex items-center justify-between gap-2 overflow-hidden text-xs font-medium"
                  style={{
                    paddingLeft: rowPaddingLeft,
                    paddingRight: 16,
                    height: labelRowHeight,
                    opacity: sliderOpacity,
                  }}
                >
                  <span className="truncate text-[var(--player-text-secondary)]">Practice Pan</span>
                  <ControlValueReadout
                    kind="pan"
                    label="Practice Pan"
                    displayValue={getExpandedDisplayValue('pan', panReadout)}
                    muted={panControlDisabled}
                    disabled={panControlDisabled}
                    isDragging={sliderDragTooltip?.kind === 'pan'}
                    isPulsing={expandedPulseKind === 'pan'}
                    isEditing={sliderEditTooltip?.kind === 'pan'}
                    editText={sliderEditTooltip?.text ?? ''}
                    onStartEdit={() => openSliderEdit?.('pan', practicePanRange, panControlDisabled)}
                    onEditChange={handleInlineEditChange}
                    onCommitEdit={commitSliderEdit}
                    onCancelEdit={handleInlineEditCancel}
                  />
                </div>
              ) : null}
              <div
                className="flex items-center h-8"
                style={{
                  paddingLeft: rowPaddingLeft,
                  gap: rowGap,
                }}
              >
                <button
                  type="button"
                  onClick={handlePanButtonClick}
                  onMouseEnter={(event) => openCollapsedHover('pan', 'Pan', panReadout, panControlDisabled, event.currentTarget)}
                  onMouseLeave={() => closeCollapsedHover('pan')}
                  onFocus={(event) => openCollapsedHover('pan', 'Pan', panReadout, panControlDisabled, event.currentTarget)}
                  onBlur={() => closeCollapsedHover('pan')}
                  disabled={panControlDisabled || isRendering}
                  data-active={isPanActive ? 'true' : 'false'}
                  className={iconButtonClass}
                  title={fullyMinimized ? undefined : 'Jump transformed pan range to the farthest extreme'}
                  aria-label="Transformed pan range"
                >
                  <ChevronsLeftRightEllipsis size={20} />
                  {fullyMinimized ? <CollapsedActiveDot active={isPanActive} /> : null}
                </button>

                <div
                  className="relative h-7 shrink-0 flex items-center"
                  style={{
                    width: sliderWidth,
                    maxWidth: 160,
                    opacity: sliderOpacity,
                    overflow: progress < 1 ? 'hidden' : 'visible',
                    pointerEvents: progress > 0.8 && !panControlDisabled ? 'auto' : 'none',
                  }}
                >
                  <PlayerRangeSlider
                    min={0}
                    max={200}
                    step={1}
                    value={effectivePanRange}
                    percent={panPct}
                    secondaryDotPercent={panControlDisabled ? null : panFocusAxisPct}
                    disabled={panControlDisabled}
                    isDragging={sliderDragTooltip?.kind === 'pan'}
                    readOnly
                    onMouseDown={(event) => {
                      if (panControlDisabled) return;
                      beginSliderDrag?.(event, {
                        kind: 'pan',
                        value: practicePanRange,
                        min: 0,
                        max: 200,
                        step: 1,
                        disabled: false,
                      });
                    }}
                    onDoubleClick={() => openSliderEdit?.('pan', practicePanRange, panControlDisabled)}
                    title={panControlDisabled ? 'Transformed pan range disabled for Omitted/Solo focus' : 'Transformed pan range (double-click for numeric input)'}
                    className="w-40 h-5"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {/* 4. Playback Speed */}
          {speedControlsEnabled ? (
            <div className="flex flex-col">
              {!fullyMinimized ? (
                <div
                  className="flex items-center justify-between gap-2 overflow-hidden text-xs font-medium"
                  style={{
                    paddingLeft: rowPaddingLeft,
                    paddingRight: 16,
                    height: labelRowHeight,
                    opacity: sliderOpacity,
                  }}
                >
                  <span className="truncate text-[var(--player-text-secondary)]">Playback Speed</span>
                  <ControlValueReadout
                    kind="speed"
                    label="Playback Speed"
                    displayValue={getExpandedDisplayValue('speed', speedDisplay)}
                    disabled={isRendering}
                    isDragging={sliderDragTooltip?.kind === 'speed'}
                    isPulsing={expandedPulseKind === 'speed'}
                    isEditing={sliderEditTooltip?.kind === 'speed'}
                    editText={sliderEditTooltip?.text ?? ''}
                    onStartEdit={() => openSliderEdit?.('speed', playbackSpeed, isRendering)}
                    onEditChange={handleInlineEditChange}
                    onCommitEdit={commitSliderEdit}
                    onCancelEdit={handleInlineEditCancel}
                  />
                </div>
              ) : null}
              <div
                className="flex items-center h-8"
                style={{
                  paddingLeft: rowPaddingLeft,
                  gap: rowGap,
                }}
              >
                <div className="relative flex items-center justify-center shrink-0">
                  <button
                    type="button"
                    onClick={handleSpeedButtonClick}
                    onMouseEnter={(event) => openCollapsedHover('speed', 'Speed', speedDisplay, false, event.currentTarget)}
                    onMouseLeave={() => closeCollapsedHover('speed')}
                    onFocus={(event) => openCollapsedHover('speed', 'Speed', speedDisplay, false, event.currentTarget)}
                    onBlur={() => closeCollapsedHover('speed')}
                    disabled={isRendering}
                    data-active={isSpeedActive ? 'true' : 'false'}
                    className={iconButtonClass}
                    title={fullyMinimized ? undefined : `Playback speed: ${speedFormatted} (click for ${nextSpeedFormatted})`}
                    aria-label="Playback speed"
                  >
                    <Gauge size={20} />
                    {fullyMinimized ? <CollapsedActiveDot active={isSpeedActive} /> : null}
                  </button>
                </div>

                <div
                  className="relative h-7 shrink-0 flex items-center"
                  style={{
                    width: sliderWidth,
                    maxWidth: 160,
                    opacity: sliderOpacity,
                    overflow: progress < 1 ? 'hidden' : 'visible',
                    pointerEvents: progress > 0.8 ? 'auto' : 'none',
                  }}
                >
                  <PlayerRangeSlider
                    min={PLAYBACK_SPEED_DRAG_BOUNDS.MIN}
                    max={PLAYBACK_SPEED_DRAG_BOUNDS.MAX}
                    step={PLAYBACK_SPEED_DRAG_BOUNDS.STEP}
                    value={speedRangeValue}
                    percent={speedPct}
                    bipolar
                    disabled={isRendering}
                    isDragging={sliderDragTooltip?.kind === 'speed'}
                    readOnly
                    onMouseDown={(event) => beginSliderDrag?.(event, {
                      kind: 'speed',
                      value: speedRangeValue,
                      min: PLAYBACK_SPEED_DRAG_BOUNDS.MIN,
                      max: PLAYBACK_SPEED_DRAG_BOUNDS.MAX,
                      step: PLAYBACK_SPEED_DRAG_BOUNDS.STEP,
                      disabled: isRendering,
                    })}
                    onDoubleClick={() => openSliderEdit?.('speed', playbackSpeed, isRendering)}
                    title="Playback speed (double-click for numeric input)"
                    className="w-40 h-5"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {/* 5. Pitch Transpose - shown alongside playback speed when enabled */}
          {transposeControlsEnabled && speedControlsEnabled ? (
            <div className="flex flex-col">
              {!fullyMinimized ? (
                <div
                  className="flex items-center justify-between gap-2 overflow-hidden text-xs font-medium"
                  style={{
                    paddingLeft: rowPaddingLeft,
                    paddingRight: 16,
                    height: labelRowHeight,
                    opacity: sliderOpacity,
                  }}
                >
                  <span className="truncate text-[var(--player-text-secondary)]">Pitch Transpose</span>
                  <ControlValueReadout
                    kind="transpose"
                    label="Pitch Transpose"
                    displayValue={getExpandedDisplayValue('transpose', transposeFormatted)}
                    disabled={isRendering}
                    isDragging={sliderDragTooltip?.kind === 'transpose'}
                    isPulsing={expandedPulseKind === 'transpose'}
                    isEditing={sliderEditTooltip?.kind === 'transpose'}
                    editText={sliderEditTooltip?.text ?? ''}
                    onStartEdit={() => openSliderEdit?.('transpose', playbackTranspose, isRendering)}
                    onEditChange={handleInlineEditChange}
                    onCommitEdit={commitSliderEdit}
                    onCancelEdit={handleInlineEditCancel}
                  />
                </div>
              ) : null}
              <div
                className="flex items-center h-8"
                style={{
                  paddingLeft: rowPaddingLeft,
                  gap: rowGap,
                }}
              >
                <div className="relative flex items-center justify-center shrink-0">
                  <button
                    type="button"
                    onClick={handleTransposeButtonClick}
                    onMouseEnter={(event) => openCollapsedHover('transpose', 'Transpose', transposeFormatted, false, event.currentTarget)}
                    onMouseLeave={() => closeCollapsedHover('transpose')}
                    onFocus={(event) => openCollapsedHover('transpose', 'Transpose', transposeFormatted, false, event.currentTarget)}
                    onBlur={() => closeCollapsedHover('transpose')}
                    disabled={isRendering}
                    data-active={isTransposeActive ? 'true' : 'false'}
                    className={iconButtonClass}
                    title={fullyMinimized
                      ? undefined
                      : (isTransposeActive
                        ? `Pitch transpose: ${transposeFormatted}`
                        : `Pitch transpose: ${transposeFormatted} (click to restore ${formatPlaybackTranspose(lastPlaybackTranspose || 1)})`)}
                    aria-label="Pitch transpose"
                  >
                    <Music2 size={20} />
                    {fullyMinimized ? <CollapsedActiveDot active={isTransposeActive} /> : null}
                  </button>
                </div>

                <div
                  className="relative h-7 shrink-0 flex items-center"
                  style={{
                    width: sliderWidth,
                    maxWidth: 160,
                    opacity: sliderOpacity,
                    overflow: progress < 1 ? 'hidden' : 'visible',
                    pointerEvents: progress > 0.8 ? 'auto' : 'none',
                  }}
                >
                  <PlayerRangeSlider
                    min={PLAYBACK_TRANSPOSE_BOUNDS.MIN}
                    max={PLAYBACK_TRANSPOSE_BOUNDS.MAX}
                    step={PLAYBACK_TRANSPOSE_BOUNDS.STEP}
                    value={transposeRangeValue}
                    percent={transposePct}
                    bipolar
                    disabled={isRendering}
                    isDragging={sliderDragTooltip?.kind === 'transpose'}
                    readOnly
                    onMouseDown={(event) => beginSliderDrag?.(event, {
                      kind: 'transpose',
                      value: transposeRangeValue,
                      min: PLAYBACK_TRANSPOSE_BOUNDS.MIN,
                      max: PLAYBACK_TRANSPOSE_BOUNDS.MAX,
                      step: PLAYBACK_TRANSPOSE_BOUNDS.STEP,
                      disabled: isRendering,
                    })}
                    onDoubleClick={() => openSliderEdit?.('transpose', playbackTranspose, isRendering)}
                    title="Pitch transpose (double-click for numeric input)"
                    className="w-40 h-5"
                  />
                </div>
              </div>
            </div>
          ) : null}

        </div>
      </div>

      {/* Resize Handle on the LEFT edge of this right sidebar */}
      <div
        role="separator"
        aria-label="Resize controls sidebar"
        onMouseDown={startResize}
        onMouseEnter={() => setResizeHover(true)}
        onMouseLeave={() => setResizeHover(false)}
        className="absolute inset-y-0 z-30 cursor-col-resize"
        style={{ right: '100%', width: RESIZE_GAP_PX }}
      >
        <div
          className={`absolute inset-y-2 left-1/2 w-px -translate-x-1/2 rounded-full transition-colors ${
            isResizing
              ? 'bg-[var(--player-accent)]'
              : showResizeLine
                ? 'bg-[var(--player-border-strong)]'
                : 'bg-transparent'
          }`}
        />
      </div>

      {/* Portaled Left-Anchored Flyout for Collapsed 64px Icon Rail (immune to overflow-hidden clipping) */}
      {activeCollapsedFlyout && typeof document !== 'undefined' ? createPortal(
        <div
          className="player-theme fixed z-[80] pointer-events-none"
          data-player-theme={playerTheme}
          style={{
            top: activeCollapsedFlyout.top,
            right: activeCollapsedFlyout.right,
            transform: 'translateY(-50%)',
          }}
        >
          <div
            data-testid="collapsed-control-flyout"
            data-flyout-mode={activeCollapsedFlyout.mode}
            data-control-kind={activeCollapsedFlyout.kind}
            className={`player-menu flex items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs shadow-lg transition-all duration-200 ease-out ${
              activeCollapsedFlyout.mode === 'flash' ? 'player-menu-editing' : ''
            } ${
              activeCollapsedFlyout.fading ? 'opacity-0 translate-x-1' : 'opacity-100 translate-x-0'
            }`}
          >
            <span className="font-medium text-[var(--player-text-secondary)]">
              {activeCollapsedFlyout.label}
            </span>
            <span
              className={`font-semibold tabular-nums ${
                activeCollapsedFlyout.mode === 'flash'
                  ? 'text-[var(--player-accent-text)]'
                  : activeCollapsedFlyout.muted
                    ? 'text-[var(--player-text-muted)]'
                    : 'text-[var(--player-text-primary)]'
              }`}
            >
              {activeCollapsedFlyout.value}
            </span>
          </div>
        </div>,
        document.body
      ) : null}

      {isResizing && typeof document !== 'undefined' ? createPortal(
        <div className="player-theme fixed inset-0 z-[70] cursor-col-resize" data-player-theme={playerTheme} />,
        document.body
      ) : null}
    </div>
  );
}
