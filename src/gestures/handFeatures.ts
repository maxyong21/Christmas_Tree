import { DEFAULT_GESTURE_CONFIG, type GestureConfig } from './gestureConfig';

/** MediaPipe hand landmark indices. */
export const LM = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

export const LANDMARK_COUNT = 21;

/** [mcp, pip, dip, tip] for index, middle, ring, pinky. */
const FINGERS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
] as const;

export interface HandFeatures {
  /** Wrist → middle knuckle distance, in isotropic image units. */
  palmSize: number;
  /** Extension 0 (curled) … 1 (straight) for thumb, index, middle, ring, pinky. */
  thumb: number;
  index: number;
  middle: number;
  ring: number;
  pinky: number;
  /** Weighted mean extension of the whole hand, 0 … 1. */
  openness: number;
  /** Number of the four fingers (excluding the thumb) with extension > 0.6. */
  extendedFingers: number;
  /** Thumb tip ↔ index tip distance divided by palm size. */
  pinchDistance: number;
  /** Palm centre in normalised image coordinates (camera view, not mirrored). */
  palmX: number;
  palmY: number;
}

export function createHandFeatures(): HandFeatures {
  return {
    palmSize: 0,
    thumb: 0,
    index: 0,
    middle: 0,
    ring: 0,
    pinky: 0,
    openness: 0,
    extendedFingers: 0,
    pinchDistance: 0,
    palmX: 0.5,
    palmY: 0.5,
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Computes rotation-, scale- and distance-invariant hand features from 21
 * landmarks laid out as a flat [x0, y0, z0, x1, …] array of normalised
 * MediaPipe coordinates. `aspect` (= video width / height) makes x and y
 * comparable. Writes into `out` (no allocation) and returns it.
 */
export function computeHandFeatures(
  lm: ArrayLike<number>,
  aspect = 1,
  out: HandFeatures = createHandFeatures(),
  config: GestureConfig = DEFAULT_GESTURE_CONFIG,
): HandFeatures {
  const px = (i: number) => lm[i * 3] * aspect;
  const py = (i: number) => lm[i * 3 + 1];
  // MediaPipe z uses roughly the same scale as x.
  const pz = (i: number) => lm[i * 3 + 2] * aspect;
  const dist = (a: number, b: number) => Math.hypot(px(a) - px(b), py(a) - py(b), pz(a) - pz(b));

  /** Angle (radians) the chain bends at joint b: 0 when a-b-c is a straight line. */
  const bend = (a: number, b: number, c: number) => {
    const ux = px(b) - px(a);
    const uy = py(b) - py(a);
    const uz = pz(b) - pz(a);
    const vx = px(c) - px(b);
    const vy = py(c) - py(b);
    const vz = pz(c) - pz(b);
    const nu = Math.hypot(ux, uy, uz);
    const nv = Math.hypot(vx, vy, vz);
    if (nu < 1e-9 || nv < 1e-9) return 0;
    const cos = (ux * vx + uy * vy + uz * vz) / (nu * nv);
    return Math.acos(cos < -1 ? -1 : cos > 1 ? 1 : cos);
  };

  const palm = Math.max(dist(LM.WRIST, LM.MIDDLE_MCP), 1e-6);
  out.palmSize = palm;

  const { ratioCurled, ratioExtended, bendCurled } = config;
  const ext = (f: readonly [number, number, number, number]) => {
    const [mcp, pip, dip, tip] = f;
    // 1) How far the tip reaches beyond the middle joint, seen from the wrist.
    const ratio = dist(LM.WRIST, tip) / Math.max(dist(LM.WRIST, pip), 1e-6);
    const byRatio = clamp01((ratio - ratioCurled) / (ratioExtended - ratioCurled));
    // 2) How much the finger's joints are bent in total.
    const totalBend = bend(mcp, pip, dip) + bend(pip, dip, tip);
    const byAngle = clamp01(1 - totalBend / bendCurled);
    return 0.5 * byRatio + 0.5 * byAngle;
  };

  out.index = ext(FINGERS[0]);
  out.middle = ext(FINGERS[1]);
  out.ring = ext(FINGERS[2]);
  out.pinky = ext(FINGERS[3]);

  // Thumb: straightness plus how far the tip sits from the index knuckle.
  const thumbBend = bend(LM.THUMB_CMC, LM.THUMB_MCP, LM.THUMB_IP) + bend(LM.THUMB_MCP, LM.THUMB_IP, LM.THUMB_TIP);
  const thumbReach = clamp01((dist(LM.THUMB_TIP, LM.INDEX_MCP) / palm - 0.35) / 0.5);
  out.thumb = 0.4 * clamp01(1 - thumbBend / 1.6) + 0.6 * thumbReach;

  const fingers = (out.index + out.middle + out.ring + out.pinky) / 4;
  out.openness = 0.82 * fingers + 0.18 * out.thumb;
  out.extendedFingers =
    (out.index > 0.6 ? 1 : 0) + (out.middle > 0.6 ? 1 : 0) + (out.ring > 0.6 ? 1 : 0) + (out.pinky > 0.6 ? 1 : 0);

  out.pinchDistance = dist(LM.THUMB_TIP, LM.INDEX_TIP) / palm;

  // Palm centre in raw normalised image coordinates.
  out.palmX = (lm[0] + lm[5 * 3] + lm[9 * 3] + lm[13 * 3] + lm[17 * 3]) / 5;
  out.palmY = (lm[1] + lm[5 * 3 + 1] + lm[9 * 3 + 1] + lm[13 * 3 + 1] + lm[17 * 3 + 1]) / 5;
  return out;
}
