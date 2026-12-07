# Music system tickets (refined after round 3)

Spec: `SPEC-music-system.md` (round 3). Reference code: `code/`. "Done when" means the named tests pass in CI.

**Order:**

1. **T4** (phone test) and **T17** (real samples) first: both can change the renderer plan.
2. Then T1, T11, T12, T13, T19 in parallel with T3 and T18.
3. Then the rest.

## Changes since round 2

| Round 2 ticket | Now |
|---|---|
| T1 Generator package | **Expanded:** v3 plus `review.mts`; v1 and v2 stay frozen. |
| T2 Style data as config | **Kept:** now includes `styles3.mts` (idioms, templates). The config is part of the generator version. |
| T3 Renderer module | **Expanded:** the sample engine becomes the default; the synth becomes the fallback. |
| T4 Real-device check | **Still open. Gate.** Now also checks song stability for v2 and v3, and sample formats. |
| T6 Mix sign-off and vocal evenness | **Replaced by T18.** Vocal evenness is solved (1.5 to 2.2 dB); presence is the open issue. |
| T7 CI harness | **Expanded:** new round 3 suites. |
| T9 Gig-review text | **Merged into T19:** reviews now have a structured breakdown. |
| T10 Vocal approach | **Closed:** round 3 replaces both round 2 options with the independent wordless vocal; Joe confirms by ear (T18). |
| T14 Sound versioning | **Answered in part:** banks are versioned and referenced by recordings. The after-launch policy is still open. |
| T15 Song length | **Done:** at most 60 s (v3). |
| T16 Musical quality | **Kept** (later). |

## Tickets

### T1. Music package in the game repo
Move `src/gen/` (v1, v2, v3, review, songs) into the repo. Strict TypeScript. No DOM or audio imports.
**Done when:**
- `golden.test.mjs` (105 plans), `logic.test.mjs`, `v3.test.mjs`, `persist.test.mjs` and `persist3.test.mjs` pass in CI.

### T2. Style data as versioned config
Move `STYLES3`, `TEMPLATES`, intensities and stem entries to JSON per generator version.
**Done when:**
- v3 golden tests still pass.
- A test fails if a released config's hash changes.

### T3. Renderer module (two engines)
Port `synth.mjs` and `sampler.mjs` behind one interface; the live player and offline renderer take an engine.
- The sample engine is the default.
- Fallback to the synth when the bank is missing or can't be decoded, with a flag for the UI.

**Done when:**
- `audio_test.py` and `audio_test3.py` pass.
- Audio pauses when the page is hidden and resumes per the T4 results.

### T4. Real-device check (gate)
Run `device-test/` on Joe's iPhone (Safari tab and Home Screen) and on one Android phone.
**Done when:**
- Results are pasted back.
- Song stability shows 90 of 90 identical.
- Supported sample formats are recorded.
- Background, lock and interruption behaviour has a decided fix.

### T7. CI harness
Headless Chrome audio and UI suites in CI; results JSON kept as build artifacts.
**Done when:**
- CI fails on any check in section 12 of the spec.

### T11. Gig pressure and traits
Unchanged from round 2. v3 reuses the frozen v2 performance layer.
**Done when:**
- Round 2 pressure and trait tests pass.

### T12. Songs, recordings and banks in storage
Store `SongRecord` and `RecordingRecord` (with `soundBank`) in IndexedDB. Play recordings with the hash check, the stored-plan fallback and `resolveBank`.
**Done when:**
- Records survive an app restart and replay identically.
- A recording with an unknown bank plays on the synth with a visible notice.
- 50 released recordings use under 1 MB (stored plans are about 13 KB each).

### T13. Release process for generators and banks
Scripts to cut generator v(n+1) and bank version (n+1), freeze golden files, and refuse re-baselining. Lint for engine-approximated maths and −0.
**Done when:**
- A deliberate one-constant change fails CI for both a generator and a bank.

### T16. Musical quality (later)
Motif development, call and response with more variety, better solos. Needs a new generator version.
**Done when:**
- Joe prefers it in a blind A/B.

### T17. Real sample bank (new)
Source and curate a CC0-first bank:
- Karoryfer drums and bass
- FreePats clean guitar DI
- VCSL or MIT keys
- FluidR3 choir "oohs" if wanted for backing

Build it with `tools/build_bank.py`'s manifest format: zones every 3 to 4 semitones, mono, trimmed tails, onsets measured, Opus plus the T4-chosen fallback. Keep a licence file per source, and a credits screen entry for MIT and CC-BY.

**Done when:**
- `bank_test.py` passes for the new bank version.
- Compressed size is at most 5 MB, and decoded size at most 30 MB per style **[Joe: budget]**.
- Tuning is within ±5 cents (`check_tuning.py`).
- `audio_test3.py` passes after re-running `calibrate_mix3.py`.
- Joe prefers it to `rm-proc@1` by ear.

### T18. Vocal presence and sign-off (new)
Bring the singer forward in the 1 to 4 kHz band without hurting the band:
- stronger or smarter ducking (side-chain style)
- a brighter voice source or real vocal samples
- possibly lower guitar trims in choruses

**Done when:**
- The vocal-versus-band ratio in 1 to 4 kHz is ≥ −3 dB in rock, metal and pop (now −6.0, −2.1, −5.2).
- Note evenness stays under 3 dB.
- Joe confirms by ear that it reads as a distinct singer.

### T19. Venue fit and gig reviews in game (new)
Wire `reviewGig` into the gig flow. Venue data gets a crowd mix and openness. Review text is generated from the breakdown and flags (formerly T9). Tuning (`REVIEW`, `STYLE_AXES` and the distance table) lives in design data.

**Done when:**
- `v3.test.mjs` review tests pass, including Joe's anchor: a top pop band at a metal festival scores 8.0 ± 0.2.
- Each flag maps to at least two lines of review text.
- The UI shows the playing, fit and crowd breakdown.

### T20. Bank loading and memory on phones (new)
Decode only the current style's instruments. Release buffers when switching style. Measure decode time and memory on the T4 devices.
**Done when:**
- First playback starts within 1.5 s on Joe's iPhone with a cached bank.
- Decoded memory for one style is at most 30 MB.
- No audio glitches when switching styles mid-session.
