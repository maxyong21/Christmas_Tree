import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Spherical, Vector3 } from 'three';

type OrbitControlsImpl = ComponentRef<typeof OrbitControls>;
import { useExperienceStore } from '../../store/experienceStore';
import { easeInOutCubic, lerp } from '../../utils/math';

export const CAMERA_DEFAULT = {
  target: new Vector3(0, -0.15, 0),
  spherical: new Spherical(15.2, Math.PI * 0.475, 0),
};
const INTRO_FROM = new Spherical(23, Math.PI * 0.37, -0.7);

/**
 * Portrait phones: pull back and aim higher so the tree sits in the lower part of the
 * frame, leaving open sky under the header for MERRY CHRISTMAS (see globals.css).
 */
const PORTRAIT_ASPECT = 0.8;
const CAMERA_PORTRAIT = {
  target: new Vector3(0, 1.5, 0),
  spherical: new Spherical(19, Math.PI * 0.475, 0),
};
const homeFor = (aspect: number) => (aspect < PORTRAIT_ASPECT ? CAMERA_PORTRAIT : CAMERA_DEFAULT);

interface Flight {
  from: Spherical;
  to: Spherical;
  fromTarget: Vector3;
  toTarget: Vector3;
  elapsed: number;
  duration: number;
}

function shortestAngle(from: number, to: number) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d;
}

/**
 * Orbit controls with damping, a cinematic intro dolly and a smooth
 * double-click reset. Any user drag/zoom cancels an in-flight animation.
 */
export function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const domElement = useThree((s) => s.gl.domElement);
  const portrait = useThree((s) => s.size.width / Math.max(1, s.size.height) < PORTRAIT_ASPECT);
  const home = portrait ? CAMERA_PORTRAIT : CAMERA_DEFAULT;
  // The controls' target prop stays at the first framing; later re-framing is animated by flyHome.
  const [initialTarget] = useState(() => home.target.toArray());
  const flight = useRef<Flight | null>({
    from: INTRO_FROM.clone(),
    to: home.spherical.clone(),
    fromTarget: home.target.clone(),
    toTarget: home.target.clone(),
    elapsed: 0,
    duration: 4.2,
  });
  const tmp = useMemo(() => ({ sph: new Spherical(), off: new Vector3(), target: new Vector3() }), []);

  const flyHome = () => {
    const c = controls.current;
    if (!c) return;
    const from = new Spherical().setFromVector3(tmp.off.copy(camera.position).sub(c.target));
    const h = homeFor(domElement.clientWidth / Math.max(1, domElement.clientHeight));
    const to = h.spherical.clone();
    to.theta = shortestAngle(from.theta, to.theta);
    flight.current = { from, to, fromTarget: c.target.clone(), toTarget: h.target.clone(), elapsed: 0, duration: 1.6 };
  };

  // Place the camera at the intro start before the first frame.
  useEffect(() => {
    const h = homeFor(domElement.clientWidth / Math.max(1, domElement.clientHeight));
    camera.position.setFromSpherical(INTRO_FROM).add(h.target);
    camera.lookAt(h.target);
  }, [camera, domElement]);

  // Rotating the phone between portrait and landscape re-frames the tree.
  const firstPortrait = useRef(portrait);
  useEffect(() => {
    if (portrait === firstPortrait.current) return;
    firstPortrait.current = portrait;
    flyHome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portrait]);

  useEffect(() => {
    domElement.addEventListener('dblclick', flyHome);
    return () => domElement.removeEventListener('dblclick', flyHome);
  });

  const resetNonce = useExperienceStore((s) => s.cameraResetNonce);
  useEffect(() => {
    if (resetNonce > 0) flyHome();
    // flyHome is intentionally excluded: only the nonce should trigger a reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce]);

  useFrame((_, dt) => {
    const f = flight.current;
    const c = controls.current;
    if (!f || !c) return;
    f.elapsed += Math.min(dt, 0.05);
    const k = easeInOutCubic(Math.min(1, f.elapsed / f.duration));
    tmp.sph.set(lerp(f.from.radius, f.to.radius, k), lerp(f.from.phi, f.to.phi, k), lerp(f.from.theta, f.to.theta, k));
    tmp.target.lerpVectors(f.fromTarget, f.toTarget, k);
    c.target.copy(tmp.target);
    camera.position.setFromSpherical(tmp.sph).add(tmp.target);
    c.update();
    if (k >= 1) flight.current = null;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={initialTarget}
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.55}
      zoomSpeed={0.7}
      enablePan={false}
      minDistance={7}
      maxDistance={25}
      minPolarAngle={Math.PI * 0.18}
      maxPolarAngle={Math.PI * 0.56}
      onStart={() => {
        flight.current = null;
      }}
    />
  );
}
