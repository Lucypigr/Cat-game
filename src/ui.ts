import { AudioEngine } from './audio';
import { formatTime } from './clock';
import type { Game, Phase } from './game';
import { loadSettings, sanitize, saveSettings, type Settings } from './settings';

const HOLD_MS = 1000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Owner-facing DOM: settings menu, long-press stop button, pause and end screens. */
export class OwnerUI {
  settings: Settings;
  private form = $<HTMLFormElement>('settings');
  private menu = $('menu');
  private stop = $<HTMLButtonElement>('stop');
  private pauseEl = $('pause');
  private endEl = $('end');
  private holdTimer = 0;
  private holdStart = 0;
  private holdRaf = 0;

  constructor(private game: Game) {
    this.settings = loadSettings();
    this.fillForm();
    this.applyTheme();
    game.onPhase = (p) => this.render(p);

    this.form.addEventListener('change', () => this.readForm());
    $<HTMLInputElement>('volume').addEventListener('input', () => this.readForm());
    $('preview').addEventListener('click', () => {
      // Tap = gesture: unlock audio, then play the sample set.
      this.game.audio.setVolume(this.settings.volume);
      this.game.audio.unlock().then(() => {
        this.showAudioNote();
        this.game.audio.preview();
      });
    });
    $('start').addEventListener('click', () => this.game.start(this.settings));
    $('resume').addEventListener('click', () => this.game.resume());
    $('quit').addEventListener('click', () => this.game.end());
    $('again').addEventListener('click', () => this.game.backToMenu());
    this.bindStopButton();
    if (!AudioEngine.supported()) this.note('此瀏覽器不支援 Web Audio，遊戲將以靜音進行。');
    this.render('menu');
  }

  private fillForm() {
    const s = this.settings;
    for (const [key, value] of Object.entries(s)) {
      const radio = this.form.querySelector<HTMLInputElement>(`input[name="${key}"][value="${value}"]`);
      if (radio) radio.checked = true;
    }
    $<HTMLInputElement>('sound').checked = s.sound;
    $<HTMLInputElement>('volume').value = String(Math.round(s.volume * 100));
    this.syncSoundControls();
  }

  private readForm() {
    const fd = new FormData(this.form);
    const raw: Record<string, unknown> = {};
    for (const key of ['durationMin', 'speed', 'size', 'count', 'theme']) {
      const v = fd.get(key);
      raw[key] = v !== null && /^\d+$/.test(String(v)) ? Number(v) : v;
    }
    raw.sound = $<HTMLInputElement>('sound').checked;
    raw.volume = Number($<HTMLInputElement>('volume').value) / 100;
    this.settings = sanitize(raw);
    saveSettings(this.settings);
    this.applyTheme();
    this.syncSoundControls();
    this.game.audio.setVolume(this.settings.volume);
  }

  private syncSoundControls() {
    const on = this.settings.sound;
    $<HTMLInputElement>('volume').disabled = !on;
    $<HTMLButtonElement>('preview').disabled = !on;
    $('volume').closest('.vol')?.classList.toggle('disabled', !on);
    $('volume-out').textContent = `${Math.round(this.settings.volume * 100)}%`;
  }

  private applyTheme() {
    document.body.dataset.theme = this.settings.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', this.settings.theme === 'dark' ? '#272b30' : '#e8e1d4');
    this.game.setTheme(this.settings.theme);
  }

  private note(text: string) {
    const el = $('audio-note');
    el.textContent = text;
    el.hidden = !text;
  }

  private showAudioNote() {
    const st = this.game.audio.status;
    if (st.state === 'error' || st.failed) {
      this.note(st.loaded ? '部分鼠鳴音效無法載入，將以其餘音效播放。' : '鼠鳴音效無法載入；只會播放合成的腳步聲與沙沙聲。');
    } else this.note('');
  }

  private render(p: Phase) {
    this.menu.hidden = p !== 'menu';
    this.stop.hidden = p !== 'playing';
    this.pauseEl.hidden = p !== 'paused';
    this.endEl.hidden = p !== 'ended';
    this.cancelHold();
    if (p === 'paused') {
      $('pause-reason').textContent = this.game.pauseReason === 'hidden' ? '切換到其他畫面時會自動暫停，聲音與動作都已停止。' : '聲音與動作都已停止。';
      $('pause-remaining').textContent = formatTime(this.game.clock?.remaining ?? 0);
      $<HTMLButtonElement>('resume').focus({ preventScroll: true });
    }
    if (p === 'ended') {
      const c = this.game.clock;
      const w = this.game.world;
      $('end-title').textContent = c?.done ? '時間到！' : '遊戲結束';
      $('end-stats').textContent = c && w ? `有效遊玩 ${formatTime(c.elapsed)} · 捕獲 ${w.captures} 次` : '';
    }
    if (p === 'menu') this.showAudioNote();
  }

  /** Long-press (≈1 s) to pause: a paw tap is far shorter, the owner only needs one second. */
  private bindStopButton() {
    const b = this.stop;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      this.holdStart = performance.now();
      const tick = () => {
        const p = Math.min(1, (performance.now() - this.holdStart) / HOLD_MS);
        b.style.setProperty('--p', String(p));
        if (p < 1) this.holdRaf = requestAnimationFrame(tick);
      };
      this.holdRaf = requestAnimationFrame(tick);
      this.holdTimer = window.setTimeout(() => {
        this.cancelHold();
        this.game.pause('owner');
      }, HOLD_MS);
    });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
      b.addEventListener(t, () => this.cancelHold());
    }
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    // Keyboard activation (owner at a computer) pauses straight away.
    b.addEventListener('click', (e) => {
      if (e.detail === 0) this.game.pause('owner');
    });
  }

  private cancelHold() {
    clearTimeout(this.holdTimer);
    cancelAnimationFrame(this.holdRaf);
    this.holdTimer = 0;
    this.stop.style.setProperty('--p', '0');
  }
}
