import { create } from 'zustand';
import type { QualityLevel } from '../particles/ParticlePresets';
import type { DeviceCapabilities } from '../utils/deviceCapabilities';
import type { ParticleState } from '../particles/ParticleEngine';
import type { CameraStatus } from '../vision/cameraErrors';
import type { GestureName } from '../gestures/gestureConfig';
import type { CelebrationPhase } from '../celebration/CelebrationController';

/** Mouse = Phase 1 controls only; hand = webcam gestures on top (mouse keeps working). */
export type ControlMode = 'mouse' | 'hand';

export type Stage = 'welcome' | 'experience';

export interface RendererInfo {
  renderer: string;
  vendor: string;
}

interface ExperienceState {
  stage: Stage;
  uiVisible: boolean;
  quality: QualityLevel;
  capabilities: DeviceCapabilities | null;
  /** Renderer actually used by the live scene (may differ from the probe on hybrid GPUs). */
  liveRenderer: RendererInfo | null;
  /** Smoothed FPS, updated about once per second — never per frame. */
  fps: number;
  /** Increments to request a smooth camera reset. */
  cameraResetNonce: number;
  /** Tree auto-rotation in radians per second. */
  treeRotationSpeed: number;

  // — Phase 2/3 interaction state. Updated only on discrete changes, never per frame.
  particleState: ParticleState;
  controlMode: ControlMode;
  cameraStatus: CameraStatus;
  /** Human-readable detail for error statuses. */
  cameraMessage: string | null;
  handDetected: boolean;
  gesture: GestureName;
  /** Increments to restart the camera after an error. */
  cameraRetryNonce: number;
  // — Phase 4 celebration (mirrored from CelebrationController on change only).
  celebrationPhase: CelebrationPhase;
  celebrationCount: number;
  messageVisible: boolean;

  enter: () => void;
  setUiVisible: (visible: boolean) => void;
  toggleUi: () => void;
  setQuality: (q: QualityLevel) => void;
  setCapabilities: (c: DeviceCapabilities) => void;
  setLiveRenderer: (r: RendererInfo) => void;
  setFps: (fps: number) => void;
  requestCameraReset: () => void;
  setParticleState: (s: ParticleState) => void;
  setControlMode: (m: ControlMode) => void;
  setCameraStatus: (status: CameraStatus, message?: string | null) => void;
  setHandTracking: (handDetected: boolean, gesture: GestureName) => void;
  toggleControlMode: () => void;
  retryCamera: () => void;
  setCelebration: (phase: CelebrationPhase, count: number, messageVisible: boolean) => void;
}

export const useExperienceStore = create<ExperienceState>()((set) => ({
  stage: 'welcome',
  uiVisible: true,
  quality: 'medium',
  capabilities: null,
  liveRenderer: null,
  fps: 0,
  cameraResetNonce: 0,
  treeRotationSpeed: 0.09,
  particleState: 'TREE',
  controlMode: 'mouse',
  cameraStatus: 'idle',
  cameraMessage: null,
  handDetected: false,
  gesture: 'NONE',
  cameraRetryNonce: 0,
  celebrationPhase: 'idle',
  celebrationCount: 0,
  messageVisible: false,

  enter: () => set({ stage: 'experience' }),
  setUiVisible: (uiVisible) => set({ uiVisible }),
  toggleUi: () => set((s) => ({ uiVisible: !s.uiVisible })),
  setQuality: (quality) => set({ quality }),
  setCapabilities: (capabilities) => set({ capabilities, quality: capabilities.recommendedQuality }),
  setLiveRenderer: (liveRenderer) => set({ liveRenderer }),
  setFps: (fps) => set({ fps }),
  requestCameraReset: () => set((s) => ({ cameraResetNonce: s.cameraResetNonce + 1 })),
  setParticleState: (particleState) => set({ particleState }),
  setControlMode: (controlMode) => set({ controlMode }),
  setCameraStatus: (cameraStatus, cameraMessage = null) => set({ cameraStatus, cameraMessage }),
  setHandTracking: (handDetected, gesture) =>
    set((s) => (s.handDetected === handDetected && s.gesture === gesture ? s : { handDetected, gesture })),
  toggleControlMode: () => set((s) => ({ controlMode: s.controlMode === 'hand' ? 'mouse' : 'hand' })),
  retryCamera: () => set((s) => ({ cameraRetryNonce: s.cameraRetryNonce + 1 })),
  setCelebration: (celebrationPhase, celebrationCount, messageVisible) => set({ celebrationPhase, celebrationCount, messageVisible }),
}));
