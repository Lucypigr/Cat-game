import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/config';
import { ALL_STATES, type MouseState } from '../../src/mouse/types';
import { makeWorld, run } from './helpers';

/** Record [state, duration] for every completed state visit of mouse 0. */
function spans(seed: number, seconds: number, touchEvery = 0) {
  const w = makeWorld({ seed });
  const m = w.mice[0];
  const out: { state: MouseState; dur: number; hidden: number }[] = [];
  let cur = m.state;
  let start = 0;
  let hiddenSince = -1;
  let hiddenDur = 0;
  let nextTouch = touchEvery;
  run(w, seconds, (t) => {
    if (m.hidden && hiddenSince < 0) hiddenSince = t;
    if (!m.hidden && hiddenSince >= 0) {
      hiddenDur = t - hiddenSince;
      hiddenSince = -1;
    }
    if (m.state !== cur || m.stateTime === 0) {
      if (m.state !== cur) out.push({ state: cur, dur: t - start, hidden: hiddenDur });
      if (m.state !== cur) hiddenDur = 0;
      cur = m.state;
      start = t;
    }
    if (touchEvery && t >= nextTouch) {
      nextTouch += touchEvery;
      if (m.catchable) w.touch({ x: m.x, y: m.y });
    }
  });
  return { w, m, out };
}

describe('mouse state machine', () => {
  it('visits every state, including CAUGHT and RESPAWN', () => {
    const { m } = spans(3, 400, 9);
    for (const s of ALL_STATES) expect(m.visits[s], s).toBeGreaterThan(0);
  });

  it('keeps durations inside the configured ranges (no paws → timer-driven)', () => {
    const { out } = spans(5, 600);
    const h = 2 / 240;
    const idle = out.filter((s) => s.state === 'IDLE').map((s) => s.dur);
    expect(idle.length).toBeGreaterThan(10);
    for (const d of idle) {
      expect(d).toBeGreaterThanOrEqual(TUNING.duration.IDLE[0] - h);
      expect(d).toBeLessThanOrEqual(TUNING.duration.IDLE[1] + h);
    }
    const scurry = out.filter((s) => s.state === 'SCURRY').map((s) => s.dur);
    expect(scurry.length).toBeGreaterThan(5);
    for (const d of scurry) expect(d).toBeLessThanOrEqual(TUNING.duration.SCURRY[1] + h);
    const hides = out.filter((s) => s.state === 'HIDE' && s.hidden > 0).map((s) => s.hidden);
    expect(hides.length).toBeGreaterThan(2);
    for (const d of hides) {
      expect(d).toBeGreaterThanOrEqual(0.4 - h); // respawn-from-cover peeks are 0.4–1.2 s
      expect(d).toBeLessThanOrEqual(TUNING.duration.HIDE[1] + h);
    }
  });

  it('caught → respawn waits 1–3 s, then the mouse is back and catchable', () => {
    const w = makeWorld({ seed: 9 });
    const m = w.mice[0];
    run(w, 1);
    expect(w.touch({ x: m.x, y: m.y })).toBe(m);
    expect(m.state).toBe('CAUGHT');
    run(w, TUNING.duration.CAUGHT[0] + 0.01);
    expect(m.state).toBe('RESPAWN');
    expect(m.visible).toBe(false);
    let waited = 0;
    while (m.state === 'RESPAWN' && waited < 5) {
      run(w, 0.05);
      waited += 0.05;
    }
    expect(waited).toBeGreaterThanOrEqual(TUNING.duration.RESPAWN[0] - 0.06);
    expect(waited).toBeLessThanOrEqual(TUNING.duration.RESPAWN[1] + 0.06);
    run(w, 1.5);
    expect(m.visible).toBe(true);
    expect(m.catchable || m.hidden).toBe(true);
  });

  it('is reproducible with the same seed and varies with another', () => {
    const a = makeWorld({ seed: 77 });
    const b = makeWorld({ seed: 77 });
    const c = makeWorld({ seed: 78 });
    run(a, 20);
    run(b, 20);
    run(c, 20);
    expect(a.mice[0].x).toBe(b.mice[0].x);
    expect(a.mice[0].y).toBe(b.mice[0].y);
    expect(a.mice[0].visits).toEqual(b.mice[0].visits);
    expect(Math.hypot(a.mice[0].x - c.mice[0].x, a.mice[0].y - c.mice[0].y)).toBeGreaterThan(1);
  });

  it('has no fixed rhythm: dwell times vary and state order does not repeat', () => {
    const { out } = spans(12, 300);
    const idle = out.filter((s) => s.state === 'IDLE').map((s) => s.dur);
    const mean = idle.reduce((a, b) => a + b, 0) / idle.length;
    const sd = Math.sqrt(idle.reduce((a, b) => a + (b - mean) ** 2, 0) / idle.length);
    expect(sd).toBeGreaterThan(0.2);
    const seq = out.map((s) => s.state).join(',');
    const first = out.slice(0, 6).map((s) => s.state).join(',');
    expect(seq.split(first).length - 1).toBeLessThan(4);
  });

  it('every state can be entered directly and behaves', () => {
    const w = makeWorld({ seed: 4 });
    const m = w.mice[0];
    m.place(400, 300, 0);
    for (const s of ['IDLE', 'WALK', 'SCURRY', 'FREEZE', 'TURN', 'EDGE_RUN', 'HIDE'] as const) {
      m.enter(s);
      expect(m.state === s || (s === 'HIDE' && m.state === 'FREEZE')).toBe(true);
      run(w, 0.3);
    }
    m.enter('FREEZE');
    run(w, 0.25);
    expect(m.speed).toBeLessThan(1);
    m.enter('SCURRY');
    run(w, 0.4);
    expect(m.speed).toBeGreaterThan(TUNING.speed.walk * w.unit);
  });

  it('EDGE_RUN follows the wall closely', () => {
    const w = makeWorld({ seed: 21 });
    const m = w.mice[0];
    m.place(30, 300, Math.PI / 2);
    m.enter('EDGE_RUN', { dur: 3 });
    const dists: number[] = [];
    run(w, 1.5, () => dists.push(Math.min(m.x, m.y, w.width - m.x, w.height - m.y)));
    const late = dists.slice(dists.length / 2);
    expect(Math.max(...late)).toBeLessThan(w.bodyLen * 1.6);
  });

  it('HIDE goes under a cover; hidden mice are not catchable; a paw on the cover flushes it', () => {
    const w = makeWorld({ seed: 31 });
    const m = w.mice[0];
    run(w, 0.5);
    m.enter('HIDE');
    let t = 0;
    while (!m.hidden && t < 4) {
      run(w, 0.05);
      t += 0.05;
    }
    expect(m.hidden).toBe(true);
    expect(m.underCover).toBe(true);
    expect(m.catchable).toBe(false);
    expect(w.touch({ x: m.x, y: m.y })).toBeNull();
    expect(m.hidden).toBe(false);
    expect(m.state).toBe('SCURRY');
  });
});

describe('cover', () => {
  it('a mouse leaving cover clears it instead of lingering underneath', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const w = makeWorld({ seed });
      const m = w.mice[0];
      run(w, 0.3);
      m.enter('HIDE');
      let t = 0;
      while (!m.hidden && t < 4) {
        run(w, 0.05);
        t += 0.05;
      }
      // (it may peek out and back in a few times; that is still HIDE)
      let guard = 0;
      while (m.state === 'HIDE' && guard++ < 400) run(w, 0.05);
      // within a few seconds of leaving HIDE it must be fully out (drawn on top again)
      let out = 0;
      while (m.underCover && out < 5) {
        run(w, 0.05);
        out += 0.05;
      }
      expect(m.underCover, `seed ${seed}`).toBe(false);
    }
  });
});
