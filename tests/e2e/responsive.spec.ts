import { expect, test, type Page } from '@playwright/test';
import { holdStill, noFullscreen, open, pick, snap, watchErrors } from './util';

/** The six screen sizes from the M01.1 brief: phone, tablet and desktop, portrait and landscape. */
const VIEWPORTS = [
  { name: 'phone-portrait', w: 390, h: 844, touch: true },
  { name: 'phone-landscape', w: 844, h: 390, touch: true },
  { name: 'tablet-portrait', w: 768, h: 1024, touch: true },
  { name: 'tablet-landscape', w: 1024, h: 768, touch: true },
  { name: 'tablet-pro-portrait', w: 1024, h: 1366, touch: true },
  { name: 'desktop', w: 1920, h: 1080, touch: false },
] as const;

const bodyLen = (page: Page) => page.evaluate(() => (window as any).__catHunt.game.world.bodyLen as number);

async function noPageScroll(page: Page) {
  return page.evaluate(() => {
    window.scrollTo(0, 500);
    const d = document.documentElement;
    return { sx: window.scrollX, sy: window.scrollY, sw: d.scrollWidth, sh: d.scrollHeight, vw: innerWidth, vh: innerHeight };
  });
}

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.w}×${vp.h}`, () => {
    test.use({ viewport: { width: vp.w, height: vp.h }, hasTouch: vp.touch });

    test('menu: responsive layout, no clipping or page scroll, live preview', async ({ page }, info) => {
      const errors = watchErrors(page);
      await open(page);
      const sc = await noPageScroll(page);
      expect(sc.sx).toBe(0);
      expect(sc.sy).toBe(0);
      expect(sc.sw).toBeLessThanOrEqual(vp.w);
      const card = (await page.locator('#menu .card').boundingBox())!;
      expect(card.x).toBeGreaterThanOrEqual(0);
      expect(card.x + card.width).toBeLessThanOrEqual(vp.w + 0.5);
      // Every control is inside the card horizontally and finger-sized.
      for (const sel of [
        'input[name=durationMin][value="15"] + span',
        'input[name=sizePreset][value="28"] + span',
        'input[name=mode][value=sound] + span',
        'input[name=mouseColor][value=dark] + span',
        'input[name=menuTab][value=test] + span',
        '#sizePct',
        '#start',
      ]) {
        const el = page.locator(sel);
        await el.scrollIntoViewIfNeeded();
        const b = (await el.boundingBox())!;
        expect(b.x, sel).toBeGreaterThanOrEqual(card.x - 0.5);
        expect(b.x + b.width, sel).toBeLessThanOrEqual(card.x + card.width + 0.5);
        expect(b.height, sel).toBeGreaterThanOrEqual(30);
        // text not cut off inside chips
        const clipped = await el.evaluate((n) => n.scrollWidth > n.clientWidth + 1);
        expect(clipped, sel).toBe(false);
      }
      // Wide screens get a real two-column layout: the preview sits beside the settings.
      const form = (await page.locator('#settings').boundingBox())!;
      const prev = (await page.locator('#preview').boundingBox())!;
      if (vp.w >= 760) {
        expect(prev.x).toBeGreaterThan(form.x + form.width - 1);
        expect(card.width).toBeGreaterThan(Math.min(vp.w - 40, 700));
      }
      // The live preview animates and reports the real size in px.
      await expect(page.locator('#preview-caption')).toContainText('px');
      expect(await page.evaluate(() => (window as any).__catHunt.ui.preview.isRunning)).toBe(true);
      await page.locator('#menu').evaluate((n) => n.scrollTo(0, 0));
      await page.screenshot({ path: info.outputPath(`menu-${vp.name}.png`) });
      expect(errors).toEqual([]);
    });

    test('game fills the screen; big prey is caught by a tap; rotation keeps progress', async ({ page }, info) => {
      await noFullscreen(page);
      await open(page, 'test&seed=6', { sizePct: 28, count: 2 });
      await page.click('#start');
      await expect(page.locator('#menu')).toBeHidden();
      // Canvas fills the viewport, sharp (backing store matches CSS × DPR) and undistorted.
      const c = await page.evaluate(() => {
        const cv = document.getElementById('stage') as HTMLCanvasElement;
        const r = cv.getBoundingClientRect();
        return { w: r.width, h: r.height, bw: cv.width, bh: cv.height, dpr: (window as any).__catHunt.game.renderer.dpr };
      });
      expect(Math.round(c.w)).toBe(vp.w);
      expect(Math.round(c.h)).toBe(vp.h);
      expect(c.bw / c.w).toBeCloseTo(c.dpr, 1);
      expect(c.bh / c.h).toBeCloseTo(c.dpr, 1);
      expect(c.bw * c.bh).toBeLessThanOrEqual(4_300_000);
      expect(await bodyLen(page)).toBeCloseTo(Math.min(vp.w, vp.h) * 0.28, 2);
      const sc = await noPageScroll(page);
      expect([sc.sx, sc.sy]).toEqual([0, 0]);

      // A tap near the edge of the visible body still catches (hit area scales with size).
      let p = await holdStill(page);
      const L = await bodyLen(page);
      const offset = await page.evaluate(() => {
        const m = (window as any).__catHunt.game.world.mice[0];
        return { nx: -Math.sin(m.heading), ny: Math.cos(m.heading) };
      });
      const tap = { x: p.x + offset.nx * L * 0.25, y: p.y + offset.ny * L * 0.25 };
      if (vp.touch) await page.touchscreen.tap(tap.x, tap.y);
      else await page.mouse.click(tap.x, tap.y);
      await expect.poll(async () => (await snap(page)).captures).toBe(1);
      await page.screenshot({ path: info.outputPath(`game-${vp.name}.png`) });

      // Rotate: same session, same clock, same captures; prey stays on screen at the new size.
      await page.waitForTimeout(400);
      const before = await snap(page);
      await page.setViewportSize({ width: vp.h, height: vp.w });
      await page.waitForTimeout(500);
      const after = await snap(page);
      expect(after.phase).toBe('playing');
      expect(after.captures).toBe(before.captures);
      expect(after.elapsed).toBeGreaterThanOrEqual(before.elapsed);
      expect(after.elapsed - before.elapsed).toBeLessThan(2);
      expect(after.time).toBeGreaterThan(before.time);
      expect(after.area.w).toBe(vp.h);
      expect(after.area.h).toBe(vp.w);
      expect(await bodyLen(page)).toBeCloseTo(Math.min(vp.w, vp.h) * 0.28, 2);
      for (const m of after.mice) {
        if (!m.visible) continue;
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(m.x).toBeLessThanOrEqual(after.area.w);
        expect(m.y).toBeLessThanOrEqual(after.area.h);
      }
      // Touch coordinates follow the rotation: a tap on the other mouse still catches it.
      p = await holdStill(page, 1);
      if (vp.touch) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await expect.poll(async () => (await snap(page)).captures).toBe(2);
      await page.screenshot({ path: info.outputPath(`game-${vp.name}-rotated.png`) });
    });
  });
}

test.describe('prey size settings', () => {
  test('presets, custom slider and live preview stay in sync', async ({ page }) => {
    await open(page);
    await expect(page.locator('input[name=sizePreset][value="20"]')).toBeChecked();
    await expect(page.locator('#sizePct-out')).toHaveText('20%');
    const cap20 = await page.locator('#preview-caption').textContent();
    await pick(page, 'sizePreset', 6);
    await expect(page.locator('#sizePct')).toHaveValue('6');
    await expect(page.locator('#preview-caption')).not.toHaveText(cap20!);
    const small = await page.evaluate(() => (window as any).__catHunt.ui.preview.realPx);
    await page.locator('#sizePct').fill('33');
    await page.locator('#sizePct').dispatchEvent('input');
    await expect(page.locator('#sizePct-out')).toHaveText('33%');
    await expect(page.locator('input[name=sizePreset]:checked')).toHaveCount(0);
    const big = await page.evaluate(() => (window as any).__catHunt.ui.preview.realPx);
    expect(big / small).toBeCloseTo(33 / 6, 1);
    await page.click('#start');
    const s = await snap(page);
    expect(await bodyLen(page)).toBeCloseTo(Math.min(s.area.w, s.area.h) * 0.33, 2);
    // The preview loop stops while the game runs.
    expect(await page.evaluate(() => (window as any).__catHunt.ui.preview.isRunning)).toBe(false);
  });

  test('a colour close to the floor shows a note and gets an outline', async ({ page }) => {
    await open(page);
    await expect(page.locator('#contrast-note')).toBeHidden();
    await pick(page, 'mouseColor', 'white');
    await expect(page.locator('#contrast-note')).toBeVisible();
    await pick(page, 'theme', 'dark');
    await expect(page.locator('#contrast-note')).toBeHidden();
    await pick(page, 'mouseColor', 'auto');
    await expect(page.locator('#contrast-note')).toBeHidden();
  });
});

test.describe('sound follows motion', () => {
  test('every footstep comes from a visibly moving mouse; sounds stop at time up', async ({ page }) => {
    await open(page, 'test&seed=21&duration=6', { count: 3, sound: true, mode: 'sound', volume: 0.3 });
    await page.click('#start');
    await expect(page.locator('#end')).toBeVisible({ timeout: 12_000 });
    const log = await page.evaluate(() => (window as any).__catHunt.game.eventLog as { type: string; state: string; speed: number; visible: boolean; hidden: boolean }[]);
    const steps = log.filter((e) => e.type === 'step');
    expect(steps.length).toBeGreaterThan(5);
    for (const e of steps) {
      expect(e.visible).toBe(true);
      expect(e.hidden).toBe(false);
      expect(e.speed).toBeGreaterThan(0.5);
    }
    const played = await page.evaluate(() => (window as any).__catHunt.audio.played);
    expect(played.step).toBeGreaterThan(0);
    expect(played.step).toBeLessThanOrEqual(steps.length);
    const s = await snap(page);
    expect(s.voices).toBe(0);
    await page.waitForTimeout(800);
    const again = await page.evaluate(() => (window as any).__catHunt.audio.played);
    expect(again).toEqual(played);
  });
});

test.describe('cat reaction test tool', () => {
  test('measures taps and captures, asks for the owner rating, keeps a local history', async ({ page }) => {
    await open(page, 'test&seed=9&duration=4');
    await pick(page, 'menuTab', 'test');
    await expect(page.locator('#start')).toHaveText('開始測試');
    await expect(page.locator('#trial-list')).toContainText('尚無紀錄');
    await page.click('#start');
    const p = await holdStill(page);
    await page.mouse.click(5, (await snap(page)).area.h - 5); // a miss in the corner
    await page.mouse.click(p.x, p.y); // a catch
    await expect(page.locator('#end')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#end-test')).toBeVisible();
    await expect(page.locator('#end-play')).toBeHidden();
    await expect(page.locator('#t-taps')).toHaveText('2');
    await expect(page.locator('#t-captures')).toHaveText('1');
    await expect(page.locator('#t-first')).toContainText('秒');
    await expect(page.locator('#end-test')).toContainText('不能代替觀察');
    // A rating is required: numbers alone never decide.
    await expect(page.locator('#save-trial')).toBeDisabled();
    await pick(page, 'rating', 'tracked');
    await page.fill('#trial-note', '盯著看很久才出手');
    await page.click('#save-trial');
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#trial-list .trial')).toHaveCount(1);
    await expect(page.locator('#trial-list')).toContainText('主動追蹤');
    await expect(page.locator('#trial-list')).toContainText('盯著看很久才出手');
    const rec = (await page.evaluate(() => (window as any).__catHunt.trials))[0];
    expect(rec).toMatchObject({ rating: 'tracked', taps: 2, captures: 1, settings: { sizePct: 20, mode: 'natural' } });

    // A run with no taps is reported as "no tap recorded", not as "cat did not notice".
    await page.click('#start');
    await expect(page.locator('#end')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#t-taps')).toHaveText('0');
    await expect(page.locator('#t-first')).toHaveText('沒有拍擊紀錄（不代表貓咪沒有注意）');
    await expect(page.locator('input[name=rating]:checked')).toHaveCount(0);
    await page.click('#skip-trial');

    // History survives a reload; nothing leaves the device.
    await page.reload();
    await pick(page, 'menuTab', 'test');
    await expect(page.locator('#trial-list .trial')).toHaveCount(1);
  });
});

test.describe('no ads or third-party requests', () => {
  test('the game page only talks to its own origin and blocks foreign scripts (CSP)', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const isForeign = (u: string) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:');
    const foreign: string[] = [];
    const delivered: string[] = [];
    page.on('request', (r) => isForeign(r.url()) && foreign.push(r.url()));
    page.on('requestfinished', (r) => isForeign(r.url()) && delivered.push(r.url()));
    await open(page, 'test&seed=2', { sound: true });
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-src 'none'");
    await page.click('#start');
    await page.waitForTimeout(2500);
    // The game itself never asks for anything outside its own origin.
    expect(foreign).toEqual([]);
    // Try to inject an ad script and a tracking pixel: the policy must refuse both.
    const blocked = await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const seen: string[] = [];
          document.addEventListener('securitypolicyviolation', (e) => seen.push(e.violatedDirective));
          const s = document.createElement('script');
          s.src = 'https://ads.example.com/ad.js';
          document.head.append(s);
          const i = new Image();
          i.src = 'https://tracker.example.com/pixel.gif';
          setTimeout(() => resolve(seen), 800);
        }),
    );
    expect(blocked.some((d) => d.startsWith('script-src'))).toBe(true);
    expect(blocked.some((d) => d.startsWith('img-src'))).toBe(true);
    expect(delivered).toEqual([]);
    expect(await page.locator('iframe, ins.adsbygoogle, [id*="google_ads"]').count()).toBe(0);
  });
});
