import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useExperienceStore } from '../../store/experienceStore';
import { readRendererInfo } from '../../utils/deviceCapabilities';
import { FpsMeter } from '../../utils/performance';
import { QUALITY_PRESETS } from '../../particles/ParticlePresets';
import { audio } from '../../audio/audio';
import { celebration } from '../../celebration/celebration';
import { fireworksStats } from '../Effects/Fireworks';

declare global {
  interface Window {
    __AURORA__?: {
      fps: number;
      avgFps: number;
      renderer: string;
      quality: string;
      treeParticles: number;
      particleState: string;
      cameraStatus: string;
      /** Orbit camera distance from the origin and azimuth (radians), for automated checks. */
      cameraDistance: number;
      cameraAzimuth: number;
      /** Phase 4 celebration: phase, celebrations started, shells launched, sparks written. */
      celebrationPhase: string;
      celebrationCount: number;
      /** Seconds since the current celebration started. */
      celebrationElapsed: number;
      messageVisible: boolean;
      fireworkLaunches: number;
      fireworksActive: boolean;
      fireworkParticles: number;
      audio: ReturnType<typeof audio.getDiagnostics>;
    };
  }
}

/** Measures FPS on a 1 s window and reports the live WebGL renderer. No per-frame React state. */
export function PerformanceProbe() {
  const gl = useThree((s) => s.gl);
  const meter = useMemo(() => new FpsMeter(1, 10), []);

  useEffect(() => {
    const info = readRendererInfo(gl.getContext());
    useExperienceStore.getState().setLiveRenderer(info);
  }, [gl]);

  useFrame((state, dt) => {
    const fps = meter.tick(dt);
    if (fps === null) return;
    const store = useExperienceStore.getState();
    store.setFps(Math.round(fps));
    window.__AURORA__ = {
      fps: Math.round(fps),
      avgFps: Math.round(meter.average()),
      renderer: store.liveRenderer?.renderer ?? '',
      quality: store.quality,
      treeParticles: QUALITY_PRESETS[store.quality].treeParticles,
      particleState: store.particleState,
      cameraStatus: store.cameraStatus,
      cameraDistance: state.camera.position.length(),
      cameraAzimuth: Math.atan2(state.camera.position.x, state.camera.position.z),
      celebrationPhase: store.celebrationPhase,
      celebrationCount: store.celebrationCount,
      celebrationElapsed: celebration.getElapsed(),
      messageVisible: store.messageVisible,
      fireworkLaunches: celebration.getLaunches(),
      fireworksActive: fireworksStats.active,
      fireworkParticles: fireworksStats.spawned,
      audio: audio.getDiagnostics(),
    };
  });

  return null;
}
