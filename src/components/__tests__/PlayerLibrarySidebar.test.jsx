import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerLibrarySidebar } from '../PlayerLibrarySidebar';
import { PLAYER_COLLECTION_TYPES } from '../../types/player';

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

function flushToggleAnimation(nowMs = 200) {
  act(() => {
    animationNow = nowMs;
    const callbacks = [...rafCallbacks];
    rafCallbacks.length = 0;
    callbacks.forEach((callback) => callback(nowMs));
  });
}

let animationNow = 0;
let rafCallbacks = [];

const folders = [
  { id: 'folder-1', name: 'Private charts', createdAt: '2026-01-01', updatedAt: '2026-02-01' },
];
const playlists = [
  { id: 'pl-1', name: 'Warmup', folderId: null, createdAt: '2026-01-02', updatedAt: '2026-03-01' },
];
const myMixes = [
  { id: 'mix-1', name: 'Tango practice', folderId: null, createdAt: '2026-01-03', updatedAt: '2026-04-01' },
];

describe('PlayerLibrarySidebar', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
      removeItem: (key) => { store.delete(key); },
    };
    animationNow = 0;
    rafCallbacks = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      rafCallbacks.push(callback);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    vi.spyOn(performance, 'now').mockImplementation(() => animationNow);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('renders library items and portals the create menu above the list', () => {
    const view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
      />
    );

    expect(view.container.textContent).toContain('Your Library');
    expect(view.container.textContent).toContain('Latest');
    expect(view.container.textContent).toContain('Private charts');
    expect(view.container.textContent).toContain('Warmup');
    expect(view.container.textContent).toContain('Tango practice');
    expect(view.container.querySelector('.lucide-library-big')).toBeTruthy();

    const createButton = view.container.querySelector('button[title="Create"]');
    expect(createButton).toBeTruthy();
    act(() => {
      createButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const menu = Array.from(document.body.querySelectorAll('div')).find((node) => (
      node.textContent.includes('Create Folder') && node.className.includes('z-[80]')
    ));
    expect(menu).toBeTruthy();
    expect(menu.parentElement).toBe(document.body);
    view.unmount();
  });

  it('filters the library when search is used', () => {
    const view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
      />
    );

    act(() => {
      view.container.querySelector('button[aria-label="Search Your Library"]').click();
    });
    flushToggleAnimation();
    expect(view.container.querySelector('button[title="Change library order"]')?.textContent || '').not.toContain('Latest');
    const input = view.container.querySelector('input[placeholder="Search your library"]');
    expect(input).toBeTruthy();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'warmup');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(view.container.textContent).toContain('Warmup');
    expect(view.container.textContent).not.toContain('Tango practice');
    expect(view.container.textContent).not.toContain('Private charts');

    const clear = view.container.querySelector('button[aria-label="Clear library search"]');
    expect(clear).toBeTruthy();
    act(() => {
      clear.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const emptyInput = view.container.querySelector('input[placeholder="Search your library"]');
    expect(emptyInput).toBeTruthy();
    expect(emptyInput.value).toBe('');

    act(() => {
      emptyInput.blur();
    });
    expect(view.container.querySelector('input[placeholder="Search your library"]')).toBeNull();
    expect(view.container.querySelector('button[aria-label="Search Your Library"]')).toBeTruthy();
    view.unmount();
  });

  it('toggles to minimized mode from the header button', () => {
    const view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
      />
    );

    const expandedIcon = Array.from(view.container.querySelectorAll('button')).find((button) => (
      button.textContent.includes('Warmup')
    ))?.querySelector('svg');
    expect(expandedIcon?.getAttribute('width')).toBe('24');

    act(() => {
      view.container.querySelector('button[aria-label="Collapse Your Library"]').click();
    });
    flushToggleAnimation();
    expect(view.container.querySelector('button[aria-label="Expand Your Library"]')).toBeTruthy();
    expect(view.container.querySelector('button[aria-label="Warmup (Playlist)"]')).toBeTruthy();
    const minimizedIcon = view.container.querySelector('button[aria-label="Warmup (Playlist)"] svg');
    expect(minimizedIcon?.getAttribute('width')).toBe('24');
    expect(minimizedIcon?.getAttribute('height')).toBe('24');
    view.unmount();
  });

  it('keeps hover and click on the same library item target', () => {
    const selected = [];
    const view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={(entry) => selected.push(entry)}
      />
    );

    const expanded = Array.from(view.container.querySelectorAll('button')).find((button) => (
      button.textContent.includes('Warmup')
    ));
    expect(expanded).toBeTruthy();
    expect(expanded.className).toContain('player-library-row');
    expect(expanded.className).toContain('w-full');
    act(() => {
      expanded.click();
    });
    expect(selected.at(-1)).toEqual(expect.objectContaining({ kind: 'playlist', name: 'Warmup' }));

    act(() => {
      view.container.querySelector('button[aria-label="Collapse Your Library"]').click();
    });
    flushToggleAnimation();
    const minimized = view.container.querySelector('button[aria-label="Warmup (Playlist)"]');
    expect(minimized).toBeTruthy();
    expect(minimized.className).toContain('player-library-row');
    expect(minimized.className).toContain('w-full');
    act(() => {
      minimized.click();
    });
    expect(selected.at(-1)).toEqual(expect.objectContaining({ kind: 'playlist', name: 'Warmup' }));
    view.unmount();
  });

  it('keeps the sort menu open when choosing a new order', () => {
    const view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
      />
    );

    act(() => {
      view.container.querySelector('button[title="Change library order"]').click();
    });
    const menu = Array.from(document.body.querySelectorAll('div')).find((node) => (
      node.textContent.includes('Recently added') && node.className.includes('z-[80]')
    ));
    expect(menu).toBeTruthy();
    const recent = Array.from(menu.querySelectorAll('button')).find((button) => (
      button.textContent === 'Recently added'
    ));
    act(() => {
      recent.click();
    });
    expect(document.body.textContent).toContain('Recently added');
    expect(document.body.querySelector('button[aria-label="Sort descending"]')).toBeTruthy();
    view.unmount();
  });

  it('positions header toggle icon to match collapsed horizontal position without shift', () => {
    const view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
      />
    );

    const headerContainer = view.container.querySelector('div.border-b');
    expect(headerContainer.className).toContain('pl-[15px]');

    const collapseBtn = view.container.querySelector('button[aria-label="Collapse Your Library"]');
    expect(collapseBtn.className).toContain('pl-1.5');

    act(() => {
      collapseBtn.click();
    });
    flushToggleAnimation();

    const minimizedContainer = view.container.querySelector('div.border-b');
    expect(minimizedContainer.className).toContain('justify-center');

    const expandBtn = view.container.querySelector('button[aria-label="Expand Your Library"]');
    expect(expandBtn.className).toContain('justify-center');
    expect(expandBtn.className).toContain('w-8');

    view.unmount();
  });

  it('suppresses collapsed hover tooltips when contextMenuOpen is true', () => {
    let view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
        contextMenuOpen={false}
      />
    );

    act(() => {
      view.container.querySelector('button[aria-label="Collapse Your Library"]').click();
    });
    flushToggleAnimation();

    const warmupMinBtn = view.container.querySelector('button[aria-label="Warmup (Playlist)"]');
    expect(warmupMinBtn).toBeTruthy();

    act(() => {
      warmupMinBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(document.body.textContent).toContain('Warmup');

    view.unmount();
    view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={playlists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
        contextMenuOpen
      />
    );

    const warmupSuppressedBtn = view.container.querySelector('button[aria-label="Warmup (Playlist)"]');
    const folderSuppressedBtn = view.container.querySelector('button[aria-label="Private charts (Folder)"]');
    act(() => {
      warmupSuppressedBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      folderSuppressedBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    const hoverPopups = Array.from(document.body.querySelectorAll('.player-menu')).filter((node) => (
      node.className.includes('pointer-events-none')
    ));
    expect(hoverPopups).toHaveLength(0);
    view.unmount();
  });

  it('moves dragged items onto folders and Library root', async () => {
    const moved = [];
    const nestedPlaylists = [
      { id: 'pl-1', name: 'Warmup', folderId: null, createdAt: '2026-01-02', updatedAt: '2026-03-01' },
      { id: 'pl-nested', name: 'Nested PL', folderId: 'folder-1', createdAt: '2026-01-04', updatedAt: '2026-03-05' },
    ];
    let view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={nestedPlaylists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        onSelectEntry={() => {}}
        onMoveEntry={(entry, target) => moved.push({ entry, target })}
      />
    );

    const dataTransfer = {
      effectAllowed: 'move',
      dropEffect: 'move',
      setData: vi.fn(),
    };

    const playlistBtn = Array.from(view.container.querySelectorAll('button')).find((b) => b.textContent.includes('Warmup'));
    const folderBtn = Array.from(view.container.querySelectorAll('button')).find((b) => b.textContent.includes('Private charts'));
    expect(playlistBtn.getAttribute('draggable')).toBe('true');

    await act(async () => {
      const startEvt = new Event('dragstart', { bubbles: true, cancelable: true });
      Object.defineProperty(startEvt, 'dataTransfer', { value: dataTransfer });
      playlistBtn.dispatchEvent(startEvt);
    });
    await act(async () => {
      const overEvt = new Event('dragover', { bubbles: true, cancelable: true });
      Object.defineProperty(overEvt, 'dataTransfer', { value: dataTransfer });
      folderBtn.dispatchEvent(overEvt);
    });
    expect(folderBtn.getAttribute('data-drop-target')).toBe('true');

    await act(async () => {
      const dropEvt = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(dropEvt, 'dataTransfer', { value: dataTransfer });
      folderBtn.dispatchEvent(dropEvt);
    });

    expect(moved).toHaveLength(1);
    expect(moved[0]).toEqual(expect.objectContaining({
      target: { kind: 'folder', folderId: 'folder-1' },
    }));
    expect(moved[0].entry.kind).toBe('playlist');
    expect(moved[0].entry.playlist.id).toBe('pl-1');

    view.unmount();

    moved.length = 0;
    view = render(
      <PlayerLibrarySidebar
        folders={folders}
        playlists={nestedPlaylists}
        myMixes={myMixes}
        playlistItemsByPlaylistId={{}}
        libraryScopeFolderId="folder-1"
        onSelectEntry={() => {}}
        onMoveEntry={(entry, target) => moved.push({ entry, target })}
      />
    );

    const nestedBtn = Array.from(view.container.querySelectorAll('button')).find((b) => b.textContent.includes('Nested PL'));
    await act(async () => {
      const startEvt = new Event('dragstart', { bubbles: true, cancelable: true });
      Object.defineProperty(startEvt, 'dataTransfer', { value: dataTransfer });
      nestedBtn.dispatchEvent(startEvt);
    });

    const rootDropzone = view.container.querySelector('[data-library-root-dropzone="true"]');
    expect(rootDropzone).toBeTruthy();
    await act(async () => {
      const overEvt = new Event('dragover', { bubbles: true, cancelable: true });
      Object.defineProperty(overEvt, 'dataTransfer', { value: dataTransfer });
      rootDropzone.dispatchEvent(overEvt);
      const dropEvt = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(dropEvt, 'dataTransfer', { value: dataTransfer });
      rootDropzone.dispatchEvent(dropEvt);
    });

    expect(moved).toHaveLength(1);
    expect(moved[0].entry.playlist.id).toBe('pl-nested');
    expect(moved[0].target).toEqual({ kind: 'root' });
    view.unmount();
  });

  it('plays playlists on double-click, plays folders across click-1 unmount via capture, and avoids duplicate root mix clicks', () => {
    const onSelectEntry = vi.fn();
    const onPlayMix = vi.fn();
    const onPlayPlaylist = vi.fn();
    const onPlayFolder = vi.fn();

    const nestedPlaylists = [
      { id: 'pl-1', name: 'Warmup', folderId: null, createdAt: '2026-01-02', updatedAt: '2026-03-01' },
      { id: 'pl-in-folder', name: 'Inside Folder', folderId: 'folder-1', createdAt: '2026-01-04', updatedAt: '2026-03-05' },
    ];
    const mixedList = [
      { id: 'mix-root', name: 'Root Mix', folderId: null, createdAt: '2026-01-03', updatedAt: '2026-04-01' },
      { id: 'mix-folder', name: 'Folder Mix', folderId: 'folder-1', createdAt: '2026-01-03', updatedAt: '2026-04-02' },
    ];

    function StatefulSidebar() {
      const [scopeFolderId, setScopeFolderId] = useState(null);
      return (
        <PlayerLibrarySidebar
          folders={folders}
          playlists={nestedPlaylists}
          myMixes={mixedList}
          playlistItemsByPlaylistId={{}}
          libraryScopeFolderId={scopeFolderId}
          onLibraryScopeChange={setScopeFolderId}
          activeCollectionType={PLAYER_COLLECTION_TYPES.PLAYLIST}
          activeCollectionId="pl-1"
          playingCollectionType={PLAYER_COLLECTION_TYPES.PLAYLIST}
          playingCollectionId="pl-in-folder"
          onSelectEntry={(entry) => {
            onSelectEntry(entry);
            if (entry.kind === 'folder') {
              setScopeFolderId(entry.folder.id);
            }
          }}
          onPlayMix={onPlayMix}
          onPlayPlaylist={onPlayPlaylist}
          onPlayFolder={onPlayFolder}
        />
      );
    }

    const view = render(<StatefulSidebar />);

    // 1. Playlist double-click invokes onPlayPlaylist
    const playlistBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (btn) => btn.textContent.includes('Warmup')
    );
    expect(playlistBtn.getAttribute('data-active')).toBe('true');
    expect(playlistBtn.getAttribute('data-playing')).toBe('false');
    act(() => {
      playlistBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(onPlayPlaylist).toHaveBeenCalledTimes(1);
    expect(onPlayPlaylist).toHaveBeenCalledWith(nestedPlaylists[0]);

    // 2. Root mix single-click selects once; second click (detail=2) & dblclick do NOT duplicate playback
    const rootMixBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (btn) => btn.textContent.includes('Root Mix')
    );
    act(() => {
      rootMixBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 60, clientY: 120 }));
      rootMixBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2, clientX: 60, clientY: 120 }));
      rootMixBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 60, clientY: 120 }));
    });
    expect(onSelectEntry).toHaveBeenCalledTimes(1);
    expect(onSelectEntry.mock.calls[0][0].mix.id).toBe('mix-root');
    expect(onPlayMix).not.toHaveBeenCalled();

    // 3. Double-clicking a folder: click 1 opens the folder (unmounting the folder row),
    // and click 2 at the same coordinates is intercepted before reaching the child playlist.
    const folderBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (btn) => btn.textContent.includes('Private charts')
    );
    expect(folderBtn).toBeTruthy();
    act(() => {
      folderBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 80, clientY: 200 }));
    });
    expect(onSelectEntry).toHaveBeenCalledTimes(2);
    const childPlaylistBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (btn) => btn.textContent.includes('Inside Folder')
    );
    expect(childPlaylistBtn).toBeTruthy();
    expect(childPlaylistBtn.getAttribute('data-playing')).toBe('true');
    expect(childPlaylistBtn.getAttribute('data-active')).toBe('false');

    // Click 2 lands where the folder used to be (now occupied by childPlaylistBtn)
    act(() => {
      childPlaylistBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2, clientX: 80, clientY: 200 }));
    });
    expect(onPlayFolder).toHaveBeenCalledTimes(1);
    expect(onPlayFolder).toHaveBeenCalledWith(folders[0], expect.objectContaining({ sort: 'latest', sortReversed: false }));
    // Child playlist must NOT have been selected by click 2
    expect(onSelectEntry).toHaveBeenCalledTimes(2);

    // 4. Folder-scoped mix still triggers onPlayMix on double-click
    const folderMixBtn = Array.from(view.container.querySelectorAll('.player-library-row')).find(
      (btn) => btn.textContent.includes('Folder Mix')
    );
    expect(folderMixBtn).toBeTruthy();
    act(() => {
      folderMixBtn.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(onPlayMix).toHaveBeenCalledTimes(1);
    expect(onPlayMix).toHaveBeenCalledWith(mixedList[1]);

    view.unmount();
  });
});
