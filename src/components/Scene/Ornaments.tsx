import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedMesh, Object3D } from 'three';
import { generateOrnaments, type OrnamentPlacement } from '../../particles/treeGeometry';
import { generateScatterTargets } from '../../particles/scatterTargets';
import { particleEngine } from '../../particles/ParticleEngine';
import { useReveal } from '../../hooks/useReveal';

const dummy = new Object3D();

/** Ornaments travel a little less than the particles so they stay readable as baubles. */
const ORNAMENT_TRAVEL = 0.8;

function OrnamentSet({ items, seed, children }: { items: OrnamentPlacement[]; seed: number; children: React.ReactNode }) {
  const ref = useRef<InstancedMesh>(null);
  const reveal = useReveal(1.6, 2.3);
  const settled = useRef(false);

  // Scatter layouts derived exactly like the particle body's, computed once.
  const targets = useMemo(() => {
    const pos = new Float32Array(items.length * 3);
    items.forEach((o, i) => pos.set([o.x, o.y, o.z], i * 3));
    return generateScatterTargets(pos, new Float32Array(items.length), seed);
  }, [items, seed]);

  // Matrices are only rewritten during the entrance pop-in and while the tree is scattered.
  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;
    const e = particleEngine.explode;
    const d = particleEngine.disperse;
    const scattered = e > 1e-4 || d > 1e-4;
    if (settled.current && !scattered && particleEngine.settled) {
      if (mesh.userData.dirty) {
        // Snap back to the exact rest layout once after a scatter.
        writeRest(mesh, items);
        mesh.userData.dirty = false;
      }
      return;
    }
    const p = reveal.current;
    const t = state.clock.elapsedTime;
    const spread = 0.35 + 0.65 * particleEngine.intensity;
    const ex = targets.explode;
    const dr = targets.drift;
    for (let i = 0; i < items.length; i++) {
      const o = items[i];
      // Staggered per ornament, bottom tiers first.
      const local = Math.min(1, Math.max(0, p * 1.6 - (i / items.length) * 0.6));
      const pop = local < 1 ? 1 - Math.pow(1 - local, 3) * Math.cos(local * 6) : 1;
      let x = o.x + ex[i * 3] * e * spread * ORNAMENT_TRAVEL;
      let y = o.y + ex[i * 3 + 1] * e * spread * ORNAMENT_TRAVEL;
      let z = o.z + ex[i * 3 + 2] * e * spread * ORNAMENT_TRAVEL;
      if (d > 1e-4) {
        // Same galaxy-like orbit as the particles (see tree.vert.glsl).
        const ang = (t * (0.2 + (i % 7) * 0.01)) / Math.sqrt(Math.max(Math.hypot(dr[i * 3], dr[i * 3 + 2]) * spread, 1));
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const qx0 = dr[i * 3] * spread * ORNAMENT_TRAVEL;
        const qz0 = dr[i * 3 + 2] * spread * ORNAMENT_TRAVEL;
        const qx = c * qx0 - s * qz0 + Math.sin(t * 0.23 + i) * 0.4;
        const qy = o.y + (dr[i * 3 + 1] - o.y) * spread * ORNAMENT_TRAVEL + Math.sin(t * 0.19 + i * 1.3) * 0.3;
        const qz = s * qx0 + c * qz0 + Math.cos(t * 0.21 + i * 0.7) * 0.4;
        x += (qx - x) * d;
        y += (qy - y) * d;
        z += (qz - z) * d;
      }
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(Math.max(0.0001, o.scale * pop));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.dirty = scattered;
    if (p >= 1 && !settled.current) {
      mesh.computeBoundingSphere();
      settled.current = true;
    }
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false}>
      <sphereGeometry args={[1, 32, 20]} />
      {children}
    </instancedMesh>
  );
}

function writeRest(mesh: InstancedMesh, items: OrnamentPlacement[]) {
  items.forEach((o, i) => {
    dummy.position.set(o.x, o.y, o.z);
    dummy.scale.setScalar(o.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

/** Polished golden baubles with a few deep red accents, as two instanced draw calls. */
export function Ornaments() {
  const { gold, red } = useMemo(() => {
    const all = generateOrnaments(7, 40);
    return { gold: all.filter((o) => o.type === 'gold'), red: all.filter((o) => o.type === 'red') };
  }, []);

  return (
    <group>
      <OrnamentSet items={gold} seed={11}>
        <meshStandardMaterial color="#D9B160" metalness={1} roughness={0.2} envMapIntensity={1.35} />
      </OrnamentSet>
      <OrnamentSet items={red} seed={13}>
        <meshStandardMaterial color="#7A1222" metalness={0.6} roughness={0.26} envMapIntensity={1.1} />
      </OrnamentSet>
    </group>
  );
}
