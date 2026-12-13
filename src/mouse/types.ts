export type MouseState =
  | 'IDLE'
  | 'WALK'
  | 'SCURRY'
  | 'FREEZE'
  | 'TURN'
  | 'EDGE_RUN'
  | 'HIDE'
  | 'CAUGHT'
  | 'RESPAWN';

export const ALL_STATES: readonly MouseState[] = [
  'IDLE',
  'WALK',
  'SCURRY',
  'FREEZE',
  'TURN',
  'EDGE_RUN',
  'HIDE',
  'CAUGHT',
  'RESPAWN',
];

export type SpeedSetting = 'slow' | 'natural' | 'fast';
export type SizeSetting = 'small' | 'medium' | 'large';

export interface Vec {
  x: number;
  y: number;
}

export interface Cover {
  x: number;
  y: number;
  r: number;
  /** Fixed seed for the cloth outline. */
  shapeSeed: number;
}

export type GameEvent =
  | { type: 'squeak'; mouseId: number; x: number }
  | { type: 'step'; mouseId: number; x: number; intensity: number }
  | { type: 'rustle'; mouseId: number; x: number; intensity: number }
  | { type: 'caught'; mouseId: number; x: number };
