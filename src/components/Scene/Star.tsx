import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import { AdditiveBlending, Color, ExtrudeGeometry, Group, Mesh, Shape, Sprite, SpriteMaterial } from 'three';
import { STAR_Y } from '../../particles/treeShape';
import { createFlareTexture, createGlowTexture } from '../../utils/textures';
import { useReveal } from '../../hooks/useReveal';
import { particleEngine } from '../../particles/ParticleEngine';

function createStarGeometry(points = 5, outer = 0.36, inner = 0.155) {
  const shape = new Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.035,
    bevelSegments: 4,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

/** Faceted golden star crowning the tree, with a soft halo, flare and sparkles. */
export function Star() {
  const group = useRef<Group>(null);
  const star = useRef<Mesh>(null);
  const halo = useRef<Sprite>(null);
  const flare = useRef<Sprite>(null);

  const geometry = useMemo(() => createStarGeometry(), []);
  const { haloMat, flareMat, glowTex, flareTex } = useMemo(() => {
    const glowTex = createGlowTexture();
    const flareTex = createFlareTexture();
    const haloMat = new SpriteMaterial({
      map: glowTex,
      color: new Color('#F3C978').multiplyScalar(1.1),
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.55,
    });
    const flareMat = new SpriteMaterial({
      map: flareTex,
      color: new Color('#FFE9B8').multiplyScalar(1.4),
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.5,
    });
    return { haloMat, flareMat, glowTex, flareTex };
  }, []);

  useEffect(
    () => () => {
      geometry.dispose();
      haloMat.dispose();
      flareMat.dispose();
      glowTex.dispose();
      flareTex.dispose();
    },
    [geometry, haloMat, flareMat, glowTex, flareTex],
  );

  const reveal = useReveal(1.4, 2.6);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const r = reveal.current;
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.4);
    // Phase 2: while the tree is scattered the star rises a little and glows brighter.
    const scatter = particleEngine.scatter;
    // Phase 4: while dispersed the star shrinks to a distant glint and returns on assembly.
    const dispersed = particleEngine.disperse;
    if (group.current) {
      group.current.scale.setScalar(Math.max(0.0001, r * (1 + particleEngine.explode * 0.15) * (1 - 0.72 * dispersed)));
      group.current.position.y = STAR_Y + Math.sin(t * 0.8) * 0.03 + scatter * 0.35;
    }
    if (star.current) star.current.rotation.y = t * 0.45;
    if (halo.current) halo.current.scale.setScalar(1.8 + pulse * 0.22 + scatter * 0.45);
    if (flare.current) {
      flare.current.scale.setScalar(1.9 + pulse * 0.3);
      flareMat.rotation = Math.sin(t * 0.25) * 0.12;
      flareMat.opacity = 0.28 + pulse * 0.16;
    }
  });

  return (
    <group ref={group} position={[0, STAR_Y, 0]}>
      <mesh ref={star} geometry={geometry}>
        <meshStandardMaterial
          color="#F3DFA7"
          metalness={0.9}
          roughness={0.24}
          emissive="#D6AD55"
          emissiveIntensity={1.35}
          envMapIntensity={1.2}
        />
      </mesh>
      <sprite ref={halo} material={haloMat} />
      <sprite ref={flare} material={flareMat} />
      <pointLight color="#F5CF7E" intensity={7} distance={6} decay={2} />
      <Sparkles count={34} scale={[1.6, 1.4, 1.6]} size={2.4} speed={0.28} opacity={0.85} noise={0.6} color="#F3DFA7" />
    </group>
  );
}
