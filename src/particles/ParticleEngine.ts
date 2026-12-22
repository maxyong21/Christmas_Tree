/**
 * AURORA particle engine — the single source of truth for the tree's
 * interactive state. Pure TypeScript (no three.js), so it can be unit tested and
 * driven by any input: keyboard, HUD buttons or hand gestures.
 *
 * The engine only animates a handful of scalar weights. The actual per-particle
 * motion is computed on the GPU from these weights (see tree.vert.glsl), so
 * update() does no per-particle work and never allocates.
 */

export type ParticleState = 'TREE' | 'EXPLODED' | 'DISPERSED';

export const PARTICLE_STATES: readonly ParticleState[] = ['TREE', 'EXPLODED', 'DISPERSED'];

export interface ParticleEngineOptions {
  /** Spring stiffness (1/s²) for the state weights. Higher = snappier. */
  stiffness: number;
  /** Stiffness for the continuous intensity control (gestures). */
  intensityStiffness: number;
  /** Largest timestep integrated in one update — protects against tab-switch spikes. */
  maxDt: number;
}

export const DEFAULT_ENGINE_OPTIONS: ParticleEngineOptions = {
  stiffness: 9,
  intensityStiffness: 14,
  maxDt: 1 / 20,
};

/** Read-only view of the animated weights, consumed by the renderers each frame. */
export interface ParticleWeights {
  /** 0 = tree, 1 = fully exploded. */
  readonly explode: number;
  /** 0 = tree, 1 = fully dispersed. */
  readonly disperse: number;
  /** Strength multiplier (0..1) applied to the active effect. */
  readonly intensity: number;
  /** max(explode, disperse) — how far the scene is from the assembled tree. */
  readonly scatter: number;
}

/** Who requested a state change — lets features such as the celebration filter by input. */
export type StateChangeSource = 'gesture' | 'keyboard' | 'ui' | 'system';

type Listener = (state: ParticleState, previous: ParticleState, source: StateChangeSource) => void;

/** One critically damped spring channel (value + velocity). */
class Spring {
  value = 0;
  velocity = 0;
  target = 0;

  constructor(initial = 0) {
    this.value = initial;
    this.target = initial;
  }

  /** Semi-implicit integration of a critically damped spring (ζ = 1). */
  step(dt: number, stiffness: number) {
    const omega = Math.sqrt(stiffness);
    // Exact solution of the critically damped oscillator over dt — unconditionally stable.
    const x0 = this.value - this.target;
    const v0 = this.velocity;
    const e = Math.exp(-omega * dt);
    const c = v0 + omega * x0;
    this.value = this.target + (x0 + c * dt) * e;
    this.velocity = (v0 - omega * c * dt) * e;
    // Snap the imperceptible tail (< 0.5 mm in world units) so the scene can go idle.
    if (Math.abs(this.value - this.target) < 5e-4 && Math.abs(this.velocity) < 5e-3) {
      this.value = this.target;
      this.velocity = 0;
    }
  }

  get settled() {
    return this.value === this.target && this.velocity === 0;
  }
}

export class ParticleEngine implements ParticleWeights {
  private state: ParticleState = 'TREE';
  private readonly explodeSpring = new Spring(0);
  private readonly disperseSpring = new Spring(0);
  private readonly intensitySpring = new Spring(1);
  private readonly listeners = new Set<Listener>();
  private readonly options: ParticleEngineOptions;

  constructor(options: Partial<ParticleEngineOptions> = {}) {
    this.options = { ...DEFAULT_ENGINE_OPTIONS, ...options };
  }

  get explode() {
    return this.explodeSpring.value;
  }
  get disperse() {
    return this.disperseSpring.value;
  }
  get intensity() {
    return this.intensitySpring.value;
  }
  get scatter() {
    return Math.max(this.explodeSpring.value, this.disperseSpring.value);
  }
  /** True when every channel has reached its target (renderers may skip work). */
  get settled() {
    return this.explodeSpring.settled && this.disperseSpring.settled && this.intensitySpring.settled;
  }

  getState(): ParticleState {
    return this.state;
  }

  setState(next: ParticleState, source: StateChangeSource = 'system') {
    if (next === this.state) return;
    const previous = this.state;
    this.state = next;
    this.explodeSpring.target = next === 'EXPLODED' ? 1 : 0;
    this.disperseSpring.target = next === 'DISPERSED' ? 1 : 0;
    this.listeners.forEach((l) => l(next, previous, source));
  }

  /**
   * Switches to a state instantly, without animating (e.g. the initial scene).
   * Listeners are notified like a normal change.
   */
  jumpTo(next: ParticleState, source: StateChangeSource = 'system') {
    const previous = this.state;
    this.state = next;
    for (const [spring, target] of [
      [this.explodeSpring, next === 'EXPLODED' ? 1 : 0],
      [this.disperseSpring, next === 'DISPERSED' ? 1 : 0],
      [this.intensitySpring, 1],
    ] as const) {
      spring.target = target;
      spring.value = target;
      spring.velocity = 0;
    }
    if (previous !== next) this.listeners.forEach((l) => l(next, previous, source));
  }

  /** Continuous strength of the active effect, e.g. how open the hand is. Clamped to [0, 1]. */
  setIntensity(value: number) {
    this.intensitySpring.target = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
  }

  /** Reassemble the tree at full intensity (keyboard R, closed fist). */
  assemble(source: StateChangeSource = 'system') {
    this.setIntensity(1);
    this.setState('TREE', source);
  }

  /** TREE → EXPLODED → DISPERSED → TREE (keyboard Space). */
  cycle(source: StateChangeSource = 'system'): ParticleState {
    const i = PARTICLE_STATES.indexOf(this.state);
    this.setIntensity(1);
    this.setState(PARTICLE_STATES[(i + 1) % PARTICLE_STATES.length], source);
    return this.state;
  }

  /** Advance the animation; call once per rendered frame with the frame delta in seconds. */
  update(dt: number) {
    if (!(dt > 0)) return;
    const step = Math.min(dt, this.options.maxDt);
    this.explodeSpring.step(step, this.options.stiffness);
    this.disperseSpring.step(step, this.options.stiffness);
    this.intensitySpring.step(step, this.options.intensityStiffness);
  }

  /** Subscribe to discrete state changes (not per-frame). Returns an unsubscribe function. */
  onStateChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** Shared engine instance used by the scene, keyboard, HUD and gesture controller. */
export const particleEngine = new ParticleEngine();
