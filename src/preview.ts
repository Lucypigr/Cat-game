import { Renderer } from './render/scene';
import type { Settings } from './settings';
import { World } from './world';

/** Body length may take at most this share of the preview box before the preview is scaled down. */
const MAX_PREVIEW_SHARE = 0.55;

/**
 * Live prey preview in the owner menu: one mouse, no covers, no sound, same look, mode and speed.
 * It is drawn at the real on-screen size whenever it fits, otherwise scaled down (and says so).
 */
export class PreviewPane {
  private readonly renderer: Renderer;
  private world: World | null = null;
  private raf = 0;
  private lastT: number | null = null;
  private running = false;
  /** Real body length in the game (CSS px) and the shown/real ratio, for the caption. */
  realPx = 0;
  scale = 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gameShortSide: () => number,
    private readonly onInfo: (realPx: number, scale: number) => void,
  ) {
    this.renderer = new Renderer(canvas);
  }

  /** Rebuild for new settings (same seed: the preview looks stable while sliders move). */
  update(s: Settings) {
    const box = this.canvas.getBoundingClientRect();
    const w = Math.max(40, box.width);
    const h = Math.max(40, box.height);
    this.renderer.resize(w, h);
    this.renderer.setLook(s.theme, s.contrast, s.mouseColor);
    const unit = Math.max(1, this.gameShortSide());
    this.realPx = (unit * s.sizePct) / 100;
    const fit = (Math.min(w, h) * MAX_PREVIEW_SHARE) / this.realPx;
    this.scale = Math.min(1, fit);
    const old = this.world;
    this.world = new World({
      seed: 20240611,
      width: w,
      height: h,
      sizePct: s.sizePct,
      refUnit: unit * this.scale,
      speed: s.speed,
      count: 1,
      mode: s.mode === 'hiding' || s.mode === 'sound' ? 'natural' : s.mode,
      covers: false,
    });
    // Keep the previous position so changing a setting doesn't teleport the mouse.
    const pm = old?.mice[0];
    const nm = this.world.mice[0];
    if (pm && nm) {
      nm.place(Math.min(Math.max(pm.x, 10), w - 10), Math.min(Math.max(pm.y, 10), h - 10), pm.heading);
      nm.alpha = 1;
    }
    this.onInfo(this.realPx, this.scale);
    if (!this.running) this.renderer.draw(this.world, this.world.time);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastT = null;
    const frame = (t: number) => {
      if (!this.running) return;
      const dt = this.lastT === null ? 0 : (t - this.lastT) / 1000;
      this.lastT = t;
      if (this.world) {
        this.world.update(dt);
        this.world.drainEvents();
        this.renderer.draw(this.world, this.world.time);
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get isRunning() {
    return this.running;
  }

  get bodyPx() {
    return this.world?.bodyLen ?? 0;
  }
}
