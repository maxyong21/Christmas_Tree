import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ParticleEngine, type ParticleState } from '../../src/particles/ParticleEngine';
import { CelebrationController } from '../../src/celebration/CelebrationController';
import { CelebrationAudioController } from '../../src/audio/CelebrationAudioController';
import { GestureController } from '../../src/interaction/GestureController';
import { GestureRecognizer } from '../../src/gestures/GestureRecognizer';
import { computeHandFeatures } from '../../src/gestures/handFeatures';
import { makeHand, POSES } from '../gestures/handFixtures';
import { flush, makeAudio } from './fakeAudio';

const DT = 1 / 60;

/** The real engine, celebration and audio code; only the browser's audio output is fake. */
async function setup(options: Parameters<typeof makeAudio>[0] & { locked?: boolean } = {}) {
  const engine = new ParticleEngine();
  const celebration = new CelebrationController(engine);
  const a = makeAudio(options);
  const controller = new CelebrationAudioController(celebration, a.audio);
  engine.jumpTo('DISPERSED');
  if (!options.locked) a.audio.unlock();
  await flush();
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      each?.();
      engine.update(DT);
      celebration.update(DT);
      a.contexts.forEach((c) => c.advance(DT));
    }
  };
  const untilCelebration = () => {
    const n = celebration.getCount();
    for (let i = 0; i < 600 && celebration.getCount() === n; i++) run(DT);
  };
  return { engine, celebration, controller, run, untilCelebration, ...a };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('event synchronization', () => {
  it('is completely silent while the opening scene is scattered', async () => {
    const { run, ctx } = await setup();
    run(60);
    expect(ctx().sources).toHaveLength(0);
  });

  it('exploding and dispersing without assembling stays silent', async () => {
    const { engine, run, ctx } = await setup();
    for (const s of ['EXPLODED', 'DISPERSED', 'EXPLODED'] as ParticleState[]) {
      engine.setState(s, 'gesture');
      run(3);
    }
    expect(ctx().sources).toHaveLength(0);
  });

  it('build starts with the assembly; main starts from its first sample with the celebration', async () => {
    const { engine, celebration, run, untilCelebration, ctx } = await setup();
    run(1);
    engine.assemble('gesture');
    expect(ctx().playing('build')).toHaveLength(1);
    expect(ctx().started('main')).toHaveLength(0);
    const assemblyAt = ctx().currentTime;
    untilCelebration();
    expect(celebration.getCount()).toBe(1);
    const [main] = ctx().started('main');
    expect(main.startedAt! - assemblyAt).toBeGreaterThan(2);
    expect(main.startedAt! - assemblyAt).toBeLessThan(2.5);
    expect(main.offset).toBe(0);
    expect(main.audible()).toBeGreaterThan(0.3); // no fade on the climax
    run(0.3);
    expect(ctx().playing('build')).toHaveLength(0);
    expect(ctx().playing('main')).toHaveLength(1);
  });

  it('the build-up fades in gently', async () => {
    const { engine, run, ctx } = await setup();
    run(1);
    engine.assemble('gesture');
    const [build] = ctx().playing('build');
    expect(build.audible()).toBe(0);
    run(0.15);
    const early = build.audible();
    run(0.3);
    expect(early).toBeGreaterThan(0);
    expect(build.audible()).toBeGreaterThan(early);
  });

  it('plays the chime exactly when the message appears', async () => {
    const { engine, celebration, run, untilCelebration, ctx } = await setup();
    run(1);
    engine.assemble('ui');
    untilCelebration();
    expect(ctx().started('chime')).toHaveLength(0);
    while (!celebration.isMessageVisible()) run(DT);
    expect(ctx().started('chime')).toHaveLength(1);
    run(90);
    expect(ctx().started('chime')).toHaveLength(1);
    expect(ctx().started('sparkle')).toHaveLength(1);
  });

  it('ends naturally without looping while the message stays', async () => {
    const { engine, celebration, run, ctx, audio } = await setup();
    run(1);
    engine.assemble('keyboard');
    run(100);
    expect(ctx().started('main')).toHaveLength(1);
    expect(ctx().playing('main')).toHaveLength(0);
    expect(audio.getSnapshot().musicPlaying).toBe(false);
    expect(celebration.isMessageVisible()).toBe(true);
  });

  it.each(['gesture', 'keyboard', 'ui'] as const)('behaves the same for %s assembly', async (source) => {
    const { engine, run, ctx } = await setup();
    run(1);
    engine.assemble(source);
    run(5);
    expect([ctx().started('build').length, ctx().started('main').length]).toEqual([1, 1]);
  });
});

describe('repeated input', () => {
  it('holding a fist (assemble every frame) never restarts anything', async () => {
    const { engine, run, ctx } = await setup();
    run(1);
    run(30, () => engine.assemble('gesture'));
    expect(ctx().started('build')).toHaveLength(1);
    expect(ctx().started('main')).toHaveLength(1);
    expect(ctx().started('sparkle')).toHaveLength(1);
    expect(ctx().started('chime')).toHaveLength(1);
  });

  it('a flicker during assembly carries the build-up on instead of restarting it', async () => {
    const { engine, run, ctx } = await setup();
    run(1);
    engine.assemble('gesture');
    run(1);
    engine.setState('EXPLODED', 'gesture');
    run(0.2);
    engine.assemble('gesture');
    run(1);
    expect(ctx().started('build')).toHaveLength(1);
    expect(ctx().started('sparkle')).toHaveLength(1);
    expect(ctx().playing('build')[0].audible()).toBeGreaterThan(0.3);
    run(4);
    expect(ctx().started('main')).toHaveLength(1);
  });

  it('cancelled assembly: the build-up fades out and no climax plays', async () => {
    const { engine, run, ctx } = await setup();
    run(1);
    engine.assemble('gesture');
    run(1);
    engine.setState('DISPERSED', 'gesture');
    run(0.3);
    const fading = ctx().playing('build')[0].audible();
    expect(fading).toBeGreaterThan(0);
    run(3);
    expect(ctx().playing('build')).toHaveLength(0);
    expect(ctx().started('main')).toHaveLength(0);
    run(30);
    expect(ctx().sources.filter((s) => !s.ended)).toHaveLength(0);
  });

  it.each(['DISPERSED', 'EXPLODED'] as const)('%s fades the music; the next assembly starts cleanly', async (state) => {
    const { engine, run, ctx } = await setup();
    run(1);
    engine.assemble('gesture');
    run(8);
    for (let n = 2; n <= 3; n++) {
      engine.setState(state, 'gesture');
      run(3);
      expect(ctx().playing('m')).toHaveLength(0);
      expect(ctx().started('main')).toHaveLength(n - 1);
      engine.assemble('gesture');
      run(8);
      expect(ctx().started('build')).toHaveLength(n);
      expect(ctx().started('main')).toHaveLength(n);
      expect(ctx().started('main')[n - 1].offset).toBe(0);
      expect(ctx().playing('main')).toHaveLength(1);
    }
  });

  it('hand poses drive the full loop, with one soundtrack per celebration', async () => {
    const { engine, run, ctx } = await setup();
    const recognizer = new GestureRecognizer();
    const gestures = new GestureController(engine, { setHand: () => {} });
    let ms = 0;
    const show = (pose: keyof typeof POSES, seconds: number) => {
      const f = computeHandFeatures(makeHand(POSES[pose]));
      run(seconds, () => {
        ms += DT * 1000;
        gestures.apply(recognizer.update(f, ms).gesture, f);
      });
    };
    show('fist', 8);
    expect(ctx().started('main')).toHaveLength(1);
    show('pinch', 3);
    expect(ctx().playing('main')).toHaveLength(0);
    show('fist', 8);
    show('open', 3);
    show('fist', 8);
    expect(ctx().started('main')).toHaveLength(3);
    expect(ctx().playing('main')).toHaveLength(1);
  });
});

describe('when sound is not possible', () => {
  it('a missing soundtrack leaves the celebration and effects working', async () => {
    const { engine, celebration, run, ctx, audio } = await setup({ missing: 'music/' });
    run(1);
    engine.assemble('gesture');
    run(6);
    await flush();
    expect(celebration.getCount()).toBe(1);
    expect(celebration.isMessageVisible()).toBe(true);
    expect(audio.getSnapshot()).toMatchObject({ musicUnavailable: true, musicPlaying: false });
    expect(ctx().started('music')).toHaveLength(0);
    expect(ctx().started('chime')).toHaveLength(1);
  });

  it('a missing build-up still gets the climax', async () => {
    const { engine, run, ctx } = await setup({ missing: 'build' });
    run(1);
    engine.assemble('gesture');
    run(5);
    expect(ctx().playing('main')).toHaveLength(1);
  });

  it('a corrupt file and a browser without Web Audio are both harmless', async () => {
    for (const o of [{ corrupt: 'main' }, { noContext: true }]) {
      const { engine, celebration, run, audio } = await setup(o);
      run(1);
      engine.assemble('gesture');
      run(6);
      audio.toggleMusic();
      audio.setMusicVolume(0.2);
      audio.checkBlocked();
      expect(celebration.isMessageVisible()).toBe(true);
    }
  });

  it('autoplay blocked: prompts, keeps the visuals going, and joins in time once allowed', async () => {
    const { engine, celebration, run, ctx, audio } = await setup({ allowed: false });
    audio.checkBlocked();
    expect(audio.getSnapshot().blocked).toBe(true);
    run(1);
    engine.assemble('gesture');
    run(8);
    expect(celebration.isMessageVisible()).toBe(true);
    expect(ctx().sources).toHaveLength(0);
    const elapsed = celebration.getElapsed();
    ctx().allowed = true;
    audio.unlock();
    await flush();
    expect(audio.getSnapshot()).toMatchObject({ blocked: false, musicPlaying: true });
    expect(ctx().playing('main')[0].offset).toBeCloseTo(elapsed, 1);
  });
});

describe('fireworks', () => {
  it('each shell sounds once, panned to its side', async () => {
    const { controller, run, ctx } = await setup();
    controller.onFirework('launch', -1, 1);
    run(1);
    controller.onFirework('burst', -1, 1);
    expect(ctx().started('launch')).toHaveLength(1);
    expect(ctx().started('explosion')).toHaveLength(1);
    const gain = [...ctx().started('explosion')[0].outputs][0];
    expect([...gain.outputs][0].pan.value).toBeLessThan(0);
  });
});

describe('cleanup', () => {
  it('stops listening and fades out when disposed', async () => {
    const { engine, controller, run, ctx } = await setup();
    run(1);
    engine.assemble('gesture');
    run(4);
    controller.dispose();
    run(1);
    expect(ctx().playing('main')).toHaveLength(0);
    engine.setState('DISPERSED', 'gesture');
    run(3);
    engine.assemble('gesture');
    run(5);
    expect(ctx().started('main')).toHaveLength(1);
  });
});
