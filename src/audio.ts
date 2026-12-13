import { TUNING } from './config';
import type { GameEvent } from './mouse/types';
import { Rng } from './rng';

/** Real recordings (CC0, see ASSET_CREDITS.md). Patter and rustle are synthesised below. */
export const SQUEAK_FILES = ['squeak-1.wav', 'squeak-2.wav', 'squeak-3.wav', 'squeak-4.wav', 'squeak-5.wav'];

type Ctor = typeof AudioContext;

export interface AudioStatus {
  state: 'off' | 'loading' | 'ready' | 'error';
  loaded: number;
  failed: number;
  errors: string[];
  durations: number[];
}

interface Voice {
  src: AudioScheduledSourceNode[];
  gain: GainNode;
  end: number;
}

/**
 * Event-driven sound: every sound is triggered by something a mouse does.
 * - AudioContext is created/resumed only from an owner's tap (autoplay rules).
 * - Each voice has its own fade in/out envelope; a limiter guards the output.
 * - Voice count and footstep rate are capped; nothing loops, no background music.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private squeaks: AudioBuffer[] = [];
  private noise: AudioBuffer | null = null;
  private voices = new Set<Voice>();
  private loading: Promise<void> | null = null;
  private stepTimes: number[] = [];
  private rng = new Rng(0xa11ce);
  private enabled = true;
  private volume: number = TUNING.sound.defaultVolume;
  private active = false;
  readonly status: AudioStatus = { state: 'off', loaded: 0, failed: 0, errors: [], durations: [] };
  played = { squeak: 0, step: 0, rustle: 0 };

  constructor(private baseUrl: string) {}

  static supported(): boolean {
    return typeof window !== 'undefined' && !!(window.AudioContext || (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext);
  }

  /** Must be called from inside a user gesture handler (tap on 開始 / 試聽). */
  unlock(): Promise<void> {
    if (!AudioEngine.supported()) {
      this.status.state = 'error';
      this.status.errors.push('Web Audio not supported');
      return Promise.resolve();
    }
    if (!this.ctx) {
      // iOS: let sound play even if the ringer switch is on silent (owner chose sound on).
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      try {
        if (nav.audioSession) nav.audioSession.type = 'playback';
      } catch {
        /* ignore */
      }
      const C: Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: Ctor }).webkitAudioContext;
      const ctx = new C();
      this.ctx = ctx;
      const bus = ctx.createGain();
      bus.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 12000;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.15;
      bus.connect(lp).connect(limiter).connect(ctx.destination);
      this.bus = bus;
      this.noise = makeNoise(ctx, this.rng);
    }
    const resumed = this.ctx.state === 'suspended' ? this.ctx.resume().catch(() => undefined) : Promise.resolve();
    // A silent one-sample buffer inside the gesture fully unlocks iOS Safari.
    try {
      const b = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.ctx.destination);
      s.start();
    } catch {
      /* ignore */
    }
    return Promise.all([resumed, this.load()]).then(() => undefined);
  }

  private load(): Promise<void> {
    if (this.loading) return this.loading;
    const ctx = this.ctx!;
    this.status.state = 'loading';
    this.loading = Promise.all(
      SQUEAK_FILES.map(async (f, i) => {
        try {
          const res = await fetch(`${this.baseUrl}audio/${f}`);
          if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
          const data = await res.arrayBuffer();
          const buf = await decode(ctx, data);
          this.squeaks[i] = buf;
          this.status.durations[i] = buf.duration;
          this.status.loaded++;
        } catch (e) {
          this.status.failed++;
          this.status.errors.push(String((e as Error)?.message ?? e));
        }
      }),
    ).then(() => {
      this.squeaks = this.squeaks.filter(Boolean);
      this.status.state = this.status.failed && !this.status.loaded ? 'error' : 'ready';
    });
    return this.loading;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.stopAll();
    this.applyGain();
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    this.applyGain();
  }

  /** Perceptual curve; 0.3 (default) → about −14 dB before per-sound gains. */
  private busGain() {
    return this.enabled && this.active ? Math.pow(this.volume, 1.7) * 0.9 : 0;
  }

  private applyGain() {
    if (!this.ctx || !this.bus) return;
    const now = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(this.bus.gain.value, now);
    this.bus.gain.setTargetAtTime(this.busGain(), now, 0.02);
  }

  /** Start reacting to game events. */
  start() {
    this.active = true;
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => undefined);
    this.applyGain();
  }

  /** Silence immediately (short fade to avoid clicks) and drop every voice. Nothing is queued for later. */
  stopAll() {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    const now = ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(this.bus.gain.value, now);
    this.bus.gain.linearRampToValueAtTime(0, now + 0.015);
    for (const v of this.voices) {
      for (const s of v.src) {
        try {
          s.stop(now + 0.02);
        } catch {
          /* already stopped */
        }
      }
    }
    this.voices.clear();
    this.stepTimes.length = 0;
  }

  /** Pause/end/background: stop everything and suspend the context. */
  halt() {
    this.active = false;
    this.stopAll();
    const ctx = this.ctx;
    if (ctx && ctx.state === 'running') {
      setTimeout(() => {
        if (!this.active && ctx.state === 'running') ctx.suspend().catch(() => undefined);
      }, 60);
    }
  }

  get voiceCount() {
    this.prune();
    return this.voices.size;
  }

  private prune() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const v of this.voices) if (v.end <= t) this.voices.delete(v);
  }

  handle(e: GameEvent, width: number) {
    if (!this.active || !this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const pan = Math.max(-1, Math.min(1, (e.x / Math.max(1, width)) * 2 - 1)) * 0.6;
    switch (e.type) {
      case 'squeak':
        this.squeak(pan);
        break;
      case 'step':
        this.step(e.intensity, pan);
        break;
      case 'rustle':
        this.rustle(e.intensity, pan);
        break;
      case 'caught':
        // A soft, short pat — never a squeal.
        this.rustle(0.35, pan, 0.12);
        break;
    }
  }

  /** Owner preview (試聽): squeak, a few steps and a rustle at the chosen volume. */
  preview() {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    const t0 = ctx.currentTime;
    bus.gain.cancelScheduledValues(t0);
    bus.gain.setValueAtTime(bus.gain.value, t0);
    bus.gain.setTargetAtTime(Math.pow(this.volume, 1.7) * 0.9, t0, 0.01);
    this.squeak(0);
    for (let i = 0; i < 6; i++) this.step(0.8, -0.2, t0 + 0.45 + i * 0.085);
    this.rustle(0.7, 0.2, undefined, t0 + 1.15);
    if (!this.active) {
      bus.gain.setTargetAtTime(0, t0 + 1.9, 0.05);
      setTimeout(() => {
        if (!this.active && ctx.state === 'running') ctx.suspend().catch(() => undefined);
      }, 2600);
    }
  }

  private newVoice(srcs: AudioScheduledSourceNode[], gain: GainNode, end: number, steal: boolean): boolean {
    this.prune();
    if (this.voices.size >= TUNING.sound.maxVoices) {
      if (!steal) {
        for (const s of srcs) s.disconnect();
        gain.disconnect();
        return false;
      }
      // Steal the oldest voice with a quick fade.
      const oldest = [...this.voices].sort((a, b) => a.end - b.end)[0];
      const now = this.ctx!.currentTime;
      oldest.gain.gain.cancelScheduledValues(now);
      oldest.gain.gain.setTargetAtTime(0, now, 0.008);
      for (const s of oldest.src) {
        try {
          s.stop(now + 0.04);
        } catch {
          /* ignore */
        }
      }
      this.voices.delete(oldest);
    }
    this.voices.add({ src: srcs, gain, end });
    return true;
  }

  private out(pan: number): AudioNode {
    const ctx = this.ctx!;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      p.connect(this.bus!);
      return p;
    }
    return this.bus!;
  }

  private squeak(pan: number) {
    const ctx = this.ctx!;
    if (!this.squeaks.length) return;
    const buf = this.rng.pick(this.squeaks);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = this.rng.range(0.93, 1.06); // small natural variation, never shifted upward much
    const g = ctx.createGain();
    const now = ctx.currentTime;
    const peak = this.rng.range(0.45, 0.75);
    const dur = buf.duration / src.playbackRate.value;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.006);
    g.gain.setValueAtTime(peak, now + Math.max(0.01, dur - 0.03));
    g.gain.linearRampToValueAtTime(0, now + dur);
    src.connect(g).connect(this.out(pan));
    if (!this.newVoice([src], g, now + dur + 0.02, true)) return;
    src.start(now);
    src.stop(now + dur + 0.02);
    this.played.squeak++;
  }

  private step(intensity: number, pan: number, at?: number) {
    const ctx = this.ctx!;
    const now = at ?? ctx.currentTime;
    // Rate cap (all mice together).
    const wall = ctx.currentTime;
    this.stepTimes = this.stepTimes.filter((t) => wall - t < 1);
    if (this.stepTimes.length >= TUNING.sound.maxStepsPerSecond && at === undefined) return;
    this.stepTimes.push(wall);

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = this.rng.range(2200, 4200);
    bp.Q.value = this.rng.range(0.9, 1.6);
    const g = ctx.createGain();
    const len = this.rng.range(0.008, 0.018);
    const peak = (0.05 + 0.13 * intensity) * this.rng.range(0.7, 1.1);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + len);
    src.connect(bp).connect(g).connect(this.out(pan));
    if (!this.newVoice([src], g, now + len + 0.01, false)) return;
    src.start(now, this.rng.range(0, 0.9));
    src.stop(now + len + 0.01);
    this.played.step++;
  }

  private rustle(intensity: number, pan: number, length?: number, at?: number) {
    const ctx = this.ctx!;
    const now = at ?? ctx.currentTime;
    const dur = length ?? this.rng.range(0.18, 0.45);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1200;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = this.rng.range(2500, 4500);
    bp.Q.value = 0.6;
    const g = ctx.createGain();
    const peak = 0.05 + 0.1 * intensity;
    // Grainy envelope: a handful of soft swells, like fur brushing against cloth.
    g.gain.setValueAtTime(0, now);
    const grains = Math.max(2, Math.round(dur * 18));
    for (let i = 0; i < grains; i++) {
      const t = now + (i / grains) * dur;
      const env = Math.sin((i / grains) * Math.PI);
      g.gain.linearRampToValueAtTime(peak * env * this.rng.range(0.35, 1), t + 0.008);
    }
    g.gain.linearRampToValueAtTime(0, now + dur + 0.02);
    src.connect(hp).connect(bp).connect(g).connect(this.out(pan));
    if (!this.newVoice([src], g, now + dur + 0.03, false)) return;
    src.start(now, this.rng.range(0, 0.4));
    src.stop(now + dur + 0.03);
    this.played.rustle++;
  }
}

function decode(ctx: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  // Older Safari only supports the callback form.
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, (err) => reject(err ?? new Error('decode failed')));
    if (p && typeof p.then === 'function') p.then(resolve, reject);
  });
}

function makeNoise(ctx: AudioContext, rng: Rng): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 1.4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = rng.next() * 2 - 1;
  return buf;
}
