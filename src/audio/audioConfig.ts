/** Every file, level and timing of the AURORA soundtrack. Times are in seconds, gains are linear. */

export type MusicTrack = 'build' | 'main';
export type SfxName = 'sparkle' | 'chime' | 'launch' | 'explosion';

export interface SfxConfig {
  /** One file is picked at random per play. */
  urls: readonly string[];
  gain: number;
  /** A repeat within this time is ignored (protects against gesture flicker and shell salvos). */
  minInterval: number;
  /** Most copies sounding at once. */
  maxVoices: number;
  /** Random playback-rate variation (±), so repeated effects do not sound identical. */
  rateJitter: number;
}

export interface AudioConfig {
  music: Record<MusicTrack, { url: string; gain: number }>;
  sfx: Record<SfxName, SfxConfig>;
  /** Headroom before the limiter. */
  masterGain: number;
  fades: {
    /** Build-up entering under the assembling particles. */
    buildIn: number;
    /** Build-up leaving under the climax. */
    crossfade: number;
    /** Music leaving when the tree is scattered. */
    scatterOut: number;
    /** Pause, resume and joining a track part-way. */
    pause: number;
    /** Volume and mute changes. */
    control: number;
  };
  /** If the same track is asked for again this soon after it began fading out, it carries on instead of restarting. */
  reviveWindow: number;
  defaults: AudioPreferences;
}

/** Saved between visits. */
export interface AudioPreferences {
  /** Slider positions, 0..1. */
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  sfxEnabled: boolean;
}

export const AUDIO_CONFIG: AudioConfig = {
  // To use your own soundtrack, replace these two files. main.mp3 must start on its climax.
  music: {
    build: { url: '/audio/music/build.mp3', gain: 1 },
    main: { url: '/audio/music/main.mp3', gain: 1 },
  },
  sfx: {
    sparkle: { urls: ['/audio/sfx/sparkle.mp3'], gain: 0.4, minInterval: 3, maxVoices: 1, rateJitter: 0 },
    chime: { urls: ['/audio/sfx/chime.mp3'], gain: 0.6, minInterval: 3, maxVoices: 1, rateJitter: 0 },
    launch: { urls: ['/audio/sfx/launch.mp3'], gain: 0.55, minInterval: 0.2, maxVoices: 3, rateJitter: 0.12 },
    explosion: {
      urls: ['/audio/sfx/explosion-1.mp3', '/audio/sfx/explosion-2.mp3', '/audio/sfx/explosion-3.mp3'],
      gain: 0.6,
      minInterval: 0.12,
      maxVoices: 5,
      rateJitter: 0.1,
    },
  },
  masterGain: 0.85,
  fades: { buildIn: 0.35, crossfade: 0.12, scatterOut: 1.4, pause: 0.25, control: 0.08 },
  reviveWindow: 0.8,
  defaults: { musicVolume: 0.85, sfxVolume: 0.7, muted: false, sfxEnabled: true },
};
