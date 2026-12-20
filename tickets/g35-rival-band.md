# Ticket: The rival band

## Summary
- **Status:** Ready once g31 is approved and g33 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g31 (approved), g32, g33
- **Can run alongside:** g34, g36
- **Level:** 3 onwards

## Target Files
- `design/g31-notes.md` and `design/g31/`: read first; the rival band section is the brief.
- `game/src/sim/rival.ts` (new): the rival's plans, stunts and the head-to-head record.
- `game/src/sim/chart.ts`: the rival is one of the existing rival acts, flagged by the level. Their release timing may lean towards clashing with the player's releases. No change to how sales are worked out.
- `game/src/state/types.ts`: `rival?` (optional): which act, rivalry level, head-to-head wins.
- `game/src/sim/steps/salesAndChart.ts`: after the chart, compare the two acts' best singles and update the head-to-head.
- `game/src/sim/steps/mediaAndHype.ts`: the rival's stunts arrive as decisions.
- `game/src/screens/PrFixer.tsx` and `press.css`: the Rival band section.
- `game/src/content/tuning.json`, `schema.ts`, `en.json`: rival rules and the stunt decision templates.
- `game/src/content/scenarios/siblings.json` and `.en.json`: switch on `rival`, name the rival act and write its blurb.
- `game/src/sim/feud.ts` (from g34, if done): a sibling who leaves for good becomes the rival. If g34 isn't done yet, leave a clearly marked hook.
- `game/tools/bots.ts`: bots answer rival stunts through their existing decision policy; nothing new unless needed.
- Tests: `game/test/rival.test.ts` (new).
- **Do not touch:** `code/**`.

## Scope
**Goal:** A named act that feels like it's watching you, using the chart and the inbox you already have.

- The level names one rival act (a smug band from the same town, in Siblings). They're in the chart like any rival, with a little more hype than most at the start.
- **Head-to-head:** each week both acts have a single in the chart, the higher one wins the week. Beating them gives a small hype and mood boost; losing a run of weeks hurts mood.
- **Stunts:** a seeded chance each few weeks of a stunt, sent as a decision: they slag you off in a magazine (rise above it / fire back / start a public feud for buzz), they release the same week as you, they poach your support slot, they're seen with your label boss. 6 stunt templates, with a mocking pull-quote each.
- **Rivalry level:** goes up with each clash and public spat; higher rivalry means bigger buzz swings both ways.
- Every level without `rival` is unchanged.

**Done when:**
- Tests cover: head-to-head counting, stunts repeating with the same seed, the rival's release leaning towards yours, a leaving sibling becoming the rival.
- First Steps and Talent Show identical with a fixed seed.
- Screens match the approved g31 designs.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the rival's name, blurb and stunt writing.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
