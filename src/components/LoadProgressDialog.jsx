import { useEffect, useId, useRef, useState } from 'react';
import { useInRouterContext, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import '../styles/player-theme.css';
import {
  abortLoadProgress,
  dismissLoadProgress,
  formatLoadBytes,
  formatLoadDuration,
  formatLoadProgressText,
  loadLogLevelPrefix,
  subscribeLoadProgress,
} from '../lib/loadProgress';
import {
  dismissNotification,
  registerNotificationHost,
  subscribeActiveNotificationHost,
  subscribeNotifications,
} from '../lib/notifications';

const PLAY_DONE_AUTO_DISMISS_MS = 2800;
const PLAY_ERROR_AUTO_DISMISS_MS = 7000;
const CARD_EXIT_ANIMATION_MS = 600;

function levelClass(level) {
  if (level === 'ok') return 'text-[var(--player-success)]';
  if (level === 'error') return 'text-[var(--player-danger)]';
  if (level === 'warn') return 'text-[var(--player-accent-text)]';
  if (level === 'start') return 'text-[var(--player-info)]';
  return 'text-[var(--player-text-secondary)]';
}

function barPercent(done, total) {
  const safeTotal = Number(total) || 0;
  if (safeTotal <= 0) return 0;
  return Math.max(0, Math.min(100, (Number(done) / safeTotal) * 100));
}

function blobsInCache(stems) {
  if (!stems?.classified) return (stems?.cached || 0) + (stems?.pendingLoaded || 0);
  return (stems.cached || 0) + (stems.idbLoaded || 0) + (stems.serverCached || 0);
}

function SlimProgressBar({
  label,
  done,
  total,
  tone = 'accent',
  height = 'sm',
}) {
  const percent = barPercent(done, total);
  const barHeight = height === 'md' ? 'h-1.5' : 'h-[3px]';
  const fill = tone === 'success'
    ? 'bg-[var(--player-success)]'
    : tone === 'danger'
      ? 'bg-[var(--player-danger)]'
      : 'bg-[var(--player-accent)]';

  return (
    <div
      className={`${barHeight} w-full overflow-hidden rounded-full bg-[var(--player-bg-elevated)] ring-1 ring-inset ring-[var(--player-border-subtle)]`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <div
        className={`h-full rounded-full transition-[width,background-color] duration-200 ease-out ${fill}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function StemStageBreakdown({ stems, compact = false }) {
  const cached = Number(stems?.cached) || 0;
  const classified = stems?.classified !== false;
  const idbTotal = classified ? (Number(stems?.idbTotal) || 0) : 0;
  const idbLoaded = classified ? (Number(stems?.idbLoaded) || 0) : 0;
  const fetchTotal = classified ? (Number(stems?.fetchTotal) || 0) : 0;
  const fetched = classified ? (Number(stems?.fetched) || 0) : 0;
  const converted = classified ? (Number(stems?.converted) || 0) : 0;
  const pendingTotal = !classified ? (Number(stems?.pendingTotal) || 0) : 0;
  const pendingLoaded = !classified ? (Number(stems?.pendingLoaded) || 0) : 0;

  const hasSummaryChips = cached > 0 || idbTotal > 0;
  const hasServerWork = fetchTotal > 0;
  const hasPendingWork = !classified && pendingTotal > 0;
  const labelSize = compact ? 'text-[11px]' : 'text-xs';

  if (!hasSummaryChips && !hasServerWork && !hasPendingWork) return null;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {hasSummaryChips ? (
        <div className="space-y-1.5">
          <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${labelSize} text-[var(--player-text-secondary)] tabular-nums`}>
            {cached > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--player-success)]" aria-hidden="true" />
                <span>{cached} cached</span>
              </span>
            ) : null}
            {idbTotal > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    idbLoaded >= idbTotal ? 'bg-[var(--player-success)]' : 'bg-[var(--player-accent)]'
                  }`}
                  aria-hidden="true"
                />
                <span>Local cache {idbLoaded}/{idbTotal}</span>
              </span>
            ) : null}
          </div>
          {idbTotal > 0 && !hasServerWork ? (
            <SlimProgressBar
              label="Local cache"
              done={idbLoaded}
              total={idbTotal}
              tone={idbLoaded >= idbTotal ? 'success' : 'accent'}
            />
          ) : null}
        </div>
      ) : null}

      {hasServerWork ? (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className={`flex items-center justify-between ${labelSize} text-[var(--player-text-secondary)]`}>
              <span>Downloading</span>
              <span className="tabular-nums text-[var(--player-text-muted)]">{fetched}/{fetchTotal}</span>
            </div>
            <SlimProgressBar
              label="Downloading"
              done={fetched}
              total={fetchTotal}
              tone={fetched >= fetchTotal ? 'success' : 'accent'}
            />
          </div>
          <div className="space-y-1">
            <div className={`flex items-center justify-between ${labelSize} text-[var(--player-text-secondary)]`}>
              <span>Decoding</span>
              <span className="tabular-nums text-[var(--player-text-muted)]">{converted}/{fetchTotal}</span>
            </div>
            <SlimProgressBar
              label="Decoding"
              done={converted}
              total={fetchTotal}
              tone={converted >= fetchTotal ? 'success' : 'accent'}
            />
          </div>
        </div>
      ) : null}

      {hasPendingWork ? (
        <div className="space-y-1">
          <div className={`flex items-center justify-between ${labelSize} text-[var(--player-text-secondary)]`}>
            <span>Loading stems</span>
            <span className="tabular-nums text-[var(--player-text-muted)]">{pendingLoaded}/{pendingTotal}</span>
          </div>
          <SlimProgressBar
            label="Loading stems"
            done={pendingLoaded}
            total={pendingTotal}
            tone={pendingLoaded >= pendingTotal ? 'success' : 'accent'}
          />
        </div>
      ) : null}
    </div>
  );
}

function OpenLoadPage({ state, now }) {
  const elapsedMs = (state.endedAt || now) - state.startedAt;
  const stems = state.stems || {};
  const totalStems = Number(stems.total) || 0;
  const readyStems = blobsInCache(stems);
  const waveforms = state.waveforms || { ready: 0, total: 0 };
  const running = state.status === 'running';

  return (
    <div
      className="player-theme player-showcase-surface fixed inset-0 z-[80] bg-[var(--player-bg-canvas)] text-[var(--player-text-primary)]"
      data-player-theme="dark-gold"
    >
      <button
        type="button"
        className="absolute left-4 top-4 mt-safe inline-flex items-center gap-2 rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-1.5 text-sm font-medium text-[var(--player-text-primary)] transition hover:bg-[var(--player-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--player-focus-ring)]"
        onClick={() => abortLoadProgress()}
        aria-label="Back"
      >
        <ArrowLeft size={16} />
        Back
      </button>
      <div className="flex h-full items-center justify-center px-6">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={state.title ? 'open-progress-title' : undefined}
          aria-label={state.title ? undefined : (state.status === 'error' ? 'Could not open project' : 'Opening project')}
          className="w-full max-w-md space-y-5 rounded-2xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)] p-6 shadow-[var(--player-shadow-elevated)]"
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-accent-text)]">
              {state.status === 'error' ? 'Could not open project' : 'Opening project'}
            </div>
            {state.title ? (
              <h2 id="open-progress-title" className="mt-1 truncate text-2xl font-bold tracking-tight text-[var(--player-text-primary)]">
                {state.title}
              </h2>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-sm text-[var(--player-text-secondary)]">
            {running ? <Loader2 size={15} className="animate-spin text-[var(--player-accent-text)] shrink-0" /> : null}
            <span>{state.current || 'Preparing project…'}</span>
          </div>

          {totalStems > 0 ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm font-semibold text-[var(--player-text-primary)]">
                  <span>Audio sources</span>
                  <span className="tabular-nums text-[var(--player-text-secondary)]">{readyStems}/{totalStems}</span>
                </div>
                <SlimProgressBar
                  label="Audio sources"
                  done={readyStems}
                  total={totalStems}
                  height="md"
                  tone={readyStems >= totalStems ? 'success' : 'accent'}
                />
              </div>
              <StemStageBreakdown stems={stems} />
            </div>
          ) : null}

          {waveforms.total > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm font-semibold text-[var(--player-text-primary)]">
                <span>Waveforms</span>
                <span className="tabular-nums text-[var(--player-text-secondary)]">{waveforms.ready}/{waveforms.total}</span>
              </div>
              <SlimProgressBar
                label="Waveforms"
                done={waveforms.ready}
                total={waveforms.total}
                height="md"
                tone={waveforms.ready >= waveforms.total ? 'success' : 'accent'}
              />
            </div>
          ) : null}

          {state.error ? (
            <p className="text-sm text-[var(--player-danger)]">{state.error}</p>
          ) : null}

          <div className="text-xs tabular-nums text-[var(--player-text-muted)]">
            Elapsed {formatLoadDuration(elapsedMs)}
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayLoadCornerCard({ state, now }) {
  const [renderedState, setRenderedState] = useState(() => (state?.visible ? state : null));
  const [leaving, setLeaving] = useState(false);
  const [entered, setEntered] = useState(false);
  const [hovered, setHovered] = useState(false);
  const exitTimerRef = useRef(null);
  const autoDismissTimerRef = useRef(null);
  const autoDismissExitingRef = useRef(false);

  const isVisible = Boolean(state?.visible && state?.presentation === 'bars' && state?.kind === 'play');

  useEffect(() => () => {
    if (exitTimerRef.current != null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (autoDismissTimerRef.current != null) {
      window.clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isVisible) {
      if (exitTimerRef.current != null && !autoDismissExitingRef.current) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (!renderedState) {
        setEntered(false);
      }
      setRenderedState(state);
      if (!autoDismissExitingRef.current) {
        setLeaving(false);
      }
    } else if (renderedState) {
      if (exitTimerRef.current != null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (autoDismissExitingRef.current) {
        autoDismissExitingRef.current = false;
        setRenderedState(null);
        setLeaving(false);
        setEntered(false);
      } else {
        setEntered(true);
        setLeaving(true);
        exitTimerRef.current = window.setTimeout(() => {
          setRenderedState(null);
          setLeaving(false);
          setEntered(false);
          exitTimerRef.current = null;
        }, CARD_EXIT_ANIMATION_MS);
      }
    }
  }, [isVisible, state]);

  useEffect(() => {
    if (autoDismissTimerRef.current != null) {
      window.clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
    if (autoDismissExitingRef.current) {
      autoDismissExitingRef.current = false;
      if (exitTimerRef.current != null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (isVisible) setLeaving(false);
    }
    if (!isVisible || hovered) return undefined;

    const ttlMs = state?.status === 'done'
      ? PLAY_DONE_AUTO_DISMISS_MS
      : state?.status === 'error'
        ? PLAY_ERROR_AUTO_DISMISS_MS
        : 0;
    if (!ttlMs) return undefined;

    autoDismissTimerRef.current = window.setTimeout(() => {
      autoDismissTimerRef.current = null;
      autoDismissExitingRef.current = true;
      setEntered(true);
      setLeaving(true);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        dismissLoadProgress();
      }, CARD_EXIT_ANIMATION_MS);
    }, ttlMs);

    return () => {
      if (autoDismissTimerRef.current != null) {
        window.clearTimeout(autoDismissTimerRef.current);
        autoDismissTimerRef.current = null;
      }
    };
  }, [hovered, isVisible, state?.id, state?.status]);

  if (!renderedState) return null;

  const stems = renderedState.stems || {};
  const totalStems = Number(stems.total) || 0;
  const readyStems = blobsInCache(stems);
  const elapsedMs = (renderedState.endedAt || now) - renderedState.startedAt;
  const isError = renderedState.status === 'error';
  const isDone = renderedState.status === 'done';

  const borderClass = isError
    ? 'border-[var(--player-danger-border)]'
    : 'border-[var(--player-border-default)]';

  const iconTileClass = isError
    ? 'border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] text-[var(--player-danger)]'
    : isDone
      ? 'border-[#2ea87a]/35 bg-[#2ea87a]/14 text-[#42c896]'
      : 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]';

  const eyebrowClass = isError
    ? 'text-[var(--player-danger)]'
    : isDone
      ? 'text-[#8fd6b8]'
      : 'text-[var(--player-accent-text)]';

  const eyebrowText = isError
    ? "Couldn't load audio"
    : isDone
      ? 'Audio ready'
      : 'Loading mix';

  const stemWord = totalStems === 1 ? 'stem' : 'stems';
  const footerSummary = isDone
    ? (totalStems > 0 ? `${readyStems}/${totalStems} ${stemWord} · ready` : 'Ready to play')
    : totalStems > 0
      ? `${readyStems}/${totalStems} ${stemWord}`
      : 'Preparing audio track';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      data-corner-card="load-progress"
      data-status={renderedState.status}
      data-entered={entered ? 'true' : 'false'}
      data-leaving={leaving ? 'true' : 'false'}
      onAnimationEnd={() => setEntered(true)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`player-corner-card pointer-events-auto w-full max-w-[380px] md:w-[216px] overflow-hidden rounded-2xl border ${borderClass} bg-[var(--player-bg-elevated)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-popover)]`}
    >
      <div className={`${!isError && !isDone ? 'player-hero-surface' : ''} px-3.5 py-2.5 space-y-2`}>
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${iconTileClass}`}>
                {isError ? (
                  <AlertCircle size={10} />
                ) : isDone ? (
                  <Check size={10} strokeWidth={2.75} />
                ) : (
                  <Loader2 size={10} className="animate-spin" />
                )}
              </span>
              <span className={`truncate whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.09em] ${eyebrowClass}`}>
                {eyebrowText}
              </span>
            </div>

            <button
              type="button"
              onClick={() => dismissLoadProgress()}
              className="-mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
              aria-label="Close"
            >
              <X size={13} />
            </button>
          </div>
          <div className="mt-1 truncate text-[13px] font-semibold leading-snug text-[var(--player-text-primary)]">
            {renderedState.title}
          </div>
        </div>

        {totalStems > 0 ? (
          <SlimProgressBar
            label="Audio sources"
            done={readyStems}
            total={totalStems}
            height="sm"
            tone={isError ? 'danger' : 'accent'}
          />
        ) : null}

        {totalStems > 0 && !isDone ? (
          <StemStageBreakdown stems={stems} compact />
        ) : null}

        {renderedState.error ? (
          <p className="text-xs leading-relaxed text-[var(--player-danger-text)] break-words">
            {renderedState.error}
          </p>
        ) : (
          <div className="flex items-center justify-between text-[11px] text-[var(--player-text-secondary)] tabular-nums">
            <span>{footerSummary}</span>
            <span>{formatLoadDuration(elapsedMs)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function CornerToastCard({ toast }) {
  const [leaving, setLeaving] = useState(false);
  const [entered, setEntered] = useState(false);
  const [hovered, setHovered] = useState(false);
  const exitTimerRef = useRef(null);
  const manualDismissRef = useRef(false);

  const triggerDismiss = (manual = false) => {
    if (leaving) return;
    manualDismissRef.current = manual;
    setEntered(true);
    setLeaving(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      dismissNotification(toast.id);
    }, CARD_EXIT_ANIMATION_MS);
  };

  useEffect(() => () => {
    if (exitTimerRef.current != null) {
      window.clearTimeout(exitTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (hovered && leaving && !manualDismissRef.current) {
      if (exitTimerRef.current != null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      setLeaving(false);
      return undefined;
    }
    if (!toast.durationMs || toast.durationMs <= 0 || hovered || leaving) return undefined;
    const id = window.setTimeout(() => {
      triggerDismiss(false);
    }, toast.durationMs);
    return () => window.clearTimeout(id);
  }, [hovered, leaving, toast.durationMs, toast.id, toast.updatedAt]);

  const isError = toast.tone === 'error';
  const isWarning = toast.tone === 'warning';
  const isSuccess = toast.tone === 'success';

  const borderClass = isError
    ? 'border-[var(--player-danger-border)]'
    : isWarning
      ? 'border-[var(--player-warning-border)]'
      : isSuccess
        ? 'border-[var(--player-success-border)]'
        : 'border-[var(--player-info-border)]';

  const iconTileClass = isError
    ? 'border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] text-[var(--player-danger)]'
    : isWarning
      ? 'border-[var(--player-warning-border)] bg-[var(--player-warning-soft)] text-[var(--player-warning-text)]'
      : isSuccess
        ? 'border-[var(--player-success-border)] bg-[var(--player-success-soft)] text-[var(--player-success)]'
        : 'border-[var(--player-info-border)] bg-[var(--player-info-soft)] text-[var(--player-info)]';

  const Icon = isError
    ? AlertCircle
    : isWarning
      ? AlertTriangle
      : isSuccess
        ? CheckCircle2
        : Info;

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      data-corner-card="notification"
      data-tone={toast.tone}
      data-entered={entered ? 'true' : 'false'}
      data-leaving={leaving ? 'true' : 'false'}
      onAnimationEnd={() => setEntered(true)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`player-corner-card pointer-events-auto w-full max-w-[380px] md:w-[216px] overflow-hidden rounded-2xl border ${borderClass} bg-[var(--player-bg-elevated)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-popover)]`}
    >
      <div className={`flex ${toast.detail ? 'items-start' : 'items-center'} gap-2.5 px-3.5 py-3`}>
        <div className={`${toast.detail ? 'mt-0.5' : ''} flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${iconTileClass}`}>
          <Icon size={14} />
        </div>
        <div className="min-w-0 flex-1">
          {toast.title ? (
            <div className="text-[13px] font-semibold leading-snug text-[var(--player-text-primary)] break-words">
              {toast.title}
            </div>
          ) : null}
          {toast.detail ? (
            <div className={`${toast.title ? 'mt-0.5' : ''} text-xs leading-relaxed text-[var(--player-text-secondary)] break-words`}>
              {toast.detail}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => dismissNotification(toast.id)}
          className={`-mr-1 ${toast.detail ? '-mt-0.5' : ''} flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[var(--player-text-muted)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors`}
          aria-label="Dismiss notification"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

function useCornerDockPositionClass() {
  const inRouter = useInRouterContext();
  const location = inRouter ? useLocation() : null;
  const pathname = location?.pathname || '';
  const isPlayerRoute = pathname === '/player' || pathname.startsWith('/player/');
  const desktopBottom = isPlayerRoute ? 'md:bottom-[110px] md:right-[24px]' : 'md:bottom-4 md:right-4';
  return `player-theme pointer-events-none fixed inset-x-3 top-0 z-[85] flex flex-col items-center gap-2.5 pt-[calc(var(--apollo-safe-top,env(safe-area-inset-top,0px))+10px)] md:inset-x-auto md:top-auto md:items-end md:pt-0 ${desktopBottom}`;
}

export function CornerNotificationDock({ fallback = false }) {
  const hostId = useId();
  const [activeHostId, setActiveHostId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const dockClass = useCornerDockPositionClass();

  useEffect(() => registerNotificationHost(hostId, { fallback }), [fallback, hostId]);
  useEffect(() => subscribeActiveNotificationHost(setActiveHostId), []);
  useEffect(() => subscribeNotifications(setToasts), []);

  if (activeHostId !== hostId || toasts.length === 0) return null;

  return (
    <div className={dockClass} data-player-theme="dark-gold" data-corner-dock="notifications">
      {toasts.map((toast) => (
        <CornerToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}

export default function LoadProgressDialog() {
  const hostId = useId();
  const [activeHostId, setActiveHostId] = useState(null);
  const [state, setState] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [now, setNow] = useState(() => (
    typeof performance !== 'undefined' ? performance.now() : Date.now()
  ));
  const [copied, setCopied] = useState(false);
  const logEndRef = useRef(null);
  const dockClass = useCornerDockPositionClass();

  useEffect(() => registerNotificationHost(hostId, { fallback: false }), [hostId]);
  useEffect(() => subscribeActiveNotificationHost(setActiveHostId), []);
  useEffect(() => subscribeLoadProgress(setState), []);
  useEffect(() => subscribeNotifications(setToasts), []);

  useEffect(() => {
    if (state?.status !== 'running') return undefined;
    const id = window.setInterval(() => {
      setNow(typeof performance !== 'undefined' ? performance.now() : Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [state?.status, state?.id]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'end' });
  }, [state?.logs?.length, state?.id]);

  useEffect(() => {
    setCopied(false);
  }, [state?.id]);

  async function copyLog() {
    const text = formatLoadProgressText(state, now);
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  const showOpenPage = Boolean(state?.visible && state.presentation === 'bars' && state.kind === 'open');
  const showVerboseModal = Boolean(state?.visible && state.presentation !== 'bars');
  const showToasts = activeHostId === hostId && toasts.length > 0;
  const hasPlayCardPotential = Boolean(state && state.presentation === 'bars' && state.kind === 'play');

  const elapsedMs = state ? (state.endedAt || now) - state.startedAt : 0;
  const running = state?.status === 'running';
  const stemLabel = state?.stemTotal > 0
    ? `Stem ${Math.min(state.stemIndex, state.stemTotal)} / ${state.stemTotal}`
    : null;

  return (
    <>
      {showOpenPage ? <OpenLoadPage state={state} now={now} /> : null}

      {showVerboseModal ? (
        <div
          className="player-theme fixed inset-0 z-[70] flex items-center justify-center bg-[var(--player-bg-scrim)] backdrop-blur-sm px-4"
          data-player-theme="dark-gold"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="load-progress-title"
            className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--player-border-default)] bg-[var(--player-bg-surface)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-popover)]"
          >
            <div className="player-hero-surface flex items-start justify-between gap-3 border-b border-[var(--player-border-subtle)] px-5 py-4">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-accent-text)]">
                  {state.kind === 'play' ? 'Play request' : 'Open request'}
                </div>
                <h2 id="load-progress-title" className="mt-1 truncate text-lg font-bold tracking-tight text-[var(--player-text-primary)]">
                  {state.title}
                </h2>
                {state.detail ? (
                  <p className="mt-1 truncate text-xs text-[var(--player-text-muted)]">{state.detail}</p>
                ) : null}
              </div>
              <button
                type="button"
                className="rounded-lg p-1 text-[var(--player-text-muted)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] disabled:opacity-40 transition-colors"
                onClick={() => dismissLoadProgress()}
                disabled={running}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="border-b border-[var(--player-border-subtle)] px-5 py-3">
              <div className="flex items-center gap-2 text-sm">
                {running ? <Loader2 size={16} className="animate-spin text-[var(--player-accent-text)]" /> : null}
                <span className={state.status === 'error' ? 'text-[var(--player-danger)]' : 'text-[var(--player-text-primary)]'}>
                  {state.current}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--player-text-secondary)]">
                <span className="tabular-nums">Elapsed {formatLoadDuration(elapsedMs)}</span>
                {state.phase ? <span>Phase {state.phase}</span> : null}
                {stemLabel ? <span className="tabular-nums">{stemLabel}</span> : null}
                <span className="tabular-nums">{state.logs.length} log lines</span>
                {state.status === 'done' ? <span className="text-[var(--player-success)]">Complete</span> : null}
                {state.status === 'error' ? <span className="text-[var(--player-danger)]">Failed</span> : null}
              </div>
              {state.error ? (
                <p className="mt-2 text-xs text-[var(--player-danger)]">{state.error}</p>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 select-text overflow-auto bg-[var(--player-bg-canvas)] px-4 py-3 font-mono text-xs leading-5">
              {state.logs.map((entry) => (
                <div
                  key={entry.id}
                  className={`${levelClass(entry.level)}`}
                  style={{ paddingLeft: `${8 + entry.depth * 14}px` }}
                >
                  <span className="text-[var(--player-text-disabled)]">+{formatLoadDuration(entry.atMs)}</span>
                  {'  '}
                  <span className="text-[var(--player-text-muted)]">{loadLogLevelPrefix(entry.level)}</span>
                  {'  '}
                  {entry.message}
                  {entry.durationMs != null ? (
                    <span className="text-[var(--player-text-muted)]">  ({formatLoadDuration(entry.durationMs)})</span>
                  ) : null}
                  {entry.bytes != null ? (
                    <span className="text-[var(--player-text-muted)]">  {formatLoadBytes(entry.bytes)}</span>
                  ) : null}
                </div>
              ))}
              <div ref={logEndRef} />
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--player-border-subtle)] px-5 py-3">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
                onClick={copyLog}
              >
                {copied ? <Check size={14} className="text-[var(--player-success)]" /> : <Copy size={14} />}
                {copied ? 'Copied' : 'Copy log'}
              </button>
              <button
                type="button"
                className="rounded-lg bg-[var(--player-accent)] px-4 py-2 text-sm font-bold text-[var(--player-accent-foreground)] hover:bg-[var(--player-accent-hover)] disabled:opacity-40 transition-colors"
                onClick={() => dismissLoadProgress()}
                disabled={running}
              >
                {running ? 'Working…' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {(showToasts || hasPlayCardPotential) ? (
        <div className={dockClass} data-player-theme="dark-gold" data-corner-dock="primary">
          {showToasts ? toasts.map((toast) => (
            <CornerToastCard key={toast.id} toast={toast} />
          )) : null}
          <PlayLoadCornerCard state={state} now={now} />
        </div>
      ) : null}
    </>
  );
}
