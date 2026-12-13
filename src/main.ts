import './styles.css';
import { AudioEngine } from './audio';
import { Game } from './game';
import { liveListenerCount } from './listeners';
import { loadTrials } from './trials';
import { OwnerUI } from './ui';

const params = new URLSearchParams(location.search);
const testMode = params.has('test');
const num = (k: string) => {
  const v = Number(params.get(k));
  return testMode && params.has(k) && Number.isFinite(v) && v > 0 ? v : undefined;
};

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const audio = new AudioEngine(import.meta.env.BASE_URL);
const game = new Game(canvas, document.getElementById('safe-probe')!, audio, {
  seed: num('seed'),
  durationSec: num('duration'),
  recordEvents: testMode,
});
const ui = new OwnerUI(game);

// Keep the idle canvas sized to the window while in the menu.
window.addEventListener('resize', () => {
  if (game.phase === 'menu' || game.phase === 'ended') {
    game.measure();
    game.renderer.draw(null, 0);
  }
});

if (testMode) {
  // Read-only hooks for automated browser tests (only with ?test).
  (window as unknown as Record<string, unknown>).__catHunt = {
    game,
    audio,
    ui,
    get listeners() {
      return liveListenerCount();
    },
    get trials() {
      return loadTrials();
    },
  };
}
