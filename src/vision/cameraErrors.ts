/** Lifecycle of the webcam + hand-tracking pipeline, as shown in the UI. */
export type CameraStatus =
  | 'idle' // never started
  | 'requesting' // waiting for the user to grant camera permission
  | 'loading' // camera granted, loading the local hand model
  | 'running' // tracking
  | 'stopped' // stopped by the user; camera released
  | 'denied' // permission refused
  | 'no-camera' // no (suitable) webcam found
  | 'in-use' // webcam busy in another app, or hardware error
  | 'insecure' // page not served over HTTPS / localhost
  | 'unsupported' // browser lacks getUserMedia or WebGL/WASM support
  | 'error'; // anything else (e.g. model failed to load)

export const CAMERA_ERROR_STATUSES: readonly CameraStatus[] = ['denied', 'no-camera', 'in-use', 'insecure', 'unsupported', 'error'];

export const isCameraError = (s: CameraStatus) => CAMERA_ERROR_STATUSES.includes(s);

export interface CameraFailure {
  status: CameraStatus;
  message: string;
}

/** Maps getUserMedia / model-loading errors to a status and a user-facing message. */
export function mapCameraError(err: unknown): CameraFailure {
  const name = (err as { name?: string } | null)?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return {
        status: 'denied',
        message: 'Camera access was blocked. Allow the camera in your browser’s site settings, then try again.',
      };
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return { status: 'no-camera', message: 'No webcam was found. Connect a camera, or keep using the mouse.' };
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return {
        status: 'in-use',
        message: 'The webcam could not be started — it may be in use by another app.',
      };
    case 'SecurityError':
      return { status: 'insecure', message: 'Camera access requires HTTPS (or localhost).' };
    default: {
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      return { status: 'error', message: `Hand tracking could not start${detail}.` };
    }
  }
}

/** Short label for the status pill. */
export const CAMERA_STATUS_LABEL: Record<CameraStatus, string> = {
  idle: 'Camera off',
  requesting: 'Waiting for permission',
  loading: 'Loading hand model',
  running: 'Camera on',
  stopped: 'Camera off',
  denied: 'Permission denied',
  'no-camera': 'No camera found',
  'in-use': 'Camera unavailable',
  insecure: 'HTTPS required',
  unsupported: 'Not supported',
  error: 'Tracking error',
};
