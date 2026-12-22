# Ticket: Christmas Number One: scandals that hurt, and keeping egos busy

## Summary
- **Status:** Ready once g52 is done (g51 approved 22 Dec 2026)
- **Ceiling:** Opus · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g51 (approved), g52
- **Level:** 4, Christmas Number One

## Target Files
- `design/g51-notes.md` and `design/g51/`: read first; the risk marker, tasks, scandal card, date and win screen are the brief.
- `game/src/sim/trouble.ts` (new): each member's weekly risk, tasks, and the scandal roll for levels that use it.
- `game/src/sim/press.ts` (`rollScandal` only) and `game/src/sim/steps/mediaAndHype.ts`: use the new roll when the level has `trouble`.
- `game/src/sim/band.ts` (`trainMember`) and `game/src/sim/press.ts` (`bookInterview`): both mark the member as busy this week, only on levels with `trouble`, so other levels' saves don't change.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only): add the level's `trouble` numbers to its rules, so `tuningOverrides` can change them (g55 needs this).
- `game/src/sim/score.ts`, `game/src/state/types.ts` and `game/src/screens/Ending.tsx`: clean weeks in the score.
- `game/src/state/store.ts`: the `keepBusy` action.
- `game/src/screens/Band.tsx`, `band.css`, `game/src/components/MemberCard.tsx`, `DecisionCard.tsx`, `decision.css`, `game/src/screens/WeekSummary.tsx` (scandal cards and the win moment), `game/src/app/StatusBar.tsx`, `game/src/app/frame.css` (win moment only).
- `game/src/content/tuning.json` (a new `trouble` block only), `schema.ts`, `en.json`.
- `game/src/content/scenarios/christmas.json` and `.en.json`: switch on `trouble`; the level's own scandals.
- `game/tools/bots.ts`: a bot move for tasks.
- Tests: `game/test/trouble.test.ts` (new), `press.test.ts`, `score.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`, the shared `press` and `decisions` numbers.

## Scope
**Goal:** Idle egos get in the paper, and every scandal costs hype. The player decides each week who to keep busy and who to risk.

**Why it needs new rules:** today only one scandal can wait at a time, the chance tops out at 60% for the whole band, and "Lean in" *raises* hype by 6 to 8. The scandal numbers are also read straight from `tuning.json`, so a level can't change them in `tuningOverrides`. Keep that shared system as it is for levels 2 and 3, and add this one beside it.

- **Risk:** at the end of each week, every member has their own seeded chance of a scandal. It starts from a base chance and goes up with ego and for `party_animal` and `unpredictable`. Then:

  | What they did this week | Risk |
  | --- | --- |
  | Training, an interview or a task | none |
  | The band played a gig or recorded | half |
  | Nothing, or a rest week | full |

  A gig only halves it, or gigging every week would solve the level. A rest week is not a task: idle hands.
- **How many:** at most two scandals a week. As a starting point, an untouched band should get at least one in about nine weeks out of ten.
- **Risk marker:** Behaving, Restless or Trouble, worked out from the same number the roll uses, so it never lies. It updates as soon as the player books something.
- **Tasks:** "Keep them busy" costs one Band action and covers one member for this week. Draft four, each with a small side effect so there's a real choice, for example: open a village fete (a little hype, a little mood lost), judge a vegetable show (free, and they're insulted), a celebrity cookery show (some hype, costs money), a silent retreat (mood up, costs more). A member can do one a week. Tasks don't stop them playing a gig.
- **The scandals:** eight new ones for this level, answered the same week. No choice raises hype. Roughly: say nothing (−8 hype), apologise (−5 hype, and their mood drops), pay to bury it (costs a lot, and there's a chance it comes out anyway for −12). Default: say nothing. The hype cost shows on the card.
- **Score:** this level can only be won in week 20, so "weeks to spare" would always be 0. On levels with `trouble`, that part of the score counts clean weeks instead (weeks with no scandal, 40 points each as a start), win or lose, with its own label on the score screen. Every other level scores exactly as before.
- **Clean weeks** get a line in the week summary.
- **The win moment** (`design/g51-notes.md` section 7, screen 18): this level's own headline, caption, "Christmas edition" masthead, paper-hats picture and zine snow, with the "Level won" stamp at the bottom right of the page. The snow falls once; with reduced motion it's simply there. Every other level's win moment stays as it is.
- **End week loses its ›** in the status bar on every level (Joe, 22 Dec 2026), if g52 hasn't already done it.

**Tone:** celebrity silliness, not cruelty: fountains, swans, golf buggies, a feud with a weatherman. No jokes about addiction, assault or anyone's body.

**Done when:**
- Tests cover: each row of the risk table, the two-a-week cap, each task's effect, each scandal choice, the marker matching the roll, clean weeks in the score, and the same seed giving the same run.
- First Steps, Talent Show and Siblings end in an identical state, with identical scores, with a fixed seed.
- An old save from g52 loads and plays on.
- Screens match the approved g51 designs at 375 and 430 px, including the win moment with and without reduced motion.
- The other levels' win moments look the same as before.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the scandals and tasks.
- After a few weeks of play: do scandals hurt enough to change what you do?

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
