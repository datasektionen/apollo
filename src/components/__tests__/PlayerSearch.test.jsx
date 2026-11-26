import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PlayerSearchBar } from '../PlayerSearch';
import MobileSearchTab from '../mobile/MobileSearchTab';
import { parsePlayerSearchQuery, searchPlayerCatalog, buildPlayerSearchItems } from '../../utils/playerSearch';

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

describe('PlayerSearchBar', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows typed suggestions with type labels', () => {
    const items = buildPlayerSearchItems({
      shows: [{ id: 'show-1', name: 'Chicago', mixes: [] }],
      songs: [{ id: 'song-1', projectId: 'p1', name: 'Cell Block Tango', musicalNumber: '1.4', showName: 'Chicago' }],
      mixes: [],
      playlists: [],
      folders: [],
    });
    const parsed = parsePlayerSearchQuery('chic');
    const results = searchPlayerCatalog(items, parsed, []);
    const view = render(
      <PlayerSearchBar
        value="chic"
        onChange={() => {}}
        results={results}
        onSubmit={() => {}}
        onSelect={() => {}}
      />
    );
    const input = view.container.querySelector('input');
    expect(input).toBeTruthy();
    act(() => {
      input.focus();
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(view.container.textContent).toContain('Search for "chic"');
    expect(view.container.textContent).toContain('Chicago');
    expect(view.container.textContent).toContain('Show');
    view.unmount();
  });

  it('closes suggestions, submits query, and blurs the input when pressing Enter on desktop search', () => {
    const items = buildPlayerSearchItems({
      shows: [{ id: 'show-1', name: 'Chicago', mixes: [] }],
      songs: [],
      mixes: [],
      playlists: [],
      folders: [],
    });
    const parsed = parsePlayerSearchQuery('chic');
    const results = searchPlayerCatalog(items, parsed, []);
    const onSubmit = vi.fn();
    const view = render(
      <PlayerSearchBar
        value="chic"
        onChange={() => {}}
        results={results}
        onSubmit={onSubmit}
        onSelect={() => {}}
      />
    );
    const input = view.container.querySelector('input');
    act(() => {
      input.focus();
    });
    expect(document.activeElement).toBe(input);
    expect(view.container.textContent).toContain('Search for "chic"');

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(onSubmit).toHaveBeenCalledWith('chic');
    expect(document.activeElement).not.toBe(input);
    expect(view.container.textContent).not.toContain('Search for "chic"');
    view.unmount();
  });

  it('submits and blurs mobile search input on form submit (Android Go/Search key) and Enter', () => {
    const onSearchSubmit = vi.fn();
    const view = render(
      <MobileSearchTab
        searchDraft="dream"
        onSearchDraftChange={() => {}}
        onSearchSubmit={onSearchSubmit}
        searchResults={{ all: [], total: 0, byType: { shows: [], songs: [], mixes: [], playlists: [], folders: [], credits: [] } }}
      />
    );
    const form = view.container.querySelector('form');
    const input = view.container.querySelector('input[type="search"]');
    expect(form).not.toBeNull();
    expect(input).not.toBeNull();
    expect(input.getAttribute('enterkeyhint')).toBe('search');

    act(() => {
      input.focus();
    });
    expect(document.activeElement).toBe(input);

    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onSearchSubmit).toHaveBeenCalledWith('dream');
    expect(document.activeElement).not.toBe(input);

    // Results wrapper stretches full height without bottom-cutoff padding above the mobile bar
    const resultsWrapper = view.container.querySelector('[data-mobile-search-results="true"]');
    expect(resultsWrapper).not.toBeNull();
    expect(resultsWrapper.className).toContain('flex-1');
    expect(resultsWrapper.className).toContain('flex-col');
    expect(resultsWrapper.className).not.toContain('pb-28');
    view.unmount();
  });
});
