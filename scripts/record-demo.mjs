// Records a ~20 s gameplay clip + screenshots from a running build.
// Usage: node scripts/record-demo.mjs http://localhost:4173/Cat-game/ docs/media
// Taps are real pointer events; a translucent dot is drawn (recording only) to show where the "paw" landed.
import { chromium } from '@playwright/test';
import { mkdirSync, renameSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:4173/Cat-game/';
const out = process.argv[3] ?? 'docs/media';
mkdirSync(out, { recursive: true });
const W = 960;
const H = 600;

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function page(ctxOpts, settings) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, ...ctxOpts });
  await ctx.addInitScript((s) => localStorage.setItem('catHunt.settings.v1', JSON.stringify(s)), settings);
  // Headless fullscreen would resize the recorded viewport; the game falls back to full-window.
  await ctx.addInitScript(() => (Element.prototype.requestFullscreen = () => Promise.reject(new Error('disabled for recording'))));
  const p = await ctx.newPage();
  return { ctx, p };
}
const st = (p) =>
  p.evaluate(() => {
    const g = window.__catHunt.game;
    return { area: g.area, mice: g.world.mice.map((m) => ({ x: m.x, y: m.y, state: m.state, catchable: m.catchable, hidden: m.hidden })) };
  });
async function pawTap(p, x, y) {
  await p.evaluate(([x, y]) => {
    const d = document.createElement('div');
    d.style.cssText = `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(61,90,128,.35);pointer-events:none;z-index:99;transition:opacity .6s;`;
    document.body.appendChild(d);
    setTimeout(() => (d.style.opacity = '0'), 250);
    setTimeout(() => d.remove(), 900);
  }, [x, y]);
  await p.mouse.click(x, y);
}
async function tapMouse(p, i, lead = 0) {
  for (let k = 0; k < 40; k++) {
    const s = await st(p);
    const m = s.mice[i];
    if (m.catchable && m.state !== 'SCURRY') {
      await pawTap(p, m.x + s.area.x, m.y + s.area.y);
      return true;
    }
    await p.waitForTimeout(100);
  }
  return false;
}

// ── 1. Video ──
{
  const { ctx, p } = await page({ recordVideo: { dir: out, size: { width: W, height: H } } }, { count: 2, size: 'large', theme: 'light', durationMin: 1 });
  await p.goto(`${base}?test&seed=2024`);
  await p.waitForTimeout(1200);
  await p.click('#start');
  await p.waitForTimeout(3500); // explore: walk / scurry / freeze
  // Ask mouse 1 to hide now so the clip is sure to show it (it also hides on its own).
  await p.evaluate(() => window.__catHunt.game.world.mice[1].enter('HIDE'));
  await p.waitForTimeout(2500);
  await p.screenshot({ path: join(out, 'hide.png') });
  await tapMouse(p, 0);
  await p.waitForTimeout(450);
  await p.screenshot({ path: join(out, 'caught.png') });
  await p.waitForTimeout(3500); // respawn
  await p.waitForTimeout(2500);
  await tapMouse(p, 1);
  await p.waitForTimeout(3800);
  await p.screenshot({ path: join(out, 'respawn.png') });
  await tapMouse(p, 0);
  await p.waitForTimeout(2500);
  const v = p.video();
  await ctx.close();
  const path = await v.path();
  renameSync(path, join(out, 'demo.webm'));
}

// ── 2. Screenshots ──
{
  const { ctx, p } = await page({ deviceScaleFactor: 2 }, { count: 3, theme: 'dark', size: 'medium' });
  await p.goto(`${base}?test&seed=7`);
  await p.click('#start');
  await p.waitForTimeout(3000);
  await p.screenshot({ path: join(out, 'play-dark.png') });
  await ctx.close();
}
{
  const { ctx, p } = await page({ deviceScaleFactor: 2 }, { count: 1, theme: 'light', size: 'large' });
  await p.goto(`${base}?test&seed=31`);
  await p.screenshot({ path: join(out, 'menu.png') });
  await p.click('#start');
  await p.waitForTimeout(2200);
  await p.screenshot({ path: join(out, 'play-light.png') });
  const s = await st(p);
  const m = s.mice[0];
  await p.screenshot({ path: join(out, 'mouse-closeup.png'), clip: { x: Math.max(0, m.x + s.area.x - 110), y: Math.max(0, m.y + s.area.y - 110), width: 220, height: 220 } });
  await p.keyboard.press('Escape');
  await p.screenshot({ path: join(out, 'paused.png') });
  await p.click('#quit');
  await p.screenshot({ path: join(out, 'end.png') });
  await ctx.close();
}
await browser.close();
console.log(readdirSync(out));
