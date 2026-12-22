/**
 * One Euro filter (Casiez et al., CHI 2012): an adaptive low-pass filter that
 * removes jitter when the hand is still but stays responsive when it moves fast.
 * Vectorised over N channels with preallocated typed arrays — no per-frame allocation.
 */
export interface OneEuroParams {
  /** Cutoff frequency (Hz) at rest. Lower = smoother, more lag. */
  minCutoff: number;
  /** Speed coefficient. Higher = less lag on fast motion. */
  beta: number;
  /** Cutoff for the derivative estimate (Hz). */
  dCutoff: number;
}

export const DEFAULT_ONE_EURO: OneEuroParams = { minCutoff: 1.6, beta: 6, dCutoff: 1.0 };

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuroFilterArray {
  readonly size: number;
  readonly output: Float32Array;
  private readonly prev: Float32Array;
  private readonly dPrev: Float32Array;
  private lastTime = -1;
  private readonly params: OneEuroParams;

  constructor(size: number, params: Partial<OneEuroParams> = {}) {
    this.size = size;
    this.output = new Float32Array(size);
    this.prev = new Float32Array(size);
    this.dPrev = new Float32Array(size);
    this.params = { ...DEFAULT_ONE_EURO, ...params };
  }

  /**
   * Filters `input` (length = size) sampled at `timeSec`; the result is written to
   * and returned as `output`.
   */
  filter(input: ArrayLike<number>, timeSec: number): Float32Array {
    const { minCutoff, beta, dCutoff } = this.params;
    if (this.lastTime < 0 || timeSec <= this.lastTime) {
      // First sample (or clock went backwards): seed the state, no smoothing.
      for (let i = 0; i < this.size; i++) {
        this.prev[i] = input[i];
        this.dPrev[i] = 0;
        this.output[i] = input[i];
      }
      this.lastTime = timeSec;
      return this.output;
    }
    const dt = Math.min(timeSec - this.lastTime, 0.5);
    this.lastTime = timeSec;
    const aD = alpha(dCutoff, dt);
    for (let i = 0; i < this.size; i++) {
      const x = input[i];
      const dx = (x - this.prev[i]) / dt;
      const edx = this.dPrev[i] + aD * (dx - this.dPrev[i]);
      const a = alpha(minCutoff + beta * Math.abs(edx), dt);
      const y = this.prev[i] + a * (x - this.prev[i]);
      this.dPrev[i] = edx;
      this.prev[i] = y;
      this.output[i] = y;
    }
    return this.output;
  }

  reset() {
    this.lastTime = -1;
  }
}
