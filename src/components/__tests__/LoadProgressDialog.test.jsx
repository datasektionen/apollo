import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import LoadProgressDialog, { CornerNotificationDock } from '../LoadProgressDialog';
import {
  beginPlayStemProgress,
  dismissLoadProgress,
  finishLoadProgress,
  logLoadProgress,
  reportPlayStemEvent,
  startLoadProgress,
  updateWaveformProgress,
} from '../../lib/loadProgress';
import {
  clearNotifications,
  notifyError,
  notifyWarning,
} from '../../lib/notifications';
import { reportUserError } from '../../utils/errorReporter';

const mountedViews = [];

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  clearNotifications();
});

afterEach(async () => {
  while (mountedViews.length > 0) {
    const view = mountedViews.pop();
    await view.unmount();
  }
  finishLoadProgress();
  dismissLoadProgress();
  clearNotifications();
  vi.useRealTimers();
});

async function renderDialog(element = <LoadProgressDialog />) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let unmounted = false;
  await act(async () => {
    root.render(element);
  });
  const view = {
    container,
    async unmount() {
      if (unmounted) return;
      unmounted = true;
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
  mountedViews.push(view);
  return view;
}

describe('LoadProgressDialog sleek corner loading & notifications', () => {
  it('renders a non-blocking corner card with multi-stem transparency for play loads', async () => {
    const view = await renderDialog();
    let sessionId;
    await act(async () => {
      sessionId = startLoadProgress({ kind: 'play', title: 'Tutti' });
      beginPlayStemProgress({
        total: 20,
        cached: 5,
        classified: true,
        idbTotal: 8,
        fetchTotal: 7,
      }, sessionId);
    });

    // Non-blocking corner card: no modal dialog scrim
    expect(view.container.querySelector('[aria-modal="true"]')).toBeNull();
    const card = view.container.querySelector('[data-corner-card="load-progress"]');
    expect(card).not.toBeNull();
    expect(card.getAttribute('role')).toBe('status');

    expect(view.container.textContent).toContain('Loading mix');
    expect(view.container.textContent).toContain('Tutti');
    expect(view.container.textContent).toContain('5/20 stems');
    expect(view.container.textContent).toContain('5 cached');
    expect(view.container.textContent).toContain('Local cache 0/8');
    expect(view.container.textContent).toContain('Downloading');
    expect(view.container.textContent).toContain('Decoding');
    expect(view.container.textContent).toContain('0/7');
    expect(view.container.textContent).not.toContain('Convert idle');
    expect(view.container.textContent).not.toContain('Copy log');

    const bars = view.container.querySelectorAll('[role="progressbar"]');
    expect(bars).toHaveLength(3);
    expect(bars[0].getAttribute('aria-label')).toBe('Audio sources');
    expect(bars[0].querySelector('div').style.width).toBe('25%');

    await act(async () => {
      reportPlayStemEvent('idb-loaded', sessionId);
      reportPlayStemEvent('download-start', sessionId);
      reportPlayStemEvent('fetched', sessionId);
      reportPlayStemEvent('convert-start', sessionId);
      reportPlayStemEvent('converted', sessionId);
      reportPlayStemEvent('server-cached', sessionId);
    });
    const updated = view.container.querySelectorAll('[role="progressbar"]');
    expect(view.container.textContent).toContain('7/20 stems');
    expect(view.container.textContent).toContain('Local cache 1/8');
    expect(view.container.textContent).toContain('1/7');
    expect(updated[0].querySelector('div').style.width).toBe('35%');
    expect(updated[1].querySelector('div').style.width).toBe(`${(1 / 7) * 100}%`);
    expect(updated[2].querySelector('div').style.width).toBe(`${(1 / 7) * 100}%`);

    await view.unmount();
  });

  it('smoothly auto-dismisses the corner loading card after a readable TTL and rescues + resets TTL on hover', async () => {
    vi.useFakeTimers();
    const view = await renderDialog();
    let sessionId;
    await act(async () => {
      sessionId = startLoadProgress({ kind: 'play', title: 'Prince Ali' });
      beginPlayStemProgress({
        total: 4,
        cached: 2,
        classified: true,
        idbTotal: 2,
        fetchTotal: 0,
      }, sessionId);
    });

    expect(view.container.querySelector('[data-corner-card="load-progress"]')).not.toBeNull();

    await act(async () => {
      reportPlayStemEvent('idb-loaded', sessionId);
      reportPlayStemEvent('idb-loaded', sessionId);
      finishLoadProgress(null, sessionId);
    });

    expect(view.container.textContent).toContain('Audio ready');
    const card = view.container.querySelector('[data-corner-card="load-progress"]');
    expect(card).not.toBeNull();

    // Still comfortably visible past the old 1.1s timeout
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')?.getAttribute('data-leaving')).toBe('false');

    // Advance past 2.8s TTL -> enters slow slide-down & fade-out state
    await act(async () => {
      vi.advanceTimersByTime(1350);
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')?.getAttribute('data-leaving')).toBe('true');

    // Hovering mid-fade rescues the card and pauses dismissal
    await act(async () => {
      vi.advanceTimersByTime(250);
      card.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')?.getAttribute('data-leaving')).toBe('false');

    // Staying hovered indefinitely keeps it visible
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')?.getAttribute('data-leaving')).toBe('false');

    // Mouse leave resets a fresh full 2.8s TTL
    await act(async () => {
      card.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(2600);
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')?.getAttribute('data-leaving')).toBe('false');

    // Finishing fresh TTL enters leaving state, then unmounts after 600ms exit transition
    await act(async () => {
      vi.advanceTimersByTime(250);
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')?.getAttribute('data-leaving')).toBe('true');

    await act(async () => {
      vi.advanceTimersByTime(650);
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')).toBeNull();
    await view.unmount();
  });

  it('renders nothing when every stem is already cached', async () => {
    const view = await renderDialog();
    await act(async () => {
      startLoadProgress({ kind: 'play', title: 'Tutti' });
      beginPlayStemProgress({
        total: 4,
        cached: 4,
        classified: true,
        idbTotal: 0,
        fetchTotal: 0,
      });
    });
    expect(view.container.querySelector('[data-corner-card="load-progress"]')).toBeNull();
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    await view.unmount();
  });

  it('omits empty source groups', async () => {
    const view = await renderDialog();
    await act(async () => {
      const sessionId = startLoadProgress({ kind: 'play', title: 'Tutti' });
      beginPlayStemProgress({
        total: 3,
        cached: 0,
        classified: true,
        idbTotal: 0,
        fetchTotal: 3,
      }, sessionId);
    });
    expect(view.container.textContent).toContain('0/3 stems');
    expect(view.container.textContent).not.toContain('cached');
    expect(view.container.textContent).not.toContain('Local cache');
    expect(view.container.textContent).toContain('Downloading');
    expect(view.container.textContent).toContain('Decoding');
    expect(view.container.querySelectorAll('[role="progressbar"]')).toHaveLength(3);
    await view.unmount();
  });

  it('keeps the technical log available for debugging', async () => {
    const view = await renderDialog();
    await act(async () => {
      startLoadProgress({ kind: 'open', title: 'Song', verbose: true });
      logLoadProgress('IndexedDB miss (stem-1)');
    });
    expect(view.container.textContent).toContain('Open request');
    expect(view.container.textContent).toContain('IndexedDB miss (stem-1)');
    expect(view.container.textContent).toContain('Copy log');
    await view.unmount();
  });

  it('shows an open on an empty page and leaves when Back is pressed', async () => {
    const view = await renderDialog();
    let sessionId;
    await act(async () => {
      sessionId = startLoadProgress({ kind: 'open', title: 'Song' });
      beginPlayStemProgress({
        total: 4,
        cached: 1,
        classified: true,
        idbTotal: 3,
        fetchTotal: 0,
      }, sessionId);
      updateWaveformProgress({ ready: 1, total: 4 });
    });
    expect(view.container.textContent).toContain('Opening project');
    expect(view.container.textContent).toContain('Song');
    expect(view.container.textContent).toContain('Audio sources');
    expect(view.container.textContent).toContain('1/4');
    expect(view.container.textContent).toContain('Waveforms');
    expect(view.container.querySelector('[aria-label="Back"]')).toBeTruthy();
    expect(view.container.textContent).not.toContain('Copy log');

    await act(async () => {
      view.container.querySelector('[aria-label="Back"]').click();
    });
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => {
      sessionId = startLoadProgress({ kind: 'open', title: 'Song' });
      updateWaveformProgress({ ready: 4, total: 4 });
      finishLoadProgress(null, sessionId);
    });
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    await view.unmount();
  });

  it('renders unified corner error & warning toasts and routes reportUserError without calling window.alert', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = await renderDialog(
      <>
        <LoadProgressDialog />
        <CornerNotificationDock fallback />
      </>
    );

    await act(async () => {
      reportUserError('Seek failed.', new Error('Network timeout'));
      notifyWarning('Track locked', 'Track is locked by Astrid.');
    });

    expect(alertSpy).not.toHaveBeenCalled();

    // Primary host owns rendering so fallback host does not duplicate notifications
    const cards = view.container.querySelectorAll('[data-corner-card="notification"]');
    expect(cards).toHaveLength(2);
    expect(view.container.textContent).toContain('Seek failed.');
    expect(view.container.textContent).toContain('Network timeout');
    expect(view.container.textContent).toContain('Track locked');
    expect(view.container.textContent).toContain('Track is locked by Astrid.');

    // Dismissing a toast removes it cleanly
    const dismissButtons = view.container.querySelectorAll('button[aria-label="Dismiss notification"]');
    await act(async () => {
      dismissButtons[0].click();
    });
    expect(view.container.querySelectorAll('[data-corner-card="notification"]')).toHaveLength(1);

    // Explicitly verify notifyError updates an existing keyed toast instead of stacking duplicates
    await act(async () => {
      notifyError('First error', '', { id: 'player-dashboard-error' });
      notifyError('Updated error', '', { id: 'player-dashboard-error' });
    });
    expect(view.container.querySelectorAll('[data-corner-card="notification"]')).toHaveLength(2);
    expect(view.container.textContent).not.toContain('First error');
    expect(view.container.textContent).toContain('Updated error');

    consoleSpy.mockRestore();
    alertSpy.mockRestore();
    await view.unmount();
  });
});
