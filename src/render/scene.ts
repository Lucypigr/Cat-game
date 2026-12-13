import { TUNING, type MouseColor } from '../config';
import { Rng } from '../rng';
import type { Cover } from '../mouse/types';
import type { World } from '../world';
import { drawMouse } from './drawMouse';
import { PALETTES, makePalette, type Palette } from './palette';

/** Canvas renderer: sizing (DPR-capped), background cache, covers and mice. */
export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  width = 0;
  height = 0;
  dpr = 1;
  /** 1 = full detail, 0 = reduced (low-end devices). */
  quality = 1;
  pal: Palette = PALETTES.light;
  private bg: HTMLCanvasElement | null = null;
  private coverShapes = new Map<number, [number, number][]>();

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
  }

  setLook(theme: 'light' | 'dark', contrast: 'normal' | 'high' = 'normal', color: MouseColor = 'auto') {
    this.pal = makePalette(theme, contrast, color);
    this.bg = null;
  }

  /**
   * Match the canvas backing store to its CSS size. The pixel ratio is capped (maxDpr) and the
   * total pixel count is kept within a budget so big HiDPI desktops don't overload the GPU.
   */
  resize(cssW: number, cssH: number) {
    const w = Math.max(1, Math.round(cssW));
    const h = Math.max(1, Math.round(cssH));
    const cap = this.quality >= 1 ? TUNING.maxDpr : 1;
    const budget = Math.sqrt(TUNING.maxCanvasPixels / (w * h));
    const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, cap, budget));
    if (w === this.width && h === this.height && dpr === this.dpr) return false;
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.bg = null;
    return true;
  }

  setQuality(q: number) {
    if (q === this.quality) return;
    this.quality = q;
    const w = this.width;
    const h = this.height;
    this.width = 0;
    this.resize(w, h);
  }

  private background(): HTMLCanvasElement {
    if (this.bg) return this.bg;
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d')!;
    g.fillStyle = this.pal.bg;
    g.fillRect(0, 0, c.width, c.height);
    // Very soft vignette: no texture, no pattern (low visual noise).
    const r = Math.hypot(c.width, c.height) / 2;
    const v = g.createRadialGradient(c.width / 2, c.height / 2, r * 0.55, c.width / 2, c.height / 2, r * 1.05);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, this.pal.bgEdge);
    g.fillStyle = v;
    g.fillRect(0, 0, c.width, c.height);
    this.bg = c;
    return c;
  }

  clear() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background(), 0, 0);
  }

  /** Draw the floor, then the world translated into the safe play area. */
  draw(world: World | null, time: number, offset = { x: 0, y: 0 }) {
    this.clear();
    if (!world) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, this.dpr * offset.x, this.dpr * offset.y);
    const L = world.bodyLen;
    const detail = this.quality >= 1;
    for (const m of world.mice) if (m.underCover) drawMouse(ctx, m, L, this.pal, time, detail);
    for (const c of world.covers) this.drawCover(c);
    for (const m of world.mice) if (!m.underCover) drawMouse(ctx, m, L, this.pal, time, detail);
  }

  private coverShape(c: Cover): [number, number][] {
    let s = this.coverShapes.get(c.shapeSeed);
    if (!s) {
      const r = new Rng(c.shapeSeed);
      const n = 11;
      s = [];
      const ph = r.range(0, Math.PI * 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ph;
        const k = 1 + r.range(-0.1, 0.1) + 0.05 * Math.sin(a * 3);
        s.push([Math.cos(a) * k, Math.sin(a) * k * 0.86]);
      }
      this.coverShapes.set(c.shapeSeed, s);
    }
    return s;
  }

  /** A soft cloth lying on the floor: a hiding place with an obvious edge. */
  private drawCover(c: Cover) {
    const ctx = this.ctx;
    const pts = this.coverShape(c);
    const path = (dx: number, dy: number, scale: number) => {
      const n = pts.length;
      const P = (i: number) => [c.x + dx + pts[(i + n) % n][0] * c.r * scale, c.y + dy + pts[(i + n) % n][1] * c.r * scale];
      ctx.beginPath();
      const s = P(0);
      const e = P(n - 1);
      ctx.moveTo((s[0] + e[0]) / 2, (s[1] + e[1]) / 2);
      for (let i = 0; i < n; i++) {
        const a = P(i);
        const b = P(i + 1);
        ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      }
      ctx.closePath();
    };
    path(c.r * 0.05, c.r * 0.08, 1.02);
    ctx.fillStyle = this.pal.coverShade;
    ctx.fill();
    path(0, 0, 1);
    const g = ctx.createRadialGradient(c.x - c.r * 0.3, c.y - c.r * 0.35, c.r * 0.1, c.x, c.y, c.r * 1.1);
    g.addColorStop(0, this.pal.cover);
    g.addColorStop(1, shade(this.pal.cover, -14));
    ctx.fillStyle = g;
    ctx.fill();
    // Two faint folds.
    ctx.strokeStyle = this.pal.coverFold;
    ctx.lineWidth = Math.max(1, c.r * 0.035);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x - c.r * 0.55, c.y - c.r * 0.1);
    ctx.quadraticCurveTo(c.x - c.r * 0.1, c.y + c.r * 0.12, c.x + c.r * 0.45, c.y - c.r * 0.02);
    ctx.moveTo(c.x - c.r * 0.25, c.y + c.r * 0.38);
    ctx.quadraticCurveTo(c.x + c.r * 0.05, c.y + c.r * 0.5, c.x + c.r * 0.35, c.y + c.r * 0.36);
    ctx.stroke();
  }
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.min(255, Math.max(0, v + amt));
  const r = ch(n >> 16);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `rgb(${r},${g},${b})`;
}
