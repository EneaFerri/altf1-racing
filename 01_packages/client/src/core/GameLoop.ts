import { FIXED_DT } from '@altf1/shared';

/** Longest frame we simulate; after a freeze (tab switch, breakpoint) we skip time instead of catching up forever. */
export const MAX_FRAME_SECONDS = 0.25;

/** Absorbs floating-point error so N frames of exactly FIXED_DT always produce N ticks. */
const EPSILON = 1e-9;

/** Slack under a frame cap's interval, so a display's frames a hair early are not skipped. */
const FRAME_SLACK_MS = 2;

/**
 * Whether a display frame `sinceLastMs` after the last drawn one is drawn under a cap of `maxFps`
 * (null: every frame). Skipped frames leave the time to the next drawn one: the ticks never change.
 */
export function frameDue(sinceLastMs: number, maxFps: number | null): boolean {
  return maxFps === null || sinceLastMs >= 1000 / maxFps - FRAME_SLACK_MS;
}

export interface LoopCallbacks {
  /** Advance the simulation by one fixed tick. */
  tick(): void;
  /**
   * Draw a frame. `alpha` (0..1) is how far we are between the last two ticks, for interpolation;
   * `frameSeconds` is the real time since the previous frame, for purely visual smoothing (e.g. cameras).
   */
  render(alpha: number, frameSeconds: number): void;
}

/**
 * Fixed-timestep loop: the simulation always ticks at TICK_RATE,
 * while rendering runs at whatever rate the display allows (or the graphics quality's cap).
 */
export class GameLoop {
  private accumulator = 0;
  private lastTimeMs: number | null = null;

  constructor(
    private readonly callbacks: LoopCallbacks,
    private readonly stepSeconds = FIXED_DT,
  ) {}

  /** Feeds one frame of real time into the loop. Returns how many ticks were run. */
  advance(frameSeconds: number): number {
    const clampedSeconds = Math.min(Math.max(frameSeconds, 0), MAX_FRAME_SECONDS);
    this.accumulator += clampedSeconds;

    let ticks = 0;
    while (this.accumulator >= this.stepSeconds - EPSILON) {
      this.callbacks.tick();
      this.accumulator -= this.stepSeconds;
      ticks++;
    }

    const alpha = Math.min(Math.max(this.accumulator / this.stepSeconds, 0), 1);
    this.callbacks.render(alpha, clampedSeconds);
    return ticks;
  }

  /** Runs the loop on the display's frames, drawing at most `maxFps` a second (null: all). */
  start(maxFps: number | null = null): void {
    const onFrame = (timeMs: number): void => {
      requestAnimationFrame(onFrame);
      if (this.lastTimeMs !== null && !frameDue(timeMs - this.lastTimeMs, maxFps)) return;
      const frameSeconds = this.lastTimeMs === null ? 0 : (timeMs - this.lastTimeMs) / 1000;
      this.lastTimeMs = timeMs;
      this.advance(frameSeconds);
    };
    requestAnimationFrame(onFrame);
  }
}
