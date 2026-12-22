import { useEffect, useState, type ReactNode } from 'react';
import { EyeOff, Maximize, Minimize, RotateCcw } from 'lucide-react';
import { useExperienceStore } from '../../store/experienceStore';
import { isFullscreenSupported, toggleFullscreen } from '../../utils/fullscreen';
import { StarGlyph } from './StarGlyph';
import { MusicControls } from './MusicControls';
import { HandControlPanel } from './HandControlPanel';
import { ParticleControls } from './ParticleControls';
import { useCelebrationCalm } from '../../hooks/useCelebrationCalm';

function IconButton({ label, shortcut, onClick, children }: { label: string; shortcut?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className="glass grid h-9 w-9 place-items-center rounded-full text-champagne/80 roomy:h-10 roomy:w-10 transition-colors duration-300 hover:border-gold/50 hover:text-champagne focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60"
    >
      {children}
    </button>
  );
}

function useFullscreenState() {
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const onChange = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  return fs;
}

/** Brief hint shown after hiding the UI, so users know how to bring it back. */
function HiddenHint({ visible }: { visible: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const on = setTimeout(() => setShow(true), 0);
    const off = setTimeout(() => setShow(false), 2600);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [visible]);
  return (
    <div
      className="hud-fade pointer-events-none fixed bottom-8 left-1/2 z-20 -translate-x-1/2"
      style={{ opacity: show && visible ? 1 : 0 }}
      aria-live="polite"
    >
      <p className="glass eyebrow rounded-full px-5 py-2.5 text-[0.6rem] text-champagne/80">Press H to show interface</p>
    </div>
  );
}

/** Minimal heads-up display framing the scene. */
export function HUD() {
  const uiVisible = useExperienceStore((s) => s.uiVisible);
  const toggleUi = useExperienceStore((s) => s.toggleUi);
  const resetCamera = useExperienceStore((s) => s.requestCameraReset);
  const fullscreen = useFullscreenState();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setMounted(true), 1400);
    return () => clearTimeout(id);
  }, []);

  const shown = uiVisible && mounted;
  // Once the tree is built and greeted, the bottom panels fade so the scene is unobstructed.
  const calm = useCelebrationCalm();
  const panelsShown = shown && !calm;

  return (
    <>
      <div
        className="hud-fade pointer-events-none fixed inset-0 z-10 select-none"
        style={{ opacity: shown ? 1 : 0, transform: shown ? 'none' : 'translateY(4px)' }}
        aria-hidden={!uiVisible}
        data-testid="hud"
      >
        <header className="absolute left-[clamp(1.25rem,3vw,2.75rem)] top-[clamp(1.1rem,3vh,2.25rem)] flex items-center gap-2.5 roomy:gap-3.5">
          <StarGlyph size={22} className="drop-shadow-[0_0_8px_rgba(243,223,167,0.6)]" />
          <div>
            <p className="gold-text font-display text-[1.25rem] font-normal leading-none tracking-[0.28em] roomy:text-[1.7rem] roomy:tracking-[0.32em]">AURORA</p>
            <p className="eyebrow mt-1.5 hidden text-[0.56rem] text-muted/80 roomy:block">Interactive Christmas</p>
          </div>
        </header>

        <nav
          className={`absolute right-[clamp(1.25rem,3vw,2.75rem)] top-[clamp(1.1rem,3vh,2.25rem)] flex gap-1.5 roomy:gap-2.5 ${shown ? 'pointer-events-auto' : ''}`}
          aria-label="Experience controls"
        >
          <MusicControls interactive={shown} />
          <IconButton label="Reset view" onClick={resetCamera}>
            <RotateCcw size={16} strokeWidth={1.5} />
          </IconButton>
          <IconButton label="Hide interface" shortcut="H" onClick={toggleUi}>
            <EyeOff size={16} strokeWidth={1.5} />
          </IconButton>
          {isFullscreenSupported() && (
            <IconButton label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} shortcut="F" onClick={() => void toggleFullscreen()}>
              {fullscreen ? <Minimize size={16} strokeWidth={1.5} /> : <Maximize size={16} strokeWidth={1.5} />}
            </IconButton>
          )}
        </nav>

        <footer className="absolute bottom-[clamp(1.1rem,3.2vh,2.25rem)] left-1/2 hidden -translate-x-1/2 min-[1100px]:[@media(min-height:560px)]:flex flex-col items-center gap-2 text-center">
          <p className="font-display text-lg italic text-warm/70">Bring Christmas to life with your hands.</p>
          <p className="eyebrow whitespace-nowrap text-[0.56rem] text-muted/60">
            Drag to rotate <span className="mx-2 text-gold/50">·</span> Scroll to zoom <span className="mx-2 text-gold/50">·</span>
            Double-click to reset <span className="mx-2 text-gold/50">·</span> H hide UI <span className="mx-2 text-gold/50">·</span> F
            fullscreen
          </p>
        </footer>

        <div className="hud-fade" style={{ opacity: calm ? 0 : 1 }} data-testid="hud-panels" data-calm={calm}>
          <HandControlPanel interactive={panelsShown} />
          <ParticleControls interactive={panelsShown} />
        </div>
      </div>
      <HiddenHint visible={!uiVisible} />
    </>
  );
}
