import { createRng, lerp } from '../utils/math';

/** Burst shapes. */
export type BurstPattern = 'peony' | 'chrysanthemum' | 'ring' | 'willow' | 'double';

/** Linear-space HDR colours (values > 1 feed the existing bloom pass gently). */
export const FIREWORK_COLORS = {
  gold: [1.35, 0.86, 0.36],
  red: [1.25, 0.16, 0.12],
  warmWhite: [1.3, 1.12, 0.86],
  green: [0.32, 0.85, 0.48],
} as const;

export type FireworkColor = keyof typeof FIREWORK_COLORS;

/** Primary / secondary colour pairs, weighted towards the AURORA gold & red palette. */
const PALETTES: readonly [FireworkColor, FireworkColor, number][] = [
  ['gold', 'gold', 3],
  ['red', 'gold', 3],
  ['warmWhite', 'gold', 2],
  ['red', 'red', 1.5],
  ['gold', 'red', 1.5],
  ['warmWhite', 'red', 1],
  ['green', 'gold', 0.6], // subtle green accent, used sparingly
];

const PATTERNS: readonly [BurstPattern, number][] = [
  ['peony', 3],
  ['chrysanthemum', 2.5],
  ['ring', 1.5],
  ['willow', 1.5],
  ['double', 1.5],
];

export interface ShellSpec {
  pattern: BurstPattern;
  primary: FireworkColor;
  secondary: FireworkColor;
  /** Burst point in the camera-relative frame: x = right, y = up (world), z = depth behind the tree. */
  lateral: number;
  height: number;
  depth: number;
  /** Seconds from launch to burst (rocket flight). */
  flightTime: number;
  /** Spark speed (world units / s) — sets the burst radius. */
  speed: number;
  /** Seconds each spark lives. */
  life: number;
  /** 0..1 fraction of the full spark budget. */
  sizeFactor: number;
}

export interface ShellLayout {
  /** Shells closer than this to the tree's axis (laterally) must be high, beside the star. */
  clearLateral: number;
  /** Height above which a shell may burst nearer the axis. */
  clearHeight: number;
  /** High shells still stay this far from the axis, so they never sit behind the star. */
  highLateralMin: number;
  /** High shells burst at least this deep, where that height is still inside the frame. */
  highDepthMin: number;
  lateralMax: number;
  heightMin: number;
  /** Highest burst at depthMin / depthMax: the frame shows more sky further away. */
  heightMaxNear: number;
  heightMaxFar: number;
  depthMin: number;
  depthMax: number;
}

export const DEFAULT_SHELL_LAYOUT: ShellLayout = {
  clearLateral: 6.5,
  clearHeight: 6,
  highLateralMin: 2.8,
  highDepthMin: 11,
  lateralMax: 12.5,
  heightMin: 0.8,
  heightMaxNear: 5,
  heightMaxFar: 6.8,
  depthMin: 6,
  depthMax: 13,
};

function pickWeighted<T>(items: readonly (readonly [...unknown[]])[], r: number, weightIndex: number): T {
  const total = items.reduce((s, it) => s + (it[weightIndex] as number), 0);
  let acc = r * total;
  for (const it of items) {
    acc -= it[weightIndex] as number;
    if (acc <= 0) return it as unknown as T;
  }
  return items[items.length - 1] as unknown as T;
}

/**
 * Deterministically designs a shell from a seed. Placement keeps the tree clear:
 * shells burst behind the tree, either well to its sides or high up beside the star,
 * and inside the default camera's frame.
 */
export function designShell(seed: number, stage: 'opening' | 'main' | 'ambient', layout = DEFAULT_SHELL_LAYOUT): ShellSpec {
  const rng = createRng(Math.floor(seed * 0x7fffffff) ^ 0x2545f491);
  const [pattern] = pickWeighted<[BurstPattern, number]>(PATTERNS, rng(), 1);
  const [primary, secondary] = pickWeighted<[FireworkColor, FireworkColor, number]>(PALETTES, rng(), 2);

  let lateral: number;
  let height: number;
  let depth: number;
  const high = rng() < 0.16;
  if (high) {
    // High up, flanking the star.
    const side = rng() < 0.5 ? -1 : 1;
    lateral = side * lerp(layout.highLateralMin, layout.clearLateral, rng());
    height = lerp(layout.clearHeight, layout.clearHeight + 0.8, rng());
    depth = lerp(layout.highDepthMin, layout.depthMax, rng());
  } else {
    const side = rng() < 0.5 ? -1 : 1;
    lateral = side * lerp(layout.clearLateral, layout.lateralMax, Math.pow(rng(), 0.8));
    const far = rng();
    depth = lerp(layout.depthMin, layout.depthMax, far);
    height = lerp(layout.heightMin, lerp(layout.heightMaxNear, layout.heightMaxFar, far), rng());
  }

  const big = stage === 'opening' ? 1 : stage === 'ambient' ? 0.8 : lerp(0.7, 1, rng());
  const baseSpeed = pattern === 'willow' ? 2.2 : pattern === 'ring' ? 3.4 : 3.1;
  return {
    pattern,
    primary,
    secondary,
    lateral,
    height,
    depth,
    flightTime: lerp(0.9, 1.35, rng()),
    // Shells beside the star stay compact so they never reach over it.
    speed: baseSpeed * lerp(0.85, 1.15, rng()) * (0.75 + 0.25 * big) * (high ? 0.7 : 1),
    life: pattern === 'willow' ? lerp(2.6, 3.2, rng()) : pattern === 'chrysanthemum' ? lerp(1.9, 2.4, rng()) : lerp(1.5, 2.0, rng()),
    sizeFactor: big,
  };
}

/** Per-pattern physics: air drag (1/s) and gravity multiplier. */
export const PATTERN_PHYSICS: Record<BurstPattern, { drag: number; gravity: number; crackle: boolean }> = {
  peony: { drag: 1.25, gravity: 0.55, crackle: false },
  chrysanthemum: { drag: 1.1, gravity: 0.6, crackle: true },
  ring: { drag: 1.3, gravity: 0.45, crackle: false },
  willow: { drag: 1.9, gravity: 1.25, crackle: false },
  double: { drag: 1.25, gravity: 0.55, crackle: false },
};

/**
 * Writes `count` spark velocities for a pattern into `out` (xyz triplets) and the
 * colour choice per spark into `useSecondary` (1 = secondary colour). Unit directions
 * scaled by speed; deterministic for a given rng.
 */
export function burstVelocities(
  pattern: BurstPattern,
  count: number,
  speed: number,
  rng: () => number,
  out: Float32Array,
  useSecondary: Uint8Array,
) {
  // Ring plane: random tilt, so rings read as ellipses at different angles.
  const tilt = (rng() - 0.5) * 1.6;
  const spin = rng() * Math.PI * 2;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const cs = Math.cos(spin);
  const ss = Math.sin(spin);
  const golden = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    let x: number;
    let y: number;
    let z: number;
    let v = speed;
    useSecondary[i] = 0;
    if (pattern === 'ring') {
      const a = (i / count) * Math.PI * 2 + rng() * 0.05;
      // Circle in the XZ plane, tilted about X then spun about Y.
      const rx = Math.cos(a);
      const rz = Math.sin(a);
      const ty = -rz * st;
      const tz = rz * ct;
      x = rx * cs + tz * ss;
      y = ty;
      z = -rx * ss + tz * cs;
      v *= 0.96 + rng() * 0.08;
      // A sparse inner core in the secondary colour.
      if (i % 5 === 0) {
        v *= 0.35;
        useSecondary[i] = 1;
      }
    } else {
      // Even sphere coverage (Fibonacci) with a little jitter — reads as a crisp shell.
      const k = (i + 0.5) / count;
      const yy = 1 - 2 * k;
      const r = Math.sqrt(Math.max(0, 1 - yy * yy));
      const a = i * golden + rng() * 0.25;
      x = Math.cos(a) * r;
      y = yy;
      z = Math.sin(a) * r;
      if (pattern === 'double' && i % 2 === 1) {
        v *= 0.55;
        useSecondary[i] = 1;
      } else if (pattern === 'willow') {
        v *= 0.8 + rng() * 0.3;
      } else {
        v *= 0.9 + rng() * 0.15;
        if (pattern !== 'double' && rng() < 0.18) useSecondary[i] = 1;
      }
    }
    out[i * 3] = x * v;
    out[i * 3 + 1] = y * v;
    out[i * 3 + 2] = z * v;
  }
}
