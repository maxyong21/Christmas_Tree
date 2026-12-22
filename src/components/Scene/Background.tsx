import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { createRng } from '../../utils/math';
import ambientVert from '../../particles/shaders/ambient.vert.glsl?raw';
import ambientFrag from '../../particles/shaders/ambient.frag.glsl?raw';

const backdropVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const backdropFrag = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
varying vec3 vDir;
void main() {
  float y = vDir.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.7, y));
  col = mix(col, uBottom, smoothstep(0.0, -0.35, y));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const haloFrag = /* glsl */ `
uniform vec3 uInner;
uniform vec3 uOuter;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5;
  float d = length(p * vec2(1.0, 0.85)) * 2.0;
  float core = exp(-d * d * 7.0);
  float wide = exp(-d * d * 3.0);
  // Force the glow to exactly zero before the plane's edges (no visible border).
  float edge = 1.0 - smoothstep(0.32, 0.5, max(abs(p.x), abs(p.y)));
  float breathe = 0.92 + 0.08 * sin(uTime * 0.5);
  vec3 col = (uInner * core + uOuter * wide) * breathe * edge;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const haloVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Dark gradient dome — near-black with a whisper of emerald at the horizon. */
function Backdrop() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: backdropVert,
        fragmentShader: backdropFrag,
        uniforms: {
          uTop: { value: new Color('#030504') },
          uHorizon: { value: new Color('#08110C') },
          uBottom: { value: new Color('#040605') },
        },
        side: BackSide,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh material={material} renderOrder={-10}>
      <sphereGeometry args={[160, 32, 16]} />
    </mesh>
  );
}

/** Soft emerald/gold glow that always sits behind the tree relative to the camera. */
function Halo() {
  const ref = useRef<Mesh>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: haloVert,
        fragmentShader: haloFrag,
        uniforms: {
          uInner: { value: new Color('#2A2412').multiplyScalar(0.55) },
          uOuter: { value: new Color('#0C2A1C').multiplyScalar(0.5) },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const dir = useMemo(() => new Vector3(), []);

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;
    dir.copy(state.camera.position).setY(0).normalize();
    mesh.position.set(-dir.x * 9, 0.3, -dir.z * 9);
    mesh.lookAt(state.camera.position.x, 0.3, state.camera.position.z);
    material.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <mesh ref={ref} material={material} renderOrder={-5}>
      <planeGeometry args={[30, 24]} />
    </mesh>
  );
}

/** Distant, faintly twinkling stars on an upper dome. */
function StarField({ count }: { count: number }) {
  const geometry = useMemo(() => {
    const rng = createRng(99);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const warm = new Color('#FFF4DC');
    const gold = new Color('#D6AD55');
    const c = new Color();
    for (let i = 0; i < count; i++) {
      const theta = rng() * Math.PI * 2;
      const y = -0.15 + rng() * 1.15;
      const r = Math.sqrt(1 - y * y);
      const dist = 55 + rng() * 40;
      pos.set([Math.cos(theta) * r * dist, y * dist, Math.sin(theta) * r * dist], i * 3);
      c.copy(warm).lerp(gold, rng() * 0.7).multiplyScalar(0.25 + Math.pow(rng(), 3) * 0.9);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = 0.5 + Math.pow(rng(), 4) * 1.6;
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
        vertexShader: ambientVert,
        fragmentShader: ambientFrag,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uSize: { value: 150 },
          uDrift: { value: 0 },
          uBoxMin: { value: new Vector3() },
          uBoxSize: { value: new Vector3(1, 1, 1) },
          uOpacity: { value: 0.9 },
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

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-8} />;
}

export function Background({ starCount }: { starCount: number }) {
  return (
    <>
      <Backdrop />
      <Halo />
      <StarField count={starCount} />
    </>
  );
}
