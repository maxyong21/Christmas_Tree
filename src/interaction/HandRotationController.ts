import { damp } from '../utils/math';

export interface HandRotationConfig {
  /** Half-width of the neutral zone around the frame centre (0..1 of the half-frame). */
  deadzone: number;
  /** Rotation speed (rad/s) with the hand at the frame edge. */
  maxSpeed: number;
  /** Response curve exponent: > 1 gives finer control near the centre. */
  curve: number;
  /** Exponential smoothing rate (1/s) of the velocity. */
  smoothing: number;
}

export const DEFAULT_HAND_ROTATION: HandRotationConfig = {
  deadzone: 0.18,
  maxSpeed: 1.5,
  curve: 1.6,
  smoothing: 5,
};

/**
 * Turns horizontal hand position into a tree rotation velocity, joystick style:
 * hand centred = hold, hand to the side = turn that way, faster near the edge.
 * Pure and allocation-free; the scene adds `velocity` to the tree's rotation.
 */
export class HandRotationController {
  velocity = 0;
  private target = 0;
  private readonly config: HandRotationConfig;

  constructor(config: Partial<HandRotationConfig> = {}) {
    this.config = { ...DEFAULT_HAND_ROTATION, ...config };
  }

  /**
   * @param x hand x in the user's (mirrored) view, 0 = left edge, 1 = right edge;
   *          null when no hand is tracked (velocity eases back to zero).
   */
  setHand(x: number | null) {
    if (x === null || !Number.isFinite(x)) {
      this.target = 0;
      return;
    }
    const { deadzone, maxSpeed, curve } = this.config;
    const offset = Math.min(1, Math.max(-1, (x - 0.5) * 2));
    const mag = Math.max(0, Math.abs(offset) - deadzone) / (1 - deadzone);
    // Hand to the right turns the front of the tree to the right (positive Y rotation).
    this.target = Math.sign(offset) * Math.pow(mag, curve) * maxSpeed;
  }

  update(dt: number) {
    if (!(dt > 0)) return;
    this.velocity += (this.target - this.velocity) * damp(this.config.smoothing, Math.min(dt, 0.1));
    if (Math.abs(this.velocity) < 1e-5 && this.target === 0) this.velocity = 0;
  }

  reset() {
    this.target = 0;
    this.velocity = 0;
  }
}

/** Shared instance: written by the gesture pipeline, read by the tree each frame. */
export const handRotation = new HandRotationController();
