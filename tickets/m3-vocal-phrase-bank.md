# Ticket: Vocal phrase bank (phrases, chops and shouts, pre-shifted to every key)

## Summary
- **Status:** Ready once m1 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** m1 (licence audit)

## Target Files
- `code/test/render_real_vocals.py`: the working prototype. Lift `phrases()`, `chops()`, `rb()` and the key choices out of it.
- `code/tools/build_vocalbank.py` (new)
- `code/assets/loops/manifest.json`: add vocal entries.
- `code/bank/rm-vocals-1/` (new output folder)
- `code/src/gen/v5/vocalIndex5.mts` (new, generated)
- **Do not touch:** `code/src/gen/v1`–`v4`, the existing banks, and the golden files.

## Scope
**Goal:** real vocal parts that the hybrid engine (m4) can place in any song, in key, with no pitch shifting on the phone.

- **Manifest per vocal source:**
  - `voice` (e.g. `male-rock-1`, `female-chops-1`)
  - `kind`: `phrase` | `chop` | `shout` | `texture`
  - measured `keyCentre` and `tonality`
  - `genres` it suits
  - `bpm` (if rhythmic)
- **Build steps:**
  1. Cut each source into items. Phrases are syllables joined across gaps under 0.35 s; chops are cut at onsets; duplicate chops are dropped.
  2. Record the cut points in the manifest.
  3. For each item, render pitch shifts from −3 to +3 semitones with formants kept (Rubber Band, as in the prototype), plus high-pass, light compression and level normalising.
  4. Encode, then hash the bank.
- **Generated index:** per item, `id`, `voice`, `kind`, `durationBeats` at its native tempo (or seconds for free-time phrases), and which shifts exist.
- **Sources and suggested use** (from analysing the audio; Joe confirms by ear):

  | File | What it is | Suggested use |
  |---|---|---|
  | `378695__karolist` | Male rock lead, Ab major centre, 4 phrases | Lead for rock, metal, punk, indie |
  | `478625__f-r-a-g-i-l-e` | Female dry chops, Bb major / G minor | Pop lead hook, indie backing |
  | `649429__liquid_tribal` | 1-bar gibberish loop at 118 BPM | Rhythmic backing |
  | `523227__szegvari` | Female sung line, about 18 s, E minor / G major, no gaps | Second lead voice for indie and pop (no shift needed in G). Cut at breaths with a lower silence threshold. |
  | `362116__aptbr` | Low, continuous 12 s vocal loop, C major or minor | Pad or "ooh" texture under choruses |
  | `785311__dpath` | Jazzy scat, 8 bars at 160 BPM, F# minor / A major | Doubtful genre fit. Try it as a punk or rock texture (A at 0 semitones for rock), or leave it out. |
- **Size budget:** under 6 MB of Opus for the whole bank. Report the decoded size per song.

**Done when:**
- The bank builds bit-identically twice and its hash is frozen.
- A test renders one phrase per voice at each shift and checks that its measured pitch centre moved by the intended number of semitones (±0.5).
- Re-rendering `round4/listening/r3-with-loop-drums/*c_*.mp3` from the bank instead of the prototype gives audio within 0.5 dB of the current files.

**Decisions needed from Joe:**
- New vocal material. Today there are only 4 usable lead phrases from one male voice. The aim is 2–3 voices with 15–30 phrases each, plus shouts and "woah"-type chants per genre (punk gang shouts, metal screams, pop/indie hooks).
- Whether we can use only part of a source (for example, dropping a phrase that sounds out of tune).

## Execution Rules
- Read the Target Files first. Read `render_real_vocals.py` fully, because it is the reference.
- Run the builds and pitch checks in a subagent. Report only pass/fail, bank size and any phrase that failed its pitch check.
- Don't listen-test by guessing. Anything that needs ears goes into "Decisions needed from Joe" in the final report.
