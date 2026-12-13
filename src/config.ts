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

  /** Body length (nose to rump, tail excluded) as fraction of the short side. */
  size: { small: 0.08, medium: 0.1, large: 0.12 },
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

  /** Cover (hiding spots): radius in body lengths. */
  cover: { radius: 0.95, maxOccupants: 2 },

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
} as const;

export const DURATION_OPTIONS = [1, 3, 5, 10, 15] as const;
