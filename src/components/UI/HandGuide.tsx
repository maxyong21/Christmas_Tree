import { Hand, HandFist, MoveHorizontal, type LucideProps } from 'lucide-react';
import type { ComponentType, CSSProperties } from 'react';

/** Thumb and index tips touching — lucide has no pinch icon, so this matches its stroke style. */
function PinchIcon({ size = 24, strokeWidth = 2, className }: LucideProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* wrist */}
      <path d="M3 22v-4a5 5 0 0 1 2.5-4.3" />
      {/* index finger arching over to the thumb tip */}
      <path d="M5.5 13.7C5 6.5 10 2.5 16 3.6a4 4 0 0 1 2.9 6" />
      {/* thumb rising to meet it */}
      <path d="M5.5 13.7c4.6 1.6 9.6.4 13.4-4.1" />
      {/* sparkle where the tips touch */}
      <path d="M21 4.5l1.5-1.5M21.2 8.5h1.8" />
    </svg>
  );
}

interface Step {
  Icon: ComponentType<LucideProps>;
  gesture: string;
  effect: string;
}

const STEPS: Step[] = [
  { Icon: HandFist, gesture: 'Fist', effect: 'Build the tree' },
  { Icon: Hand, gesture: 'Open palm', effect: 'Explode it' },
  { Icon: PinchIcon, gesture: 'Pinch', effect: 'Scatter it' },
  { Icon: MoveHorizontal, gesture: 'Move sideways', effect: 'Turn the tree' },
];

/** Welcome-screen card that teaches the hand gestures before the experience starts. */
export function HandGuide({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <section
      className={`glass w-full max-w-[34rem] rounded-2xl px-5 py-4 ${className}`}
      style={style}
      aria-labelledby="hand-guide-title"
      data-testid="hand-guide"
    >
      <h2 id="hand-guide-title" className="eyebrow pl-[0.3em] text-[0.6rem] text-champagne/80">
        How to use your hands
      </h2>

      <ul className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-4">
        {STEPS.map(({ Icon, gesture, effect }) => (
          <li key={gesture} className="flex flex-col items-center gap-1.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-gold/25 text-champagne">
              <Icon size={19} strokeWidth={1.5} />
            </span>
            <span className="text-[0.72rem] font-medium text-warm/90">{gesture}</span>
            <span className="text-[0.66rem] leading-tight text-muted/90">{effect}</span>
          </li>
        ))}
      </ul>

      <p className="mt-4 border-t border-gold/10 pt-3 text-[0.68rem] leading-relaxed text-muted/90">
        Inside, click <span className="text-champagne/90">Hand</span> at the bottom left (or press{' '}
        <kbd className="rounded border border-gold/25 px-1 text-champagne/90">C</kbd>) and allow the camera. Hold one hand{' '}
        <span className="whitespace-nowrap">40–80&nbsp;cm</span> from the webcam, palm facing it, in good light.
      </p>
    </section>
  );
}
