import { describe, expect, it } from 'vitest';
import { computeHandFeatures, createHandFeatures, type HandFeatures } from '../../src/gestures/handFeatures';
import { classifyGesture, GestureRecognizer } from '../../src/gestures/GestureRecognizer';
import { DEFAULT_GESTURE_CONFIG } from '../../src/gestures/gestureConfig';
import { makeHand, POSES, type HandPose, type Placement } from './handFixtures';

const features = (pose: HandPose, place?: Placement) => computeHandFeatures(makeHand(pose, place));

const PLACEMENTS: Placement[] = [
  {},
  { rotation: 0.6, scale: 0.3, x: 0.3, y: 0.6 },
  { rotation: -1.2, scale: 0.1, x: 0.7, y: 0.5 },
  { rotation: Math.PI, scale: 0.22 },
];

describe('hand features', () => {
  it('measures an open hand as open and a fist as closed', () => {
    const open = features(POSES.open);
    const fist = features(POSES.fist);
    expect(open.openness).toBeGreaterThan(0.75);
    expect(open.extendedFingers).toBe(4);
    expect(fist.openness).toBeLessThan(0.15);
    expect(fist.extendedFingers).toBe(0);
  });

  it('is invariant to hand rotation, size and position in the frame', () => {
    for (const pose of Object.values(POSES)) {
      const ref = features(pose);
      for (const place of PLACEMENTS) {
        const f = features(pose, place);
        expect(f.openness).toBeCloseTo(ref.openness, 3);
        expect(f.pinchDistance).toBeCloseTo(ref.pinchDistance, 3);
        expect(f.index).toBeCloseTo(ref.index, 3);
      }
    }
  });

  it('compensates for non-square video when given the aspect ratio', () => {
    const lm = makeHand(POSES.open, { scale: 0.2 });
    const square = computeHandFeatures(lm, 1);
    // Squash x as a 16:9 camera would, then undo it via the aspect parameter.
    const squashed = lm.map((v, i) => (i % 3 === 0 ? 0.5 + (v - 0.5) / (16 / 9) : i % 3 === 2 ? v / (16 / 9) : v));
    const corrected = computeHandFeatures(squashed, 16 / 9);
    expect(corrected.openness).toBeCloseTo(square.openness, 3);
    expect(corrected.pinchDistance).toBeCloseTo(square.pinchDistance, 3);
  });

  it('writes into a provided object instead of allocating', () => {
    const out = createHandFeatures();
    expect(computeHandFeatures(makeHand(POSES.open), 1, out)).toBe(out);
  });

  it('reports palm position in camera coordinates', () => {
    const f = features(POSES.open, { x: 0.2, y: 0.8 });
    expect(f.palmX).toBeLessThan(0.3);
    expect(f.palmY).toBeGreaterThan(0.6);
  });
});

describe('classifyGesture', () => {
  it.each(PLACEMENTS)('recognises open palm, fist and pinch at %o', (place) => {
    expect(classifyGesture(features(POSES.open, place))).toBe('OPEN_PALM');
    expect(classifyGesture(features(POSES.fist, place))).toBe('FIST');
    expect(classifyGesture(features(POSES.pinch, place))).toBe('PINCH');
    expect(classifyGesture(features(POSES.okSign, place))).toBe('PINCH');
  });

  it('never reports a fist as a pinch, even though the thumb is near the index', () => {
    const fist = features(POSES.fist);
    // The thumb tip is within pinch range in a fist…
    expect(fist.pinchDistance).toBeLessThan(DEFAULT_GESTURE_CONFIG.pinchEnter);
    // …but the curled index rules the pinch out, from any previous state.
    for (const prev of ['NONE', 'OPEN_PALM', 'PINCH', 'FIST'] as const) expect(classifyGesture(fist, prev)).toBe('FIST');
  });

  it('never reports a pinch as a fist', () => {
    for (const prev of ['NONE', 'OPEN_PALM', 'PINCH', 'FIST'] as const) {
      expect(classifyGesture(features(POSES.pinch), prev)).not.toBe('FIST');
    }
  });

  it('keeps a pinch while thumb and index open apart (pinch-to-control), but does not start one that way', () => {
    const wide = features(POSES.pinchWide);
    expect(classifyGesture(wide, 'NONE')).toBe('NONE');
    expect(classifyGesture(wide, 'PINCH')).toBe('PINCH');
  });

  it('does not hold a pinch once the hand relaxes open', () => {
    expect(classifyGesture(features(POSES.relaxed), 'PINCH')).not.toBe('PINCH');
  });

  it('reports NONE for an ambiguous half-open hand', () => {
    expect(classifyGesture(features(POSES.relaxed), 'NONE')).toBe('NONE');
  });

  it('applies hysteresis: open-palm exit threshold is looser than its entry threshold', () => {
    const f: HandFeatures = { ...features(POSES.open), openness: 0.62 };
    expect(classifyGesture(f, 'NONE')).toBe('NONE'); // below openEnter (0.68)
    expect(classifyGesture(f, 'OPEN_PALM')).toBe('OPEN_PALM'); // above openExit (0.56)
  });
});

describe('GestureRecognizer (temporal stability)', () => {
  const open = features(POSES.open);
  const fist = features(POSES.fist);
  const pinch = features(POSES.pinch);
  const relaxed = features(POSES.relaxed);
  const { confirmMs, cooldownMs, noneMs } = DEFAULT_GESTURE_CONFIG;

  it('only accepts a gesture after it persists for confirmMs', () => {
    const r = new GestureRecognizer();
    expect(r.update(open, 0).gesture).toBe('NONE');
    expect(r.update(open, confirmMs - 10).gesture).toBe('NONE');
    const res = r.update(open, confirmMs + 1);
    expect(res.gesture).toBe('OPEN_PALM');
    expect(res.changed).toBe(true);
    expect(r.update(open, confirmMs + 34).changed).toBe(false);
  });

  it('ignores single-frame flickers', () => {
    const r = new GestureRecognizer();
    let t = 0;
    for (; t <= 400; t += 33) r.update(open, t);
    expect(r.gesture).toBe('OPEN_PALM');
    // One fist frame, one pinch frame, interleaved with the palm.
    for (const f of [fist, open, pinch, open, fist, open]) {
      t += 33;
      expect(r.update(f, t).gesture).toBe('OPEN_PALM');
    }
  });

  it('enforces a cooldown between accepted changes', () => {
    const r = new GestureRecognizer({ confirmMs: 50, cooldownMs: 500 });
    r.update(open, 0);
    r.update(open, 60);
    expect(r.gesture).toBe('OPEN_PALM'); // accepted at t=60
    r.update(fist, 100);
    r.update(fist, 300);
    expect(r.gesture).toBe('OPEN_PALM'); // confirmed, but still cooling down
    r.update(fist, 561);
    expect(r.gesture).toBe('FIST');
  });

  it('needs longer to drop to NONE than to switch gestures', () => {
    const r = new GestureRecognizer();
    let t = 0;
    for (; t <= 300; t += 33) r.update(fist, t);
    expect(r.gesture).toBe('FIST');
    t += cooldownMs;
    const start = t;
    while (t - start < noneMs - 40) {
      r.update(relaxed, t);
      t += 33;
    }
    expect(r.gesture).toBe('FIST');
    for (let k = 0; k < 4; k++) r.update(relaxed, (t += 33));
    expect(r.gesture).toBe('NONE');
  });

  it('reset() forgets the current gesture', () => {
    const r = new GestureRecognizer();
    for (let t = 0; t <= 300; t += 33) r.update(fist, t);
    expect(r.gesture).toBe('FIST');
    r.reset();
    expect(r.gesture).toBe('NONE');
  });

  it('does not allocate a new result object per frame', () => {
    const r = new GestureRecognizer();
    expect(r.update(open, 0)).toBe(r.update(open, 33));
  });
});
