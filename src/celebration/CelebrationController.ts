import { createRng, lerp, smoothstep } from '../utils/math';
import type { ParticleState, StateChangeSource } from '../particles/ParticleEngine';
import { DEFAULT_CELEBRATION_CONFIG, type CelebrationConfig } from './celebrationConfig';

/** What the controller observes on the particle engine (the real engine satisfies this). */
export interface CelebrationEngine {
  getState(): ParticleState;
  readonly explode: number;
  readonly disperse: number;
  readonly scatter: number;
  onStateChange(listener: (state: ParticleState, previous: ParticleState, source: StateChangeSource) => void): () => void;
}

/** Receives launch requests; implemented by the fireworks renderer. */
export interface FireworksLauncher {
  /**
   * @param seed   deterministic random value in [0, 1) choosing the shell's look and position
   * @param stage  where in the show the shell is fired — bigger shells open the show
   */
  launch(seed: number, stage: 'opening' | 'main' | 'ambient'): void;
}

export type CelebrationPhase = 'idle' | 'playing' | 'fading';

export interface CelebrationSnapshot {
  phase: CelebrationPhase;
  /** Whether "MERRY CHRISTMAS" should be shown. */
  messageVisible: boolean;
  /** Number of celebrations started so far. */
  count: number;
  /** A qualifying assembly is under way and will start a celebration when it completes. */
  pending: boolean;
}

type Listener = (snapshot: CelebrationSnapshot) => void;

/**
 * Turns particle-engine transitions into a once-per-assembly Christmas celebration:
 *
 *  1. The celebration is *armed* once the particles have really scattered (weight ≥ armThreshold).
 *  2. A transition into TREE from an allowed state/source marks it *pending*.
 *  3. When the assembly completes (scatter ≤ assembledThreshold) it *plays*: opening salvo,
 *     main show, taper to an ambient rate; the message appears after messageDelay and stays.
 *  4. Leaving TREE during the show fades it out; a new full scatter re-arms it.
 *
 * Holding a fist never changes the engine state, so it cannot restart the show; a flicker out
 * of TREE and back does not move the particles far enough to re-arm it.
 * Pure TypeScript and allocation-free per frame — unit tested without a renderer.
 */
export class CelebrationController {
  private phase: CelebrationPhase = 'idle';
  private armed = false;
  private pending = false;
  private elapsed = 0;
  private sinceLastStart = Infinity;
  private nextLaunchAt = 0;
  private openingFired = 0;
  private messageVisible = false;
  private count = 0;
  private launches = 0;
  private launcher: FireworksLauncher | null = null;
  private readonly rng: () => number;
  private readonly listeners = new Set<Listener>();
  private readonly snapshot: CelebrationSnapshot = { phase: 'idle', messageVisible: false, count: 0, pending: false };
  private readonly unsubscribe: () => void;
  readonly config: CelebrationConfig;

  constructor(
    private readonly engine: CelebrationEngine,
    config: Partial<CelebrationConfig> = {},
    seed = 1225,
  ) {
    this.config = { ...DEFAULT_CELEBRATION_CONFIG, ...config };
    this.rng = createRng(seed);
    this.unsubscribe = engine.onStateChange((state, previous, source) => this.onStateChange(state, previous, source));
  }

  setLauncher(launcher: FireworksLauncher | null) {
    this.launcher = launcher;
  }

  getPhase() {
    return this.phase;
  }
  /** Seconds since the current celebration started. */
  getElapsed() {
    return this.elapsed;
  }
  getCount() {
    return this.count;
  }
  /** Total shells requested (diagnostics / tests). */
  getLaunches() {
    return this.launches;
  }
  isArmed() {
    return this.armed;
  }
  isPending() {
    return this.pending;
  }
  isMessageVisible() {
    return this.messageVisible;
  }

  onChange(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private onStateChange(state: ParticleState, previous: ParticleState, source: StateChangeSource) {
    const c = this.config;
    const wasPending = this.pending;
    if (state === 'TREE') {
      this.pending = this.armed && c.triggerFrom.includes(previous) && c.triggerSources.includes(source);
      if (this.pending !== wasPending) this.emit();
      return;
    }
    // Leaving the tree: nothing pending any more, and a running show fades out.
    this.pending = false;
    if (this.phase === 'playing') {
      this.phase = 'fading';
      this.elapsed = 0;
      this.messageVisible = false;
      this.emit();
    } else if (wasPending) {
      this.emit();
    }
  }

  /** Advance by dt seconds; call once per frame after the particle engine has updated. */
  update(dt: number) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const c = this.config;
    this.sinceLastStart += dt;

    // Arm once the particles have genuinely scattered.
    const scattered = Math.max(
      c.triggerFrom.includes('DISPERSED') ? this.engine.disperse : 0,
      c.triggerFrom.includes('EXPLODED') ? this.engine.explode : 0,
    );
    if (scattered >= c.armThreshold) this.armed = true;

    if (
      this.pending &&
      this.engine.getState() === 'TREE' &&
      this.engine.scatter <= c.assembledThreshold &&
      this.sinceLastStart >= c.minInterval
    ) {
      this.start();
    }

    if (this.phase === 'fading') {
      this.elapsed += dt;
      if (this.elapsed >= c.fadeDuration) {
        this.phase = 'idle';
        this.emit();
      }
      return;
    }
    if (this.phase !== 'playing') return;

    this.elapsed += dt;
    const t = this.elapsed;

    if (!this.messageVisible && t >= c.messageDelay) {
      this.messageVisible = true;
      this.emit();
    }

    // Launch schedule: catch up if a long frame skipped past several launch times.
    let guard = 0;
    while (t >= this.nextLaunchAt && guard++ < 8) {
      if (this.openingFired < c.openingShells) {
        this.fire('opening');
        this.openingFired++;
        this.nextLaunchAt += this.openingFired < c.openingShells ? c.openingGap : c.mainIntervalMin;
        continue;
      }
      const interval = this.intervalAt(this.nextLaunchAt);
      if (interval <= 0) {
        this.nextLaunchAt = Infinity;
        break;
      }
      this.fire(this.nextLaunchAt < c.mainDuration ? 'main' : 'ambient');
      this.nextLaunchAt += interval;
    }
  }

  /** Launch interval at show time t (0 = stop). */
  private intervalAt(t: number): number {
    const c = this.config;
    const main = lerp(c.mainIntervalMin, c.mainIntervalMax, this.rng());
    if (t < c.mainDuration) return main;
    const k = smoothstep(0, 1, (t - c.mainDuration) / Math.max(c.taperDuration, 1e-6));
    if (c.ambientIntervalMax <= 0) return k >= 1 ? 0 : lerp(main, c.mainIntervalMax * 3, k);
    const ambient = lerp(c.ambientIntervalMin, c.ambientIntervalMax, this.rng());
    return lerp(main, ambient, k);
  }

  private fire(stage: 'opening' | 'main' | 'ambient') {
    this.launches++;
    this.launcher?.launch(this.rng(), stage);
  }

  private start() {
    this.pending = false;
    this.armed = false;
    this.phase = 'playing';
    this.elapsed = 0;
    this.sinceLastStart = 0;
    this.nextLaunchAt = 0;
    this.openingFired = 0;
    this.messageVisible = this.config.messageDelay <= 0;
    this.count++;
    this.emit();
  }

  private emit() {
    const s = this.snapshot;
    s.phase = this.phase;
    s.messageVisible = this.messageVisible;
    s.count = this.count;
    s.pending = this.pending;
    this.listeners.forEach((l) => l(s));
  }

  dispose() {
    this.unsubscribe();
    this.listeners.clear();
    this.launcher = null;
  }
}
