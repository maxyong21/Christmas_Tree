import { describe, expect, it } from 'vitest';
import { ParticleEngine } from '../../src/particles/ParticleEngine';
import { CelebrationController, type FireworksLauncher } from '../../src/celebration/CelebrationController';
import { DEFAULT_CELEBRATION_CONFIG as C, type CelebrationConfig } from '../../src/celebration/celebrationConfig';
import { GestureController } from '../../src/interaction/GestureController';
import { GestureRecognizer } from '../../src/gestures/GestureRecognizer';
import { computeHandFeatures } from '../../src/gestures/handFeatures';
import { makeHand, POSES } from '../gestures/handFixtures';

const DT = 1 / 60;

/** Real particle engine + controller, opened in the configured initial state. */
function setup(config: Partial<CelebrationConfig> = {}) {
  const engine = new ParticleEngine();
  const celebration = new CelebrationController(engine, config);
  const shells: { stage: string; at: number }[] = [];
  let now = 0;
  const launcher: FireworksLauncher = { launch: (_seed, stage) => shells.push({ stage, at: now }) };
  celebration.setLauncher(launcher);
  engine.jumpTo(celebration.config.initialState);
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      each?.();
      engine.update(DT);
      celebration.update(DT);
      now += DT;
    }
  };
  return { engine, celebration, shells, run };
}

describe('CelebrationController', () => {
  it('opens dispersed, with no fireworks and no message', () => {
    const { engine, celebration, shells, run } = setup();
    run(10);
    expect(engine.getState()).toBe('DISPERSED');
    expect(engine.disperse).toBe(1);
    expect(celebration.getCount()).toBe(0);
    expect(celebration.isMessageVisible()).toBe(false);
    expect(shells).toHaveLength(0);
  });

  it('starts only once assembly completes, 2–3 s after the fist', () => {
    const { engine, celebration, shells, run } = setup();
    run(1);
    engine.assemble('gesture');
    let t = 0;
    while (celebration.getCount() === 0 && t < 5) {
      expect(shells).toHaveLength(0);
      run(DT);
      t += DT;
    }
    expect(t).toBeGreaterThan(2);
    expect(t).toBeLessThan(3);
    expect(engine.scatter).toBeLessThanOrEqual(C.assembledThreshold);
    expect(shells[0].stage).toBe('opening');
  });

  it('reveals the message after the fireworks begin and keeps it visible', () => {
    const { engine, celebration, shells, run } = setup();
    run(0.5);
    engine.assemble('gesture');
    while (celebration.getCount() === 0) run(DT);
    expect(shells.length).toBeGreaterThan(0);
    expect(celebration.isMessageVisible()).toBe(false);
    run(C.messageDelay + 0.1);
    expect(celebration.isMessageVisible()).toBe(true);
    run(60);
    expect(celebration.isMessageVisible()).toBe(true);
    expect(celebration.getCount()).toBe(1);
  });

  it('fires an opening salvo, then a main show that tapers off and stops with the soundtrack', () => {
    const { engine, shells, run } = setup();
    run(0.5);
    engine.assemble('gesture');
    run(100);
    expect(shells.filter((s) => s.stage === 'opening')).toHaveLength(C.openingShells);
    const start = shells[0].at;
    const between = (a: number, b: number) => shells.filter((s) => s.at - start >= a && s.at - start < b).length;
    expect(between(0, 10)).toBeGreaterThan(10);
    expect(between(50, 60)).toBeLessThan(between(10, 20) / 2);
    expect(between(50, 60)).toBeGreaterThan(0);
    expect(between(C.mainDuration + C.taperDuration, 100)).toBe(0);
  });

  it('holding or repeating the assemble input never restarts the show', () => {
    const { engine, celebration, run } = setup();
    run(0.5);
    run(20, () => engine.assemble('gesture'));
    expect(celebration.getCount()).toBe(1);
  });

  it.each(['DISPERSED', 'EXPLODED'] as const)('celebrates again after %s → assemble', (state) => {
    const { engine, celebration, run } = setup();
    run(0.5);
    engine.assemble('gesture');
    run(6);
    for (let n = 2; n <= 4; n++) {
      engine.setState(state, 'gesture');
      run(0.1);
      expect(celebration.getPhase()).toBe('fading');
      expect(celebration.isMessageVisible()).toBe(false);
      run(2);
      engine.assemble('gesture');
      run(6);
      expect(celebration.getCount()).toBe(n);
      expect(celebration.isMessageVisible()).toBe(true);
    }
  });

  it('a brief flicker out of the tree does not re-trigger', () => {
    const { engine, celebration, run } = setup();
    run(0.5);
    engine.assemble('gesture');
    run(8);
    engine.setState('EXPLODED', 'gesture');
    run(0.2);
    engine.assemble('gesture');
    run(8);
    expect(celebration.getCount()).toBe(1);
  });

  it('cancels when the assembly is interrupted, then celebrates once when it completes', () => {
    const { engine, celebration, shells, run } = setup();
    run(0.5);
    engine.assemble('gesture');
    run(1);
    engine.setState('EXPLODED', 'gesture');
    run(5);
    expect(celebration.getCount()).toBe(0);
    expect(shells).toHaveLength(0);
    engine.assemble('gesture');
    run(5);
    expect(celebration.getCount()).toBe(1);
  });

  it('works from the keyboard cycle and ignores sources that are not allowed', () => {
    const a = setup();
    a.run(0.5);
    expect(a.engine.cycle('keyboard')).toBe('TREE');
    a.run(4);
    expect(a.celebration.getCount()).toBe(1);

    const b = setup();
    b.run(0.5);
    b.engine.assemble('system');
    b.run(4);
    expect(b.celebration.getCount()).toBe(0);
  });

  it('stops observing the engine after dispose', () => {
    const { engine, celebration, run } = setup();
    run(0.5);
    celebration.dispose();
    engine.assemble('gesture');
    run(4);
    expect(celebration.getCount()).toBe(0);
  });

  it('hand poses drive the full loop: fist, pinch, fist, open palm, fist', () => {
    const { engine, celebration, run } = setup();
    const recognizer = new GestureRecognizer();
    const controller = new GestureController(engine, { setHand: () => {} });
    let ms = 0;
    const show = (pose: keyof typeof POSES, seconds: number) => {
      const features = computeHandFeatures(makeHand(POSES[pose]));
      run(seconds, () => {
        ms += DT * 1000;
        controller.apply(recognizer.update(features, ms).gesture, features);
      });
    };
    show('fist', 6);
    expect(engine.getState()).toBe('TREE');
    expect(celebration.getCount()).toBe(1);
    show('pinch', 3);
    expect(engine.getState()).toBe('DISPERSED');
    expect(celebration.isMessageVisible()).toBe(false);
    show('fist', 6);
    expect(celebration.getCount()).toBe(2);
    show('open', 3);
    expect(engine.getState()).toBe('EXPLODED');
    show('fist', 6);
    expect(celebration.getCount()).toBe(3);
    expect(celebration.isMessageVisible()).toBe(true);
  });
});
