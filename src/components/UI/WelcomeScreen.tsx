import { GoldDust } from './GoldDust';
import { HandGuide } from './HandGuide';
import { StarGlyph } from './StarGlyph';

interface Props {
  leaving: boolean;
  supported: boolean | null;
  onEnter: () => void;
}

const delay = (s: number) => ({ animationDelay: `${s}s` });

export function WelcomeScreen({ leaving, supported, onEnter }: Props) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto overflow-x-hidden bg-ink transition-opacity duration-[1200ms] ease-out"
      style={{ opacity: leaving ? 0 : 1, pointerEvents: leaving ? 'none' : 'auto' }}
      data-testid="welcome-screen"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 50% at 50% 62%, rgb(11 93 56 / 0.16), transparent 70%), radial-gradient(ellipse 40% 32% at 50% 30%, rgb(214 173 85 / 0.07), transparent 70%)',
        }}
      />
      <GoldDust />

      <main className="relative flex flex-col items-center px-6 py-10 text-center">
        <div className="relative mb-6 animate-rise" style={delay(0.1)}>
          <div className="absolute inset-0 -m-6 animate-glow rounded-full bg-gold/25 blur-2xl" />
          <StarGlyph size={40} className="relative drop-shadow-[0_0_14px_rgba(243,223,167,0.7)]" />
        </div>

        <h1
          className="gold-text animate-rise pl-[0.22em] font-display text-[clamp(4.2rem,10vw,8.5rem)] font-light leading-none tracking-[0.22em]"
          style={delay(0.3)}
        >
          AURORA
        </h1>

        <p className="eyebrow mt-5 animate-rise pl-[0.42em] text-champagne/80" style={delay(0.55)}>
          Interactive Christmas
        </p>

        <div className="my-6 h-px w-28 animate-fade bg-gradient-to-r from-transparent via-gold/70 to-transparent" style={delay(0.8)} />

        <p className="animate-rise font-display text-[clamp(1.4rem,2.4vw,2rem)] italic text-warm/85" style={delay(0.9)}>
          Experience the Magic of Christmas.
        </p>

        <HandGuide className="mt-8 animate-rise" style={delay(1.05)} />

        <div className="mt-8 animate-rise" style={delay(1.2)}>
          {supported === false ? (
            <p className="glass max-w-md rounded-2xl px-6 py-4 text-sm leading-relaxed text-muted" role="alert">
              This experience needs WebGL 2, which isn&rsquo;t available in this browser or on this device. Please try the latest
              Chrome or Edge on a desktop computer with hardware acceleration enabled.
            </p>
          ) : (
            <button
              type="button"
              onClick={onEnter}
              disabled={leaving}
              className="group relative overflow-hidden rounded-full border border-gold/45 px-10 py-4 text-[0.72rem] font-medium tracking-[0.38em] text-champagne transition-all duration-500 hover:border-champagne hover:text-ink hover:shadow-[0_0_40px_-6px_rgba(214,173,85,0.65)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/70"
            >
              <span className="absolute inset-0 -z-0 origin-left scale-x-0 bg-gradient-to-r from-gold to-champagne transition-transform duration-500 ease-out group-hover:scale-x-100" />
              <span className="relative pl-[0.38em]">ENTER EXPERIENCE</span>
            </button>
          )}
        </div>

        <p className="mt-6 max-w-sm animate-rise text-sm text-muted/90" style={delay(1.45)}>
          An immersive Christmas experience controlled by your hands.
        </p>

        <p className="eyebrow mt-8 animate-fade text-[0.6rem] text-muted/50" style={delay(2)}>
          Best experienced on desktop · Chrome or Edge
        </p>
      </main>

    </div>
  );
}
