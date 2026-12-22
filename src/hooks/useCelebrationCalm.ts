import { useEffect, useState } from 'react';
import { useExperienceStore } from '../store/experienceStore';

/** How long after MERRY CHRISTMAS appears before the panels step aside. */
const SETTLE_MS = 2500;
/** How long a tap, mouse move or key press brings them back. */
const WAKE_MS = 4000;

/**
 * True while the finished tree should have the stage to itself: MERRY CHRISTMAS is
 * showing and the user has not touched, moved the mouse or pressed a key for a moment.
 * Hand gestures do not count, so the panels stay out of the way of a gesture-only show.
 */
export function useCelebrationCalm() {
  const message = useExperienceStore((s) => s.messageVisible);
  const [calm, setCalm] = useState(false);

  useEffect(() => {
    if (!message) {
      const id = setTimeout(() => setCalm(false), 0);
      return () => clearTimeout(id);
    }
    let timer = setTimeout(() => setCalm(true), SETTLE_MS);
    const wake = (e: Event) => {
      if (e instanceof PointerEvent && e.type === 'pointermove' && e.pointerType !== 'mouse') return;
      setCalm(false);
      clearTimeout(timer);
      timer = setTimeout(() => setCalm(true), WAKE_MS);
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('pointerdown', wake, opts);
    window.addEventListener('pointermove', wake, opts);
    window.addEventListener('keydown', wake, opts);
    window.addEventListener('wheel', wake, opts);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', wake, opts);
      window.removeEventListener('pointermove', wake, opts);
      window.removeEventListener('keydown', wake, opts);
      window.removeEventListener('wheel', wake, opts);
    };
  }, [message]);

  return calm;
}
