import { TUNING } from './config';

/** Counts effective play time only: ticks are fed while playing, never while paused/hidden. */
export class PlayClock {
  elapsed = 0;
  constructor(readonly durationSec: number) {}
  tick(dt: number) {
    if (this.done) return;
    const d = Math.min(Math.max(dt, 0), TUNING.maxTimerDelta);
    this.elapsed = Math.min(this.durationSec, this.elapsed + d);
  }
  get remaining() {
    return Math.max(0, this.durationSec - this.elapsed);
  }
  get done() {
    return this.elapsed >= this.durationSec;
  }
}

export function formatTime(sec: number): string {
  const s = Math.ceil(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
