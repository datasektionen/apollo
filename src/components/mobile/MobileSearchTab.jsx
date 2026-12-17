import React, { useEffect, useRef } from 'react';
import { Search, X, CircleUserRound } from 'lucide-react';
import { PlayerSearchResults } from '../PlayerSearch';
import { useVisualViewportInset } from '../../hooks/useVisualViewportInset';

export function MobileSearchTab({
  loading = false,
  creditsLoading = false,
  searchDraft = '',
  onSearchDraftChange,
  onSearchSubmit = null,
  searchType,
  onSearchTypeChange,
  searchResults,
  searchSongItems = [],
  focusedSearchCreditId,
  onFocusedCreditChange,
  onSelectSearchItem,
  onPlaySearchItem,
  onOpenUserMenu,
  onItemLongPress = null,
  onSearchFocusChange = null,
  keyboardShrinkPx = 0,
}) {
  const inputRef = useRef(null);
  const safeSearchDraft = searchDraft || '';
  const keyboardInset = useVisualViewportInset(true);
  const effectiveKeyboardInset = Math.max(keyboardInset, Number(keyboardShrinkPx) || 0);
  // Mini-player + bottom navigation sit below <main>; add only the extra height needed
  // for search results to scroll cleanly above an overlaid soft keyboard.
  const resultsBottomInsetPx = effectiveKeyboardInset > 0
    ? Math.max(0, effectiveKeyboardInset - 64)
    : 0;

  useEffect(() => () => {
    onSearchFocusChange?.(false);
  }, [onSearchFocusChange]);

  const commitSearch = () => {
    inputRef.current?.blur();
    onSearchSubmit?.(safeSearchDraft.trim());
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)] select-none">
      {/* Top Header: extends frosted surface edge-to-edge under status bar */}
      <div className="shrink-0 z-20 bg-[var(--player-bg-canvas-translucent)] pt-safe backdrop-blur-md border-b border-[var(--player-border-subtle)]">
        <div className="px-4 pt-3 pb-3 space-y-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenUserMenu}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:text-[var(--player-text-primary)] active:scale-95 transition-all"
            aria-label="User Menu"
          >
            <CircleUserRound size={20} />
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--player-text-primary)]">Search</h1>
        </div>

        {/* Obsidian Search Pill Input */}
        <form
          action=""
          onSubmit={(event) => {
            event.preventDefault();
            commitSearch();
          }}
          className="relative flex items-center"
        >
          <Search size={18} className="absolute left-4 text-[var(--player-text-muted)] pointer-events-none" />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={safeSearchDraft}
            onFocus={() => onSearchFocusChange?.(true)}
            onBlur={() => onSearchFocusChange?.(false)}
            onChange={(e) => onSearchDraftChange?.(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.keyCode === 13) {
                e.preventDefault();
                commitSearch();
              } else if (e.key === 'Escape') {
                inputRef.current?.blur();
              }
            }}
            placeholder="What do you want to play?"
            className="w-full h-11 rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] text-[var(--player-text-primary)] pl-11 pr-10 text-base font-medium placeholder:text-[var(--player-text-muted)] focus:outline-none focus:border-[var(--player-accent-border)] focus:ring-1 focus:ring-[var(--player-focus-ring)]"
          />
          {safeSearchDraft ? (
            <button
              type="button"
              onClick={() => {
                onSearchDraftChange?.('');
                inputRef.current?.focus();
              }}
              className="absolute right-3 p-1 text-[var(--player-text-muted)] hover:text-[var(--player-text-primary)] active:scale-90 transition-transform"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          ) : null}
        </form>
        </div>
      </div>

      {/* Results view (reuses PlayerSearchResults) */}
      <div data-mobile-search-results="true" className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <PlayerSearchResults
          query={safeSearchDraft.trim()}
          results={searchResults}
          songItems={searchSongItems}
          activeType={searchType}
          loading={loading}
          creditsLoading={creditsLoading}
          focusedCreditId={focusedSearchCreditId}
          onFocusedCreditChange={onFocusedCreditChange}
          onTypeChange={onSearchTypeChange}
          bottomInsetPx={resultsBottomInsetPx}
          onSelect={(item) => {
            inputRef.current?.blur();
            onSelectSearchItem?.(item);
          }}
          onPlay={(item) => {
            inputRef.current?.blur();
            onPlaySearchItem?.(item);
          }}
          onItemLongPress={onItemLongPress ? (item) => {
            inputRef.current?.blur();
            onItemLongPress(item);
          } : null}
        />
      </div>
    </div>
  );
}

export default MobileSearchTab;
