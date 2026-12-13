/** Fullscreen + Screen Wake Lock, each used only when supported, with quiet fallbacks. */

type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

export function fullscreenSupported(): boolean {
  const el = document.documentElement as FsEl;
  return !!(el.requestFullscreen || el.webkitRequestFullscreen);
}

/** Call from a user gesture. Falls back to the CSS full-window layout when unsupported (e.g. iPhone). */
export function enterFullscreen() {
  const el = document.documentElement as FsEl;
  try {
    if (document.fullscreenElement || (document as FsDoc).webkitFullscreenElement) return;
    if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
    else el.webkitRequestFullscreen?.();
  } catch {
    /* full-window fallback is already in place */
  }
}

export function exitFullscreen() {
  const d = document as FsDoc;
  try {
    if (d.fullscreenElement) d.exitFullscreen().catch(() => undefined);
    else if (d.webkitFullscreenElement) d.webkitExitFullscreen?.();
  } catch {
    /* ignore */
  }
}

interface Sentinel {
  release(): Promise<void>;
  released?: boolean;
}

export class WakeLock {
  private sentinel: Sentinel | null = null;
  private wanted = false;

  get supported() {
    return 'wakeLock' in navigator;
  }

  async acquire() {
    this.wanted = true;
    if (!this.supported || (this.sentinel && !this.sentinel.released)) return;
    try {
      const nav = navigator as Navigator & { wakeLock: { request(t: 'screen'): Promise<Sentinel> } };
      this.sentinel = await nav.wakeLock.request('screen');
      if (!this.wanted) this.release();
    } catch {
      this.sentinel = null; // e.g. low battery or not visible; screen may dim
    }
  }

  /** The lock is dropped by the browser when the page is hidden; call again when visible. */
  reacquire() {
    if (this.wanted && document.visibilityState === 'visible') this.acquire();
  }

  release() {
    this.wanted = false;
    const s = this.sentinel;
    this.sentinel = null;
    s?.release().catch(() => undefined);
  }
}

/** Safe-area insets (notch, home indicator) in CSS px, read via a probe element. */
export function safeAreaInsets(probe: HTMLElement) {
  const cs = getComputedStyle(probe);
  const n = (v: string) => parseFloat(v) || 0;
  return { top: n(cs.paddingTop), right: n(cs.paddingRight), bottom: n(cs.paddingBottom), left: n(cs.paddingLeft) };
}
