# Ticket: Drum loop bank per genre (grooves, fills, intro and ending hits)

## Summary
- **Status:** Ready once m1 is done. Ships with one groove per genre; more loops can be added later with no code change.
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** m1 (licence audit)

## Target Files
- `code/tools/build_loopbank.py`: generalise it to build several banks from one manifest.
- `code/assets/loops/manifest.json`
- `code/bank/` (new output folder: `rm-drums-<genre>-1/`)
- `code/src/gen/v4/bankIndex4.mts`: this file is generated. Extend the generator script; don't edit the file by hand.
- `code/test/v4.test.mjs`
- **Do not touch:** `code/bank/rm-loops-indie-1/` (frozen, golden-hashed), `code/src/gen/v1`–`v4` sources, and `test/golden/*.json`.

## Scope
**Goal:** a versioned drum bank for each genre (rock, metal, punk, pop, indie), built from the Hardcore-SCM loops, that the hybrid engine (m4) can pick parts from.

- **Manifest tags:**
  - `role: "drums"`
  - `genre`
  - `part`: `groove` | `fill` | `intro` | `ending`
  - `feel`: `verse` | `chorus` | `any`
  - `bpm`, `bars`
- **Cutting:** each Hardcore-SCM file is a long multi-bar performance. Cut it into:
  - grooves of whole numbers of bars
  - one-bar fills, chosen where the drum activity rises in the last bar of a phrase
  - an ending hit
  
  Record the cut points in the manifest so the cuts are repeatable. No auto-detection at build time.
- **Processing:** keep each loop at its native tempo (no stretching at build time); m4 stretches drums at playback. Normalise per bank, encode Opus and MP3, and hash. Same rules as `rm-loops-indie-1` (wrap-pad, bit-exact encodes, frozen bank hash).
- **Bank index:** one generated entry per bank, holding `ref`, `genre`, `bpm` (native), and the parts with their tags.

**Done when:**
- 5 banks build bit-identically twice.
- Each bank has at least 1 groove, 1 fill and 1 ending.
- Bank hashes are frozen in `test/golden/`.
- Decoded memory per bank is under 15 MB, and this is reported in the test output.

**Decisions needed from Joe:**
- Are the auto-chosen fill and ending cut points right? Joe listens to `round4/listening/drum-cuts/` (one MP3 per cut) and approves or moves them.
- Which further Hardcore-SCM loops to add, aiming for 3–4 grooves and 2–3 fills per genre. Add them over time; there's no need to wait.

## Execution Rules
- Read only the Target Files first. Look at `rm-loops-indie-1/bank.json` for the output shape, and don't read any other bank's files.
- Run the bank builds and tests in a subagent. Report only bank refs, sizes and pass/fail.
- Never modify a bank folder that has a frozen hash: bump the version instead.
