# Ticket: Siblings: the feud meter

## Summary
- **Status:** Waiting on Joe's approval of g31
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g31 (approved), g33
- **Level:** 3, Siblings

## Target Files
- `design/g31-notes.md` and `design/g31/`: read first; the feud meter screens are the brief.
- `game/src/sim/feud.ts` (new): the meter, what moves it, and what happens at each state.
- `game/src/state/types.ts`: `feud?` (optional): the level, the two member ids, and who's away and until when.
- `game/src/sim/steps/moodsAndEvents.ts`: move the meter each week; storming off and leaving for good happen here.
- `game/src/sim/steps/runStudioSessions.ts` and `game/src/sim/steps/runGigs.ts`: read the meter (a member who's away misses sessions and gigs; rows make performances wobble).
- `game/src/state/store.ts`: the `peaceTalks` action (one Band action).
- `game/src/screens/Band.tsx`, `band.css`, and the compact meter in `game/src/components/BriefStrip.tsx`.
- `game/src/screens/WeekSummary.tsx`: feud lines.
- `game/src/content/tuning.json`, `schema.ts`, `en.json`.
- `game/src/content/scenarios/siblings.json` and `.en.json`: switch on `feud`, name the pair.
- `game/tools/bots.ts`: a bot move for peace talks.
- Tests: `game/test/feud.test.ts` (new), `game/test/band.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** One number (0 to 100) for how the two siblings feel about each other, with clear states and real consequences, not a full relationship web (spec §4.7).

- **What pushes it up:** a little every week the band is busy; each studio session (creative rows); gigs where one gets the credit (the better performer gets the review line); low mood in either sibling; events and gossip that name them.
- **What brings it down:** rest weeks; a gift to both in the same week; a chart hit or a great review (success papers over the cracks); peace talks.
- **Peace talks:** one Band action. A seeded result: it helps a lot, helps a bit, or backfires (the meter goes up), with odds that get worse the higher the meter is.
- **States:** Getting on (0–39), Bickering (40–59: small chemistry penalty), Rows (60–79: bigger penalty and wobblier gigs), On the edge (80–99: each week a seeded chance one storms off for 1–2 weeks and misses everything). Reaching 100 means one leaves for good.
- When a sibling leaves for good, `BAND_INTACT` fails and their new band appears as a rival chart act with a name from the level's text (g35 makes it the rival if the rival system is on).
- Numbers live in `tuning.json` under `feud`; the level may override them.
- Every level without `feud` is unchanged.

**Done when:**
- Tests cover: each push and pull, each state's effect, storm-off and return, leaving for good, peace talks repeating with the same seed.
- First Steps and Talent Show identical with a fixed seed.
- Screens match the approved g31 designs at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the feud lines.
- Check on a phone that the meter reads clearly from every tab.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
