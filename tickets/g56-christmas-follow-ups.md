# Ticket: Christmas Number One: follow-ups

## Summary
- **Status:** Parts 1–3, 5 and 6 done (22 Dec 2026). Part 4 waits on Joe's decision (move the marker steps, or change how fresh-out risk is drawn).
- **Ceiling:** Opus · High (part 6 is balance tuning, which g55 found hard)
- **Worker:** Claude Code
- **Depends on:** g52–g55 (merged)
- **Level:** 4, Christmas Number One

These are the loose ends from g52–g55. Each one was left out because its files weren't in that ticket's Target Files.

## Target Files
- `design/g51-notes.md` §5–6 and `design/g51/`: read first. Screens 11, 15, 16 and 17 are the brief for parts 1–3.
- `game/src/components/BriefStrip.tsx`: the countdown tag.
- `game/src/screens/Release.tsx` and its CSS: the Christmas race card.
- `game/src/components/Inbox.tsx` and `DecisionCard.tsx`: the inbox when two scandals land in one week.
- `game/src/sim/calendar.ts`: read only (`weeksToChristmas`, `isChristmasWeek`).
- `game/src/sim/chart.ts`: read only, for the race card's numbers.
- `game/src/content/en.json` and `scenarios/christmas.en.json`: new words.
- `game/src/content/scenarios/christmas.json`: numbers for parts 4 and 6 only.
- `game/tools/balance.ts`, `game/tools/bots.ts` and `game/reports/balance-christmas.md`: part 6.
- `game/test/ui/christmas.spec.ts`, `game/test/sim.test.ts`, plus unit tests for anything new.
- **Do not touch:** `code/**` and the other levels' content.

## Scope
1. **Countdown in the brief strip.** On the Christmas level only, show "19 weeks to go", and "Christmas week" in week 20, as in g51 §5.
2. **Christmas race card on Release.** Build it to g51 §6 and screens 15–17, including the "no single yet" state.
3. **Two scandals in one week.** Show the hype as "78 → 70" (pass `hype` to `DecisionCard`, which already accepts it). Add the total line above the stack and "1 of 2 · swipe for the other scandal" (screen 11).
4. **Risk marker after rehab.** With g55's lower marker steps, a member fresh out of rehab still shows "trouble" (3 blocks), even though their risk is a quarter of normal. The marker should visibly drop. **Decision needed:** fix it by moving the marker steps, or by changing how fresh-out risk is drawn. If the steps move, re-run `game/tools/balance.ts` for level 4 and make sure every target in `reports/balance-christmas.md` still holds.
5. **Flaky tests.**
   - The 375 px rehab-sheet button-height check in `christmas.spec.ts` (around line 106) sometimes fails. Find out why and make it reliable.
   - The "52 weeks in under 50 ms" check in `sim.test.ts` fails when the machine is busy. Give it headroom, or measure it in a steadier way.

6. **The favourite should be the act that beats you** (Joe, 22 Dec 2026). At the moment another act, not the favourite (Barnaby Sprout), is number one in about 70% of losses. Make the favourite number one in most losses, without changing the win rates.
   - Look at the favourite's Christmas single strength and the other acts' single quality in `christmas.json` together. g55 found that moving the favourite on its own makes the win rates jump in big steps, and that its one try put both Balanced and Cautious under target.
   - Add the favourite's share of losses to the level-4 table in `game/tools/balance.ts`, and re-run the report.
   - **Done when:** the favourite is number one in at least 60% of Balanced's Normal losses, and every target in `reports/balance-christmas.md` still holds.

## Settled by Joe (22 Dec 2026), so no work is needed
- **Words:** signed off for g52–g54.
- **Rules:** full names on screen; no tasks or rehab on a rest week; each later rehab stay is one week longer.
- **Balance:** otherwise fine as it is, including rehab on Easy and Hard, label marketing at 0, and paying to bury scandals.
- **Look:** fine as built.
- **Bots on other levels:** the Talent Show and Siblings bots still ignore fixed and locked members. That stays with the end-of-game balance work.

## Done when
- Parts 1–3 match the g51 screens at 375 and 430 px, with no sideways scroll and every tap target 44 px or more. Other levels show no countdown and no race card.
- Part 4: once Joe has decided, the marker drops for someone fresh out of rehab, and every target in the balance report still holds.
- Part 5: each flaky test passes 10 runs in a row.
- Every new text key resolves, and `npm test`, `npm run test:ui` and `npm run build` pass.
