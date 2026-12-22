import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, ShaderMaterial } from 'three';
import { FireworksEngine, FIREWORK_PHYSICS, type FireworksBudget } from '../../fireworks/FireworksEngine';
import { celebration } from '../../celebration/celebration';
import { fireworkSound } from '../../hooks/useCelebrationAudio';
import vertexShader from '../../particles/shaders/fireworks.vert.glsl?raw';
import fragmentShader from '../../particles/shaders/fireworks.frag.glsl?raw';

/** Exposed for diagnostics (window.__AURORA__). */
export const fireworksStats = { active: false, spawned: 0 };

/**
 * Christmas fireworks: one additive point cloud, simulated in the vertex shader.
 * Registers itself as the celebration's launcher while mounted.
 */
export function Fireworks({ budget }: { budget: FireworksBudget }) {
  const { pool, sparks, trail } = budget;
  const engine = useMemo(() => new FireworksEngine({ pool, sparks, trail }), [pool, sparks, trail]);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uSize: { value: 84 },
          uGravity: { value: FIREWORK_PHYSICS.gravity },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );

  useEffect(() => {
    celebration.setLauncher(engine);
    engine.onEvent = (event, pan, size) => fireworkSound.play?.(event, pan, size);
    return () => {
      celebration.setLauncher(null);
      engine.onEvent = null;
      engine.dispose();
    };
  }, [engine]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((state, dt) => {
    const cam = state.camera.position;
    engine.setViewAzimuth(Math.atan2(cam.x, cam.z));
    engine.update(dt);
    const u = material.uniforms;
    u.uTime.value = engine.time;
    u.uPixelRatio.value = state.gl.getPixelRatio();
    fireworksStats.spawned = engine.spawnedParticles;
    fireworksStats.active = engine.active;
  });

  // Rendered after the tree (renderOrder) so solid ornaments can occlude sparks behind them.
  return <points geometry={engine.geometry} material={material} frustumCulled={false} renderOrder={2} />;
}
