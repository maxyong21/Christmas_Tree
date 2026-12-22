import { Sparkles, TreePine, Wind } from 'lucide-react';
import { useExperienceStore } from '../../store/experienceStore';
import { particleEngine, type ParticleState } from '../../particles/ParticleEngine';

const STATES: { state: ParticleState; label: string; Icon: typeof TreePine; hint: string }[] = [
  { state: 'TREE', label: 'Assemble tree', Icon: TreePine, hint: 'R' },
  { state: 'EXPLODED', label: 'Explode', Icon: Sparkles, hint: 'Space' },
  { state: 'DISPERSED', label: 'Disperse', Icon: Wind, hint: 'Space' },
];

/** Bottom-right: mouse access to the particle states (keyboard: Space cycles, R assembles). */
export function ParticleControls({ interactive }: { interactive: boolean }) {
  const current = useExperienceStore((s) => s.particleState);

  return (
    <section
      className={`absolute bottom-[clamp(1.1rem,3.2vh,2.25rem)] right-[clamp(1.25rem,3vw,2.75rem)] flex flex-col items-end gap-2 ${interactive ? 'pointer-events-auto' : ''}`}
      aria-label="Particle state"
    >
      <div className="flex gap-1.5 roomy:gap-2" role="group" aria-label="Particle state">
        {STATES.map(({ state, label, Icon, hint }) => {
          const active = current === state;
          return (
            <button
              key={state}
              type="button"
              aria-pressed={active}
              aria-label={label}
              title={`${label} (${hint})`}
              onClick={() => {
                particleEngine.setIntensity(1);
                particleEngine.setState(state, 'ui');
              }}
              className={`glass grid h-9 w-9 place-items-center rounded-full transition-colors roomy:h-10 roomy:w-10 duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60 ${
                active ? 'border-gold/55 text-champagne' : 'text-champagne/60 hover:border-gold/50 hover:text-champagne'
              }`}
              data-testid={`particle-${state.toLowerCase()}`}
            >
              <Icon size={16} strokeWidth={1.5} />
            </button>
          );
        })}
      </div>
      <p className="eyebrow hidden pr-1 text-[0.5rem] text-muted/60 [@media(hover:hover)_and_(min-width:640px)]:block">
        Space cycle <span className="mx-1.5 text-gold/50">·</span> R assemble
      </p>
    </section>
  );
}
