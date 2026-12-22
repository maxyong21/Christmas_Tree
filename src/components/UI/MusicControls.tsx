import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Music, Pause, Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { audio } from '../../audio/audio';
import type { AudioSnapshot } from '../../audio/AudioManager';

const useAudio = () => useSyncExternalStore(audio.subscribe, audio.getSnapshot);

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60';

function statusText(s: AudioSnapshot) {
  if (s.musicUnavailable) return 'Soundtrack unavailable';
  if (s.blocked) return 'Click to enable sound';
  if (s.musicPlaying) return 'Now playing';
  if (!s.musicEnabled) return s.hasCue ? 'Paused' : 'Music is off';
  return s.hasCue ? 'Ready to replay' : 'Plays with the celebration';
}

function Slider({ label, value, disabled, onChange }: { label: string; value: number; disabled?: boolean; onChange: (v: number) => void }) {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div className={`flex items-center gap-3 transition-opacity ${disabled ? 'opacity-40' : ''}`}>
      <label htmlFor={id} className="w-12 text-[0.66rem] text-warm/80">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        value={percent}
        disabled={disabled}
        aria-label={`${label} volume`}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        // Give the keyboard back to the scene (R, Space, H …) after a mouse drag.
        onPointerUp={(e) => e.currentTarget.blur()}
        className={`h-1 min-w-0 flex-1 cursor-pointer rounded-full accent-gold ${FOCUS}`}
      />
      <span className="w-6 text-right text-[0.6rem] tabular-nums text-muted/70">{percent}</span>
    </div>
  );
}

/** Top-right sound button and its small panel: music, effects, volumes and mute. */
export function MusicControls({ interactive }: { interactive: boolean }) {
  const s = useAudio();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const silent = s.muted || (!s.musicEnabled && !s.sfxEnabled);
  const playLabel = s.musicPlaying ? 'Pause music' : s.hasCue ? 'Play music' : s.musicEnabled ? 'Turn music off' : 'Turn music on';

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Sound settings"
        aria-expanded={open}
        title="Sound settings (M mutes)"
        className={`glass grid h-10 w-10 place-items-center rounded-full transition-colors duration-300 hover:border-gold/50 hover:text-champagne ${FOCUS} ${
          open ? 'border-gold/55 text-champagne' : 'text-champagne/80'
        }`}
        data-testid="sound-button"
      >
        {silent ? <VolumeX size={16} strokeWidth={1.5} /> : <Music size={16} strokeWidth={1.5} />}
      </button>

      {open && (
        <section
          className={`glass absolute right-0 top-[calc(100%+0.6rem)] w-60 animate-fade rounded-2xl p-3.5 ${interactive ? '' : 'pointer-events-none'}`}
          style={{ animationDuration: '250ms' }}
          aria-label="Sound"
          data-testid="sound-panel"
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => audio.toggleMusic()}
              aria-label={playLabel}
              title={playLabel}
              disabled={s.musicUnavailable}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border transition-colors duration-300 disabled:opacity-40 ${FOCUS} ${
                s.musicEnabled ? 'border-gold/55 bg-gold/15 text-champagne' : 'border-gold/20 text-muted/70 hover:text-champagne'
              }`}
              data-testid="music-toggle"
            >
              {s.musicPlaying || (s.musicEnabled && !s.hasCue) ? <Pause size={14} strokeWidth={1.6} /> : <Play size={14} strokeWidth={1.6} />}
            </button>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base leading-tight text-champagne">Carol of the Bells</p>
              <p className="truncate text-[0.62rem] text-muted/80" role="status" data-testid="music-status">
                {statusText(s)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => audio.toggleMuted()}
              aria-label={s.muted ? 'Unmute all sound' : 'Mute all sound'}
              aria-pressed={s.muted}
              title={`${s.muted ? 'Unmute' : 'Mute'} (M)`}
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-champagne/80 transition-colors hover:text-champagne ${FOCUS}`}
              data-testid="mute-toggle"
            >
              {s.muted ? <VolumeX size={16} strokeWidth={1.5} /> : <Volume2 size={16} strokeWidth={1.5} />}
            </button>
          </div>

          <div className="mt-3.5 flex flex-col gap-3">
            <Slider label="Music" value={s.musicVolume} onChange={(v) => audio.setMusicVolume(v)} />
            <Slider label="Effects" value={s.sfxVolume} disabled={!s.sfxEnabled} onChange={(v) => audio.setSfxVolume(v)} />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={s.sfxEnabled}
            aria-label="Sound effects"
            onClick={() => audio.setSfxEnabled(!s.sfxEnabled)}
            className={`mt-3.5 flex w-full items-center gap-2 rounded-full border px-3 py-1.5 text-[0.62rem] uppercase tracking-[0.18em] transition-colors duration-300 ${FOCUS} ${
              s.sfxEnabled ? 'border-gold/40 bg-gold/15 text-champagne' : 'border-gold/15 text-muted/70 hover:text-champagne'
            }`}
            data-testid="sfx-toggle"
          >
            <Sparkles size={12} strokeWidth={1.6} />
            <span className="flex-1 text-left">Sound effects</span>
            <span>{s.sfxEnabled ? 'On' : 'Off'}</span>
          </button>
        </section>
      )}
    </div>
  );
}

/** Shown only when the browser withholds sound; the visuals carry on regardless. */
export function SoundPrompt() {
  const s = useAudio();
  if (!s.blocked || s.muted) return null;
  return (
    <button
      type="button"
      onClick={() => audio.unlock()}
      className={`glass fixed left-1/2 top-[clamp(1.1rem,3vh,2.25rem)] z-20 flex -translate-x-1/2 animate-fade items-center gap-2 rounded-full px-5 py-2.5 text-[0.68rem] tracking-[0.12em] text-champagne/90 hover:border-gold/50 hover:text-champagne ${FOCUS}`}
      data-testid="sound-prompt"
    >
      <Volume2 size={14} strokeWidth={1.5} /> Enable sound
    </button>
  );
}
