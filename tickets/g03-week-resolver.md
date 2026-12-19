# Ticket: Weekly turn and the Advance Week resolver

## Summary
- **Status:** Done (branch `feat/g03-week-resolver`, stacked on g02). The callers pass `advanceWeek(state, ctx)` with `WeekTuning` and `ScenarioRules`. g04 needs to add those numbers to `tuning.json`, and the store's old `advanceWeek` skeleton in `state/store.ts` still has to be switched over to the resolver.
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g02. g05–g10 plug their rules into it.

## Target Files
- `game/src/sim/advanceWeek.ts` (new): the pure resolver.
- `game/src/sim/steps/` (new): one file per step, each `(state, ctx) => { state, events }`.
- `game/src/sim/events.ts` (new): typed events for the week summary.
- `game/src/state/types.ts`: add only the fields this ticket needs.
- `game/test/sim.test.ts`
- **Do not touch:** `code/src/gen/**`, and the UI screens.

## Scope
**Goal:** `advanceWeek(state) → { state, summary }`, with the order fixed as in `SPEC-gameplay.md` §3. Each step is a plug-in that g05–g09 fill with real rules. This ticket ships simple stubs.

**Fixed order:**
1. Pay wages, loan interest and overheads.
2. Run booked studio sessions.
3. Run booked gigs.
4. Media and hype decay. The slice has hype decay only.
5. Sales, then the chart.
6. Member moods and random backstage events.
7. Check objectives.
8. Reset weekly actions and increment the week.

**Weekly actions** (`actionsLeft` per hub, for the slice): Band 2, Studio 1, Release 1, Gigs 1. Cash also limits what you can do.

**Win and loss:**
- Win when an objective is met at week end.
- Lose on bankruptcy (cash below 0 at week end, with no loans in the slice), when the week limit passes, or if the band falls below 3 members for 2 weeks running.

**The summary** is a list of typed events (`gigReview`, `chartMove`, `sale`, `wage`, `moodChange`, `memberQuit`, `objective`, `gossip`) with the numbers needed to show them.

**Done when:**
- Tests cover:
  - the step order is fixed
  - the resolver is deterministic for the same state
  - the bankruptcy, timeout and band-collapse losses trigger
  - a stubbed winning run triggers the win
  - 52 weeks resolve in under 50 ms in Node

**Decisions needed from Joe:** none. The numbers come from g04 and get tuned in g11.

## Execution Rules
- Read only the Target Files first, plus `SPEC-gameplay.md` §3.
- Keep every step pure: no DOM, no audio, no storage.
- Run tests in a subagent and report pass/fail and timing.
