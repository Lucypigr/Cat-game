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

## M01.1 — Responsive layout, prey size, visibility, modes, cat reaction test (v0.1.1) ✅
Player feedback: the game should fit phones, tablets and desktops; a cat showed no interest, maybe because the prey was too small.
- [x] Canvas fills the visible viewport on phone / tablet / desktop, portrait and landscape; live resize, Safari safe area and dynamic toolbar (measured from the canvas box + visualViewport), Fullscreen with full-window fallback
- [x] HiDPI with a pixel budget (DPR ≤ 2 and ≤ 4.2 MP backing store) plus the existing low-performance fallback
- [x] Rotation keeps the session: same clock, captures, mice (positions scaled, mice under a cloth move with it), touch mapping re-measured
- [x] Owner menu: real two-column layout from 760 px (settings | live preview, start, records), compact two-column on landscape phones, sticky preview on portrait phones
- [x] Prey size = body length (tail excluded) as % of the short side: presets 6 / 10 / 15 / 20 (default) / 28 %, custom slider 5–35 %; hit area, shadow, tail, covers and steering scale with it
- [x] Live prey preview in the menu (real on-screen size when it fits, otherwise labelled as scaled)
- [x] Visibility: auto colour = dark mouse on light floor / light mouse on dark floor; grey, brown, white, dark coats; high-contrast floors; outline in the opposite tone when coat and floor are too close (contrast < 3:1); stronger tail swing and running bob
- [x] Behaviour modes 注意力 / 自然 / 快速 / 躲藏 / 聲音探索, each a parameter set in `src/config.ts` (speed, pause lengths, state frequencies, darts, jinks, peeks, sound lead)
- [x] Cat reaction test tab: 30 s – 3 min trials, auto stats (time, taps, captures, first tap), five owner ratings + note, local history (LocalStorage), export JSON, clear
- [x] Production Content-Security-Policy (same-origin only) + test that no third-party/ad request is made
- [x] Tests: Vitest 51, Playwright 35 (six required viewports + six emulated devices); screenshots in `docs/media/m01.1/`, demo video re-recorded
- Note: the brief mentioned an existing "ad-isolation architecture"; the repo never had ads or one. M01.1 adds the CSP and the no-ad-request test instead.

## Needs real-world validation (cannot be automated)
- [ ] Real cats: does 20 % (or 28 %) get attention where 10 % did not? Which mode/colour/contrast works? Use the 貓咪反應測試 tab and compare ratings, not just tap counts (see RESEARCH.md §B)
- [ ] Real devices: iPhone Safari (dynamic toolbar, safe area, no Fullscreen API), iPad, Android tablets; audio loudness and quality, touch with paws, 60 FPS on older phones
- [ ] WebKit engine (only Chromium is run in CI here)

## M02 — More prey (next, not started)
- Additional prey types (e.g. insect/bug, feather/bird on ground), each with its own drawing and behaviour profile
- Per-prey sound sets (only licensed or original audio)
- Simple prey rotation between sessions to limit habituation
- Tune M01 parameters with owner feedback first
