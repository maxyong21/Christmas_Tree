/**
 * Rolling FPS meter. Measures over a fixed window so a single slow frame
 * never produces a misleading reading.
 */
export class FpsMeter {
  private frames = 0;
  private elapsed = 0;
  private readonly samples: number[] = [];

  constructor(
    private readonly windowSeconds = 1,
    private readonly history = 10,
  ) {}

  /** Returns a new FPS reading when a window completes, otherwise null. */
  tick(dt: number): number | null {
    this.frames++;
    this.elapsed += dt;
    if (this.elapsed < this.windowSeconds) return null;
    const fps = this.frames / this.elapsed;
    this.frames = 0;
    this.elapsed = 0;
    this.samples.push(fps);
    if (this.samples.length > this.history) this.samples.shift();
    return fps;
  }

  /** Average over the stored history (a stable multi-second measurement). */
  average(): number {
    if (!this.samples.length) return 0;
    return this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
  }
}
