# AGENTS.md — 喵獵場 Cat Hunt

Browser hunting game whose **player is a house cat**. Owners only touch the settings menu.

## Stack
TypeScript + Vite, Canvas 2D, Web Audio, Pointer Events, LocalStorage. No backend, no game engine.
Tests: Vitest (`tests/unit`), Playwright (`tests/e2e`). Deploy: GitHub Pages via `.github/workflows/pages.yml`.

## Commands
```bash
npm ci
npm run dev          # local dev server
npm run typecheck
npm test             # unit tests (fast, deterministic, seeded)
npm run test:e2e     # builds with BASE_PATH=/Cat-game/ and runs Chromium tests
node scripts/record-demo.mjs <url> <outDir>   # screenshots + ~20 s demo video
```

## Layout
- `src/config.ts` — **every tunable parameter** (sizes, speeds, durations, weights, sound limits). Change numbers here, nowhere else.
- `src/mouse/mouse.ts` — prey state machine + motion (fixed-step, seeded). `src/world.ts` — covers, capture, events.
- `src/render/` — procedural top-down mouse (`drawMouse.ts`), scene/background (`scene.ts`), palettes.
- `src/audio.ts` — event-driven sound (real squeaks + synthesised patter/rustle).
- `src/game.ts` — session lifecycle (play/pause/end), input, resize, visibility. `src/ui.ts` — owner menu.

## Rules
- Cat-first: no scores/leaderboards/ads/fighting/levelling; owner UI stays minimal and in 繁體中文.
- Prey must always be catchable on a hit; no blood, injury, distress sounds or flashing.
- Sound only after an owner tap; stop all sound on pause/end/hidden; never loop, no music, no ultrasound.
- Simulation must stay deterministic for a seed and independent of frame rate (fixed step in `World.update`).
- Session listeners go through `listen()` with the session AbortSignal (leak test depends on it).
- Keep research facts and untested game parameters separate in `RESEARCH.md`; credit every asset in `ASSET_CREDITS.md`.
- Test-only hooks exist only with `?test` (`seed`, `duration` in seconds).
