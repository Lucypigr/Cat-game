import { expect, test } from '@playwright/test';
import { holdStill, open, pick, snap, watchErrors } from './util';

test.describe('Cat Hunt', () => {
  test('loads under the Pages sub-path with no 404s or console errors, audio decodes', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    await expect(page.locator('h1')).toContainText('喵獵場');
    await page.click('#start');
    await expect.poll(async () => (await snap(page)).audio.state, { timeout: 10_000 }).toBe('ready');
    const s = await snap(page);
    expect(s.audio.loaded).toBe(5);
    expect(s.audio.failed).toBe(0);
    for (const d of s.audio.durations) expect(d).toBeGreaterThan(0.1);
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test('menu hides on start, only the faint stop button remains', async ({ page }) => {
    await open(page);
    await page.click('#start');
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.locator('#stop')).toBeVisible();
    await expect.poll(async () => (await snap(page)).frames).toBeGreaterThan(10);
    const s = await snap(page);
    expect(s.phase).toBe('playing');
    expect(s.mice).toHaveLength(1);
  });

  test('settings survive a reload', async ({ page }) => {
    await open(page);
    await pick(page, 'durationMin', 10);
    await pick(page, 'speed', 'fast');
    await pick(page, 'sizePreset', 28);
    await pick(page, 'count', 3);
    await pick(page, 'theme', 'dark');
    await pick(page, 'contrast', 'high');
    await pick(page, 'mouseColor', 'brown');
    await pick(page, 'mode', 'hiding');
    await page.locator('#volume').fill('60');
    await page.locator('#volume').dispatchEvent('input');
    await page.click('label.switch');
    await page.reload();
    await expect(page.locator('input[name=durationMin][value="10"]')).toBeChecked();
    await expect(page.locator('input[name=speed][value=fast]')).toBeChecked();
    await expect(page.locator('input[name=sizePreset][value="28"]')).toBeChecked();
    await expect(page.locator('#sizePct')).toHaveValue('28');
    await expect(page.locator('input[name=contrast][value=high]')).toBeChecked();
    await expect(page.locator('input[name=mouseColor][value=brown]')).toBeChecked();
    await expect(page.locator('input[name=mode][value=hiding]')).toBeChecked();
    await expect(page.locator('input[name=count][value="3"]')).toBeChecked();
    await expect(page.locator('input[name=theme][value=dark]')).toBeChecked();
    await expect(page.locator('#sound')).not.toBeChecked();
    await expect(page.locator('#volume')).toHaveValue('60');
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'dark');
    // and they take effect in the game
    await page.click('#start');
    const s = await snap(page);
    expect(s.mice).toHaveLength(3);
    const L = await page.evaluate(() => (window as any).__catHunt.game.world.bodyLen);
    expect(L).toBeCloseTo(Math.min(s.area.w, s.area.h) * 0.28, 3);
    expect(await page.evaluate(() => (window as any).__catHunt.game.world.mode.label)).toBe('躲藏');
  });

  test('a real tap catches the mouse, it rolls over and respawns', async ({ page }) => {
    await open(page);
    await page.click('#start');
    const p = await holdStill(page);
    await page.mouse.click(p.x, p.y);
    let s = await snap(page);
    expect(s.captures).toBe(1);
    expect(s.mice[0].state).toBe('CAUGHT');
    await expect.poll(async () => (await snap(page)).mice[0].state, { timeout: 3000 }).toBe('RESPAWN');
    await expect.poll(async () => (await snap(page)).mice[0].visible, { timeout: 5000 }).toBe(true);
    s = await snap(page);
    expect(s.captures).toBe(1);
  });

  test('multi-touch on one mouse counts a single capture', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'uses CDP touch injection');
    await open(page);
    await page.click('#start');
    const p = await holdStill(page);
    const cdp = await page.context().newCDPSession(page);
    const pts = [
      { x: p.x, y: p.y, id: 1 },
      { x: p.x + 4, y: p.y + 2, id: 2 },
      { x: p.x - 3, y: p.y - 1, id: 3 },
    ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts.map((t) => ({ ...t, x: t.x + 5 })) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const s = await snap(page);
    expect(s.captures).toBe(1);
    // page did not scroll or zoom
    expect(await page.evaluate(() => [window.scrollX, window.scrollY, window.visualViewport?.scale ?? 1])).toEqual([0, 0, 1]);
  });

  test('long-press stop pauses: no time, no frames, no sound; resume has no catch-up', async ({ page }) => {
    await open(page);
    await page.click('#start');
    await page.waitForTimeout(600);
    // a short "paw tap" on the stop button does nothing
    await page.locator('#stop').click();
    expect((await snap(page)).phase).toBe('playing');
    const box = (await page.locator('#stop').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1150);
    await page.mouse.up();
    await expect(page.locator('#pause')).toBeVisible();
    const a = await snap(page);
    expect(a.phase).toBe('paused');
    expect(a.voices).toBe(0);
    await page.waitForTimeout(1500);
    const b = await snap(page);
    expect(b.elapsed).toBe(a.elapsed);
    expect(b.frames).toBe(a.frames);
    expect(b.time).toBe(a.time);
    await expect.poll(async () => (await snap(page)).ctxState).toBe('suspended');
    await page.click('#resume');
    await page.waitForTimeout(300);
    const c = await snap(page);
    expect(c.phase).toBe('playing');
    // world advanced by roughly the wall time since resume, not by the paused 1.5 s
    expect(c.time - b.time).toBeLessThan(0.6);
    expect(c.elapsed - b.elapsed).toBeLessThan(0.6);
  });

  test('hidden tab pauses automatically', async ({ page }) => {
    await open(page);
    await page.click('#start');
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const s = await snap(page);
    expect(s.phase).toBe('paused');
    expect(s.voices).toBe(0);
    await expect(page.locator('#pause-reason')).toContainText('自動暫停');
  });

  test('time up: everything stops, end screen shows, no automatic next round', async ({ page }) => {
    await open(page, 'test&seed=3&duration=3');
    await page.click('#start');
    await expect(page.locator('#end')).toBeVisible({ timeout: 8000 });
    const a = await snap(page);
    expect(a.phase).toBe('ended');
    expect(a.elapsed).toBeCloseTo(3, 1);
    expect(a.spawningStopped).toBe(true);
    expect(a.voices).toBe(0);
    await expect(page.locator('#end-title')).toHaveText('時間到！');
    await expect(page.locator('#end')).toContainText('實體玩具');
    await page.waitForTimeout(1500);
    const b = await snap(page);
    expect(b.frames).toBe(a.frames);
    expect(b.time).toBe(a.time);
    expect(b.phase).toBe('ended');
    expect(b.ctxState).not.toBe('running');
    await expect(page.locator('#stop')).toBeHidden();
    await page.click('#again');
    await expect(page.locator('#menu')).toBeVisible();
  });

  test('repeated start/end does not leak event listeners', async ({ page }) => {
    await open(page);
    const base = (await snap(page)).listeners;
    for (let i = 0; i < 5; i++) {
      await page.click('#start');
      await page.waitForTimeout(150);
      expect((await snap(page)).listeners).toBeGreaterThan(base);
      await page.keyboard.press('Escape');
      await page.click('#quit');
      await page.click('#again');
    }
    expect((await snap(page)).listeners).toBe(base);
  });

  test('sound events are played with a capped number of voices', async ({ page }) => {
    await open(page, 'test&seed=8', { count: 3, speed: 'fast', sound: true, volume: 0.3, mode: 'sound' });
    await page.click('#start');
    let maxVoices = 0;
    for (let i = 0; i < 25; i++) {
      await page.waitForTimeout(200);
      maxVoices = Math.max(maxVoices, (await snap(page)).voices);
    }
    const played = await page.evaluate(() => (window as any).__catHunt.audio.played);
    expect(played.step).toBeGreaterThan(5);
    expect(played.squeak + played.rustle).toBeGreaterThan(0);
    expect(maxVoices).toBeLessThanOrEqual(6);
  });

  test('sound off: nothing is played', async ({ page }) => {
    await open(page, 'test&seed=8', { sound: false });
    await page.click('#start');
    await page.waitForTimeout(2500);
    const played = await page.evaluate(() => (window as any).__catHunt.audio.played);
    expect(played).toEqual({ squeak: 0, step: 0, rustle: 0 });
  });

  test('window resize keeps mice inside the play area', async ({ page }) => {
    // Fullscreen would lock the window size; test the full-window fallback layout instead.
    await page.addInitScript(() => (Element.prototype.requestFullscreen = () => Promise.reject(new Error('off'))));
    await open(page, 'test&seed=4', { count: 3 });
    await page.click('#start');
    for (const [w, h] of [[1280, 720], [500, 900], [900, 400], [1280, 720]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(700);
      const s = await snap(page);
      expect(s.area.w).toBe(w);
      for (const m of s.mice) {
        if (!m.visible) continue;
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(m.x).toBeLessThanOrEqual(s.area.w);
        expect(m.y).toBeLessThanOrEqual(s.area.h);
      }
    }
  });
});
