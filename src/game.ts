import type { AudioEngine } from './audio';
import { PlayClock } from './clock';
import { TUNING } from './config';
import { listen } from './listeners';
import { WakeLock, enterFullscreen, exitFullscreen, safeAreaInsets } from './platform';
import { Renderer } from './render/scene';
import { randomSeed } from './rng';
import type { Settings } from './settings';
import type { TrialStats } from './trials';
import { World } from './world';

export type Phase = 'menu' | 'playing' | 'paused' | 'ended';
export type PauseReason = 'owner' | 'hidden';

export interface GameOptions {
  /** Fixed seed for reproducible runs (tests). */
  seed?: number;
  /** Override the session length in seconds (tests only). */
  durationSec?: number;
  /** Keep a log of sound events with the emitting mouse's motion (tests only). */
  recordEvents?: boolean;
}

export type SessionKind = 'play' | 'trial';

export interface EventLogEntry {
  type: string;
  t: number;
  state: string;
  speed: number;
  visible: boolean;
  hidden: boolean;
}

/**
 * Owns one play session at a time: world + clock + render loop + input + audio routing.
 * All session listeners share one AbortController, removed on end().
 */
export class Game {
  phase: Phase = 'menu';
  pauseReason: PauseReason | null = null;
  world: World | null = null;
  clock: PlayClock | null = null;
  readonly renderer: Renderer;
  readonly wakeLock = new WakeLock();
  onPhase: (phase: Phase) => void = () => {};
  frames = 0;
  kind: SessionKind = 'play';
  settings: Settings | null = null;
  taps = 0;
  firstTapSec: number | null = null;
  readonly eventLog: EventLogEntry[] = [];

  private session: AbortController | null = null;
  private raf = 0;
  private lastT: number | null = null;
  private frameEma = 16.7;
  private slowFor = 0;
  /** Safe play area inside the canvas (CSS px). */
  area = { x: 0, y: 0, w: 1, h: 1 };
  private pointersDown = new Set<number>();

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly safeProbe: HTMLElement,
    readonly audio: AudioEngine,
    private readonly opts: GameOptions = {},
  ) {
    this.renderer = new Renderer(canvas);
    this.measure();
    this.renderer.draw(null, 0);
  }

  setLook(s: Pick<Settings, 'theme' | 'contrast' | 'mouseColor'>) {
    this.renderer.setLook(s.theme, s.contrast, s.mouseColor);
    if (this.phase === 'paused' && this.world) this.renderer.draw(this.world, this.world.time, this.area);
    else if (this.phase !== 'playing') this.renderer.draw(null, 0);
  }

  /** Measured numbers for the current/last session (cat reaction test). */
  stats(): TrialStats {
    return {
      elapsed: this.clock?.elapsed ?? 0,
      taps: this.taps,
      captures: this.world?.captures ?? 0,
      firstTapSec: this.firstTapSec,
    };
  }

  /** Must run inside the owner's tap handler (fullscreen + audio unlock need a gesture). */
  start(settings: Settings, kind: SessionKind = 'play') {
    if (this.phase === 'playing' || this.phase === 'paused') this.end();
    this.teardown();
    enterFullscreen();
    this.wakeLock.acquire();
    if (settings.sound) this.audio.unlock();
    this.audio.setEnabled(settings.sound);
    this.audio.setVolume(settings.volume);

    this.kind = kind;
    this.settings = settings;
    this.taps = 0;
    this.firstTapSec = null;
    this.eventLog.length = 0;
    this.renderer.setLook(settings.theme, settings.contrast, settings.mouseColor);
    this.measure();
    this.world = new World({
      seed: this.opts.seed ?? randomSeed(),
      width: this.area.w,
      height: this.area.h,
      sizePct: settings.sizePct,
      speed: settings.speed,
      count: settings.count,
      mode: settings.mode,
    });
    const length = kind === 'trial' ? settings.trialSec : settings.durationMin * 60;
    this.clock = new PlayClock(this.opts.durationSec ?? length);
    this.attach();
    this.setPhase('playing');
    this.audio.start();
    this.lastT = null;
    this.loop();
  }

  pause(reason: PauseReason = 'owner') {
    if (this.phase !== 'playing') return;
    this.pauseReason = reason;
    this.stopLoop();
    this.audio.halt();
    this.pointersDown.clear();
    this.setPhase('paused');
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.pauseReason = null;
    this.wakeLock.reacquire();
    // No catch-up: the next frame starts with dt = 0, nothing queued is replayed.
    this.lastT = null;
    this.world?.drainEvents();
    this.setPhase('playing');
    this.audio.start();
    this.loop();
  }

  /** Time is up or the owner ended the game: stop spawning, animation and every sound. */
  end() {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.world?.stopSpawning();
    this.world?.drainEvents();
    this.stopLoop();
    this.audio.halt();
    this.wakeLock.release();
    exitFullscreen();
    this.detach();
    this.renderer.draw(null, 0);
    this.setPhase('ended');
  }

  backToMenu() {
    this.teardown();
    this.setPhase('menu');
  }

  private teardown() {
    this.stopLoop();
    this.detach();
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.onPhase(p);
  }

  private loop() {
    this.stopLoop();
    const frame = (t: number) => {
      this.raf = 0;
      if (this.phase !== 'playing') return;
      const dt = this.lastT === null ? 0 : (t - this.lastT) / 1000;
      this.lastT = t;
      this.tick(dt);
      if (this.phase === 'playing') this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private stopLoop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** One frame. Public for deterministic tests. */
  tick(dt: number) {
    const world = this.world;
    const clock = this.clock;
    if (!world || !clock || this.phase !== 'playing') return;
    this.frames++;
    clock.tick(dt);
    world.update(dt);
    for (const e of world.drainEvents()) {
      if (this.opts.recordEvents) {
        const m = world.mice[e.mouseId];
        this.eventLog.push({ type: e.type, t: world.time, state: m.state, speed: Math.abs(m.speed), visible: m.visible, hidden: m.hidden });
        if (this.eventLog.length > 2000) this.eventLog.shift();
      }
      this.audio.handle(e, world.width);
    }
    if (clock.done) {
      this.end();
      return;
    }
    this.watchPerformance(dt);
    this.draw();
  }

  private draw() {
    if (this.world) this.renderer.draw(this.world, this.world.time, this.area);
  }

  private watchPerformance(dt: number) {
    if (dt <= 0 || dt > 0.25) return;
    this.frameEma += (dt * 1000 - this.frameEma) * 0.05;
    if (this.renderer.quality >= 1 && this.frameEma > TUNING.lowPerfFrameMs) {
      this.slowFor += dt;
      if (this.slowFor > 3) {
        this.renderer.setQuality(0);
        this.measure();
      }
    } else {
      this.slowFor = 0;
    }
  }

  /** Canvas fills the window; mice live inside the safe area. */
  measure() {
    // The canvas is position:fixed inset:0, so its box is the real visible window
    // (follows Safari's dynamic toolbar, rotation and desktop window resizes).
    const box = this.canvas.getBoundingClientRect();
    const w = box.width || window.innerWidth;
    const h = box.height || window.innerHeight;
    this.renderer.resize(w, h);
    const i = safeAreaInsets(this.safeProbe);
    this.area = { x: i.left, y: i.top, w: Math.max(50, w - i.left - i.right), h: Math.max(50, h - i.top - i.bottom) };
    this.world?.resize(this.area.w, this.area.h);
  }

  private toLocal(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.renderer.width - this.area.x,
      y: ((e.clientY - rect.top) / rect.height) * this.renderer.height - this.area.y,
    };
  }

  private attach() {
    this.detach();
    const ac = new AbortController();
    this.session = ac;
    const s = ac.signal;
    const c = this.canvas;

    listen(c, 'pointerdown', (ev) => {
      const e = ev as PointerEvent;
      e.preventDefault();
      if (this.phase !== 'playing' || !this.world) return;
      this.pointersDown.add(e.pointerId);
      try {
        c.setPointerCapture?.(e.pointerId);
      } catch {
        /* synthetic events can't be captured */
      }
      this.taps++;
      if (this.firstTapSec === null) this.firstTapSec = this.clock?.elapsed ?? 0;
      this.world.touch(this.toLocal(e));
    }, s, { passive: false });
    // A paw that slides across the mouse also counts (capture only, no extra scare).
    listen(c, 'pointermove', (ev) => {
      const e = ev as PointerEvent;
      if (this.phase !== 'playing' || !this.world || !this.pointersDown.has(e.pointerId)) return;
      this.world.touch(this.toLocal(e), false);
    }, s);
    const up = (ev: Event) => this.pointersDown.delete((ev as PointerEvent).pointerId);
    listen(c, 'pointerup', up, s);
    listen(c, 'pointercancel', up, s);
    listen(c, 'lostpointercapture', up, s);
    // Block scrolling, pinch-zoom, double-tap zoom, long-press menus inside the play area.
    const block = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };
    listen(c, 'touchstart', block, s, { passive: false });
    listen(c, 'touchmove', block, s, { passive: false });
    listen(c, 'contextmenu', block, s);
    listen(c, 'dblclick', block, s);
    listen(document, 'gesturestart', block, s, { passive: false });

    listen(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.pause('hidden');
      else this.wakeLock.reacquire();
    }, s);
    listen(window, 'pagehide', () => this.pause('hidden'), s);

    const onResize = () => {
      this.measure();
      if (this.phase === 'paused' && this.world) this.renderer.draw(this.world, this.world.time, this.area);
    };
    listen(window, 'resize', onResize, s);
    listen(window, 'orientationchange', onResize, s);
    listen(window.visualViewport, 'resize', onResize, s);
    listen(window.visualViewport, 'scroll', onResize, s);
    listen(screen.orientation, 'change', onResize, s);
    listen(window, 'keydown', (ev) => {
      const k = (ev as KeyboardEvent).key;
      if (k === 'Escape' || k === ' ') {
        if (this.phase === 'playing') this.pause('owner');
      }
    }, s);
  }

  private detach() {
    this.session?.abort();
    this.session = null;
    this.pointersDown.clear();
  }
}
