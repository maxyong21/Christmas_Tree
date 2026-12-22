import { AUDIO_CONFIG, type AudioConfig, type AudioPreferences, type MusicTrack, type SfxName } from './audioConfig';

/** Browser features the manager needs — replaced by fakes in unit tests. */
export interface AudioDeps {
  /** Returns null when Web Audio is unavailable. */
  createContext: () => AudioContext | null;
  fetchFile: (url: string) => Promise<ArrayBuffer>;
  loadPreferences: () => Partial<AudioPreferences>;
  savePreferences: (p: AudioPreferences) => void;
  random: () => number;
}

/** Immutable view for the UI; a new object is created on every change. */
export interface AudioSnapshot extends AudioPreferences {
  /** Music is switched on: it plays now, or will at the next celebration. */
  musicEnabled: boolean;
  musicPlaying: boolean;
  /** A soundtrack belongs to the current scene (playing, paused or finished). */
  hasCue: boolean;
  /** The browser is withholding sound until the user interacts with the page. */
  blocked: boolean;
  /** The soundtrack could not be loaded or decoded; visuals are unaffected. */
  musicUnavailable: boolean;
}

interface Cue {
  track: MusicTrack;
  /** Where the track should be right now, in seconds — used when joining late. */
  position: () => number;
  fadeIn: number;
  /** Set when the user paused this cue. */
  pausedAt: number | null;
}

interface MusicVoice {
  track: MusicTrack;
  source: AudioBufferSourceNode;
  gain: GainNode;
  startedAt: number;
  offset: number;
  stoppingSince: number | null;
}

const clamp01 = (v: number, fallback: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
/** Perceptual volume curve: the slider's middle sounds like half as loud. */
export const volumeToGain = (v: number) => v * v;

/**
 * Owns the single AudioContext:  music bus ─┐
 *                                sfx bus ───┴─► master (mute) ─► limiter ─► analyser ─► speakers
 *
 * Music is a *cue*: the scene says what should be playing, and the manager plays it whenever it
 * can (unlocked, loaded, enabled), joining part-way if it becomes possible late. Audio problems
 * never throw into the scene.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private master!: GainNode;
  private analyser!: AnalyserNode;
  private meter: Float32Array<ArrayBuffer> | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly failed = new Set<string>();
  private cue: Cue | null = null;
  private voice: MusicVoice | null = null;
  /** Every music source still sounding, including ones fading out. */
  private readonly sounding = new Set<MusicVoice>();
  private readonly effects = new Set<{ name: SfxName; source: AudioBufferSourceNode }>();
  private readonly lastPlayed = new Map<SfxName, number>();
  private readonly listeners = new Set<() => void>();
  private prefs: AudioPreferences;
  private musicEnabled = true;
  private blocked = false;
  private hidden = false;
  private snapshot: AudioSnapshot;
  private musicStarts = 0;

  constructor(
    private readonly deps: AudioDeps,
    readonly config: AudioConfig = AUDIO_CONFIG,
  ) {
    const d = config.defaults;
    const saved = deps.loadPreferences();
    this.prefs = {
      musicVolume: clamp01(saved.musicVolume ?? d.musicVolume, d.musicVolume),
      sfxVolume: clamp01(saved.sfxVolume ?? d.sfxVolume, d.sfxVolume),
      muted: typeof saved.muted === 'boolean' ? saved.muted : d.muted,
      sfxEnabled: typeof saved.sfxEnabled === 'boolean' ? saved.sfxEnabled : d.sfxEnabled,
    };
    this.snapshot = this.buildSnapshot();
  }

  // ───────────── State for the UI (useSyncExternalStore-compatible) ─────────────

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  private buildSnapshot(): AudioSnapshot {
    return {
      ...this.prefs,
      musicEnabled: this.musicEnabled,
      musicPlaying: this.voice !== null && this.voice.stoppingSince === null,
      hasCue: this.cue !== null,
      blocked: this.blocked,
      musicUnavailable: Object.values(this.config.music).some((m) => this.failed.has(m.url)),
    };
  }

  private emit() {
    const next = this.buildSnapshot();
    const keys = Object.keys(next) as (keyof AudioSnapshot)[];
    if (keys.every((k) => next[k] === this.snapshot[k])) return;
    this.snapshot = next;
    this.listeners.forEach((l) => l());
  }

  // ───────────── Context lifecycle ─────────────

  /** Call from a user gesture (click / key): creates or resumes the context and loads the files. */
  unlock() {
    if (!this.ctx && !this.createGraph()) return;
    this.preload();
    this.resume();
  }

  private createGraph(): boolean {
    let ctx: AudioContext | null;
    try {
      ctx = this.deps.createContext();
    } catch {
      ctx = null;
    }
    if (!ctx) return false;
    this.ctx = ctx;
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.master = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    this.musicBus.gain.value = volumeToGain(this.prefs.musicVolume);
    this.sfxBus.gain.value = volumeToGain(this.prefs.sfxVolume);
    this.master.gain.value = this.prefs.muted ? 0 : this.config.masterGain;
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.master.connect(limiter);
    limiter.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    ctx.onstatechange = () => this.onContextState();
    return true;
  }

  private get running() {
    return this.ctx?.state === 'running';
  }

  private resume() {
    const ctx = this.ctx;
    if (!ctx || this.hidden) return;
    if (this.running) {
      this.onContextState();
      return;
    }
    // Where autoplay is blocked this promise may stay pending; onstatechange reports success.
    ctx.resume().then(
      () => this.onContextState(),
      () => {},
    );
  }

  private onContextState() {
    if (this.running) {
      this.blocked = false;
      this.syncMusic();
    }
    this.emit();
  }

  /** Shows the "enable sound" prompt if the browser is still holding the context back. */
  checkBlocked() {
    if (this.hidden || this.running) return;
    // Without a context either nothing was unlocked yet or Web Audio is missing; only the former can be fixed.
    if (!this.ctx && !this.createGraph()) return;
    this.resume();
    if (!this.running) {
      this.blocked = true;
      this.emit();
    }
  }

  /** The scene freezes in a hidden tab, so the sound pauses with it and stays in sync. */
  setHidden(hidden: boolean) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    if (hidden) void this.ctx?.suspend().catch(() => {});
    else this.resume();
  }

  // ───────────── Loading ─────────────

  private preload() {
    for (const m of Object.values(this.config.music)) void this.load(m.url);
    for (const s of Object.values(this.config.sfx)) for (const url of s.urls) void this.load(url);
  }

  /** Never rejects: a missing or broken file is remembered and simply stays silent. */
  private load(url: string): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.buffers.has(url)) return Promise.resolve();
    const running = this.loading.get(url);
    if (running) return running;
    const job = (async () => {
      try {
        const buffer = await ctx.decodeAudioData(await this.deps.fetchFile(url));
        if (this.ctx !== ctx) return; // disposed meanwhile
        this.buffers.set(url, buffer);
        this.failed.delete(url);
      } catch (e) {
        if (this.ctx !== ctx) return;
        this.failed.add(url);
        console.warn(`[audio] ${url} could not be loaded; continuing without it.`, e);
      } finally {
        if (this.ctx === ctx) this.loading.delete(url);
      }
      this.syncMusic();
      this.emit();
    })();
    this.loading.set(url, job);
    return job;
  }

  // ───────────── Music ─────────────

  /**
   * Makes `track` the current music. Asking again for the track that is already playing does
   * nothing; a different track crossfades.
   * @param position where the track should be now (for joining late); defaults to its start
   */
  playMusic(track: MusicTrack, position: () => number = () => 0, fadeIn = 0) {
    const ctx = this.ctx;
    const v = this.voice;
    if (ctx && v && v.track === track) {
      if (v.stoppingSince === null) return;
      if (ctx.currentTime - v.stoppingSince < this.config.reviveWindow) {
        // A flicker: undo the fade-out instead of starting over.
        v.stoppingSince = null;
        v.source.stop(ctx.currentTime + v.source.buffer!.duration + 1);
        this.ramp(v.gain.gain, this.config.music[track].gain, this.config.fades.pause);
        this.cue = { track, position, fadeIn, pausedAt: null };
        this.emit();
        return;
      }
    }
    this.cue = { track, position, fadeIn, pausedAt: null };
    this.fadeOutVoice(this.config.fades.crossfade);
    if (ctx && !this.running) this.checkBlocked();
    this.syncMusic();
    this.emit();
  }

  /** Fades the music out and forgets it. */
  stopMusic(fade = this.config.fades.scatterOut) {
    this.cue = null;
    this.fadeOutVoice(fade);
    this.emit();
  }

  /** Starts the current cue if everything it needs is available. */
  private syncMusic() {
    const cue = this.cue;
    if (!cue || !this.musicEnabled || !this.running) return;
    if (this.voice && this.voice.stoppingSince === null) return;
    const buffer = this.buffers.get(this.config.music[cue.track].url);
    if (!buffer) {
      if (!this.failed.has(this.config.music[cue.track].url)) void this.load(this.config.music[cue.track].url);
      return;
    }
    const at = cue.pausedAt ?? cue.position();
    if (at >= buffer.duration) return;
    // Small offsets are start-up latency: keep the attack rather than cutting into it.
    this.startVoice(cue, buffer, at < 0.15 ? 0 : at);
    cue.pausedAt = null;
  }

  private startVoice(cue: Cue, buffer: AudioBuffer, offset: number) {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const level = this.config.music[cue.track].gain;
    const fade = offset > 0 ? this.config.fades.pause : cue.fadeIn;
    const t = ctx.currentTime;
    source.buffer = buffer;
    if (fade > 0) {
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level, t + fade);
    } else {
      gain.gain.setValueAtTime(level, t);
    }
    source.connect(gain);
    gain.connect(this.musicBus);
    const voice: MusicVoice = { track: cue.track, source, gain, startedAt: t, offset, stoppingSince: null };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.sounding.delete(voice);
      if (this.voice === voice) {
        this.voice = null;
        this.emit();
      }
    };
    source.start(t, offset);
    this.sounding.add(voice);
    this.voice = voice;
    this.musicStarts++;
  }

  private fadeOutVoice(fade: number) {
    const v = this.voice;
    const ctx = this.ctx;
    if (!v || !ctx || v.stoppingSince !== null) return;
    v.stoppingSince = ctx.currentTime;
    this.ramp(v.gain.gain, 0, fade);
    v.source.stop(ctx.currentTime + fade + 0.02);
  }

  private ramp(param: AudioParam, to: number, seconds: number) {
    const t = this.ctx!.currentTime;
    const from = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(from, t);
    param.linearRampToValueAtTime(to, t + Math.max(seconds, 0.01));
  }

  /** Seconds into the sounding track, or null when nothing is playing. */
  getMusicPosition(): number | null {
    const v = this.voice;
    return v && this.ctx && v.stoppingSince === null ? v.offset + this.ctx.currentTime - v.startedAt : null;
  }

  /**
   * The play / pause button. During a celebration it pauses, resumes from the same place, or
   * replays a finished track. Before one, it switches the upcoming music off or on.
   */
  toggleMusic() {
    this.unlock();
    if (this.snapshot.musicPlaying) {
      const at = this.getMusicPosition();
      if (this.cue) this.cue.pausedAt = at;
      this.musicEnabled = false;
      this.fadeOutVoice(this.config.fades.pause);
    } else if (this.cue) {
      const buffer = this.buffers.get(this.config.music[this.cue.track].url);
      const at = this.cue.pausedAt ?? this.cue.position();
      const finished = buffer !== undefined && at >= buffer.duration - 0.05;
      if (this.musicEnabled && !finished) {
        this.musicEnabled = false; // waiting for the file or the browser: switch off
      } else {
        this.musicEnabled = true;
        if (finished) this.cue.pausedAt = 0;
        this.syncMusic();
      }
    } else {
      this.musicEnabled = !this.musicEnabled;
    }
    this.emit();
  }

  // ───────────── Sound effects ─────────────

  /** Plays an effect once. @param pan −1 left … 1 right @param size 0..1 loudness factor */
  playSfx(name: SfxName, pan = 0, size = 1): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.running || !this.prefs.sfxEnabled) return false;
    const c = this.config.sfx[name];
    const t = ctx.currentTime;
    if (t - (this.lastPlayed.get(name) ?? -Infinity) < c.minInterval) return false;
    let voices = 0;
    for (const e of this.effects) if (e.name === name) voices++;
    if (voices >= c.maxVoices) return false;
    const buffer = this.buffers.get(c.urls[Math.floor(this.deps.random() * c.urls.length) % c.urls.length]);
    if (!buffer) return false;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    source.buffer = buffer;
    source.playbackRate.value = 1 + (this.deps.random() * 2 - 1) * c.rateJitter;
    gain.gain.value = c.gain * Math.min(1, Math.max(0, size));
    panner.pan.value = Math.min(1, Math.max(-1, pan));
    source.connect(gain);
    gain.connect(panner);
    panner.connect(this.sfxBus);
    const entry = { name, source };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      panner.disconnect();
      this.effects.delete(entry);
    };
    source.start();
    this.effects.add(entry);
    this.lastPlayed.set(name, t);
    return true;
  }

  // ───────────── Controls ─────────────

  private updatePrefs(change: Partial<AudioPreferences>) {
    this.prefs = { ...this.prefs, ...change };
    this.deps.savePreferences(this.prefs);
    if (this.ctx) {
      const { control } = this.config.fades;
      this.ramp(this.musicBus.gain, volumeToGain(this.prefs.musicVolume), control);
      this.ramp(this.sfxBus.gain, volumeToGain(this.prefs.sfxVolume), control);
      this.ramp(this.master.gain, this.prefs.muted ? 0 : this.config.masterGain, control);
    }
    this.emit();
  }

  setMusicVolume(v: number) {
    this.updatePrefs({ musicVolume: clamp01(v, this.prefs.musicVolume) });
  }
  setSfxVolume(v: number) {
    this.updatePrefs({ sfxVolume: clamp01(v, this.prefs.sfxVolume) });
  }
  setMuted(muted: boolean) {
    this.updatePrefs({ muted });
  }
  toggleMuted() {
    this.setMuted(!this.prefs.muted);
  }

  setSfxEnabled(sfxEnabled: boolean) {
    this.updatePrefs({ sfxEnabled });
    if (!sfxEnabled) for (const e of [...this.effects]) e.source.stop();
  }

  // ───────────── Diagnostics and cleanup ─────────────

  getDiagnostics() {
    let rms = 0;
    if (this.ctx) {
      this.meter ??= new Float32Array(this.analyser.fftSize);
      this.analyser.getFloatTimeDomainData(this.meter);
      for (const s of this.meter) rms += s * s;
      rms = Math.sqrt(rms / this.meter.length);
    }
    return {
      context: this.ctx?.state ?? 'none',
      track: this.voice && this.voice.stoppingSince === null ? this.voice.track : null,
      position: this.getMusicPosition(),
      /** Music sources started since the page opened. */
      musicStarts: this.musicStarts,
      musicVoices: this.sounding.size,
      loaded: this.buffers.size,
      failed: [...this.failed],
      rms,
    };
  }

  /** Stops everything and releases the context. unlock() may be called again afterwards. */
  dispose() {
    const ctx = this.ctx;
    this.cue = null;
    for (const v of this.sounding) {
      v.source.onended = null;
      v.source.stop();
      v.source.disconnect();
      v.gain.disconnect();
    }
    for (const e of this.effects) {
      e.source.onended = null;
      e.source.stop();
      e.source.disconnect();
    }
    this.sounding.clear();
    this.effects.clear();
    this.voice = null;
    this.buffers.clear();
    this.loading.clear();
    this.failed.clear();
    this.lastPlayed.clear();
    this.blocked = false;
    this.ctx = null;
    if (ctx) {
      ctx.onstatechange = null;
      void ctx.close().catch(() => {});
    }
    this.emit();
  }
}
