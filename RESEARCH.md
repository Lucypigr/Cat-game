# RESEARCH.md

Two separate lists: **A. what the sources actually say** (checked 2026-12-13) and **B. game parameters that are only starting guesses** and must be tuned with real cats. Nothing in B is proven; nothing in this repo claims a cat *will* be attracted.

## A. Sources and what they say

### A1. Cat vision — VCA Animal Hospitals, "Do Cats See Color?"
https://vcahospitals.com/know-your-pet/do-cats-see-color (Williams, Llera, Buzhardt; updated 2024-04-22; consumer veterinary article, no citations)
- Cats have three cone types like humans, but humans have about **10× more cones**. Some scientists think cats see mainly blue and grey; others think they also see yellow, similar to red–green colour-blind people.
- Cats have more **rods**, which detect light level and **motion**; cats detect motion more accurately than humans and see better in dim light.
- Cats are relatively **near-sighted**: something a human sees sharply at 100 ft only looks sharp to a cat at about 20 ft. Wide peripheral field, narrower zone of sharp vision, less depth perception.
- The article suggests cats may enjoy yellow and blue toys more than red ones (no source given).

### A2. Cat hearing — Heffner RS, Heffner HE (1985) "Hearing range of the domestic cat." *Hear Res* 19(1):85–88. doi:10.1016/0378-5955(85)90100-5, PMID 4066516
Abstract (via NCBI E-utilities): behavioural audiograms of **two cats**; at **70 dB SPL** the cat hears from **48 Hz to 85 kHz**, one of the broadest ranges among mammals; cats extended high-frequency hearing without losing low-frequency hearing.

### A3. Moving images — Ellis SLH, Wells DL (2008) "The influence of visual stimulation on the behaviour of cats housed in a rescue shelter." *Appl Anim Behav Sci* 113:166–174. doi:10.1016/j.applanim.2007.11.002
- Title, authors, journal, volume and pages verified via Crossref.
- **The abstract/full text could not be retrieved from this environment** (publisher and PubMed pages blocked automated access). Its findings are therefore **not** used as facts here. Commonly cited as showing that shelter cats watched video screens only for a small part of the time and that interest declined with repeated exposure — **unverified; owner/maintainer should read the paper before relying on it.**

### A4. Environmental needs — Ellis SLH, Rodan I, Carney HC, Heath S, Rochlitz I, Shearburn LD, Sundahl E, Westropp JL (2013) "AAFP and ISFM Feline Environmental Needs Guidelines." *J Feline Med Surg* 15(3):219–230. doi:10.1177/1098612X13477537 — https://pmc.ncbi.nlm.nih.gov/articles/PMC11383066/
- Pillar 3: "Provide opportunity for play and predatory behavior." Allow the cat to express as many aspects of the predatory sequence as possible through play and feeding.
- "Let the cat catch the toy on the end of the rod or wand to simulate a capture." "Reward the cat with a treat following play."
- Move toys like ground prey ("moving in straight lines swiftly away from the cat") or flying prey.
- Rotate toys to prevent habituation and boredom. Avoid hands/feet in play. Older cats still need play, possibly modified in type and intensity.
- Environmental needs are described as essential; cats need predictability, control and a sense of safety.
- Not found in the text that was read: recommended session lengths, laser pointers, screens/electronic devices.

## How the facts shaped M01 (design decisions, not findings)
| Source fact | Design choice |
|---|---|
| A1 motion detection, rods | Prey motion carries the stimulus: stop-and-go, darts, freezes, tail movement, nose twitch. |
| A1 few cones; blue/yellow vs red/green | Contrast comes from **luminance** (dark mouse on light floor, light mouse on dark floor), not hue. UI accent is blue. |
| A1 near-sighted, wide periphery | Large prey (M01.1 default 20 % of short side, was 8–12 % in M01), plain low-noise background, prey also runs along edges (periphery). |
| A2 hearing up to ~85 kHz | Phone speakers can't reproduce most of that range; we **don't** try to add ultrasound. Squeaks are short (< 0.3 s), random, low by default. |
| A4 let the cat catch; end with a real capture + food | Every hit is a guaranteed catch; end screen tells the owner to finish with a real toy capture, then a treat/meal and rest. |
| A4 habituation, rotation | Short sessions (default 3 min), no auto-restart, randomised behaviour, settings to vary speed/size/count/theme. |
| A4 predictability/control/safety | Cat can always walk away; owner supervises; quiet, non-startling sounds and no flashing. |

## B. Untested game parameters (all in `src/config.ts`)
| Parameter | Start value | Why this value | Needs real-cat testing |
|---|---|---|---|
| Body length (M01.1) | presets 6 / 10 / 15 / **20 (default)** / 28 % of short side, custom 5–35 %, tail excluded | Owner brief after a cat ignored the 10 % mouse. **Playtest starting values, not research-proven optimum sizes.** | Does 20 % get attention where 10 % did not? Is 28 % too big / threatening on tablets? |
| Size → on-screen speed | × clamp((pct/10)^0.35, 0.85, 1.45) | A bigger mouse at the same speed in body-lengths looked sluggish; at the same px speed it looked too fast | Does it read as natural to cats? |
| Steering distances | min(body length, 12 % of short side) | Big prey still needs room to move | — |
| Speed multipliers | 0.6 / 1.0 / 1.45 | Visual plausibility | Does "fast" frustrate older cats? |
| Scurry / walk speed | 0.5 / 0.085 short-side/s | Looks like a mouse dart vs. sniffing walk | Reaction & capture rate |
| Idle 0.3–2 s, run 0.5–2.5 s, hide 1–4 s, respawn 1–3 s | Brief | | Engagement vs. boredom |
| State weights (`transitions`) | Hand-tuned | Mix ≈ 25 % still / 75 % moving in simulation | Does freeze-then-dart trigger stalking? |
| Hit padding | 28 % of body length, ≥ 14 px | Paw/finger is wider than its contact point | False hits vs. missed "obvious" catches |
| Miss reaction | 35 % short escape, 30 % freeze, 1.6 s cooldown | Keep it catchable | Fun vs. frustrating |
| Squeak gap | 3.5–10 s per mouse, ≥ 1.2 s global, 70 % chance | Sparse, not repetitive | Attention vs. startle / habituation |
| Default volume | 30 % (≈ −14 dB bus) | Conservative | Real speaker loudness differs per device — **no level is claimed safe** |
| Cover count/size | 2 cloths, radius 0.74 body length (≤ 26 % of short side), ≤ 2 mice each | Hiding spots with tail peeking out | Do cats wait/ambush at covers? |
| Colour / contrast | auto = dark coat on light floor, light coat on dark floor; outline when coat/floor contrast < 3:1; high-contrast floors #f7f4ee / #121416 | Uses luminance contrast (A1), not hue | Which coat/floor combination a given cat notices |
| Behaviour modes | `MODES` in `src/config.ts`: speed ×, pause-length ×, state-weight ×, dart reach, jink rate, bursts, peek chance, sound-lead chance/delay | Hand-tuned to look distinct; 聲音探索 plays a soft rustle (sometimes one short squeak) then waits 0.6–1.4 s before moving | Which mode, if any, increases attention or stalking; whether sound-first helps or startles |
| Render budget | DPR ≤ 2, ≤ 4.2 MP canvas | Keeps big HiDPI screens smooth | — |
| Session | default 3 min | Short, ends with real toy | Ideal length per cat/age |

## Cat reaction test tool (M01.1) — how to read it
- The device records **effective play time, new touches on the play area, captures and the time of the first touch**. A touch may come from a paw, a tail, or the owner's hand; the device cannot tell.
- The owner chooses what they saw: 沒有注意 / 有注意，但沒有拍擊 / 主動追蹤 / 主動捕獵 / 不喜歡或感到不適. Many cats watch and stalk without touching the screen.
- So: **a high tap count does not prove a cat likes the game, and zero taps does not mean the cat did not notice.** The UI says so on the result screen; the numbers are shown next to, never instead of, the owner's rating.
- Records stay in this browser's LocalStorage (no camera, account or upload); the owner can export them as JSON or clear them.

## What only real cats + real devices can answer
Whether cats notice/chase/catch the mouse; which size/speed works; whether the sounds help, distract or startle; screen-scratch risk; Safari/iOS audio level on real speakers; whether habituation happens and how fast.
