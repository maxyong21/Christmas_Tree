import { useEffect, useRef } from 'react';
import { createRng } from '../../utils/math';

interface Mote {
  x: number;
  y: number;
  r: number;
  vy: number;
  sway: number;
  phase: number;
  alpha: number;
}

/** Lightweight 2D canvas of drifting golden motes for the welcome screen. */
export function GoldDust({ count = 110 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rng = createRng(12);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const motes: Mote[] = Array.from({ length: count }, () => ({
      x: rng(),
      y: rng(),
      r: 0.4 + Math.pow(rng(), 3) * 2.2,
      vy: 0.004 + rng() * 0.012,
      sway: 6 + rng() * 18,
      phase: rng() * Math.PI * 2,
      alpha: 0.15 + rng() * 0.6,
    }));

    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const m of motes) {
        if (!reduced) {
          m.y -= m.vy * dt;
          if (m.y < -0.02) m.y = 1.02;
        }
        const x = m.x * w + Math.sin(t * 0.3 + m.phase) * m.sway;
        const y = m.y * h;
        const flicker = 0.6 + 0.4 * Math.sin(t * 1.3 + m.phase * 3);
        const a = m.alpha * flicker;
        const g = ctx.createRadialGradient(x, y, 0, x, y, m.r * 4);
        g.addColorStop(0, `rgba(243,223,167,${a})`);
        g.addColorStop(0.35, `rgba(214,173,85,${a * 0.35})`);
        g.addColorStop(1, 'rgba(214,173,85,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, m.r * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [count]);

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}
