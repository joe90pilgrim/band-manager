# Ticket: Levels drive the settings

## Summary
- **Status:** Ready
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g18 (playtest numbers settled)
- **Can run alongside:** g21 (Claude Design)
- **From:** Campaign plan, 19 Dec 2026 (`SPEC-gameplay.md` §2.1, §2.2, Phase 2)

## Target Files
- `game/src/content/scenarios/first-steps.json`: add `unlockedSystems` (moved from tuning), `venues` (list of venue ids), `tuningOverrides` (empty for First Steps), `startingHype`.
- `game/src/content/scenarios/index.ts` (new): the list of levels in campaign order, and `scenarioById(id)`.
- `game/src/content/scenarios/first-steps.en.json` (new): the `scenarios.firstSteps` text, moved out of `en.json`.
- `game/src/content/en.json`: remove the moved text only.
- `game/src/content/tuning.json`: remove `unlockedSystems`.
- `game/src/content/schema.ts`: validate the new scenario fields and the per-level text file.
- `game/src/sim/difficulty.ts`: `rulesFor(difficulty)` becomes `rulesFor(scenarioId, difficulty)`. It applies the scenario's `tuningOverrides` first, then the difficulty, and filters the venues to the scenario's list. Keep the cache, keyed by both.
- `game/src/app/App.tsx`: `weekContextFor` reads the scenario from `state.scenarioId`, not a hard-wired import.
- `game/src/app/TabBar.tsx`: `visibleTabs` takes the scenario's unlocks.
- Tests: `game/test/content.test.ts`, `game/test/sim.test.ts`, `game/test/gigs.test.ts`.
- **Do not touch:** `code/**`, any sim maths, `game/tools/**`.

## Scope
**Goal:** Everything that differs between levels comes from the level's own files, so later levels are mostly data. First Steps must play exactly as it does today.

- A scenario's `tuningOverrides` is a partial copy of `tuning.json`'s shape. It is deep-merged over the base tuning, and the difficulty is applied after it. Arrays replace and are not merged.
- Venues stay defined in `tuning.json` (numbers) and `en.json` (names). A scenario picks which ones it uses by id, and may add its own venues in its own files (`venues` entries with full data are allowed in the scenario file; their words go in the level's text file).
- Level text is looked up as `scenarios/<id>.en.json` first, then `en.json`. Shared text stays in `en.json`.
- The other modules that build rules at import time (`GIG_RULES`, `BAND_RULES`, `CHART_RULES`, `PROMO_RULES` and so on) keep their defaults for tests. The game always passes the level's rules through the week context, as g13a already does for difficulty.

**Done when:**
- A fixed-seed run of First Steps (same choices, 24 weeks) gives an identical final state before and after this ticket. Add this as a test.
- A test level in `test/fixtures/` with a different venue list, a tuning override and an extra unlock gets the right rules and tabs.
- `npm test` and `npm run build` pass.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
