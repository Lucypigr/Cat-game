import { expect, type Page } from '@playwright/test';

export interface Snap {
  phase: string;
  frames: number;
  elapsed: number;
  captures: number;
  time: number;
  area: { x: number; y: number; w: number; h: number };
  mice: { id: number; x: number; y: number; state: string; catchable: boolean; visible: boolean; hidden: boolean }[];
  voices: number;
  ctxState: string | null;
  audio: { state: string; loaded: number; failed: number; durations: number[]; errors: string[] };
  listeners: number;
  spawningStopped: boolean;
}

/** Collect console errors and failed (≥400) requests for the whole test. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`));
  page.on('requestfailed', (r) => errors.push(`failed: ${r.url()} ${r.failure()?.errorText}`));
  return errors;
}

export async function open(page: Page, query = 'test&seed=5', settings?: Record<string, unknown>) {
  if (settings) {
    await page.addInitScript((s) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('catHunt.settings.v2', JSON.stringify(s));
        sessionStorage.setItem('seeded', '1');
      }
    }, settings);
  }
  await page.goto(`./?${query}`);
  await expect(page.locator('#start')).toBeVisible();
}

/** Click a segmented-control chip by its input name/value. */
export async function pick(page: Page, name: string, value: string | number) {
  await page.locator(`input[name="${name}"][value="${value}"] + span`).click();
}

/** Turn off the Fullscreen API so the window can be resized/rotated in tests (full-window fallback). */
export async function noFullscreen(page: Page) {
  await page.addInitScript(() => (Element.prototype.requestFullscreen = () => Promise.reject(new Error('off'))));
}

export function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    const h = (window as any).__catHunt;
    const g = h.game;
    const w = g.world;
    return {
      phase: g.phase,
      frames: g.frames,
      elapsed: g.clock?.elapsed ?? 0,
      captures: w?.captures ?? 0,
      time: w?.time ?? 0,
      area: g.area,
      mice: (w?.mice ?? []).map((m: any) => ({ id: m.id, x: m.x, y: m.y, state: m.state, catchable: m.catchable, visible: m.visible, hidden: m.hidden })),
      voices: h.audio.voiceCount,
      ctxState: h.audio.ctx?.state ?? null,
      audio: { ...h.audio.status },
      listeners: h.listeners,
      spawningStopped: w?.spawningStopped ?? false,
    };
  });
}

/** Screen position of a mouse (world coords + safe-area offset). */
export async function mouseScreenPos(page: Page, id = 0) {
  const s = await snap(page);
  const m = s.mice[id];
  return { x: m.x + s.area.x, y: m.y + s.area.y, m };
}

/** Wait until mouse `id` is catchable, then return its screen position. */
export async function waitCatchable(page: Page, id = 0) {
  await expect.poll(async () => (await snap(page)).mice[id]?.catchable, { timeout: 10_000 }).toBe(true);
  return mouseScreenPos(page, id);
}

/** Freeze the mouse in place so a real tap lands on it deterministically. */
export async function holdStill(page: Page, id = 0) {
  await waitCatchable(page, id);
  await page.evaluate((i) => {
    const m = (window as any).__catHunt.game.world.mice[i];
    m.enter('FREEZE', { dur: 30 });
    m.speed = 0;
  }, id);
  return mouseScreenPos(page, id);
}
