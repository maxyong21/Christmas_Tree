import { AudioManager, type AudioDeps } from '../../src/audio/AudioManager';
import type { AudioPreferences } from '../../src/audio/audioConfig';

/** AudioParam with linear ramps evaluated on the fake context's clock. */
export class FakeParam {
  private base = 0;
  private ramp: { from: number; to: number; t0: number; t1: number } | null = null;
  private last = { v: 0, t: 0 };
  constructor(
    private readonly ctx: FakeContext,
    initial = 0,
  ) {
    this.base = initial;
  }
  get value() {
    const r = this.ramp;
    if (!r) return this.base;
    const k = Math.min(1, Math.max(0, (this.ctx.currentTime - r.t0) / (r.t1 - r.t0)));
    return r.from + (r.to - r.from) * k;
  }
  set value(v: number) {
    this.base = v;
    this.ramp = null;
  }
  cancelScheduledValues() {
    this.ramp = null;
  }
  setValueAtTime(v: number, t: number) {
    this.base = v;
    this.last = { v, t };
  }
  linearRampToValueAtTime(to: number, t1: number) {
    this.ramp = { from: this.last.v, to, t0: this.last.t, t1 };
  }
}

export class FakeNode {
  readonly outputs = new Set<FakeNode>();
  readonly gain: FakeParam;
  readonly pan: FakeParam;
  readonly threshold = { value: 0 };
  readonly knee = { value: 0 };
  readonly ratio = { value: 0 };
  readonly attack = { value: 0 };
  readonly release = { value: 0 };
  fftSize = 0;
  constructor(ctx: FakeContext) {
    this.gain = new FakeParam(ctx, 1);
    this.pan = new FakeParam(ctx, 0);
  }
  connect(n: FakeNode) {
    this.outputs.add(n);
  }
  disconnect() {
    this.outputs.clear();
  }
  getFloatTimeDomainData(a: Float32Array) {
    a.fill(0);
  }
}

export class FakeSource extends FakeNode {
  buffer: { duration: number; url: string } | null = null;
  readonly playbackRate = { value: 1 };
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  offset = 0;
  endsAt = Infinity;
  ended = false;
  constructor(private readonly ctx: FakeContext) {
    super(ctx);
  }
  start(when = 0, offset = 0) {
    this.startedAt = Math.max(when, this.ctx.currentTime);
    this.offset = offset;
    this.endsAt = this.startedAt + this.buffer!.duration - offset;
  }
  stop(when = 0) {
    this.endsAt = Math.min(Math.max(when, this.ctx.currentTime), this.startedAt! + this.buffer!.duration - this.offset);
  }
  /** Gain between this source and the speakers. */
  audible() {
    let g = 1;
    for (let node = [...this.outputs][0]; node; node = [...node.outputs][0]) g *= node.gain.value;
    return this.ended ? 0 : g;
  }
}

export class FakeContext {
  currentTime = 0;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  onstatechange: (() => void) | null = null;
  readonly destination = new FakeNode(this);
  readonly sources: FakeSource[] = [];
  constructor(public allowed = true) {}
  createGain = () => new FakeNode(this);
  createAnalyser = () => new FakeNode(this);
  createDynamicsCompressor = () => new FakeNode(this);
  createStereoPanner = () => new FakeNode(this);
  createBufferSource = () => {
    const s = new FakeSource(this);
    this.sources.push(s);
    return s;
  };
  async decodeAudioData(data: ArrayBuffer) {
    const url = new TextDecoder().decode(data);
    if (url === 'corrupt') throw new Error('EncodingError');
    return { url, duration: url.includes('main') ? 75.5 : url.includes('build') ? 12 : 3 };
  }
  private set(state: typeof this.state) {
    if (this.state === state) return;
    this.state = state;
    this.onstatechange?.();
  }
  resume() {
    if (!this.allowed) return new Promise<void>(() => {}); // Chrome: stays pending while autoplay is blocked
    this.set('running');
    return Promise.resolve();
  }
  suspend() {
    this.set('suspended');
    return Promise.resolve();
  }
  close() {
    this.set('closed');
    return Promise.resolve();
  }
  advance(dt: number) {
    if (this.state !== 'running') return;
    this.currentTime += dt;
    for (const s of this.sources) {
      if (s.startedAt !== null && !s.ended && this.currentTime >= s.endsAt) {
        s.ended = true;
        s.onended?.();
      }
    }
  }
  /** Sources sounding now whose file name contains `name`. */
  playing(name: string) {
    return this.sources.filter((s) => s.startedAt !== null && !s.ended && s.buffer!.url.includes(name));
  }
  started(name: string) {
    return this.sources.filter((s) => s.startedAt !== null && s.buffer!.url.includes(name));
  }
}

export const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

export function makeAudio(options: { allowed?: boolean; noContext?: boolean; missing?: string; corrupt?: string; saved?: Partial<AudioPreferences> } = {}) {
  const contexts: FakeContext[] = [];
  const saves: AudioPreferences[] = [];
  const deps: AudioDeps = {
    createContext: () => {
      if (options.noContext) return null;
      const c = new FakeContext(options.allowed ?? true);
      contexts.push(c);
      return c as unknown as AudioContext;
    },
    fetchFile: async (url) => {
      if (options.missing && url.includes(options.missing)) throw new Error('HTTP 404');
      const text = options.corrupt && url.includes(options.corrupt) ? 'corrupt' : url;
      return new TextEncoder().encode(text).buffer;
    },
    loadPreferences: () => options.saved ?? {},
    savePreferences: (p) => saves.push(p),
    random: () => 0.5,
  };
  const audio = new AudioManager(deps);
  return { audio, contexts, saves, ctx: () => contexts[contexts.length - 1] };
}
