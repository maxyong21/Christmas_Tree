import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three';
import { createRng } from '../utils/math';
import type { FireworksLauncher } from '../celebration/CelebrationController';
import { burstVelocities, DEFAULT_SHELL_LAYOUT, designShell, FIREWORK_COLORS, PATTERN_PHYSICS, type ShellSpec } from './FireworkBurst';

/** Particle kinds, stored in aMotion.z and interpreted by fireworks.vert.glsl. */
export const FireworkKind = { Spark: 0, Crackle: 1, Rocket: 2, Flash: 3 } as const;

export interface FireworksBudget {
  /** Total particles in the GPU ring buffer. */
  pool: number;
  /** Sparks in a full-size burst. */
  sparks: number;
  /** Trail samples drawn per spark (head included). */
  trail: number;
}

export const FIREWORK_PHYSICS = {
  /** World gravity (units/s²) — scaled per pattern. */
  gravity: 1.6,
  /** Launch height (just below the ground disc). */
  groundY: -3.6,
  rocketSamples: 6,
  rocketLag: 0.035,
  rocketDrag: 0.01,
  rocketGravity: 0.35,
  trailLag: 0.05,
};

interface PendingBurst {
  active: boolean;
  at: number;
  x: number;
  y: number;
  z: number;
  spec: ShellSpec;
  seed: number;
}

const DEAD = -1e9;

/**
 * Procedural fireworks on a single GPU particle pool.
 *
 * Each particle stores its launch origin, initial velocity, colour, timing and physics;
 * the vertex shader evaluates the closed-form trajectory (drag + gravity), fading and
 * sparkle, so per frame the CPU only advances a clock. Buffers are written only when a
 * rocket launches or a shell bursts, uploading just the written range. Old particles are
 * recycled ring-buffer style once the pool wraps.
 */
export class FireworksEngine implements FireworksLauncher {
  readonly geometry = new BufferGeometry();
  /** Fireworks clock (seconds); written to the shader's uTime. */
  time = 0;
  /** Called when a shell is fired and when it opens (pan: -1 left … 1 right, size: 0..1). */
  onEvent: ((event: 'launch' | 'burst', pan: number, size: number) => void) | null = null;
  private readonly origin: Float32Array;
  private readonly velocity: Float32Array;
  private readonly color: Float32Array;
  private readonly timing: Float32Array; // start, life, size, lag
  private readonly motion: Float32Array; // drag, gravityScale, kind, trailFade
  private readonly attributes: BufferAttribute[];
  private cursor = 0;
  private dirty = false;
  private viewAzimuth = 0;
  private activeUntil = 0;
  private spawned = 0;
  private readonly pending: PendingBurst[];
  private readonly scratchVelocity: Float32Array;
  private readonly scratchSecondary: Uint8Array;

  constructor(readonly budget: FireworksBudget) {
    const n = budget.pool;
    this.origin = new Float32Array(n * 3);
    this.velocity = new Float32Array(n * 3);
    this.color = new Float32Array(n * 3);
    this.timing = new Float32Array(n * 4);
    this.motion = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.timing[i * 4] = DEAD;
    const attr = (name: string, arr: Float32Array, size: number) => {
      const a = new BufferAttribute(arr, size);
      a.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
      return a;
    };
    this.attributes = [
      attr('position', this.origin, 3),
      attr('aVelocity', this.velocity, 3),
      attr('aColor', this.color, 3),
      attr('aTiming', this.timing, 4),
      attr('aMotion', this.motion, 4),
    ];
    this.pending = Array.from({ length: 32 }, () => ({ active: false, at: 0, x: 0, y: 0, z: 0, spec: designShell(0, 'main'), seed: 0 }));
    this.scratchVelocity = new Float32Array(budget.sparks * 3);
    this.scratchSecondary = new Uint8Array(budget.sparks);
  }

  /** Camera azimuth (radians, as atan2(x, z) of the camera position) — keeps shells behind the tree. */
  setViewAzimuth(azimuth: number) {
    this.viewAzimuth = azimuth;
  }

  /** True while any rocket, burst or spark is still visible. */
  get active() {
    if (this.time < this.activeUntil) return true;
    for (const p of this.pending) if (p.active) return true;
    return false;
  }

  /** Particles written since creation (diagnostics / tests). */
  get spawnedParticles() {
    return this.spawned;
  }

  launch(seed: number, stage: 'opening' | 'main' | 'ambient') {
    const spec = designShell(seed, stage);
    const slot = this.pending.find((p) => !p.active);
    if (!slot) return; // more than 32 shells in flight — skip rather than allocate
    // Camera-relative frame: right and "away from the camera" (behind the tree).
    const a = this.viewAzimuth;
    const rx = Math.cos(a);
    const rz = -Math.sin(a);
    const bx = -Math.sin(a);
    const bz = -Math.cos(a);
    const x = rx * spec.lateral + bx * spec.depth;
    const z = rz * spec.lateral + bz * spec.depth;
    const y = spec.height;

    slot.active = true;
    slot.at = this.time + spec.flightTime;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.spec = spec;
    slot.seed = seed;
    this.writeRocket(x, y, z, spec.flightTime, seed);
    this.notify('launch', spec);
  }

  /** Advance the fireworks clock; spawns bursts whose rockets have arrived. */
  update(dt: number) {
    if (!(dt > 0)) return;
    this.time += Math.min(dt, 0.1);
    for (const p of this.pending) {
      if (p.active && this.time >= p.at) {
        p.active = false;
        this.writeBurst(p);
        this.notify('burst', p.spec);
      }
    }
    if (this.dirty) {
      for (const a of this.attributes) a.needsUpdate = true;
      this.dirty = false;
    }
  }

  private notify(event: 'launch' | 'burst', spec: ShellSpec) {
    this.onEvent?.(event, spec.lateral / DEFAULT_SHELL_LAYOUT.lateralMax, spec.sizeFactor);
  }

  private writeRocket(x: number, y: number, z: number, flight: number, seed: number) {
    const { groundY, rocketSamples, rocketLag, rocketDrag, rocketGravity, gravity } = FIREWORK_PHYSICS;
    const rng = createRng(Math.floor(seed * 1e9) ^ 0x51ed27);
    const ox = x + (rng() - 0.5) * 0.8;
    const oz = z + (rng() - 0.5) * 0.8;
    const f = (1 - Math.exp(-rocketDrag * flight)) / rocketDrag;
    const vx = (x - ox) / f;
    const vy = (y - groundY + 0.5 * gravity * rocketGravity * flight * flight) / f;
    const vz = (z - oz) / f;
    const start = this.cursor;
    for (let j = 0; j < rocketSamples; j++) {
      const k = j / rocketSamples;
      this.write(ox, groundY, oz, vx, vy, vz, 1.05, 0.72, 0.38, this.time, flight, 1.1 - 0.45 * k, j * rocketLag, rocketDrag, rocketGravity, FireworkKind.Rocket, (1 - k) * 0.85);
    }
    this.markDirty(start, rocketSamples);
    this.activeUntil = Math.max(this.activeUntil, this.time + flight + rocketSamples * rocketLag);
  }

  private writeBurst(p: PendingBurst) {
    const spec = p.spec;
    const phys = PATTERN_PHYSICS[spec.pattern];
    const rng = createRng(Math.floor(p.seed * 1e9) ^ 0x6c8e9cf5);
    const count = Math.max(12, Math.round(this.budget.sparks * spec.sizeFactor));
    const trail = Math.max(1, this.budget.trail);
    burstVelocities(spec.pattern, count, spec.speed, rng, this.scratchVelocity, this.scratchSecondary);
    const primary = FIREWORK_COLORS[spec.pattern === 'willow' ? 'gold' : spec.primary];
    const secondary = FIREWORK_COLORS[spec.secondary];

    const start = this.cursor;
    // Bright core flash at the burst point.
    this.write(p.x, p.y, p.z, 0, 0, 0, primary[0] * 0.9, primary[1] * 0.9, primary[2] * 0.9, this.time, 0.35, 9, 0, 1, 0, FireworkKind.Flash, 1);
    for (let i = 0; i < count; i++) {
      const c = this.scratchSecondary[i] ? secondary : primary;
      const vx = this.scratchVelocity[i * 3];
      const vy = this.scratchVelocity[i * 3 + 1];
      const vz = this.scratchVelocity[i * 3 + 2];
      const life = spec.life * (0.85 + rng() * 0.3);
      const size = 1.4 + rng() * 0.8;
      const kind = phys.crackle && rng() < 0.55 ? FireworkKind.Crackle : FireworkKind.Spark;
      for (let j = 0; j < trail; j++) {
        const k = j / trail;
        this.write(
          p.x, p.y, p.z, vx, vy, vz, c[0], c[1], c[2],
          this.time, life, size * (1 - 0.22 * j), j * FIREWORK_PHYSICS.trailLag,
          phys.drag, phys.gravity, j === 0 ? kind : FireworkKind.Spark, j === 0 ? 1 : (1 - k) * 0.5,
        );
      }
    }
    const written = 1 + count * trail;
    this.markDirty(start, written);
    this.activeUntil = Math.max(this.activeUntil, this.time + spec.life * 1.15 + trail * FIREWORK_PHYSICS.trailLag);
  }

  private write(
    ox: number, oy: number, oz: number,
    vx: number, vy: number, vz: number,
    r: number, g: number, b: number,
    start: number, life: number, size: number, lag: number,
    drag: number, gravity: number, kind: number, fade: number,
  ) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.budget.pool;
    this.spawned++;
    const i3 = i * 3;
    const i4 = i * 4;
    this.origin[i3] = ox;
    this.origin[i3 + 1] = oy;
    this.origin[i3 + 2] = oz;
    this.velocity[i3] = vx;
    this.velocity[i3 + 1] = vy;
    this.velocity[i3 + 2] = vz;
    this.color[i3] = r;
    this.color[i3 + 1] = g;
    this.color[i3 + 2] = b;
    this.timing[i4] = start;
    this.timing[i4 + 1] = life;
    this.timing[i4 + 2] = size;
    this.timing[i4 + 3] = lag;
    this.motion[i4] = drag;
    this.motion[i4 + 1] = gravity;
    this.motion[i4 + 2] = kind;
    this.motion[i4 + 3] = fade;
  }

  /** Records the written slot range (which may wrap) for a partial GPU upload. */
  private markDirty(start: number, count: number) {
    const n = this.budget.pool;
    count = Math.min(count, n);
    const first = Math.min(count, n - start);
    for (const a of this.attributes) {
      a.addUpdateRange(start * a.itemSize, first * a.itemSize);
      if (count > first) a.addUpdateRange(0, (count - first) * a.itemSize);
    }
    this.dirty = true;
  }

  /** Clears every particle and pending shell (e.g. when leaving the experience). */
  clear() {
    for (let i = 0; i < this.budget.pool; i++) this.timing[i * 4] = DEAD;
    for (const p of this.pending) p.active = false;
    for (const a of this.attributes) {
      a.clearUpdateRanges();
      a.needsUpdate = true;
    }
    this.activeUntil = 0;
  }

  /** Reads one particle back (tests). */
  peek(i: number) {
    return {
      origin: [this.origin[i * 3], this.origin[i * 3 + 1], this.origin[i * 3 + 2]],
      velocity: [this.velocity[i * 3], this.velocity[i * 3 + 1], this.velocity[i * 3 + 2]],
      start: this.timing[i * 4],
      life: this.timing[i * 4 + 1],
      lag: this.timing[i * 4 + 3],
      drag: this.motion[i * 4],
      gravity: this.motion[i * 4 + 1],
      kind: this.motion[i * 4 + 2],
    };
  }

  dispose() {
    this.geometry.dispose();
  }
}
