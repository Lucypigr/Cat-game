import { describe, expect, it } from 'vitest';
import { PlayClock, formatTime } from '../../src/clock';
import { DEFAULT_SETTINGS, STORAGE_KEY, loadSettings, sanitize, saveSettings } from '../../src/settings';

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
  it('defaults: 3 minutes, natural speed, medium size, 1 mouse, low volume', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ durationMin: 3, speed: 'natural', size: 'medium', count: 1, sound: true });
    expect(DEFAULT_SETTINGS.volume).toBeLessThanOrEqual(0.35);
    expect(loadSettings(new MemStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips through storage', () => {
    const st = new MemStorage();
    const s = { ...DEFAULT_SETTINGS, durationMin: 10 as const, speed: 'fast' as const, size: 'large' as const, count: 3 as const, theme: 'dark' as const, sound: false, volume: 0.55 };
    saveSettings(s, st);
    expect(JSON.parse(st.getItem(STORAGE_KEY)!)).toEqual(s);
    expect(loadSettings(st)).toEqual(s);
  });

  it('rejects corrupt or out-of-range data', () => {
    const st = new MemStorage();
    st.setItem(STORAGE_KEY, '{not json');
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS);
    expect(sanitize({ durationMin: 7, speed: 'warp', count: 9, volume: 5, theme: 'neon', sound: 'yes' })).toEqual({ ...DEFAULT_SETTINGS, volume: 1 });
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
