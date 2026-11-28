import { useCallback, useEffect, useRef, useState } from 'react';

const TOUCH_LOCK_THRESHOLD_PX = 8;

function clamp(val, low, high) {
  return Math.max(low, Math.min(high, val));
}

function getStepDecimals(step) {
  const str = String(step ?? '');
  if (!str.includes('.')) return 0;
  return str.split('.')[1].length;
}

export function PlayerRangeSlider({
  min = 0,
  max = 100,
  step = 1,
  value = 0,
  percent,
  bipolar = false,
  showCenterTick = false,
  secondaryDotPercent = null,
  touch = false,
  disabled = false,
  isDragging = false,
  readOnly = false,
  onChange,
  onMouseDown,
  onDoubleClick,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onDragStateChange,
  ariaLabel,
  title,
  className = 'w-full h-5',
}) {
  const rootRef = useRef(null);
  const gestureRef = useRef(null);
  const cleanupRef = useRef(null);
  const prevActiveDragRef = useRef(false);
  const [pointerDragging, setPointerDragging] = useState(false);

  const numericMin = Number(min);
  const numericMax = Number(max);
  const numericVal = Number(value);
  const span = numericMax - numericMin;

  const detachGestureListeners = useCallback(() => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    detachGestureListeners();
  }, [detachGestureListeners]);

  useEffect(() => {
    if (!pointerDragging || typeof window === 'undefined' || touch) return undefined;
    const clearDrag = () => setPointerDragging(false);
    window.addEventListener('pointerup', clearDrag);
    window.addEventListener('pointercancel', clearDrag);
    window.addEventListener('mouseup', clearDrag);
    return () => {
      window.removeEventListener('pointerup', clearDrag);
      window.removeEventListener('pointercancel', clearDrag);
      window.removeEventListener('mouseup', clearDrag);
    };
  }, [pointerDragging, touch]);

  const computeValueFromClientX = useCallback((clientX) => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || !Number.isFinite(span) || span <= 0) {
      return numericVal;
    }
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    const raw = numericMin + (ratio * span);
    const numericStep = Number(step);
    const snapped = Number.isFinite(numericStep) && numericStep > 0
      ? numericMin + (Math.round((raw - numericMin) / numericStep) * numericStep)
      : raw;
    const decimals = getStepDecimals(step);
    return clamp(Number(snapped.toFixed(decimals)), numericMin, numericMax);
  }, [numericMax, numericMin, numericVal, span, step]);

  const emitSyntheticChange = useCallback((nextVal) => {
    if (!onChange) return;
    const strVal = String(nextVal);
    onChange({
      target: { value: strVal },
      currentTarget: { value: strVal },
    });
  }, [onChange]);

  const handleTouchRootPointerDown = (event) => {
    if (!touch || readOnly || disabled) return;
    const pointerType = event.pointerType || 'mouse';
    if (event.button !== undefined && event.button !== 0 && pointerType === 'mouse') return;

    detachGestureListeners();

    if (pointerType === 'touch') {
      // Mobile directional lock: holding does nothing; vertical drag scrolls;
      // horizontal drag locks and scrubs; stationary tap sets value on release.
      const pointerId = event.pointerId ?? 'touch';
      const gesture = {
        pointerId,
        startX: event.clientX,
        startY: event.clientY,
        mode: 'pending',
      };
      gestureRef.current = gesture;

      const lockHorizontal = (clientX, rawPointerId, rawEvent) => {
        gesture.mode = 'horizontal';
        setPointerDragging(true);
        onPointerDown?.(rawEvent);
        if (rawPointerId != null) {
          try {
            rootRef.current?.setPointerCapture?.(rawPointerId);
          } catch {
            // ignore
          }
        }
        emitSyntheticChange(computeValueFromClientX(clientX));
      };

      const handleMove = (moveEvent) => {
        if (gestureRef.current !== gesture) return;
        if (moveEvent.pointerId != null && gesture.pointerId !== 'touch' && moveEvent.pointerId !== gesture.pointerId) {
          return;
        }
        if (gesture.mode === 'vertical') return;
        const dx = Math.abs(moveEvent.clientX - gesture.startX);
        const dy = Math.abs(moveEvent.clientY - gesture.startY);
        if (gesture.mode === 'pending') {
          if (dy >= TOUCH_LOCK_THRESHOLD_PX && dy > dx) {
            gesture.mode = 'vertical';
            gestureRef.current = null;
            detachGestureListeners();
            return;
          }
          if (dx >= TOUCH_LOCK_THRESHOLD_PX && dx >= dy) {
            lockHorizontal(moveEvent.clientX, moveEvent.pointerId, moveEvent);
          }
          return;
        }
        if (gesture.mode === 'horizontal') {
          emitSyntheticChange(computeValueFromClientX(moveEvent.clientX));
        }
      };

      const handleTouchMoveLock = (touchEvent) => {
        if (gestureRef.current !== gesture) return;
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
            gestureRef.current = null;
            detachGestureListeners();
          } else if (dx >= TOUCH_LOCK_THRESHOLD_PX && dx >= dy) {
            if (touchEvent.cancelable) touchEvent.preventDefault();
            lockHorizontal(pt.clientX, gesture.pointerId !== 'touch' ? gesture.pointerId : null, touchEvent);
          }
        }
      };

      const handleUp = (upEvent) => {
        if (gestureRef.current !== gesture) return;
        if (upEvent.pointerId != null && gesture.pointerId !== 'touch' && upEvent.pointerId !== gesture.pointerId) {
          return;
        }
        const prevMode = gesture.mode;
        gestureRef.current = null;
        detachGestureListeners();
        if (upEvent.pointerId != null) {
          try {
            rootRef.current?.releasePointerCapture?.(upEvent.pointerId);
          } catch {
            // ignore
          }
        }
        if (prevMode === 'pending') {
          const tapX = Number.isFinite(upEvent.clientX) ? upEvent.clientX : gesture.startX;
          onPointerDown?.(upEvent);
          emitSyntheticChange(computeValueFromClientX(tapX));
          onPointerUp?.(upEvent);
        } else if (prevMode === 'horizontal') {
          setPointerDragging(false);
          onPointerUp?.(upEvent);
        }
      };

      const handleCancel = (cancelEvent) => {
        if (gestureRef.current !== gesture) return;
        if (cancelEvent.pointerId != null && gesture.pointerId !== 'touch' && cancelEvent.pointerId !== gesture.pointerId) {
          return;
        }
        const prevMode = gesture.mode;
        gestureRef.current = null;
        detachGestureListeners();
        if (prevMode === 'horizontal') {
          setPointerDragging(false);
          onPointerCancel?.(cancelEvent);
        }
      };

      if (typeof window !== 'undefined') {
        window.addEventListener('pointermove', handleMove);
        window.addEventListener('touchmove', handleTouchMoveLock, { passive: false });
        window.addEventListener('pointerup', handleUp);
        window.addEventListener('pointercancel', handleCancel);
        cleanupRef.current = () => {
          window.removeEventListener('pointermove', handleMove);
          window.removeEventListener('touchmove', handleTouchMoveLock);
          window.removeEventListener('pointerup', handleUp);
          window.removeEventListener('pointercancel', handleCancel);
        };
      }
      return;
    }

    // Mouse / pen interaction on touch-sized slider: immediate click & drag
    event.preventDefault();
    setPointerDragging(true);
    onMouseDown?.(event);
    onPointerDown?.(event);
    emitSyntheticChange(computeValueFromClientX(event.clientX));
    try {
      rootRef.current?.setPointerCapture?.(event.pointerId);
    } catch {
      // ignore
    }

    const handleMouseMove = (moveEvent) => {
      emitSyntheticChange(computeValueFromClientX(moveEvent.clientX));
    };
    const handleMouseUp = (upEvent) => {
      detachGestureListeners();
      setPointerDragging(false);
      onPointerUp?.(upEvent);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', handleMouseMove);
      window.addEventListener('pointerup', handleMouseUp);
      window.addEventListener('pointercancel', handleMouseUp);
      window.addEventListener('mouseup', handleMouseUp);
      cleanupRef.current = () => {
        window.removeEventListener('pointermove', handleMouseMove);
        window.removeEventListener('pointerup', handleMouseUp);
        window.removeEventListener('pointercancel', handleMouseUp);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  };

  const computedPct = Number.isFinite(percent)
    ? percent
    : (span > 0 && Number.isFinite(numericVal)
      ? ((numericVal - numericMin) / span) * 100
      : 0);
  const clampedPct = clamp(computedPct, 0, 100);

  const isBipolarNeutral = bipolar && Math.abs(clampedPct - 50) < 0.75;
  const shouldShowCenterTick = showCenterTick || bipolar;
  const fillLeft = bipolar ? `${Math.min(50, clampedPct)}%` : '0%';
  const fillWidth = bipolar ? `${Math.abs(clampedPct - 50)}%` : `${clampedPct}%`;
  const fillRadiusClass = bipolar
    ? (clampedPct > 50
      ? 'rounded-l-none rounded-r-full'
      : (clampedPct < 50 ? 'rounded-l-full rounded-r-none' : 'rounded-none'))
    : 'rounded-full';
  const hasSecondaryDot = secondaryDotPercent != null && !disabled && Number.isFinite(Number(secondaryDotPercent));
  const clampedDotPct = hasSecondaryDot ? clamp(Number(secondaryDotPercent), 0, 100) : 0;
  const activeDrag = Boolean(!disabled && (isDragging || pointerDragging));
  useEffect(() => {
    if (prevActiveDragRef.current === activeDrag) return;
    prevActiveDragRef.current = activeDrag;
    onDragStateChange?.(activeDrag);
  }, [activeDrag, onDragStateChange]);
  const inputModeClass = readOnly
    ? 'player-range-custom'
    : (touch ? 'player-range-native player-range-touch' : 'player-range-native');
  const trackHeightClass = 'h-1';

  return (
    <div
      ref={rootRef}
      className={`player-slider-root relative flex items-center select-none overflow-visible ${
        touch && !readOnly ? 'touch-pan-y cursor-pointer' : ''
      } ${disabled ? 'opacity-40 cursor-not-allowed' : ''} ${className}`}
      style={touch && !readOnly ? { touchAction: 'pan-y' } : undefined}
      data-dragging={activeDrag ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
      onPointerDown={touch && !readOnly ? handleTouchRootPointerDown : undefined}
      onMouseDown={readOnly ? (event) => {
        if (!disabled) setPointerDragging(true);
        onMouseDown?.(event);
      } : undefined}
      onDoubleClick={readOnly || touch ? onDoubleClick : undefined}
    >
      {/* Extended left/right edge hit pad for custom drag sliders so handles at 0%/100% can be grabbed comfortably */}
      {readOnly && !disabled ? (
        <div
          aria-hidden="true"
          data-slider-hitpad="true"
          className="absolute -left-2 -right-2 inset-y-0 z-20 cursor-pointer"
        />
      ) : null}

      {/* Unfilled base track */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 ${trackHeightClass} rounded-full bg-[var(--player-slider-track)]`}
      />

      {/* Center detent tick (bipolar neutral origin pip or midpoint reference notch) */}
      {shouldShowCenterTick ? (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors ${
            isBipolarNeutral
              ? 'player-slider-neutral-pip z-10 h-3 w-[3px] bg-[var(--player-slider-fill-rest)]'
              : 'z-10 h-2.5 w-[1.5px] bg-white/45'
          }`}
        />
      ) : null}

      {/* Active level bar: white at rest, metallic honey-gold on hover/drag */}
      <div
        aria-hidden="true"
        className={`player-slider-fill pointer-events-none absolute top-1/2 -translate-y-1/2 ${trackHeightClass} ${fillRadiusClass}`}
        style={{ left: fillLeft, width: fillWidth }}
      />

      {/* Secondary white dot (e.g. Practice Pan focus-axis indicator), shown on hover/drag */}
      {hasSecondaryDot ? (
        <div
          aria-hidden="true"
          className="player-slider-secondary-dot pointer-events-none absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm z-10"
          style={{ left: `${clampedDotPct}%` }}
        />
      ) : null}

      {/* Primary circular handle: hidden at rest, white & center-aligned on hover/drag */}
      <div
        aria-hidden="true"
        className={`player-slider-thumb pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm z-20 ${
          touch ? 'h-3.5 w-3.5' : 'h-3 w-3'
        }`}
        style={{ left: `${clampedPct}%` }}
      />

      {/* Transparent interactive range input mapped to exact visual track width */}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        readOnly={readOnly}
        disabled={disabled}
        onChange={onChange}
        onMouseDown={readOnly || touch ? undefined : (event) => {
          if (!disabled) setPointerDragging(true);
          onMouseDown?.(event);
        }}
        onDoubleClick={readOnly || touch ? undefined : onDoubleClick}
        onPointerDown={readOnly || touch ? undefined : (event) => {
          if (!disabled) setPointerDragging(true);
          onPointerDown?.(event);
        }}
        onPointerUp={readOnly || touch ? undefined : (event) => {
          setPointerDragging(false);
          onPointerUp?.(event);
        }}
        onPointerCancel={readOnly || touch ? undefined : (event) => {
          setPointerDragging(false);
          onPointerCancel?.(event);
        }}
        aria-label={ariaLabel}
        title={title}
        className={`player-range-overlay ${inputModeClass} absolute top-0 bottom-0 h-full z-30 ${
          touch && !readOnly ? 'pointer-events-none' : ''
        } ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
      />
    </div>
  );
}

export default PlayerRangeSlider;
