# Asset credits

## Audio

### Real recording — mouse squeaks
| Files | `public/audio/squeak-1.wav` … `squeak-5.wav` |
|---|---|
| Source | "Mice Squeaks" by **berboberbo**, Freesound sound #727114 — https://freesound.org/people/berboberbo/sounds/727114/ |
| License | **Creative Commons 0 (CC0 1.0, public domain dedication)** — https://creativecommons.org/publicdomain/zero/1.0/ |
| Checked | 2026-12-13: source page re-read before download; licence link on the page is CC0 1.0. Description: "Mices squeaking under my floor. 44.1 kHz/24 Bit Recorded with Sontronics STC3-X". Tags: Mice, Mouse, Squeking. Original: WAV, 5.538 s, 1.4 MB. |
| Downloaded | The public HQ MP3 preview (`cdn.freesound.org/previews/727/727114_15781963-hq.mp3`, 106 KB, size/time-limited download). No API key was available or used. |
| Content check | Spectrogram + envelope analysis: six short, isolated chirps (~0.1–0.3 s, energy 4–10 kHz) of mice moving under a floor — ordinary communication squeaks. No long, repeated, high-amplitude calls typical of distress; no sounds of trapped or injured animals. |
| Processing | `scripts/process_squeaks.py`: mono 44.1 kHz → high-pass 1.6 kHz (floor rumble) → low-pass 14 kHz → five squeaks cut out → 6 ms / 40 ms fades → peak normalised to −3 dBFS → 16-bit WAV. No pitch shift, no synthesis. |

Attribution is not required by CC0 but is given here with thanks.

### Synthesised (original, generated in code at runtime)
- **Footstep patter** — 8–18 ms bursts of seeded white noise through a 2.2–4.2 kHz band-pass with a fast exponential decay (`AudioEngine.step`).
- **Rustle** — 0.18–0.45 s of band-passed noise with a grainy envelope (`AudioEngine.rustle`); also used, very short, as the soft "pat" on capture.

These are **synthetic foley**, not recordings of real mice. They are not claimed to be realistic mouse sounds and have **not** been shown to attract cats.

## Graphics
All graphics are **original** and drawn procedurally with Canvas 2D (`src/render/`): mouse, tail, shadow, cloth covers, background. `public/favicon.svg` is original. No third-party images, fonts or emoji.
