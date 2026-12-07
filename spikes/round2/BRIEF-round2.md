# Rock Manager music: spike round 2 brief

For: Opus (picking up from Sonnet's round 1 spike) · From: Joe · Prepared 6 Dec 2026

## 0. In one paragraph

Joe is building a homebrew remake of the 1990s management sim Rock Manager as a mobile-first PWA. Band composition, style and skill should shape the music the game generates. Round 1 proved a two-part design (a pure plan generator plus a Web Audio renderer) and Joe has now reviewed it and answered the open design questions. Round 2 turns those answers into working, tested behaviour and ends with a draft spec section and refined tickets that Claude Code can implement. Read sections 3 to 6 first; the rest is reference.

## 1. Project context

- The game is an original remake: copy mechanics only, no original code, art, audio, names or logos. All music is generated or original, never from real songs.
- Target: PWA first (phone browser, installable), possibly Android store later. Mobile-first UI and audio.
- Joe's implementation path: this spike feeds a spec file and tickets that Claude Code will build from. The deliverable is therefore evidence and a clear recommendation, not production code.
- Joe is a product owner. He wants plain, professional, conversational prose, not jargon. Say what you measured, what you could not verify, and what you recommend.

## 2. Round 1 recap (details in `round1/FINDINGS-round1.md`)

- Built: `code/src/bandMusic.mjs` (plan generator), `code/src/synth.mjs` (Web Audio renderer, lookahead live player, offline render, WAV export), `code/src/index.html` (playable page). `code/rock-manager-music-spike.html` is the single-file build.
- Architecture decisions:
  - Composition (the song) is seeded by the song seed. Performance (timing, wrong notes, dropped bars) is seeded per member id and scaled by skill. Changing one member's skill leaves every other member's notes identical.
  - Output is a plain JSON "plan" with per-member stems. Renderer uses one audio bus per stem and "intensity" layering (stems fade in by threshold).
  - Raw Web Audio, no libraries.
- Evidence: 13 logic tests, offline-render audio tests in headless Chrome, and a UI test. All pass. They also caught four real bugs (clipping, silent drums at zero intensity, a keys crash, clean guitar brighter than distorted).
- Measured: timing RMS falls from about 28 ms (skill 10) to about 6 ms (skill 90); wrong notes 4.8% to 0.3%; live scheduler stayed about 120 ms ahead of the audio clock even at 6x CPU throttle (headless Chrome only).

## 3. Joe's decisions and listening feedback (verbatim answers, 6 Dec)

1. **Sound aesthetic:** "Deliberately retro lo-fi synth is fine for now."
2. **What drives intensity:** "A discrepancy between gig size and ability will make the band have more variation in performance ranges (especially at the lower end with missed notes etc)."
3. **Do songs persist:** "Yes they should persist. The game will have the concept of music charts, so hit singles can be added to albums."
4. **Member traits:** "Yes: reliable, unpredictable, better live, better recording artist etc."
5. **Listening feedback:** "Not bad for a first attempt. The vocals sounded like a synth though. Drums were the best. Rhythm guitar was distorted."

## 4. How to read those answers

- **Answer 2 is about performance, not layering.** Joe described "gig size vs ability" as a driver of performance variation. It does not say what drives the layering "intensity" slider from round 1. Treat that as still open: propose a default (section-driven, see 5D) and flag it for Joe rather than assuming.
- **"Rhythm guitar was distorted"** is ambiguous. It might be praise (it sounds like a rock guitar) or a complaint (too fuzzy). Do not act on it either way; ask Joe in the round 2 findings.
- **"Vocals sounded like a synth"** conflicts slightly with "retro lo-fi synth is fine". Plausible reading: a deliberate chiptune-style voice is fine, but it should read as a "voice" (syllable-like, vibrato, breath gaps) and not as another lead synth. Offer one or two options and let Joe choose by ear.
- **Answer 3 implies a hard requirement:** a song must sound the same every time it is played from a chart or album. That makes generator stability (versioning) a first-class problem; see 5C.
- **Answer 4 implies traits are a list that will grow.** Design a small registry, not hard-coded branches.

## 5. Round 2 objectives

Each objective has a "done when". Prefer measurable checks; you cannot listen, so say plainly which claims are measurements and which are untested judgements.

### A. Gig pressure model (performance variance from gig size vs ability)
- Add a gig demand input (for example 0 to 1 from venue size or expectation) and derive a pressure gap against the band's ability.
- Behaviour Joe asked for: a larger gap widens the range of performance outcomes, with the worst effect at the low end (missed notes, dropped bars, timing slop). When ability meets or exceeds demand, performance should be stable and close to the member's baseline.
- Decide and document: whether the gap uses band-level ability or per-member skill; whether pressure changes the mean, the variance, or both; and where performance seeds come from for a given gig, so the same gig is reproducible but different gigs differ.
- **Done when:** tests show monotonic behaviour (bigger gap, more errors, wider spread), no effect or a small effect when ability is at or above demand, and determinism for the same (band, song, gig) input.

### B. Traits and performance context
- Implement traits as modifiers on the performance layer, via a registry so more can be added. Start with: reliable, unpredictable, better live, better recording artist.
- Add a context parameter: `live` or `studio`. Studio should be cleaner overall; the live/recording traits apply to their own context.
- Define how traits interact with pressure (for example, reliable damps pressure effects; unpredictable widens variance).
- **Done when:** each trait has a test showing its measurable effect in the right context and no effect in the wrong one, and a documented table of trait to parameter changes.

### C. Persistent songs and stable regeneration
- Define the music-side song record the game stores (title, seed, style, structure, generator version, whatever else is needed) so hit singles can be charted and added to albums later. Chart and album mechanics themselves are out of scope.
- The hard question: if the generator code changes, old songs must not change. Compare and recommend between (1) frozen, versioned generators, (2) storing the full plan JSON, (3) storing a rendered audio file, (4) a hybrid. Measure sizes: plan JSON raw and gzipped for a full-length song, seed plus lineup snapshot, and a rendered file estimate.
- Decide what a "recording" is versus a "live performance" of the same song (same song, different performance seed and context).
- **Done when:** a golden-file test fails if generator output changes without a version bump; a round trip (serialise, restart process, deserialise, regenerate) gives an identical plan; the size comparison is in the findings; one recommendation is made.

### D. Song structure
- Round 1 plays one 8-bar loop. Add sections (intro, verse, chorus, bridge, outro), fills, transitions and an ending, seeded per style, so a generated song has a recognisable shape and a sensible length.
- Propose what drives layering intensity by default (suggest: section-driven, chorus fullest), with a manual override. Flag it as an open question for Joe.
- **Done when:** plans for each style have valid structures, sections change density and layering as designed (measured), loops and endings do not click or cut off, and the render tests cover it.

### E. Retro lo-fi voice pass and mix
- Stay fully synthesised and deliberately retro (chiptune and tracker-style character is welcome). No samples.
- Keep the drums as the reference (Joe said they were best). Improve bass, guitars, keys and vocals within the aesthetic. Offer one or two vocal approaches that read as a "voice".
- Rebalance the mix. Round 1 solo levels (RMS): bass 0.37, rhythm guitar 0.27, lead 0.09, drums 0.08, keys 0.035, vocals 0.034, backing 0.023. Adding stems above intensity 0.35 barely raised loudness, so layering was hardly audible. Set per-stem target ranges and test against them.
- Produce A/B WAVs for Joe to listen to on a phone, with a short listening checklist. Do not claim quality; ask.
- **Done when:** the mix meets documented level targets, layering is audible as a measurable step at each entry, no clipping, and Joe has A/B files to judge.

### F. Real-device audio checklist
- Round 1 could not test iPhone PWA behaviour, and there are open reports of Web Audio failing after a PWA returns from the background on iOS. Produce a small self-contained test page and a checklist Joe can run on his phone: resume after backgrounding, lock screen, interruption (call or alarm), first-gesture unlock.
- **Done when:** the page and checklist exist and are clear enough for a non-engineer to run.

### G. Types and structure
- `tsc` is installed in the session that prepared this package (`~/.npm-global/bin/tsc`), but package installs from the network are off. If you can compile offline, convert the plan generator to TypeScript with a `Plan` interface and a schema version. If not, keep ES modules with JSDoc types and write the interfaces in a `.d.ts` file.

### H. Outputs
1. Updated findings doc (round 2) with measured results, risks and a clear recommendation.
2. A draft "Music system" spec section Claude Code can build from.
3. A refined ticket list with acceptance criteria (round 1 proposed T1 to T10 in `round1/FINDINGS-round1.md` section 9; update, split or drop as the evidence demands).
4. Working code, tests and a refreshed single-file playable page with controls for gig demand, traits, live/studio, structure and song persistence.
5. A short "questions for Joe" list.

## 6. Done when (overall)

Round 2 is done when objectives A to F each have either a passing check or an explicit, honest statement that they could not be verified and why, and the spec section and tickets are written.

## 7. Constraints and environment notes

- Measure, don't assume. Round 1 got several things wrong at first by assuming; the tests corrected them.
- In the session that built round 1: Node, Python with numpy and scipy, headless Chrome (`/usr/bin/google-chrome`) with Playwright, and `tsc` were available. Network package installs were blocked.
- Run commands are in `code/` (from this folder): `node code/test/logic.test.mjs`; `cd code && python3 build.py && python3 test/audio_test.py && python3 test/ui_test.py`. The audio and UI tests need Chrome and Playwright and load the built HTML via `file://`.
- The audio tests render with `OfflineAudioContext` in headless Chrome. This is not a real phone and not Safari.

## 8. Lessons from round 1 (avoid repeating)

- Spectral centroid of a style's mix is confounded by register and by kick and bass energy. Test one variable at a time (for example, the same song with only the drive changed).
- Onset detection through a low-pass adds a constant lag (about 13 ms). Calibrate it out and use per-hit thresholds because velocity varies.
- Compare notes, not bytes, when asserting that one member's change doesn't affect others. Band cohesion legitimately nudges micro-timing for everyone.
- Put effects on per-stem buses, not per note, and share one noise buffer.
- Intensity thresholds must allow the first layer to be fully on at zero.

## 9. Known gaps and unverified claims

- Nothing has been judged by ear except Joe's brief feedback above.
- iOS and Safari behaviour is untested. The related WebKit bug reports are in round 1 section 6; their current status is unknown.
- Tone.js bundle size and Opus support in Safari were not verified, which is why round 1 recommended raw Web Audio for now.
- Melodies and rhythms are simple templates and random walks. Musical quality beyond "in key and in time" is unproven.

## 10. File map

```
BRIEF-round2.md              this file
round1/FINDINGS-round1.md    round 1 findings, recommendation and ticket list
code/src/bandMusic.mjs       plan generator (composition and performance layers)
code/src/synth.mjs           Web Audio renderer, live player, offline render, WAV
code/src/index.html          playable page source
code/build.py                inlines the modules into one HTML file
code/rock-manager-music-spike.html   built single-file prototype
code/test/logic.test.mjs     13 logic tests (Node)
code/test/audio_test.py      offline-render audio checks (Playwright + Chrome)
code/test/ui_test.py         UI and live loop-swap check
code/test/audio_results.json last measured round 1 results
```
