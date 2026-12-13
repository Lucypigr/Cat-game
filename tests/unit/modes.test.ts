import { describe, expect, it } from 'vitest';
import { MODES, TUNING, type ModeKey } from '../../src/config';
import { contrastRatio, makePalette } from '../../src/render/palette';
import type { MouseState } from '../../src/mouse/types';
import { makeWorld, run } from './helpers';

const MODE_KEYS = Object.keys(MODES) as ModeKey[];

/** Share of time spent in each state, summed over a few seeds. */
function timeShare(mode: ModeKey, seconds = 240) {
  const share: Partial<Record<MouseState, number>> = {};
  let dist = 0;
  let total = 0;
  for (const seed of [3, 7, 11]) {
    const w = makeWorld({ seed, mode, sizePct: 15 });
    const m = w.mice[0];
    let px = m.x;
    let py = m.y;
    run(w, seconds, () => {
      share[m.state] = (share[m.state] ?? 0) + 1;
      total++;
      if (m.visible) dist += Math.hypot(m.x - px, m.y - py) / w.bodyLen;
      px = m.x;
      py = m.y;
    });
  }
  for (const k of Object.keys(share) as MouseState[]) share[k]! /= total;
  return { share, bodyLengthsPerSec: dist / (seconds * 3) };
}

describe('behaviour modes', () => {
  it('every mode has the tunable speed / pause / frequency parameters in config', () => {
    for (const k of MODE_KEYS) {
      const p = MODES[k];
      expect(p.label).toBeTruthy();
      expect(p.hint).toBeTruthy();
      expect(p.speedMul).toBeGreaterThan(0);
      expect(typeof p.durationMul).toBe('object');
      expect(typeof p.weightMul).toBe('object');
      expect(p.squeakGapMul).toBeGreaterThan(0);
    }
    expect(MODE_KEYS.map((k) => MODES[k].label)).toEqual(['注意力', '自然', '快速', '躲藏', '聲音探索']);
  });

  it('attention: more running, less hiding than natural', () => {
    const a = timeShare('attention');
    const n = timeShare('natural');
    expect(a.share.SCURRY ?? 0).toBeGreaterThan(n.share.SCURRY ?? 0);
    expect(a.share.HIDE ?? 0).toBeLessThan(n.share.HIDE ?? 0);
  });

  it('fast: covers more ground than natural (bursts, quick turns)', () => {
    expect(timeShare('fast').bodyLengthsPerSec).toBeGreaterThan(timeShare('natural').bodyLengthsPerSec * 1.15);
  });

  it('hiding: starts under cover, spends more time hiding and peeks out', () => {
    const w = makeWorld({ seed: 5, mode: 'hiding', count: 2 });
    expect(w.mice.every((m) => m.state === 'HIDE' && m.underCover)).toBe(true);
    const phases = new Set<string>();
    run(w, 120, () => phases.add(w.mice[0].hidePhase));
    expect(phases.has('peekOut')).toBe(true);
    expect(phases.has('peekBack')).toBe(true);
    expect(timeShare('hiding').share.HIDE ?? 0).toBeGreaterThan((timeShare('natural').share.HIDE ?? 0) * 1.5);
  });

  it('sound explore: a soft sound comes first, the move follows after a pause', () => {
    let led = 0;
    let moves = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = makeWorld({ seed, mode: 'sound' });
      const m = w.mice[0];
      let lastSound = -Infinity;
      let wasMoving = false;
      run(w, 60, (t) => {
        for (const e of w.drainEvents()) if (e.type === 'rustle' || e.type === 'squeak') lastSound = t;
        const moving = m.visible && Math.abs(m.speed) > 0.25 * w.bodyLen;
        // A move that starts from standing still (IDLE/FREEZE → WALK/SCURRY/EDGE_RUN).
        if (moving && !wasMoving && (m.state === 'WALK' || m.state === 'SCURRY' || m.state === 'EDGE_RUN')) {
          moves++;
          if (t - lastSound < MODES.sound.soundLead[1] + 0.6) led++;
        }
        wasMoving = moving;
      });
    }
    expect(moves).toBeGreaterThan(10);
    expect(led / moves).toBeGreaterThan(0.5);
  });

  it('no mode squeaks continuously: the global squeak gap always holds', () => {
    for (const mode of MODE_KEYS) {
      const w = makeWorld({ seed: 9, mode, count: 3 });
      let last = -Infinity;
      let minGap = Infinity;
      run(w, 90, (t) => {
        for (const e of w.drainEvents()) {
          if (e.type !== 'squeak') continue;
          minGap = Math.min(minGap, t - last);
          last = t;
        }
      });
      expect(minGap, mode).toBeGreaterThanOrEqual(TUNING.sound.globalSqueakGap - 1e-6);
    }
  });

  it('footsteps only while the mouse is visibly moving (sound stays in sync with motion)', () => {
    for (const mode of MODE_KEYS) {
      const w = makeWorld({ seed: 4, mode, count: 2 });
      let bad = 0;
      let steps = 0;
      run(w, 60, () => {
        for (const e of w.drainEvents()) {
          if (e.type !== 'step') continue;
          steps++;
          const m = w.mice[e.mouseId];
          if (m.hidden || Math.abs(m.speed) < 0.5 || Math.abs(e.x - m.x) > 1e-6) bad++;
        }
      });
      expect(steps, mode).toBeGreaterThan(0);
      expect(bad, mode).toBe(0);
    }
  });

  it('a tap on a visible mouse always catches it in every mode', () => {
    for (const mode of MODE_KEYS) {
      const w = makeWorld({ seed: 12, mode, count: 3, sizePct: 20 });
      let tries = 0;
      let caught = 0;
      run(w, 40, () => {
        for (const m of w.mice) {
          if (!m.catchable || w.rng.next() > 0.01) continue;
          tries++;
          if (w.touch({ x: m.x, y: m.y }) === m) caught++;
        }
      });
      expect(tries, mode).toBeGreaterThan(3);
      expect(caught, mode).toBe(tries);
    }
  });
});

describe('large prey on every tested screen', () => {
  const VIEWPORTS = [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [1024, 1366],
    [1920, 1080],
  ] as const;

  it('28 % and 35 % mice keep their whole body on screen, also through rotations', () => {
    let bad = 0;
    for (const [i, [vw, vh]] of VIEWPORTS.entries()) {
      for (const sizePct of [28, 35]) {
        const mode = MODE_KEYS[i % MODE_KEYS.length];
        const w = makeWorld({ seed: 100 + i, width: vw, height: vh, sizePct, count: 3, mode, speed: 'fast' });
        for (let k = 0; k < 4; k++) {
          run(w, 12, () => {
            const mg = w.bodyLen * 0.45 - 0.01;
            for (const m of w.mice) {
              if (m.visible && (m.x < mg || m.y < mg || m.x > w.width - mg || m.y > w.height - mg)) bad++;
            }
            if (w.rng.next() < 0.002) w.touch({ x: w.rng.range(0, w.width), y: w.rng.range(0, w.height) });
          });
          // rotate
          w.resize(w.height, w.width);
        }
      }
    }
    expect(bad).toBe(0);
  });
});

describe('visibility palettes', () => {
  it('auto colour contrasts with the floor: dark mouse on light floor, light mouse on dark floor', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const contrast of ['normal', 'high'] as const) {
        const p = makePalette(theme, contrast, 'auto');
        expect(contrastRatio(p.fur, p.bg), `${theme}/${contrast}`).toBeGreaterThanOrEqual(TUNING.minPreyContrast);
      }
    }
    expect(makePalette('light', 'normal', 'auto').fur).toBe(makePalette('light', 'normal', 'dark').fur);
    expect(makePalette('dark', 'normal', 'auto').fur).toBe(makePalette('dark', 'normal', 'white').fur);
  });

  it('a colour too close to the floor gets a strong outline in the opposite tone', () => {
    const lowLight = makePalette('light', 'normal', 'white');
    expect(lowLight.contrast).toBeLessThan(TUNING.minPreyContrast);
    expect(lowLight.rimAlpha).toBeGreaterThan(0.5);
    expect(contrastRatio(lowLight.rim, lowLight.bg)).toBeGreaterThan(7);
    const lowDark = makePalette('dark', 'normal', 'dark');
    expect(lowDark.rimAlpha).toBeGreaterThan(0.5);
    expect(contrastRatio(lowDark.rim, lowDark.bg)).toBeGreaterThan(7);
    expect(makePalette('light', 'normal', 'auto').rimAlpha).toBeLessThan(0.5);
  });

  it('high contrast floors are more extreme than normal ones', () => {
    expect(contrastRatio(makePalette('light', 'high').bg, '#000000')).toBeGreaterThan(contrastRatio(makePalette('light', 'normal').bg, '#000000'));
    expect(contrastRatio(makePalette('dark', 'high').bg, '#ffffff')).toBeGreaterThan(contrastRatio(makePalette('dark', 'normal').bg, '#ffffff'));
  });
});
