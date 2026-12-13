/**
 * All tunable gameplay parameters live here.
 * These are STARTING VALUES for playtesting, not research-proven optima (see RESEARCH.md).
 * Distances are in "short side" units (fraction of the shorter screen edge) unless noted.
 */
import type { MouseState } from './mouse/types';

export type Range = readonly [number, number];

export const TUNING = {
  /** Simulation step (seconds). Fixed step keeps motion independent of display refresh rate. */
  fixedStep: 1 / 240,
  /** Largest frame delta fed into the simulation; longer gaps are dropped, never replayed. */
  maxFrameDelta: 0.1,
  /** Largest frame delta counted toward play time (protects against stalls). */
  maxTimerDelta: 0.25,

  /**
   * Body length (nose to rump, tail excluded) as % of the short side of the play area.
   * M01.1 playtest starting values (owners reported 10 % was too small) — not research-proven.
   */
  sizePresets: [
    { key: 'xs', label: '極小', pct: 6 },
    { key: 's', label: '小型', pct: 10 },
    { key: 'm', label: '中型', pct: 15 },
    { key: 'l', label: '大型', pct: 20 },
    { key: 'xl', label: '特大', pct: 28 },
  ],
  defaultSizePct: 20,
  sizePctRange: [5, 35] as Range,
  /**
   * Bigger prey also moves a little faster on screen so it doesn't look sluggish:
   * speed × clamp((pct / referencePct) ^ exponent, min, max).
   */
  sizeSpeed: { referencePct: 10, exponent: 0.35, min: 0.85, max: 1.45 },
  /**
   * Steering distances (wall zones, edge-run offset) use min(bodyLen, unit × steerCap)
   * so very large prey still has room to roam.
   */
  steerCap: 0.12,
  speedMultiplier: { slow: 0.6, natural: 1, fast: 1.45 },

  /** Cruise speeds, short-side units per second, at "natural". */
  speed: { walk: 0.085, scurry: 0.5, edgeRun: 0.4, hide: 0.48, escape: 0.55, turn: 0.03 },
  /** Acceleration / braking, short-side units per second². */
  accel: 2.4,
  brake: 4.5,
  freezeBrake: 9,
  /** Max heading change per second (radians) by state. */
  turnRate: { walk: 3.2, scurry: 4.6, edgeRun: 5.5, hide: 5.5, turn: 5.2, idle: 1.2 },

  /** State durations in seconds. */
  duration: {
    IDLE: [0.3, 2.0],
    WALK: [0.8, 2.4],
    SCURRY: [0.5, 2.5],
    FREEZE: [0.3, 1.4],
    TURN: [0.3, 0.7],
    EDGE_RUN: [0.8, 2.5],
    HIDE: [1.0, 4.0],
    CAUGHT: [1.3, 1.3],
    RESPAWN: [1.0, 3.0],
  } satisfies Record<MouseState, Range>,
  /** Give up travelling to a cover after this long and pick something else. */
  hideTravelTimeout: 3,

  /** Next-state weights (randomised; repeated states are damped). */
  transitions: {
    IDLE: { WALK: 3, SCURRY: 2, TURN: 1.5, EDGE_RUN: 0.8, HIDE: 0.6, IDLE: 0.4 },
    WALK: { IDLE: 2.5, SCURRY: 1.5, FREEZE: 1.5, TURN: 1.2, EDGE_RUN: 0.6, HIDE: 0.5 },
    SCURRY: { FREEZE: 3, IDLE: 1.5, WALK: 1.2, TURN: 1, EDGE_RUN: 1, HIDE: 1 },
    FREEZE: { SCURRY: 2, IDLE: 2, WALK: 1.2, TURN: 1 },
    TURN: { WALK: 2, SCURRY: 2.5, IDLE: 1, EDGE_RUN: 0.5 },
    EDGE_RUN: { FREEZE: 2, IDLE: 1, TURN: 1.5, SCURRY: 1, HIDE: 1 },
    /** Leaving a cover: always move out so the mouse is never stuck half-hidden. */
    HIDE: { WALK: 1.5, SCURRY: 2 },
  } as Record<string, Partial<Record<MouseState, number>>>,
  repeatDamping: 0.35,

  /** Keep this many body lengths away from walls (soft steering zone). */
  wallSoftZone: 1.1,
  /** Edge run follows the wall at this many body lengths. */
  edgeRunOffset: 0.55,

  /** Hit area = body capsule + padding (fraction of body length), never smaller than minPaddingPx. */
  hit: { paddingFraction: 0.28, minPaddingPx: 14 },
  /** Missed swipes nearby may cause a short escape, but the mouse stays catchable. */
  miss: { nearRadius: 2.6, escapeChance: 0.35, freezeChance: 0.3, cooldown: 1.6, escapeDuration: [0.35, 0.8] as Range },

  /** Cover (hiding spots): radius in body lengths, capped as a fraction of the short side. */
  cover: { radius: 0.74, maxUnit: 0.26, maxOccupants: 2 },

  sound: {
    /** Per-mouse squeak gap (seconds of play time). */
    squeakGap: [3.5, 10] as Range,
    squeakChance: 0.7,
    /** Never two squeaks closer than this, across all mice. */
    globalSqueakGap: 1.2,
    maxVoices: 6,
    maxStepsPerSecond: 14,
    defaultVolume: 0.3,
  },

  /** Frame-time EMA (ms) above which rendering quality is lowered. */
  lowPerfFrameMs: 24,
  maxDpr: 2,
  /** Backing-store pixel budget (e.g. a 4K desktop at DPR 2 is scaled down to this). */
  maxCanvasPixels: 4_200_000,
  /** Below this WCAG-style luminance contrast, the mouse gets a contrasting outline. */
  minPreyContrast: 3,
} as const;

export type ModeKey = 'attention' | 'natural' | 'fast' | 'hiding' | 'sound';

/** Per-mode overrides on top of TUNING. All values are playtest starting points. */
export interface ModeParams {
  label: string;
  hint: string;
  /** Multiplies every movement speed. */
  speedMul: number;
  /** Multiplies state durations (pauses = IDLE/FREEZE). */
  durationMul: Partial<Record<MouseState, number>>;
  /** Multiplies transition weights → how often each behaviour appears. */
  weightMul: Partial<Record<MouseState, number>>;
  /** Preferred dart length as fraction of the short side (bigger = more visible displacement). */
  dartReach: number;
  /** Sudden sideways jinks per second while running. */
  jinkRate: number;
  /** Random speed bursts while running (0 = steady). */
  burst: number;
  missEscapeChance: number;
  squeakChance: number;
  squeakGapMul: number;
  respawnMul: number;
  /** HIDE: chance to peek out and retreat before fully emerging. */
  peekChance: number;
  /** Chance that a stop→move is announced by a soft sound first, and how long before moving. */
  soundLeadChance: number;
  soundLead: Range;
  /** Mice start (and respawn) tucked under covers. */
  startHidden: boolean;
}

export const MODES: Record<ModeKey, ModeParams> = {
  attention: {
    label: '注意力',
    hint: '明顯的長距離移動與短暫停頓，偶爾輕聲吱叫。建議搭配大型以上尺寸。',
    speedMul: 1,
    durationMul: { IDLE: 0.6, FREEZE: 0.7, WALK: 0.8 },
    weightMul: { SCURRY: 1.8, HIDE: 0.25, EDGE_RUN: 0.6, WALK: 0.8 },
    dartReach: 0.85,
    jinkRate: 0.15,
    burst: 0.1,
    missEscapeChance: 0.3,
    squeakChance: 0.8,
    squeakGapMul: 0.9,
    respawnMul: 0.7,
    peekChance: 0,
    soundLeadChance: 0,
    soundLead: [0, 0],
    startHidden: false,
  },
  natural: {
    label: '自然',
    hint: '模擬老鼠探索、奔跑、停留與躲藏。',
    speedMul: 1,
    durationMul: {},
    weightMul: {},
    dartReach: 0.6,
    jinkRate: 0.1,
    burst: 0.1,
    missEscapeChance: 0.35,
    squeakChance: 0.7,
    squeakGapMul: 1,
    respawnMul: 1,
    peekChance: 0.25,
    soundLeadChance: 0,
    soundLead: [0, 0],
    startHidden: false,
  },
  fast: {
    label: '快速',
    hint: '隨機加速、急轉與短距離逃跑，仍然可以被抓到。',
    speedMul: 1.3,
    durationMul: { IDLE: 0.55, FREEZE: 0.6, SCURRY: 0.8, WALK: 0.6 },
    weightMul: { SCURRY: 1.7, TURN: 1.5, WALK: 0.6, HIDE: 0.6 },
    dartReach: 0.45,
    jinkRate: 1.1,
    burst: 0.35,
    missEscapeChance: 0.45,
    squeakChance: 0.4,
    squeakGapMul: 1.3,
    respawnMul: 0.8,
    peekChance: 0.1,
    soundLeadChance: 0,
    soundLead: [0, 0],
    startHidden: false,
  },
  hiding: {
    label: '躲藏',
    hint: '沿牆邊活動，常躲到布下、短暫探頭再出現。',
    speedMul: 0.95,
    durationMul: { HIDE: 1.1 },
    weightMul: { EDGE_RUN: 2.4, HIDE: 2.4, SCURRY: 0.8, WALK: 0.7 },
    dartReach: 0.5,
    jinkRate: 0.1,
    burst: 0.1,
    missEscapeChance: 0.35,
    squeakChance: 0.6,
    squeakGapMul: 1,
    respawnMul: 1,
    peekChance: 0.75,
    soundLeadChance: 0,
    soundLead: [0, 0],
    startHidden: true,
  },
  sound: {
    label: '聲音探索',
    hint: '先發出短促、輕柔的沙沙聲或吱聲，停一下再開始移動。需開啟聲音。',
    speedMul: 0.95,
    durationMul: { IDLE: 1.1 },
    weightMul: { HIDE: 1.4 },
    dartReach: 0.55,
    jinkRate: 0.1,
    burst: 0.1,
    missEscapeChance: 0.3,
    squeakChance: 0.75,
    squeakGapMul: 0.9,
    respawnMul: 1,
    peekChance: 0.3,
    soundLeadChance: 0.75,
    soundLead: [0.6, 1.4],
    startHidden: true,
  },
};

export type MouseColor = 'auto' | 'gray' | 'brown' | 'white' | 'dark';
export const MOUSE_COLORS: { key: MouseColor; label: string }[] = [
  { key: 'auto', label: '自動對比' },
  { key: 'gray', label: '灰色' },
  { key: 'brown', label: '棕色' },
  { key: 'white', label: '白色' },
  { key: 'dark', label: '深色' },
];

export function sizeSpeedFactor(pct: number): number {
  const k = TUNING.sizeSpeed;
  return Math.min(k.max, Math.max(k.min, (pct / k.referencePct) ** k.exponent));
}

export const DURATION_OPTIONS = [1, 3, 5, 10, 15] as const;
