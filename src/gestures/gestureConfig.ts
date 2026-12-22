/** Gestures AURORA understands. NONE = hand visible but no confident gesture. */
export type GestureName = 'NONE' | 'OPEN_PALM' | 'FIST' | 'PINCH';

/**
 * All gesture thresholds in one place. Distances are normalised by palm size
 * (wrist → middle-finger knuckle), so they hold for any hand size or camera distance.
 * "Enter" thresholds must be crossed to start a gesture; the looser "exit" ones to
 * leave it (hysteresis), which prevents flicker at the boundary.
 */
export interface GestureConfig {
  /** Finger extension (0 curled … 1 straight) mapping, via wrist-distance ratio. */
  ratioCurled: number;
  ratioExtended: number;
  /** Total joint bend (radians) treated as fully curled. */
  bendCurled: number;

  /** FIST: index, middle and ring must all be below this extension… */
  fistFingerMax: number;
  /** …and overall openness below enter (or exit, while already a fist). */
  fistOpenEnter: number;
  fistOpenExit: number;

  /** PINCH: thumb-tip ↔ index-tip distance to start / keep a pinch. */
  pinchEnter: number;
  pinchExit: number;
  /** While pinching, the pinch is held up to this distance as long as the hand stays "C"-shaped. */
  pinchRelease: number;
  /** Index must be at least this extended — this is what separates a pinch from a fist. */
  pinchMinIndex: number;
  /** Mean extension of middle/ring/pinky above which a held pinch turns into an open palm. */
  pinchOthersMax: number;
  /** Pinch distance mapped to dispersion intensity 0 → 1. */
  pinchRangeMin: number;
  pinchRangeMax: number;

  /** OPEN_PALM: openness to start / keep, and minimum extended fingers. */
  openEnter: number;
  openExit: number;
  openMinFingers: number;
  /** Openness mapped to explosion intensity 0 → 1. */
  openRangeMin: number;
  openRangeMax: number;
  /** Extra explosion intensity from raising the hand (per unit of frame height above centre). */
  verticalBoost: number;

  /** A new gesture must persist this long before it is accepted. */
  confirmMs: number;
  /** Minimum time between two accepted gesture changes. */
  cooldownMs: number;
  /** A hand showing no recognisable gesture for this long becomes NONE. */
  noneMs: number;
}

export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  ratioCurled: 0.95,
  ratioExtended: 1.45,
  bendCurled: 2.6,

  fistFingerMax: 0.38,
  fistOpenEnter: 0.32,
  fistOpenExit: 0.42,

  pinchEnter: 0.3,
  pinchExit: 0.42,
  pinchRelease: 1.5,
  pinchMinIndex: 0.3,
  pinchOthersMax: 0.35,
  pinchRangeMin: 0.25,
  pinchRangeMax: 1.15,

  openEnter: 0.68,
  openExit: 0.56,
  openMinFingers: 3,
  openRangeMin: 0.56,
  openRangeMax: 0.95,
  verticalBoost: 0.6,

  confirmMs: 140,
  cooldownMs: 260,
  noneMs: 450,
};
