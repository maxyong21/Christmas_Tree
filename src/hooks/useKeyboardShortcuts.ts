import { useEffect } from 'react';
import { useExperienceStore } from '../store/experienceStore';
import { toggleFullscreen } from '../utils/fullscreen';
import { audio } from '../audio/audio';
import { particleEngine } from '../particles/ParticleEngine';

/**
 * Global shortcuts for the experience stage.
 * H — toggle UI, F — fullscreen (ESC exits fullscreen natively),
 * R — reassemble the tree, Space — cycle tree → explode → disperse,
 * C — toggle hand (webcam) control, M — mute / unmute all sound.
 */
export function useKeyboardShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (e.code === 'Space' || e.key === ' ') {
        // Space on a focused button activates that button instead (keyboard users).
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        particleEngine.cycle('keyboard');
        return;
      }
      switch (e.key.toLowerCase()) {
        case 'h':
          useExperienceStore.getState().toggleUi();
          break;
        case 'f':
          void toggleFullscreen();
          break;
        case 'r':
          particleEngine.assemble('keyboard');
          break;
        case 'c':
          useExperienceStore.getState().toggleControlMode();
          break;
        case 'm':
          audio.toggleMuted();
          break;
      }
    };
    // A HUD button clicked with the mouse would otherwise keep focus and swallow Space.
    // Keyboard activation (detail === 0) keeps focus, so keyboard navigation is unaffected.
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return;
      const button = (e.target as HTMLElement | null)?.closest?.('button');
      if (button && button === document.activeElement) button.blur();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [enabled]);
}
