# Ticket: Festivals

## Summary
- **Status:** Ready once g31 is approved and g33 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g31 (approved), g33
- **Can run alongside:** g34, g35
- **Level:** 3 onwards

## Target Files
- `design/g31-notes.md` and `design/g31/`: read first; the festivals section is the brief.
- `game/src/sim/festivals.ts` (new): the season, applications, decisions and the slot.
- `game/src/sim/gigs.ts` and `game/src/sim/steps/runGigs.ts`: a festival slot is played as a gig at a `festival` tier venue (the tier's numbers already exist in `tuning.json`); the slot changes the fee, crowd and hype.
- `game/src/state/types.ts`: `festivals?` (optional): applications and their answers.
- `game/src/state/store.ts`: the `applyToFestival` action (one Live action).
- `game/src/sim/steps/mediaAndHype.ts`: answers arrive on the decision date; a last-minute cancellation can arrive as a decision ("Can you fill in tomorrow?").
- `game/src/sim/advanceWeek.ts`, `game/src/sim/steps/checkObjectives.ts`, `game/src/components/objectives.tsx`: a new `FESTIVAL_SLOT` objective (`minSlot`: opening, afternoon or headliner; optional `festivalId`).
- `game/src/screens/Gigs.tsx` and `gigs.css` (the Live tab): the Festivals section.
- `game/src/content/tuning.json`, `schema.ts`, `en.json`.
- `game/src/content/scenarios/siblings.json` and `.en.json`: switch on `festivals`, list the level's festivals, add the slot to the `ALL_OF` objective.
- `game/tools/bots.ts`: a bot move for applying.
- Tests: `game/test/festivals.test.ts` (new), `game/test/sim.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** A festival slot as a goal worth chasing: one special gig, with a deadline to apply and a bar to clear.

- A level lists its festivals: name, the week it happens, the week applications close, what it looks for (a weighting of buzz, best chart place and average review) and its slots.
- Applying costs one Live action. On the decision week the festival scores the band and offers the best slot it clears, or turns them down. Seeded, with a little luck.
- The festival week is booked automatically; nothing else can be booked that week. The gig uses the existing gig maths at the festival tier, scaled by the slot.
- Draft 3 festivals for Siblings in the satirical tone (a muddy farm weekend, a boutique one with yurts and oat milk, a big corporate one sponsored by a phone network you invent).
- Every level without `festivals` is unchanged.

**Done when:**
- Tests cover: apply, deadline passed, accepted at each slot, turned down, the cancellation offer, the objective done and missed.
- First Steps and Talent Show identical with a fixed seed.
- Screens match the approved g31 designs.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the festivals' names and words.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
