# Ticket: Christmas Number One: rehab

## Summary
- **Status:** Ready once g53 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g51 (approved), g53
- **Level:** 4, Christmas Number One

## Target Files
- `design/g51-notes.md` and `design/g51/`: read first; the rehab screens are the brief.
- `game/src/sim/rehab.ts` (new): beds, sending someone, coming back, and the effect wearing off.
- `game/src/sim/trouble.ts`: read who is in rehab and who is fresh out.
- `game/src/sim/feud.ts`: read only, as the pattern for a member who is away for several weeks.
- `game/src/sim/steps/moodsAndEvents.ts`: keep a member away until their last week is over, then bring them back.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only): add the level's `rehab` numbers to its rules, so `tuningOverrides` can change them (g55 needs this).
- `game/src/state/types.ts`: `rehab?` (optional).
- `game/src/state/store.ts`: the `sendToRehab` action.
- `game/src/screens/Band.tsx`, `band.css`, `game/src/components/MemberCard.tsx`, `game/src/screens/WeekSummary.tsx`.
- `game/src/content/tuning.json` (a new `rehab` block only), `schema.ts`, `en.json` (including the "Something new" card and the level select "New" tag).
- `game/src/content/scenarios/christmas.json` and `.en.json`: switch on `rehab`, name the clinic, mention it in the welcome letter.
- `game/tools/bots.ts`: a bot move for rehab.
- Tests: `game/test/rehab.test.ts` (new), `trouble.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`, `game/src/sim/feud.ts`.

## Scope
**Goal:** Rehab is the strongest way to stop a scandal, but you can't send everyone at once and it doesn't last.

- **Two beds.** With both taken, the player has to wait.
- **Sending someone:** one Band action and a fee up front (£1,500 to start). They're away this week and next, and back the week after. A second stay for the same member lasts one week longer.
- **While they're away:** no scandals, no gigs, no recording, no interviews, tasks or training. Wages are still due. Gigs and sessions go ahead without them, so the confirm step says which part the band will be missing and lists anything already booked.
- **No rest-week bonus:** reuse the `resting` flag so gigs and the studio already understand it, as the feud does, but without the rest-week mood gain. They come back with better stamina and slightly lower mood.
- **Fresh out:** risk drops to about a quarter, then climbs back to normal over six weeks. The marker says so, so it's never a surprise.
- **No early exit.** Once they're in, they're in.
- **Busy members can't go** (Joe, 22 Dec 2026): anyone with training, an interview or a task this week can't be sent until next week. The confirm step says so in a label under the names, e.g. "Big Tony can't go: busy until week 15." (design screen 06).
- **Words:** the clinic's name and one-line description, a line for going in and one for coming out for each of the five members, the result slips, and the summary lines.

**Tone:** the joke is the luxury clinic, its gift shop and the press release about "exhaustion". It is never the person, addiction or treatment. Nobody is mocked for needing help. If a line would sting for someone who has been through it, cut it.

**Done when:**
- Tests cover: both beds full, not enough cash or actions, a member who's busy this week being refused, away for the right weeks, the longer second stay, no scandals while away, risk climbing back week by week, a gig and a session with someone missing, and saving and loading mid-stay.
- A test shows that sending everyone as fast as the beds allow, and doing nothing else, still leaves scandals later in the level.
- First Steps, Talent Show and Siblings end in an identical state with a fixed seed.
- Screens match the approved g51 designs at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the clinic and its lines, with an eye on the tone.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
