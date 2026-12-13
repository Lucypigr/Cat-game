import { DURATION_OPTIONS, TUNING } from './config';
import type { SizeSetting, SpeedSetting } from './mouse/types';

export interface Settings {
  durationMin: (typeof DURATION_OPTIONS)[number];
  speed: SpeedSetting;
  size: SizeSetting;
  count: 1 | 2 | 3;
  theme: 'light' | 'dark';
  sound: boolean;
  /** 0..1 */
  volume: number;
}

export const DEFAULT_SETTINGS: Settings = {
  durationMin: 3,
  speed: 'natural',
  size: 'medium',
  count: 1,
  theme: 'light',
  sound: true,
  volume: TUNING.sound.defaultVolume,
};

export const STORAGE_KEY = 'catHunt.settings.v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function oneOf<T>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

/** Validate untrusted stored data field by field; unknown/invalid values fall back to defaults. */
export function sanitize(raw: unknown): Settings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const vol = typeof o.volume === 'number' && Number.isFinite(o.volume) ? Math.min(1, Math.max(0, o.volume)) : d.volume;
  return {
    durationMin: oneOf(o.durationMin, DURATION_OPTIONS, d.durationMin),
    speed: oneOf(o.speed, ['slow', 'natural', 'fast'] as const, d.speed),
    size: oneOf(o.size, ['small', 'medium', 'large'] as const, d.size),
    count: oneOf(o.count, [1, 2, 3] as const, d.count),
    theme: oneOf(o.theme, ['light', 'dark'] as const, d.theme),
    sound: typeof o.sound === 'boolean' ? o.sound : d.sound,
    volume: vol,
  };
}

export function loadSettings(storage: StorageLike | null = safeStorage()): Settings {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    return sanitize(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings, storage: StorageLike | null = safeStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* private mode / quota: settings just won't persist */
  }
}

function safeStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
