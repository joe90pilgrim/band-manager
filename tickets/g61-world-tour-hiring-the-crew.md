# Ticket: Final World Tour: hiring the crew

## Summary
- **Status:** Done, 22 Dec 2026. Waiting on Joe's edit pass on the crew and their lines (`crew` in `game/src/content/scenarios/world-tour.en.json`, and `crew` in `game/src/content/en.json`). Joe to check: nobody can be let go once a leg is booked (not only mid-leg), and the crew's last-night lines show on an extra week review card that isn't in the g57 designs. For g62: every number in the `crew` block of `tuning.json` is a placeholder.
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g57 (approved), g60
- **Level:** 5, Final World Tour

## Decisions from g57 (Joe, 22 Dec 2026): don't miss these
These are also in `design/g57-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g57 designs approved.** Crew screens 07 to 11, the no-crew booking screen (17) and the crew line under the tiredness forecast (15).
- **Crew names approved:** Pat Kettle (tour manager), Clive Hum (sound engineer), Big Dougie (roadie).
- **Tone (Joe, 22 Dec 2026):** age jokes are fine. They can't carry their own gear, and they've been pampered for so long that someone else does everything for them, including knowing where they're going: they haven't planned their own tea since 1983. No memory loss, illness, falls, hospital or dying.

## Target Files
- `design/g57-notes.md` and `design/g57/`: read first; the crew screens are the brief.
- `game/src/sim/crew.ts` (new): the three jobs, hiring, letting go, and what each one does.
- `game/src/sim/tour.ts`: nobody sets off without a crew; tiredness, travel cost, sound and the accounts read the crew.
- `game/src/sim/steps/payUpkeep.ts`: crew wages.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only), `game/src/sim/events.ts`, `game/src/state/types.ts`, `game/src/state/store.ts` (`hireCrew`, `letCrewGo`).
- `game/src/screens/Band.tsx`, `band.css`, `game/src/screens/Gigs.tsx` (the booking step), `game/src/screens/WeekSummary.tsx`.
- `game/src/content/tuning.json` (a new `crew` block only), `schema.ts`, `en.json` (including the "Something new" card and the level select "New" tag).
- `game/src/content/scenarios/world-tour.json` and `.en.json`: switch on `crew`, the crew's names and words, a mention in the welcome letter.
- `game/tools/bots.ts`: a bot move for hiring.
- Tests: `game/test/crew.test.ts` (new), `tour.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/gigs.ts`.

## Scope
**Goal:** The band is too old to do this alone. Each crew member solves a different problem, and each one eats into the profit.

- **Three jobs, one person each** (numbers are starting points):

  | Job | Wage a week | What they do |
  | --- | --- | --- |
  | Tour manager | £500 | The band gets 40% less tired on tour. Enforced naps |
  | Sound engineer | £600 | Everyone plays as if they were 8 skill better on tour. Also knows which knob is the volume |
  | Roadie | £350 | Travel costs a third less. In charge of the stairlift |

- **No crew, no tour:** a leg can't be booked without at least one. The refusal is the joke: nobody in the band can lift an amp, or knows which city they're in, because they haven't planned their own tea since 1983.
- **Hiring** costs one Band action. Wages start that week and carry on at home as well as away, so hiring early costs money. Wages in weeks away count in the tour accounts; wages at home only come out of cash.
- **Letting someone go** is free, but not in the middle of a leg.
- **The booking screen's forecasts** use whoever is hired, and change as soon as that does.
- **The sound engineer's 8 points** apply to tour shows only. They never change the member's own skill, or what lessons do.
- **Words:** three crew members with a name, a one-line history and a line each for being hired, being let go and the last night of the tour. They've all toured with worse.

**Done when:**
- Tests cover: booking refused with no crew, each effect on its own and all three together, wages at home and away, not letting go mid-leg, the forecast matching what happens, and saving and loading.
- Every other level ends in an identical state with a fixed seed.
- Tests check the rules, not the placeholder numbers.
- Screens match the approved g57 designs at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the crew and their lines.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
