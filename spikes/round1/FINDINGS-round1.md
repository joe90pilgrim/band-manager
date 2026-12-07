# Rock Manager remake: generative music spike, findings

> **Status update, 6 Dec 2026:** Joe has answered the open questions in section 8 and listened to the prototype. His answers and feedback are in `../BRIEF-round2.md` (section 3). Everything below is the original round 1 text, unchanged.


Date: 5 Dec 2026 · Status: for review · Purpose: decide the technical approach for music that responds to band composition and style, so it can be woven into the spec and Claude Code tickets.

## 1. The question

Can the player's choices (who is in the band, how good they are, what style the band plays) shape the music the game produces, using layered stems or generated parts, in a PWA?

## 2. Recommendation (the deliverable)

**Build a two-part system and keep the parts separate.**

1. **Music plan generator** (pure TypeScript, no audio, no DOM). Input: the band (style, chemistry, members with role, skill, flair, active) plus a song seed. Output: a plain JSON "music plan" of timed note and drum events per member, with tempo, key, chord progression and mix defaults. This is the part the spike proved.
2. **Renderer** (Web Audio, behind a small interface). Plays a plan using a lookahead scheduler, one audio bus per member, and "intensity" layering. The spike renderer uses raw Web Audio synth voices, which is the placeholder. Real instrument sounds slot in behind the same interface later.

**Decisions**

| Decision | Choice | Why |
|---|---|---|
| Generate vs pre-rendered stems | **Generate the plan; render at runtime** | Skill and composition become audible and unlimited seeded variety costs no assets (see section 5). |
| Composition vs performance | **Separate them** | Composition (the song) is seeded by the song. Performance (timing, wrong notes, dropouts) is seeded per member and scaled by skill. Changing one member's skill changes how that member plays, not what the song is. Tested. |
| Library | **Raw Web Audio for v1; Tone.js only if we adopt sampled instruments** | Spike renderer is about 170 lines, no dependency, passes tests. Tone.js buys easier pitched sample playback and a Transport, which only matters in phase 2. Decision gate in ticket T5. |
| Layering | **Vertical layering driven by a 0 to 1 "intensity"** | Each member's stem has an entry threshold; stems fade in with a smooth ramp. Standard game-audio technique (section 6). |
| Instrument sound | **Open: needs your ears** | I could not listen. Synth voices are placeholders. See section 8. |

## 3. What was built

All code is in the zip. Nothing needs installing to run it.

- `src/bandMusic.mjs`: the plan generator (about 310 lines). Five styles (punk, rock, metal, pop, indie), seven possible members (drums, bass, rhythm guitar, keys, vocals, lead guitar, backing vocals).
- `src/synth.mjs`: Web Audio renderer, lookahead live player, offline renderer, WAV export.
- `src/index.html` and `rock-manager-music-spike.html`: playable page (single file, works from a phone). Change style, tick members on and off, move skill sliders and the intensity slider while it plays; changes land on the next 8-bar loop. "Download WAV" renders two loops offline.
- `test/logic.test.mjs` (13 tests) and `test/audio_test.py` plus `test/ui_test.py`: headless checks.

## 4. What the spike showed

### 4.1 Logic (13 of 13 tests pass)

- Same band and seed give a byte-identical plan. Plan is plain JSON, about 19.9 KB for a full 7-piece, 8-bar loop. It can be regenerated from the seed rather than stored.
- Removing a member removes only that stem; every other stem's events are identical.
- Changing one member's skill leaves every other member's **notes** identical. Their **micro-timing** shifts slightly, because band cohesion (derived from all members) scales how much players drift apart. That is deliberate, but it means "byte-identical" is false and tests should compare notes, not events.
- Timing error falls steadily with skill (RMS across all parts, five seeds): skill 10 → 27.8 ms, 30 → 22.5, 50 → 17.0, 70 → 11.6, 90 → 6.0.
- Mistakes fall with skill: at skill 15, 4.8% of pitched notes are wrong and 13.5% of events are dropped; at skill 95, 0.3% and 0.5%.
- Intensity adds layers in order (drums, bass, rhythm guitar, keys, vocals, backing, lead) and never removes one.
- The per-member performance report (played, wrong notes, dropped bars) is a free by-product. It could feed gig-review text ("the bassist lost the plot in bar 5").

### 4.2 Audio (rendered offline in headless Chrome and measured)

- Full 7-piece rock band: peak 0.90, no clipped samples after the fix below, 270 notes and 1,211 audio nodes over 15.5 s of music (about 78 nodes per musical second).
- Every stem produces sound in isolation, and bass sits lower in the spectrum than rhythm guitar (centroid about 111 Hz vs 610 Hz).
- All five styles render, with distinct tempos (111 to 181 bpm in the test seed).
- The renderer puts kicks where the plan says: 100% of kicks found, residual timing spread 1.6 to 2.6 ms after calibrating out a fixed detector lag. A skilled drummer (95) sits 4.6 ms RMS from the grid; an unskilled one (15) sits 30.0 ms.
- Distortion is audible: same song, same notes, rhythm guitar drive 0 vs 1 raises spectral centroid from 476 Hz to 651 Hz.
- Live scheduler (metal, 7 stems, 6 s): scheduled about 120 to 135 ms ahead of the audio clock at normal speed and at 4x and 6x CPU throttling, zero late steps. **Caveat:** headless Chrome with no real audio device. This does not prove a mid-range phone is fine.
- UI checks pass in a 390 px wide viewport: no console errors, toggles and sliders update the plan, the playhead loops, and a style change during playback takes effect at the next loop boundary.

### 4.3 Bugs the render tests caught (argument for keeping the harness)

1. Mix clipped (peak 1.03). Fixed with lower master gain and a safety limiter.
2. Drums were silent at intensity 0 (entry threshold at exactly 0). Fixed.
3. Pop and indie keys crashed the renderer (single-note arpeggios, renderer assumed chords). Fixed.
4. "Clean" guitar sounded brighter than distorted guitar, because only the distorted path had the cab filter. Fixed by putting an amp-and-cab low-pass on every guitar bus.

## 5. Options considered

| Option | Verdict | Notes |
|---|---|---|
| **A. Pre-rendered audio stems per member** | Rejected as the main approach | Stems from different members can be mixed, but skill (timing, mistakes) can't be changed at runtime. Covering three skill tiers × 5 styles × 7 stems = 105 stems. Estimate: an 8-bar loop at 124 bpm is about 15.5 s, which at 64 kbps Opus is about 124 KB, so about 13 MB for **one** song variant per style. Estimates only; I did not test Opus support across browsers. |
| **B. Generate plan, synth at runtime (spike)** | Chosen for v1 | Zero audio assets, fully seeded, testable without ears for timing, layering and levels. Sound quality is the risk. |
| **C. Generate plan, play sampled instruments** | Phase 2 | Better realism. Needs licensed or CC0 multisamples and a loading and caching story. Plan format does not change. |
| **D. Tone.js for everything** | Not needed yet | Its scheduling model matches what the spike does: callbacks receive the sample-accurate time to schedule with. Worth adopting if phase 2 wants its Sampler. |
| **E. Orchestre-JS (adaptive layering library)** | Not evaluated | Exists on npm. Layering alone doesn't give per-member performance. |

## 6. External references

- Vertical layering is one of the most common adaptive-music techniques in games: https://gamedeveloper.com/audio/adaptive-music-in-competitive-games
- Layering with Web Audio: stems share tempo, key and structure and start together on the audio clock: https://abratabia.com/ai-game-audio/adaptive-music.php
- Tone.js scheduling: JS timers are imprecise, use the time passed to the callback: https://www.npmjs.com/package/tone
- iOS PWA audio problems (reports; current status unknown):
  - Web Audio silent after a PWA returns from background on iOS 26: https://bugs.webkit.org/show_bug.cgi?id=291892
  - Audio stops when leaving a standalone web app: https://bugs.webkit.org/show_bug.cgi?id=198277
  - Which gestures unlock audio on iOS (pointerup for non-mouse, touchend; not touchstart): https://developer.apple.com/forums/thread/23499
- Research on Markov-chain rock drum generation, relevant if we want richer fills later: https://core.ac.uk/download/230543451.pdf

## 7. Risks

1. **iOS PWA audio (high).** The bug reports above suggest audio can fail after a PWA is backgrounded. I could not test on an iPhone. Needs a real-device test early (T4).
2. **Sound quality is unjudged (high).** Saw-wave synth parts probably sound like a toy. The spike proves the mapping works, not that it sounds good.
3. **Mix balance (medium).** Measured solo levels: bass 0.37 RMS, rhythm guitar 0.27, drums 0.08, lead 0.09, keys 0.035, vocals 0.034, backing 0.023. Adding stems beyond intensity 0.35 barely raises total loudness (RMS about 0.364 to 0.367) because the bass dominates and the compressor flattens the rest. Layering is therefore less audible than designed. Needs a mix pass by ear.
4. **Vocals (medium).** A synthesised "ah" with a formant filter is the weakest part. Options: abstract synth lead, sampled vocal chops, or leave vocals out of the generated music.
5. **Node churn on phones (medium).** About 78 nodes per musical second for rock, about 146 per second measured live for metal. Fine in headless Chrome under CPU throttling. Unmeasured on real hardware. Mitigations if needed: voice pooling, fewer notes per chord, rendering a loop offline and playing the buffer.
6. **Background tabs (low, untested).** Browsers throttle timers in hidden tabs, which would starve a timer-driven scheduler. Expect to pause music when hidden.
7. **Song structure is minimal (design gap).** The spike plays one 8-bar loop. Real songs need sections (intro, verse, chorus, bridge), transitions and endings.

## 8. Open questions for you

1. **Sound aesthetic.** Deliberately retro/lo-fi synth (cheap, consistent, fits a 1990s management sim) or realistic band sound (needs samples)? This decides phase 2.
2. **What drives intensity?** Crowd mood, gig progress, song position, or something else?
3. **Do songs persist?** If a band "writes" songs, each could store its seed, so the same song comes back every time.
4. **Do members get personality traits** beyond skill and flair (for example reliable vs wild)? The performance layer has room for more traits.
5. **Can we get a listen?** Open `rock-manager-music-spike.html` on your phone and tell me what sounds wrong. That is the one input I can't generate.

## 9. Proposed tickets (to weave into the spec)

| # | Ticket | Notes |
|---|---|---|
| T1 | Port plan generator to TypeScript with a versioned `Plan` JSON schema and the 13 logic tests | Keep composition and performance separate; per-member sub-seeds. |
| T2 | Move style data (tempos, keys, patterns, progressions) into JSON config | Lets a designer or composer tune without code changes. |
| T3 | Renderer module: buses per stem, lookahead scheduler, plan swap at loop boundary, intensity layering | Includes resume on first gesture and pause on hidden tab. |
| T4 | Real-device audio test on iPhone PWA and Android Chrome | Backgrounding, lock screen, interruption, latency. Gate for the rest. |
| T5 | Decision gate: synth vs sampled voices (phase 2) | Adopt Tone.js Sampler only if samples are chosen. |
| T6 | Mix pass and loudness targets by ear | Fix bass dominance; add per-stem level tests. |
| T7 | Keep the headless render test harness in CI | Offline render, peak/clipping, per-stem presence, timing, layering. |
| T8 | Song structure: sections, fills, transitions, endings | Biggest gap between spike and a real song. |
| T9 | Gig-review text from the performance report | Uses played, wrong, dropped-bar stats. |
| T10 | Vocals approach decision | See risk 4. |

## 10. Limits of this spike

- I could not listen, so every audio claim above is a measurement, not a judgement of taste.
- Audio tests ran in headless Chrome, not on a phone, and not on Safari.
- Only an 8-bar loop was composed. No sections, no key changes, no endings.
- Generated parts are simple on purpose (fixed rhythm templates, random-walk melodies). Musical quality beyond "in key and in time" is untested.
- I did not verify the Tone.js bundle size or browser support for Opus; both are noted as unknowns rather than claimed.

## 11. How to run

- Play it: open `rock-manager-music-spike.html` in Chrome or Safari, tap Play.
- Logic tests: `node test/logic.test.mjs`
- Audio and UI tests (need Chrome and Playwright): `python3 build.py && python3 test/audio_test.py && python3 test/ui_test.py`
