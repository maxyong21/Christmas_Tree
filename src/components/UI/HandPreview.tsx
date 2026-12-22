import { useEffect, useRef } from 'react';
import { handPreviewSink } from '../../hooks/useHandTracking';

const W = 192;
const H = 144;

/** Bone pairs of the MediaPipe hand skeleton. */
const BONES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

/**
 * Small mirrored webcam preview with the tracked hand drawn in gold.
 * Drawn directly on a canvas from the tracking loop — no React re-renders.
 * The image never leaves this canvas.
 */
export function HandPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = W * dpr;
    el.height = H * dpr;

    handPreviewSink.draw = (video, lm) => {
      const w = el.width;
      const h = el.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // Mirror so the preview behaves like a mirror for the user.
      ctx.setTransform(-1, 0, 0, 1, w, 0);
      if (video.readyState >= 2) {
        // Cover-fit the camera image into the preview.
        const vr = video.videoWidth / video.videoHeight;
        const cr = w / h;
        let sw = video.videoWidth;
        let sh = video.videoHeight;
        if (vr > cr) sw = sh * cr;
        else sh = sw / cr;
        ctx.globalAlpha = 0.55;
        ctx.drawImage(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      if (!lm) return;
      const vr = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;
      const cr = w / h;
      // Map normalised landmark coords through the same cover-fit crop.
      const sx = vr > cr ? vr / cr : 1;
      const sy = vr > cr ? 1 : cr / vr;
      const X = (i: number) => ((lm[i * 3] - 0.5) * sx + 0.5) * w;
      const Y = (i: number) => ((lm[i * 3 + 1] - 0.5) * sy + 0.5) * h;
      ctx.lineWidth = 1.4 * dpr;
      ctx.strokeStyle = 'rgba(243, 223, 167, 0.7)';
      ctx.beginPath();
      for (const [a, b] of BONES) {
        ctx.moveTo(X(a), Y(a));
        ctx.lineTo(X(b), Y(b));
      }
      ctx.stroke();
      ctx.fillStyle = '#D6AD55';
      for (let i = 0; i < 21; i++) {
        ctx.beginPath();
        ctx.arc(X(i), Y(i), (i % 4 === 0 && i > 0 ? 2.6 : 1.8) * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    return () => {
      handPreviewSink.draw = null;
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      className="block h-[72px] w-[96px] rounded-lg roomy:h-[108px] roomy:w-[144px] border border-gold/15 bg-ink-deep/80"
      style={{ aspectRatio: `${W} / ${H}` }}
      aria-label="Webcam preview with tracked hand"
      data-testid="hand-preview"
    />
  );
}
