# Ticket: Rags to Riches: several applicants per advert

## Summary
- **Status:** Done 26 Dec 2026 (Joe’s edit pass and feel check to come)
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g69
- **Level:** 6, Rags to Riches
- **Comes from:** Joe's snagging list, 26 Dec 2026, item 4

## What's wrong
An advert brings in one applicant a week at most, so turning somebody down costs at least a week out of 30. A rough simulation of the local paper (65% chance, two adverts a week) gives the week a band of three is ready:

| How fussy the player is | Now | With three applicants per reply |
| --- | --- | --- |
| Takes anybody | week 4 | week 4 |
| Takes half of those who write | week 6 | week 4 |
| Takes a third | week 8 | week 5 |

So this makes being choosy affordable. It doesn't speed up a player who takes the first person every time: two Band actions a week sets that pace.

## Target Files
- `game/src/sim/adverts.ts`: `AdvertPlace`, `advertsWeek`, `takeOn`, `takeOnRefusal`.
- `game/src/sim/events.ts`: `AdvertReplyEvent` gets a count.
- `game/src/content/tuning.json` (the `adverts` block only), `game/src/content/schema.ts`.
- `game/src/content/scenarios/rags.json` (`adverts` only) and `rags.en.json` (`adverts.places` hints only).
- `game/src/content/en.json` (`adverts` only).
- `game/src/components/Inbox.tsx`, `ApplicantCard.tsx`, `decision.css`.
- `game/src/screens/WeekSummary.tsx`: the adverts card only.
- `game/tools/bots.ts`: choosing between applicants.
- `design/g63-notes.md` section 3, `design/g63/png/07-inbox-applicant.png`, `08-inbox-applicant-job-filled.png`: read only.
- Tests: `game/test/adverts.test.ts`, `game/test/ui/rags.spec.ts`.
- **Do not touch:** `code/**`, `game/src/sim/labels.ts`, `game/src/sim/band.ts`, other levels.

## Scope
**Goal:** One advert brings a small pile of letters, and the player picks the best, as they do with label deals.

- **How many write in.** Each place gets a `replies` range. The chance of a good week stays as it is; when it comes up, this many people write. Starting points: newsagent 1 to 3, local paper 1 to 3, music paper 1 to 2.
- **All different.** Each applicant is drawn separately from `streamFor`, with an id of their own (today's id is only the week and the job, so two would clash). No two share a name or, while there are enough, a letter.
- **In the inbox.** Keep the approved card. Applicants for the same job sit next to each other, best skill first, and each says where it is in the pile, for example "Drummer · 1 of 3".
- **Taking one on** fills the job and stops the advert, as now. The others who wrote for that job go at the same moment, and the result slip says so.
- **Turning one down** removes only them.
- **Ignored applicants** still leave at the end of the week.
- **Words that are now wrong:** "One reply a week at most." on the advert sheet, the turn-down hints when others are still waiting, "Somebody's written in" in the week review, and the note at the top of `adverts.ts`. Draft new ones for Joe.
- **Saves:** a game saved with an applicant waiting must still load and play.

**Done when:**
- Tests cover: the number of replies staying in range over many seeds, no shared ids or names, taking one on clearing the rest for that job but not for other jobs, turning one down leaving the rest, ignoring them all, the inbox count, an old save, and the same seed giving the same people.
- Every other level ends in an identical state with a fixed seed.
- Tests check the rules, not the placeholder numbers.
- The inbox works with six applicants waiting (two jobs, three each) at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass. The win targets are g73's job.

**Decisions needed from Joe:**
- Edit pass on the changed words.
- After playing it: is it quick enough? If not, the next thing to try is letting an advert cost no Band action.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.

## Status note (26 Dec 2026)
- **How many write:** each place has a `replies` range (newsagent and local paper 1 to 3, music paper 1 to 2). The chance of a good week is the same as before. Everybody is a different person with their own id, and no letter repeats until the ones that fit have run out; after that, not within the same week.
- **In the inbox:** people after the same job sit together, best skill first, with "Drummer · 1 of 3" in small capitals above the name. Somebody who wrote alone gets the card exactly as it was. Taking one on clears the rest for that job, and the inbox moves on to the next job. Turning one down removes only them.
- **Bots** now look at the most skilled first. They're no fussier than before; that and the win targets are for g73. `reports/balance-rags.md` hasn't been re-run.
- **Other levels:** the same final state before and after, over four bots, two difficulties and four seeds on each of levels 1 to 5.
- **Checks:** `npm test` 919 passed, `npm run test:ui` 68 passed, `npm run build` passed.

**New words for Joe's edit pass:**
- Advert sheet: "Runs for three weeks, or until you take somebody on. **Several can write at once.**"
- Newsagent: "Read by people waiting for milk. Somebody nearly always writes**, often several**. Beginners, mostly."
- Local paper: "Read by people who gig at weddings. Better than even odds**, often several**. Decent, on a good day."
- Music paper: "Read by people who own a cape. A coin toss**, and never a crowd**. The good ones, and they know it."
- Take them on, added at the end: "The other one gets a no." / "The other two get a no."
- Turn them down: "Gone for good. You’ve one more to choose from." / "Gone for good. You’ve two more to choose from."
- Slip, Hired: "Dot starts today. The other one’s been told no." / "Dot starts today. The other two have been told no."
- Slip, Turned down: "Dot’s gone. That leaves one." / "Dot’s gone. That leaves two to choose from."
- Under the card: "swipe for another drummer"
- Week review: "There are letters from three people. They want an answer this week, and they’re in your inbox." and, on an advert's row, "Letters from three people". One letter still says "Somebody’s written in" and "Somebody wrote in".

**For Joe when he plays it:** the arrows under the card keep your place on the page, as they do for every inbox card, so on a small phone you may have to scroll up to see the next person's name. Say if that gets in the way of comparing them.
