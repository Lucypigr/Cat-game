import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/config';
import { Rng } from '../../src/rng';
import { World } from '../../src/world';
import { makeWorld, run } from './helpers';

describe('bounds', () => {
  it('never leaves the play area (many seeds, sizes, speeds, resizes and paws)', () => {
    const r = new Rng(1);
    let outside = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const sizePct = [6, 10, 15, 20, 28, 35][seed % 6];
      const speed = (['slow', 'natural', 'fast'] as const)[seed % 3];
      const mode = (['natural', 'attention', 'fast', 'hiding', 'sound'] as const)[seed % 5];
      const w = makeWorld({ seed, sizePct, speed, mode, count: 3, width: 390, height: 844 });
      for (let k = 0; k < 6; k++) {
        run(w, 15, () => {
          for (const m of w.mice) {
            if (m.visible && (m.x < 0 || m.y < 0 || m.x > w.width || m.y > w.height)) outside++;
          }
          if (r.chance(0.002)) w.touch({ x: r.range(0, w.width), y: r.range(0, w.height) });
        });
        // rotate the device / resize the window
        const [nw, nh] = k % 2 ? [390, 844] : [844, 390];
        w.resize(nw * r.range(0.8, 1.2), nh * r.range(0.8, 1.2));
        for (const m of w.mice) {
          expect(m.x).toBeLessThanOrEqual(w.width);
          expect(m.y).toBeLessThanOrEqual(w.height);
        }
      }
    }
    expect(outside).toBe(0);
  });

  it('keeps the whole body on screen, not just the centre', () => {
    const w = makeWorld({ seed: 8, sizePct: 28, count: 3 });
    const m0 = w.bodyLen * 0.45 - 0.01;
    let bad = 0;
    run(w, 120, () => {
      for (const m of w.mice) {
        if (m.visible && (m.x < m0 || m.x > w.width - m0 || m.y < m0 || m.y > w.height - m0)) bad++;
      }
    });
    expect(bad).toBe(0);
  });
});

describe('settings take effect', () => {
  it('size: body length is the preset % of the short side (6 / 10 / 15 / 20 / 28), also after rotation', () => {
    expect(TUNING.sizePresets.map((p) => p.pct)).toEqual([6, 10, 15, 20, 28]);
    expect(TUNING.defaultSizePct).toBe(20);
    for (const { pct } of TUNING.sizePresets) {
      const w = makeWorld({ sizePct: pct, width: 1024, height: 768 });
      expect(w.bodyLen).toBeCloseTo(768 * pct / 100, 5);
      w.resize(768, 1024);
      expect(w.bodyLen).toBeCloseTo(768 * pct / 100, 5);
    }
  });

  it('custom size is clamped to 5–35 %', () => {
    expect(makeWorld({ sizePct: 1, width: 1000, height: 500 }).bodyLen).toBeCloseTo(25, 5);
    expect(makeWorld({ sizePct: 80, width: 1000, height: 500 }).bodyLen).toBeCloseTo(175, 5);
  });

  it('hit area, covers and steering scale with the prey size', () => {
    const small = makeWorld({ sizePct: 10, width: 1000, height: 800 });
    const big = makeWorld({ sizePct: 28, width: 1000, height: 800 });
    const reach = (w: World) => {
      const m = w.mice[0];
      m.place(500, 400, 0);
      m.enter('IDLE', { dur: 5 });
      m.alpha = 1;
      let r = 0;
      while (w.hitTest(m, { x: 500, y: 400 + r + 1 })) r++;
      return r;
    };
    expect(reach(big) / reach(small)).toBeGreaterThan(2.2);
    expect(big.covers[0].r).toBeGreaterThan(small.covers[0].r);
    expect(big.steer).toBeGreaterThan(small.steer);
  });

  it('speed: slow < natural < fast in the ratio of the multipliers', () => {
    const top: Record<string, number> = {};
    for (const speed of ['slow', 'natural', 'fast'] as const) {
      const w = makeWorld({ speed, seed: 5 });
      const m = w.mice[0];
      m.place(200, 300, 0);
      m.enter('SCURRY', { dur: 1 });
      let max = 0;
      run(w, 0.6, () => (max = Math.max(max, m.speed)));
      top[speed] = max;
    }
    expect(top.slow).toBeLessThan(top.natural);
    expect(top.natural).toBeLessThan(top.fast);
    const ratio = top.fast / top.slow;
    const expected = TUNING.speedMultiplier.fast / TUNING.speedMultiplier.slow;
    expect(ratio).toBeGreaterThan(expected * 0.7);
    expect(ratio).toBeLessThan(expected * 1.4);
  });

  it('count: spawns 1, 2 or 3 mice', () => {
    for (const count of [1, 2, 3]) expect(makeWorld({ count }).mice).toHaveLength(count);
  });
});

describe('frame-rate independence', () => {
  it('30, 60 and 144 Hz produce the same motion', () => {
    const pos = [30, 60, 144].map((hz) => {
      const w = makeWorld({ seed: 99, count: 2 });
      for (let i = 0; i < hz * 8; i++) w.update(1 / hz);
      return { t: w.time, xy: w.mice.map((m) => [m.x, m.y]) };
    });
    for (const p of pos) {
      expect(Math.abs(p.t - pos[0].t)).toBeLessThanOrEqual(TUNING.fixedStep * 1.01);
      for (let i = 0; i < p.xy.length; i++) {
        const d = Math.hypot(p.xy[i][0] - pos[0].xy[i][0], p.xy[i][1] - pos[0].xy[i][1]);
        expect(d).toBeLessThan(3); // ≤ one simulation step of travel
      }
    }
  });

  it('a long stall is dropped, not replayed', () => {
    const w = makeWorld();
    w.update(5);
    expect(w.time).toBeLessThanOrEqual(TUNING.maxFrameDelta + 1e-9);
  });
});

describe('capture', () => {
  it('a tap on the mouse always catches it (no forced escape)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = makeWorld({ seed, speed: 'fast' });
      run(w, (seed % 7) * 0.37);
      const m = w.mice[0];
      if (!m.catchable) continue;
      expect(w.touch({ x: m.x, y: m.y })).toBe(m);
    }
  });

  it('hit area is a bit larger than the visible body', () => {
    const w = makeWorld({ seed: 2 });
    const m = w.mice[0];
    m.place(400, 300, 0);
    m.enter('FREEZE', { dur: 10 });
    const L = w.bodyLen;
    expect(w.hitTest(m, { x: 400, y: 300 + L * 0.21 + 4 })).toBe(true); // just outside the flank
    expect(w.hitTest(m, { x: 400 + L * 0.5 + 6, y: 300 })).toBe(true); // just past the nose
    expect(w.hitTest(m, { x: 400, y: 300 + L * 1.2 })).toBe(false);
  });

  it('simultaneous touches (multi-touch) count one capture per mouse', () => {
    const w = makeWorld({ seed: 6, count: 1 });
    const m = w.mice[0];
    run(w, 0.5);
    const hits = [w.touch({ x: m.x, y: m.y }), w.touch({ x: m.x + 3, y: m.y }), w.touch({ x: m.x - 2, y: m.y + 2 })];
    expect(hits.filter(Boolean)).toHaveLength(1);
    expect(w.captures).toBe(1);
    // A sliding paw over the caught mouse does not count again.
    for (let i = 0; i < 10; i++) w.touch({ x: m.x + i, y: m.y }, false);
    expect(w.captures).toBe(1);
  });

  it('three mice: each can be caught once', () => {
    const w = makeWorld({ seed: 13, count: 3 });
    run(w, 0.3);
    for (const m of w.mice) {
      m.place(100 + m.id * 250, 300, 0);
      m.enter('FREEZE', { dur: 5 });
    }
    for (const m of w.mice) {
      w.touch({ x: m.x, y: m.y });
      w.touch({ x: m.x, y: m.y });
    }
    expect(w.captures).toBe(3);
  });

  it('a near miss may scare it briefly, but it stays catchable', () => {
    let escaped = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const w = makeWorld({ seed });
      const m = w.mice[0];
      m.place(400, 300, 0);
      m.enter('IDLE', { dur: 5 });
      w.touch({ x: 400, y: 300 + w.bodyLen * 1.3 });
      if (m.state === 'SCURRY') escaped++;
      expect(m.catchable).toBe(true);
      run(w, 0.2);
      expect(w.touch({ x: m.x, y: m.y })).toBe(m);
    }
    expect(escaped).toBeGreaterThan(0);
    expect(escaped).toBeLessThan(30);
  });

  it('after spawning stops, caught mice never come back', () => {
    const w = makeWorld({ seed: 3 });
    const m = w.mice[0];
    run(w, 0.4);
    w.touch({ x: m.x, y: m.y });
    w.stopSpawning();
    run(w, 10);
    expect(m.state).toBe('RESPAWN');
    expect(m.visible).toBe(false);
  });
});

describe('sound events', () => {
  it('emits squeaks with random gaps, steps while moving, rustles near cover; global squeak gap respected', () => {
    const w = new World({ seed: 17, width: 900, height: 700, sizePct: 10, speed: 'natural', count: 3 });
    const squeaks: number[] = [];
    const kinds = new Set<string>();
    run(w, 120, (t) => {
      for (const e of w.drainEvents()) {
        kinds.add(e.type);
        if (e.type === 'squeak') squeaks.push(t);
      }
    });
    expect(kinds.has('squeak')).toBe(true);
    expect(kinds.has('step')).toBe(true);
    expect(kinds.has('rustle')).toBe(true);
    const gaps = squeaks.slice(1).map((t, i) => t - squeaks[i]);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(TUNING.sound.globalSqueakGap - 1e-6);
    const uniq = new Set(gaps.map((g) => g.toFixed(1)));
    expect(uniq.size).toBeGreaterThan(gaps.length / 2);
  });
});
