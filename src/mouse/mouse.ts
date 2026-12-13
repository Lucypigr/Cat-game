import { TUNING, type ModeParams } from '../config';
import type { Rng } from '../rng';
import type { Cover, GameEvent, MouseState, Vec } from './types';

/** What a mouse needs to know about the world it lives in. */
export interface MouseEnv {
  readonly rng: Rng;
  readonly width: number;
  readonly height: number;
  /** Short side in px. */
  readonly unit: number;
  /** Body length in px. */
  readonly bodyLen: number;
  readonly speedMul: number;
  /** Steering length scale: min(bodyLen, unit × steerCap). */
  readonly steer: number;
  /** Active behaviour mode. */
  readonly mode: ModeParams;
  readonly covers: readonly Cover[];
  readonly time: number;
  coverOccupants(cover: Cover, except: Mouse): number;
  /** Recent touch points (for respawning away from paws). */
  readonly recentTouches: readonly Vec[];
  emit(e: GameEvent): void;
  canRespawn(): boolean;
}

export const TAIL_SEGMENTS = 12;

const TAU = Math.PI * 2;
const MOVING: ReadonlySet<MouseState> = new Set(['WALK', 'SCURRY', 'TURN', 'EDGE_RUN', 'HIDE']);

export function angleDiff(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const approach = (v: number, target: number, rate: number) =>
  v < target ? Math.min(target, v + rate) : Math.max(target, v - rate);

export class Mouse {
  x = 0;
  y = 0;
  heading = 0;
  speed = 0;
  angVel = 0;

  state: MouseState = 'IDLE';
  prevState: MouseState = 'IDLE';
  stateTime = 0;
  stateDur = 1;
  /** Count of entries per state (diagnostics / tests). */
  readonly visits: Record<MouseState, number> = {
    IDLE: 0, WALK: 0, SCURRY: 0, FREEZE: 0, TURN: 0, EDGE_RUN: 0, HIDE: 0, CAUGHT: 0, RESPAWN: 0,
  };

  private desiredHeading = 0;
  private targetSpeed = 0;
  private turnRate: number = TUNING.turnRate.idle;
  private dest: Vec | null = null;
  private brake: number = TUNING.brake;

  // HIDE
  cover: Cover | null = null;
  hidden = false;
  /** Drawn beneath the cover cloth. */
  underCover = false;
  private hideTravel = 0;
  /** Sub-phase while in HIDE. */
  hidePhase: 'travel' | 'inside' | 'peekOut' | 'peekHold' | 'peekBack' = 'travel';
  private peeks = 0;
  private leadDone = false;
  /** Sound-led start: the move that follows a short announced pause. */
  private pendingMove: MouseState | null = null;

  // EDGE_RUN
  private wall = 0; // 0 left, 1 top, 2 right, 3 bottom
  private edgeDir = 1;

  // Animation
  gait = 0;
  headYaw = 0;
  private headYawTarget = 0;
  private nextLook = 0;
  sniff = 0;
  sniffAmt = 0;
  earTwitch = 0;
  private nextEarTwitch = 1;
  bend = 0;
  caughtT = 0;
  alpha = 1;
  readonly tail: Vec[] = [];

  // Wander noise (deterministic in time, per mouse)
  private readonly wf: number[];
  private readonly wp: number[];

  nextSqueakAt: number;
  escapeCooldownUntil = 0;
  lastCaughtAt: Vec | null = null;

  constructor(
    readonly id: number,
    private env: MouseEnv,
  ) {
    const r = env.rng;
    this.wf = [r.range(0.13, 0.31), r.range(0.37, 0.71), r.range(0.9, 1.5)];
    this.wp = [r.range(0, TAU), r.range(0, TAU), r.range(0, TAU)];
    this.nextSqueakAt = env.time + r.range(...TUNING.sound.squeakGap) * 0.5 * env.mode.squeakGapMul;
    for (let i = 0; i <= TAIL_SEGMENTS; i++) this.tail.push({ x: 0, y: 0 });
  }

  setEnv(env: MouseEnv) {
    this.env = env;
  }

  get visible(): boolean {
    return this.state !== 'RESPAWN';
  }
  get catchable(): boolean {
    return this.state !== 'RESPAWN' && this.state !== 'CAUGHT' && !this.hidden;
  }
  /** Speed as a fraction of the (natural) scurry speed, 0..~1.5 (direction ignored). */
  get speedNorm(): number {
    return Math.abs(this.speed) / (TUNING.speed.scurry * this.env.unit);
  }

  private dur(state: MouseState): number {
    const [a, b] = TUNING.duration[state];
    const m = this.env.mode;
    const k = (m.durationMul[state] ?? 1) * (state === 'RESPAWN' ? m.respawnMul : 1);
    return this.env.rng.range(a, b) * k;
  }

  place(x: number, y: number, heading: number) {
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.desiredHeading = heading;
    this.speed = 0;
    this.angVel = 0;
    this.resetTail();
  }

  resetTail() {
    const L = this.env.bodyLen;
    const seg = this.tailSegLen();
    const bx = this.x - Math.cos(this.heading) * L * 0.5;
    const by = this.y - Math.sin(this.heading) * L * 0.5;
    for (let i = 0; i <= TAIL_SEGMENTS; i++) {
      this.tail[i].x = bx - Math.cos(this.heading) * seg * i;
      this.tail[i].y = by - Math.sin(this.heading) * seg * i;
    }
  }

  private tailSegLen() {
    return (this.env.bodyLen * 0.95) / TAIL_SEGMENTS;
  }

  private wander(t: number, amp: number): number {
    const [a, b, c] = this.wf;
    const [p, q, s] = this.wp;
    return amp * (0.55 * Math.sin(t * a * TAU + p) + 0.3 * Math.sin(t * b * TAU + q) + 0.15 * Math.sin(t * c * TAU + s));
  }

  // ───────────────────────── state machine ─────────────────────────

  enter(state: MouseState, opts: { dur?: number; away?: Vec } = {}) {
    const env = this.env;
    const r = env.rng;
    const u = env.unit * env.speedMul;
    if (state !== this.state) this.prevState = this.state;
    this.state = state;
    this.stateTime = 0;
    this.stateDur = opts.dur ?? this.dur(state);
    this.visits[state]++;
    this.dest = null;
    this.pendingMove = null;
    this.brake = TUNING.brake;

    switch (state) {
      case 'IDLE':
        this.targetSpeed = 0;
        this.turnRate = TUNING.turnRate.idle;
        this.desiredHeading = this.heading;
        break;
      case 'WALK':
        this.targetSpeed = TUNING.speed.walk * u * r.range(0.7, 1.25);
        this.turnRate = TUNING.turnRate.walk;
        this.desiredHeading = this.heading + r.range(-0.9, 0.9);
        break;
      case 'SCURRY': {
        this.turnRate = TUNING.turnRate.scurry;
        if (opts.away) {
          this.targetSpeed = TUNING.speed.escape * u * r.range(0.9, 1.1);
          this.desiredHeading = Math.atan2(this.y - opts.away.y, this.x - opts.away.x) + r.range(-0.6, 0.6);
        } else {
          this.targetSpeed = TUNING.speed.scurry * u * r.range(0.8, 1.15);
          this.dest = this.pickDestination();
          this.desiredHeading = Math.atan2(this.dest.y - this.y, this.dest.x - this.x);
        }
        break;
      }
      case 'FREEZE':
        this.targetSpeed = 0;
        this.brake = TUNING.freezeBrake;
        this.turnRate = 0;
        break;
      case 'TURN': {
        this.targetSpeed = TUNING.speed.turn * u;
        this.turnRate = TUNING.turnRate.turn;
        const inward = Math.atan2(env.height / 2 - this.y, env.width / 2 - this.x);
        const side = Math.sign(angleDiff(inward, this.heading)) || (r.chance(0.5) ? 1 : -1);
        const s = r.chance(0.8) ? side : -side;
        this.desiredHeading = this.heading + s * r.range(0.9, 2.5);
        break;
      }
      case 'EDGE_RUN': {
        this.targetSpeed = TUNING.speed.edgeRun * u * r.range(0.85, 1.15);
        this.turnRate = TUNING.turnRate.edgeRun;
        const d = [this.x, this.y, env.width - this.x, env.height - this.y];
        this.wall = d.indexOf(Math.min(...d));
        const t = this.wallTangent(this.wall);
        this.edgeDir = Math.cos(this.heading) * t.x + Math.sin(this.heading) * t.y >= 0 ? 1 : -1;
        break;
      }
      case 'HIDE': {
        const cover = this.pickCover();
        if (!cover) {
          // No free hiding spot: freeze instead (still a natural prey response).
          this.visits.HIDE--;
          this.enter('FREEZE');
          return;
        }
        this.cover = cover;
        this.hidden = false;
        this.hideTravel = 0;
        this.hidePhase = 'travel';
        this.peeks = 0;
        this.targetSpeed = TUNING.speed.hide * u * r.range(0.9, 1.1);
        this.turnRate = TUNING.turnRate.hide;
        this.stateDur = Infinity; // the hiding timer starts once inside
        break;
      }
      case 'CAUGHT':
        this.targetSpeed = 0;
        this.speed = 0;
        this.angVel = 0;
        this.caughtT = 0;
        this.hidden = false;
        this.lastCaughtAt = { x: this.x, y: this.y };
        break;
      case 'RESPAWN':
        this.alpha = 0;
        this.cover = null;
        this.underCover = false;
        this.hidden = false;
        break;
    }
  }

  private chooseNext(): MouseState {
    const env = this.env;
    const weights = { ...TUNING.transitions[this.state] };
    for (const k of Object.keys(weights) as MouseState[]) {
      weights[k] = (weights[k] ?? 0) * (env.mode.weightMul[k] ?? 1);
      if (k === this.state || k === this.prevState) weights[k] = (weights[k] ?? 0) * TUNING.repeatDamping;
    }
    const nearWall = Math.min(this.x, this.y, env.width - this.x, env.height - this.y) < env.bodyLen * 0.5 + env.steer;
    if (nearWall) {
      if (weights.EDGE_RUN !== undefined) weights.EDGE_RUN *= 1.8;
      if (weights.TURN !== undefined) weights.TURN *= 1.5;
    }
    if (weights.HIDE !== undefined && !this.pickCover()) weights.HIDE = 0;
    return env.rng.weighted(weights);
  }

  private pickDestination(): Vec {
    const env = this.env;
    const r = env.rng;
    const m = Math.min(env.bodyLen * 0.5 + env.steer * 0.7, Math.min(env.width, env.height) / 2);
    const reach = env.unit * env.mode.dartReach;
    let best: Vec = { x: env.width / 2, y: env.height / 2 };
    let bestScore = -Infinity;
    for (let i = 0; i < 6; i++) {
      const p = { x: r.range(m, Math.max(m, env.width - m)), y: r.range(m, Math.max(m, env.height - m)) };
      const dist = Math.hypot(p.x - this.x, p.y - this.y);
      const ang = Math.abs(angleDiff(Math.atan2(p.y - this.y, p.x - this.x), this.heading));
      // Prefer medium-long darts that don't require a full reversal.
      const score = Math.min(dist, reach) - ang * env.unit * 0.12 + r.range(0, env.unit * 0.15);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  private pickCover(): Cover | null {
    let best: Cover | null = null;
    let bestD = Infinity;
    for (const c of this.env.covers) {
      if (this.env.coverOccupants(c, this) >= TUNING.cover.maxOccupants) continue;
      const d = Math.hypot(c.x - this.x, c.y - this.y) * this.env.rng.range(0.8, 1.2);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private wallTangent(w: number): Vec {
    return w === 0 || w === 2 ? { x: 0, y: 1 } : { x: 1, y: 0 };
  }

  // ───────────────────────── reactions ─────────────────────────

  /** A paw landed near but missed. Returns true if the mouse reacted. */
  reactToMiss(p: Vec): boolean {
    const env = this.env;
    if (!this.catchable || env.time < this.escapeCooldownUntil) return false;
    if (this.state === 'CAUGHT') return false;
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    if (d > env.bodyLen * 0.5 + TUNING.miss.nearRadius * env.steer) return false;
    this.escapeCooldownUntil = env.time + TUNING.miss.cooldown;
    const roll = env.rng.next();
    const escape = env.mode.missEscapeChance;
    if (roll < escape) {
      this.leaveCover();
      this.enter('SCURRY', { away: p, dur: env.rng.range(...TUNING.miss.escapeDuration) });
      env.emit({ type: 'rustle', mouseId: this.id, x: this.x, intensity: 0.5 });
      return true;
    }
    if (roll < escape + TUNING.miss.freezeChance && this.state !== 'FREEZE') {
      this.enter('FREEZE');
      return true;
    }
    return false;
  }

  /** A paw landed on the cover this mouse hides under: it bolts out. */
  flushFromCover(p: Vec) {
    if (!this.hidden || !this.cover) return;
    this.hidden = false;
    this.heading = Math.atan2(this.y - p.y, this.x - p.x) + this.env.rng.range(-0.5, 0.5);
    this.enter('SCURRY', { away: p, dur: this.env.rng.range(0.5, 1.0) });
    this.env.emit({ type: 'rustle', mouseId: this.id, x: this.x, intensity: 0.8 });
  }

  catch(): boolean {
    if (!this.catchable) return false;
    this.leaveCover();
    this.enter('CAUGHT');
    this.env.emit({ type: 'caught', mouseId: this.id, x: this.x });
    return true;
  }

  private leaveCover() {
    this.hidden = false;
    if (this.state === 'HIDE') this.hidePhase = 'travel';
  }

  // ───────────────────────── simulation step ─────────────────────────

  step(dt: number) {
    const env = this.env;
    this.stateTime += dt;

    switch (this.state) {
      case 'CAUGHT':
        this.caughtT += dt;
        this.alpha = this.caughtT < 0.85 ? 1 : Math.max(0, 1 - (this.caughtT - 0.85) / 0.45);
        if (this.stateTime >= this.stateDur) this.enter('RESPAWN');
        this.animate(dt);
        return;
      case 'RESPAWN':
        if (this.stateTime >= this.stateDur && env.canRespawn()) this.respawn();
        return;
      case 'HIDE':
        this.stepHide(dt);
        break;
      default:
        if (this.stateTime >= this.stateDur || this.stateComplete()) this.advance();
    }

    if (this.state === 'WALK') {
      this.desiredHeading += this.wander(env.time, 1.6) * dt;
      this.targetSpeed = Math.max(0, this.targetSpeed * (1 + this.wander(env.time * 1.7 + 3, 0.6) * dt));
    } else if (this.state === 'SCURRY') {
      if (this.dest) this.desiredHeading = Math.atan2(this.dest.y - this.y, this.dest.x - this.x) + this.wander(env.time * 2, 0.25);
      // Fast mode: sudden jinks and speed bursts (dt-scaled probability → frame-rate independent).
      const m = env.mode;
      if (m.jinkRate > 0 && env.rng.chance(m.jinkRate * dt)) {
        this.desiredHeading += (env.rng.chance(0.5) ? 1 : -1) * env.rng.range(0.5, 1.1);
        if (this.dest) this.dest = this.pickDestination();
      }
      if (m.burst > 0 && env.rng.chance(1.2 * dt)) {
        this.targetSpeed = TUNING.speed.scurry * env.unit * env.speedMul * env.rng.range(1 - m.burst * 0.4, 1 + m.burst);
      }
    } else if (this.state === 'EDGE_RUN') {
      this.steerEdge();
    }

    let desired = this.desiredHeading;
    if (MOVING.has(this.state) && !(this.state === 'HIDE' && this.underCover)) {
      desired = this.avoidWalls(desired);
    }

    // Heading
    const diff = angleDiff(desired, this.heading);
    const targetAng = clamp(diff * 7, -this.turnRate, this.turnRate);
    this.angVel += (targetAng - this.angVel) * (1 - Math.exp(-dt * 14));
    this.heading += this.angVel * dt;

    // Speed (slow down for sharp turns, like a real animal)
    const turnPenalty = 1 - Math.min(0.6, Math.abs(diff) / Math.PI);
    const ts = this.targetSpeed * (this.state === 'TURN' ? 1 : turnPenalty);
    const rate = (ts > this.speed ? TUNING.accel : this.brake) * env.unit * env.speedMul * dt;
    this.speed = approach(this.speed, ts, rate);

    this.x += Math.cos(this.heading) * this.speed * dt;
    this.y += Math.sin(this.heading) * this.speed * dt;
    this.keepInside();
    this.updateCoverFlag();

    if (this.state === 'TURN' && Math.abs(angleDiff(this.desiredHeading, this.heading)) < 0.12 && this.stateTime > 0.2) {
      this.stateDur = Math.min(this.stateDur, this.stateTime);
    }

    this.animate(dt);
    this.maybeSqueak();
  }

  /** Timer ran out: pick the next behaviour (sound mode may announce a move first). */
  private advance() {
    const env = this.env;
    if (this.pendingMove) {
      const next = this.pendingMove;
      this.enter(next);
      return;
    }
    const next = this.chooseNext();
    const m = env.mode;
    if (
      m.soundLeadChance > 0 &&
      (this.state === 'IDLE' || this.state === 'FREEZE') &&
      MOVING.has(next) &&
      env.rng.chance(m.soundLeadChance)
    ) {
      this.announce();
      this.enter('IDLE', { dur: env.rng.range(...m.soundLead) });
      this.pendingMove = next;
      return;
    }
    this.enter(next);
  }

  /** A soft cue before moving: rustle, sometimes a short squeak. */
  private announce() {
    const env = this.env;
    env.emit({ type: 'rustle', mouseId: this.id, x: this.x, intensity: 0.3 });
    if (env.rng.chance(0.35)) env.emit({ type: 'squeak', mouseId: this.id, x: this.x });
  }

  private stateComplete(): boolean {
    if (this.state === 'SCURRY' && this.dest) {
      return Math.hypot(this.dest.x - this.x, this.dest.y - this.y) < this.env.bodyLen * 0.6;
    }
    return false;
  }

  private stepHide(dt: number) {
    const env = this.env;
    const c = this.cover;
    if (!c) {
      this.enter(this.chooseNext());
      return;
    }
    const d = Math.hypot(c.x - this.x, c.y - this.y);
    const L = env.bodyLen;
    const walk = TUNING.speed.walk * env.unit * env.speedMul;
    switch (this.hidePhase) {
      case 'travel': {
        this.hideTravel += dt;
        this.desiredHeading = Math.atan2(c.y - this.y, c.x - this.x);
        if (!this.underCover && d < c.r + L * 0.7) {
          this.underCover = true;
          env.emit({ type: 'rustle', mouseId: this.id, x: this.x, intensity: 0.6 });
        }
        // Ease off as it slides under the cloth.
        if (d < c.r) this.targetSpeed = Math.max(walk, (d / c.r) * TUNING.speed.hide * env.unit * env.speedMul);
        if (d < c.r * 0.22) this.tuckIn(this.dur('HIDE'));
        else if (this.hideTravel > TUNING.hideTravelTimeout) {
          this.cover = null;
          this.underCover = false;
          this.enter('TURN');
        }
        return;
      }
      case 'inside': {
        // Hidden: only the tail tip (and maybe whiskers) peek out from under the cover.
        this.desiredHeading = this.heading;
        if (this.stateTime < this.stateDur) return;
        const m = env.mode;
        // Sound mode: a rustle under the cloth, then a short wait before coming out.
        if (!this.leadDone && m.soundLeadChance > 0 && env.rng.chance(m.soundLeadChance)) {
          this.leadDone = true;
          this.announce();
          this.stateTime = 0;
          this.stateDur = env.rng.range(...m.soundLead);
          return;
        }
        const away = this.awayFromTouches();
        this.heading = away ?? this.heading + Math.PI + env.rng.range(-1.2, 1.2);
        this.desiredHeading = this.heading;
        this.hidden = false;
        if (this.peeks < 2 && env.rng.chance(m.peekChance)) {
          // Peek: poke the head out, look around, back in.
          this.peeks++;
          this.hidePhase = 'peekOut';
          this.targetSpeed = walk * 0.8;
          this.stateTime = 0;
          return;
        }
        env.emit({ type: 'rustle', mouseId: this.id, x: this.x, intensity: 0.45 });
        this.enter(env.rng.weighted(TUNING.transitions.HIDE));
        // Keep going until the body has cleared the cloth.
        const clear = c.r + L * 0.9;
        if (this.targetSpeed > 0) this.stateDur = Math.max(this.stateDur, clear / this.targetSpeed + 0.3);
        return;
      }
      case 'peekOut':
        this.desiredHeading = this.heading;
        if (d >= Math.max(0, c.r - L * 0.12) || this.stateTime > 2.5) {
          this.hidePhase = 'peekHold';
          this.targetSpeed = 0;
          this.stateTime = 0;
          this.stateDur = env.rng.range(0.5, 1.4);
          env.emit({ type: 'rustle', mouseId: this.id, x: this.x, intensity: 0.25 });
        }
        return;
      case 'peekHold':
        this.desiredHeading = this.heading;
        if (this.stateTime >= this.stateDur) {
          this.hidePhase = 'peekBack';
          this.targetSpeed = -walk * 0.9; // back up under the cloth
          this.stateTime = 0;
        }
        return;
      case 'peekBack':
        this.desiredHeading = this.heading;
        if (d < c.r * 0.25 || this.stateTime > 2.5) this.tuckIn(env.rng.range(0.5, 1.5));
        return;
    }
  }

  private tuckIn(hold: number) {
    this.hidden = true;
    this.hidePhase = 'inside';
    this.leadDone = false;
    this.speed = 0;
    this.targetSpeed = 0;
    this.angVel = 0;
    this.stateTime = 0;
    this.stateDur = hold;
  }

  private awayFromTouches(): number | null {
    const t = this.env.recentTouches;
    if (!t.length) return null;
    const last = t[t.length - 1];
    return Math.atan2(this.y - last.y, this.x - last.x) + this.env.rng.range(-0.8, 0.8);
  }

  /** Bend the desired heading away from nearby walls (soft, no mechanical bounce). */
  private avoidWalls(desired: number): number {
    const env = this.env;
    const L = env.bodyLen;
    const zone = L * 0.5 + env.steer * (TUNING.wallSoftZone + 0.5);
    let vx = Math.cos(desired);
    let vy = Math.sin(desired);
    const push = (dist: number, nx: number, ny: number) => {
      if (dist < zone) {
        const k = ((zone - dist) / zone) ** 2 * 2.4;
        vx += nx * k;
        vy += ny * k;
      }
    };
    if (this.state !== 'EDGE_RUN') {
      push(this.x, 1, 0);
      push(env.width - this.x, -1, 0);
      push(this.y, 0, 1);
      push(env.height - this.y, 0, -1);
    }
    // Heading straight into a wall at close range: make a natural turn instead.
    const minD = Math.min(this.x, this.y, env.width - this.x, env.height - this.y);
    if ((this.state === 'WALK' || this.state === 'SCURRY') && minD < L * 0.5 + env.steer * 0.3) {
      const inward = Math.atan2(env.height / 2 - this.y, env.width / 2 - this.x);
      if (Math.abs(angleDiff(inward, this.heading)) > Math.PI * 0.6) {
        this.enter(env.rng.chance(0.55) ? 'EDGE_RUN' : 'TURN');
      }
    }
    return Math.atan2(vy, vx);
  }

  private steerEdge() {
    const env = this.env;
    const L = env.bodyLen;
    const off = L * 0.5 + env.steer * (TUNING.edgeRunOffset - 0.2);
    const W = env.width;
    const H = env.height;
    // Corner ahead? Switch to the next wall.
    const t = this.wallTangent(this.wall);
    const tx = t.x * this.edgeDir;
    const ty = t.y * this.edgeDir;
    const ahead = tx > 0 ? W - this.x : tx < 0 ? this.x : ty > 0 ? H - this.y : this.y;
    if (ahead < off + L * 0.5 + env.steer * 0.5) {
      const next = tx > 0 ? 2 : tx < 0 ? 0 : ty > 0 ? 3 : 1;
      // On the new wall, run away from the old one (left/top walls → +, right/bottom → −).
      const old = this.wall;
      this.wall = next;
      this.edgeDir = old === 0 || old === 1 ? 1 : -1;
    }
    const nt = this.wallTangent(this.wall);
    const dist = [this.x, this.y, W - this.x, H - this.y][this.wall];
    const inward = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }][this.wall];
    const corr = clamp((dist - off) / env.steer, -1.5, 1.5) * -0.9;
    const vx = nt.x * this.edgeDir + inward.x * corr;
    const vy = nt.y * this.edgeDir + inward.y * corr;
    this.desiredHeading = Math.atan2(vy, vx);
  }

  /** Once the whole body is clear of the cloth, draw the mouse on top again. */
  private updateCoverFlag() {
    const c = this.cover;
    if (!c || this.hidden) return;
    if (this.state === 'HIDE') return; // travelling in, inside or peeking
    if (Math.hypot(c.x - this.x, c.y - this.y) > c.r + this.env.bodyLen * 0.75) {
      this.underCover = false;
      this.cover = null;
    }
  }

  private keepInside() {
    const env = this.env;
    const m = env.bodyLen * 0.45;
    const nx = clamp(this.x, m, Math.max(m, env.width - m));
    const ny = clamp(this.y, m, Math.max(m, env.height - m));
    if (nx !== this.x || ny !== this.y) {
      this.x = nx;
      this.y = ny;
      this.speed *= 0.6;
    }
  }

  private respawn() {
    const env = this.env;
    const r = env.rng;
    const L = env.bodyLen;
    const touches = env.recentTouches;
    const farFromPaws = (x: number, y: number) =>
      touches.every((t) => Math.hypot(t.x - x, t.y - y) > L * 3) &&
      (!this.lastCaughtAt || Math.hypot(this.lastCaughtAt.x - x, this.lastCaughtAt.y - y) > L * 2.5);

    let covers = env.covers.filter((c) => env.coverOccupants(c, this) < TUNING.cover.maxOccupants && farFromPaws(c.x, c.y));
    if (!covers.length && env.mode.startHidden) covers = env.covers.filter((c) => env.coverOccupants(c, this) < TUNING.cover.maxOccupants);
    if (covers.length && (env.mode.startHidden || r.chance(0.6))) {
      this.spawnUnder(r.pick(covers), r.range(0.4, 1.2));
      return;
    }
    // Enter from near an edge, heading inward.
    const m = Math.min(L * 0.9, Math.min(env.width, env.height) / 2);
    let x = 0;
    let y = 0;
    for (let i = 0; i < 10; i++) {
      const side = r.pick([0, 1, 2, 3]);
      x = side === 0 ? m : side === 2 ? env.width - m : r.range(m, env.width - m);
      y = side === 1 ? m : side === 3 ? env.height - m : r.range(m, env.height - m);
      if (farFromPaws(x, y)) break;
    }
    const inward = Math.atan2(env.height / 2 - y, env.width / 2 - x) + r.range(-0.6, 0.6);
    this.place(x, y, inward);
    this.alpha = 0;
    this.enter(r.chance(0.5) ? 'WALK' : 'IDLE');
  }

  /** Appear already tucked under a cover, then come out after `hold` seconds. */
  spawnUnder(c: Cover, hold: number) {
    this.place(c.x, c.y, this.env.rng.range(0, TAU));
    this.alpha = 1;
    this.prevState = this.state;
    this.state = 'HIDE';
    this.visits.HIDE++;
    this.pendingMove = null;
    this.cover = c;
    this.underCover = true;
    this.peeks = 0;
    this.tuckIn(hold);
  }

  private animate(dt: number) {
    const env = this.env;
    const r = env.rng;
    const L = env.bodyLen;
    if (this.state !== 'CAUGHT' && this.state !== 'RESPAWN') this.alpha = Math.min(1, this.alpha + dt * 4);

    // Body bend follows turning.
    const bendTarget = clamp(this.angVel * 0.16, -0.45, 0.45);
    this.bend += (bendTarget - this.bend) * (1 - Math.exp(-dt * 10));

    // Gait + footfall sounds
    const sn = this.speedNorm;
    if (Math.abs(this.speed) > 0.5) {
      const stride = L * (0.55 + 0.6 * Math.min(1, sn));
      const before = this.gait;
      this.gait += (Math.abs(this.speed) * dt) / stride;
      if (Math.floor(before * 2) !== Math.floor(this.gait * 2) && !this.hidden) {
        const intensity = Math.min(1, sn);
        if (intensity > 0.12) env.emit({ type: 'step', mouseId: this.id, x: this.x, intensity });
      }
    }

    // Head: looks around when still, leans into turns when moving.
    const still = this.state === 'IDLE' || (this.state === 'HIDE' && (this.hidden || this.hidePhase === 'peekHold'));
    if (still) {
      if (env.time >= this.nextLook) {
        this.headYawTarget = r.range(-0.55, 0.55);
        this.nextLook = env.time + r.range(0.35, 1.3);
      }
    } else if (this.state === 'FREEZE' || this.state === 'CAUGHT') {
      // hold
    } else {
      this.headYawTarget = clamp(this.angVel * 0.12, -0.4, 0.4);
    }
    this.headYaw += (this.headYawTarget - this.headYaw) * (1 - Math.exp(-dt * (still ? 7 : 10)));

    // Nose: sniffing (fast when still and curious, none while frozen).
    const sniffTarget = this.state === 'FREEZE' || this.state === 'CAUGHT' ? 0 : still ? 1 : this.state === 'WALK' ? 0.6 : 0.15;
    this.sniffAmt += (sniffTarget - this.sniffAmt) * (1 - Math.exp(-dt * 6));
    this.sniff += dt * TAU * (still ? 7.5 : 5);

    // Ears twitch now and then.
    this.earTwitch = Math.max(0, this.earTwitch - dt * 6);
    if (env.time >= this.nextEarTwitch && this.state !== 'CAUGHT') {
      this.earTwitch = 1;
      this.nextEarTwitch = env.time + r.range(0.8, 4);
    }

    this.stepTail(dt);
  }

  private stepTail(dt: number) {
    const L = this.env.bodyLen;
    const seg = this.tailSegLen();
    const t = this.tail;
    const cx = Math.cos(this.heading);
    const cy = Math.sin(this.heading);
    t[0].x = this.x - cx * L * 0.5;
    t[0].y = this.y - cy * L * 0.5;
    const relax = 1 - Math.exp(-dt * (Math.abs(this.speed) > 1 ? 2.5 : 1.2));
    for (let i = 1; i < t.length; i++) {
      // Each segment drifts toward continuing the previous one (gentle stiffness)…
      let dx: number;
      let dy: number;
      if (i === 1) {
        dx = -cx;
        dy = -cy;
      } else {
        dx = t[i - 1].x - t[i - 2].x;
        dy = t[i - 1].y - t[i - 2].y;
        const n = Math.hypot(dx, dy) || 1;
        dx /= n;
        dy /= n;
        // blend with body axis so the tail doesn't curl into a spiral
        dx = dx * 0.8 - cx * 0.2;
        dy = dy * 0.8 - cy * 0.2;
      }
      const sx = t[i - 1].x + dx * seg;
      const sy = t[i - 1].y + dy * seg;
      t[i].x += (sx - t[i].x) * relax;
      t[i].y += (sy - t[i].y) * relax;
      // …and is dragged along at fixed length.
      const ex = t[i].x - t[i - 1].x;
      const ey = t[i].y - t[i - 1].y;
      const d = Math.hypot(ex, ey) || 1;
      t[i].x = t[i - 1].x + (ex / d) * seg;
      t[i].y = t[i - 1].y + (ey / d) * seg;
    }
  }

  private maybeSqueak() {
    const env = this.env;
    if (env.time < this.nextSqueakAt) return;
    this.nextSqueakAt = env.time + env.rng.range(...TUNING.sound.squeakGap) * env.mode.squeakGapMul;
    const calm = this.state === 'IDLE' || this.state === 'WALK' || (this.state === 'HIDE' && (this.hidden || this.hidePhase === 'peekHold'));
    if (calm && env.rng.chance(env.mode.squeakChance)) {
      env.emit({ type: 'squeak', mouseId: this.id, x: this.x });
    }
  }
}
