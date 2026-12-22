import { useEffect } from 'react';
import { audio } from '../audio/audio';
import { CelebrationAudioController } from '../audio/CelebrationAudioController';
import { celebration } from '../celebration/celebration';

/** Sound hook for the fireworks renderer; null while the soundtrack is not mounted. */
export const fireworkSound: { play: CelebrationAudioController['onFirework'] | null } = { play: null };

let disposeTimer: ReturnType<typeof setTimeout> | undefined;

/** Connects the celebration to the soundtrack while the experience is open. */
export function useCelebrationAudio(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    clearTimeout(disposeTimer);
    const controller = new CelebrationAudioController(celebration, audio);
    fireworkSound.play = (event, pan, size) => controller.onFirework(event, pan, size);

    // ENTER normally unlocks sound. If the browser still refuses, prompt, and let any click or key fix it.
    const blockedTimer = setTimeout(() => audio.checkBlocked(), 1500);
    const onGesture = () => {
      if (audio.getSnapshot().blocked) audio.unlock();
    };
    const onVisibility = () => audio.setHidden(document.hidden);
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('keydown', onGesture);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearTimeout(blockedTimer);
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      document.removeEventListener('visibilitychange', onVisibility);
      fireworkSound.play = null;
      controller.dispose();
      // Deferred: React StrictMode unmounts and remounts at once, which should keep the context.
      disposeTimer = setTimeout(() => audio.dispose(), 0);
    };
  }, [enabled]);
}
