import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerControlsSidebar } from '../PlayerControlsSidebar';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

function render(ui) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('PlayerControlsSidebar', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('renders all 4 controls with icons, sliders, descriptive labels, and tabular readouts', () => {
    const view = render(
      <PlayerControlsSidebar
        playbackSpeed={1}
        metronomeControlsEnabled={true}
        metronomeVolume={80}
        practiceControlsEnabled={true}
        practiceFocusControl={0}
        practicePanRange={100}
      />
    );

    // Header has "Controls" and labeled controls + tabular readouts when expanded
    expect(view.container.textContent).toContain('Controls');
    expect(view.container.textContent).toContain('Playback Speed');
    expect(view.container.textContent).toContain('1.00x');
    expect(view.container.textContent).toContain('Metronome');
    expect(view.container.textContent).toContain('80%');
    expect(view.container.textContent).toContain('Practice Focus');
    expect(view.container.textContent).toContain('Practice Pan');
    expect(view.container.textContent).toContain('100%');

    // All 4 buttons with icons exist
    const speedBtn = view.container.querySelector('button[aria-label="Playback speed"]');
    expect(speedBtn).toBeTruthy();
    expect(speedBtn.getAttribute('title')).toBe('Playback speed: 1 (click for 1.05)');

    expect(view.container.querySelector('button[aria-label="Metronome"]')).toBeTruthy();
    expect(view.container.querySelector('button[aria-label="Practice focus"]')).toBeTruthy();
    expect(view.container.querySelector('button[aria-label="Transformed pan range"]')).toBeTruthy();

    // Speed slider has drag bounds 0.5 to 1.5 with step 0.01
    const speedInput = view.container.querySelector('input[type="range"][min="0.5"]');
    expect(speedInput).toBeTruthy();
    expect(speedInput.getAttribute('max')).toBe('1.5');
    expect(speedInput.getAttribute('step')).toBe('0.01');
    expect(speedInput.getAttribute('value')).toBe('1');

    view.unmount();
  });

  it('clamps speed slider display value to drag bounds [0.5, 1.5] when speed is outside', () => {
    const viewHigh = render(
      <PlayerControlsSidebar
        playbackSpeed={3.5}
      />
    );
    const speedInputHigh = viewHigh.container.querySelector('input[type="range"][min="0.5"]');
    expect(speedInputHigh.getAttribute('value')).toBe('1.5');
    const speedBtnHigh = viewHigh.container.querySelector('button[aria-label="Playback speed"]');
    expect(speedBtnHigh.getAttribute('title')).toBe('Playback speed: 3.5 (click for 0.5)');
    viewHigh.unmount();

    const viewLow = render(
      <PlayerControlsSidebar
        playbackSpeed={0.2}
      />
    );
    const speedInputLow = viewLow.container.querySelector('input[type="range"][min="0.5"]');
    expect(speedInputLow.getAttribute('value')).toBe('0.5');
    const speedBtnLow = viewLow.container.querySelector('button[aria-label="Playback speed"]');
    expect(speedBtnLow.getAttribute('title')).toBe('Playback speed: 0.2 (click for 0.5)');
    viewLow.unmount();
  });

  it('triggers beginSliderDrag and openSliderEdit on speed slider', () => {
    const beginSliderDrag = vi.fn();
    const openSliderEdit = vi.fn();
    const view = render(
      <PlayerControlsSidebar
        playbackSpeed={5 / 6}
        beginSliderDrag={beginSliderDrag}
        openSliderEdit={openSliderEdit}
      />
    );

    const speedInput = view.container.querySelector('input[type="range"][min="0.5"]');
    act(() => {
      speedInput.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(beginSliderDrag).toHaveBeenCalledTimes(1);
    expect(beginSliderDrag).toHaveBeenCalledWith(expect.any(Object), {
      kind: 'speed',
      value: 5 / 6,
      min: 0.5,
      max: 1.5,
      step: 0.01,
      disabled: false,
    });

    act(() => {
      speedInput.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(openSliderEdit).toHaveBeenCalledTimes(1);
    expect(openSliderEdit).toHaveBeenCalledWith('speed', 5 / 6, false);

    view.unmount();
  });

  it('renders in minimized mode and allows clicking icons to trigger toggles', () => {
    const store = new Map();
    store.set('apollo.playerControlsSidebar', JSON.stringify({ mode: 'minimized', width: 64 }));
    globalThis.localStorage.getItem = (key) => store.get(key) || null;

    const onToggleSpeed = vi.fn();
    const onToggleMetronomeMute = vi.fn();
    const onTogglePracticeFocus = vi.fn();
    const onTogglePracticePanRange = vi.fn();

    const view = render(
      <PlayerControlsSidebar
        playbackSpeed={1}
        onToggleSpeed={onToggleSpeed}
        metronomeControlsEnabled={true}
        metronomeVolume={80}
        onToggleMetronomeMute={onToggleMetronomeMute}
        practiceControlsEnabled={true}
        practiceFocusControl={0}
        onTogglePracticeFocus={onTogglePracticeFocus}
        practicePanRange={100}
        onTogglePracticePanRange={onTogglePracticePanRange}
      />
    );

    // In minimized mode, the header doesn't show the text "Controls"
    expect(view.container.textContent).not.toContain('Controls');

    // But the 4 icon buttons are rendered with their titles
    const speedIconBtn = view.container.querySelector('button[aria-label="Playback speed"]');
    expect(speedIconBtn).toBeTruthy();
    act(() => {
      speedIconBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onToggleSpeed).toHaveBeenCalledTimes(1);

    const metronomeIconBtn = view.container.querySelector('button[aria-label="Metronome"]');
    expect(metronomeIconBtn).toBeTruthy();
    act(() => {
      metronomeIconBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onToggleMetronomeMute).toHaveBeenCalledTimes(1);

    const focusIconBtn = view.container.querySelector('button[aria-label="Practice focus"]');
    expect(focusIconBtn).toBeTruthy();
    act(() => {
      focusIconBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onTogglePracticeFocus).toHaveBeenCalledTimes(1);

    const panIconBtn = view.container.querySelector('button[aria-label="Transformed pan range"]');
    expect(panIconBtn).toBeTruthy();
    act(() => {
      panIconBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onTogglePracticePanRange).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('pulses the expanded header readout gold on icon click without spawning a floating badge', () => {
    vi.useFakeTimers();
    const onToggleSpeed = vi.fn();

    const view = render(
      <PlayerControlsSidebar
        playbackSpeed={1}
        onToggleSpeed={onToggleSpeed}
      />
    );

    const readout = view.container.querySelector('[data-control-readout="speed"]');
    expect(readout).toBeTruthy();
    expect(readout.getAttribute('data-active-feedback')).toBe('false');
    expect(document.body.querySelector('[data-testid="collapsed-control-flyout"]')).toBeNull();

    // Click speed button in expanded mode
    const speedBtn = view.container.querySelector('button[aria-label="Playback speed"]');
    act(() => {
      speedBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onToggleSpeed).toHaveBeenCalledTimes(1);
    expect(readout.getAttribute('data-active-feedback')).toBe('true');
    expect(document.body.querySelector('[data-testid="collapsed-control-flyout"]')).toBeNull();

    // Pulse clears after hold duration
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(readout.getAttribute('data-active-feedback')).toBe('false');

    view.unmount();
    vi.useRealTimers();
  });

  it('shows a portaled left-anchored flyout for all 5 controls in minimized mode on click and hover', () => {
    vi.useFakeTimers();
    const store = new Map();
    store.set('apollo.playerControlsSidebar', JSON.stringify({ mode: 'minimized', width: 64 }));
    globalThis.localStorage.getItem = (key) => store.get(key) || null;

    const onToggleSpeed = vi.fn();
    const onToggleMetronomeMute = vi.fn();
    const onTogglePracticeFocus = vi.fn();
    const onTogglePracticePanRange = vi.fn();
    const onToggleTranspose = vi.fn();

    const view = render(
      <PlayerControlsSidebar
        playbackSpeed={1.25}
        onToggleSpeed={onToggleSpeed}
        transposeControlsEnabled={true}
        playbackTranspose={0}
        lastPlaybackTranspose={2}
        onToggleTranspose={onToggleTranspose}
        metronomeControlsEnabled={true}
        metronomeVolume={80}
        isMetronomeMuted={false}
        onToggleMetronomeMute={onToggleMetronomeMute}
        practiceControlsEnabled={true}
        practiceFocusControl={11}
        focusStep={0}
        onTogglePracticeFocus={onTogglePracticeFocus}
        practicePanRange={100}
        onTogglePracticePanRange={onTogglePracticePanRange}
      />
    );

    // Clicking speed in minimized mode portals a flash flyout showing 'Speed' + '1.5x'
    const speedBtn = view.container.querySelector('button[aria-label="Playback speed"]');
    act(() => {
      speedBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onToggleSpeed).toHaveBeenCalledTimes(1);
    let flyout = document.body.querySelector('[data-testid="collapsed-control-flyout"]');
    expect(flyout).toBeTruthy();
    expect(flyout.getAttribute('data-flyout-mode')).toBe('flash');
    expect(flyout.textContent).toContain('Speed');
    expect(flyout.textContent).toContain('1.50x');

    // Clicking metronome flashes 'Metronome' + 'Muted'
    const metroBtn = view.container.querySelector('button[aria-label="Metronome"]');
    act(() => {
      metroBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onToggleMetronomeMute).toHaveBeenCalledTimes(1);
    flyout = document.body.querySelector('[data-testid="collapsed-control-flyout"]');
    expect(flyout.textContent).toContain('Metronome');
    expect(flyout.textContent).toContain('Muted');

    // Clicking focus flashes 'Focus' + 'Solo'
    const focusBtn = view.container.querySelector('button[aria-label="Practice focus"]');
    act(() => {
      focusBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onTogglePracticeFocus).toHaveBeenCalledTimes(1);
    flyout = document.body.querySelector('[data-testid="collapsed-control-flyout"]');
    expect(flyout.textContent).toContain('Focus');
    expect(flyout.textContent).toContain('Solo');

    // Clicking pan flashes 'Pan' + '200%'
    const panBtn = view.container.querySelector('button[aria-label="Transformed pan range"]');
    act(() => {
      panBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onTogglePracticePanRange).toHaveBeenCalledTimes(1);
    flyout = document.body.querySelector('[data-testid="collapsed-control-flyout"]');
    expect(flyout.textContent).toContain('Pan');
    expect(flyout.textContent).toContain('200%');

    // Clicking transpose flashes 'Transpose' + '+2 st'
    const transposeBtn = view.container.querySelector('button[aria-label="Pitch transpose"]');
    act(() => {
      transposeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onToggleTranspose).toHaveBeenCalledTimes(1);
    flyout = document.body.querySelector('[data-testid="collapsed-control-flyout"]');
    expect(flyout.textContent).toContain('Transpose');
    expect(flyout.textContent).toContain('+2 st');

    // Hold + fade clears flyout
    act(() => {
      vi.advanceTimersByTime(950);
    });
    expect(flyout.className).toContain('opacity-0');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(document.body.querySelector('[data-testid="collapsed-control-flyout"]')).toBeNull();

    // Hovering an icon in minimized mode shows hover flyout with current canonical value
    act(() => {
      speedBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    flyout = document.body.querySelector('[data-testid="collapsed-control-flyout"]');
    expect(flyout).toBeTruthy();
    expect(flyout.getAttribute('data-flyout-mode')).toBe('hover');
    expect(flyout.textContent).toContain('Speed');
    expect(flyout.textContent).toContain('1.25x');

    act(() => {
      speedBtn.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    });
    expect(document.body.querySelector('[data-testid="collapsed-control-flyout"]')).toBeNull();

    // In minimized mode, inactive Speed (1x) and Transpose (0 st) keep uniform icon color with no active dot
    const viewUniform = render(
      <PlayerControlsSidebar
        playbackSpeed={1}
        transposeControlsEnabled={true}
        playbackTranspose={0}
      />
    );
    expect(viewUniform.container.querySelector('button[aria-label="Playback speed"]').className).not.toContain('opacity-45');
    expect(viewUniform.container.querySelector('button[aria-label="Pitch transpose"]').className).not.toContain('opacity-45');
    expect(viewUniform.container.querySelector('button[aria-label="Playback speed"] span.rounded-full')).toBeNull();
    expect(viewUniform.container.querySelector('button[aria-label="Pitch transpose"] svg.lucide-music')).toBeTruthy();
    viewUniform.unmount();

    view.unmount();
    vi.useRealTimers();
  });

  it('displays 0.83x in collapsed flyout for 5/6 speed and highlights header readout without duplicate drag popup when expanded', () => {
    vi.useFakeTimers();
    const store = new Map();
    store.set('apollo.playerControlsSidebar', JSON.stringify({ mode: 'minimized', width: 64 }));
    globalThis.localStorage.getItem = (key) => store.get(key) || null;

    const viewMin = render(
      <PlayerControlsSidebar
        playbackSpeed={0.75}
        onToggleSpeed={vi.fn()}
      />
    );
    const speedBtn = viewMin.container.querySelector('button[aria-label="Playback speed"]');
    act(() => {
      speedBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const flyout = document.body.querySelector('[data-testid="collapsed-control-flyout"]');
    expect(flyout).toBeTruthy();
    expect(flyout.textContent).toContain('0.83x');
    viewMin.unmount();

    // Expanded drag updates the single header readout in gold with zero floating drag tooltip
    store.set('apollo.playerControlsSidebar', JSON.stringify({ mode: 'default', width: 240 }));
    const openSliderEdit = vi.fn();
    const viewExp = render(
      <PlayerControlsSidebar
        playbackSpeed={1}
        sliderDragTooltip={{ kind: 'speed', value: 1.25 }}
        formatSliderValue={(kind, val) => `${val}x`}
        openSliderEdit={openSliderEdit}
      />
    );
    const readout = viewExp.container.querySelector('[data-control-readout="speed"]');
    expect(readout.textContent).toBe('1.25x');
    expect(readout.getAttribute('data-active-feedback')).toBe('true');
    // Only one occurrence of 1.25x (no duplicate floating drag popup)
    expect(viewExp.container.textContent.match(/1\.25x/g)).toHaveLength(1);

    // Single-clicking the header readout triggers inline numeric edit
    act(() => {
      readout.click();
    });
    expect(openSliderEdit).toHaveBeenCalledWith('speed', 1, false);

    viewExp.unmount();
    vi.useRealTimers();
  });

  it('renders no settings when speed, metronome, and practice controls are disabled (e.g. no song)', () => {
    const view = render(
      <PlayerControlsSidebar
        speedControlsEnabled={false}
        metronomeControlsEnabled={false}
        practiceControlsEnabled={false}
      />
    );

    // Header still renders
    expect(view.container.textContent).toContain('Controls');

    // But none of the setting buttons or sliders render
    expect(view.container.querySelector('button[aria-label="Playback speed"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Metronome"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Practice focus"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Transformed pan range"]')).toBeNull();
    expect(view.container.querySelectorAll('input[type="range"]')).toHaveLength(0);

    view.unmount();
  });

  it('renders only speed control when metronome and practice controls are disabled (standard song)', () => {
    const view = render(
      <PlayerControlsSidebar
        speedControlsEnabled={true}
        metronomeControlsEnabled={false}
        practiceControlsEnabled={false}
      />
    );

    expect(view.container.querySelector('button[aria-label="Playback speed"]')).toBeTruthy();
    expect(view.container.querySelector('input[type="range"][min="0.5"]')).toBeTruthy();

    expect(view.container.querySelector('button[aria-label="Metronome"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Practice focus"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Transformed pan range"]')).toBeNull();

    view.unmount();
  });

  it('renders speed and metronome but not practice controls when practice is unsupported', () => {
    const view = render(
      <PlayerControlsSidebar
        speedControlsEnabled={true}
        metronomeControlsEnabled={true}
        practiceControlsEnabled={false}
      />
    );

    expect(view.container.querySelector('button[aria-label="Playback speed"]')).toBeTruthy();
    expect(view.container.querySelector('button[aria-label="Metronome"]')).toBeTruthy();

    expect(view.container.querySelector('button[aria-label="Practice focus"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Transformed pan range"]')).toBeNull();

    view.unmount();
  });

  describe('pitch transpose controls', () => {
    it('does not render transpose controls when transposeControlsEnabled is false', () => {
      const view = render(
        <PlayerControlsSidebar
          transposeControlsEnabled={false}
          playbackTranspose={2.5}
        />
      );

      expect(view.container.querySelector('button[aria-label="Pitch transpose"]')).toBeNull();
      expect(view.container.querySelector('input[type="range"][min="-12"]')).toBeNull();
      view.unmount();
    });

    it('does not render transpose controls when speedControlsEnabled is false', () => {
      const view = render(
        <PlayerControlsSidebar
          speedControlsEnabled={false}
          transposeControlsEnabled={true}
          playbackTranspose={2.5}
        />
      );

      expect(view.container.querySelector('button[aria-label="Playback speed"]')).toBeNull();
      expect(view.container.querySelector('button[aria-label="Pitch transpose"]')).toBeNull();
      expect(view.container.querySelector('input[type="range"][min="-12"]')).toBeNull();
      view.unmount();
    });

    it('renders transpose button and slider when transposeControlsEnabled is true', () => {
      const onToggleTranspose = vi.fn();
      const beginSliderDrag = vi.fn();
      const openSliderEdit = vi.fn();

      const view = render(
        <PlayerControlsSidebar
          transposeControlsEnabled={true}
          playbackTranspose={3.5}
          onToggleTranspose={onToggleTranspose}
          beginSliderDrag={beginSliderDrag}
          openSliderEdit={openSliderEdit}
        />
      );

      const transposeBtn = view.container.querySelector('button[aria-label="Pitch transpose"]');
      expect(transposeBtn).toBeTruthy();
      expect(transposeBtn.getAttribute('title')).toContain('+3.5 st');
      expect(transposeBtn.getAttribute('data-active')).toBe('true');

      act(() => {
        transposeBtn.click();
      });
      expect(onToggleTranspose).toHaveBeenCalledTimes(1);

      const transposeInput = view.container.querySelector('input[type="range"][min="-12"]');
      expect(transposeInput).toBeTruthy();
      expect(transposeInput.getAttribute('max')).toBe('12');
      expect(transposeInput.getAttribute('step')).toBe('1');
      expect(transposeInput.getAttribute('value')).toBe('3.5');

      act(() => {
        transposeInput.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });
      expect(beginSliderDrag).toHaveBeenCalledTimes(1);
      expect(beginSliderDrag).toHaveBeenCalledWith(expect.any(Object), {
        kind: 'transpose',
        value: 3.5,
        min: -12,
        max: 12,
        step: 1,
        disabled: false,
      });

      act(() => {
        transposeInput.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      });
      expect(openSliderEdit).toHaveBeenCalledTimes(1);
      expect(openSliderEdit).toHaveBeenCalledWith('transpose', 3.5, false);

      view.unmount();
    });

    it('highlights transpose icon only when transpose is not 0', () => {
      const viewActive = render(
        <PlayerControlsSidebar
          transposeControlsEnabled={true}
          playbackTranspose={2}
        />
      );
      const activeBtn = viewActive.container.querySelector('button[aria-label="Pitch transpose"]');
      expect(activeBtn.getAttribute('data-active')).toBe('true');
      viewActive.unmount();

      const viewZero = render(
        <PlayerControlsSidebar
          transposeControlsEnabled={true}
          playbackTranspose={0}
          lastPlaybackTranspose={2}
        />
      );
      const zeroBtn = viewZero.container.querySelector('button[aria-label="Pitch transpose"]');
      expect(zeroBtn.getAttribute('data-active')).toBe('false');
      expect(zeroBtn.getAttribute('title')).toContain('click to restore +2 st');
      viewZero.unmount();
    });

    it('renders slider edit tooltip input for manual entry and drag tooltip for discrete drag', () => {
      const setSliderEditTooltip = vi.fn();
      const commitSliderEdit = vi.fn();
      const formatSliderValue = vi.fn((kind, val) => `${val > 0 ? '+' : ''}${val} st`);

      const view = render(
        <PlayerControlsSidebar
          transposeControlsEnabled={true}
          playbackTranspose={0}
          sliderEditTooltip={{ kind: 'transpose', text: '+2.5 st' }}
          sliderDragTooltip={null}
          setSliderEditTooltip={setSliderEditTooltip}
          commitSliderEdit={commitSliderEdit}
          formatSliderValue={formatSliderValue}
        />
      );

      const textInput = view.container.querySelector('input[type="text"]');
      expect(textInput).toBeTruthy();
      expect(textInput.value).toBe('+2.5 st');

      act(() => {
        const prototype = window.HTMLInputElement.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
        descriptor.set.call(textInput, '+3.75');
        textInput.dispatchEvent(new Event('input', { bubbles: true }));
        textInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(setSliderEditTooltip).toHaveBeenCalled();

      act(() => {
        textInput.blur();
      });
      expect(commitSliderEdit).toHaveBeenCalled();

      view.unmount();
    });

    it('renders all 5 controls in order: Metronome, Focus, Pan, Speed, Transpose at the bottom', () => {
      const view = render(
        <PlayerControlsSidebar
          speedControlsEnabled={true}
          transposeControlsEnabled={true}
          metronomeControlsEnabled={true}
          practiceControlsEnabled={true}
        />
      );

      const buttons = Array.from(view.container.querySelectorAll('button[aria-label]'))
        .map((btn) => btn.getAttribute('aria-label'))
        .filter((label) => label !== 'Expand Controls' && label !== 'Collapse Controls');

      expect(buttons).toEqual([
        'Metronome',
        'Practice focus',
        'Transformed pan range',
        'Playback speed',
        'Pitch transpose',
      ]);

      view.unmount();
    });

    it('mirrors library sidebar behavior by showing collapse icon on header hover across entire button', () => {
      let animationNow = 0;
      const rafCallbacks = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
        rafCallbacks.push(callback);
        return rafCallbacks.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
      vi.spyOn(performance, 'now').mockImplementation(() => animationNow);

      const flushToggleAnimation = (nowMs = 200) => {
        act(() => {
          animationNow = nowMs;
          const callbacks = [...rafCallbacks];
          rafCallbacks.length = 0;
          callbacks.forEach((callback) => callback(nowMs));
        });
      };

      const view = render(
        <PlayerControlsSidebar
          speedControlsEnabled={true}
        />
      );

      const headerButton = view.container.querySelector('button[aria-label="Collapse Controls"]');
      expect(headerButton).toBeTruthy();
      expect(headerButton.textContent).toContain('Controls');
      expect(headerButton.className).toContain('flex-1');
      expect(headerButton.className).toContain('justify-between');

      // Icon slot has fixed 20px width without horizontal motion
      const iconSpan = headerButton.querySelector('span.relative.h-5');
      expect(iconSpan.className).toContain('w-5');

      const closeIcon = iconSpan.querySelector('svg.lucide-panel-right-close');
      expect(closeIcon).toBeTruthy();
      expect(closeIcon.style.opacity).toBe('0');

      // Hover anywhere on the button
      act(() => {
        headerButton.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });

      // Close icon becomes visible (opacity 1) without shifting width
      expect(closeIcon.style.opacity).toBe('1');

      // Mouse leave hides the collapse icon slot
      act(() => {
        headerButton.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      });
      expect(closeIcon.style.opacity).toBe('0');

      // Click anywhere on the header button collapses the sidebar
      act(() => {
        headerButton.click();
      });
      flushToggleAnimation();

      const expandButton = view.container.querySelector('button[aria-label="Expand Controls"]');
      expect(expandButton).toBeTruthy();
      expect(expandButton.textContent).not.toContain('Controls');
      expect(expandButton.className).toContain('h-8');
      expect(expandButton.className).toContain('w-8');

      // When hovering minimized button, open icon becomes visible
      const minimizedIconSpan = expandButton.querySelector('span.relative.h-5');
      expect(minimizedIconSpan.className).toContain('w-5');
      act(() => {
        expandButton.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      const openIcon = minimizedIconSpan.querySelector('svg.lucide-panel-right-open');
      expect(openIcon).toBeTruthy();
      expect(openIcon.style.opacity).toBe('1');

      // Click expands the sidebar back
      act(() => {
        expandButton.click();
      });
      flushToggleAnimation(400);
      expect(view.container.querySelector('button[aria-label="Collapse Controls"]')).toBeTruthy();

      view.unmount();
    });

    it('positions header toggle icon to match collapsed horizontal position without shift', () => {
      const view = render(
        <PlayerControlsSidebar
          speedControlsEnabled={true}
        />
      );

      const headerContainer = view.container.querySelector('div.border-b');
      expect(headerContainer.className).toContain('pr-[15px]');

      const collapseBtn = view.container.querySelector('button[aria-label="Collapse Controls"]');
      expect(collapseBtn.className).toContain('pr-1.5');

      view.unmount();
    });
  });
});
