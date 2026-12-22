import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';

interface Props {
  multisampling: number;
  bloomIntensity?: number;
}

/** Restrained cinematic grade: selective bloom on HDR highlights, ACES, vignette, fine grain. */
export function PostEffects({ multisampling, bloomIntensity = 0.85 }: Props) {
  return (
    <EffectComposer multisampling={multisampling} enableNormalPass={false}>
      <Bloom mipmapBlur intensity={bloomIntensity} luminanceThreshold={0.78} luminanceSmoothing={0.22} radius={0.72} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.24} darkness={0.72} />
      <Noise premultiply opacity={0.32} blendFunction={BlendFunction.SCREEN} />
    </EffectComposer>
  );
}
