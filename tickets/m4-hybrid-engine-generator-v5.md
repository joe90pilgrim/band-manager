# Ticket: Hybrid music engine: generator v5 (round 3 players, real drums and real vocals)

## Summary
- **Status:** Ready once m2 and m3 are done
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** m2 (drum banks) and m3 (vocal bank). Unblocks m5, m6 and m7.

## Target Files
- `code/src/gen/v5/` (new): `types5.mts`, `compose5.mts`, `generator5.mts`
- `code/src/gen/songs.mts`: register `GENERATORS[5]`, add `HYBRID_GENERATOR`, and handle the v5 fingerprint and length.
- `code/src/gen/types.mts`: add optional `drumBank` / `vocalBank` refs on `SongRecord` and `RecordingRecord`.
- `code/src/gen/index.mts`: exports.
- `code/src/render/hybridRenderer.mjs` (new): it combines `sampler.mjs`, which plays bass, guitars and keys from the plan's notes, with the slice playback from `loopRenderer.mjs`, used for the drums and vocals.
- `code/test/v5.test.mjs` (new), `code/test/audio_test5.py` (new), `code/test/golden.test.mjs` (add v5 fixtures)
- Reference only: `code/test/make_r3_loopdrums.py` and `code/test/render_real_vocals.py` (the prototypes Joe approved)
- **Do not touch:** `code/src/gen/v1`–`v4`, `review.mts`, `perform.mts`, `traits.mts`, `test/golden/v1`–`v4.json`.

## Scope
**Goal:** the sound Joe approved in `round4/listening/r3-with-loop-drums/*c_*.mp3` and the mixer, built as a frozen, deterministic generator.

- **Composition:**
  - Call the frozen `compose3` to get bass, guitar and keys parts for every style.
  - Drop round 3's drum and synth vocal stems, and replace them as follows.
- **Drums:**
  - Choose from the song's genre bank (m2): a groove per section (by `feel`), a fill on the last bar before each section change, an intro hit, and an ending hit on the final bar.
  - Drums play at `rate = songBpm / loopBpm`, which must stay within ±10%; pitch drift on drums is acceptable. If no loop fits, choose the song tempo from the loops' range, and document the rule.
- **Vocals:**
  - Verses: phrases alternate, one every 2 bars, coming in just after the downbeat. Choruses: the two longest phrases alternate as a hook. Pop uses the chopped-hook pattern instead. Backing goes in choruses.
  - Each phrase uses the pre-shifted bank version closest to the song's key.
  - Rules come from `render_real_vocals.py`.
- **Performance:**
  - Bass, guitar and keys use v3's existing per-note performance.
  - Drums and vocals use v4's per-beat slices (timing offset, missed beats, flubs), driven by the same `profile()`.
- **Determinism:**
  - Same arithmetic rules as v3/v4 (no banned `Math.*` in `src/gen/v5`).
  - The song is the seed plus the bank refs. Each record names its banks, and an unknown bank throws a clear error.

**Done when:**
- `v5.test.mjs` covers:
  - songs are complete and at most 60 s
  - the drum rate is within ±10% for every style over 300 seeds
  - fills land only on the bars before a section change
  - the fingerprint does not depend on the band
  - JSON round-trip, and persistence across a fresh process
- `audio_test5.py` covers:
  - no clicks (the pure-tone swap test from `audio_test4.py`)
  - decoded memory per song under 35 MB
  - skill 35 under pressure is measurably sloppier than skill 90 in the studio
  - the ending fades to silence
- The v5 golden plans are frozen.
- All v1–v4 suites still pass unchanged.

**Decisions needed from Joe:**
- Sign-off by ear on 5 exported songs (one per genre) against the `c` files.
- Whether keys stay in the mix. Joe pulled them down in 4 of 5 songs.

## Execution Rules
- Read only the Target Files first. For v3 behaviour, read `v3/compose3.mts` and `v3/generator3.mts`; skim, don't read whole test files.
- Build and run all suites in subagents. Report only pass/fail counts and the first failure.
- Never edit a frozen generator to make a test pass. If v3 needs a change, stop and report it.
