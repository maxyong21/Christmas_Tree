import { DEFAULT_GESTURE_CONFIG, type GestureConfig, type GestureName } from './gestureConfig';
import type { HandFeatures } from './handFeatures';

/**
 * Single-frame classification. `current` is the currently accepted gesture and
 * selects the looser "exit" thresholds (hysteresis).
 *
 * Priority FIST > PINCH > OPEN_PALM. A pinch requires a reasonably extended
 * index finger while a fist requires a curled one, so the two can never both match.
 */
export function classifyGesture(
  f: HandFeatures,
  current: GestureName = 'NONE',
  c: GestureConfig = DEFAULT_GESTURE_CONFIG,
): GestureName {
  const fistOpen = current === 'FIST' ? c.fistOpenExit : c.fistOpenEnter;
  const isFist =
    f.index < c.fistFingerMax && f.middle < c.fistFingerMax && f.ring < c.fistFingerMax && f.openness < fistOpen;
  if (isFist) return 'FIST';

  if (f.index >= c.pinchMinIndex) {
    const contact = f.pinchDistance < (current === 'PINCH' ? c.pinchExit : c.pinchEnter);
    // Once pinching, the user can open thumb and index apart to dial dispersion,
    // as long as the other three fingers stay tucked.
    const others = (f.middle + f.ring + f.pinky) / 3;
    const held = current === 'PINCH' && f.pinchDistance < c.pinchRelease && others < c.pinchOthersMax;
    if (contact || held) return 'PINCH';
  }

  const open = f.openness > (current === 'OPEN_PALM' ? c.openExit : c.openEnter);
  if (open && f.extendedFingers >= c.openMinFingers) return 'OPEN_PALM';

  return 'NONE';
}

export interface RecognizerResult {
  /** Debounced, stable gesture — drive the scene with this. */
  gesture: GestureName;
  /** This frame's raw classification (for diagnostics). */
  raw: GestureName;
  /** True on the frame the stable gesture changed. */
  changed: boolean;
}

/**
 * Temporal stabiliser around classifyGesture: a candidate gesture must persist
 * for `confirmMs` (`noneMs` for NONE) before it is accepted, and accepted changes
 * are at least `cooldownMs` apart. This removes flicker between states.
 */
export class GestureRecognizer {
  private stable: GestureName = 'NONE';
  private candidate: GestureName = 'NONE';
  private candidateSince = 0;
  private lastChange = -Infinity;
  private readonly result: RecognizerResult = { gesture: 'NONE', raw: 'NONE', changed: false };
  readonly config: GestureConfig;

  constructor(config: Partial<GestureConfig> = {}) {
    this.config = { ...DEFAULT_GESTURE_CONFIG, ...config };
  }

  get gesture(): GestureName {
    return this.stable;
  }

  /** Feed one frame of features. `timeMs` must be monotonic (e.g. performance.now()). */
  update(features: HandFeatures, timeMs: number): RecognizerResult {
    const raw = classifyGesture(features, this.stable, this.config);
    const r = this.result;
    r.raw = raw;
    r.changed = false;

    if (raw === this.stable) {
      this.candidate = raw;
      this.candidateSince = timeMs;
    } else {
      if (raw !== this.candidate) {
        this.candidate = raw;
        this.candidateSince = timeMs;
      }
      const hold = raw === 'NONE' ? this.config.noneMs : this.config.confirmMs;
      if (timeMs - this.candidateSince >= hold && timeMs - this.lastChange >= this.config.cooldownMs) {
        this.stable = raw;
        this.lastChange = timeMs;
        r.changed = true;
      }
    }
    r.gesture = this.stable;
    return r;
  }

  /** Hand lost or tracking stopped: forget everything. */
  reset() {
    this.stable = 'NONE';
    this.candidate = 'NONE';
    this.candidateSince = 0;
    this.lastChange = -Infinity;
    this.result.gesture = 'NONE';
    this.result.raw = 'NONE';
    this.result.changed = false;
  }
}
