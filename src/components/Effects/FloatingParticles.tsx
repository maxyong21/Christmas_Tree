import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ShaderMaterial, Vector3 } from 'three';
import { createRng } from '../../utils/math';
import vertexShader from '../../particles/shaders/ambient.vert.glsl?raw';
import fragmentShader from '../../particles/shaders/ambient.frag.glsl?raw';

const BOX_MIN = new Vector3(-15, -5, -14);
const BOX_SIZE = new Vector3(30, 14, 26);

/** Slow golden dust drifting upward through the scene; wraps on the GPU. */
export function FloatingParticles({ count }: { count: number }) {
  const geometry = useMemo(() => {
    const rng = createRng(31337);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const gold = new Color('#D6AD55');
    const champagne = new Color('#F3DFA7');
    const emerald = new Color('#1E7A50');
    const c = new Color();
    for (let i = 0; i < count; i++) {
      pos.set(
        [BOX_MIN.x + rng() * BOX_SIZE.x, BOX_MIN.y + rng() * BOX_SIZE.y, BOX_MIN.z + rng() * BOX_SIZE.z],
        i * 3,
      );
      if (rng() < 0.15) c.copy(emerald).multiplyScalar(0.5);
      else c.copy(gold).lerp(champagne, rng()).multiplyScalar(0.25 + rng() * 0.45);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = 0.4 + Math.pow(rng(), 3) * 1.8;
      seed[i] = rng();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aColor', new BufferAttribute(col, 3));
    g.setAttribute('aSize', new BufferAttribute(size, 1));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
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
          uSize: { value: 30 },
          uDrift: { value: 1 },
          uBoxMin: { value: BOX_MIN },
          uBoxSize: { value: BOX_SIZE },
          uOpacity: { value: 0.75 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
