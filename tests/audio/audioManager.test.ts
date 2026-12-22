import { describe, expect, it } from 'vitest';
import { AUDIO_CONFIG } from '../../src/audio/audioConfig';
import { volumeToGain } from '../../src/audio/AudioManager';
import { flush, makeAudio, type FakeContext } from './fakeAudio';

const advance = (c: FakeContext, s: number) => {
  for (let i = 0; i < Math.round(s * 100); i++) c.advance(0.01);
};

async function ready(options: Parameters<typeof makeAudio>[0] = {}) {
  const a = makeAudio(options);
  a.audio.unlock();
  await flush();
  return { ...a, c: a.ctx() };
}

describe('files', () => {
  it('every configured file exists locally; nothing is streamed', () => {
    const urls = [...Object.values(AUDIO_CONFIG.music).map((m) => m.url), ...Object.values(AUDIO_CONFIG.sfx).flatMap((s) => s.urls)];
    const files = Object.keys(import.meta.glob('/public/audio/**/*.mp3'));
    for (const url of urls) {
      expect(url.startsWith('/audio/')).toBe(true);
      expect(files).toContain(`/public${url}`);
    }
  });
});

describe('unlocking', () => {
  it('creates nothing before a user gesture, then exactly one context', async () => {
    const { audio, contexts } = makeAudio();
    expect(contexts).toHaveLength(0);
    audio.unlock();
    audio.unlock();
    await flush();
    audio.unlock();
    expect(contexts).toHaveLength(1);
    expect(contexts[0].sources).toHaveLength(0);
  });
});

describe('mute and volume', () => {
  it('mute silences music and effects without stopping them; unmute restores', async () => {
    const { audio, c } = await ready();
    audio.playMusic('main');
    audio.playSfx('chime');
    advance(c, 0.5);
    const before = c.playing('main')[0].audible();
    audio.toggleMuted();
    advance(c, 0.5);
    expect(c.playing('main')[0].audible()).toBe(0);
    expect(c.playing('chime')[0].audible()).toBe(0);
    expect(audio.getMusicPosition()).toBeCloseTo(1, 1);
    audio.toggleMuted();
    advance(c, 0.5);
    expect(c.playing('main')[0].audible()).toBeCloseTo(before);
  });

  it('music and effects volumes are independent and change smoothly', async () => {
    const { audio, c } = await ready();
    audio.playMusic('main');
    audio.playSfx('chime');
    advance(c, 0.2);
    const music = c.playing('main')[0];
    const chime = c.playing('chime')[0];
    const [m0, s0] = [music.audible(), chime.audible()];
    audio.setMusicVolume(0.4);
    expect(music.audible()).toBeCloseTo(m0); // ramps rather than jumps
    advance(c, 0.2);
    expect(music.audible()).toBeCloseTo((m0 * volumeToGain(0.4)) / volumeToGain(AUDIO_CONFIG.defaults.musicVolume));
    expect(chime.audible()).toBeCloseTo(s0);
    audio.setSfxVolume(0);
    advance(c, 0.2);
    expect(chime.audible()).toBe(0);
    expect(music.audible()).toBeGreaterThan(0);
  });

  it('clamps and ignores invalid values, saves preferences, and restores them', async () => {
    const { audio, saves } = await ready();
    audio.setMusicVolume(7);
    expect(audio.getSnapshot().musicVolume).toBe(1);
    audio.setMusicVolume(-1);
    expect(audio.getSnapshot().musicVolume).toBe(0);
    audio.setMusicVolume(Number.NaN);
    expect(audio.getSnapshot().musicVolume).toBe(0);
    expect(saves.at(-1)!.musicVolume).toBe(0);

    const b = makeAudio({ saved: { musicVolume: 0.3, muted: true, sfxVolume: 'x' as unknown as number } });
    expect(b.audio.getSnapshot()).toMatchObject({ musicVolume: 0.3, muted: true, sfxVolume: AUDIO_CONFIG.defaults.sfxVolume });
  });
});

describe('play / pause', () => {
  it('resumes from the same place', async () => {
    const { audio, c } = await ready();
    audio.playMusic('main');
    advance(c, 10);
    audio.toggleMusic();
    advance(c, 5);
    expect(c.playing('main')).toHaveLength(0);
    expect(audio.getSnapshot()).toMatchObject({ musicPlaying: false, musicEnabled: false });
    audio.toggleMusic();
    expect(c.playing('main')[0].offset).toBeCloseTo(10, 1);
  });

  it('switched off before the celebration stays silent; switched on mid-show joins at the live point', async () => {
    const { audio, c } = await ready();
    audio.toggleMusic();
    let show = 0;
    audio.playMusic('main', () => show);
    advance(c, 1);
    expect(c.started('main')).toHaveLength(0);
    show = 20;
    audio.toggleMusic();
    expect(c.playing('main')[0].offset).toBe(20);
  });

  it('replays a finished track from the beginning', async () => {
    const { audio, c } = await ready();
    let show = 0;
    audio.playMusic('main', () => show);
    advance(c, 80);
    show = 80;
    expect(audio.getSnapshot().musicPlaying).toBe(false);
    audio.toggleMusic();
    expect(c.started('main')).toHaveLength(2);
    expect(c.playing('main')[0].offset).toBe(0);
  });

  it('rapid toggling never leaves two copies sounding', async () => {
    const { audio, c } = await ready();
    audio.playMusic('main');
    advance(c, 3);
    for (let i = 0; i < 9; i++) audio.toggleMusic();
    audio.toggleMusic();
    advance(c, 1);
    expect(c.playing('main')).toHaveLength(1);
  });

  it('a new cue forgets the old pause position', async () => {
    const { audio, c } = await ready();
    audio.playMusic('build');
    advance(c, 1);
    audio.toggleMusic();
    audio.playMusic('main');
    audio.toggleMusic();
    expect(c.playing('main')[0].offset).toBe(0);
  });
});

describe('sound effects', () => {
  it('can be switched off, which also stops current ones, leaving music alone', async () => {
    const { audio, c } = await ready();
    audio.playMusic('main');
    audio.playSfx('chime');
    audio.setSfxEnabled(false);
    advance(c, 0.1);
    expect(c.playing('chime')).toHaveLength(0);
    expect(audio.playSfx('explosion')).toBe(false);
    expect(c.playing('main')).toHaveLength(1);
  });

  it('limits repeats and simultaneous copies', async () => {
    const { audio, c } = await ready();
    expect(audio.playSfx('explosion')).toBe(true);
    expect(audio.playSfx('explosion')).toBe(false);
    for (let i = 0; i < 20; i++) {
      advance(c, 0.13);
      audio.playSfx('explosion');
    }
    expect(c.playing('explosion').length).toBe(AUDIO_CONFIG.sfx.explosion.maxVoices);
  });
});

describe('interruptions and cleanup', () => {
  it('a hidden tab pauses the sound, and returning resumes it where it was', async () => {
    const { audio, c } = await ready();
    audio.playMusic('main');
    advance(c, 5);
    audio.setHidden(true);
    advance(c, 30);
    expect(audio.getMusicPosition()).toBeCloseTo(5, 1);
    audio.setHidden(false);
    await flush();
    advance(c, 1);
    expect(audio.getMusicPosition()).toBeCloseTo(6, 1);
    expect(c.started('main')).toHaveLength(1);
  });

  it('waits for a slow download, then joins at the right place', async () => {
    const a = makeAudio();
    let show = 0;
    a.audio.unlock();
    a.audio.playMusic('main', () => show);
    expect(a.ctx().started('main')).toHaveLength(0);
    show = 4;
    await flush();
    expect(a.ctx().playing('main')).toHaveLength(1);
    expect(a.ctx().playing('main')[0].offset).toBe(4);
  });

  it('dispose stops every source, closes the context and can be unlocked again', async () => {
    const { audio, c, contexts } = await ready();
    audio.playMusic('main');
    audio.playSfx('chime');
    audio.dispose();
    audio.dispose();
    expect(c.state).toBe('closed');
    expect(c.sources.every((s) => s.outputs.size === 0 && s.endsAt <= c.currentTime)).toBe(true);
    expect(audio.getDiagnostics()).toMatchObject({ context: 'none', musicVoices: 0, loaded: 0 });
    expect(audio.playSfx('chime')).toBe(false);
    audio.unlock();
    await flush();
    audio.playMusic('main');
    expect(contexts).toHaveLength(2);
    expect(contexts[1].playing('main')).toHaveLength(1);
  });

  it('disposing during a download does not resurrect anything', async () => {
    const a = makeAudio();
    a.audio.unlock();
    a.audio.playMusic('main');
    a.audio.dispose();
    await flush();
    expect(a.ctx().sources).toHaveLength(0);
    expect(a.audio.getDiagnostics().loaded).toBe(0);
  });
});
