import type { Settings } from './settings';
import { safeStorage } from './settings';

/**
 * Cat reaction test log. Stored only in this browser (LocalStorage); no camera, no account.
 * Numbers are what the device measured; the rating is the owner's own observation.
 */
export type Rating = 'no-notice' | 'watched' | 'tracked' | 'hunted' | 'disliked';

export const RATINGS: { key: Rating; label: string }[] = [
  { key: 'no-notice', label: '沒有注意' },
  { key: 'watched', label: '有注意，但沒有拍擊' },
  { key: 'tracked', label: '主動追蹤' },
  { key: 'hunted', label: '主動捕獵' },
  { key: 'disliked', label: '不喜歡或感到不適' },
];

export interface TrialStats {
  /** Effective play seconds. */
  elapsed: number;
  /** New contacts on the play area (includes any owner touches). */
  taps: number;
  captures: number;
  /** Play seconds until the first contact; null = no contact recorded. */
  firstTapSec: number | null;
}

export interface TrialRecord extends TrialStats {
  id: string;
  at: string;
  rating: Rating;
  note: string;
  settings: Pick<Settings, 'sizePct' | 'speed' | 'mode' | 'theme' | 'contrast' | 'mouseColor' | 'count' | 'sound' | 'volume' | 'trialSec'>;
}

export const TRIALS_KEY = 'catHunt.trials.v1';
const MAX_RECORDS = 300;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function loadTrials(storage: StorageLike | null = safeStorage()): TrialRecord[] {
  try {
    const v = JSON.parse(storage?.getItem(TRIALS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((r) => r && typeof r === 'object' && typeof r.rating === 'string') : [];
  } catch {
    return [];
  }
}

export function saveTrial(rec: TrialRecord, storage: StorageLike | null = safeStorage()): TrialRecord[] {
  const all = [rec, ...loadTrials(storage)].slice(0, MAX_RECORDS);
  try {
    storage?.setItem(TRIALS_KEY, JSON.stringify(all));
  } catch {
    /* quota */
  }
  return all;
}

export function clearTrials(storage: StorageLike | null = safeStorage()) {
  try {
    storage?.setItem(TRIALS_KEY, '[]');
  } catch {
    /* ignore */
  }
}

export function makeRecord(stats: TrialStats, s: Settings, rating: Rating, note = ''): TrialRecord {
  return {
    ...stats,
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    rating,
    note: note.slice(0, 200),
    settings: {
      sizePct: s.sizePct,
      speed: s.speed,
      mode: s.mode,
      theme: s.theme,
      contrast: s.contrast,
      mouseColor: s.mouseColor,
      count: s.count,
      sound: s.sound,
      volume: s.volume,
      trialSec: s.trialSec,
    },
  };
}
