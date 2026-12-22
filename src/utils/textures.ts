import { CanvasTexture, SRGBColorSpace } from 'three';

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Soft radial glow, white centre fading to transparent. */
export function createGlowTexture(size = 128) {
  return canvasTexture(size, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

/** Four-point lens flare: thin crossed streaks with a soft centre. */
export function createFlareTexture(size = 256) {
  return canvasTexture(size, (ctx, s) => {
    const c = s / 2;
    const streak = (horizontal: boolean, length: number, thickness: number, alpha: number) => {
      const g = horizontal ? ctx.createLinearGradient(c - length, 0, c + length, 0) : ctx.createLinearGradient(0, c - length, 0, c + length);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      if (horizontal) ctx.fillRect(c - length, c - thickness / 2, length * 2, thickness);
      else ctx.fillRect(c - thickness / 2, c - length, thickness, length * 2);
    };
    ctx.filter = 'blur(1.2px)';
    streak(true, c, 3, 0.9);
    streak(false, c * 0.82, 3, 0.9);
    streak(true, c * 0.55, 9, 0.25);
    streak(false, c * 0.45, 9, 0.25);
  });
}
