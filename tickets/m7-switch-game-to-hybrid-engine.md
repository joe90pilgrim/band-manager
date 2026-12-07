# Ticket: Switch the game to the hybrid engine, and update the music spec

## Summary
- **Status:** Blocked on Joe's sign-off by ear for m4
- **Ceiling:** Sonnet · Low
- **Worker:** Claude Code
- **Depends on:** m4, m5 and m6, plus Joe's sign-off

## Target Files
- `code/src/gen/songs.mts`: set `CURRENT_GENERATOR = 5`.
- `code/test/persist3.test.mjs`: pin it to `generatorVersion: 3` explicitly, so it keeps testing v3.
- `round3/SPEC-music-system.md` → copy to `SPEC-music-system.md` at the repo root and add a round 4/5 section.
- `round4/FINDINGS-round4.md`: add a one-line status update at the top.
- **Do not touch:** generator sources and golden files.

## Scope
**Goal:** new songs use v5. Old songs and recordings keep playing on the generator they were made with.

- Flip `CURRENT_GENERATOR` to 5. v1–v4 stay registered and keep replaying.
- **Spec update.** Lock:
  - the bank model: loop banks, drum banks and the vocal bank, each versioned and hash-frozen
  - the v5 composition rules
  - the default mix (m5)
  - `AudioPreviewService` as the only game-facing interface (m6)
  - record fields (`drumBank`, `vocalBank`, `mixLevels`)
  - the licence rule (m1)
  - open risks
- Mark round 3's ticket list as replaced by `tickets/`.

**Done when:**
- All suites pass: golden v1–v5, logic, v3, v4, v5, persistence, sampler, both audio suites and the UI suite.
- A song created before the switch still replays bit-identically.

**Decisions needed from Joe:**
- The sign-off itself.

## Execution Rules
- Read only the Target Files first.
- Run the full suite in one subagent. Report pass/fail per suite.
