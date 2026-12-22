import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ShaderMaterial } from 'three';
import { TREE_SHAPE } from '../../particles/treeShape';
import { createRng } from '../../utils/math';
import { useReveal } from '../../hooks/useReveal';
import { particleEngine } from '../../particles/ParticleEngine';
import vertexShader from '../../particles/shaders/ribbon.vert.glsl?raw';
import fragmentShader from '../../particles/shaders/ribbon.frag.glsl?raw';

/** A subtle spiral of champagne light flowing up around the tree. */
export function Ribbon({ count }: { count: number }) {
  const geometry = useMemo(() => {
    const rng = createRng(4242);
    const t = new Float32Array(count);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      t[i] = rng();
      seeds[i] = rng();
    }
    const g = new BufferGeometry();
    // Positions are computed in the shader; a placeholder attribute keeps three.js happy.
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aT', new BufferAttribute(t, 1));
    g.setAttribute('aSeed', new BufferAttribute(seeds, 1));
    return g;
  }, [count]);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uSize: { value: 34 },
          uReveal: { value: 0 },
          uBaseY: { value: TREE_SHAPE.baseY },
          uHeight: { value: TREE_SHAPE.height },
          uBaseRadius: { value: TREE_SHAPE.baseRadius },
          uTaper: { value: TREE_SHAPE.taper },
          uTurns: { value: 4.5 },
          uSpeed: { value: 0.012 },
          uScatter: { value: 0 },
          uDisperse: { value: 0 },
          uColor: { value: new Color('#F3DFA7').multiplyScalar(1.15) },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const reveal = useReveal(3.4, 1.4);

  useFrame((state) => {
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uPixelRatio.value = state.gl.getPixelRatio();
    u.uReveal.value = reveal.current;
    u.uScatter.value = particleEngine.scatter;
    u.uDisperse.value = particleEngine.disperse;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
