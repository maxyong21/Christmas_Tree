import { Canvas } from '@react-three/fiber';
import { useExperienceStore } from '../store/experienceStore';
import { QUALITY_PRESETS } from '../particles/ParticlePresets';
import { ChristmasTree } from '../components/Scene/ChristmasTree';
import { Background } from '../components/Scene/Background';
import { SceneEnvironment } from '../components/Scene/Environment';
import { CameraRig } from '../components/Scene/CameraRig';
import { PerformanceProbe } from '../components/Scene/PerformanceProbe';
import { InteractionDriver } from '../components/Scene/InteractionDriver';
import { FloatingParticles } from '../components/Effects/FloatingParticles';
import { PostEffects } from '../components/Effects/PostEffects';
import { Fireworks } from '../components/Effects/Fireworks';

/** The full-viewport WebGL scene. Lazy-loaded so the welcome screen paints instantly. */
export default function Experience() {
  const quality = useExperienceStore((s) => s.quality);
  const preset = QUALITY_PRESETS[quality];

  return (
    <Canvas
      className="!fixed inset-0"
      dpr={[1, preset.maxDpr]}
      gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }}
      camera={{ fov: 38, near: 0.1, far: 400, position: [0, 2, 20] }}
      aria-label="Interactive 3D particle Christmas tree"
    >
      <color attach="background" args={['#050706']} />
      <InteractionDriver />
      <Background starCount={preset.starParticles} />
      <SceneEnvironment />
      <ChristmasTree />
      <FloatingParticles count={preset.dustParticles} />
      <Fireworks budget={preset.fireworks} />
      <CameraRig />
      <PostEffects multisampling={preset.multisampling} />
      <PerformanceProbe />
    </Canvas>
  );
}
