import { DURATION_OPTIONS, MODES, MOUSE_COLORS, TUNING, type ModeKey, type MouseColor } from './config';
import type { SpeedSetting } from './mouse/types';

export const TRIAL_OPTIONS = [30, 60, 120, 180] as const;

export interface Settings {
  durationMin: (typeof DURATION_OPTIONS)[number];
  speed: SpeedSetting;
  /** Visible body length (tail excluded) as % of the short side, 5–35. */
  sizePct: number;
  count: 1 | 2 | 3;
  theme: 'light' | 'dark';
  contrast: 'normal' | 'high';
  mouseColor: MouseColor;
  mode: ModeKey;
  sound: boolean;
  /** 0..1 */
  volume: number;
  /** Length of one cat-reaction test trial, seconds. */
  trialSec: (typeof TRIAL_OPTIONS)[number];
}

export const DEFAULT_SETTINGS: Settings = {
  durationMin: 3,
  speed: 'natural',
  sizePct: TUNING.defaultSizePct,
  count: 1,
  theme: 'light',
  contrast: 'normal',
  mouseColor: 'auto',
  mode: 'natural',
  sound: true,
  volume: TUNING.sound.defaultVolume,
  trialSec: 60,
};

export const STORAGE_KEY = 'catHunt.settings.v2';
/** v0.1.0 key: migrated once (its size presets 8–12 % are replaced by the new 20 % default). */
export const LEGACY_KEY = 'catHunt.settings.v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function oneOf<T>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

/** Validate untrusted stored data field by field; unknown/invalid values fall back to defaults. */
export function sanitize(raw: unknown): Settings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const num = (v: unknown, lo: number, hi: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;
  const [lo, hi] = TUNING.sizePctRange;
  return {
    durationMin: oneOf(o.durationMin, DURATION_OPTIONS, d.durationMin),
    speed: oneOf(o.speed, ['slow', 'natural', 'fast'] as const, d.speed),
    sizePct: Math.round(num(o.sizePct, lo, hi, d.sizePct)),
    count: oneOf(o.count, [1, 2, 3] as const, d.count),
    theme: oneOf(o.theme, ['light', 'dark'] as const, d.theme),
    contrast: oneOf(o.contrast, ['normal', 'high'] as const, d.contrast),
    mouseColor: oneOf(o.mouseColor, MOUSE_COLORS.map((c) => c.key), d.mouseColor),
    mode: oneOf(o.mode, Object.keys(MODES) as ModeKey[], d.mode),
    sound: typeof o.sound === 'boolean' ? o.sound : d.sound,
    volume: num(o.volume, 0, 1, d.volume),
    trialSec: oneOf(o.trialSec, TRIAL_OPTIONS, d.trialSec),
  };
}

export function loadSettings(storage: StorageLike | null = safeStorage()): Settings {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (text) return sanitize(JSON.parse(text));
    // Migrate v0.1.0 preferences (duration, speed, count, theme, sound, volume); size → new default.
    const legacy = storage?.getItem(LEGACY_KEY);
    if (legacy) {
      const { size: _drop, ...rest } = JSON.parse(legacy) as Record<string, unknown>;
      return sanitize(rest);
    }
  } catch {
    /* corrupt data → defaults */
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings, storage: StorageLike | null = safeStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* private mode / quota: settings just won't persist */
  }
}

export function safeStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Which preset (if any) a size % corresponds to. */
export function sizePresetOf(pct: number): string {
  return TUNING.sizePresets.find((p) => p.pct === pct)?.key ?? 'custom';
}
