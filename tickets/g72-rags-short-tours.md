# Ticket: Rags to Riches: the world tour, as many legs as you like

(The file name says "short tours" from an earlier draft. This is the full tour.)

## Summary
- **Status:** Ready
- **Ceiling:** Opus · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g71
- **Level:** 6, Rags to Riches
- **Comes from:** Joe's snagging list, 26 Dec 2026, item 6

## Decision (Joe, 26 Dec 2026)
Bring the full tour over from Final World Tour, and let the player decide how many legs to do.

## What's wrong
Tours were never added to this level: g64 to g68 don't mention them. It has no `tours` in `unlockedSystems`, no legs and no `tour` override, so the Live tab only offers single gigs.

The tour code (g60) can be switched on for any level, but it was written for a tour you have to finish. These parts assume that:
- `latestStart` in `tour.ts` only lets a leg set off if **every** later leg still fits before the level ends. All four take 9 weeks, so the first leg would lock after week 22 even for somebody who only wants that one.
- `en.json` calls it "The farewell tour" and says it "Must end above £0."
- The bots plan around finishing it.

## Target Files
- `game/src/sim/tour.ts`: a tour the player can stop at any point.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only) and `game/src/sim/steps/checkObjectives.ts`: check only. A tour with no `TOUR_PROFIT` objective shouldn't be able to lose the level.
- `game/src/sim/adverts.ts`: `takeOn` in the middle of a leg.
- `game/src/content/schema.ts`, `game/src/content/tuning.json` (the `tour` block only).
- `game/src/content/scenarios/rags.json` and `rags.en.json`: `tours`, the legs, the override, the words, and a line in Morrie's letter.
- `game/src/content/en.json` (`tour`, the "Something new" card and the applicant hints only).
- `game/src/components/Tour.tsx`, `ApplicantCard.tsx`, `game/src/screens/Gigs.tsx`, `gigs.css`, `game/src/screens/WeekSummary.tsx` (tour cards only).
- `game/src/content/scenarios/world-tour.json` and `.en.json`: read only, as the pattern.
- `design/g57-notes.md` and `design/g57/png/` 12 to 16, 18 to 21 and 23: read only.
- `game/tools/bots.ts`: a bot move for a tour it can stop.
- Tests: `game/test/tour.test.ts`, `game/test/adverts.test.ts`, `game/test/ui/rags.spec.ts`.
- **Do not touch:** `code/**`, World Tour's numbers or words, `gigRules.openTiers`.

## Scope
**Goal:** Once the band can play, the player can take them round the world for money and hype. Every week away is a week without the studio, so how far to go is a real choice.

- **The same four legs, in the same order:** Britain and Ireland (2 weeks), Europe (2), North America (3), Japan and Australia (2).
- **The player decides how many, one leg at a time.** After each leg they can book the next, wait, or stop for good. There's nothing to commit to at the start and no penalty for stopping. None at all is fine too.
- **Each leg stands alone.** It can be booked if that leg fits before the level ends, whether or not the later ones do. The Tours section shows the last week the next leg could set off.
- **It can't win or lose the level.** No objective mentions it. A tour that loses money only costs money, though running out of cash still ends the game.
- **Booking, rooms, pace, refunds, tiredness, bad backs and pulling a show** all work as they do on World Tour. Start from World Tour's numbers in this level's own override; g73 tunes them. This band starts with £600 and the first leg costs £2,000 to travel, so touring is something to grow into.
- **No crew needed.** Leave `crew` off. Needing one was a joke about the old band.
- **While they're away:** no studio, training, rest or home gigs. Adverts, applicants, releases and videos carry on. An applicant taken on in the middle of a leg joins when the band gets home, and the card says so.
- **It needs a band of at least three.** Below that, the Tours section says why it's shut.
- **Words:** a title and notes for a tour that isn't a farewell, new show reports, bad-back lines and refund quotes. World Tour's are about old rockers and name their songs, so they can't be reused. Cities and venues can be.

**Done when:**
- Tests cover: playing no legs, one, two and all four; booking a leg when the later ones no longer fit; refusing a leg that would run past the last week; a tour that loses money not ending the level; joining mid-leg; the three-member rule; bankruptcy still counting; and saving mid-leg.
- World Tour plays exactly as before with a fixed seed, and so does every other level.
- Nothing on this level says "farewell", "must end above £0" or that legs are left to finish.
- The screens match the g57 pictures at 375 and 430 px, apart from the words and the missing crew.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the new words.

## Execution Rules
- Build and test the rules first and commit, then do the screens.
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
