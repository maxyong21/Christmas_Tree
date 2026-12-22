import { Environment as DreiEnvironment, Lightformer } from '@react-three/drei';

/**
 * Cinematic lighting: warm golden key, emerald ambience, champagne rim, plus a
 * locally-generated studio environment for metallic reflections (no HDR download).
 */
export function SceneEnvironment() {
  return (
    <>
      <ambientLight color="#1B5E40" intensity={0.35} />
      <directionalLight color="#F2C979" position={[5, 6, 7]} intensity={1.7} />
      <directionalLight color="#F3DFA7" position={[-6, 3.5, -7]} intensity={2.2} />
      <pointLight color="#2E8A5E" position={[0, -1.5, 3.5]} intensity={3} distance={9} decay={2} />

      <DreiEnvironment resolution={128} frames={1}>
        <color attach="background" args={['#050706']} />
        <Lightformer form="rect" intensity={2.4} color="#F3DFA7" position={[0, 5, -6]} scale={[12, 2.5, 1]} />
        <Lightformer form="rect" intensity={1.6} color="#D6AD55" position={[6, 1, 3]} rotation-y={-Math.PI / 2.5} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={0.9} color="#0B5D38" position={[-6, 0, 2]} rotation-y={Math.PI / 2.5} scale={[6, 6, 1]} />
        <Lightformer form="circle" intensity={3} color="#FFF4DC" position={[2, 6, 4]} scale={1.5} />
      </DreiEnvironment>
    </>
  );
}
