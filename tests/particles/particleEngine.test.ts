import { describe, expect, it } from 'vitest';
import { ParticleEngine, type ParticleState } from '../../src/particles/ParticleEngine';
import { generateTreeParticles, ParticleKind } from '../../src/particles/treeGeometry';
import { generateScatterTargets } from '../../src/particles/scatterTargets';

const run = (e: ParticleEngine, seconds: number, fps = 60) => {
  for (let i = 0; i < seconds * fps; i++) e.update(1 / fps);
};

describe('ParticleEngine', () => {
  it('starts assembled and settled', () => {
    const e = new ParticleEngine();
    expect(e.getState()).toBe('TREE');
    expect(e.explode).toBe(0);
    expect(e.disperse).toBe(0);
    expect(e.scatter).toBe(0);
    expect(e.settled).toBe(true);
  });

  it.each<[ParticleState, 'explode' | 'disperse']>([
    ['EXPLODED', 'explode'],
    ['DISPERSED', 'disperse'],
  ])('transitions smoothly and monotonically into %s', (state, key) => {
    const e = new ParticleEngine();
    e.setState(state);
    let prev = 0;
    let maxStep = 0;
    for (let i = 0; i < 240; i++) {
      e.update(1 / 60);
      const v = e[key];
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9); // no backtracking
      maxStep = Math.max(maxStep, v - prev);
      prev = v;
    }
    expect(prev).toBeCloseTo(1, 4);
    expect(maxStep).toBeLessThan(0.08); // no sudden jumps at 60 fps
    expect(e.settled).toBe(true);
  });

  it('eases in: the first frame moves very little', () => {
    const e = new ParticleEngine();
    e.setState('EXPLODED');
    e.update(1 / 60);
    expect(e.explode).toBeGreaterThan(0);
    expect(e.explode).toBeLessThan(0.01);
  });

  it('reassembles back to exactly the tree', () => {
    const e = new ParticleEngine();
    e.setState('EXPLODED');
    run(e, 1);
    e.assemble();
    expect(e.getState()).toBe('TREE');
    run(e, 4);
    expect(e.explode).toBe(0);
    expect(e.disperse).toBe(0);
    expect(e.intensity).toBe(1);
  });

  it('blends continuously when switching between scattered states mid-transition', () => {
    const e = new ParticleEngine();
    e.setState('EXPLODED');
    run(e, 0.4);
    const before = e.explode;
    e.setState('DISPERSED');
    e.update(1 / 60);
    expect(Math.abs(e.explode - before)).toBeLessThan(0.05);
    run(e, 4);
    expect(e.explode).toBeCloseTo(0, 4);
    expect(e.disperse).toBeCloseTo(1, 4);
  });

  it('is frame-rate independent', () => {
    const a = new ParticleEngine();
    const b = new ParticleEngine();
    a.setState('EXPLODED');
    b.setState('EXPLODED');
    run(a, 0.5, 30);
    run(b, 0.5, 144);
    expect(a.explode).toBeCloseTo(b.explode, 2);
  });

  it('clamps huge frame deltas (tab switch) so nothing teleports', () => {
    const e = new ParticleEngine();
    e.setState('EXPLODED');
    e.update(5);
    expect(e.explode).toBeLessThan(0.05);
  });

  it('ignores invalid deltas and clamps intensity', () => {
    const e = new ParticleEngine();
    e.setState('EXPLODED');
    e.update(Number.NaN);
    e.update(-1);
    expect(e.explode).toBe(0);
    e.setIntensity(7);
    run(e, 4);
    expect(e.intensity).toBe(1);
    e.setIntensity(-3);
    run(e, 4);
    expect(e.intensity).toBe(0);
    e.setIntensity(Number.NaN);
    run(e, 4);
    expect(e.intensity).toBe(1);
  });

  it('cycle() goes TREE → EXPLODED → DISPERSED → TREE', () => {
    const e = new ParticleEngine();
    expect([e.cycle(), e.cycle(), e.cycle()]).toEqual(['EXPLODED', 'DISPERSED', 'TREE']);
  });

  it('notifies listeners only on discrete changes, and unsubscribes', () => {
    const e = new ParticleEngine();
    const seen: ParticleState[] = [];
    const off = e.onStateChange((s) => seen.push(s));
    e.setState('EXPLODED');
    e.setState('EXPLODED');
    run(e, 1);
    e.setState('TREE');
    off();
    e.setState('DISPERSED');
    expect(seen).toEqual(['EXPLODED', 'TREE']);
  });
});

describe('generateScatterTargets', () => {
  const tree = generateTreeParticles(6000, 2025);
  const t = generateScatterTargets(tree.positions, tree.kinds, 2025);

  it('allocates one explode offset and one drift home per particle, all finite', () => {
    expect(t.explode.length).toBe(6000 * 3);
    expect(t.drift.length).toBe(6000 * 3);
    for (const arr of [t.explode, t.drift]) for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i])).toBe(true);
  });

  it('is deterministic for the same seed', () => {
    const again = generateScatterTargets(tree.positions, tree.kinds, 2025);
    expect(again.explode).toEqual(t.explode);
    expect(again.drift).toEqual(t.drift);
  });

  it('explodes outward: exploded particles are farther from the axis than in the tree', () => {
    let outward = 0;
    let total = 0;
    for (let i = 0; i < tree.count; i++) {
      if (tree.kinds[i] === ParticleKind.Ground) continue;
      const x = tree.positions[i * 3];
      const z = tree.positions[i * 3 + 2];
      const ex = x + t.explode[i * 3];
      const ez = z + t.explode[i * 3 + 2];
      if (Math.hypot(ex, ez) > Math.hypot(x, z)) outward++;
      total++;
    }
    expect(outward / total).toBeGreaterThan(0.97);
  });

  it('keeps ground particles low and close during an explosion', () => {
    for (let i = 0; i < tree.count; i++) {
      if (tree.kinds[i] !== ParticleKind.Ground) continue;
      expect(Math.hypot(t.explode[i * 3], t.explode[i * 3 + 1], t.explode[i * 3 + 2])).toBeLessThan(3);
    }
  });

  it('disperses particles into a shell around the tree, not inside it', () => {
    let inside = 0;
    for (let i = 0; i < tree.count; i++) {
      if (Math.hypot(t.drift[i * 3], t.drift[i * 3 + 2]) < 1.0) inside++;
    }
    expect(inside / tree.count).toBeLessThan(0.05);
  });
});
