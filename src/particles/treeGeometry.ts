import { Color } from 'three';
import { createRng, gaussianish, lerp } from '../utils/math';
import { TREE_SHAPE, envelopeRadius, heightToY, treeRadius } from './treeShape';

/** Particle categories, stored per particle as the `aKind` attribute. */
export const ParticleKind = {
  Needle: 0,
  Highlight: 1,
  Light: 2,
  Sparkle: 3,
  Ground: 4,
} as const;

export interface TreeParticleData {
  count: number;
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  seeds: Float32Array;
  kinds: Float32Array;
}

/** Palette in linear colour space (THREE.Color converts sRGB hex on set). */
const C = {
  emeraldDeep: new Color('#073D29'),
  emerald: new Color('#0B5D38'),
  emeraldBright: new Color('#1E9A62'),
  gold: new Color('#D6AD55'),
  champagne: new Color('#F3DFA7'),
  warmWhite: new Color('#FFF4DC'),
};

export const GROUND_Y = TREE_SHAPE.baseY - 0.32;

/** Share of particles per category. Needles take the remainder. */
const SHARES = { ground: 0.05, trunk: 0.008, highlight: 0.07, light: 0.022, sparkle: 0.055 };

interface Branch {
  angle: number;
  startT: number;
  endT: number;
  tipRadius: number;
  weight: number;
}

const tierBoundary = (k: number) => 1 - Math.pow(1 - k / TREE_SHAPE.tiers, 1 / 1.18);

/** Builds the drooping radial branches for every tier. */
export function buildBranches(seed: number): Branch[] {
  const rng = createRng(seed ^ 0x9e3779b9);
  const branches: Branch[] = [];
  const { tiers } = TREE_SHAPE;
  for (let k = 0; k < tiers; k++) {
    const t0 = tierBoundary(k);
    const t1 = tierBoundary(k + 1);
    const count = Math.round(lerp(24, 9, k / (tiers - 1)));
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + k * 0.613 + (rng() - 0.5) * 0.35;
      const startT = Math.min(0.995, t0 + (t1 - t0) * (0.92 + rng() * 0.2));
      const endT = t0 + (t1 - t0) * rng() * 0.07;
      const tipRadius = envelopeRadius(endT) * (0.92 + rng() * 0.1);
      branches.push({ angle, startT, endT, tipRadius, weight: Math.pow(tipRadius, 1.6) + 0.02 });
    }
  }
  return branches;
}

function pickWeighted(branches: Branch[], cumulative: Float64Array, r: number): Branch {
  const target = r * cumulative[cumulative.length - 1];
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return branches[lo];
}

/**
 * Deterministically generates the particle tree:
 * drooping branch distributions + surface shell + inner volume, with
 * champagne highlights on branch tips, warm lights, sparkles, a trunk and
 * a ground glow disc.
 */
export function generateTreeParticles(count: number, seed = 2025): TreeParticleData {
  const rng = createRng(seed);
  const branches = buildBranches(seed);
  const cumulative = new Float64Array(branches.length);
  branches.reduce((acc, b, i) => (cumulative[i] = acc + b.weight), 0);

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  const kinds = new Float32Array(count);
  const col = new Color();

  const nGround = Math.floor(count * SHARES.ground);
  const nTrunk = Math.floor(count * SHARES.trunk);
  const nHighlight = Math.floor(count * SHARES.highlight);
  const nLight = Math.floor(count * SHARES.light);
  const nSparkle = Math.floor(count * SHARES.sparkle);
  const nNeedle = count - nGround - nTrunk - nHighlight - nLight - nSparkle;

  let i = 0;
  const write = (x: number, y: number, z: number, c: Color, size: number, kind: number) => {
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    sizes[i] = size;
    seeds[i] = rng();
    kinds[i] = kind;
    i++;
  };

  /** A point on a branch at parameter s ∈ [0,1] (0 = trunk, 1 = tip). */
  const branchPoint = (b: Branch, s: number, spread: number) => {
    const t = lerp(b.startT, b.endT, Math.pow(s, 1.25));
    const r = s * b.tipRadius;
    const lateral = gaussianish(rng) * (0.04 + 0.34 * s) * spread;
    const vertical = gaussianish(rng) * (0.03 + 0.1 * s) * spread;
    const radial = gaussianish(rng) * 0.05;
    const ca = Math.cos(b.angle);
    const sa = Math.sin(b.angle);
    return {
      x: ca * (r + radial) - sa * lateral,
      y: heightToY(t) + vertical - Math.sin(s * Math.PI) * 0.05,
      z: sa * (r + radial) + ca * lateral,
      t,
    };
  };

  const surfaceT = () => Math.min(0.985, 1 - Math.sqrt(rng()));

  // Needles — the emerald body.
  for (let n = 0; n < nNeedle; n++) {
    const mode = rng();
    let x: number, y: number, z: number, frac: number, t: number;
    if (mode < 0.56) {
      const b = pickWeighted(branches, cumulative, rng());
      const s = Math.pow(rng(), 0.62);
      ({ x, y, z, t } = branchPoint(b, s, 1));
      frac = s;
    } else if (mode < 0.86) {
      t = surfaceT();
      const a = rng() * Math.PI * 2;
      const r = treeRadius(t) * (0.84 + rng() * 0.18);
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      y = heightToY(t) + gaussianish(rng) * 0.04;
      frac = 0.85 + rng() * 0.15;
    } else {
      t = surfaceT();
      const a = rng() * Math.PI * 2;
      frac = Math.sqrt(rng()) * 0.8;
      const r = treeRadius(t) * frac;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      y = heightToY(t) + gaussianish(rng) * 0.05;
    }
    col.copy(C.emeraldDeep).lerp(C.emerald, Math.min(1, frac * 1.1));
    if (frac > 0.8) col.lerp(C.emeraldBright, ((frac - 0.8) / 0.2) * 0.7);
    if (rng() < 0.035) col.lerp(C.gold, 0.35);
    const brightness = (0.7 + rng() * 0.55) * (1.0 + t * 0.25) * 2.3;
    col.multiplyScalar(brightness);
    write(x, y, z, col, 0.55 + Math.pow(rng(), 2) * 1.0, ParticleKind.Needle);
  }

  // Champagne highlights clustered on branch tips.
  for (let n = 0; n < nHighlight; n++) {
    const b = pickWeighted(branches, cumulative, rng());
    const { x, y, z } = branchPoint(b, 0.78 + rng() * 0.24, 0.7);
    col.copy(C.champagne).lerp(C.gold, rng() * 0.5).multiplyScalar(0.55 + rng() * 0.5);
    write(x, y, z, col, 0.9 + rng() * 0.8, ParticleKind.Highlight);
  }

  // Warm decorative lights resting on the outer surface.
  for (let n = 0; n < nLight; n++) {
    const t = Math.min(0.95, surfaceT());
    const a = rng() * Math.PI * 2;
    const r = treeRadius(t) * (0.9 + rng() * 0.1);
    col.copy(C.warmWhite).lerp(C.champagne, 0.3 + rng() * 0.6).multiplyScalar(1.0 + rng() * 0.7);
    write(Math.cos(a) * r, heightToY(t), Math.sin(a) * r, col, 1.4 + rng() * 1.0, ParticleKind.Light);
  }

  // Bright gold sparkles that twinkle sharply.
  for (let n = 0; n < nSparkle; n++) {
    const t = surfaceT();
    const a = rng() * Math.PI * 2;
    const r = treeRadius(t) * (0.92 + rng() * 0.12);
    col.copy(C.gold).lerp(C.champagne, rng() * 0.4).multiplyScalar(1.6 + rng() * 1.0);
    write(Math.cos(a) * r, heightToY(t) + gaussianish(rng) * 0.05, Math.sin(a) * r, col, 0.8 + rng() * 0.9, ParticleKind.Sparkle);
  }

  // Trunk — a dim warm column grounding the tree.
  for (let n = 0; n < nTrunk; n++) {
    const a = rng() * Math.PI * 2;
    const r = 0.17 * Math.sqrt(rng());
    const y = lerp(GROUND_Y, TREE_SHAPE.baseY + 0.9, rng());
    col.copy(C.gold).multiplyScalar(0.12 + rng() * 0.12);
    write(Math.cos(a) * r, y, Math.sin(a) * r, col, 0.7 + rng() * 0.5, ParticleKind.Ground);
  }

  // Ground glow disc — dim emerald/gold dust radiating from the trunk.
  for (let n = 0; n < nGround; n++) {
    const a = rng() * Math.PI * 2;
    const r = 0.2 + 4.0 * Math.pow(rng(), 1.7);
    const fade = 1 - r / 4.3;
    col.copy(C.emerald).lerp(C.gold, rng() * 0.7).multiplyScalar((0.7 + rng() * 0.9) * (0.25 + fade * 1.1));
    write(Math.cos(a) * r, GROUND_Y + gaussianish(rng) * 0.015, Math.sin(a) * r, col, 0.45 + rng() * 0.7, ParticleKind.Ground);
  }

  return { count, positions, colors, sizes, seeds, kinds };
}

export interface OrnamentPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  type: 'gold' | 'red';
}

/** Places ornaments at the overhanging skirt of each tier, spaced apart. */
export function generateOrnaments(seed = 7, total = 64): OrnamentPlacement[] {
  const rng = createRng(seed);
  const placed: OrnamentPlacement[] = [];
  let attempts = 0;
  while (placed.length < total && attempts < total * 60) {
    attempts++;
    const k = Math.floor(Math.pow(rng(), 1.25) * (TREE_SHAPE.tiers - 0.5));
    const t0 = tierBoundary(k);
    const t1 = tierBoundary(k + 1);
    const t = t0 + (t1 - t0) * (0.03 + rng() * 0.32);
    if (t > 0.88) continue;
    const a = rng() * Math.PI * 2;
    const r = treeRadius(t) * 0.95;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = heightToY(t) - 0.04;
    const scale = 0.045 + 0.05 * (envelopeRadius(t) / TREE_SHAPE.baseRadius) + rng() * 0.015;
    const minDist = 0.55 * (0.55 + envelopeRadius(t) / TREE_SHAPE.baseRadius);
    if (placed.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < minDist * minDist)) continue;
    placed.push({ x, y, z, scale, type: placed.length % 7 === 4 ? 'red' : 'gold' });
  }
  return placed;
}
