import { useCallback, useEffect, useState } from 'react';
import { HardDrive, Info, Loader2, Trash2 } from 'lucide-react';
import { AUTO_PAN_STRATEGIES } from '../utils/choirAutoPan';
import PlayerRangeSlider from './PlayerRangeSlider';
import { PAN_LAW_OPTIONS_DB } from '../utils/audio';
import { audioManager } from '../lib/audioManager';
import {
  clearAllOfflineStorage,
  clearUnassignedOfflineStorage,
  evictProjectOfflineStorage,
  formatRelativeStorageTime,
  formatStorageBytes,
  formatTimeUntilExpiry,
  getOfflineStorageBreakdown,
  getOfflineStorageCapabilities,
  getOfflineStorageSettings,
  probeOfflineStorageAvailability,
  setOfflineStorageRetention,
  subscribeOfflineStorageChanges,
  subscribeOfflineStorageSettings,
} from '../lib/offlineStorage';
import {
  DEFAULT_PLAYBACK_SPEED_SETTINGS,
  RECORDING_OFFSET_MODES,
  normalizePlaybackSpeedSettings,
} from '../utils/playbackOutput';

function formatOffsetMs(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0';
  return String(Math.max(0, Math.round(numeric)));
}

function integerOffsetDraft(raw) {
  const cleaned = String(raw).replace(/[^\d.]/g, '');
  if (!cleaned) return '';
  if (cleaned.includes('.')) {
    const numeric = Number(cleaned);
    if (!Number.isFinite(numeric)) return '';
    return String(Math.max(0, Math.round(numeric)));
  }
  return cleaned.replace(/\D/g, '');
}

/**
 * Recording offset for the current device pair. The number is what gets trimmed
 * from each take. Typing it sets a manual offset. Measure writes a new number
 * into the same field.
 */
function RecordingDelaySection({
  audioSettings,
  setAudioSettings,
  recordingDelay = null,
  onMeasureRecordingDelay = null,
  measuringRecordingDelay = false,
  recordingDelayError = '',
}) {
  const manualMode = audioSettings.recordingOffsetMode === RECORDING_OFFSET_MODES.MANUAL;
  const calibration = recordingDelay?.calibration || null;
  const status = recordingDelay?.status || null;
  const warnings = recordingDelay?.deviceInfo?.warnings || [];
  const canMeasure = typeof onMeasureRecordingDelay === 'function';
  const bluetooth = recordingDelay?.deviceInfo?.bluetooth === true;
  const [draft, setDraft] = useState(null);

  useEffect(() => {
    if (measuringRecordingDelay) setDraft(null);
  }, [measuringRecordingDelay]);

  const storedOffset = manualMode
    ? audioSettings.recordingOffsetMs
    : (calibration && (status === 'measured' || status === 'stale')
      ? calibration.roundTripMs
      : audioSettings.recordingOffsetMs);
  const shownOffset = draft == null ? formatOffsetMs(storedOffset) : draft;

  const commitOffset = (raw) => {
    const numeric = raw === '' ? 0 : Number(raw);
    setAudioSettings((prev) => ({
      ...prev,
      recordingOffsetMode: RECORDING_OFFSET_MODES.MANUAL,
      recordingOffsetMs: Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : 0,
    }));
  };

  return (
    <div className="space-y-2">
      <div>
        <div className="text-xs font-medium text-[var(--player-text-secondary)]">Recording offset</div>
        <p className="mt-1 text-xs text-[var(--player-text-muted)]">
          Milliseconds trimmed from each take so it lines up with the project.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <input
          id="manual-recording-offset-ms"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label="Recording offset (ms)"
          disabled={measuringRecordingDelay}
          className="w-20 rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-2.5 py-1.5 text-sm font-mono text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)] focus:outline-none disabled:cursor-not-allowed disabled:text-[var(--player-text-disabled)]"
          value={shownOffset}
          onFocus={() => setDraft(formatOffsetMs(storedOffset))}
          onChange={(event) => {
            const raw = integerOffsetDraft(event.target.value);
            setDraft(raw);
            commitOffset(raw);
          }}
          onBlur={() => setDraft(null)}
        />
        <span className="text-xs text-[var(--player-text-muted)]">ms</span>
        {canMeasure ? (
          <button
            type="button"
            className="ml-auto rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] disabled:cursor-wait disabled:opacity-60 transition-colors"
            onClick={() => onMeasureRecordingDelay()}
            disabled={measuringRecordingDelay}
            aria-busy={measuringRecordingDelay}
          >
            {measuringRecordingDelay ? 'Measuring…' : 'Latency test'}
          </button>
        ) : null}
      </div>

      {recordingDelayError ? (
        <p className="text-xs text-[var(--player-warning-text)]" role="alert">{recordingDelayError}</p>
      ) : null}
      {warnings.length > 0 ? (
        <ul className="space-y-1 text-xs text-[var(--player-warning-text)]">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function SettingInfoTooltip({ title, description, tuning }) {
  return (
    <span className="relative inline-flex items-center group ml-1 shrink-0 align-middle">
      <span
        tabIndex={0}
        role="button"
        aria-label={`${title} info`}
        className="text-[var(--player-text-muted)] hover:text-[var(--player-accent-text)] transition-colors p-0.5 rounded cursor-help focus:outline-none focus:text-[var(--player-accent-text)]"
      >
        <Info size={14} className="shrink-0" />
      </span>
      <div
        role="tooltip"
        className="player-menu pointer-events-none invisible group-hover:visible group-focus-within:visible opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 w-72 rounded-xl p-3 text-xs text-left"
      >
        <div className="font-semibold text-[var(--player-accent-text)] mb-1">{title}</div>
        <p className="text-[var(--player-text-body)] leading-relaxed mb-2">{description}</p>
        <div className="text-[11px] text-[var(--player-text-muted)] border-t border-[var(--player-border-subtle)] pt-1.5 leading-snug">
          <span className="font-medium text-[var(--player-text-primary)]">How to tune: </span>
          {tuning}
        </div>
      </div>
    </span>
  );
}

function SettingSliderRow({
  label,
  info,
  min,
  max,
  step = 1,
  value,
  onChange,
  disabled = false,
  extraControl = null,
  usePlayerSliders = false,
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitValue = (val) => {
    const num = Number(val);
    if (!Number.isFinite(num)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, num));
    onChange(clamped);
    setDraft(String(clamped));
  };

  return (
    <div className={`grid grid-cols-[130px_1fr_76px] sm:grid-cols-[150px_1fr_80px] items-center gap-3 ${disabled ? 'opacity-40 pointer-events-none' : ''}`}>
      <div className="flex items-center gap-1 min-w-0">
        {extraControl}
        <span className="text-xs text-[var(--player-text-secondary)] truncate" title={label}>{label}</span>
        <SettingInfoTooltip {...info} />
      </div>
      {usePlayerSliders ? (
        <PlayerRangeSlider
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          ariaLabel={label}
          className="w-full h-5"
        />
      ) : (
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full h-1.5 rounded-full bg-[var(--player-slider-track)] cursor-pointer accent-[var(--player-accent)]"
        />
      )}
      <input
        type="number"
        aria-label={`${label} input`}
        min={min}
        max={max}
        step={step}
        value={draft}
        disabled={disabled}
        onChange={(e) => {
          setDraft(e.target.value);
          const num = Number(e.target.value);
          if (Number.isFinite(num)) {
            const clamped = Math.max(min, Math.min(max, num));
            onChange(clamped);
          }
        }}
        onBlur={() => commitValue(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitValue(draft);
            e.currentTarget.blur();
          }
        }}
        className="w-full rounded-lg bg-[var(--player-bg-canvas)] border border-[var(--player-border-default)] px-2 py-1 text-xs text-right font-mono text-[var(--player-text-primary)] focus:outline-none focus:border-[var(--player-accent-border)]"
      />
    </div>
  );
}

export function PlaybackDevicesSettingsPanel({
  audioSettings,
  setAudioSettings,
  audioInputs,
  audioOutputs,
  monoOutputActive = false,
  outputChannelCount = 2,
  recordingDelay = null,
  onMeasureRecordingDelay = null,
  measuringRecordingDelay = false,
  recordingDelayError = '',
  showPlaybackSpeedSettings = false,
  usePlayerSliders = false,
}) {
  const detectedStereoOutput = outputChannelCount > 1;
  const speedSettings = normalizePlaybackSpeedSettings(audioSettings?.playbackSpeedSettings);

  const updateSpeedSettings = (patch) => {
    setAudioSettings((prev) => ({
      ...prev,
      playbackSpeedSettings: normalizePlaybackSpeedSettings({
        ...normalizePlaybackSpeedSettings(prev?.playbackSpeedSettings),
        ...patch,
      }),
    }));
  };

  const handleResetSpeedSettings = () => {
    setAudioSettings((prev) => ({
      ...prev,
      playbackSpeedSettings: { ...DEFAULT_PLAYBACK_SPEED_SETTINGS },
    }));
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-4">
        <div className="mb-3 text-sm font-semibold text-[var(--player-text-primary)]">Input</div>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--player-text-secondary)] mb-1.5">Input device</label>
            <select
              className="w-full rounded-lg bg-[var(--player-bg-canvas)] border border-[var(--player-border-default)] px-3 py-2 text-sm text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)] focus:outline-none"
              value={audioSettings.inputDeviceId}
              onChange={(e) =>
                setAudioSettings((prev) => ({ ...prev, inputDeviceId: e.target.value }))
              }
            >
              <option value="">Default</option>
              {audioInputs.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || `Input ${device.deviceId.slice(0, 6)}`}
                </option>
              ))}
            </select>
          </div>
          <RecordingDelaySection
            audioSettings={audioSettings}
            setAudioSettings={setAudioSettings}
            recordingDelay={recordingDelay}
            onMeasureRecordingDelay={onMeasureRecordingDelay}
            measuringRecordingDelay={measuringRecordingDelay}
            recordingDelayError={recordingDelayError}
          />
        </div>
      </section>

      <section className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-4">
        <div className="mb-3 text-sm font-semibold text-[var(--player-text-primary)]">Output</div>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--player-text-secondary)] mb-1.5">Output device</label>
            <select
              className="w-full rounded-lg bg-[var(--player-bg-canvas)] border border-[var(--player-border-default)] px-3 py-2 text-sm text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)] focus:outline-none"
              value={audioSettings.outputDeviceId}
              onChange={(e) =>
                setAudioSettings((prev) => ({ ...prev, outputDeviceId: e.target.value }))
              }
            >
              <option value="">Default</option>
              {audioOutputs.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || `Output ${device.deviceId.slice(0, 6)}`}
                </option>
              ))}
            </select>
          </div>
          {detectedStereoOutput ? (
            <label className="flex items-center gap-2 text-sm text-[var(--player-text-secondary)] select-none cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
                checked={audioSettings.forceMonoOutput === true}
                onChange={(e) =>
                  setAudioSettings((prev) => ({ ...prev, forceMonoOutput: e.target.checked }))
                }
              />
              <span>Force mono</span>
            </label>
          ) : null}
          <div>
            <label className="block text-xs font-medium text-[var(--player-text-secondary)] mb-1.5">Panning law</label>
            <select
              className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                monoOutputActive
                  ? 'bg-[var(--player-bg-elevated)] border-[var(--player-border-subtle)] text-[var(--player-text-disabled)] cursor-not-allowed'
                  : 'bg-[var(--player-bg-canvas)] border-[var(--player-border-default)] text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)]'
              }`}
              value={String(monoOutputActive ? 0 : audioSettings.stereoPanLawDb)}
              onChange={(e) =>
                setAudioSettings((prev) => ({ ...prev, stereoPanLawDb: Number(e.target.value) }))
              }
              disabled={monoOutputActive}
            >
              {monoOutputActive ? (
                <option value="0">0 dB</option>
              ) : (
                PAN_LAW_OPTIONS_DB.map((value) => (
                  <option key={value} value={value}>
                    {`${value} dB`}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </section>

      {showPlaybackSpeedSettings ? (
        <section className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-sm font-semibold text-[var(--player-text-primary)]">Pitch Preservation Engine (SignalsmithStretch)</div>
            </div>
            <button
              type="button"
              onClick={handleResetSpeedSettings}
              className="rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors shrink-0"
              title="Reset to recommended defaults"
            >
              Reset defaults
            </button>
          </div>

          <div className="space-y-4">
            {/* 1. Processing Target Checkbox */}
            <div>
              <label className="flex items-center gap-2 text-sm text-[var(--player-text-secondary)] select-none cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Process per track stem"
                  className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
                  checked={speedSettings.stretchPerTrack}
                  onChange={(e) => updateSpeedSettings({ stretchPerTrack: e.target.checked })}
                />
                <span className="font-medium text-[var(--player-text-primary)]">Process per track stem</span>
                <SettingInfoTooltip
                  title="Process per track stem"
                  description="Runs SignalsmithStretch on each audio stem separately instead of through the master output mix."
                  tuning="Leave unchecked (Master mix) for standard playback to guarantee phase coherence, eliminate inter-instrument comb filtering, and minimize CPU usage. Enable only if experimenting with individual stem pitch manipulation."
                />
              </label>
            </div>

            {/* 2. Show Pitch Transpose in Player Controls Toggle */}
            <div>
              <label className="flex items-center gap-2 text-sm text-[var(--player-text-secondary)] select-none cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Show pitch transpose"
                  className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
                  checked={speedSettings.showTransposeControl}
                  onChange={(e) => updateSpeedSettings({ showTransposeControl: e.target.checked })}
                />
                <span className="font-medium text-[var(--player-text-primary)]">Show pitch transpose</span>
                <SettingInfoTooltip
                  title="Show pitch transpose"
                  description="Displays a pitch transposition sliderin the player controls sidebar."
                  tuning="Enable to rehearse pieces in different keys or perform fine decimal pitch tuning (e.g. A440 to A432) live during playback."
                />
              </label>
            </div>

            <div className="border-t border-[var(--player-border-subtle)] pt-3 space-y-3">
              {/* 3. Tonality Limit */}
              <SettingSliderRow
                label="tonality limit"
                info={{
                  title: 'Tonality limit',
                  description: 'Frequency ceiling (Hz) separating pitched harmonic tonality from non-tonal noise.',
                  tuning: 'Higher (12,000–20,000 Hz) preserves treble pitch across synths and high solo lines. Lower (4,000–8,000 Hz) keeps cymbals, hi-hats, and vocal sibilance crisp and free of robotic flanging.',
                }}
                min={1000}
                max={20000}
                step={100}
                value={speedSettings.tonalityHz}
                onChange={(tonalityHz) => updateSpeedSettings({ tonalityHz })}
                usePlayerSliders={usePlayerSliders}
              />

              {/* 4. Vocal Formant Compensation */}
              <SettingSliderRow
                label="formant"
                info={{
                  title: 'Vocal formant compensation',
                  description: 'Preserves the acoustic resonances of the vocal tract ("throat size") when shifting pitch, preventing chipmunk or giant voice effects.',
                  tuning: 'Turn checkbox ON for solo vocal rehearsals. Tune the fundamental frequency (Hz) to match the singer: 100–200 Hz for low/male vocals, 250–500 Hz for high/female vocals. Leave OFF for full music mixes.',
                }}
                min={50}
                max={1000}
                step={10}
                value={speedSettings.formantBaseHz}
                onChange={(formantBaseHz) => updateSpeedSettings({ formantBaseHz })}
                usePlayerSliders={usePlayerSliders}
                extraControl={
                  <input
                    type="checkbox"
                    aria-label="Enable vocal formant compensation"
                    className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)] shrink-0 mr-1"
                    checked={speedSettings.formantCompensation}
                    onChange={(e) => updateSpeedSettings({ formantCompensation: e.target.checked })}
                  />
                }
              />

              {/* 5. Block (ms) */}
              <SettingSliderRow
                label="block (ms)"
                info={{
                  title: 'Analysis block size',
                  description: 'The Short-Time Fourier Transform (STFT) window duration in milliseconds.',
                  tuning: 'Lower values (40–80 ms) give sharper rhythmic time resolution and crisper drum transients. Higher values (120–200 ms) give purer frequency resolution for sustained chords, choir vocals, and bass.',
                }}
                min={40}
                max={250}
                step={5}
                value={speedSettings.blockMs}
                onChange={(blockMs) => updateSpeedSettings({ blockMs })}
                usePlayerSliders={usePlayerSliders}
              />

              {/* 6. Overlap */}
              <SettingSliderRow
                label="overlap"
                info={{
                  title: 'Overlap factor',
                  description: 'Number of overlapping analysis frames per STFT block.',
                  tuning: 'Lower values (2x–4x) use minimal CPU, ideal for slower hardware or many stems. Higher values (8x–16x) provide smoother phase alignment and eliminate fluttering artifacts at the cost of higher CPU usage.',
                }}
                min={2}
                max={16}
                step={1}
                value={speedSettings.overlap}
                onChange={(overlap) => updateSpeedSettings({ overlap, highOverlap: overlap >= 8 })}
                usePlayerSliders={usePlayerSliders}
              />
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function DawSettingsPanel({ settings, setSettings }) {
  const update = (patch) => setSettings((prev) => ({ ...prev, ...patch }));
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-[var(--player-text-secondary)] mb-1.5" htmlFor="daw-amplitude-scale">
          Amplitude scale
        </label>
        <select
          id="daw-amplitude-scale"
          aria-label="Waveform amplitude scale"
          className="w-full rounded-lg bg-[var(--player-bg-canvas)] border border-[var(--player-border-default)] px-3 py-2 text-sm text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)] focus:outline-none"
          value={settings.displayMode}
          onChange={(event) => update({ displayMode: event.target.value })}
        >
          <option value="linear">Fixed linear</option>
          <option value="normalized">Project normalized (compatibility)</option>
          <option value="db">Decibels (-60 dB floor)</option>
        </select>
      </div>
      <div className="space-y-3 pt-0.5">
        <label className="flex items-center gap-2.5 text-sm text-[var(--player-text-body)] hover:text-[var(--player-text-primary)] select-none cursor-pointer transition-colors">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
            checked={Boolean(settings.stereo)}
            onChange={(event) => update({ stereo: event.target.checked })}
          />
          <span>Stereo waveforms</span>
        </label>
        <label className="flex items-center gap-2.5 text-sm text-[var(--player-text-body)] hover:text-[var(--player-text-primary)] select-none cursor-pointer transition-colors">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
            checked={settings.showRms}
            onChange={(event) => update({ showRms: event.target.checked })}
          />
          <span>RMS energy</span>
        </label>
        <label className="flex items-center gap-2.5 text-sm text-[var(--player-text-body)] hover:text-[var(--player-text-primary)] select-none cursor-pointer transition-colors">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
            checked={settings.scaleWaveformsByGain !== false}
            onChange={(event) => update({ scaleWaveformsByGain: event.target.checked })}
          />
          <span>Scale waveforms by gain</span>
        </label>
      </div>
    </div>
  );
}

export function ProjectSettingsPanel({
  project,
  onSetPublished,
  onSetAutoPanStrategy,
  onToggleAutoPanInverted,
  onSetAutoPanManualChoirParts,
  onManageAccess = null,
}) {
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2.5 text-sm text-[var(--player-text-body)] hover:text-[var(--player-text-primary)] select-none cursor-pointer transition-colors">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
          checked={Boolean(project?.published)}
          onChange={(e) => onSetPublished(e.target.checked)}
        />
        <span>Publish</span>
      </label>

      <div>
        <label className="block text-xs font-medium text-[var(--player-text-secondary)] mb-1.5">
          Choir auto-pan
        </label>
        <select
          className="w-full rounded-lg bg-[var(--player-bg-canvas)] border border-[var(--player-border-default)] px-3 py-2 text-sm text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)] focus:outline-none"
          value={project?.autoPan?.enabled ? project.autoPan?.strategy : 'off'}
          onChange={(e) => onSetAutoPanStrategy(e.target.value)}
        >
          <option value="off">Off</option>
          {AUTO_PAN_STRATEGIES.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <label className="flex items-center gap-2.5 text-sm text-[var(--player-text-body)] hover:text-[var(--player-text-primary)] select-none cursor-pointer transition-colors">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
          checked={Boolean(project?.autoPan?.inverted)}
          onChange={(e) => onToggleAutoPanInverted(e.target.checked)}
        />
        <span>Inverted Auto Pan</span>
      </label>

      <label className="flex items-center gap-2.5 text-sm text-[var(--player-text-body)] hover:text-[var(--player-text-primary)] select-none cursor-pointer transition-colors">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] accent-[var(--player-accent)]"
          checked={Boolean(project?.autoPan?.manualChoirParts)}
          onChange={(e) => onSetAutoPanManualChoirParts(e.target.checked)}
        />
        <span>Manually select choir parts</span>
      </label>

      {typeof onManageAccess === 'function' ? (
        <div className="pt-2 border-t border-[var(--player-border-subtle)]">
          <button
            type="button"
            onClick={onManageAccess}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
          >
            <span>Manage project access…</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function OfflineStorageSettingsPanel({
  onClearProjectSnapshotCache = null,
  onClearAllSnapshotCache = null,
} = {}) {
  const [capabilities, setCapabilities] = useState(() => getOfflineStorageCapabilities());
  const [storagePersisted, setStoragePersisted] = useState(null);
  const [settings, setSettings] = useState(() => getOfflineStorageSettings());
  const [breakdown, setBreakdown] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [error, setError] = useState('');

  const refreshBreakdown = useCallback(async () => {
    try {
      const next = await getOfflineStorageBreakdown();
      setBreakdown(next);
      setError('');
    } catch (err) {
      setError(err?.message || 'Could not inspect device storage.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void probeOfflineStorageAvailability().then((probe) => {
      if (!active) return;
      setCapabilities(probe.capabilities);
      setStoragePersisted(probe.persisted);
      setSettings(getOfflineStorageSettings());
      if (probe.available) {
        void refreshBreakdown();
      } else {
        setLoading(false);
      }
    });
    const unsubSettings = subscribeOfflineStorageSettings((next) => {
      setSettings(next);
      setCapabilities(getOfflineStorageCapabilities());
      if (getOfflineStorageCapabilities().canStore) {
        void refreshBreakdown();
      }
    });
    const unsubChanges = subscribeOfflineStorageChanges(() => {
      if (getOfflineStorageCapabilities().canStore) {
        void refreshBreakdown();
      }
    });
    return () => {
      active = false;
      unsubSettings();
      unsubChanges();
    };
  }, [refreshBreakdown]);

  const handleRetentionChange = (presetId) => {
    const next = setOfflineStorageRetention(presetId);
    setSettings(next);
    setConfirmClearAll(false);
    if (next.retentionMode === 'forever' && typeof navigator !== 'undefined' && typeof navigator.storage?.persist === 'function') {
      Promise.resolve(navigator.storage.persist())
        .then((granted) => setStoragePersisted(Boolean(granted)))
        .catch(() => {});
    }
    setTimeout(() => { void refreshBreakdown(); }, 150);
  };

  const handleRemoveProject = async (projectId) => {
    setBusyKey(`project:${projectId}`);
    setError('');
    try {
      await evictProjectOfflineStorage(projectId, {
        onClearSnapshotCache: onClearProjectSnapshotCache,
      });
      await refreshBreakdown();
    } catch (err) {
      setError(err?.message || 'Failed to remove project cache.');
    } finally {
      setBusyKey('');
    }
  };

  const handleClearUnassigned = async () => {
    setBusyKey('unassigned');
    setError('');
    try {
      await clearUnassignedOfflineStorage();
      await refreshBreakdown();
    } catch (err) {
      setError(err?.message || 'Failed to remove cached files.');
    } finally {
      setBusyKey('');
    }
  };

  const handleClearAll = async () => {
    setBusyKey('all');
    setError('');
    try {
      await clearAllOfflineStorage({
        onClearAllSnapshots: onClearAllSnapshotCache,
      });
      setConfirmClearAll(false);
      await refreshBreakdown();
    } catch (err) {
      setError(err?.message || 'Failed to clear offline storage.');
    } finally {
      setBusyKey('');
    }
  };

  const canStore = capabilities.canStore;
  const isInstalledRuntime = capabilities.isNative || capabilities.isStandalone;
  const totalBytes = breakdown?.totalBytes || 0;
  const totalMediaBytes = breakdown?.totalMediaBytes || 0;
  const totalWaveformBytes = breakdown?.totalWaveformBytes || 0;
  const unassignedBytes = breakdown?.unassignedBytes || 0;
  const projects = breakdown?.projects || [];
  const hasAnyStored = totalBytes > 0 || projects.length > 0;

  if (!canStore) {
    return (
      <div className="daw-theme space-y-4">
        <div className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-4">
          <div className="flex items-start gap-3">
            <Info size={16} className="mt-0.5 shrink-0 text-[var(--player-accent-text)]" />
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-semibold text-[var(--player-text-primary)]">
                {capabilities.limitationTitle || 'Offline storage isn\'t available in this browser'}
              </div>
              <p className="text-xs text-[var(--player-text-muted)] leading-relaxed">
                {capabilities.limitationMessage}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const showSafariInactivityNotice = Boolean(
    capabilities.hasSafariInactivityEviction
    && capabilities.limitationMessage
    && (
      settings.retentionMode === 'forever'
      || (
        settings.retentionMode === 'ttl'
        && capabilities.safariInactivityCapMs != null
        && Number(settings.retentionMs) > capabilities.safariInactivityCapMs
      )
    )
  );

  const foreverHelperText = isInstalledRuntime || storagePersisted === true
    ? 'Cached clips and waveforms stay on this device until you remove them.'
    : 'Apollo won\'t expire cached audio, though your browser may still clear site data if disk space runs low. Install Apollo as an app for stronger persistence.';

  return (
    <div className="daw-theme space-y-4">
      <div className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-4 space-y-2.5">
        <label
          htmlFor="offline-storage-retention-select"
          className="block text-xs font-medium text-[var(--player-text-secondary)]"
        >
          Keep cached audio on this device
        </label>
        <select
          id="offline-storage-retention-select"
          value={settings.presetId}
          onChange={(event) => handleRetentionChange(event.target.value)}
          disabled={Boolean(busyKey)}
          className="w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-3 py-2 text-sm text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)] focus:outline-none disabled:opacity-50"
        >
          {capabilities.availablePresets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>
        <p className="text-xs text-[var(--player-text-muted)] leading-relaxed">
          {settings.retentionMode === 'none'
            ? 'New audio stays in memory only and is not saved to this device.'
            : settings.retentionMode === 'forever'
              ? foreverHelperText
              : 'Each time a clip is played or opened, its timer resets automatically.'}
        </p>
        {showSafariInactivityNotice ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3 py-2.5 text-xs text-[var(--player-text-secondary)] leading-relaxed">
            <Info size={14} className="mt-0.5 shrink-0 text-[var(--player-accent-text)]" />
            <span>{capabilities.limitationMessage}</span>
          </div>
        ) : null}
        {settings.retentionMode === 'none' && totalBytes > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3 py-2 text-xs text-[var(--player-text-secondary)]">
            <span>{formatStorageBytes(totalBytes)} currently cached from earlier sessions.</span>
            <button
              type="button"
              onClick={handleClearAll}
              disabled={Boolean(busyKey)}
              className="rounded-md border border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] px-2.5 py-1 font-semibold text-[var(--player-danger)] hover:bg-[var(--player-danger-surface)] transition-colors disabled:opacity-50"
            >
              {busyKey === 'all' ? 'Clearing…' : 'Clear now'}
            </button>
          </div>
        ) : null}
      </div>

      <div className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--player-border-subtle)] px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--player-text-primary)]">
              <HardDrive size={15} className="shrink-0 text-[var(--player-text-secondary)]" />
              <span className="tabular-nums">{loading ? 'Calculating…' : formatStorageBytes(totalBytes)}</span>
              {!loading && breakdown?.browserQuotaBytes ? (
                <span className="text-xs font-normal text-[var(--player-text-muted)] tabular-nums">
                  of {formatStorageBytes(breakdown.browserQuotaBytes)} quota
                </span>
              ) : null}
            </div>
            {!loading ? (
              <div className="mt-0.5 text-[11px] text-[var(--player-text-muted)] tabular-nums">
                Audio {formatStorageBytes(totalMediaBytes)} · Waveforms {formatStorageBytes(totalWaveformBytes)}
              </div>
            ) : null}
          </div>

          {hasAnyStored ? (
            confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  disabled={busyKey === 'all'}
                  className="rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={busyKey === 'all'}
                  className="rounded-lg border border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--player-danger)] hover:bg-[var(--player-danger-surface)] transition-colors disabled:opacity-50"
                >
                  {busyKey === 'all' ? 'Clearing…' : 'Confirm clear'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                disabled={Boolean(busyKey)}
                className="rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--player-text-secondary)] hover:border-[var(--player-danger-border)] hover:bg-[var(--player-danger-soft)] hover:text-[var(--player-danger)] transition-colors disabled:opacity-45"
              >
                Clear all
              </button>
            )
          ) : null}
        </div>

        {error ? (
          <div className="border-b border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] px-4 py-2 text-xs text-[var(--player-danger-text)]">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-6 text-xs text-[var(--player-text-muted)]">
            <Loader2 size={14} className="animate-spin" />
            <span>Reading cached projects…</span>
          </div>
        ) : !hasAnyStored ? (
          <div className="px-4 py-6 text-center text-xs text-[var(--player-text-muted)]">
            Nothing stored on this device.
          </div>
        ) : (
          <div className="divide-y divide-[var(--player-border-subtle)]">
            {projects.map((item) => {
              const title = `${item.musicalNumber ? `${item.musicalNumber} - ` : ''}${item.projectName}`;
              const isBusy = busyKey === `project:${item.projectId}`;
              const removeBlocked = item.hasPendingSync || Boolean(busyKey);
              return (
                <div
                  key={item.projectId}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--player-hover)] transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate text-sm font-medium text-[var(--player-text-primary)]" title={title}>
                        {title}
                      </span>
                      {item.hasPendingSync ? (
                        <span className="shrink-0 rounded-full border border-[var(--player-warning-border)] bg-[var(--player-warning-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--player-warning-text)]">
                          Unsynced
                        </span>
                      ) : null}
                      {item.isLocalOnly ? (
                        <span className="shrink-0 rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--player-text-secondary)]">
                          Local
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--player-text-muted)] tabular-nums">
                      {item.showName ? <span className="truncate max-w-[160px]">{item.showName}</span> : null}
                      <span>Used {formatRelativeStorageTime(item.lastUsedAt)}</span>
                      <span>·</span>
                      <span>{formatTimeUntilExpiry(item.expiresAt)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right tabular-nums">
                      <div className="text-xs font-semibold text-[var(--player-text-primary)]">
                        {formatStorageBytes(item.totalBytes)}
                      </div>
                      {item.sharedBytes > 0 ? (
                        <div className="text-[10px] text-[var(--player-text-muted)]">
                          {formatStorageBytes(item.sharedBytes)} shared
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={removeBlocked}
                      onClick={() => handleRemoveProject(item.projectId)}
                      title={
                        item.hasPendingSync
                          ? 'Wait for local changes to sync before removing'
                          : `Remove cached storage for ${title}`
                      }
                      aria-label={`Remove ${title} from device storage`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:border-[var(--player-danger-border)] hover:bg-[var(--player-danger-soft)] hover:text-[var(--player-danger)] transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {isBusy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    </button>
                  </div>
                </div>
              );
            })}

            {unassignedBytes > 0 ? (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--player-hover)] transition-colors">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-[var(--player-text-secondary)]">
                    Other cached audio &amp; waveforms
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--player-text-muted)]">
                    Shared or unattributed offline cache entries
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-xs font-semibold tabular-nums text-[var(--player-text-secondary)]">
                    {formatStorageBytes(unassignedBytes)}
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={handleClearUnassigned}
                    title="Remove other cached media and waveforms"
                    aria-label="Remove other cached audio and waveforms"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)] hover:border-[var(--player-danger-border)] hover:bg-[var(--player-danger-soft)] hover:text-[var(--player-danger)] transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busyKey === 'unassigned' ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
