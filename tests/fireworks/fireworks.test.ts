import { describe, expect, it } from 'vitest';
import { FireworkKind, FIREWORK_PHYSICS, FireworksEngine } from '../../src/fireworks/FireworksEngine';
import { burstVelocities, DEFAULT_SHELL_LAYOUT as L, designShell, type BurstPattern } from '../../src/fireworks/FireworkBurst';
import { createRng } from '../../src/utils/math';

const SEEDS = Array.from({ length: 500 }, (_, i) => (i + 0.5) / 500);
const BUDGET = { pool: 2000, sparks: 60, trail: 3 };

describe('designShell', () => {
  it('is deterministic', () => {
    expect(designShell(0.37, 'main')).toEqual(designShell(0.37, 'main'));
  });

  it('always bursts behind the tree, to its sides or high beside the star', () => {
    for (const seed of SEEDS) {
      const s = designShell(seed, 'main');
      expect(s.depth).toBeGreaterThanOrEqual(L.depthMin);
      expect(Math.abs(s.lateral) >= L.clearLateral || s.height >= L.clearHeight).toBe(true);
      expect(Math.abs(s.lateral)).toBeGreaterThanOrEqual(L.highLateralMin);
    }
  });

  it('bursts inside the default camera frame (the burst centre is never above the top edge)', () => {
    // Default view: distance 15.2, polar angle 0.475π, target y −0.15, vertical fov 38°.
    const polar = Math.PI * 0.475;
    const camY = -0.15 + 15.2 * Math.cos(polar);
    const up = Math.tan((19 * Math.PI) / 180 - (Math.PI / 2 - polar));
    for (const seed of SEEDS) {
      const s = designShell(seed, 'main');
      expect(s.height).toBeLessThan(camY + (15.2 * Math.sin(polar) + s.depth) * up);
    }
  });

  it('varies position and uses gold, red and warm white, with green as a sparing accent', () => {
    const shells = SEEDS.map((s) => designShell(s, 'main'));
    const share = (c: string) => shells.filter((s) => s.primary === c).length / shells.length;
    for (const c of ['gold', 'red', 'warmWhite', 'green']) expect(share(c)).toBeGreaterThan(0);
    expect(share('green')).toBeLessThan(0.12);
    expect(shells.some((s) => s.lateral < 0) && shells.some((s) => s.lateral > 0)).toBe(true);
    expect(new Set(shells.map((s) => s.pattern)).size).toBe(5);
  });
});

describe('burstVelocities', () => {
  it.each<BurstPattern>(['peony', 'chrysanthemum', 'ring', 'willow', 'double'])('%s: finite, bounded, centred', (pattern) => {
    const n = 100;
    const v = new Float32Array(n * 3);
    burstVelocities(pattern, n, 3, createRng(1), v, new Uint8Array(n));
    const sum = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const len = Math.hypot(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
      expect(len).toBeGreaterThan(0);
      expect(len).toBeLessThan(3 * 1.2);
      for (let k = 0; k < 3; k++) sum[k] += v[i * 3 + k] / n;
    }
    expect(Math.hypot(...sum)).toBeLessThan(0.4);
  });
});

describe('FireworksEngine', () => {
  const run = (e: FireworksEngine, s: number) => {
    for (let i = 0; i < s * 60; i++) e.update(1 / 60);
  };

  it('launches a rocket that reaches the burst point exactly when the shell opens', () => {
    const e = new FireworksEngine(BUDGET);
    e.launch(0.42, 'opening');
    const rocket = e.peek(0);
    expect(rocket.kind).toBe(FireworkKind.Rocket);
    const t = rocket.life;
    const f = (1 - Math.exp(-rocket.drag * t)) / rocket.drag;
    const end = rocket.origin.map((o, k) => o + rocket.velocity[k] * f);
    end[1] -= 0.5 * FIREWORK_PHYSICS.gravity * rocket.gravity * t * t;
    expect(e.spawnedParticles).toBe(FIREWORK_PHYSICS.rocketSamples);
    run(e, 1.5);
    expect(e.spawnedParticles).toBeGreaterThan(FIREWORK_PHYSICS.rocketSamples);
    const burst = e.peek(FIREWORK_PHYSICS.rocketSamples);
    expect(burst.kind).toBe(FireworkKind.Flash);
    burst.origin.forEach((o, k) => expect(end[k]).toBeCloseTo(o, 1));
    e.dispose();
  });

  it('fades out completely and reports inactive', () => {
    const e = new FireworksEngine(BUDGET);
    expect(e.active).toBe(false);
    e.launch(0.1, 'main');
    expect(e.active).toBe(true);
    run(e, 7);
    expect(e.active).toBe(false);
  });

  it('keeps bursts on the far side of the tree from the camera at any azimuth', () => {
    for (const a of [0, 1.2, Math.PI, -2]) {
      const e = new FireworksEngine(BUDGET);
      e.setViewAzimuth(a);
      e.launch(0.42, 'main');
      run(e, 1.5);
      const [x, , z] = e.peek(FIREWORK_PHYSICS.rocketSamples).origin;
      expect(x * Math.sin(a) + z * Math.cos(a)).toBeLessThanOrEqual(-L.depthMin + 1e-3);
    }
  });

  it('recycles its fixed pool during a long show', () => {
    const e = new FireworksEngine(BUDGET);
    for (let i = 0; i < 60; i++) {
      e.launch((i * 0.618) % 1, 'main');
      run(e, 0.5);
    }
    expect(e.spawnedParticles).toBeGreaterThan(BUDGET.pool);
    expect(e.geometry.getAttribute('position').count).toBe(BUDGET.pool);
    for (let i = 0; i < BUDGET.pool; i++) expect(e.peek(i).velocity.every(Number.isFinite)).toBe(true);
    e.clear();
    expect(e.active).toBe(false);
  });
});
