import { devices, expect, test } from '@playwright/test';
import { open, snap } from './util';

const targets = [
  ['iPhone 13', devices['iPhone 13']],
  ['iPhone 13 landscape', devices['iPhone 13 landscape']],
  ['iPad (gen 7)', devices['iPad (gen 7)']],
  ['iPad (gen 7) landscape', devices['iPad (gen 7) landscape']],
  ['Pixel 7', devices['Pixel 7']],
  ['Pixel 7 landscape', devices['Pixel 7 landscape']],
] as const;

for (const [name, d] of targets) {
  test.describe(name, () => {
    // Chromium engine with each device's viewport, DPR and touch (WebKit is not installed here).
    test.use({ viewport: d.viewport, deviceScaleFactor: d.deviceScaleFactor, isMobile: d.isMobile, hasTouch: d.hasTouch, userAgent: d.userAgent });

    test('menu and game fit the screen without clipping', async ({ page }, info) => {
      await open(page);
      const vw = d.viewport.width;
      const vh = d.viewport.height;
      // no horizontal overflow; every control reachable
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw);
      const card = (await page.locator('#menu .card').boundingBox())!;
      expect(card.x).toBeGreaterThanOrEqual(0);
      expect(card.x + card.width).toBeLessThanOrEqual(vw + 0.5);
      for (const sel of ['input[name=durationMin][value="15"] + span', 'input[name=count][value="3"] + span', '#preview', '#start']) {
        const el = page.locator(sel);
        await el.scrollIntoViewIfNeeded();
        const b = (await el.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(vw + 0.5);
        expect(b.height).toBeGreaterThanOrEqual(40); // finger-sized
      }
      await page.screenshot({ path: info.outputPath('menu.png') });

      await page.locator('#start').tap();
      await expect(page.locator('#menu')).toBeHidden();
      const canvas = (await page.locator('#stage').boundingBox())!;
      expect(Math.round(canvas.width)).toBe(vw);
      expect(Math.round(canvas.height)).toBe(vh);
      const stop = (await page.locator('#stop').boundingBox())!;
      expect(stop.x + stop.width).toBeLessThanOrEqual(vw);
      expect(stop.y).toBeGreaterThanOrEqual(0);
      await page.waitForTimeout(1500);
      const s = await snap(page);
      for (const m of s.mice) {
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.x).toBeLessThanOrEqual(s.area.w);
        expect(m.y).toBeLessThanOrEqual(s.area.h);
      }
      await page.screenshot({ path: info.outputPath('game.png') });
    });
  });
}
