import { DEFAULT_GESTURE_CONFIG, type GestureConfig, type GestureName } from '../gestures/gestureConfig';
import type { HandFeatures } from '../gestures/handFeatures';
import type { ParticleState, StateChangeSource } from '../particles/ParticleEngine';

/** The slice of ParticleEngine the controller needs — lets tests pass a fake. */
export interface ParticleEngineLike {
  getState(): ParticleState;
  setState(s: ParticleState, source?: StateChangeSource): void;
  setIntensity(v: number): void;
  assemble(source?: StateChangeSource): void;
}

/** The slice of HandRotationController the controller needs. */
export interface RotationLike {
  setHand(x: number | null): void;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const remap = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));

/**
 * Connects recognised gestures to the particle engine and tree rotation:
 *
 *  OPEN_PALM → EXPLODED, strength from how open the hand is (+ raising the hand)
 *  FIST      → TREE (reassemble)
 *  PINCH     → DISPERSED, strength from the thumb ↔ index distance
 *  NONE / no hand → keep the current state (nothing snaps back unexpectedly)
 *
 * Horizontal hand position steers the tree's rotation whenever a hand is visible.
 */
export class GestureController {
  private readonly config: GestureConfig;

  constructor(
    private readonly engine: ParticleEngineLike,
    private readonly rotation: RotationLike,
    config: Partial<GestureConfig> = {},
  ) {
    this.config = { ...DEFAULT_GESTURE_CONFIG, ...config };
  }

  /** Call once per processed video frame with a tracked hand. */
  apply(gesture: GestureName, f: HandFeatures) {
    const c = this.config;
    // Camera image is mirrored for the user: their right is the image's left.
    this.rotation.setHand(1 - f.palmX);

    switch (gesture) {
      case 'OPEN_PALM': {
        const open = remap(f.openness, c.openRangeMin, c.openRangeMax);
        // palmY: 0 = top of frame. Raising the hand above centre adds strength.
        const lift = (0.5 - f.palmY) * c.verticalBoost;
        this.engine.setIntensity(clamp01(0.25 + 0.75 * open + lift));
        if (this.engine.getState() !== 'EXPLODED') this.engine.setState('EXPLODED', 'gesture');
        break;
      }
      case 'FIST':
        if (this.engine.getState() !== 'TREE') this.engine.assemble('gesture');
        break;
      case 'PINCH':
        this.engine.setIntensity(clamp01(0.15 + 0.85 * remap(f.pinchDistance, c.pinchRangeMin, c.pinchRangeMax)));
        if (this.engine.getState() !== 'DISPERSED') this.engine.setState('DISPERSED', 'gesture');
        break;
      case 'NONE':
        break;
    }
  }

  /** The hand left the frame (or tracking stopped): stop steering, keep the particle state. */
  handLost() {
    this.rotation.setHand(null);
  }
}
