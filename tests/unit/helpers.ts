import { World, type WorldOptions } from '../../src/world';

export function makeWorld(o: Partial<WorldOptions> = {}) {
  return new World({ seed: 42, width: 800, height: 600, size: 'medium', speed: 'natural', count: 1, ...o });
}

/** Run n seconds of simulation in fixed steps, calling fn after each step. */
export function run(w: World, seconds: number, fn?: (t: number) => void) {
  const h = 1 / 240;
  const n = Math.round(seconds / h);
  for (let i = 0; i < n; i++) {
    w.step(h);
    fn?.(w.time);
  }
}
