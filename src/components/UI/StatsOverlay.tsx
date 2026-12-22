import { useExperienceStore } from '../../store/experienceStore';
import { QUALITY_PRESETS } from '../../particles/ParticlePresets';

/** Developer readout, enabled with `?stats` in the URL. Not shown to normal users. */
export function StatsOverlay() {
  const fps = useExperienceStore((s) => s.fps);
  const quality = useExperienceStore((s) => s.quality);
  const renderer = useExperienceStore((s) => s.liveRenderer?.renderer ?? '—');
  const short = renderer.replace(/^ANGLE \(/, '').replace(/\)$/, '').replace(/Direct3D.*$/, '').trim();

  return (
    <div className="glass fixed left-[clamp(1.25rem,3vw,2.75rem)] top-24 z-20 rounded-xl px-3.5 py-2.5 font-mono text-[10.5px] leading-relaxed text-champagne/80" data-testid="stats">
      <div>
        <span className="text-muted/70">FPS</span> {fps}
      </div>
      <div>
        <span className="text-muted/70">Quality</span> {quality} · {QUALITY_PRESETS[quality].treeParticles.toLocaleString()} particles
      </div>
      <div className="max-w-64 truncate" title={renderer}>
        <span className="text-muted/70">GPU</span> {short}
      </div>
    </div>
  );
}
