# Ticket: New objective types

## Summary
- **Status:** Ready once g19 is done
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g19, g19a (the brief strip)
- **Can run alongside:** g22

## Target Files
- `game/src/sim/advanceWeek.ts`: `ObjectiveDef` gains the new kinds.
- `game/src/sim/steps/checkObjectives.ts`: work them out.
- `game/src/content/schema.ts`: `ScenarioObjective` and its validator.
- `game/src/components/objectives.tsx`: show progress for each kind. The same short progress line also feeds the brief strip (`game/src/components/BriefStrip.tsx`, from g19a), e.g. "Brief: two Top 10 hits · 1 of 2".
- **Read first, change never:** `design/g21-notes.md` ("Brief strip") and `design/system/components.md` (BriefStrip).
- `game/src/content/en.json`: objective text.
- Tests: `game/test/sim.test.ts`.
- **Do not touch:** `code/**`, everything else in `game/src/sim/`.

## Scope
**Goal:** The objective types levels 2 to 4 need. Festival and tour objectives come with those features later.

- `CHART_HITS`: `count` different releases each peak at `target` or better (Talent Show: two Top 10 hits).
- `CHART_NUMBER_ONE_BY_WEEK`: a release is number 1 on the chart in week `week` (Christmas). Only that week counts.
- `BAND_INTACT`: the members listed in `memberIds` (or every locked member, if left out) are all still in the band when the level ends. This is checked at the end, and alongside another objective it means "both", so add:
- `ALL_OF`: a list of objectives that must all be done. The level is won when every one is done.
- Any objective may have an optional `byWeek`. If that week passes without it being done, it can no longer be won (the level is lost on time if it was the only route).
- First Steps' objectives work exactly as before.

**Done when:**
- Each kind has tests for done, not done, and missed its week.
- The brief strip fits on one line at 375 px for every kind.
- The objective drawer shows sensible progress for each (e.g. "1 of 2 hits", "Christmas week: not there yet").
- `npm test` and `npm run build` pass.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
