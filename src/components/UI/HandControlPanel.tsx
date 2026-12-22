import { CameraOff, Hand, MousePointer2, RefreshCw } from 'lucide-react';
import { useExperienceStore, type ControlMode } from '../../store/experienceStore';
import { CAMERA_STATUS_LABEL, isCameraError, type CameraStatus } from '../../vision/cameraErrors';
import type { GestureName } from '../../gestures/gestureConfig';
import { HandPreview } from './HandPreview';

const GESTURE_LABEL: Record<GestureName, string> = {
  NONE: 'No gesture',
  OPEN_PALM: 'Open palm · explode',
  FIST: 'Fist · assemble',
  PINCH: 'Pinch · disperse',
};

function statusTone(status: CameraStatus, hand: boolean) {
  if (isCameraError(status)) return 'bg-[#C0453F] shadow-[0_0_8px_rgba(192,69,63,0.8)]';
  if (status === 'running') return hand ? 'bg-champagne shadow-[0_0_10px_rgba(243,223,167,0.9)]' : 'bg-gold/70';
  if (status === 'requesting' || status === 'loading') return 'bg-gold/60 animate-pulse';
  return 'bg-muted/40';
}

function ModeButton({ mode, active, onSelect }: { mode: ControlMode; active: boolean; onSelect: (m: ControlMode) => void }) {
  const Icon = mode === 'hand' ? Hand : MousePointer2;
  return (
    <button
      type="button"
      onClick={() => onSelect(mode)}
      aria-pressed={active}
      title={mode === 'hand' ? 'Hand control — webcam (C)' : 'Mouse control (C)'}
      className={`flex flex-1 items-center justify-center min-w-0 gap-1 rounded-full px-1.5 py-1.5 text-[0.58rem] uppercase tracking-[0.1em] roomy:gap-1.5 roomy:px-3 roomy:text-[0.62rem] roomy:tracking-[0.2em] transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60 ${
        active ? 'bg-gold/20 text-champagne' : 'text-muted/70 hover:text-champagne'
      }`}
    >
      <Icon size={12} strokeWidth={1.6} />
      {mode}
    </button>
  );
}

/** Bottom-left panel: mouse / hand switch, camera + tracking status, live preview. */
export function HandControlPanel({ interactive }: { interactive: boolean }) {
  const mode = useExperienceStore((s) => s.controlMode);
  const setMode = useExperienceStore((s) => s.setControlMode);
  const status = useExperienceStore((s) => s.cameraStatus);
  const message = useExperienceStore((s) => s.cameraMessage);
  const hand = useExperienceStore((s) => s.handDetected);
  const gesture = useExperienceStore((s) => s.gesture);
  const retry = useExperienceStore((s) => s.retryCamera);

  const handMode = mode === 'hand';
  const error = handMode && isCameraError(status);
  const running = handMode && status === 'running';
  const busy = handMode && (status === 'requesting' || status === 'loading');

  return (
    <section
      className={`glass absolute bottom-[clamp(1.1rem,3.2vh,2.25rem)] left-[clamp(1.25rem,3vw,2.75rem)] w-[9.5rem] rounded-2xl p-2 roomy:w-[11.5rem] roomy:p-2.5 ${interactive ? 'pointer-events-auto' : ''}`}
      aria-label="Control mode"
      data-testid="hand-panel"
    >
      <div className="flex rounded-full border border-gold/10 p-0.5" role="group" aria-label="Control mode">
        <ModeButton mode="mouse" active={!handMode} onSelect={setMode} />
        <ModeButton mode="hand" active={handMode} onSelect={setMode} />
      </div>

      {handMode && (
        <div className="mt-2 flex flex-col items-center gap-1.5 roomy:mt-2.5 roomy:gap-2">
          <p className="flex w-full items-center gap-2 px-1 text-[0.66rem] text-warm/80" role="status" aria-live="polite" data-testid="camera-status">
            <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${statusTone(status, hand)}`} />
            <span className="truncate">{running ? (hand ? 'Hand tracked' : 'Show your hand') : CAMERA_STATUS_LABEL[status]}</span>
          </p>

          {(running || busy) && <HandPreview />}

          {running && (
            <p className="eyebrow w-full px-1 text-[0.52rem] tracking-[0.24em] text-champagne/80" data-testid="gesture-label">
              {hand ? GESTURE_LABEL[gesture] : 'Waiting for hand'}
            </p>
          )}

          {error && (
            <>
              <p className="px-1 text-[0.66rem] leading-snug text-muted/90">{message}</p>
              <button
                type="button"
                onClick={retry}
                className="flex items-center gap-1.5 rounded-full border border-gold/25 px-3 py-1 text-[0.62rem] uppercase tracking-[0.2em] text-champagne/80 hover:border-gold/50 hover:text-champagne focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60"
              >
                <RefreshCw size={11} strokeWidth={1.6} /> Retry
              </button>
            </>
          )}

          {(running || busy) && (
            <button
              type="button"
              onClick={() => setMode('mouse')}
              className="hidden items-center roomy:flex gap-1.5 rounded-full px-3 py-1 text-[0.6rem] uppercase tracking-[0.2em] text-muted/70 hover:text-champagne focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60"
              data-testid="stop-camera"
            >
              <CameraOff size={11} strokeWidth={1.6} /> Stop camera
            </button>
          )}
        </div>
      )}
    </section>
  );
}
