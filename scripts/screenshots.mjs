// M01.1 documentation screenshots: menu + game on six screens, a prey-size comparison sheet and
// a colour/contrast sheet. Usage: node scripts/screenshots.mjs <url> <outDir>
// (url = a running build with ?test support, e.g. http://localhost:4173/Cat-game/)
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://localhost:4173/Cat-game/';
const out = resolve(process.argv[3] ?? 'docs/media/m01.1');
mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  ['phone-portrait', 390, 844, 3],
  ['phone-landscape', 844, 390, 3],
  ['tablet-portrait', 768, 1024, 2],
  ['tablet-landscape', 1024, 768, 2],
  ['tablet-pro-portrait', 1024, 1366, 2],
  ['desktop', 1920, 1080, 1],
];

const browser = await chromium.launch();

async function page(w, h, dpr, settings) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await ctx.addInitScript((s) => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error('off'));
    if (s) localStorage.setItem('catHunt.settings.v2', JSON.stringify(s));
  }, settings ?? null);
  const p = await ctx.newPage();
  await p.goto(`${url}?test&seed=11`);
  await p.waitForSelector('#start');
  await p.waitForTimeout(600);
  return p;
}

/** Start, then hold mouse `i` still at (fx, fy) of the play area facing `heading`. */
async function startAndPose(p, poses) {
  await p.click('#start');
  await p.waitForTimeout(1200);
  await p.evaluate((poses) => {
    const w = window.__catHunt.game.world;
    poses.forEach(([fx, fy, heading], i) => {
      const m = w.mice[i];
      if (!m) return;
      m.place(w.width * fx, w.height * fy, heading);
      m.enter('FREEZE', { dur: 60 });
      m.speed = 0;
      m.alpha = 1;
    });
  }, poses);
  await p.waitForTimeout(400);
}

// 1) Six screens: menu and game (default 20 % size).
for (const [name, w, h, dpr] of VIEWPORTS) {
  const p = await page(w, h, Math.min(dpr, 2), { sizePct: 20, count: 2 });
  await p.screenshot({ path: `${out}/menu-${name}.jpg`, quality: 82 });
  await startAndPose(p, [
    [0.42, 0.45, -0.5],
    [0.7, 0.75, 2.4],
  ]);
  await p.screenshot({ path: `${out}/game-${name}.jpg`, quality: 82 });
  await p.context().close();
}

// Test-mode tab and its end screen (desktop).
{
  const p = await page(1366, 900, 1, { sizePct: 20 });
  await p.click('input[name=menuTab][value=test] + span');
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/menu-test-mode.jpg`, quality: 82 });
  await p.context().close();
}

// 2) Size comparison: the same phone screen with each preset.
const SIZES = [6, 10, 15, 20, 28];
const sizeShots = [];
for (const pct of SIZES) {
  const p = await page(390, 844, 2, { sizePct: pct, count: 1 });
  await startAndPose(p, [[0.5, 0.5, -Math.PI / 2]]);
  const file = `${out}/size-${pct}.png`;
  await p.screenshot({ path: file });
  sizeShots.push([pct, file]);
  await p.context().close();
}
await sheet(
  '獵物大小比較（390×844 手機直向，身體長度占螢幕短邊 %，不含尾巴）',
  sizeShots.map(([pct, f]) => [`${pct}%${{ 6: ' 極小', 10: ' 小型', 15: ' 中型', 20: ' 大型（預設）', 28: ' 特大' }[pct]}`, f]),
  `${out}/size-comparison.jpg`,
  195,
);

// 3) Colour / contrast: crops around one mouse for each floor × coat.
const colourShots = [];
for (const theme of ['light', 'dark']) {
  for (const contrast of ['normal', 'high']) {
    for (const mouseColor of ['auto', 'gray', 'brown', 'white', 'dark']) {
      const p = await page(600, 600, 1, { sizePct: 28, count: 1, theme, contrast, mouseColor });
      await startAndPose(p, [[0.5, 0.5, -0.6]]);
      const file = `${out}/col-${theme}-${contrast}-${mouseColor}.png`;
      await p.screenshot({ path: file, clip: { x: 150, y: 150, width: 300, height: 300 } });
      colourShots.push([`${theme === 'light' ? '淺' : '深'}底${contrast === 'high' ? '高對比' : ''} · ${{ auto: '自動', gray: '灰', brown: '棕', white: '白', dark: '深' }[mouseColor]}`, file]);
      await p.context().close();
    }
  }
}
await sheet('地面 × 老鼠顏色（自動＝與地面相反；太接近時加外框）', colourShots, `${out}/colour-variants.jpg`, 150, 5);

await browser.close();
console.log('screenshots written to', out);

/** Lay images out on an HTML page (CJK labels render with the browser's fonts) and capture it. */
async function sheet(title, items, file, cellW, cols = items.length) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const cells = items
    .map(([label, f]) => `<figure><img src="data:image/png;base64,${readFileSync(f).toString('base64')}"><figcaption>${label}</figcaption></figure>`)
    .join('');
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:14px;background:#fff;font:14px/1.4 'Noto Sans CJK TC','Noto Sans TC',sans-serif;color:#222;width:max-content}
    h1{font-size:15px;margin:0 0 10px}
    .g{display:grid;grid-template-columns:repeat(${cols},${cellW}px);gap:10px}
    figure{margin:0} img{width:100%;display:block;border:1px solid #ccc;border-radius:6px}
    figcaption{text-align:center;margin-top:4px;font-size:13px}
  </style><h1>${title}</h1><div class="g">${cells}</div>`);
  await p.waitForTimeout(200);
  let box = await p.locator('body').boundingBox();
  await p.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
  await p.waitForTimeout(100);
  box = await p.locator('body').boundingBox();
  await p.screenshot({ path: file, clip: { x: 0, y: 0, width: Math.ceil(box.width), height: Math.ceil(box.height) }, type: 'jpeg', quality: 85 });
  await ctx.close();
}
