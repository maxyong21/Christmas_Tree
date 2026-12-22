import { describe, expect, it } from 'vitest';
import { GROUND_Y, ParticleKind, generateOrnaments, generateTreeParticles } from '../../src/particles/treeGeometry';
import { TREE_SHAPE, envelopeRadius, treeRadius } from '../../src/particles/treeShape';
import { createRng } from '../../src/utils/math';
import { classifyRenderer, qualityForTier } from '../../src/utils/deviceCapabilities';

describe('createRng', () => {
  it('is deterministic for a given seed and within [0,1)', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('tree silhouette', () => {
  it('narrows from base to tip', () => {
    expect(envelopeRadius(0)).toBeCloseTo(TREE_SHAPE.baseRadius);
    expect(treeRadius(1)).toBe(0);
    for (let t = 0; t < 0.95; t += 0.05) expect(envelopeRadius(t + 0.05)).toBeLessThan(envelopeRadius(t));
  });

  it('never exceeds the envelope (layered skirts sit inside it)', () => {
    for (let t = 0; t <= 1; t += 0.01) expect(treeRadius(t)).toBeLessThanOrEqual(envelopeRadius(t) + 1e-9);
  });
});

describe('generateTreeParticles', () => {
  const data = generateTreeParticles(12000, 2025);

  it('allocates exactly the requested particle count', () => {
    expect(data.positions.length).toBe(12000 * 3);
    expect(data.colors.length).toBe(12000 * 3);
    expect(data.sizes.length).toBe(12000);
    expect(data.kinds.length).toBe(12000);
  });

  it('is deterministic for the same seed and differs for another', () => {
    const again = generateTreeParticles(12000, 2025);
    expect(again.positions).toEqual(data.positions);
    const other = generateTreeParticles(12000, 7);
    expect(other.positions).not.toEqual(data.positions);
  });

  it('produces only finite values', () => {
    for (const arr of [data.positions, data.colors, data.sizes, data.seeds]) {
      for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i])).toBe(true);
    }
  });

  it('keeps every tree particle within the cone silhouette (with jitter tolerance)', () => {
    let outside = 0;
    for (let i = 0; i < data.count; i++) {
      if (data.kinds[i] === ParticleKind.Ground) continue;
      const x = data.positions[i * 3];
      const y = data.positions[i * 3 + 1];
      const z = data.positions[i * 3 + 2];
      const t = (y - TREE_SHAPE.baseY) / TREE_SHAPE.height;
      expect(t).toBeGreaterThan(-0.1);
      expect(t).toBeLessThan(1.05);
      if (Math.hypot(x, z) > envelopeRadius(Math.max(0, t)) * 1.12 + 0.25) outside++;
    }
    expect(outside / data.count).toBeLessThan(0.002);
  });

  it('is bottom-heavy: more particles in the lower half than the upper half', () => {
    let lower = 0;
    let upper = 0;
    for (let i = 0; i < data.count; i++) {
      if (data.kinds[i] === ParticleKind.Ground) continue;
      const t = (data.positions[i * 3 + 1] - TREE_SHAPE.baseY) / TREE_SHAPE.height;
      if (t < 0.5) lower++;
      else upper++;
    }
    expect(lower).toBeGreaterThan(upper * 2);
  });

  it('contains every particle category with needles as the majority', () => {
    const counts = new Map<number, number>();
    data.kinds.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
    for (const k of Object.values(ParticleKind)) expect(counts.get(k) ?? 0).toBeGreaterThan(0);
    expect(counts.get(ParticleKind.Needle)! / data.count).toBeGreaterThan(0.7);
  });

  it('keeps ground particles on the floor plane', () => {
    for (let i = 0; i < data.count; i++) {
      if (data.kinds[i] !== ParticleKind.Ground) continue;
      expect(data.positions[i * 3 + 1]).toBeGreaterThan(GROUND_Y - 0.1);
    }
  });

  it('varies particle sizes (not uniform)', () => {
    const sizes = Array.from(data.sizes);
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(3);
  });
});

describe('generateOrnaments', () => {
  it('places spaced ornaments with sparing red accents', () => {
    const o = generateOrnaments(7, 40);
    expect(o.length).toBeGreaterThanOrEqual(30);
    const red = o.filter((x) => x.type === 'red').length;
    expect(red).toBeGreaterThan(0);
    expect(red / o.length).toBeLessThan(0.3);
    for (let i = 0; i < o.length; i++)
      for (let j = i + 1; j < o.length; j++) {
        const d = Math.hypot(o[i].x - o[j].x, o[i].y - o[j].y, o[i].z - o[j].z);
        expect(d).toBeGreaterThan(0.2);
      }
  });
});

describe('device capability classification', () => {
  it('maps renderer strings to quality tiers', () => {
    expect(classifyRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('discrete');
    expect(classifyRenderer('ANGLE (AMD, AMD Radeon(TM) 890M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('integrated');
    expect(classifyRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe('software');
    expect(qualityForTier('discrete')).toBe('high');
    expect(qualityForTier('integrated')).toBe('medium');
    expect(qualityForTier('software')).toBe('low');
  });
});
