import { createRng, gaussianish } from '../utils/math';
import { ParticleKind } from './treeGeometry';
import { TREE_SHAPE } from './treeShape';

export interface ScatterTargets {
  /** Per-particle explosion offset (added to the tree position), xyz. */
  explode: Float32Array;
  /** Per-particle free-floating home position for the dispersed state, xyz. */
  drift: Float32Array;
}

/** Tunables for the scatter layouts — world units. */
export const SCATTER = {
  /** Explosion travel distance range (before the per-frame intensity multiplier). */
  explodeMin: 1.2,
  explodeMax: 5.6,
  /** > 1 concentrates particles nearer the core, so the burst keeps a glowing body. */
  explodeFalloff: 1.7,
  /** Upward bias of the explosion so the burst blooms rather than flattens. */
  explodeLift: 0.35,
  /** Ground particles barely lift — keeps a glowing floor under the burst. */
  groundFactor: 0.25,
  /** Dispersion: a wide orbital band (galaxy-like) around the tree. */
  driftInner: 3.4,
  driftOuter: 8.6,
  /** Vertical spread (≈ standard deviation, world units) of the band. */
  driftThickness: 2.4,
  driftCenterY: TREE_SHAPE.baseY + TREE_SHAPE.height * 0.45,
} as const;

/**
 * Deterministically derives explosion offsets and dispersion homes from the tree
 * particle layout. Computed once per geometry; the GPU blends between layouts.
 */
export function generateScatterTargets(
  positions: Float32Array,
  kinds: Float32Array,
  seed = 2025,
): ScatterTargets {
  const count = kinds.length;
  const rng = createRng(seed ^ 0x5bd1e995);
  const explode = new Float32Array(count * 3);
  const drift = new Float32Array(count * 3);
  const { explodeMin, explodeMax, explodeFalloff, explodeLift, groundFactor, driftInner, driftOuter, driftThickness, driftCenterY } =
    SCATTER;
  const midY = TREE_SHAPE.baseY + TREE_SHAPE.height * 0.5;

  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const isGround = kinds[i] === ParticleKind.Ground;

    // — Explosion: away from the tree's core, mostly radial with a little vertical bloom.
    let dx = x + gaussianish(rng) * 0.35;
    let dy = (y - midY) * 0.35 + explodeLift + gaussianish(rng) * 0.6;
    let dz = z + gaussianish(rng) * 0.35;
    let len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) {
      // Particle on the axis: pick a random direction.
      const a = rng() * Math.PI * 2;
      dx = Math.cos(a);
      dy = explodeLift;
      dz = Math.sin(a);
      len = Math.hypot(dx, dy, dz);
    }
    let dist = explodeMin + Math.pow(rng(), explodeFalloff) * (explodeMax - explodeMin);
    if (isGround) {
      dist *= groundFactor;
      dy = Math.abs(dy) * 0.3;
    }
    explode[i * 3] = (dx / len) * dist;
    explode[i * 3 + 1] = (dy / len) * dist;
    explode[i * 3 + 2] = (dz / len) * dist;

    // — Dispersion: a broad orbital band around the tree. Each particle keeps roughly
    //   its azimuth, so the tree "unfurls" into the band rather than shuffling.
    const azimuth = Math.atan2(z, x) + gaussianish(rng) * 1.2;
    const r = driftInner + Math.pow(rng(), 0.75) * (driftOuter - driftInner);
    drift[i * 3] = Math.cos(azimuth) * r;
    drift[i * 3 + 1] = driftCenterY + gaussianish(rng) * driftThickness * (0.6 + 0.4 * (r / driftOuter));
    drift[i * 3 + 2] = Math.sin(azimuth) * r;
  }

  return { explode, drift };
}
