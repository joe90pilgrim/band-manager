# Ticket: Rags to Riches: adverts and applicants

## Summary
- **Status:** Done 24 Dec 2026 (see the status note at the end); the words need Joe’s edit pass
- **Ceiling:** Opus · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g63 (approved), g64
- **Level:** 6, Rags to Riches

## Decisions from g63 (Joe, 24 Dec 2026): don't miss these
These are also in `design/g63-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g63 designs approved.** This ticket builds screens 03 to 09, and the **Place an advert** button on 01.
- **While the band is empty there's one button.** Each empty place gets its own Advertise button once somebody has joined (screen 06).
- **An empty place turns solid while its advert runs,** with three blocks and the weeks left in words.
- **A job that's filled or already advertised** is switched off in the sheet, with the reason under it.

## Target Files
- `design/g63-notes.md` and `design/g63/`: read first; the empty band, advert and applicant screens are the brief.
- `game/src/sim/adverts.ts` (new): placing an advert, who replies, taking them on or turning them down.
- `game/src/sim/band.ts`: use `makeCandidate` to make an applicant. Change it only if it can't take a skill range and a role as it is.
- `game/src/sim/labels.ts`: read only, as the pattern for an offer that waits in the inbox and runs out.
- `game/src/sim/steps/moodsAndEvents.ts`: replies arrive when the week ends.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only), `game/src/sim/events.ts`, `game/src/state/types.ts`, `game/src/state/store.ts` (`placeAdvert`, `takeOn`, `turnDown`).
- `game/src/components/Inbox.tsx`, `decision.css` and a new `ApplicantCard.tsx`; `game/src/app/StatusBar.tsx` (the inbox count).
- `game/src/screens/Band.tsx`, `band.css`, `game/src/screens/WeekSummary.tsx`.
- `game/src/content/tuning.json` (a new `adverts` block only), `schema.ts`, `en.json` (including the "Something new" card and the level select "New" tag).
- `game/src/content/scenarios/rags.json` and `.en.json`: switch on `adverts`; the places to advertise and the letters.
- `game/tools/bots.ts`: bot moves for advertising and choosing.
- Tests: `game/test/adverts.test.ts` (new), `band.test.ts`.
- **Do not touch:** `code/**`.

## Scope
**Goal:** Building a band is a gamble with a clock on it: take the one in front of you, or hope somebody better writes in next week.

- **Placing an advert:** one Band action and the price. It asks for one role, and only one advert per role can run at a time. It runs for three weeks, or until the job is filled.
- **Where it goes** (numbers are starting points):

  | Where | Price | Chance of a reply each week | Skill |
  | --- | --- | --- | --- |
  | A card in the newsagent's window | £5 | 80% | 10–35 |
  | The local paper | £40 | 65% | 25–55 |
  | The music paper | £150 | 50% | 45–75 |

- **Replies** arrive in the inbox at the start of the next week, one applicant at most per advert per week. Everything about them is seeded, like the rest of the game. When nobody writes, the week review says so.
- **An applicant's card** shows role, skill, star quality, weekly wage, traits and a line from their letter. What it shows is true.
- **Take them on:** free, and at once. They join, their wage starts that week and their advert stops. If the role's already filled, it can't be done and the card says so.
- **Turn them down:** they're gone for good. The advert keeps running, so somebody else may write next week.
- **Ignore them:** they join another band at the end of the week. Same as turning them down.
- **Replacing someone** works the same way: let them go as now, then advertise for the role.
- **Better players cost more,** through the existing wage rules. With about £600 in the bank, a band of 70s would be bankrupt in a few weeks. Hiring cheap and replacing people later should be a sensible plan.
- **Words:** 30 short application letters, some tagged by role or trait. Example: "I have my own drums. My neighbours have asked me to join something."

**Done when:**
- Tests cover: placing and every refusal, replies at each chance over many seeds, skill staying in range, taking on, turning down, ignoring, an advert running out, a filled role, letting someone go and replacing them, and saving with an applicant waiting.
- The debug-only hire market from g64 is gone.
- Every other level ends in an identical state with a fixed seed.
- Tests check the rules, not the placeholder numbers.
- Screens match the approved g63 designs at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the letters.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.

## Status note (24 Dec 2026)
Built: `sim/adverts.ts`, screens 03 to 09 and the button on 01, `ApplicantCard.tsx`, the "Something new" card, the "New" tag, bot moves, `test/adverts.test.ts` and a full advert-to-hire run in `test/ui/rags.spec.ts`. The debug-only hire market is gone, and level 6 no longer makes a hire pool at all.

Every other level is unchanged: levels 1 to 5, on all three difficulties, with four bots and five seeds (300 runs), have the same state as main at the end of every week.

Words for Joe's edit pass: `adverts` in `rags.en.json` (30 letters, the three places, four "nobody wrote" lines), and `adverts`, `unlock.systems.adverts` and the "Adverts" tag in `en.json`.

Worth knowing:
- **Letting people go:** the old rule stands, so nobody can go while the band has three or fewer. Replacing a poor early hire means finding a fourth member first. If a filled job's applicant turns up then, the card says you can't let that member go yet, instead of telling you to. g68 should check this feels fair.
- **Train and Rest on the member cards** come from screen 06, on this level only. The Train button also shows its price, because it spends money straight away; the picture doesn't.
- **An advert in its last week** can leave an applicant behind, so their card and pop-ups have versions that don't promise the advert is still up.
- **Reply odds and skill are described in fixed words** ("Better than even odds"). If g68 changes those numbers, check the words still fit.
- The level is very hard for the bots on the placeholder numbers (50 seeds on Normal: no wins, every run bankrupt). That's for g68.
