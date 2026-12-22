import { useExperienceStore } from '../../store/experienceStore';

/**
 * The final reveal: "MERRY CHRISTMAS" in the AURORA display serif with a soft gold glow.
 * The two words flank the tree (a symmetric, centred composition that keeps the tree
 * clear); on narrow / portrait screens they stack into a compact block low in the frame.
 * Part of the scene rather than the HUD, so hiding the interface (H) keeps it visible.
 */
export function ChristmasMessage() {
  const visible = useExperienceStore((s) => s.messageVisible);
  return (
    <div
      className={`christmas-message pointer-events-none fixed inset-0 z-[5] select-none ${visible ? 'is-visible' : ''}`}
      role="status"
      aria-live="polite"
      data-testid="christmas-message"
      data-visible={visible}
    >
      <p className="sr-only">{visible ? 'Merry Christmas' : ''}</p>
      <span className="christmas-word christmas-word--left gold-text font-display" aria-hidden="true">
        Merry
      </span>
      <span className="christmas-word christmas-word--right gold-text font-display" aria-hidden="true">
        Christmas
      </span>
    </div>
  );
}
