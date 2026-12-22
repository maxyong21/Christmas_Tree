import { mapCameraError, type CameraStatus } from './cameraErrors';
import { LANDMARK_COUNT } from '../gestures/handFeatures';

/** The subset of MediaPipe's HandLandmarker used here (injectable for tests). */
export interface LandmarkerLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): { landmarks: { x: number; y: number; z: number }[][] };
  close(): void;
}

export interface HandTrackingDeps {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  createLandmarker(): Promise<LandmarkerLike>;
  isSecureContext: boolean;
  hasMediaDevices: boolean;
  now(): number;
}

export interface HandFrame {
  /** 21 raw landmarks as [x,y,z,…] in normalised camera coordinates, or null if no hand. */
  landmarks: Float32Array | null;
  /** performance.now() of the processed video frame. */
  timeMs: number;
  videoWidth: number;
  videoHeight: number;
}

export interface HandTrackingOptions {
  /** Maximum detection rate; lower on weak devices. */
  maxFps: number;
}

type StatusListener = (status: CameraStatus, message: string | null) => void;
type FrameListener = (frame: HandFrame) => void;

type VideoWithRvfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

/**
 * Owns the webcam stream and the local MediaPipe Hand Landmarker.
 *
 * Privacy: frames go from the camera into the in-browser WASM/WebGL model and
 * nowhere else. Nothing is recorded or stored; stop() releases the camera.
 */
export class HandTrackingService {
  private status: CameraStatus = 'idle';
  private stream: MediaStream | null = null;
  private landmarker: LandmarkerLike | null = null;
  /** Incremented by stop(): async work from an older start() discards itself. */
  private generation = 0;
  private loopHandle: number | null = null;
  private loopKind: 'rvfc' | 'raf' | null = null;
  private lastDetect = -Infinity;
  private lastVideoTime = -1;
  private readonly buffer = new Float32Array(LANDMARK_COUNT * 3);
  private readonly frame: HandFrame = { landmarks: null, timeMs: 0, videoWidth: 0, videoHeight: 0 };
  private readonly statusListeners = new Set<StatusListener>();
  private readonly frameListeners = new Set<FrameListener>();
  private readonly options: HandTrackingOptions;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly deps: HandTrackingDeps,
    options: Partial<HandTrackingOptions> = {},
  ) {
    this.options = { maxFps: 30, ...options };
  }

  getStatus() {
    return this.status;
  }

  /** True while the camera stream is held. */
  get active() {
    return this.stream !== null;
  }

  onStatus(cb: StatusListener) {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  onFrame(cb: FrameListener) {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  setMaxFps(fps: number) {
    this.options.maxFps = Math.max(5, fps);
  }

  async start(): Promise<void> {
    if (this.stream || this.status === 'requesting' || this.status === 'loading') return;
    const gen = ++this.generation;

    if (!this.deps.isSecureContext) return this.fail({ name: 'SecurityError' });
    if (!this.deps.hasMediaDevices) {
      this.setStatus('unsupported', 'This browser cannot access a webcam. Mouse controls remain available.');
      return;
    }

    this.setStatus('requesting');
    let stream: MediaStream;
    try {
      stream = await this.deps.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
      });
    } catch (err) {
      if (gen === this.generation) this.fail(err);
      return;
    }
    if (gen !== this.generation) {
      // stop() was called while the permission prompt was open.
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    stream.getVideoTracks().forEach((t) =>
      t.addEventListener('ended', () => {
        if (gen === this.generation && this.stream) {
          this.generation++; // abandon any start() still in progress
          this.release();
          this.setStatus('in-use', 'The camera was disconnected.');
        }
      }),
    );

    this.setStatus('loading');
    try {
      this.video.muted = true;
      this.video.playsInline = true;
      this.video.srcObject = stream;
      await this.video.play();
      const landmarker = await this.deps.createLandmarker();
      if (gen !== this.generation) {
        landmarker.close();
        return;
      }
      this.landmarker = landmarker;
    } catch (err) {
      if (gen === this.generation) {
        this.release();
        this.fail(err);
      }
      return;
    }

    this.setStatus('running');
    this.lastDetect = -Infinity;
    this.lastVideoTime = -1;
    this.schedule();
  }

  /** Stops tracking and releases the camera. Safe to call at any time, repeatedly. */
  stop() {
    this.generation++;
    const wasActive = this.stream !== null || this.status === 'requesting' || this.status === 'loading' || this.status === 'running';
    this.release();
    if (wasActive) this.setStatus('stopped');
  }

  /** Stops the loop, every media track and the model; detaches the stream from the video. */
  private release() {
    this.cancelLoop();
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    try {
      this.video.pause();
    } catch {
      /* not playing */
    }
    this.video.srcObject = null;
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        /* already closed */
      }
      this.landmarker = null;
    }
  }

  private fail(err: unknown) {
    console.warn('[AURORA] Hand tracking unavailable:', err);
    const { status, message } = mapCameraError(err);
    this.setStatus(status, message);
  }

  private setStatus(status: CameraStatus, message: string | null = null) {
    this.status = status;
    this.statusListeners.forEach((l) => l(status, message));
  }

  private schedule() {
    const v = this.video as VideoWithRvfc;
    if (typeof v.requestVideoFrameCallback === 'function') {
      this.loopKind = 'rvfc';
      this.loopHandle = v.requestVideoFrameCallback(this.tick);
    } else {
      this.loopKind = 'raf';
      this.loopHandle = requestAnimationFrame(this.tick);
    }
  }

  private cancelLoop() {
    if (this.loopHandle === null) return;
    const v = this.video as VideoWithRvfc;
    if (this.loopKind === 'rvfc') v.cancelVideoFrameCallback?.(this.loopHandle);
    else cancelAnimationFrame(this.loopHandle);
    this.loopHandle = null;
    this.loopKind = null;
  }

  private readonly tick = () => {
    this.loopHandle = null;
    if (!this.landmarker || !this.stream) return;
    const now = this.deps.now();
    const due = now - this.lastDetect >= 1000 / this.options.maxFps - 2;
    const fresh = this.video.currentTime !== this.lastVideoTime;
    if (due && fresh && this.video.readyState >= 2) {
      this.lastDetect = now;
      this.lastVideoTime = this.video.currentTime;
      try {
        this.process(this.landmarker.detectForVideo(this.video, now), now);
      } catch (err) {
        this.release();
        this.fail(err);
        return;
      }
    }
    this.schedule();
  };

  private process(result: ReturnType<LandmarkerLike['detectForVideo']>, now: number) {
    const hand = result.landmarks?.[0];
    const f = this.frame;
    f.timeMs = now;
    f.videoWidth = this.video.videoWidth || 640;
    f.videoHeight = this.video.videoHeight || 480;
    if (hand && hand.length >= LANDMARK_COUNT) {
      for (let i = 0; i < LANDMARK_COUNT; i++) {
        this.buffer[i * 3] = hand[i].x;
        this.buffer[i * 3 + 1] = hand[i].y;
        this.buffer[i * 3 + 2] = hand[i].z;
      }
      f.landmarks = this.buffer;
    } else {
      f.landmarks = null;
    }
    this.frameListeners.forEach((l) => l(f));
  }
}
