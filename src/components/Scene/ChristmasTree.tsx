import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { useExperienceStore } from '../../store/experienceStore';
import { QUALITY_PRESETS } from '../../particles/ParticlePresets';
import { ParticleSystem } from './ParticleSystem';
import { Ornaments } from './Ornaments';
import { Ribbon } from './Ribbon';
import { Star } from './Star';
import { handRotation } from '../../interaction/HandRotationController';

/** The complete tree: particle body, ribbon, ornaments and star, slowly turning. */
export function ChristmasTree() {
  const group = useRef<Group>(null);
  const quality = useExperienceStore((s) => s.quality);
  const preset = QUALITY_PRESETS[quality];

  useFrame((_, dt) => {
    if (!group.current) return;
    const speed = useExperienceStore.getState().treeRotationSpeed;
    // Auto-rotation plus the (smoothed) hand-steering velocity — zero in mouse mode.
    group.current.rotation.y += Math.min(dt, 0.05) * (speed + handRotation.velocity);
  });

  return (
    <group ref={group}>
      <ParticleSystem count={preset.treeParticles} />
      <Ribbon count={preset.ribbonParticles} />
      <Ornaments />
      <Star />
    </group>
  );
}
