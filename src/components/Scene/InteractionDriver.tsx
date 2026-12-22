import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { particleEngine } from '../../particles/ParticleEngine';
import { handRotation } from '../../interaction/HandRotationController';
import { celebration } from '../../celebration/celebration';
import { useExperienceStore } from '../../store/experienceStore';

/**
 * Advances the interaction state once per frame. Mounted before the tree so the
 * renderers read this frame's weights. Discrete state changes are mirrored into
 * the store for the UI (never per frame).
 *
 * Phase 4: the experience opens in the configured initial state (scattered particles),
 * and the celebration is advanced right after the particle engine.
 */
export function InteractionDriver() {
  useEffect(() => {
    // Start scattered, instantly — the entrance reveal fades the particles in where they float.
    particleEngine.jumpTo(celebration.config.initialState);
    const store = useExperienceStore.getState();
    store.setParticleState(particleEngine.getState());
    const offState = particleEngine.onStateChange((s) => useExperienceStore.getState().setParticleState(s));
    const offCelebration = celebration.onChange((c) =>
      useExperienceStore.getState().setCelebration(c.phase, c.count, c.messageVisible),
    );
    return () => {
      offState();
      offCelebration();
    };
  }, []);

  useFrame((_, dt) => {
    particleEngine.update(dt);
    celebration.update(dt);
    handRotation.update(dt);
  });

  return null;
}
