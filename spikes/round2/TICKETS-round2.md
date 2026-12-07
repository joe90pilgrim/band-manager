# Music system tickets (refined after round 2)

Spec: `SPEC-music-system.md`. Reference code: `code/`. Each ticket ports or builds on spike code that already passes its tests; "done when" means the tests listed pass in CI.

Order: **T4 first** (it can change the renderer plan), then T1 → T11 → T12 → T13 in parallel with T3, then the rest.

## What happened to round 1's tickets

| Round 1 | Now |
|---|---|
| T1 Port generator to TypeScript | **Kept, narrowed.** The spike did the port; the ticket is now moving it into the game repo with its tests. |
| T2 Style data into JSON config | **Kept, with a rule:** config is part of the frozen generator version. |
| T3 Renderer module | **Kept, expanded:** full songs, section-driven layering, chunked offline render, visibility handling. |
| T4 Real-device test | **Kept, now concrete:** run `device-test`. Still the gate. |
| T5 Synth vs samples decision | **Dropped for now.** You chose retro synth. Revisit only if you change your mind. |
| T6 Mix pass by ear | **Split:** the measured mix pass is done; T6 is now the by-ear sign-off plus a vocal level fix. |
| T7 Test harness in CI | **Kept, expanded** (golden, persistence, holdout mix checks). |
| T8 Song structure | **Done in spike**; production work is inside T1. |
| T9 Gig-review text | **Kept**, now has richer data (effective skill, form, pressure). |
| T10 Vocals decision | **Kept**, now an A/B choice by ear. |

## Tickets

### T1. Music generator package in the game repo
Move `code/src/gen/` (v1 frozen and v2) into the game repo as a TypeScript package with `tsconfig` strict mode; keep the public surface in `index.mts`.
**Done when:** `tsc` builds with no errors; `logic.test.mjs` (25), `golden.test.mjs` (60 plans) and `persist.test.mjs` pass in CI; the package has no DOM or audio imports.

### T2. Style data as versioned config
Move `STYLES`, `SECTION_INTENSITY` and `STEM_KINDS` into a JSON file per generator version, loaded at build time.
**Done when:** v2 golden tests still pass (output identical); a doc note says editing a released config means a new generator version; a test fails if a released config file's hash changes.

### T3. Renderer module
Port `src/render/synth.mjs` behind a small interface: `play(plan, { intensity, loop })`, `setPlan`, `setIntensity`, `stop`, `renderOffline`. Include section-driven layering, bar-boundary plan swaps, the 2 s ring-out, chunked offline scheduling, and the mix tables (`MIX`, `STYLE_TRIM_DB`).
**Done when:** `audio_test.py` passes (levels on holdout seeds, layering steps, section loudness, endings, clicks, kick timing, live scheduler at 6× CPU throttle); audio pauses when the page is hidden and resumes on return (per T4 results).

### T4. Real-device audio check (gate)
Host `device-test/` and run it on Joe's iPhone (Safari tab and Home Screen app), and on one Android phone in Chrome.
**Done when:** results are pasted back for all steps; song stability shows 45 of 45 identical on each device; a decision is recorded for any failure (auto-resume, "Restart audio engine", HTML audio fallback, or a "tap to resume" prompt).

### T6. Mix sign-off and vocal level evenness
Confirm the measured mix by ear. If vocal A is chosen, add per-note level compensation so vowel and pitch don't swing loudness (currently up to about 10 to 14 dB note to note).
**Done when:** Joe signs off by ear; for vocal A, note-to-note level spread in a chorus is under 6 dB on 3 seeds per style; mix checks still pass on holdout seeds.

### T7. Audio test harness in CI
Run the headless Chrome audio and UI tests in CI (Playwright plus Chrome).
**Done when:** CI fails on clipping, level targets, layering steps, endings, clicks, timing, golden or persistence failures; results JSON is kept as a build artifact.

### T9. Gig-review text
Turn `MemberReport` (effective skill, form, pressure, wrong notes, dropped bars) into short review lines.
**Done when:** a review for a given gig is deterministic; strong nights, off nights and pressure collapses each produce distinct text; no review mentions a member who wasn't on stage.

### T10. Vocal approach
Pick vocal A (formant), B (chip) or neither from `listening/03a` and `03b`; remove the losing path or keep it as a style option.
**Done when:** Joe has chosen; renderer default updated; mix recalibrated (`calibrate_mix.py`) and holdout checks pass.

### T11. Gig pressure and traits
Port `perform.mts` and `traits.mts`; the game supplies `demand` from venue and context. Expose `PRESSURE` and `TRAITS` as tuning data.
**Done when:** the pressure and trait tests pass (monotonic with the gap, no effect when comfortable, per-member, each trait effective only in its context, a new trait works as data only); Joe has answered the tuning questions on disaster gigs and "unpredictable".

### T12. Song and recording persistence
Implement `SongRecord` and `RecordingRecord` storage (IndexedDB), creation on "write song" and "record single", playback with hash check and stored-plan fallback for released recordings.
**Done when:** a song and a recording survive app restart and replay byte-identically; a tampered or drifted recording falls back to its stored plan and logs a warning; storage of 50 released recordings stays under 2.5 MB.

### T13. Generator release process
Document and script how to cut a new generator version (copy folder, bump version, register, `--freeze`), and add the "no engine-approximated maths" and "no −0" checks to linting.
**Done when:** the script creates v3 from v2 in one command; CI refuses to re-baseline a frozen version; a deliberate one-constant change in a frozen version fails CI (as it did in the spike: 15 of 60 plans flagged).

### T14. Sound versioning decision
Decide whether renderer improvements may change how released recordings sound. **[Joe: question 6]**
**Done when:** decided; if "exact forever", recordings store a `soundKit` version and old kits stay in the build.

### T15. Song length and in-game edits
Decide whether in-game playback uses the full song or a shorter edit (for example intro, verse, chorus, outro), and add the edit as a structure option.
**Done when:** Joe has answered question 7; if edits are wanted, they are composed from the same song (same fingerprint) and the structure tests cover them.

### T16. Musical quality pass (later)
Improve melodies and lead lines beyond rule-based phrases (motif development, call and response, better solos).
**Done when:** Joe judges a blind A/B by ear as better; this needs a new generator version, so old songs are unaffected.
