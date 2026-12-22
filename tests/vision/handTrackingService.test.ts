import { describe, expect, it, vi } from 'vitest';
import { HandTrackingService, type HandTrackingDeps, type LandmarkerLike } from '../../src/vision/HandTrackingService';
import { mapCameraError, type CameraStatus } from '../../src/vision/cameraErrors';

class FakeTrack {
  readyState: 'live' | 'ended' = 'live';
  private listeners: (() => void)[] = [];
  stop = vi.fn(() => {
    this.readyState = 'ended';
  });
  addEventListener(_: string, cb: () => void) {
    this.listeners.push(cb);
  }
  /** Simulates the camera being unplugged. */
  end() {
    this.readyState = 'ended';
    this.listeners.forEach((l) => l());
  }
}

class FakeStream {
  tracks = [new FakeTrack()];
  getTracks() {
    return this.tracks;
  }
  getVideoTracks() {
    return this.tracks;
  }
}

class FakeVideo {
  muted = false;
  playsInline = false;
  srcObject: unknown = null;
  readyState = 4;
  currentTime = 0;
  videoWidth = 640;
  videoHeight = 480;
  pending: (() => void) | null = null;
  play = vi.fn(async () => {});
  pause = vi.fn();
  requestVideoFrameCallback(cb: () => void) {
    this.pending = cb;
    return 1;
  }
  cancelVideoFrameCallback = vi.fn(() => {
    this.pending = null;
  });
  /** Deliver one new camera frame. */
  frame() {
    this.currentTime += 1 / 30;
    const cb = this.pending;
    this.pending = null;
    cb?.();
  }
}

const hand = Array.from({ length: 21 }, (_, i) => ({ x: i / 21, y: 0.5, z: 0 }));

function setup(over: Partial<HandTrackingDeps> = {}, landmarks: typeof hand[] = [hand]) {
  const stream = new FakeStream();
  const video = new FakeVideo();
  const landmarker = {
    detectForVideo: vi.fn(() => ({ landmarks })),
    close: vi.fn(() => {}),
  } satisfies LandmarkerLike;
  let now = 0;
  const deps: HandTrackingDeps = {
    getUserMedia: vi.fn(async () => stream as unknown as MediaStream),
    createLandmarker: vi.fn(async () => landmarker),
    isSecureContext: true,
    hasMediaDevices: true,
    now: () => (now += 40),
    ...over,
  };
  const service = new HandTrackingService(video as unknown as HTMLVideoElement, deps, { maxFps: 30 });
  const statuses: CameraStatus[] = [];
  service.onStatus((s) => statuses.push(s));
  return { service, stream, video, landmarker, deps, statuses };
}

describe('HandTrackingService', () => {
  it('requests the camera, loads the model and starts tracking', async () => {
    const { service, video, statuses, deps } = setup();
    await service.start();
    expect(statuses).toEqual(['requesting', 'loading', 'running']);
    expect(deps.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
    expect(video.muted).toBe(true);
    expect(video.srcObject).not.toBeNull();
    expect(video.pending).not.toBeNull();
  });

  it('emits landmark frames, and null when no hand is visible', async () => {
    const { service, video } = setup();
    const frames: (number | null)[] = [];
    service.onFrame((f) => frames.push(f.landmarks ? f.landmarks[3] : null));
    await service.start();
    video.frame();
    expect(frames).toHaveLength(1);
    expect(frames[0]).toBeCloseTo(1 / 21);

    const empty = setup({}, []);
    const seen: unknown[] = [];
    empty.service.onFrame((f) => seen.push(f.landmarks));
    await empty.service.start();
    empty.video.frame();
    expect(seen).toEqual([null]);
  });

  it('stop() ends every camera track, closes the model and detaches the video', async () => {
    const { service, stream, video, landmarker, statuses } = setup();
    await service.start();
    service.stop();
    expect(stream.tracks.every((t) => t.readyState === 'ended')).toBe(true);
    expect(stream.tracks[0].stop).toHaveBeenCalled();
    expect(landmarker.close).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
    expect(video.cancelVideoFrameCallback).toHaveBeenCalled();
    expect(service.active).toBe(false);
    expect(statuses.at(-1)).toBe('stopped');
    // Idempotent.
    service.stop();
    expect(landmarker.close).toHaveBeenCalledTimes(1);
  });

  it('releases the camera if stopped while the permission prompt is open', async () => {
    let grant!: (s: MediaStream) => void;
    const stream = new FakeStream();
    const { service, deps } = setup({
      getUserMedia: () => new Promise<MediaStream>((r) => (grant = r)),
    });
    const starting = service.start();
    service.stop();
    grant(stream as unknown as MediaStream);
    await starting;
    expect(stream.tracks[0].readyState).toBe('ended');
    expect(deps.createLandmarker).not.toHaveBeenCalled();
    expect(service.active).toBe(false);
  });

  it('closes a model that finishes loading after stop()', async () => {
    let resolveModel!: (l: LandmarkerLike) => void;
    const late = { detectForVideo: vi.fn(), close: vi.fn() };
    const { service, stream } = setup({ createLandmarker: () => new Promise((r) => (resolveModel = r)) });
    const starting = service.start();
    await vi.waitFor(() => expect(resolveModel).toBeDefined());
    service.stop();
    resolveModel(late);
    await starting;
    expect(late.close).toHaveBeenCalled();
    expect(stream.tracks[0].readyState).toBe('ended');
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'no-camera'],
    ['OverconstrainedError', 'no-camera'],
    ['NotReadableError', 'in-use'],
  ] as const)('maps a %s from getUserMedia to "%s"', async (name, status) => {
    const { service, statuses } = setup({
      getUserMedia: async () => {
        throw Object.assign(new Error('x'), { name });
      },
    });
    await service.start();
    expect(statuses.at(-1)).toBe(status);
    expect(service.active).toBe(false);
  });

  it('refuses to start on an insecure origin or without mediaDevices', async () => {
    const a = setup({ isSecureContext: false });
    await a.service.start();
    expect(a.statuses).toEqual(['insecure']);
    expect(a.deps.getUserMedia).not.toHaveBeenCalled();
    const b = setup({ hasMediaDevices: false });
    await b.service.start();
    expect(b.statuses).toEqual(['unsupported']);
  });

  it('releases the camera when the model fails to load', async () => {
    const { service, stream, statuses } = setup({
      createLandmarker: async () => {
        throw new Error('model 404');
      },
    });
    await service.start();
    expect(statuses.at(-1)).toBe('error');
    expect(stream.tracks[0].readyState).toBe('ended');
  });

  it('reports a disconnected camera and cleans up', async () => {
    const { service, stream, landmarker, statuses } = setup();
    await service.start();
    stream.tracks[0].end();
    expect(statuses.at(-1)).toBe('in-use');
    expect(landmarker.close).toHaveBeenCalled();
    expect(service.active).toBe(false);
  });

  it('throttles detection to maxFps and skips repeated video frames', async () => {
    const { service, video, landmarker, deps } = setup({ now: (() => {
      let t = 0;
      return () => (t += 10); // 100 Hz callbacks
    })() });
    await service.start();
    for (let i = 0; i < 30; i++) video.frame();
    const calls = landmarker.detectForVideo.mock.calls.length;
    expect(calls).toBeGreaterThan(5);
    expect(calls).toBeLessThan(15);
    void deps;
  });
});

describe('mapCameraError', () => {
  it('gives every failure a status and a readable message', () => {
    for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'SecurityError', 'Weird']) {
      const r = mapCameraError({ name });
      expect(r.message.length).toBeGreaterThan(10);
    }
    expect(mapCameraError(null).status).toBe('error');
    expect(mapCameraError({ name: 'SecurityError' }).status).toBe('insecure');
  });
});
