# Ticket: Final World Tour: multi-week tours

## Summary
- **Status:** Done, 22 Dec 2026. Waiting on Joe's edit pass on the legs, venues and lines (`tour` in `game/src/content/scenarios/world-tour.en.json`, and `tour` in `game/src/content/en.json`), and on him playing a full leg on his phone: is there enough to do while they're away? For g61: `travelCost` and the travel tiredness in `game/src/sim/tour.ts` are where the tour manager plugs in, and `legAccounts` is where crew wages go. For g62: every number in the `tour` block of `tuning.json` is a placeholder.
- **Ceiling:** Opus · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g57 (approved), g58, g59
- **Level:** 5, Final World Tour

## Decisions from g57 (Joe, 22 Dec 2026): don't miss these
These are also in `design/g57-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g57 designs approved,** including booking a leg as a full screen with the action bar, and the win headline "Last night. Probably.".
- **Venue names approved:** The Old Gasworks (Rotterdam), Le Grand Hangar (Lyon), Halle Nord (Düsseldorf), The Harbour Shed (Copenhagen). Still check none is a real venue in that city.
- **Screens for this ticket:** 12 to 16, 18 to 23, 25 and 27 (see the table in the notes). The crew parts of the booking screen are g61's.
- **Tone (Joe, 22 Dec 2026):** age jokes are fine. They can't carry their own gear, and they've been pampered for so long that someone else does everything for them, including knowing where they're going: they haven't planned their own tea since 1983. No memory loss, illness, falls, hospital or dying.

## Target Files
- `design/g57-notes.md` and `design/g57/`: read first; the tour, booking, on-the-road and tour money screens are the brief.
- `game/src/sim/tour.ts` (new): legs, booking, being away, pulling a show, tiredness, refunds and the tour's accounts.
- `game/src/sim/festivals.ts`: read only, as the pattern for a gig booked by something other than the gig list.
- `game/src/sim/gigs.ts` and `game/src/sim/steps/runGigs.ts`: a tour show is a gig at the leg's venue; home gigs are refused while away.
- `game/src/sim/steps/moodsAndEvents.ts` (travel tiredness, backs going) and `game/src/sim/steps/payUpkeep.ts` (wages in the tour accounts).
- `game/src/sim/band.ts`, `game/src/sim/studio.ts`, `game/src/sim/lessons.ts`: refuse rest, recording and lessons while away.
- `game/src/sim/catalogue.ts`: a good tour review lifts the old hits.
- `game/src/sim/advanceWeek.ts`, `game/src/sim/steps/checkObjectives.ts`, `game/src/components/objectives.tsx`, `game/src/sim/score.ts`: the `TOUR_PROFIT` objective.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only), `game/src/sim/events.ts`, `game/src/state/types.ts`, `game/src/state/store.ts` (`bookLeg`, `pullShow`).
- `game/src/screens/Gigs.tsx`, `gigs.css`, `game/src/components/PlanStrip.tsx`, `BriefStrip.tsx`, `game/src/screens/WeekSummary.tsx`, `Ending.tsx`, and `Band.tsx` and `Studio.tsx` for the "away" notice only.
- `game/src/content/tuning.json` (a new `tour` block only), `schema.ts`, `en.json`.
- `game/src/content/scenarios/world-tour.json` and `.en.json`: switch on `tour`, the four legs and their words, the real objective.
- `game/tools/bots.ts`: bot moves for booking a leg and pulling a show.
- Tests: `game/test/tour.test.ts` (new), `gigs.test.ts`, `sim.test.ts`, `score.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`, the shared `gigRules` numbers.

## Scope
**Goal:** Four legs round the world. Go too soon and they're terrible; wait too long and there isn't time; push too hard and somebody leaves.

- **The legs**, in a fixed order (placeholders):

  | Leg | Weeks away | Travel |
  | --- | --- | --- |
  | Britain and Ireland | 2 | low |
  | Europe | 2 | medium |
  | North America | 3 | high |
  | Japan and Australia | 2 | highest |

- **Booking a leg:** one Live action. The player picks the start week (next week at the earliest, up to four weeks ahead), one of three venue sizes, and the pace: one or two shows a week. Travel is paid up front. Home gigs already booked in those weeks have to be dealt with first; say which.
- **Between legs** the player chooses: straight on, or home for a while to rest and take lessons.
- **While away:** no studio, lessons, rest or home gigs. Gifts, interviews, releases and the inbox still work.
- **Shows** use the existing gig maths, at venues defined by the leg. Fit the money to this level. With the shared numbers, an arena at hype 40 clears about £65,000 a night against £5,600 for a theatre, so one arena would pay for everything.
- **Refunds, and why they matter:** a gig's fee and ticket money depend on the venue, hype and price, never on how well they played. Only merch notices. In a test with these rules, a theatre show with no merch paid the same £5,567 whether it was reviewed 0.3 or 9.3 out of 10. On this level only, a show reviewed under 5 gives back a share of the ticket money: none at 5, all of it at 1 or below. Without this, there's no reason to take lessons.
- **Tiredness:** uses `stamina`, as now, plus extra each week for travel. The booking screen forecasts where each member will end up. Below 15, there's a seeded chance each week that they put their back out: they miss the rest of the leg and are fine by the time they're home. The mood cost of being overworked already exists, and it's what makes a founder leave.
- **Pulling a show:** any show still to come this leg can be cancelled. It costs a fee and some hype, and everybody gets a night off.
- **Tour accounts:** takings and tour merch, less refunds, travel, pulled shows and the band's wages while they're away. Lessons, home gigs, singles and royalties don't count, so a hit single can't rescue a bad tour. The total is always on the Live tab.
- **Objective:** `ALL_OF` a new `TOUR_PROFIT` (every leg played, and the accounts above a target, starting at £0) and `BAND_INTACT` for all four founders. It's judged when the last leg ends. If the tour finished at a loss, the level is lost there and then, with its own cause `tourLoss`. It's also lost, on time, as soon as there aren't enough weeks left to fit in the remaining legs.
- **Score:** `TOUR_PROFIT` earns margin points for profit above the target. Weeks to spare work as on other levels.
- **Words:** leg names, three venues per leg, travel lines, one-line show reports, back-out lines, and four events that only happen on tour.

**Done when:**
- Tests cover: booking and every refusal, dates landing in the right weeks, each thing that's shut while away, refunds at 1, 3, 5 and 8 out of 10, tiredness matching the forecast, a back going and recovering, pulling a show, the accounts adding up line by line, finishing in profit and at a loss, running out of weeks, and saving mid-leg.
- Every other level ends in an identical state, with identical scores, with a fixed seed.
- Tests check the rules, not the placeholder numbers.
- Every g57 screen that the notes give to this ticket is built and matches at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the legs, venues and lines.
- Play one full leg on a phone: is there enough to do while they're away?

## Execution Rules
- This is the biggest ticket in the set. Build and test the rules first and commit, then do the screens.
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
