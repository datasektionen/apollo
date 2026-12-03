import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_DELAY_MS = 450;
const DEFAULT_PRESS_FEEDBACK_DELAY_MS = 120;
const DEFAULT_MOVE_TOLERANCE_PX = 10;
const CLICK_SUPPRESSION_MS = 750;
const CONTEXT_MENU_DEDUPE_MS = 850;
const MOMENTUM_SCROLL_GUARD_MS = 80;

let sharedLastScrollAt = 0;
let sharedScrollRefCount = 0;

function handleSharedScroll() {
  sharedLastScrollAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function triggerHapticFeedback() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  } catch {
    // Ignore on iOS Safari or restricted WebViews
  }
}

/**
 * Mobile-first long-press gesture hook.
 *
 * - Arms on primary touch/pen pointerdown (mouse users get immediate right-click via onContextMenu).
 * - Cancels cleanly on movement > moveTolerancePx, multi-touch, scroll, momentum scroll, or pointercancel.
 * - Suppresses the synthesized click after a long-press completes while letting synthetic .click() pass through.
 * - Dedupes Android's native ~500ms contextmenu event against the 450ms timer and suppresses iOS callouts.
 * - Supports Shift+F10 and ContextMenu keyboard activation on focusable rows.
 */
export function useLongPress(
  onLongPress,
  {
    delayMs = DEFAULT_DELAY_MS,
    pressFeedbackDelayMs = DEFAULT_PRESS_FEEDBACK_DELAY_MS,
    moveTolerancePx = DEFAULT_MOVE_TOLERANCE_PX,
    disabled = false,
  } = {}
) {
  const [isPressing, setIsPressing] = useState(false);

  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;

  const timerRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const activePointerIdRef = useRef(null);
  const startPointRef = useRef(null);
  const suppressClickUntilRef = useRef(0);
  const dedupeContextMenuUntilRef = useRef(0);
  const armedScrollCleanupRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    sharedScrollRefCount += 1;
    if (sharedScrollRefCount === 1) {
      window.addEventListener('scroll', handleSharedScroll, { capture: true, passive: true });
    }
    return () => {
      sharedScrollRefCount = Math.max(0, sharedScrollRefCount - 1);
      if (sharedScrollRefCount === 0) {
        window.removeEventListener('scroll', handleSharedScroll, { capture: true });
      }
    };
  }, []);

  const clearArmedState = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    if (armedScrollCleanupRef.current) {
      armedScrollCleanupRef.current();
      armedScrollCleanupRef.current = null;
    }
    activePointerIdRef.current = null;
    startPointRef.current = null;
    setIsPressing(false);
  }, []);

  useEffect(() => {
    if (disabled) {
      clearArmedState();
    }
  }, [clearArmedState, disabled]);

  useEffect(() => clearArmedState, [clearArmedState]);

  const fireLongPress = useCallback((event) => {
    clearArmedState();
    const now = nowMs();
    suppressClickUntilRef.current = now + CLICK_SUPPRESSION_MS;
    dedupeContextMenuUntilRef.current = now + CONTEXT_MENU_DEDUPE_MS;
    triggerHapticFeedback();
    callbackRef.current?.(event);
  }, [clearArmedState]);

  const onPointerDown = useCallback((event) => {
    if (disabled || typeof callbackRef.current !== 'function') return;
    if (event.target?.closest?.('[data-no-long-press="true"]')) return;

    // Mouse users get instant right-click via onContextMenu; arm timer for touch/pen (or synthetic unspecified).
    if (event.pointerType === 'mouse') return;
    if (event.isPrimary === false) {
      clearArmedState();
      return;
    }
    if (typeof event.button === 'number' && event.button !== 0) return;

    // Multi-touch cancels any armed press.
    const pointerId = event.pointerId ?? 0;
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== pointerId) {
      clearArmedState();
      return;
    }

    // Do not arm immediately after active momentum scrolling.
    if (sharedLastScrollAt > 0 && nowMs() - sharedLastScrollAt < MOMENTUM_SCROLL_GUARD_MS) {
      return;
    }

    clearArmedState();
    suppressClickUntilRef.current = 0;
    activePointerIdRef.current = pointerId;
    startPointRef.current = {
      x: Number(event.clientX) || 0,
      y: Number(event.clientY) || 0,
    };

    if (typeof window !== 'undefined') {
      const handleScrollCancel = () => {
        clearArmedState();
      };
      window.addEventListener('scroll', handleScrollCancel, { capture: true, passive: true });
      armedScrollCleanupRef.current = () => {
        window.removeEventListener('scroll', handleScrollCancel, { capture: true });
      };
    }

    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      if (activePointerIdRef.current === pointerId) {
        setIsPressing(true);
      }
    }, pressFeedbackDelayMs);

    const syntheticTarget = event.currentTarget;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (activePointerIdRef.current !== pointerId) return;
      fireLongPress({ type: 'longpress', currentTarget: syntheticTarget, target: event.target });
    }, delayMs);
  }, [clearArmedState, delayMs, disabled, fireLongPress, pressFeedbackDelayMs]);

  const onPointerMove = useCallback((event) => {
    if (activePointerIdRef.current === null || !startPointRef.current) return;
    const pointerId = event.pointerId ?? 0;
    if (pointerId !== activePointerIdRef.current) return;
    const dx = (Number(event.clientX) || 0) - startPointRef.current.x;
    const dy = (Number(event.clientY) || 0) - startPointRef.current.y;
    if (Math.hypot(dx, dy) > moveTolerancePx) {
      clearArmedState();
    }
  }, [clearArmedState, moveTolerancePx]);

  const onPointerUp = useCallback((event) => {
    const pointerId = event.pointerId ?? 0;
    if (activePointerIdRef.current === pointerId) {
      clearArmedState();
    }
  }, [clearArmedState]);

  const onPointerCancel = useCallback(() => {
    clearArmedState();
  }, [clearArmedState]);

  const onPointerLeave = useCallback((event) => {
    if (event.pointerType === 'mouse' || activePointerIdRef.current !== null) {
      clearArmedState();
    }
  }, [clearArmedState]);

  const onClickCapture = useCallback((event) => {
    if (suppressClickUntilRef.current > 0 && nowMs() <= suppressClickUntilRef.current) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickUntilRef.current = 0;
    }
  }, []);

  const onContextMenu = useCallback((event) => {
    if (disabled || typeof callbackRef.current !== 'function') return;
    if (event.target?.closest?.('[data-no-long-press="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
    if (dedupeContextMenuUntilRef.current > 0 && nowMs() <= dedupeContextMenuUntilRef.current) {
      return;
    }
    fireLongPress(event);
  }, [disabled, fireLongPress]);

  const onKeyDown = useCallback((event) => {
    if (disabled || typeof callbackRef.current !== 'function') return;
    if (event.target?.closest?.('[data-no-long-press="true"]')) return;
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      event.stopPropagation();
      fireLongPress(event);
    }
  }, [disabled, fireLongPress]);

  return {
    isPressing,
    handlers: disabled
      ? {}
      : {
          onPointerDown,
          onPointerMove,
          onPointerUp,
          onPointerCancel,
          onPointerLeave,
          onClickCapture,
          onContextMenu,
          onKeyDown,
        },
  };
}

export default useLongPress;
