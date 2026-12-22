import type { HandTrackingDeps, LandmarkerLike } from './HandTrackingService';

/**
 * Locally served assets (copied/downloaded by `npm run setup:vision`).
 * Nothing is fetched from a CDN at runtime.
 */
export const VISION_ASSETS = {
  wasmDir: `${import.meta.env.BASE_URL}mediapipe/wasm`,
  handModel: `${import.meta.env.BASE_URL}models/hand_landmarker.task`,
};

/** Loads MediaPipe lazily (only when the user turns hand control on). GPU first, CPU fallback. */
async function createHandLandmarker(): Promise<LandmarkerLike> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(VISION_ASSETS.wasmDir);
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: VISION_ASSETS.handModel, delegate },
    runningMode: 'VIDEO' as const,
    numHands: 1,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (gpuError) {
    console.warn('[AURORA] GPU hand tracking unavailable, falling back to CPU.', gpuError);
    return HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

export function browserHandTrackingDeps(): HandTrackingDeps {
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  return {
    getUserMedia: (c) => md!.getUserMedia(c),
    createLandmarker: createHandLandmarker,
    isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
    hasMediaDevices: !!md && typeof md.getUserMedia === 'function',
    now: () => performance.now(),
  };
}
