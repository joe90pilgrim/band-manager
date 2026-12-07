# Ticket: Game state model, seeded randomness and saves (autosave plus 3 slots)

## Summary
- **Status:** Ready once g01 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g01

## Target Files
- `game/src/state/types.ts` (new): game types, from `SPEC-gameplay.md` §5, extended as listed below.
- `game/src/state/store.ts` (new): a tiny store (Preact signals) with actions as pure functions `(state, args) => state`.
- `game/src/state/rng.ts` (new): wraps `@music/gen/rng.mts` `stream()` for game randomness.
- `game/src/state/save.ts` (new): IndexedDB with a localStorage fallback, plus a versioned schema and migrations.
- `game/test/state.test.ts`, `game/test/save.test.ts`
- **Do not touch:** `code/src/gen/**`. Music records (`SongRecord`, `RecordingRecord`) are imported, never redefined.

## Scope
**Goal:** one serialisable `GameState`. The same seed and the same actions always give the same game.

- **`GameState`:**
  - `saveSchema`, `scenarioId`, `week`, `cash`, `seed`
  - `band` (`name`, `style`, `members: BandMember[]`, `hype`, `chemistry`)
  - `market` (hire pool, song catalogue)
  - `songs: SongRecord[]`, `recordings: RecordingRecord[]`, `releases: Release[]`, `labelDeal | null`
  - `bookings` (studio sessions and gigs by week)
  - `chart` (this week's and last week's Top 40)
  - `objectives` progress, `log` (the week summaries)
  - `actionsLeft` per hub this week
- **Randomness:** every random draw uses `stream(seed, week, purpose, id)`, so no `Math.random` anywhere in the game logic. Add a lint rule or test that fails if `Math.random` appears in `game/src/state` or `game/src/sim`.
- **Saves:**
  - autosave after every Advance Week
  - 3 manual slots, each with name, scenario, week, cash and date
  - load, delete, and "continue" from the autosave
  - unknown future schema versions are refused with a message
- **Size:** a 24-week save is under 200 KB. Store music as records, never audio.

**Done when:**
- Tests cover:
  - a state survives JSON round-trip, save and load in every slot
  - the same seed and action list from a fresh start give identical state after 10 weeks
  - a v0→v1 migration fixture loads
  - the save-size check passes
  - the `Math.random` guard works

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first, plus `SPEC-gameplay.md` §5 and `code/src/gen/types.mts` (types only).
- Run tests in a subagent and report pass/fail only.
