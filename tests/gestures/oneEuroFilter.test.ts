import { describe, expect, it } from 'vitest';
import { OneEuroFilterArray } from '../../src/gestures/OneEuroFilter';
import { createRng } from '../../src/utils/math';

describe('OneEuroFilterArray', () => {
  it('passes the first sample through unchanged', () => {
    const f = new OneEuroFilterArray(3);
    expect(Array.from(f.filter([0.1, 0.2, 0.3], 0))).toEqual([0.1, 0.2, 0.3].map(Math.fround));
  });

  it('reduces jitter on a stationary signal', () => {
    const f = new OneEuroFilterArray(1);
    const rng = createRng(1);
    let rawVar = 0;
    let outVar = 0;
    for (let i = 0; i < 300; i++) {
      const raw = 0.5 + (rng() - 0.5) * 0.02;
      const out = f.filter([raw], i / 30)[0];
      if (i > 30) {
        rawVar += (raw - 0.5) ** 2;
        outVar += (out - 0.5) ** 2;
      }
    }
    expect(outVar).toBeLessThan(rawVar * 0.5);
  });

  it('follows fast motion with little lag', () => {
    const f = new OneEuroFilterArray(1);
    let out = 0;
    for (let i = 0; i <= 30; i++) out = f.filter([i / 30], i / 30)[0]; // 1 unit/s ramp
    expect(Math.abs(out - 1)).toBeLessThan(0.06);
  });

  it('converges to a step change', () => {
    const f = new OneEuroFilterArray(1);
    f.filter([0], 0);
    let out = 0;
    for (let i = 1; i <= 60; i++) out = f.filter([1], i / 30)[0];
    expect(out).toBeGreaterThan(0.99);
  });

  it('reuses its output buffer and re-seeds after reset()', () => {
    const f = new OneEuroFilterArray(2);
    const a = f.filter([0, 0], 0);
    expect(f.filter([1, 1], 0.033)).toBe(a);
    f.reset();
    expect(Array.from(f.filter([5, 6], 0.1))).toEqual([5, 6]);
  });
});
