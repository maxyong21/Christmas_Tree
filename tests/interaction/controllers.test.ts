import { describe, expect, it } from 'vitest';
import { GestureController, type ParticleEngineLike } from '../../src/interaction/GestureController';
import { HandRotationController } from '../../src/interaction/HandRotationController';
import { ParticleEngine, type ParticleState } from '../../src/particles/ParticleEngine';
import { computeHandFeatures, type HandFeatures } from '../../src/gestures/handFeatures';
import { makeHand, POSES } from '../gestures/handFixtures';

class FakeEngine implements ParticleEngineLike {
  state: ParticleState = 'TREE';
  intensity = 1;
  calls: string[] = [];
  getState() {
    return this.state;
  }
  setState(s: ParticleState) {
    this.calls.push(`state:${s}`);
    this.state = s;
  }
  setIntensity(v: number) {
    this.intensity = v;
  }
  assemble() {
    this.calls.push('assemble');
    this.state = 'TREE';
    this.intensity = 1;
  }
}

const rot = () => {
  const r = { last: undefined as number | null | undefined, setHand: (x: number | null) => (r.last = x) };
  return r;
};

describe('GestureController', () => {
  const open = computeHandFeatures(makeHand(POSES.open));

  it('open palm explodes, fist assembles, pinch disperses', () => {
    const engine = new FakeEngine();
    const c = new GestureController(engine, rot());
    c.apply('OPEN_PALM', open);
    expect(engine.state).toBe('EXPLODED');
    c.apply('FIST', computeHandFeatures(makeHand(POSES.fist)));
    expect(engine.state).toBe('TREE');
    c.apply('PINCH', computeHandFeatures(makeHand(POSES.pinch)));
    expect(engine.state).toBe('DISPERSED');
  });

  it('does not re-trigger the same state every frame', () => {
    const engine = new FakeEngine();
    const c = new GestureController(engine, rot());
    for (let i = 0; i < 10; i++) c.apply('OPEN_PALM', open);
    expect(engine.calls).toEqual(['state:EXPLODED']);
  });

  it('a more open hand explodes more strongly; raising the hand adds strength', () => {
    const engine = new FakeEngine();
    const c = new GestureController(engine, rot());
    const base: HandFeatures = { ...open, palmY: 0.5 };
    c.apply('OPEN_PALM', { ...base, openness: 0.6 });
    const partly = engine.intensity;
    c.apply('OPEN_PALM', { ...base, openness: 0.9 });
    const fully = engine.intensity;
    c.apply('OPEN_PALM', { ...base, openness: 0.6, palmY: 0.2 });
    const raised = engine.intensity;
    expect(fully).toBeGreaterThan(partly);
    expect(raised).toBeGreaterThan(partly);
    for (const v of [partly, fully, raised]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('pinch distance controls dispersion strength', () => {
    const engine = new FakeEngine();
    const c = new GestureController(engine, rot());
    const pinch = computeHandFeatures(makeHand(POSES.pinch));
    c.apply('PINCH', { ...pinch, pinchDistance: 0.2 });
    const tight = engine.intensity;
    c.apply('PINCH', { ...pinch, pinchDistance: 1.0 });
    expect(engine.intensity).toBeGreaterThan(tight + 0.5);
  });

  it('holds the particle state when the gesture is NONE or the hand is lost', () => {
    const engine = new FakeEngine();
    const r = rot();
    const c = new GestureController(engine, r);
    c.apply('OPEN_PALM', open);
    c.apply('NONE', open);
    c.handLost();
    expect(engine.state).toBe('EXPLODED');
    expect(r.last).toBeNull();
  });

  it('steers rotation with the mirrored horizontal hand position', () => {
    const r = rot();
    const c = new GestureController(new FakeEngine(), r);
    c.apply('NONE', { ...open, palmX: 0.2 }); // camera-left = user's right
    expect(r.last).toBeCloseTo(0.8);
  });

  it('drives the real ParticleEngine end to end', () => {
    const engine = new ParticleEngine();
    const c = new GestureController(engine, rot());
    c.apply('PINCH', computeHandFeatures(makeHand(POSES.pinch)));
    for (let i = 0; i < 240; i++) engine.update(1 / 60);
    expect(engine.disperse).toBeCloseTo(1, 3);
    c.apply('FIST', computeHandFeatures(makeHand(POSES.fist)));
    for (let i = 0; i < 240; i++) engine.update(1 / 60);
    expect(engine.scatter).toBe(0);
  });
});

describe('HandRotationController', () => {
  const settle = (c: HandRotationController) => {
    for (let i = 0; i < 300; i++) c.update(1 / 60);
  };

  it('holds still inside the dead zone', () => {
    const c = new HandRotationController();
    c.setHand(0.55);
    settle(c);
    expect(c.velocity).toBe(0);
  });

  it('turns towards the side the hand is on, faster near the edge', () => {
    const c = new HandRotationController({ maxSpeed: 2 });
    c.setHand(0.8);
    settle(c);
    const mid = c.velocity;
    c.setHand(1);
    settle(c);
    expect(mid).toBeGreaterThan(0);
    expect(c.velocity).toBeCloseTo(2, 3);
    c.setHand(0);
    settle(c);
    expect(c.velocity).toBeCloseTo(-2, 3);
  });

  it('eases smoothly (no jump) and returns to zero when the hand is lost', () => {
    const c = new HandRotationController({ maxSpeed: 2 });
    c.setHand(1);
    c.update(1 / 60);
    expect(c.velocity).toBeLessThan(0.5);
    settle(c);
    c.setHand(null);
    settle(c);
    expect(c.velocity).toBe(0);
  });

  it('ignores invalid input', () => {
    const c = new HandRotationController();
    c.setHand(Number.NaN);
    c.update(Number.NaN);
    settle(c);
    expect(c.velocity).toBe(0);
  });
});
