import { describe, expect, it } from 'vitest';
import {
  LIBRARY_SIDEBAR,
  LIBRARY_SIDEBAR_MODES,
  LIBRARY_SORTS,
  buildLibrarySearchItems,
  buildLibraryVisibleItems,
  buildMyDeviceQueue,
  canDropLibraryEntryOnTarget,
  commitLibrarySidebarDrag,
  libraryEntryFromSearchItem,
  librarySidebarProgress,
  listLibraryFolderMoveTargets,
  listLibraryPlaylistMoveTargets,
  resolveFirstPlayableEntryInFolder,
  resolveLibrarySidebarDrag,
  searchPlayerLibrary,
  sortLibraryItems,
} from '../playerLibrary';

const folders = [
  {
    id: 'folder-b',
    name: 'Ballads',
    parentFolderId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
  },
  {
    id: 'folder-a',
    name: 'Aria cuts',
    parentFolderId: null,
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-02T00:00:00.000Z',
  },
  {
    id: 'folder-nested',
    name: 'Nested',
    parentFolderId: 'folder-b',
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-02T00:00:00.000Z',
  },
];

const playlists = [
  {
    id: 'pl-old',
    name: 'Warmup',
    folderId: null,
    createdAt: '2025-12-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
  },
  {
    id: 'pl-new',
    name: 'Zephyr',
    folderId: 'folder-b',
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-02T00:00:00.000Z',
  },
];

const myMixes = [
  {
    id: 'mix-1',
    name: 'Tango practice',
    folderId: null,
    createdAt: '2026-01-15T00:00:00.000Z',
    updatedAt: '2026-07-01T00:00:00.000Z',
  },
  {
    id: 'mix-2',
    name: 'Hidden in playlist',
    folderId: null,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-02T00:00:00.000Z',
  },
];

describe('buildLibraryVisibleItems', () => {
  it('hides playlist mixes from the root library', () => {
    const items = buildLibraryVisibleItems({
      folders,
      playlists,
      myMixes,
      playlistItemsByPlaylistId: {
        'pl-old': [{ mixId: 'mix-2' }],
      },
      libraryScopeFolderId: null,
    });
    expect(items.map((item) => item.id)).toEqual([
      'folder:folder-b',
      'folder:folder-a',
      'folder:folder-nested',
      'playlist:pl-old',
      'mix:mix-1',
    ]);
  });

  it('scopes to the open folder', () => {
    const items = buildLibraryVisibleItems({
      folders,
      playlists,
      myMixes,
      playlistItemsByPlaylistId: {},
      libraryScopeFolderId: 'folder-b',
    });
    expect(items.map((item) => item.id)).toEqual([
      'folder:folder-nested',
      'playlist:pl-new',
    ]);
  });
});

describe('buildMyDeviceQueue', () => {
  it('uses the requested folder instead of mixing in other folders', () => {
    const mixes = [
      { id: 'mix-1', projectId: 'p1', presetId: 'practice', folderId: null },
      { id: 'mix-2', projectId: 'p2', presetId: 'practice', folderId: 'folder-b' },
    ];
    expect(buildMyDeviceQueue(mixes, null).map((item) => item.mixId)).toEqual(['mix-1']);
    expect(buildMyDeviceQueue(mixes, 'folder-b').map((item) => item.mixId)).toEqual(['mix-2']);
    expect(buildMyDeviceQueue(mixes, 'missing-folder')).toEqual([]);
  });
});

describe('sortLibraryItems', () => {
  const items = buildLibraryVisibleItems({
    folders,
    playlists,
    myMixes,
    playlistItemsByPlaylistId: { 'pl-old': [{ mixId: 'mix-2' }] },
  });

  it('orders by latest update', () => {
    expect(sortLibraryItems(items, LIBRARY_SORTS.LATEST).map((item) => item.id)).toEqual([
      'mix:mix-1',
      'folder:folder-nested',
      'folder:folder-a',
      'folder:folder-b',
      'playlist:pl-old',
    ]);
  });

  it('orders by recently added', () => {
    expect(sortLibraryItems(items, LIBRARY_SORTS.RECENT).map((item) => item.id)).toEqual([
      'folder:folder-nested',
      'folder:folder-a',
      'mix:mix-1',
      'folder:folder-b',
      'playlist:pl-old',
    ]);
  });

  it('orders alphabetically', () => {
    expect(sortLibraryItems(items, LIBRARY_SORTS.ALPHA).map((item) => item.name)).toEqual([
      'Aria cuts',
      'Ballads',
      'Nested',
      'Tango practice',
      'Warmup',
    ]);
  });

  it('reverses the default order when requested', () => {
    expect(sortLibraryItems(items, LIBRARY_SORTS.ALPHA, true).map((item) => item.name)).toEqual([
      'Warmup',
      'Tango practice',
      'Nested',
      'Ballads',
      'Aria cuts',
    ]);
  });
});

describe('listLibraryFolderMoveTargets', () => {
  it('omits a folder and its descendants', () => {
    const targets = listLibraryFolderMoveTargets(folders, 'folder-b');
    expect(targets.map((folder) => folder.id)).toEqual(['folder-a']);
  });
});

describe('listLibraryPlaylistMoveTargets', () => {
  it('omits the source playlist and sorts remaining playlists alphabetically', () => {
    const targets = listLibraryPlaylistMoveTargets([
      { id: 'pl-z', name: 'Zulu' },
      { id: 'pl-a', name: 'Alpha' },
      { id: 'pl-src', name: 'Source' },
    ], 'pl-src');
    expect(targets.map((playlist) => playlist.id)).toEqual(['pl-a', 'pl-z']);
  });
});

describe('canDropLibraryEntryOnTarget', () => {
  it('validates folder, playlist, and Library root drop targets safely', () => {
    const folderEntry = { kind: 'folder', folder: folders[0] };
    const nestedFolderEntry = { kind: 'folder', folder: folders[2] };
    const playlistEntry = { kind: 'playlist', playlist: playlists[0] };
    const nestedPlaylistEntry = { kind: 'playlist', playlist: playlists[1] };
    const mixEntry = {
      kind: 'mix',
      mix: { id: 'mix-1', folderId: null },
      sourcePlaylistId: 'pl-old',
      sourcePlaylistItemId: 'item-1',
    };

    expect(canDropLibraryEntryOnTarget(folderEntry, { kind: 'folder', folderId: 'folder-a' }, { folders })).toBe(true);
    expect(canDropLibraryEntryOnTarget(folderEntry, { kind: 'folder', folderId: 'folder-b' }, { folders })).toBe(false);
    expect(canDropLibraryEntryOnTarget(folderEntry, { kind: 'folder', folderId: 'folder-nested' }, { folders })).toBe(false);
    expect(canDropLibraryEntryOnTarget(playlistEntry, { kind: 'folder', folderId: 'folder-a' }, { folders })).toBe(true);
    expect(canDropLibraryEntryOnTarget(mixEntry, { kind: 'folder', folderId: 'folder-a' }, { folders })).toBe(false);

    expect(canDropLibraryEntryOnTarget(
      mixEntry,
      { kind: 'playlist', playlistId: 'pl-new' },
      { playlistItemsByPlaylistId: {} }
    )).toBe(true);
    expect(canDropLibraryEntryOnTarget(
      mixEntry,
      { kind: 'playlist', playlistId: 'pl-old' },
      { playlistItemsByPlaylistId: {} }
    )).toBe(false);
    expect(canDropLibraryEntryOnTarget(
      mixEntry,
      { kind: 'playlist', playlistId: 'pl-new' },
      { playlistItemsByPlaylistId: { 'pl-new': [{ mixId: 'mix-1' }] } }
    )).toBe(false);

    expect(canDropLibraryEntryOnTarget(folderEntry, { kind: 'root' })).toBe(false);
    expect(canDropLibraryEntryOnTarget(nestedFolderEntry, { kind: 'root' })).toBe(true);
    expect(canDropLibraryEntryOnTarget(playlistEntry, { kind: 'root' })).toBe(false);
    expect(canDropLibraryEntryOnTarget(nestedPlaylistEntry, { kind: 'root' })).toBe(true);
    expect(canDropLibraryEntryOnTarget(mixEntry, { kind: 'root' })).toBe(true);
  });
});

describe('searchPlayerLibrary', () => {
  it('only returns folders, playlists, and mixes from the user library', () => {
    const items = buildLibrarySearchItems({
      folders,
      playlists,
      myMixes,
    });
    const results = searchPlayerLibrary(items, 'warmup');
    expect(results.all.map((item) => item.type)).toEqual(['playlist']);
    expect(results.byType.shows).toEqual([]);
    expect(results.byType.songs).toEqual([]);
    expect(results.byType.credits).toEqual([]);
  });

  it('maps a search hit back to a library entry', () => {
    const items = buildLibrarySearchItems({ folders, playlists, myMixes });
    const results = searchPlayerLibrary(items, 'tango');
    expect(libraryEntryFromSearchItem(results.all[0])).toEqual(expect.objectContaining({
      kind: 'mix',
      name: 'Tango practice',
    }));
  });
});

describe('librarySidebarProgress', () => {
  it('maps live width onto the minimized-to-default range', () => {
    expect(librarySidebarProgress(LIBRARY_SIDEBAR.MINIMIZED_WIDTH)).toBe(0);
    expect(librarySidebarProgress(LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH)).toBe(1);
    expect(librarySidebarProgress(
      (LIBRARY_SIDEBAR.MINIMIZED_WIDTH + LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH) / 2
    )).toBeCloseTo(0.5);
  });
});

describe('resolveLibrarySidebarDrag', () => {
  it('resizes within the default range', () => {
    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      startWidth: 320,
      deltaX: -20,
    })).toEqual({ mode: LIBRARY_SIDEBAR_MODES.DEFAULT, width: 300 });
  });

  it('holds the minimum default width until the pointer reaches the midpoint', () => {
    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      pointerWidth: LIBRARY_SIDEBAR.FLIP_WIDTH + 1,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      width: LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH,
    });

    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      pointerWidth: LIBRARY_SIDEBAR.FLIP_WIDTH,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      width: LIBRARY_SIDEBAR.MINIMIZED_WIDTH,
    });
  });

  it('stays minimized until the pointer goes past the midpoint', () => {
    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      pointerWidth: LIBRARY_SIDEBAR.MINIMIZED_WIDTH,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      width: LIBRARY_SIDEBAR.MINIMIZED_WIDTH,
    });

    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      pointerWidth: LIBRARY_SIDEBAR.FLIP_WIDTH,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      width: LIBRARY_SIDEBAR.MINIMIZED_WIDTH,
    });

    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      pointerWidth: LIBRARY_SIDEBAR.FLIP_WIDTH + 1,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      width: LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH,
    });
  });

  it('returns to default after collapsing if the pointer crosses the midpoint again', () => {
    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      pointerWidth: LIBRARY_SIDEBAR.FLIP_WIDTH,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      width: LIBRARY_SIDEBAR.MINIMIZED_WIDTH,
    });

    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      pointerWidth: LIBRARY_SIDEBAR.FLIP_WIDTH + 1,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      width: LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH,
    });
  });

  it('only resizes the default sidebar when the pointer is past the minimum edge', () => {
    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      pointerWidth: LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH - 20,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      width: LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH,
    });

    expect(resolveLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      pointerWidth: 300,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      width: 300,
    });
  });
});

describe('commitLibrarySidebarDrag', () => {
  it('keeps a snapped default width', () => {
    expect(commitLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      width: LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH + 40,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.DEFAULT,
      width: LIBRARY_SIDEBAR.DEFAULT_MIN_WIDTH + 40,
    });
  });

  it('commits minimized mode to the rail width', () => {
    expect(commitLibrarySidebarDrag({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      width: LIBRARY_SIDEBAR.MINIMIZED_WIDTH,
    })).toEqual({
      mode: LIBRARY_SIDEBAR_MODES.MINIMIZED,
      width: LIBRARY_SIDEBAR.MINIMIZED_WIDTH,
    });
  });
});

describe('resolveFirstPlayableEntryInFolder', () => {
  const folderTree = [
    { id: 'f-root', name: 'Season', parentFolderId: null, createdAt: '2026-01-01', updatedAt: '2026-01-01' },
    { id: 'f-sub', name: 'Act 2', parentFolderId: 'f-root', createdAt: '2026-01-02', updatedAt: '2026-01-02' },
    { id: 'f-mix-only', name: 'Loose Mixes', parentFolderId: null, createdAt: '2026-01-03', updatedAt: '2026-01-03' },
    { id: 'f-empty', name: 'Empty', parentFolderId: null, createdAt: '2026-01-04', updatedAt: '2026-01-04' },
  ];

  const folderPlaylists = [
    { id: 'pl-empty', name: 'AAA Empty', folderId: 'f-root', createdAt: '2026-01-05', updatedAt: '2026-05-01' },
    { id: 'pl-alpha', name: 'Ballads', folderId: 'f-root', createdAt: '2026-01-01', updatedAt: '2026-02-01' },
    { id: 'pl-latest', name: 'Zephyr', folderId: 'f-root', createdAt: '2026-01-02', updatedAt: '2026-04-01' },
    { id: 'pl-nested', name: 'Finale Prep', folderId: 'f-sub', createdAt: '2026-01-03', updatedAt: '2026-03-01' },
  ];

  const playlistItemsByPlaylistId = {
    'pl-empty': [{ id: 'pi-bad', unavailable: true, mix: null }],
    'pl-alpha': [
      { id: 'pi-a1', mixId: 'm-a1', mix: { id: 'm-a1', projectId: 'p-a1', presetId: 'tutti', name: 'Alpha Song 1' } },
      { id: 'pi-a2', mixId: 'm-a2', mix: { id: 'm-a2', projectId: 'p-a2', presetId: 'tutti', name: 'Alpha Song 2' } },
    ],
    'pl-latest': [
      { id: 'pi-z1', mixId: 'm-z1', mix: { id: 'm-z1', projectId: 'p-z1', presetId: 'tutti', name: 'Zephyr Song 1' } },
    ],
    'pl-nested': [
      { id: 'pi-n1', mixId: 'm-n1', mix: { id: 'm-n1', projectId: 'p-n1', presetId: 'tutti', name: 'Nested Song 1' } },
    ],
  };

  const folderMixes = [
    { id: 'm-loose', projectId: 'p-loose', presetId: 'practice', name: 'Loose Folder Mix', folderId: 'f-mix-only', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
  ];

  it('respects display sort order and skips empty/unavailable playlists', () => {
    const latestFirst = resolveFirstPlayableEntryInFolder({
      folderId: 'f-root',
      folders: folderTree,
      playlists: folderPlaylists,
      myMixes: folderMixes,
      playlistItemsByPlaylistId,
      sort: LIBRARY_SORTS.LATEST,
      sortReversed: false,
    });
    expect(latestFirst?.kind).toBe('playlist');
    expect(latestFirst?.playlist.id).toBe('pl-latest');
    expect(latestFirst?.item.name).toBe('Zephyr Song 1');

    const alphaFirst = resolveFirstPlayableEntryInFolder({
      folderId: 'f-root',
      folders: folderTree,
      playlists: folderPlaylists,
      myMixes: folderMixes,
      playlistItemsByPlaylistId,
      sort: LIBRARY_SORTS.ALPHA,
      sortReversed: false,
    });
    expect(alphaFirst?.kind).toBe('playlist');
    expect(alphaFirst?.playlist.id).toBe('pl-alpha');
    expect(alphaFirst?.item.name).toBe('Alpha Song 1');
  });

  it('recurses into nested subfolders when direct playlists have no playable songs', () => {
    const nested = resolveFirstPlayableEntryInFolder({
      folderId: 'f-root',
      folders: folderTree,
      playlists: [folderPlaylists[0], folderPlaylists[3]],
      myMixes: folderMixes,
      playlistItemsByPlaylistId,
      sort: LIBRARY_SORTS.LATEST,
    });
    expect(nested?.kind).toBe('playlist');
    expect(nested?.playlist.id).toBe('pl-nested');
    expect(nested?.item.name).toBe('Nested Song 1');
  });

  it('falls back to a standalone folder mix or null when empty', () => {
    const mixOnly = resolveFirstPlayableEntryInFolder({
      folderId: 'f-mix-only',
      folders: folderTree,
      playlists: folderPlaylists,
      myMixes: folderMixes,
      playlistItemsByPlaylistId,
    });
    expect(mixOnly).toEqual({ kind: 'mix', mix: folderMixes[0] });

    const empty = resolveFirstPlayableEntryInFolder({
      folderId: 'f-empty',
      folders: folderTree,
      playlists: folderPlaylists,
      myMixes: folderMixes,
      playlistItemsByPlaylistId,
    });
    expect(empty).toBeNull();
  });
});
