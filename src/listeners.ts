/**
 * Every listener added during a game session goes through here with an AbortSignal,
 * so ending a session removes all of them at once. The live count is exposed for leak tests.
 */
let live = 0;

export function listen<K extends string>(
  target: EventTarget | null | undefined,
  type: K,
  fn: (e: Event) => void,
  signal: AbortSignal,
  opts: AddEventListenerOptions = {},
) {
  if (!target || signal.aborted) return;
  target.addEventListener(type, fn, { ...opts, signal });
  live++;
  signal.addEventListener('abort', () => live--, { once: true });
}

export function liveListenerCount() {
  return live;
}
