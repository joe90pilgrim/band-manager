# Ticket: Self-promotion once per single, and interview rest periods

## Summary
- **Status:** Built, blocked on balance: Balanced on Normal is 39.3% on Talent Show Winners (below the 40% floor). See commit notes; waiting on Joe
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** nothing
- **Can run alongside:** g38

## Target Files
- `game/src/sim/promo.ts`: each self-promotion option can be used once per single.
- `game/src/sim/press.ts`: each interview outlet rests for a number of weeks after it's used.
- `game/src/state/types.ts`: `Release.promoUsed?` (optional list of options used) and `pressRestUntil?` (optional, outlet id to the week it's free again).
- `game/src/state/store.ts`: refusals for both.
- `game/src/screens/Release.tsx` and `game/src/screens/PrFixer.tsx`: show "Already done for this single" and "Available again in week N".
- `game/src/content/tuning.json`, `schema.ts`, `en.json`: `promo.oncePerSingle` (on) and `press.restWeeks` per outlet.
- `game/tools/bots.ts`: bots respect both limits.
- Tests: `game/test/promo.test.ts`, `game/test/press.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** Promotion is a choice to make once per single, not a button to press every week.

- **Self-promotion:** each option (make a video, local radio session) can be used once for each single, and still costs a Release action. The old "once per kind per week" limit goes.
- **Interviews:** still unlimited overall, but after using an outlet it rests for a number of weeks. Placeholders: teen magazine 2, local radio 2, tabloid 3, Saturday morning TV 4. Put them in `tuning.json`.
- Old saves keep working: missing fields mean nothing used and nothing resting.

**Done when:**
- Tests cover: second use for the same single refused, allowed again for a new single, outlet resting until its week, old saves load.
- The balance reports are re-run for all three levels and the before and after win rates are listed. No retuning: that's for the end-of-project balance pass, unless Balanced on Normal falls below 40% on any level (then stop and report).
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and bot sweeps in a subagent. Report only pass or fail, key numbers and the first error.
