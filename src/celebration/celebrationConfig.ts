import type { ParticleState, StateChangeSource } from '../particles/ParticleEngine';

/**
 * Every timing and trigger rule of the Christmas celebration, in one place.
 * Times are in seconds.
 */
export interface CelebrationConfig {
  /** Particle state shown when the experience opens. */
  initialState: ParticleState;

  // — Trigger rules
  /** A celebration plays when the tree is assembled coming from one of these states. */
  triggerFrom: readonly ParticleState[];
  /** Which inputs may trigger it (fist = 'gesture', R / Space = 'keyboard', HUD buttons = 'ui'). */
  triggerSources: readonly StateChangeSource[];
  /**
   * The particles must really have scattered (disperse/explode weight at least this high)
   * since the last celebration. A brief flicker out of TREE barely moves the particles,
   * so it cannot re-arm the celebration.
   */
  armThreshold: number;
  /** Assembly counts as complete when the scatter weight falls below this. */
  assembledThreshold: number;
  /** Minimum time between two celebration starts. */
  minInterval: number;

  // — Timeline (from the moment assembly completes)
  /** "MERRY CHRISTMAS" starts to appear after this delay. */
  messageDelay: number;
  /** Shells fired immediately as an opening salvo, and the gap between them. */
  openingShells: number;
  openingGap: number;
  /** Main show: duration and random launch interval range. */
  mainDuration: number;
  mainIntervalMin: number;
  mainIntervalMax: number;
  /** After the main show, the launch interval eases out to the ambient rate over this time. */
  taperDuration: number;
  /** Ambient (final display) launch interval range. 0 = stop launching after the taper. */
  ambientIntervalMin: number;
  ambientIntervalMax: number;
  /** After a cancelled celebration (tree scattered again), time until it is fully idle. */
  fadeDuration: number;
}

export const DEFAULT_CELEBRATION_CONFIG: CelebrationConfig = {
  initialState: 'DISPERSED',

  // Any scattered state: a closed fist celebrates after a pinch and after an open palm.
  triggerFrom: ['DISPERSED', 'EXPLODED'],
  triggerSources: ['gesture', 'keyboard', 'ui'],
  armThreshold: 0.6,
  // Reached ≈ 2.2 s after the fist closes with the engine's default spring.
  assembledThreshold: 0.01,
  minInterval: 4,

  messageDelay: 0.8,
  openingShells: 3,
  openingGap: 0.28,
  // The fireworks follow the soundtrack: full through its climaxes, then thinning until it ends.
  mainDuration: 24,
  mainIntervalMin: 0.45,
  mainIntervalMax: 0.95,
  taperDuration: 40,
  ambientIntervalMin: 0,
  ambientIntervalMax: 0,
  fadeDuration: 1.5,
};
