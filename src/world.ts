import { MODES, TUNING, sizeSpeedFactor, type ModeKey, type ModeParams } from './config';
import { Mouse, type MouseEnv } from './mouse/mouse';
import { Rng } from './rng';
import type { Cover, GameEvent, SpeedSetting, Vec } from './mouse/types';

export interface WorldOptions {
  seed: number;
  width: number;
  height: number;
  /** Visible body length (tail excluded) as % of the short side. */
  sizePct: number;
  speed: SpeedSetting;
  count: number;
  mode?: ModeKey;
  /** Hiding cloths (default true; the menu preview runs without them). */
  covers?: boolean;
  /** Short side the size % refers to (default: this area). The menu preview uses the game's. */
  refUnit?: number;
}

/** Cover layout as fractions of the play area (top-left origin). */
const COVER_LAYOUT: readonly Vec[] = [
  { x: 0.2, y: 0.8 },
  { x: 0.8, y: 0.22 },
];

/**
 * Pure simulation: mice, covers, capture logic. No DOM, no audio — it only emits events.
 * Advances in fixed steps so behaviour is identical at 30, 60 or 120 Hz.
 */
export class World implements MouseEnv {
  readonly rng: Rng;
  width: number;
  height: number;
  unit = 1;
  bodyLen = 1;
  speedMul = 1;
  steer = 1;
  readonly mode: ModeParams;
  readonly sizePct: number;
  covers: Cover[] = [];
  readonly mice: Mouse[] = [];
  time = 0;
  captures = 0;
  /** New contacts on the play area (paw/finger down), hits and misses. */
  taps = 0;
  /** Simulation time of the first contact, or null. */
  firstTapAt: number | null = null;
  /** Once true, caught mice never respawn. */
  spawningStopped = false;
  readonly events: GameEvent[] = [];
  readonly recentTouches: Vec[] = [];
  private acc = 0;
  private lastSqueak = -Infinity;
  private readonly useCovers: boolean;
  private readonly refUnit: number | undefined;

  constructor(opts: WorldOptions) {
    this.rng = new Rng(opts.seed);
    this.width = opts.width;
    this.height = opts.height;
    const [lo, hi] = TUNING.sizePctRange;
    this.sizePct = Math.min(hi, Math.max(lo, opts.sizePct));
    this.mode = MODES[opts.mode ?? 'natural'];
    this.useCovers = opts.covers ?? true;
    this.refUnit = opts.refUnit;
    this.speedMul = TUNING.speedMultiplier[opts.speed] * this.mode.speedMul * sizeSpeedFactor(this.sizePct);
    this.layout();
    for (let i = 0; i < opts.count; i++) this.addMouse();
  }

  private layout() {
    this.unit = Math.max(1, Math.min(this.width, this.height));
    this.bodyLen = ((this.refUnit ?? this.unit) * this.sizePct) / 100;
    this.steer = Math.min(this.bodyLen, this.unit * TUNING.steerCap);
    if (!this.useCovers) {
      this.covers = [];
      return;
    }
    const r = Math.min(this.bodyLen * TUNING.cover.radius, this.unit * TUNING.cover.maxUnit);
    this.covers = COVER_LAYOUT.map((p, i) => {
      const old = this.covers[i];
      const c = old ?? { x: 0, y: 0, r, shapeSeed: 1000 + i * 77 };
      c.r = r;
      c.x = Math.min(Math.max(p.x * this.width, r * 1.1), this.width - r * 1.1);
      c.y = Math.min(Math.max(p.y * this.height, r * 1.1), this.height - r * 1.1);
      return c;
    });
  }

  private addMouse() {
    const m = new Mouse(this.mice.length, this);
    const L = this.bodyLen;
    // Hiding / sound modes start tucked under a cover (two per cloth at most).
    const free = this.covers.filter((c) => this.coverOccupants(c, m) < TUNING.cover.maxOccupants);
    if (this.mode.startHidden && free.length) {
      m.spawnUnder(free[this.mice.length % free.length], this.rng.range(0.6, 1.6));
      this.mice.push(m);
      return;
    }
    const mg = Math.min(L * 0.5 + this.steer, Math.min(this.width, this.height) / 2);
    // Spread the mice out on start.
    let x = this.width / 2;
    let y = this.height / 2;
    for (let i = 0; i < 20; i++) {
      x = this.rng.range(mg, this.width - mg);
      y = this.rng.range(mg, this.height - mg);
      const clear = this.mice.every((o) => Math.hypot(o.x - x, o.y - y) > L * 2.5);
      if (clear) break;
    }
    m.place(x, y, this.rng.range(0, Math.PI * 2));
    m.alpha = 0;
    m.enter('IDLE');
    this.mice.push(m);
  }

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    const sx = width / this.width;
    const sy = height / this.height;
    const oldCovers = this.covers.map((c) => ({ x: c.x, y: c.y }));
    this.width = width;
    this.height = height;
    this.layout();
    for (const m of this.mice) {
      // Mice under a cover move with it; others keep their relative position.
      const ci = m.cover ? this.covers.indexOf(m.cover) : -1;
      if (ci >= 0 && m.underCover) {
        m.x += this.covers[ci].x - oldCovers[ci].x;
        m.y += this.covers[ci].y - oldCovers[ci].y;
      } else {
        m.x *= sx;
        m.y *= sy;
      }
      const mg = this.bodyLen * 0.45;
      m.x = Math.min(Math.max(m.x, mg), Math.max(mg, width - mg));
      m.y = Math.min(Math.max(m.y, mg), Math.max(mg, height - mg));
      m.resetTail();
    }
  }

  coverOccupants(cover: Cover, except: Mouse): number {
    return this.mice.filter((m) => m !== except && m.cover === cover && m.state !== 'RESPAWN').length;
  }

  canRespawn(): boolean {
    return !this.spawningStopped;
  }

  emit(e: GameEvent) {
    if (e.type === 'squeak') {
      if (this.time - this.lastSqueak < TUNING.sound.globalSqueakGap) return;
      this.lastSqueak = this.time;
    }
    this.events.push(e);
  }

  /** Advance by a real frame delta (clamped; long gaps are dropped, not replayed). */
  update(frameDt: number) {
    const dt = Math.min(Math.max(frameDt, 0), TUNING.maxFrameDelta);
    this.acc += dt;
    const h = TUNING.fixedStep;
    while (this.acc >= h) {
      this.step(h);
      this.acc -= h;
    }
  }

  step(h: number) {
    this.time += h;
    for (const m of this.mice) m.step(h);
    // Remember only the most recent touches.
    while (this.recentTouches.length > 6) this.recentTouches.shift();
  }

  drainEvents(): GameEvent[] {
    return this.events.splice(0, this.events.length);
  }

  /** Hit area: capsule along the body (rump→nose) plus padding. */
  hitTest(m: Mouse, p: Vec): boolean {
    if (!m.catchable) return false;
    const L = this.bodyLen;
    const pad = Math.max(L * TUNING.hit.paddingFraction, TUNING.hit.minPaddingPx);
    const radius = L * 0.21 + pad;
    const cx = Math.cos(m.heading);
    const cy = Math.sin(m.heading);
    const ax = m.x - cx * L * 0.5;
    const ay = m.y - cy * L * 0.5;
    // Project p onto the body axis segment.
    const t = Math.min(L, Math.max(0, (p.x - ax) * cx + (p.y - ay) * cy));
    return Math.hypot(p.x - (ax + cx * t), p.y - (ay + cy * t)) <= radius;
  }

  /**
   * A paw/finger touched down at p. Returns the caught mouse, if any.
   * A mouse can only be caught once: CAUGHT mice are not catchable, so simultaneous
   * touches never double count.
   */
  touch(p: Vec, allowMissReaction = true): Mouse | null {
    this.recentTouches.push({ x: p.x, y: p.y });
    if (allowMissReaction) {
      // A new contact (not a sliding paw): count it.
      this.taps++;
      if (this.firstTapAt === null) this.firstTapAt = this.time;
    }
    let best: Mouse | null = null;
    let bestD = Infinity;
    for (const m of this.mice) {
      if (!this.hitTest(m, p)) continue;
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    if (best && best.catch()) {
      this.captures++;
      return best;
    }
    if (allowMissReaction) {
      for (const m of this.mice) {
        if (m.hidden && m.cover && Math.hypot(m.cover.x - p.x, m.cover.y - p.y) < m.cover.r) m.flushFromCover(p);
        else m.reactToMiss(p);
      }
    }
    return null;
  }

  /** Stop spawning; mice that are caught stay gone. */
  stopSpawning() {
    this.spawningStopped = true;
  }
}
