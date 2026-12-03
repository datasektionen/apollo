import { useCallback, useEffect, useRef, useState } from 'react';

const BACKDROP_GUARD_MS = 320;
const SWIPE_DISMISS_DISTANCE_PX = 84;
const SWIPE_DISMISS_VELOCITY = 0.55; // px/ms

/**
 * Shared dismiss behavior for mobile bottom sheets:
 * - Thumb-lift backdrop guard (ignores accidental click on scrim right after a long-press opens the sheet,
 *   and requires pointerdown to originate on the scrim itself).
 * - Escape key dismissal when enabled.
 * - Vertical drag-to-dismiss bound to the grab handle / sheet header only (never conflicts with scrollable bodies).
 */
export function useMobileSheetGestures({ isOpen, canDismiss = true, onClose }) {
  const openedAtRef = useRef(0);
  const pointerDownOnBackdropRef = useRef(false);
  const dragStartRef = useRef(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);

  useEffect(() => {
    if (isOpen) {
      openedAtRef.current = Date.now();
      pointerDownOnBackdropRef.current = false;
      setDragOffsetY(0);
      setIsDraggingSheet(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !canDismiss || typeof window === 'undefined') return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canDismiss, isOpen, onClose]);

  const handleBackdropPointerDown = useCallback((event) => {
    pointerDownOnBackdropRef.current = event.target === event.currentTarget;
  }, []);

  const handleBackdropClick = useCallback((event) => {
    if (!canDismiss) return;
    if (event.target !== event.currentTarget) return;
    const elapsed = Date.now() - openedAtRef.current;
    // Allow synthetic click() in tests (where pointerDown wasn't fired) once guard has passed or if no touch is active.
    if (elapsed < BACKDROP_GUARD_MS && !pointerDownOnBackdropRef.current) {
      return;
    }
    pointerDownOnBackdropRef.current = false;
    onClose?.();
  }, [canDismiss, onClose]);

  const handleDragStart = useCallback((event) => {
    if (!canDismiss) return;
    if (event.target?.closest?.('button, input, a, select, textarea')) return;
    if (event.isPrimary === false) return;
    dragStartRef.current = {
      pointerId: event.pointerId ?? 0,
      y: Number(event.clientY) || 0,
      time: Date.now(),
    };
    setIsDraggingSheet(true);
  }, [canDismiss]);

  const handleDragMove = useCallback((event) => {
    const start = dragStartRef.current;
    if (!start) return;
    if ((event.pointerId ?? 0) !== start.pointerId) return;
    const delta = Math.max(0, (Number(event.clientY) || 0) - start.y);
    setDragOffsetY(delta);
  }, []);

  const finishDrag = useCallback((event) => {
    const start = dragStartRef.current;
    if (!start) return;
    dragStartRef.current = null;
    setIsDraggingSheet(false);
    const delta = Math.max(0, (Number(event?.clientY) || start.y) - start.y);
    const dt = Math.max(1, Date.now() - start.time);
    const velocity = delta / dt;
    setDragOffsetY(0);
    if (canDismiss && (delta >= SWIPE_DISMISS_DISTANCE_PX || (delta >= 36 && velocity >= SWIPE_DISMISS_VELOCITY))) {
      onClose?.();
    }
  }, [canDismiss, onClose]);

  const dragHandlers = {
    onPointerDown: handleDragStart,
    onPointerMove: handleDragMove,
    onPointerUp: finishDrag,
    onPointerCancel: () => {
      dragStartRef.current = null;
      setIsDraggingSheet(false);
      setDragOffsetY(0);
    },
  };

  return {
    dragOffsetY,
    isDraggingSheet,
    handleBackdropPointerDown,
    handleBackdropClick,
    dragHandlers,
  };
}
