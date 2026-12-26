# Ticket: Rags to Riches: the world tour, as many legs as you like

(The file name says "short tours" from an earlier draft. This is the full tour.)

## Summary
- **Status:** Done 26 Dec 2026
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

## Status note (26 Dec 2026)
- **How it works:** two new switches in the `tour` numbers, off everywhere else. `stopAnywhere` makes each leg stand alone; `minMembers` (3 here) is the smallest band that can book one. The first leg can now set off as late as week 29. If the next leg no longer fits, the Tours section says so and the level carries on.
- **Joining mid-leg:** somebody taken on while the band's away has the job at once, but joins, and is paid, from the week it's home. If the band goes straight on to another leg, they wait for that too. The card, the slip and their place on the Band tab all say which week.
- **Numbers:** World Tour's legs, rooms, refunds and theatre and arena costs, in this level's own file. The costs don't touch any home gig, because theatres aren't open here.
- **World Tour and every other level:** identical, week by week, before and after: 1,038 bot games over levels 1 to 6, three difficulties and 4 to 12 seeds each. 360 were on World Tour, with 837 legs and 3,292 shows. Rags to Riches is identical too for a player who never tours.
- **Screens:** compared by eye with the g57 pictures at 375 and 430 px. Besides the words and the crew, the three boxes now say Legs done, Next leg and Set off by, and legs aren’t counted "of 4".
- **Checks:** `npm test` 941 passed, `npm run test:ui` 70 passed, `npm run build` passed.

**Files outside the Target Files:** `state/types.ts` (somebody waiting to join has to be saved), `Inbox.tsx` (the slip said "starts today"), `Band.tsx` (the waiting member's place, the "On tour" line from g57 screen 21, and "Toby misses" instead of "They misses"), and one line in `tools/balance.ts` so g73's report still treats this as the advert level.

**For g73:**
- **Touring pays a lot.** On Normal, one leg made a bot about £30,000, usually from week 16 (30 seeds). This level's wages are far lower than World Tour's.
- **It does cost the win.** Balanced won 53% on Normal without touring and 47% with one leg; Easy 70% and 53%, Hard 20% and 10%. With 30 seeds each, that's a hint, not a measurement.
- The new bots are `oneLeg` and `everyLeg`. They aren't in the report yet, the usual bots don't tour, and `reports/balance-rags.md` hasn't been re-run.
- The tour crowds are still World Tour's, so they mostly like rock. An indie or punk band may do worse on the road.
- The booking screen picks the biggest room they're good enough for, as on World Tour. With low hype that can be a theatre that loses money. It does show the loss.
- As on World Tour, "Home" replaces the count of Live actions once a leg is done. It matters more here, because home gigs carry on.

**New words for Joe's edit pass** (cities, venues and travel lines are World Tour's):
- Title: "The world tour". Done: "1 leg done" / "2 legs done". Later legs: "If you like", or "No time" when it's too late.
- Boxes: "Legs done", "Next leg", "Away for", "Set off by", "They’re off", "Too late"
- Beside the money: "Tour shows only, after refunds, travel and wages." / "In profit so far." / "Down so far. It only costs you money." / "Right round the world, and in profit." / "Right round the world, and out of pocket."
- Before the first leg: "Go, or don’t. The first leg can set off as late as week {week}. Do one, or a few, or none. Every week away is a week without the studio."
- Between legs: "Home again. Book the next leg, stay home a while, or leave it there. You can stop whenever you like."
- Booked: "They set off in week {week} and are home in week {home}. Until then there’s time for the studio and a rest."
- On the next leg: "Set off by week 29 to be home in time."
- Too few: "It takes three to tour. The band has two so far. Advertise on the Band tab, and come back when there are three of you."
- Too late: "No time for another leg. Europe takes 2 weeks, and the level ends in week 30."
- Can't book yet: "set off by week {week}, to be home in time." / "there aren’t enough of you to tour."
- Week review, under Tour so far: "No target to reach"
- Band tab: "On tour: training and rest are off until they’re home in week {week}."
- Take them on, while away: "The band’s away. They join when it’s home, in week 15, and the wages wait till then. The advert comes down."
- Slip and Band tab: "Mags joins when the band’s home, in week 15." With others: "The other one’s been told no." / "The other two have been told no."
- "Something new" card, also seen on World Tour: "…and nobody gets a lesson**, any training** or a lie-in on the road."
- Morrie's letter: "**Round the world, if you like.** Once three of you can play, you can tour. Book one leg at a time on the Live tab, and stop whenever you’ve had enough. There’s money in it, but there’s no studio on a coach."
- Show reports:
  - bomb: "They came all this way. Somebody should have rung ahead." / "The support act went on twice, by popular demand." / "They were loud, and that’s the good news."
  - poor: "There may be a good band in there somewhere. It didn’t come out." / "They thanked the wrong city twice. It was the best bit." / "The haircuts arrived on time. The songs were still on the coach."
  - decent: "Nobody here had heard of them. A few of us now have." / "A short set, with no mistakes worth writing down. I’d brought a pen." / "They looked surprised to be here. By the end, we were pleased they were."
  - great: "The back row stood up, and not to leave." / "I went in for the bar and came out with a badge." / "Everyone under twenty screamed. Everyone over twenty asked who they were, and wrote it down."
  - legend: "Remember the name. I’ve written it on my hand." / "By the last song the door staff were dancing, which is against the rules." / "They came in a hired van. They’ll need a bigger one."
- Bad backs ("Toby’s put their back out. …"), then the line on their card:
  - vocals: "Jumped off a speaker that was higher than it looked." / "The band plays without a singer. The crowd is handed the words."
  - guitar: "Slept on the coach, curled round a guitar case." / "The band plays without a guitar. The songs are over sooner."
  - bass: "Carried everybody’s bags up four floors, to be liked." / "The band plays without a bass. Two people notice."
  - drums: "Slept in the luggage rack, for a bet." / "The band plays without drums. Everybody claps, roughly together."
  - keys: "Took the keyboard up the fire escape. There was a lift." / "The band plays without keys. There’s a lot more room on stage."
- Refund quotes: "I thought they were testing the microphones. That was the set." / "I only came in because it was raining. I’d like to go back to the rain." / "The ticket said eight o’clock. They found the right chord at ten." / "They asked if we were having a good time, and we told them." / "The haircuts were excellent. You can’t hear a haircut." / "I’ve kept the ticket stub, as evidence."
