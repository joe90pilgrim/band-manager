# Ticket: Wire difficulty into wages, gig pay and sales

## Summary
- **Status:** Done, 19 Dec 2026 (built in the g18 session). Normal bot results byte-identical on seeds 1–20; npm test 283 passed, build passed, test:ui 10 passed. One file outside the Target Files: `game/test/chart.test.ts` (the sales-units test).
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g13
- **From:** g13 report: only starting cash and weekly overheads change with difficulty so far

## Target Files
- `game/src/sim/difficulty.ts`: `tuningFor` already scales wages, venue fees and sales units. Add `rulesFor(difficulty)`, which builds `BandRules`, `GigRules` and `ChartRules` from `tuningFor(...)` (reuse the existing `bandRulesFrom`, `gigRulesFrom` and `chartRulesFrom`), cached per level.
- `game/src/sim/band.ts`, `game/src/sim/gigs.ts`, `game/src/sim/chart.ts`: export the `*RulesFrom` builders if they aren't already. No change to any number or behaviour.
- `game/src/sim/advanceWeek.ts`: let `WeekContext` carry the rules (optional, default is the Normal ones), so the steps read them from there.
- `game/src/sim/steps/runGigs.ts`, `salesAndChart.ts`, `moodsAndEvents.ts`: use the context's rules (these three build the hire pool, gig pay and sales).
- `game/src/app/App.tsx`, `game/src/screens/Band.tsx`, `game/src/screens/Gigs.tsx`, `game/src/screens/WeekSummary.tsx`: use `rulesFor(difficultyOf(state))` instead of the fixed `BAND_RULES` / `GIG_RULES`, so what the screens show matches what the week pays.
- `game/src/sim/studio.ts`: only if it needs the band rules for wages; otherwise leave it.
- `game/tools/bots.ts`: pass the same rules, so the bots play what the app plays.
- Tests: `game/test/sim.test.ts`, `game/test/gigs.test.ts`, `game/test/state.test.ts`.
- **Do not touch:** any number in `tuning.json` (g18 tunes them), `code/**`, the generators.

## Scope
**Goal:** The `wages`, `gigPay` and `salesUnits` multipliers from g13 actually change the game.

- Wages: hire-pool candidates and the starting roster are paid at the level's wage scale, and weekly wages follow.
- Gig pay: venue fees scale. The forecast shown on the Gigs tab must match what the gig pays.
- Sales units: units per hype point scale.
- **Normal must equal today's game exactly:** same seed, same results.
- Rules objects stay pure data. No `if (difficulty)` checks inside the sim; the only place that knows about difficulty is `rulesFor`.

**Done when:**
- On Easy and Hard, a seeded game shows different wages, gig pay and sales from Normal, with tests that prove each one.
- Normal bot results are byte-identical to before (balanced, cautious, reckless, idle; seeds 1–20).
- `npm test`, `tsc --noEmit` and `npm run test:ui` pass. Two UI specs (`offline`, `studio`) already fail on the audio line before this ticket. Don't count them as new failures.

## Execution Rules
- Read only the Target Files first.
- Run builds, tests and the bot parity check in a subagent. Report pass/fail, counts and the first error.
- List every file changed outside the Target Files (there should be none).
