import { describe, expect, it } from 'vitest';
import { PlayClock, formatTime } from '../../src/clock';
import { DEFAULT_SETTINGS, LEGACY_KEY, STORAGE_KEY, loadSettings, sanitize, saveSettings, sizePresetOf } from '../../src/settings';
import { RATINGS, TRIALS_KEY, clearTrials, loadTrials, makeRecord, saveTrial } from '../../src/trials';

class MemStorage {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
}

describe('owner settings', () => {
  it('defaults: 3 minutes, natural speed, 20 % size, natural mode, auto colour, 1 mouse, low volume', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ durationMin: 3, speed: 'natural', sizePct: 20, mode: 'natural', mouseColor: 'auto', contrast: 'normal', count: 1, sound: true });
    expect(STORAGE_KEY).toBe('catHunt.settings.v2');
    expect(DEFAULT_SETTINGS.volume).toBeLessThanOrEqual(0.35);
    expect(loadSettings(new MemStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips through storage', () => {
    const st = new MemStorage();
    const s = { ...DEFAULT_SETTINGS, durationMin: 10 as const, speed: 'fast' as const, sizePct: 28, count: 3 as const, theme: 'dark' as const, contrast: 'high' as const, mouseColor: 'brown' as const, mode: 'hiding' as const, sound: false, volume: 0.55, trialSec: 120 as const };
    saveSettings(s, st);
    expect(JSON.parse(st.getItem(STORAGE_KEY)!)).toEqual(s);
    expect(loadSettings(st)).toEqual(s);
  });

  it('rejects corrupt or out-of-range data', () => {
    const st = new MemStorage();
    st.setItem(STORAGE_KEY, '{not json');
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS);
    expect(sanitize({ durationMin: 7, speed: 'warp', count: 9, volume: 5, theme: 'neon', sound: 'yes' })).toEqual({ ...DEFAULT_SETTINGS, volume: 1 });
    expect(sanitize({ mode: 'turbo', mouseColor: 'pink', contrast: 'max', trialSec: 999 })).toEqual(DEFAULT_SETTINGS);
  });

  it('custom size: clamped to 5–35 %, whole numbers; presets are recognised', () => {
    expect(sanitize({ sizePct: 2 }).sizePct).toBe(5);
    expect(sanitize({ sizePct: 90 }).sizePct).toBe(35);
    expect(sanitize({ sizePct: 17.4 }).sizePct).toBe(17);
    expect(sanitize({ sizePct: 'big' }).sizePct).toBe(20);
    expect(sizePresetOf(28)).toBe('xl');
    expect(sizePresetOf(17)).toBe('custom');
  });

  it('migrates v0.1.0 settings once; the old small size is replaced by the new 20 % default', () => {
    const st = new MemStorage();
    st.setItem(LEGACY_KEY, JSON.stringify({ durationMin: 5, speed: 'slow', size: 'small', count: 2, theme: 'dark', sound: false, volume: 0.2 }));
    expect(loadSettings(st)).toEqual({ ...DEFAULT_SETTINGS, durationMin: 5, speed: 'slow', count: 2, theme: 'dark', sound: false, volume: 0.2 });
  });
});

describe('cat reaction test records', () => {
  it('stores ratings with the measured numbers and settings, newest first; clear works', () => {
    const st = new MemStorage();
    expect(loadTrials(st)).toEqual([]);
    const stats = { elapsed: 60, taps: 0, captures: 0, firstTapSec: null };
    saveTrial(makeRecord(stats, DEFAULT_SETTINGS, 'watched', 'looked from the sofa'), st);
    saveTrial(makeRecord({ elapsed: 58, taps: 7, captures: 2, firstTapSec: 4.2 }, { ...DEFAULT_SETTINGS, sizePct: 28 }, 'hunted'), st);
    const all = loadTrials(st);
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ rating: 'hunted', taps: 7, captures: 2, firstTapSec: 4.2, settings: { sizePct: 28 } });
    // No taps is stored as "no tap recorded" (null), never as a rating.
    expect(all[1]).toMatchObject({ rating: 'watched', taps: 0, firstTapSec: null, note: 'looked from the sofa' });
    clearTrials(st);
    expect(loadTrials(st)).toEqual([]);
  });

  it('offers exactly the five owner ratings; corrupt storage is ignored', () => {
    expect(RATINGS.map((r) => r.label)).toEqual(['沒有注意', '有注意，但沒有拍擊', '主動追蹤', '主動捕獵', '不喜歡或感到不適']);
    const st = new MemStorage();
    st.setItem(TRIALS_KEY, '{oops');
    expect(loadTrials(st)).toEqual([]);
  });
});

describe('play clock', () => {
  it('counts only ticked (playing) time and stops at the limit', () => {
    const c = new PlayClock(3);
    c.tick(1);
    expect(c.elapsed).toBe(0.25); // a 1 s stall counts as at most 0.25 s
    for (let i = 0; i < 60; i++) c.tick(1 / 60);
    expect(c.elapsed).toBeCloseTo(1.25, 5);
    // paused: no ticks → no time passes
    expect(c.remaining).toBeCloseTo(1.75, 5);
    for (let i = 0; i < 400; i++) c.tick(1 / 60);
    expect(c.done).toBe(true);
    expect(c.elapsed).toBe(3);
  });

  it('formats remaining time', () => {
    expect(formatTime(180)).toBe('3:00');
    expect(formatTime(61.2)).toBe('1:02');
    expect(formatTime(0)).toBe('0:00');
  });
});
