import { AudioEngine } from './audio';
import { formatTime } from './clock';
import { MODES, TUNING } from './config';
import type { Game, Phase } from './game';
import { PreviewPane } from './preview';
import { makePalette } from './render/palette';
import { loadSettings, sanitize, saveSettings, type Settings } from './settings';
import { RATINGS, clearTrials, loadTrials, makeRecord, saveTrial, type Rating, type TrialRecord } from './trials';

const HOLD_MS = 1000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Tab = 'play' | 'test';

const SPEED_LABEL = { slow: '緩慢', natural: '自然', fast: '快速' } as const;
const COLOR_LABEL = { auto: '自動', gray: '灰', brown: '棕', white: '白', dark: '深' } as const;

/** Owner-facing DOM: settings menu (play + cat reaction test), long-press stop, pause and end screens. */
export class OwnerUI {
  settings: Settings;
  tab: Tab = 'play';
  readonly preview: PreviewPane;
  private form = $<HTMLFormElement>('settings');
  private menu = $('menu');
  private stop = $<HTMLButtonElement>('stop');
  private pauseEl = $('pause');
  private endEl = $('end');
  private holdTimer = 0;
  private holdStart = 0;
  private holdRaf = 0;
  private rating: Rating | null = null;

  constructor(private game: Game) {
    this.settings = loadSettings();
    this.preview = new PreviewPane(
      $<HTMLCanvasElement>('preview'),
      () => Math.min(this.game.area.w, this.game.area.h),
      (px, scale) => this.previewCaption(px, scale),
    );
    this.fillForm();
    this.applyLook();
    game.onPhase = (p) => this.render(p);

    this.form.addEventListener('submit', (e) => e.preventDefault());
    this.form.addEventListener('change', (e) => this.readForm(e.target as HTMLInputElement));
    $<HTMLInputElement>('volume').addEventListener('input', () => this.readForm());
    $<HTMLInputElement>('sizePct').addEventListener('input', (e) => this.readForm(e.target as HTMLInputElement));
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="menuTab"]')) {
      r.addEventListener('change', () => r.checked && this.setTab(r.value as Tab));
    }
    $('preview-sound').addEventListener('click', () => {
      // Tap = gesture: unlock audio, then play the sample set.
      this.game.audio.setVolume(this.settings.volume);
      this.game.audio.unlock().then(() => {
        this.showAudioNote();
        this.game.audio.preview();
      });
    });
    $('start').addEventListener('click', () => {
      this.preview.stop();
      this.game.start(this.settings, this.tab === 'test' ? 'trial' : 'play');
    });
    $('resume').addEventListener('click', () => this.game.resume());
    $('quit').addEventListener('click', () => this.game.end());
    $('again').addEventListener('click', () => this.game.backToMenu());
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="rating"]')) {
      r.addEventListener('change', () => {
        this.rating = r.value as Rating;
        $<HTMLButtonElement>('save-trial').disabled = false;
      });
    }
    $('save-trial').addEventListener('click', () => {
      if (!this.rating || !this.game.settings) return;
      saveTrial(makeRecord(this.game.stats(), this.game.settings, this.rating, $<HTMLInputElement>('trial-note').value.trim()));
      this.game.backToMenu();
    });
    $('skip-trial').addEventListener('click', () => this.game.backToMenu());
    $('clear-trials').addEventListener('click', () => {
      if (!loadTrials().length) return;
      if (confirm('確定要清除這台裝置上的全部測試紀錄嗎？')) {
        clearTrials();
        this.renderTrials();
      }
    });
    $('export-trials').addEventListener('click', () => this.exportTrials());
    window.addEventListener('resize', () => {
      if (this.game.phase === 'menu') this.preview.update(this.settings);
    });
    this.bindStopButton();
    if (!AudioEngine.supported()) this.note('此瀏覽器不支援 Web Audio，遊戲將以靜音進行。');
    this.render('menu');
  }

  setTab(tab: Tab) {
    this.tab = tab;
    document.body.dataset.tab = tab;
    $('start').textContent = tab === 'test' ? '開始測試' : '開始遊戲';
    const radio = document.querySelector<HTMLInputElement>(`input[name="menuTab"][value="${tab}"]`);
    if (radio) radio.checked = true;
    if (tab === 'test') this.renderTrials();
  }

  private fillForm() {
    const s = this.settings;
    for (const [key, value] of Object.entries(s)) {
      const radio = this.form.querySelector<HTMLInputElement>(`input[name="${key}"][value="${value}"]`);
      if (radio) radio.checked = true;
    }
    $<HTMLInputElement>('sound').checked = s.sound;
    $<HTMLInputElement>('volume').value = String(Math.round(s.volume * 100));
    $<HTMLInputElement>('sizePct').value = String(s.sizePct);
    this.syncControls();
  }

  private readForm(src?: HTMLInputElement) {
    const fd = new FormData(this.form);
    const raw: Record<string, unknown> = {};
    for (const key of ['durationMin', 'speed', 'count', 'theme', 'contrast', 'mouseColor', 'mode', 'trialSec']) {
      const v = fd.get(key);
      raw[key] = v !== null && /^\d+$/.test(String(v)) ? Number(v) : v;
    }
    // A preset chip sets the slider; moving the slider selects the matching chip (or none).
    if (src?.name === 'sizePreset') $<HTMLInputElement>('sizePct').value = src.value;
    raw.sizePct = Number($<HTMLInputElement>('sizePct').value);
    raw.sound = $<HTMLInputElement>('sound').checked;
    raw.volume = Number($<HTMLInputElement>('volume').value) / 100;
    this.settings = sanitize(raw);
    saveSettings(this.settings);
    this.applyLook();
    this.syncControls();
    this.game.audio.setVolume(this.settings.volume);
  }

  private syncControls() {
    const s = this.settings;
    const on = s.sound;
    $<HTMLInputElement>('volume').disabled = !on;
    $<HTMLButtonElement>('preview-sound').disabled = !on;
    $('volume').closest('.vol')?.classList.toggle('disabled', !on);
    $('volume-out').textContent = `${Math.round(s.volume * 100)}%`;
    $('sizePct-out').textContent = `${s.sizePct}%`;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="sizePreset"]')) {
      r.checked = Number(r.value) === s.sizePct;
    }
    $('mode-hint').textContent = MODES[s.mode].hint;
    const pal = makePalette(s.theme, s.contrast, s.mouseColor);
    const low = pal.contrast < TUNING.minPreyContrast;
    const note = $('contrast-note');
    note.hidden = !low;
    note.textContent = low ? '這個顏色和地面太接近，已自動加上外框；若貓咪不易看見，建議改用「自動對比」。' : '';
  }

  private applyLook() {
    const s = this.settings;
    document.body.dataset.theme = s.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', makePalette(s.theme, s.contrast).bg);
    this.game.setLook(s);
    if (this.game.phase === 'menu') this.preview.update(s);
  }

  private previewCaption(realPx: number, scale: number) {
    const s = this.settings;
    const base = `身體長度約 ${Math.round(realPx)} px（螢幕短邊 ${s.sizePct}%，不含尾巴）`;
    const extra = scale < 0.999 ? ` · 預覽縮小為 ${Math.round(scale * 100)}%` : ' · 實際大小';
    const hideNote = s.mode === 'hiding' || s.mode === 'sound' ? ' · 躲藏動作需在遊戲中觀看' : '';
    $('preview-caption').textContent = base + extra + hideNote;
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
    if (p === 'ended') this.renderEnd();
    if (p === 'menu') {
      this.showAudioNote();
      this.setTab(this.tab);
      // Wait a frame so the menu has its layout before the preview measures its box.
      requestAnimationFrame(() => {
        if (this.game.phase !== 'menu') return;
        this.preview.update(this.settings);
        this.preview.start();
      });
    } else {
      this.preview.stop();
    }
  }

  private renderEnd() {
    const c = this.game.clock;
    const trial = this.game.kind === 'trial';
    $('end-play').hidden = trial;
    $('end-test').hidden = !trial;
    if (!trial) {
      const w = this.game.world;
      $('end-title').textContent = c?.done ? '時間到！' : '遊戲結束';
      $('end-stats').textContent = c && w ? `有效遊玩 ${formatTime(c.elapsed)} · 捕獲 ${w.captures} 次` : '';
      return;
    }
    const st = this.game.stats();
    $('end-title').textContent = c?.done ? '測試結束' : '測試已停止';
    $('t-elapsed').textContent = formatTime(st.elapsed);
    $('t-taps').textContent = String(st.taps);
    $('t-captures').textContent = String(st.captures);
    $('t-first').textContent = st.firstTapSec === null ? '沒有拍擊紀錄（不代表貓咪沒有注意）' : `${st.firstTapSec.toFixed(1)} 秒`;
    this.rating = null;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="rating"]')) r.checked = false;
    $<HTMLInputElement>('trial-note').value = '';
    $<HTMLButtonElement>('save-trial').disabled = true;
  }

  private renderTrials() {
    const list = $('trial-list');
    const all = loadTrials();
    list.replaceChildren();
    if (!all.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = '尚無紀錄。選好設定後按「開始測試」，結束時記錄您看到的反應。';
      list.append(p);
      return;
    }
    for (const r of all.slice(0, 30)) list.append(this.trialRow(r));
  }

  private trialRow(r: TrialRecord): HTMLElement {
    const row = document.createElement('div');
    row.className = `trial r-${r.rating}`;
    const d = new Date(r.at);
    const when = Number.isNaN(d.getTime())
      ? ''
      : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const s = r.settings ?? ({} as TrialRecord['settings']);
    const label = RATINGS.find((x) => x.key === r.rating)?.label ?? r.rating;
    const head = document.createElement('div');
    head.className = 'trial-head';
    const b = document.createElement('strong');
    b.textContent = label;
    const t = document.createElement('span');
    t.textContent = when;
    head.append(b, t);
    const meta = document.createElement('div');
    meta.className = 'trial-meta';
    const mode = MODES[s.mode]?.label ?? '';
    const colour = COLOR_LABEL[s.mouseColor] ?? '';
    meta.textContent =
      `${s.sizePct}% · ${mode} · ${SPEED_LABEL[s.speed] ?? ''} · ${s.theme === 'dark' ? '深' : '淺'}底${s.contrast === 'high' ? '高對比' : ''} · ${colour}色 · ` +
      `${s.sound ? `聲音 ${Math.round((s.volume ?? 0) * 100)}%` : '靜音'} — ` +
      `${formatTime(r.elapsed)}、拍擊 ${r.taps}、捕獲 ${r.captures}`;
    row.append(head, meta);
    if (r.note) {
      const n = document.createElement('div');
      n.className = 'trial-note';
      n.textContent = r.note;
      row.append(n);
    }
    return row;
  }

  private exportTrials() {
    const data = JSON.stringify({ app: 'cat-hunt', version: 1, exportedAt: new Date().toISOString(), trials: loadTrials() }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `cat-hunt-trials-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
