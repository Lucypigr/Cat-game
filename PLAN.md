# PLAN.md

## M01 — Mouse hunting prototype (v0.1.0) ✅
- [x] Vite + TypeScript + Canvas 2D project, GitHub Pages workflow (test → build → e2e → deploy)
- [x] Procedural top-down mouse: bending body, gait stretch, swinging tail chain, ears, eyes, sniffing nose, whiskers, soft shadow
- [x] Seeded, fixed-step state machine: IDLE, WALK, SCURRY, FREEZE, TURN, EDGE_RUN, HIDE, CAUGHT, RESPAWN
- [x] Cloth covers to hide under (tail peeks out); paw on cover flushes the mouse
- [x] Pointer Events capture with padded hit area, multi-touch safe, swipe capture; gentle roll-over on capture
- [x] Sound: real CC0 squeaks + synthesised patter/rustle, event-driven, voice-capped, limiter, mute/volume/preview
- [x] Owner menu (繁體中文), LocalStorage, long-press stop, pause/end screens, fullscreen + wake lock with fallbacks
- [x] Effective-time clock, auto-pause when hidden, no catch-up, no auto-restart
- [x] Vitest (33) + Playwright (18) tests, screenshots and demo video in `docs/media/`

## Needs real-world validation (cannot be automated)
- [ ] Real cats: interest, stalking, catch rate, frustration, habituation (see RESEARCH.md §B)
- [ ] Real devices: iPhone Safari / iPad / Android audio loudness and quality, touch with paws, 60 FPS on older phones
- [ ] WebKit engine (only Chromium is run in CI here)

## M02 — More prey (next, not started)
- Additional prey types (e.g. insect/bug, feather/bird on ground), each with its own drawing and behaviour profile
- Per-prey sound sets (only licensed or original audio)
- Simple prey rotation between sessions to limit habituation
- Tune M01 parameters with owner feedback first
