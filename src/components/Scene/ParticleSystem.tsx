import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial } from 'three';
import { generateTreeParticles } from '../../particles/treeGeometry';
import { TREE_SHAPE } from '../../particles/treeShape';
import { generateScatterTargets } from '../../particles/scatterTargets';
import { particleEngine } from '../../particles/ParticleEngine';
import { useReveal } from '../../hooks/useReveal';
import vertexShader from '../../particles/shaders/tree.vert.glsl?raw';
import fragmentShader from '../../particles/shaders/tree.frag.glsl?raw';

interface Props {
  count: number;
  seed?: number;
}

/**
 * The emerald/champagne particle body of the tree — a single GPU-animated draw call.
 * Explosion and dispersion are blended on the GPU from precomputed per-particle targets.
 */
export function ParticleSystem({ count, seed = 2025 }: Props) {
  const geometry = useMemo(() => {
    const data = generateTreeParticles(count, seed);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(data.positions, 3));
    g.setAttribute('aColor', new BufferAttribute(data.colors, 3));
    g.setAttribute('aSize', new BufferAttribute(data.sizes, 1));
    g.setAttribute('aSeed', new BufferAttribute(data.seeds, 1));
    g.setAttribute('aKind', new BufferAttribute(data.kinds, 1));
    // Phase 2: static scatter layouts — the GPU blends towards them using the engine weights.
    const scatter = generateScatterTargets(data.positions, data.kinds, seed);
    g.setAttribute('aExplode', new BufferAttribute(scatter.explode, 3));
    g.setAttribute('aDrift', new BufferAttribute(scatter.drift, 3));
    g.computeBoundingSphere();
    return g;
  }, [count, seed]);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uSize: { value: 40 },
          uReveal: { value: 0 },
          uBaseY: { value: TREE_SHAPE.baseY },
          uHeight: { value: TREE_SHAPE.height },
          uExplode: { value: 0 },
          uDisperse: { value: 0 },
          uIntensity: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const reveal = useReveal();

  useFrame((state) => {
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uPixelRatio.value = state.gl.getPixelRatio();
    u.uReveal.value = reveal.current;
    // Weights are advanced once per frame in ChristmasTree; here they are only read.
    u.uExplode.value = particleEngine.explode;
    u.uDisperse.value = particleEngine.disperse;
    u.uIntensity.value = particleEngine.intensity;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
