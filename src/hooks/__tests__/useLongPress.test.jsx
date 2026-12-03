import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useLongPress } from '../useLongPress';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function TestRow({ onLongPress, onClick, disabled = false, delayMs = 450 }) {
  const { handlers, isPressing } = useLongPress(onLongPress, { disabled, delayMs });
  return (
    <div
      data-testid="row"
      data-pressing={isPressing ? 'true' : 'false'}
      tabIndex={0}
      {...handlers}
    >
      <div data-testid="play-area" role="button" tabIndex={0} onClick={onClick}>
        Track Row
      </div>
      <button type="button" data-testid="menu-btn" data-no-long-press="true" onClick={onClick}>
        Menu
      </button>
    </div>
  );
}

function dispatchPointer(el, type, { clientX = 0, clientY = 0, pointerType = 'touch', pointerId = 1, isPrimary = true, button = 0 } = {}) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'isPrimary', { value: isPrimary });
  el.dispatchEvent(event);
  return event;
}

describe('useLongPress', () => {
  let container = null;
  let root = null;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('triggers onLongPress after 450ms uninterrupted touch hold and suppresses the following synthesized click', () => {
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    act(() => {
      root.render(<TestRow onLongPress={onLongPress} onClick={onClick} />);
    });

    const row = container.querySelector('[data-testid="row"]');
    const playArea = container.querySelector('[data-testid="play-area"]');

    act(() => {
      dispatchPointer(playArea, 'pointerdown', { clientX: 50, clientY: 100 });
    });
    expect(row.getAttribute('data-pressing')).toBe('false');

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(row.getAttribute('data-pressing')).toBe('true');
    expect(onLongPress).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(row.getAttribute('data-pressing')).toBe('false');

    // Synthesized click right after touch release must be suppressed
    act(() => {
      dispatchPointer(playArea, 'pointerup', { clientX: 50, clientY: 100 });
      playArea.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onClick).not.toHaveBeenCalled();

    // Android native contextmenu ~50ms later must be deduped
    act(() => {
      vi.advanceTimersByTime(50);
      playArea.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it('cancels long-press when the finger moves more than 10px (scroll) and allows quick taps to click normally', () => {
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    act(() => {
      root.render(<TestRow onLongPress={onLongPress} onClick={onClick} />);
    });

    const playArea = container.querySelector('[data-testid="play-area"]');

    // Drag > 10px cancels hold
    act(() => {
      dispatchPointer(playArea, 'pointerdown', { clientX: 40, clientY: 100 });
      vi.advanceTimersByTime(200);
      dispatchPointer(playArea, 'pointermove', { clientX: 40, clientY: 118 });
      vi.advanceTimersByTime(400);
    });
    expect(onLongPress).not.toHaveBeenCalled();

    // Normal quick tap without hold invokes click
    act(() => {
      dispatchPointer(playArea, 'pointerdown', { clientX: 40, clientY: 100 });
      vi.advanceTimersByTime(80);
      dispatchPointer(playArea, 'pointerup', { clientX: 40, clientY: 100 });
      playArea.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onLongPress).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('ignores touches originating inside [data-no-long-press="true"] and allows synthetic click without pointer events', () => {
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    act(() => {
      root.render(<TestRow onLongPress={onLongPress} onClick={onClick} />);
    });

    const playArea = container.querySelector('[data-testid="play-area"]');
    const menuBtn = container.querySelector('[data-testid="menu-btn"]');

    act(() => {
      dispatchPointer(menuBtn, 'pointerdown', { clientX: 10, clientY: 10 });
      vi.advanceTimersByTime(600);
    });
    expect(onLongPress).not.toHaveBeenCalled();

    // Direct synthetic click passes through untouched
    act(() => {
      playArea.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('supports desktop right-click contextmenu and keyboard Shift+F10', () => {
    const onLongPress = vi.fn();
    const onClick = vi.fn();
    act(() => {
      root.render(<TestRow onLongPress={onLongPress} onClick={onClick} />);
    });

    const row = container.querySelector('[data-testid="row"]');

    act(() => {
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(onLongPress).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(900);
      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(onLongPress).toHaveBeenCalledTimes(2);
  });
});
