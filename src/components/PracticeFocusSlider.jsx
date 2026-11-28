import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX,
  ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX,
  ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX,
  ADVANCED_MIX_PRACTICE_FOCUS_NUMERIC_STEPS,
  ADVANCED_MIX_PRACTICE_FOCUS_STEPS,
  getAdvancedMixPracticeFocusStep,
} from '../utils/advancedMix';

// Locked geometry constants (in SVG user units at cy = 18, track height H = 5.6 -> ~4px uniform with PlayerRangeSlider)
const TRACK_H = 5.6;
const TRACK_H2 = 2.8;
const HANDLE_R = 10;
const STROKE_W = 2;
const STROKE_W2 = 1;
const REST_CAP_STROKE_W = 1.5;
const REST_CAP_STROKE_W2 = 0.75;
const REST_GAP = 2.5;
const CY = 18;
const VIEWBOX_H = 36;
const PAD_SVG = 10;
const TOUCH_LOCK_THRESHOLD_PX = 8;
const DX_SOCKET = Math.sqrt((HANDLE_R * HANDLE_R) - (TRACK_H2 * TRACK_H2));
const W_CENTER = 2 * DX_SOCKET;

const NUMERIC_MIN_DB = Math.min(...ADVANCED_MIX_PRACTICE_FOCUS_NUMERIC_STEPS);
const NUMERIC_MAX_DB = Math.max(...ADVANCED_MIX_PRACTICE_FOCUS_NUMERIC_STEPS);

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function formatFocusValueText(step) {
  if (step === 'omitted') return 'Omitted';
  if (step === 'solo') return 'Solo';
  const numeric = Number(step);
  if (!Number.isFinite(numeric) || numeric === 0) return '0 dB';
  return `${numeric > 0 ? '+' : ''}${numeric} dB`;
}

export function resolveFocusVisualState(valueIndex) {
  const safeIndex = clamp(
    Math.round(Number(valueIndex) || 0),
    ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX,
    ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX
  );
  const step = getAdvancedMixPracticeFocusStep(safeIndex);
  if (step === 'omitted') {
    return { safeIndex, step, state: 'MIN', continuousVal: -99 };
  }
  if (step === 'solo') {
    return { safeIndex, step, state: 'MAX', continuousVal: 99 };
  }
  const numeric = Number(step) || 0;
  if (Math.abs(numeric) < 1e-6) {
    return { safeIndex, step: 0, state: 'CENTER', continuousVal: 0 };
  }
  const maxAbsDb = Math.max(Math.abs(NUMERIC_MIN_DB), Math.abs(NUMERIC_MAX_DB)) || 15;
  const continuousVal = (numeric / maxAbsDb) * 99;
  return {
    safeIndex,
    step: numeric,
    state: continuousVal < 0 ? 'NEG' : 'POS',
    continuousVal,
  };
}

export function computeFocusGeometry(trackWidthPx, scale) {
  const safeScale = Math.max(0.4, Number(scale) || 0.7);
  const safeTrackWidthPx = Math.max(110, Number(trackWidthPx) || 160);
  const trackSpanSvg = safeTrackWidthPx / safeScale;
  const trackLeft = PAD_SVG;
  const trackRight = PAD_SVG + trackSpanSvg;
  const viewWidth = trackRight + PAD_SVG;
  // Center outer sockets so outer stroke edge (R + sw/2) sits flush inside [trackLeft, trackRight]
  const cxL = trackLeft + HANDLE_R + STROKE_W2;
  const cxR = trackRight - HANDLE_R - STROKE_W2;
  const cxM = (trackLeft + trackRight) / 2;
  const leftSegRight = cxL + DX_SOCKET - (REST_GAP / 2);
  const midLeft = cxL + DX_SOCKET + (REST_GAP / 2);
  const midRight = cxR - DX_SOCKET - (REST_GAP / 2);
  const rightSegLeft = cxR - DX_SOCKET + (REST_GAP / 2);
  // Align continuous handle travel ends directly with the unhovered rest bar ends
  const handleMinX = midLeft;
  const handleMaxX = midRight;

  return {
    trackLeft,
    trackRight,
    viewWidth,
    cxL,
    cxR,
    cxM,
    leftSegRight,
    midLeft,
    midRight,
    rightSegLeft,
    handleMinX,
    handleMaxX,
  };
}

function buildNearestNumericStepIndex(continuousVal) {
  const maxAbsDb = Math.max(Math.abs(NUMERIC_MIN_DB), Math.abs(NUMERIC_MAX_DB)) || 15;
  const targetDb = (continuousVal / 99) * maxAbsDb;
  const allowedIndices = [];
  ADVANCED_MIX_PRACTICE_FOCUS_STEPS.forEach((step, idx) => {
    if (typeof step !== 'number') return;
    if (continuousVal < 0 && step < 0) allowedIndices.push(idx);
    if (continuousVal > 0 && step > 0) allowedIndices.push(idx);
  });
  if (!allowedIndices.length) return ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX;
  let bestIndex = allowedIndices[0];
  let bestDistance = Math.abs(ADVANCED_MIX_PRACTICE_FOCUS_STEPS[bestIndex] - targetDb);
  for (let i = 1; i < allowedIndices.length; i += 1) {
    const idx = allowedIndices[i];
    const dist = Math.abs(ADVANCED_MIX_PRACTICE_FOCUS_STEPS[idx] - targetDb);
    if (dist < bestDistance) {
      bestIndex = idx;
      bestDistance = dist;
    }
  }
  return bestIndex;
}

export function PracticeFocusSlider({
  valueIndex = ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX,
  disabled = false,
  touch = false,
  onChangeIndex,
  onDragIndexChange,
  onDragStateChange,
  onDoubleClick,
  ariaLabel = 'Practice focus slider',
  inputAriaLabel,
  title = 'Practice focus',
  className = 'w-full',
}) {
  const containerRef = useRef(null);
  const svgRef = useRef(null);
  const draggingRef = useRef(false);
  const dragPointerIdRef = useRef(null);
  const dragPointerTypeRef = useRef('mouse');
  const touchGestureRef = useRef(null);
  const touchCleanupRef = useRef(null);
  const lastTouchTimeRef = useRef(0);
  const lastMoveEventRef = useRef(null);
  const movedDuringDragRef = useRef(false);
  const startClientXRef = useRef(0);
  const lastTapInitialIndexRef = useRef(null);
  const prevDraggingRef = useRef(false);
  const pointerFocusingRef = useRef(false);
  const pointerFocusedRef = useRef(false);
  const rawShadowId = useId();
  const shadowFilterId = useMemo(
    () => `player-focus-shadow-${rawShadowId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [rawShadowId]
  );

  const scale = touch ? 0.74 : 0.72;
  const fallbackWidthPx = touch ? 260 : 160;
  const [measuredWidthPx, setMeasuredWidthPx] = useState(fallbackWidthPx);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [focusVisible, setFocusVisible] = useState(false);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;
    const measure = () => {
      const nextWidth = node.getBoundingClientRect().width;
      if (Number.isFinite(nextWidth) && nextWidth > 0) {
        setMeasuredWidthPx(nextWidth);
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(node);
      return () => ro.disconnect();
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    return undefined;
  }, []);

  const geometry = useMemo(
    () => computeFocusGeometry(measuredWidthPx, scale),
    [measuredWidthPx, scale]
  );
  const visual = useMemo(() => resolveFocusVisualState(valueIndex), [valueIndex]);

  const toSvgX = useCallback((clientX) => {
    const svg = svgRef.current;
    if (!svg) return geometry.cxM;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return geometry.cxM;
    return ((clientX - rect.left) / rect.width) * geometry.viewWidth;
  }, [geometry.cxM, geometry.viewWidth]);

  const resolveClickIndex = useCallback((svgX) => {
    if (svgX <= geometry.leftSegRight + (REST_GAP / 2)) {
      return ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX;
    }
    if (svgX >= geometry.rightSegLeft - (REST_GAP / 2)) {
      return ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX;
    }
    if (Math.abs(svgX - geometry.cxM) <= Math.max(5, W_CENTER / 2)) {
      return ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX;
    }
    if (svgX < geometry.cxM) {
      const halfSpan = Math.max(1, geometry.cxM - geometry.handleMinX);
      const val = -clamp(((geometry.cxM - svgX) / halfSpan) * 99, 1, 99);
      return buildNearestNumericStepIndex(val);
    }
    const halfSpan = Math.max(1, geometry.handleMaxX - geometry.cxM);
    const val = clamp(((svgX - geometry.cxM) / halfSpan) * 99, 1, 99);
    return buildNearestNumericStepIndex(val);
  }, [geometry]);

  const resolveDragIndex = useCallback((svgX) => {
    if (svgX <= geometry.cxL + 4) {
      return ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX;
    }
    if (svgX >= geometry.cxR - 4) {
      return ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX;
    }
    if (Math.abs(svgX - geometry.cxM) <= 5) {
      return ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX;
    }
    if (svgX < geometry.cxM) {
      const halfSpan = Math.max(1, geometry.cxM - geometry.handleMinX);
      const val = -clamp(((geometry.cxM - svgX) / halfSpan) * 99, 1, 99);
      return buildNearestNumericStepIndex(val);
    }
    const halfSpan = Math.max(1, geometry.handleMaxX - geometry.cxM);
    const val = clamp(((svgX - geometry.cxM) / halfSpan) * 99, 1, 99);
    return buildNearestNumericStepIndex(val);
  }, [geometry]);

  const emitChange = useCallback((nextIndex, notifyDrag = true) => {
    const safeNext = clamp(
      Math.round(Number(nextIndex) || 0),
      ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX,
      ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX
    );
    onChangeIndex?.(safeNext);
    if (notifyDrag) {
      onDragIndexChange?.(safeNext);
    }
  }, [onChangeIndex, onDragIndexChange]);

  const detachTouchGestureListeners = useCallback(() => {
    if (touchCleanupRef.current) {
      touchCleanupRef.current();
      touchCleanupRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    detachTouchGestureListeners();
  }, [detachTouchGestureListeners]);

  const applyPointerMove = useCallback((event) => {
    if (disabled || !draggingRef.current) return;
    const nativeEvent = event.nativeEvent || event;
    if (lastMoveEventRef.current === nativeEvent) return;
    if (
      event.pointerId != null
      && dragPointerIdRef.current !== 'mouse'
      && dragPointerIdRef.current != null
      && event.pointerId !== dragPointerIdRef.current
    ) {
      return;
    }
    lastMoveEventRef.current = nativeEvent;
    if (Math.abs(event.clientX - startClientXRef.current) >= 2) {
      movedDuringDragRef.current = true;
      if (lastTapInitialIndexRef.current) {
        lastTapInitialIndexRef.current.moved = true;
      }
    }
    const svgX = toSvgX(event.clientX);
    const nextIdx = movedDuringDragRef.current
      ? resolveDragIndex(svgX)
      : resolveClickIndex(svgX);
    emitChange(nextIdx, true);
  }, [disabled, emitChange, resolveClickIndex, resolveDragIndex, toSvgX]);

  const finishDrag = useCallback((event) => {
    if (!draggingRef.current) return;
    if (
      event?.pointerId != null
      && dragPointerIdRef.current !== 'mouse'
      && dragPointerIdRef.current != null
      && event.pointerId !== dragPointerIdRef.current
    ) {
      return;
    }
    if (event?.pointerId != null) {
      try {
        containerRef.current?.releasePointerCapture?.(event.pointerId);
      } catch {
        // ignore
      }
    }
    const wasTouch = dragPointerTypeRef.current === 'touch' || event?.pointerType === 'touch';
    draggingRef.current = false;
    dragPointerIdRef.current = null;
    dragPointerTypeRef.current = 'mouse';
    setDragging(false);
    onDragIndexChange?.(null);
    if (wasTouch) {
      lastTouchTimeRef.current = Date.now();
      setHovered(false);
      return;
    }
    const node = containerRef.current;
    if (node && event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const pad = Math.round(PAD_SVG * scale * 100) / 100;
        const inside = (
          event.clientX >= rect.left - pad
          && event.clientX <= rect.right + pad
          && event.clientY >= rect.top
          && event.clientY <= rect.bottom
        );
        if (!inside) {
          setHovered(false);
        }
      }
    }
  }, [onDragIndexChange, scale]);

  const handlePointerDown = (event) => {
    if (disabled) return;
    const pointerType = event.pointerType || 'mouse';
    if (event.button !== undefined && event.button !== 0 && pointerType === 'mouse') return;
    if (event.detail > 1 && pointerType !== 'touch') return;

    if (pointerType === 'touch') {
      // Mobile directional lock: holding does nothing; vertical drag scrolls;
      // horizontal drag locks and scrubs; stationary tap sets value on release.
      lastTouchTimeRef.current = Date.now();
      detachTouchGestureListeners();
      const pointerId = event.pointerId ?? 'touch';
      const gesture = {
        pointerId,
        startX: event.clientX,
        startY: event.clientY,
        mode: 'pending',
      };
      touchGestureRef.current = gesture;

      const lockHorizontal = (clientX, rawPointerId) => {
        gesture.mode = 'horizontal';
        draggingRef.current = true;
        dragPointerIdRef.current = pointerId;
        dragPointerTypeRef.current = 'touch';
        movedDuringDragRef.current = true;
        startClientXRef.current = gesture.startX;
        setDragging(true);
        if (rawPointerId != null) {
          try {
            containerRef.current?.setPointerCapture?.(rawPointerId);
          } catch {
            // ignore
          }
        }
        emitChange(resolveDragIndex(toSvgX(clientX)), true);
      };

      const onTouchPointerMove = (moveEvent) => {
        if (touchGestureRef.current !== gesture) return;
        if (moveEvent.pointerId != null && gesture.pointerId !== 'touch' && moveEvent.pointerId !== gesture.pointerId) {
          return;
        }
        if (gesture.mode === 'vertical') return;
        const dx = Math.abs(moveEvent.clientX - gesture.startX);
        const dy = Math.abs(moveEvent.clientY - gesture.startY);
        if (gesture.mode === 'pending') {
          if (dy >= TOUCH_LOCK_THRESHOLD_PX && dy > dx) {
            gesture.mode = 'vertical';
            touchGestureRef.current = null;
            detachTouchGestureListeners();
            return;
          }
          if (dx >= TOUCH_LOCK_THRESHOLD_PX && dx >= dy) {
            lockHorizontal(moveEvent.clientX, moveEvent.pointerId);
          }
          return;
        }
        if (gesture.mode === 'horizontal') {
          applyPointerMove(moveEvent);
        }
      };

      const onTouchMoveLock = (touchEvent) => {
        if (touchGestureRef.current !== gesture) return;
        if (gesture.mode === 'horizontal') {
          if (touchEvent.cancelable) touchEvent.preventDefault();
          return;
        }
        if (gesture.mode === 'pending' && touchEvent.touches && touchEvent.touches.length > 0) {
          const pt = touchEvent.touches[0];
          const dx = Math.abs(pt.clientX - gesture.startX);
          const dy = Math.abs(pt.clientY - gesture.startY);
          if (dy >= TOUCH_LOCK_THRESHOLD_PX && dy > dx) {
            gesture.mode = 'vertical';
            touchGestureRef.current = null;
            detachTouchGestureListeners();
          } else if (dx >= TOUCH_LOCK_THRESHOLD_PX && dx >= dy) {
            if (touchEvent.cancelable) touchEvent.preventDefault();
            lockHorizontal(pt.clientX, gesture.pointerId !== 'touch' ? gesture.pointerId : null);
          }
        }
      };

      const onTouchPointerUp = (upEvent) => {
        if (touchGestureRef.current !== gesture) return;
        if (upEvent.pointerId != null && gesture.pointerId !== 'touch' && upEvent.pointerId !== gesture.pointerId) {
          return;
        }
        const prevMode = gesture.mode;
        touchGestureRef.current = null;
        detachTouchGestureListeners();
        lastTouchTimeRef.current = Date.now();
        if (prevMode === 'pending') {
          const tapX = Number.isFinite(upEvent.clientX) ? upEvent.clientX : gesture.startX;
          emitChange(resolveClickIndex(toSvgX(tapX)), false);
          setFocusVisible(false);
          setHovered(false);
        } else if (prevMode === 'horizontal') {
          setFocusVisible(false);
          finishDrag(upEvent);
        }
      };

      const onTouchPointerCancel = (cancelEvent) => {
        if (touchGestureRef.current !== gesture) return;
        if (cancelEvent.pointerId != null && gesture.pointerId !== 'touch' && cancelEvent.pointerId !== gesture.pointerId) {
          return;
        }
        const prevMode = gesture.mode;
        touchGestureRef.current = null;
        detachTouchGestureListeners();
        lastTouchTimeRef.current = Date.now();
        if (prevMode === 'horizontal') {
          finishDrag(cancelEvent);
        } else {
          setHovered(false);
        }
      };

      if (typeof window !== 'undefined') {
        window.addEventListener('pointermove', onTouchPointerMove);
        window.addEventListener('touchmove', onTouchMoveLock, { passive: false });
        window.addEventListener('pointerup', onTouchPointerUp);
        window.addEventListener('pointercancel', onTouchPointerCancel);
        touchCleanupRef.current = () => {
          window.removeEventListener('pointermove', onTouchPointerMove);
          window.removeEventListener('touchmove', onTouchMoveLock);
          window.removeEventListener('pointerup', onTouchPointerUp);
          window.removeEventListener('pointercancel', onTouchPointerCancel);
        };
      }
      return;
    }

    event.preventDefault();
    pointerFocusingRef.current = true;
    pointerFocusedRef.current = true;
    setFocusVisible(false);
    containerRef.current?.focus({ preventScroll: true });
    pointerFocusingRef.current = false;
    draggingRef.current = true;
    dragPointerIdRef.current = event.pointerId ?? 'mouse';
    dragPointerTypeRef.current = pointerType;
    movedDuringDragRef.current = false;
    startClientXRef.current = event.clientX;
    lastTapInitialIndexRef.current = {
      index: visual.safeIndex,
      moved: false,
      timestamp: Date.now(),
    };
    setDragging(true);
    try {
      containerRef.current?.setPointerCapture?.(event.pointerId);
    } catch {
      // ignore capture failure on synthetic test events
    }
    const svgX = toSvgX(event.clientX);
    emitChange(resolveClickIndex(svgX), true);
  };

  useEffect(() => {
    if (prevDraggingRef.current === dragging) return;
    prevDraggingRef.current = dragging;
    onDragStateChange?.(dragging);
  }, [dragging, onDragStateChange]);

  useEffect(() => {
    if (!dragging || typeof window === 'undefined') return undefined;
    const handleGlobalMove = (event) => applyPointerMove(event);
    const handleGlobalUp = (event) => finishDrag(event);
    const handleTouchMoveLock = (event) => {
      if (draggingRef.current && event.cancelable) {
        event.preventDefault();
      }
    };
    const handleWindowBlur = () => {
      finishDrag();
      setHovered(false);
      setFocusVisible(false);
    };
    window.addEventListener('pointermove', handleGlobalMove);
    window.addEventListener('touchmove', handleTouchMoveLock, { passive: false });
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('pointercancel', handleGlobalUp);
    window.addEventListener('mouseup', handleGlobalUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('pointermove', handleGlobalMove);
      window.removeEventListener('touchmove', handleTouchMoveLock);
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('pointercancel', handleGlobalUp);
      window.removeEventListener('mouseup', handleGlobalUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [applyPointerMove, dragging, finishDrag]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    const clearTransientHover = () => {
      setHovered(false);
      setFocusVisible(false);
    };
    const handleVisibilityChange = () => {
      if (document.hidden) clearTransientHover();
    };
    const handleWindowFocus = () => {
      const node = containerRef.current;
      if (!node) return;
      let stillHovered = false;
      try {
        stillHovered = Boolean(node.matches?.(':hover'));
      } catch {
        stillHovered = false;
      }
      if (!stillHovered) {
        setHovered(false);
      }
    };
    window.addEventListener('blur', clearTransientHover);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('blur', clearTransientHover);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!hovered || dragging || typeof window === 'undefined') return undefined;
    const handlePointerMoveOutside = (event) => {
      const node = containerRef.current;
      if (!node) return;
      const targetInside = event.target instanceof Node && node.contains(event.target);
      if (!targetInside) {
        setHovered(false);
      }
    };
    window.addEventListener('pointermove', handlePointerMoveOutside, { capture: true, passive: true });
    window.addEventListener('mousemove', handlePointerMoveOutside, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMoveOutside, { capture: true });
      window.removeEventListener('mousemove', handlePointerMoveOutside, { capture: true });
    };
  }, [hovered, dragging]);

  const handleKeyDown = (event) => {
    if (disabled) return;
    const stepSize = event.shiftKey ? 3 : 1;
    let nextIndex = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      nextIndex = Math.max(ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX, visual.safeIndex - stepSize);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      nextIndex = Math.min(ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX, visual.safeIndex + stepSize);
    } else if (event.key === 'Home') {
      nextIndex = ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX;
    } else if (event.key === 'End') {
      nextIndex = ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX;
    } else if (event.key === '0') {
      nextIndex = ADVANCED_MIX_PRACTICE_FOCUS_DEFAULT_INDEX;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      emitChange(nextIndex, false);
    }
  };

  const isHoverLayerVisible = !disabled && (hovered || dragging || focusVisible);
  const svgHeightPx = Math.round(VIEWBOX_H * scale * 100) / 100;
  const padPx = Math.round(PAD_SVG * scale * 100) / 100;
  const transitionStyle = 'opacity 150ms cubic-bezier(0.2, 0.8, 0.2, 1)';

  // Rest geometry calculations
  const yTop = CY - TRACK_H2;
  const yBot = CY + TRACK_H2;
  const leftTipX = geometry.trackLeft + TRACK_H2;
  const rightTipX = geometry.trackRight - TRACK_H2;
  const leftCapPath = `M ${geometry.leftSegRight} ${yTop} L ${leftTipX} ${yTop} A ${TRACK_H2} ${TRACK_H2} 0 0 0 ${leftTipX} ${yBot} L ${geometry.leftSegRight} ${yBot} Z`;
  const rightCapPath = `M ${geometry.rightSegLeft} ${yTop} L ${rightTipX} ${yTop} A ${TRACK_H2} ${TRACK_H2} 0 0 1 ${rightTipX} ${yBot} L ${geometry.rightSegLeft} ${yBot} Z`;

  // Special MIN/MAX inset cap paths (inset by half cap stroke on all 4 sides, crisp gold outline + white core)
  const insetYTop = CY - (TRACK_H2 - REST_CAP_STROKE_W2);
  const insetYBot = CY + (TRACK_H2 - REST_CAP_STROKE_W2);
  const insetArcR = TRACK_H2 - REST_CAP_STROKE_W2;
  const leftActiveCapPath = `M ${geometry.leftSegRight - REST_CAP_STROKE_W2} ${insetYTop} L ${leftTipX} ${insetYTop} A ${insetArcR} ${insetArcR} 0 0 0 ${leftTipX} ${insetYBot} L ${geometry.leftSegRight - REST_CAP_STROKE_W2} ${insetYBot} Z`;
  const rightActiveCapPath = `M ${geometry.rightSegLeft + REST_CAP_STROKE_W2} ${insetYTop} L ${rightTipX} ${insetYTop} A ${insetArcR} ${insetArcR} 0 0 1 ${rightTipX} ${insetYBot} L ${geometry.rightSegLeft + REST_CAP_STROKE_W2} ${insetYBot} Z`;

  // Continuous rest fill rect
  let restFillRect = null;
  if (visual.state === 'NEG' || visual.state === 'POS') {
    const midHalfSpan = Math.max(1.5, (geometry.midRight - geometry.midLeft) / 2);
    const fillW = Math.max(1.5, (Math.abs(visual.continuousVal) / 99) * midHalfSpan);
    const fillX = visual.continuousVal < 0 ? geometry.cxM - fillW : geometry.cxM;
    restFillRect = { x: fillX, width: fillW };
  }

  // Hover handle X & gold fill rect
  let hoverHandleX = geometry.cxM;
  let hoverGoldRect = null;
  if (visual.state === 'MIN') {
    hoverHandleX = geometry.cxL;
  } else if (visual.state === 'MAX') {
    hoverHandleX = geometry.cxR;
  } else if (visual.state === 'NEG' || visual.state === 'POS') {
    const hoverHalfSpan = Math.max(1, (geometry.handleMaxX - geometry.handleMinX) / 2);
    hoverHandleX = geometry.cxM + ((visual.continuousVal / 99) * hoverHalfSpan);
    hoverGoldRect = {
      x: Math.min(geometry.cxM, hoverHandleX),
      width: Math.abs(hoverHandleX - geometry.cxM),
    };
  }

  const isEdgeState = visual.state === 'MIN' || visual.state === 'MAX';

  return (
    <div
      ref={containerRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-valuemin={ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX}
      aria-valuemax={ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX}
      aria-valuenow={visual.safeIndex}
      aria-valuetext={formatFocusValueText(visual.step)}
      aria-disabled={disabled ? 'true' : undefined}
      title={title}
      data-focus-state={visual.state}
      data-hovered={isHoverLayerVisible ? 'true' : 'false'}
      onMouseEnter={() => {
        if (disabled) return;
        if (touch && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(hover: hover)').matches) {
          return;
        }
        if (Date.now() - lastTouchTimeRef.current > 500) setHovered(true);
      }}
      onMouseMove={() => {
        if (disabled || hovered) return;
        if (touch && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(hover: hover)').matches) {
          return;
        }
        if (Date.now() - lastTouchTimeRef.current > 500) setHovered(true);
      }}
      onMouseLeave={() => setHovered(false)}
      onPointerLeave={() => setHovered(false)}
      onPointerDown={handlePointerDown}
      onPointerMove={applyPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onFocus={() => {
        if (disabled || pointerFocusingRef.current || pointerFocusedRef.current) return;
        if (Date.now() - lastTouchTimeRef.current < 600) return;
        setFocusVisible(true);
      }}
      onBlur={() => {
        setFocusVisible(false);
        if (typeof document === 'undefined' || document.activeElement !== containerRef.current) {
          pointerFocusedRef.current = false;
        }
      }}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => {
        if (disabled) return;
        const tap = lastTapInitialIndexRef.current;
        lastTapInitialIndexRef.current = null;
        if (tap && !tap.moved && (Date.now() - tap.timestamp) < 550 && tap.index !== visual.safeIndex) {
          onChangeIndex?.(tap.index);
          onDoubleClick?.(tap.index);
          return;
        }
        onDoubleClick?.();
      }}
      className={`relative flex items-center select-none overflow-visible focus:outline-none ${
        touch ? 'touch-pan-y' : 'touch-none'
      } ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
      style={{
        height: touch ? Math.max(svgHeightPx, 36) : svgHeightPx,
        touchAction: touch ? 'pan-y' : 'none',
      }}
    >
      {inputAriaLabel ? (
        <input
          type="range"
          min={ADVANCED_MIX_PRACTICE_FOCUS_MIN_INDEX}
          max={ADVANCED_MIX_PRACTICE_FOCUS_MAX_INDEX}
          step={1}
          value={visual.safeIndex}
          disabled={disabled}
          onChange={(e) => emitChange(Number(e.target.value), false)}
          aria-label={inputAriaLabel}
          className="sr-only"
          tabIndex={-1}
        />
      ) : null}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${geometry.viewWidth} ${VIEWBOX_H}`}
        shapeRendering="geometricPrecision"
        className={`block overflow-visible ${touch ? 'touch-pan-y' : 'touch-none'}`}
        style={{
          position: 'relative',
          left: -padPx,
          width: `calc(100% + ${padPx * 2}px)`,
          height: svgHeightPx,
          flexShrink: 0,
          touchAction: touch ? 'pan-y' : 'none',
        }}
      >
        <defs>
          <filter id={shadowFilterId} x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.6" floodColor="#000000" floodOpacity="0.6" />
          </filter>
        </defs>

        {/* REST LAYER (cross-fades smoothly over 150ms) */}
        <g
          data-layer="rest"
          style={{
            opacity: isHoverLayerVisible ? 0 : 1,
            transition: transitionStyle,
            pointerEvents: 'none',
          }}
        >
          {/* Three unfilled base segments separated by exact 2.5px host background gaps */}
          <path d={leftCapPath} fill="var(--player-focus-track)" />
          <rect
            x={geometry.midLeft}
            y={yTop}
            width={Math.max(0, geometry.midRight - geometry.midLeft)}
            height={TRACK_H}
            fill="var(--player-focus-track)"
          />
          <path d={rightCapPath} fill="var(--player-focus-track)" />

          {/* Rest progress fill for continuous range */}
          {restFillRect ? (
            <rect
              x={restFillRect.x}
              y={yTop}
              width={restFillRect.width}
              height={TRACK_H}
              fill="var(--player-focus-fill-rest)"
            />
          ) : null}

          {/* Special MIN outer cap (white interior + gold outline) */}
          {visual.state === 'MIN' ? (
            <path
              d={leftActiveCapPath}
              fill="var(--player-focus-fill-rest)"
              stroke="var(--player-focus-accent)"
              strokeWidth={REST_CAP_STROKE_W}
              strokeLinejoin="miter"
            />
          ) : null}

          {/* Special MAX outer cap */}
          {visual.state === 'MAX' ? (
            <path
              d={rightActiveCapPath}
              fill="var(--player-focus-fill-rest)"
              stroke="var(--player-focus-accent)"
              strokeWidth={REST_CAP_STROKE_W}
              strokeLinejoin="miter"
            />
          ) : null}

          {/* Center detent tick matching other bipolar sliders (3px × 12px white pip when neutral, subtle 1.5px × 10px tick otherwise) */}
          {visual.state === 'CENTER' ? (
            <rect
              x={geometry.cxM - ((3 / scale) / 2)}
              y={CY - ((12 / scale) / 2)}
              width={3 / scale}
              height={12 / scale}
              rx={(3 / scale) / 2}
              ry={(3 / scale) / 2}
              fill="var(--player-focus-fill-rest)"
            />
          ) : (
            <rect
              x={geometry.cxM - ((1.5 / scale) / 2)}
              y={CY - ((10 / scale) / 2)}
              width={1.5 / scale}
              height={10 / scale}
              rx={(1.5 / scale) / 2}
              ry={(1.5 / scale) / 2}
              fill="rgba(255, 255, 255, 0.45)"
            />
          )}
        </g>

        {/* HOVER / DRAG LAYER (strict bottom-to-top Z-order) */}
        <g
          data-layer="hover"
          style={{
            opacity: isHoverLayerVisible ? 1 : 0,
            transition: transitionStyle,
            pointerEvents: 'none',
          }}
        >
          {/* 1. Continuous track base spanning [cxL, cxR] */}
          <rect
            x={geometry.cxL}
            y={yTop}
            width={Math.max(0, geometry.cxR - geometry.cxL)}
            height={TRACK_H}
            fill="var(--player-focus-track)"
          />

          {/* 2. Active gold progress line (ONLY in NEG / POS continuous range) */}
          {hoverGoldRect ? (
            <rect
              x={hoverGoldRect.x}
              y={yTop}
              width={hoverGoldRect.width}
              height={TRACK_H}
              fill="var(--player-focus-accent)"
            />
          ) : null}

          {/* 2.5. Center detent tick (stays visible on hover to match bipolar sliders; sits beneath active handle at CENTER) */}
          <rect
            data-hover-center-tick="true"
            x={geometry.cxM - ((1.5 / scale) / 2)}
            y={CY - ((10 / scale) / 2)}
            width={1.5 / scale}
            height={10 / scale}
            rx={(1.5 / scale) / 2}
            ry={(1.5 / scale) / 2}
            fill="rgba(255, 255, 255, 0.45)"
          />

          {/* 3. Left & right circular socket outlines (never at cxM, omit active MIN/MAX side) */}
          {visual.state !== 'MIN' ? (
            <circle
              cx={geometry.cxL}
              cy={CY}
              r={HANDLE_R}
              fill="var(--player-focus-surface)"
              stroke="var(--player-focus-socket-stroke)"
              strokeWidth={STROKE_W}
            />
          ) : null}
          {visual.state !== 'MAX' ? (
            <circle
              cx={geometry.cxR}
              cy={CY}
              r={HANDLE_R}
              fill="var(--player-focus-surface)"
              stroke="var(--player-focus-socket-stroke)"
              strokeWidth={STROKE_W}
            />
          ) : null}

          {/* 4. Active circular handle */}
          <circle
            cx={hoverHandleX}
            cy={CY}
            r={HANDLE_R}
            fill="var(--player-focus-fill-rest)"
            stroke={isEdgeState ? 'var(--player-focus-accent)' : 'none'}
            strokeWidth={isEdgeState ? STROKE_W : 0}
            filter={isEdgeState ? undefined : `url(#${shadowFilterId})`}
          />
        </g>
      </svg>
    </div>
  );
}

export default PracticeFocusSlider;
