import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Library,
  ListMusic,
  ListPlus,
  Loader2,
  Mic2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { formatMusicalNumberForDisplay } from '../../utils/naming';
import { useVisualViewportInset } from '../../hooks/useVisualViewportInset';
import { useMobileSheetGestures } from './mobileSheetUtils';

const MIX_TYPE_META = {
  tutti: {
    icon: AudioLines,
    description: 'Full ensemble balance',
  },
  group: {
    icon: Layers,
    description: 'Combine or isolate sections',
  },
  part: {
    icon: Mic2,
    description: 'Spotlight a single part',
  },
  advanced: {
    icon: SlidersHorizontal,
    description: 'Fine-tune tracks in Studio',
    badge: 'DAW',
  },
};

const PART_SECTION_DOT_COLORS = {
  Instruments: '#a855f7', // Apollo DAW Instrument amethyst
  Leads: '#38bdf8',       // Apollo DAW Lead cerulean
  Choirs: '#34d399',      // Apollo DAW Choir emerald
};

export function MobileCreateMixSheet({
  isOpen,
  mixDialog = null,
  mixDialogStep = null,
  mixTypeOptions = [],
  groupMixOptions = [],
  partMixSections = [],
  mixPlacementOptions = [],
  resolvedGroupPreview = null,
  canOpenAdvancedMix = false,
  onSelectType,
  onToggleGroup,
  onConfirmGroup,
  onSelectPart,
  onBack,
  onCancel,
  onSetName,
  onSetPlacement,
  onCreate,
  onCreateAdvanced,
}) {
  const [confirmAdvanced, setConfirmAdvanced] = useState(false);
  const [newPlaylistMode, setNewPlaylistMode] = useState(false);
  const [newPlaylistDraft, setNewPlaylistDraft] = useState('');
  const newPlaylistInputRef = useRef(null);

  const keyboardInset = useVisualViewportInset(isOpen);

  const isSaving = mixDialogStep === 'saving' || mixDialog?.status === 'saving';
  const effectiveStep = confirmAdvanced && mixDialogStep === 'type' ? 'advanced-confirm' : mixDialogStep;

  const {
    dragOffsetY,
    isDraggingSheet,
    handleBackdropPointerDown,
    handleBackdropClick,
    dragHandlers,
  } = useMobileSheetGestures({
    isOpen,
    canDismiss: !isSaving,
    onClose: onCancel,
  });

  useEffect(() => {
    if (!isOpen || !mixDialog) {
      setConfirmAdvanced(false);
      setNewPlaylistMode(false);
      setNewPlaylistDraft('');
    }
  }, [isOpen, mixDialog?.projectId]);

  useEffect(() => {
    if (mixDialogStep !== 'type' && mixDialogStep !== 'saving') {
      setConfirmAdvanced(false);
    }
    if (mixDialogStep !== 'details') {
      setNewPlaylistMode(false);
    }
  }, [mixDialogStep]);

  useEffect(() => {
    if (newPlaylistMode) {
      const id = setTimeout(() => {
        newPlaylistInputRef.current?.focus();
      }, 40);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [newPlaylistMode]);

  const visibleTypeOptions = useMemo(() => (
    (mixTypeOptions || []).filter((option) => (
      option.id !== 'advanced' || canOpenAdvancedMix
    ))
  ), [canOpenAdvancedMix, mixTypeOptions]);

  const projectSubtitle = useMemo(() => {
    if (!mixDialog?.projectLike) return 'Project';
    const num = formatMusicalNumberForDisplay(mixDialog.projectLike.musicalNumber);
    const title = mixDialog.projectLike.name || mixDialog.projectLike.projectName || 'Project';
    return num ? `${num} · ${title}` : title;
  }, [mixDialog?.projectLike]);

  if (!isOpen || !mixDialog) return null;

  const showBack = !isSaving && (
    effectiveStep === 'group'
    || effectiveStep === 'part'
    || effectiveStep === 'details'
    || effectiveStep === 'advanced-confirm'
  );

  // Smooth continuous edge-to-edge progress (never jumps segment counts or stacks parallel dividers)
  const progressPct = (() => {
    if (effectiveStep === 'loading' || effectiveStep === 'type') return 33.33;
    if (effectiveStep === 'group' || effectiveStep === 'part' || effectiveStep === 'advanced-confirm') return 66.67;
    if (effectiveStep === 'details' || effectiveStep === 'saving') return 100;
    return 33.33;
  })();

  const handleBackPress = () => {
    if (isSaving) return;
    if (confirmAdvanced) {
      setConfirmAdvanced(false);
      return;
    }
    onBack?.();
  };

  const trimmedName = String(mixDialog.name || '').trim();
  const isNewPlaylistPlacement = String(mixDialog.placement || '').startsWith('newPlaylist:');
  const effectiveNewPlaylistName = isNewPlaylistPlacement
    ? String(mixDialog.placement).slice('newPlaylist:'.length).trim()
    : '';
  const canSubmitDetails = Boolean(trimmedName)
    && (!newPlaylistMode || Boolean(effectiveNewPlaylistName))
    && !isSaving;

  const showStickyFooter = (
    effectiveStep === 'group'
    || effectiveStep === 'details'
    || effectiveStep === 'advanced-confirm'
    || (effectiveStep === 'saving' && (mixDialog.presetId || confirmAdvanced))
  );

  const selectedSummaryLabel = (() => {
    const typeLabel = mixDialog.mixTypeId === 'tutti'
      ? 'Tutti'
      : mixDialog.mixTypeId === 'group'
        ? 'Group-mix'
        : mixDialog.mixTypeId === 'part'
          ? 'Part-mix'
          : '';
    if (!mixDialog.mixLabel || mixDialog.mixLabel === typeLabel) {
      return mixDialog.mixLabel || typeLabel;
    }
    return `${typeLabel} · ${mixDialog.mixLabel}`;
  })();

  return (
    <div
      className="fixed inset-0 z-[68] flex flex-col justify-end bg-[var(--player-bg-scrim)] backdrop-blur-sm select-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-label="Create mix"
      onPointerDown={handleBackdropPointerDown}
      onClick={handleBackdropClick}
    >
      <div
        className="player-mobile-sheet mx-auto flex w-full max-w-lg min-h-[430px] max-h-[90dvh] flex-col overflow-hidden rounded-t-3xl border-t border-[var(--player-border-default)] bg-[var(--player-bg-surface)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-sheet)]"
        style={{
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: isDraggingSheet ? 'none' : 'transform 180ms var(--player-ease)',
          paddingBottom: keyboardInset > 0 ? `${keyboardInset}px` : undefined,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Sticky Header: mirrored circular Back/Close aligned flush with 20px content margin, flush progress rail */}
        <div
          className="shrink-0 player-hero-surface"
          {...dragHandlers}
        >
          <div className="flex justify-center pt-3 pb-1.5">
            <div className="h-1 w-9 rounded-full bg-[var(--player-border-strong)]" />
          </div>

          <div className="grid grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-3 px-5 pt-1 pb-3.5">
            {showBack ? (
              <button
                type="button"
                onClick={handleBackPress}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] active:bg-[var(--player-pressed)] active:text-[var(--player-text-primary)] transition-colors"
                aria-label="Back"
              >
                <ChevronLeft size={19} />
              </button>
            ) : (
              <div className="h-10 w-10" />
            )}

            <div className="min-w-0 text-center">
              <h2 className="truncate text-base font-bold tracking-tight text-[var(--player-text-primary)]">
                Create Mix
              </h2>
              <div className="mt-0.5 truncate text-xs font-medium text-[var(--player-text-secondary)] tabular-nums">
                {projectSubtitle}
              </div>
            </div>

            <button
              type="button"
              disabled={isSaving}
              onClick={onCancel}
              className="flex h-10 w-10 justify-self-end items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] active:bg-[var(--player-pressed)] active:text-[var(--player-text-primary)] disabled:opacity-45 transition-colors"
              aria-label="Close create mix"
            >
              <X size={18} />
            </button>
          </div>

          {/* Edge-to-edge continuous step progress bar replacing redundant bottom hairline */}
          <div className="h-[2px] w-full bg-[var(--player-border-subtle)] overflow-hidden">
            <div
              className="h-full bg-[var(--player-accent)] transition-all duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-5 ${
            showStickyFooter
              ? 'pb-5'
              : 'pb-[calc(2.5rem+max(env(safe-area-inset-bottom,0px),var(--apollo-safe-bottom,0px)))]'
          }`}
          aria-busy={isSaving ? 'true' : undefined}
        >
          {/* Step: Loading */}
          {effectiveStep === 'loading' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-[112px] rounded-2xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] animate-pulse"
                  />
                ))}
              </div>
              <div className="flex items-center justify-center gap-2 pt-1 text-xs font-medium text-[var(--player-text-secondary)]">
                <Loader2 size={15} className="animate-spin text-[var(--player-accent-text)]" />
                <span>Loading mix options…</span>
              </div>
            </div>
          ) : null}

          {/* Step: Choose Mix Type */}
          {effectiveStep === 'type' ? (
            <div className="space-y-3.5">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
                Choose mix type
              </div>
              <div className="grid grid-cols-2 gap-3">
                {visibleTypeOptions.map((option, index) => {
                  const meta = MIX_TYPE_META[option.id] || { icon: AudioLines, description: '' };
                  const Icon = meta.icon;
                  const spanFull = visibleTypeOptions.length % 2 === 1 && index === visibleTypeOptions.length - 1;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        if (option.id === 'advanced') {
                          setConfirmAdvanced(true);
                          return;
                        }
                        onSelectType?.(option.id);
                      }}
                      className={`flex min-h-[118px] flex-col items-stretch justify-start gap-3.5 rounded-2xl border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] p-4 text-left transition-colors active:border-[var(--player-accent-border)] active:bg-[var(--player-pressed)] ${
                        spanFull ? 'col-span-2' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] text-[var(--player-accent-text)]">
                          <Icon size={18} strokeWidth={1.9} />
                        </span>
                        {meta.badge ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--player-text-secondary)]">
                            <span>{meta.badge}</span>
                            <ArrowUpRight size={11} />
                          </span>
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold leading-5 text-[var(--player-text-primary)]">
                          {option.label}
                        </div>
                        {meta.description ? (
                          <div className="mt-1 text-xs leading-4 text-[var(--player-text-secondary)]">
                            {meta.description}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Step: Confirm Advanced Mix */}
          {(effectiveStep === 'advanced-confirm' || (effectiveStep === 'saving' && confirmAdvanced)) ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] p-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]">
                    <SlidersHorizontal size={18} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[var(--player-text-primary)]">Advanced mix</div>
                    <div className="text-xs text-[var(--player-text-secondary)]">Opens in Studio DAW</div>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-[var(--player-text-secondary)]">
                  Creates an editable custom mix in <span className="font-semibold text-[var(--player-text-primary)]">Your Library</span> and opens the Studio editor so you can adjust individual track volumes and panning. Current playback will stop.
                </p>
              </div>
            </div>
          ) : null}

          {/* Step: Choose Group */}
          {effectiveStep === 'group' ? (
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
                  Choose group
                </div>
                <div className="text-xs font-medium text-[var(--player-text-secondary)]">
                  {groupMixOptions.length === 3 ? 'Select 1 or 2' : 'Select 1'}
                </div>
              </div>

              <div className="space-y-2.5">
                {groupMixOptions.map((option) => {
                  const isSelected = (mixDialog.groupIds || []).includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onToggleGroup?.(option.value)}
                      className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                        isSelected
                          ? 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]'
                          : 'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-primary)] active:bg-[var(--player-pressed)]'
                      }`}
                    >
                      <span className="text-[15px] font-semibold">{option.label}</span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          isSelected
                            ? 'border-[var(--player-accent)] bg-[var(--player-accent)] text-[var(--player-accent-foreground)]'
                            : 'border-[var(--player-border-strong)] bg-transparent'
                        }`}
                      >
                        {isSelected ? <Check size={13} strokeWidth={3} /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>

              {resolvedGroupPreview?.mixLabel ? (
                <div className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--player-text-secondary)]">
                  Preset: <span className="font-semibold text-[var(--player-text-primary)]">{resolvedGroupPreview.mixLabel}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Step: Choose Part */}
          {effectiveStep === 'part' ? (
            <div className="space-y-5">
              {partMixSections.map((section) => {
                const singleOption = section.options.length === 1;
                const dotColor = PART_SECTION_DOT_COLORS[section.label] || 'var(--player-accent)';
                return (
                  <div key={section.label} className="space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
                      {section.label}
                    </div>
                    <div className={singleOption ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2.5'}>
                      {section.options.map((option, optIdx) => {
                        const spanTrailingOdd = !singleOption
                          && section.options.length % 2 === 1
                          && optIdx === section.options.length - 1;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => onSelectPart?.(option)}
                            className={`flex min-h-[48px] items-center justify-between gap-2.5 rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--player-text-primary)] transition-colors active:border-[var(--player-accent-border)] active:bg-[var(--player-accent-soft)] active:text-[var(--player-accent-text)] ${
                              spanTrailingOdd ? 'col-span-2' : ''
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: dotColor }}
                              />
                              <span className="truncate">{option.label}</span>
                            </span>
                            <ChevronRight size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Step: Details (kept mounted during saving so layout never collapses) */}
          {(effectiveStep === 'details' || (effectiveStep === 'saving' && !confirmAdvanced)) ? (
            <div className={`space-y-5 ${isSaving ? 'opacity-65 pointer-events-none' : ''}`}>
              {selectedSummaryLabel ? (
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--player-accent-text)]">
                  <SlidersHorizontal size={13} />
                  <span>{selectedSummaryLabel}</span>
                </div>
              ) : null}

              {/* Mix Name */}
              <div className="space-y-2">
                <label
                  htmlFor="mobile-create-mix-name"
                  className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]"
                >
                  Mix name
                </label>
                <div className="relative flex items-center">
                  <input
                    id="mobile-create-mix-name"
                    type="text"
                    enterKeyHint="done"
                    value={mixDialog.name}
                    disabled={isSaving}
                    onChange={(event) => onSetName?.(event.target.value)}
                    placeholder="Mix name"
                    className="h-12 w-full rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] pl-4 pr-10 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
                  />
                  {mixDialog.name && !isSaving ? (
                    <button
                      type="button"
                      onClick={() => onSetName?.('')}
                      className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-full text-[var(--player-text-muted)] active:text-[var(--player-text-primary)]"
                      aria-label="Clear mix name"
                    >
                      <X size={16} />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Save To Placement */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
                  Save to
                </div>
                <div className="space-y-1.5">
                  {mixPlacementOptions.map((option) => {
                    const isSelected = !newPlaylistMode && mixDialog.placement === option.value;
                    const isRoot = option.value === '__root__';
                    const displayLabel = isRoot ? 'Your Library' : option.label;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={isSaving}
                        onClick={() => {
                          setNewPlaylistMode(false);
                          onSetPlacement?.(option.value);
                        }}
                        className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]'
                            : 'border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] text-[var(--player-text-primary)] active:bg-[var(--player-pressed)]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {isRoot ? (
                            <Library size={17} className={isSelected ? 'text-[var(--player-accent-text)]' : 'text-[var(--player-text-secondary)]'} />
                          ) : (
                            <ListMusic size={17} className={isSelected ? 'text-[var(--player-accent-text)]' : 'text-[var(--player-text-secondary)]'} />
                          )}
                          <span className="truncate text-sm font-semibold">{displayLabel}</span>
                        </div>
                        {isSelected ? <Check size={17} className="shrink-0 text-[var(--player-accent-text)]" /> : null}
                      </button>
                    );
                  })}

                  {/* Inline "+ New playlist" deferred placement */}
                  {newPlaylistMode ? (
                    <div className="rounded-xl border border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-semibold text-[var(--player-accent-text)]">
                          <ListPlus size={15} />
                          <span>New playlist</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setNewPlaylistMode(false);
                            setNewPlaylistDraft('');
                            onSetPlacement?.('__root__');
                          }}
                          className="text-xs font-medium text-[var(--player-text-secondary)]"
                        >
                          Cancel
                        </button>
                      </div>
                      <input
                        ref={newPlaylistInputRef}
                        type="text"
                        enterKeyHint="done"
                        value={newPlaylistDraft}
                        disabled={isSaving}
                        onChange={(event) => {
                          const next = event.target.value;
                          setNewPlaylistDraft(next);
                          onSetPlacement?.(next.trim() ? `newPlaylist:${next.trim()}` : '__root__');
                        }}
                        placeholder="Playlist name"
                        className="h-11 w-full rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-popover)] px-3.5 text-base text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        setNewPlaylistMode(true);
                        setNewPlaylistDraft('');
                        onSetPlacement?.('newPlaylist:');
                      }}
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--player-border-default)] bg-[var(--player-bg-surface-subtle)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--player-text-primary)] active:bg-[var(--player-pressed)]"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <ListPlus size={17} className="shrink-0 text-[var(--player-text-secondary)]" />
                        <span className="truncate">New playlist</span>
                      </span>
                      <ChevronRight size={15} className="shrink-0 text-[var(--player-text-muted)]" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Sticky Footer CTA with generous bottom safe-area clearance */}
        {showStickyFooter ? (
          <div className="shrink-0 border-t border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] px-5 pt-3.5 pb-[calc(2.25rem+max(env(safe-area-inset-bottom,0px),var(--apollo-safe-bottom,0px)))]">
            {effectiveStep === 'group' ? (
              <button
                type="button"
                disabled={!resolvedGroupPreview}
                onClick={onConfirmGroup}
                className="inline-flex h-12 w-full items-center justify-center rounded-full bg-[var(--player-accent)] text-[15px] font-bold text-[var(--player-accent-foreground)] transition-colors active:bg-[var(--player-accent-pressed)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Continue
              </button>
            ) : (effectiveStep === 'advanced-confirm' || (effectiveStep === 'saving' && confirmAdvanced)) ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={onCreateAdvanced}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--player-accent)] text-[15px] font-bold text-[var(--player-accent-foreground)] transition-colors active:bg-[var(--player-accent-pressed)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isSaving ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Opening DAW…</span>
                  </>
                ) : (
                  <>
                    <span>Create &amp; Open in DAW</span>
                    <ArrowUpRight size={17} />
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canSubmitDetails}
                onClick={onCreate}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--player-accent)] text-[15px] font-bold text-[var(--player-accent-foreground)] transition-colors active:bg-[var(--player-accent-pressed)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isSaving ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Creating mix…</span>
                  </>
                ) : (
                  <span>Create Mix</span>
                )}
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default MobileCreateMixSheet;
