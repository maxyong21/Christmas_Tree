import type { CelebrationController, CelebrationSnapshot } from '../celebration/CelebrationController';
import type { AudioManager } from './AudioManager';

type CelebrationLike = Pick<CelebrationController, 'onChange' | 'getElapsed'>;
type AudioLike = Pick<AudioManager, 'playMusic' | 'stopMusic' | 'playSfx' | 'config'>;

/**
 * Maps celebration events to sound. It keeps no clock of its own — every cue is a real event:
 *
 *  qualifying assembly begins (pending)  → build-up + sparkle
 *  celebration starts (count increases)  → climax (main track)
 *  MERRY CHRISTMAS appears               → chime
 *  tree scattered before / during show   → music fades out
 *
 * Holding a fist or repeating the assemble key changes none of these, so nothing can restart.
 * Nothing plays while the tree is scattered.
 */
export class CelebrationAudioController {
  private pending = false;
  private count: number | null = null;
  private messageVisible = false;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly celebration: CelebrationLike,
    private readonly audio: AudioLike,
  ) {
    this.unsubscribe = celebration.onChange((s) => this.onChange(s));
  }

  private onChange(s: CelebrationSnapshot) {
    const { fades } = this.audio.config;
    const started = s.count > (this.count ?? 0);
    const assemblyBegan = s.pending && !this.pending;
    const messageAppeared = s.messageVisible && !this.messageVisible;
    const cancelled = this.pending && !s.pending && !started;
    this.pending = s.pending;
    this.count = s.count;
    this.messageVisible = s.messageVisible;

    if (started) {
      this.audio.playMusic('main', () => this.celebration.getElapsed());
    } else if (assemblyBegan) {
      this.audio.playMusic('build', undefined, fades.buildIn);
      this.audio.playSfx('sparkle');
    } else if (cancelled || s.phase === 'fading') {
      this.audio.stopMusic(fades.scatterOut);
    }
    if (messageAppeared) this.audio.playSfx('chime');
  }

  /** A shell was fired or opened. @param pan −1 left … 1 right @param size 0..1 */
  onFirework(event: 'launch' | 'burst', pan: number, size: number) {
    // Keep some of every effect in both ears.
    this.audio.playSfx(event === 'launch' ? 'launch' : 'explosion', pan * 0.7, size);
  }

  dispose() {
    this.unsubscribe();
    this.audio.stopMusic(0.1);
  }
}
