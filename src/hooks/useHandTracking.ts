import { useEffect } from 'react';
import { useExperienceStore } from '../store/experienceStore';
import { HandTrackingService, type HandFrame } from '../vision/HandTrackingService';
import { browserHandTrackingDeps } from '../vision/browserDeps';
import { OneEuroFilterArray } from '../gestures/OneEuroFilter';
import { computeHandFeatures, createHandFeatures, LANDMARK_COUNT } from '../gestures/handFeatures';
import { GestureRecognizer } from '../gestures/GestureRecognizer';
import { GestureController } from '../interaction/GestureController';
import { handRotation } from '../interaction/HandRotationController';
import { particleEngine } from '../particles/ParticleEngine';

/** A hand missing for less than this is treated as a tracking blip, not as "hand lost". */
const HAND_LOST_GRACE_MS = 280;

/**
 * Receives each processed frame for the small preview (video + smoothed landmarks).
 * Set by HandPreview while it is mounted; drawing happens outside React.
 */
export const handPreviewSink: { draw: ((video: HTMLVideoElement, landmarks: Float32Array | null) => void) | null } = {
  draw: null,
};

function createHiddenVideo() {
  const v = document.createElement('video');
  v.setAttribute('playsinline', '');
  v.setAttribute('aria-hidden', 'true');
  v.muted = true;
  // Kept in the DOM (but invisible) so browsers keep decoding frames.
  Object.assign(v.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '2px',
    height: '2px',
    opacity: '0',
    pointerEvents: 'none',
    zIndex: '-1',
  });
  document.body.appendChild(v);
  return v;
}

/**
 * Runs webcam hand tracking while hand control is on:
 * camera → MediaPipe landmarks → One Euro smoothing → features → stable gesture →
 * particle engine + tree rotation. Everything per-frame bypasses React; the store
 * only receives discrete changes (status, hand present, gesture).
 */
export function useHandTracking(enabled: boolean) {
  const controlMode = useExperienceStore((s) => s.controlMode);
  const retryNonce = useExperienceStore((s) => s.cameraRetryNonce);
  const active = enabled && controlMode === 'hand';

  useEffect(() => {
    if (!active) return;
    const store = useExperienceStore.getState();
    const video = createHiddenVideo();
    const service = new HandTrackingService(video, browserHandTrackingDeps(), {
      maxFps: store.quality === 'low' ? 15 : 30,
    });
    const smoother = new OneEuroFilterArray(LANDMARK_COUNT * 3);
    const features = createHandFeatures();
    const recognizer = new GestureRecognizer();
    const controller = new GestureController(particleEngine, handRotation);
    let lastSeen = -Infinity;
    let tracking = false;

    const offStatus = service.onStatus((status, message) => {
      useExperienceStore.getState().setCameraStatus(status, message);
      if (status !== 'running') useExperienceStore.getState().setHandTracking(false, 'NONE');
    });

    const offFrame = service.onFrame((frame: HandFrame) => {
      const s = useExperienceStore.getState();
      if (frame.landmarks) {
        lastSeen = frame.timeMs;
        tracking = true;
        const lm = smoother.filter(frame.landmarks, frame.timeMs / 1000);
        computeHandFeatures(lm, frame.videoWidth / frame.videoHeight, features);
        const { gesture } = recognizer.update(features, frame.timeMs);
        controller.apply(gesture, features);
        s.setHandTracking(true, gesture);
        handPreviewSink.draw?.(video, lm);
      } else {
        if (tracking && frame.timeMs - lastSeen > HAND_LOST_GRACE_MS) {
          tracking = false;
          smoother.reset();
          recognizer.reset();
          controller.handLost();
          s.setHandTracking(false, 'NONE');
        }
        handPreviewSink.draw?.(video, null);
      }
    });

    const onPageHide = () => service.stop();
    window.addEventListener('pagehide', onPageHide);
    // Deferred one tick: a mount that is immediately undone (React StrictMode, fast
    // toggling) never opens the camera. Two overlapping getUserMedia requests for the
    // same device can share a source in Chrome, and stopping one ends the other.
    const startTimer = window.setTimeout(() => void service.start(), 0);

    return () => {
      window.clearTimeout(startTimer);
      window.removeEventListener('pagehide', onPageHide);
      offFrame();
      service.stop();
      offStatus();
      controller.handLost();
      handRotation.reset();
      video.remove();
      const s = useExperienceStore.getState();
      s.setHandTracking(false, 'NONE');
      if (s.cameraStatus === 'running' || s.cameraStatus === 'loading' || s.cameraStatus === 'requesting') {
        s.setCameraStatus('stopped');
      }
    };
  }, [active, retryNonce]);
}
