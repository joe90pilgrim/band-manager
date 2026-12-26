# Ticket: Rags to Riches: rebalance after the snags

## Summary
- **Status:** Done 26 Dec 2026, apart from Joe’s playtest (see the status note at the end)
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g70, g71, g72
- **Level:** 6, Rags to Riches

## Why
g70, g71 and g72 all make the level easier, and g68 tuned it without them. Tuning once, at the end, saves doing it three times.

## Target Files
- `game/src/content/scenarios/rags.json`: the only game file whose numbers change (`tuningOverrides`, tour legs, starting cash). `rags.en.json` only where it quotes a number that moved.
- `game/tools/balance.ts`, `game/tools/bots.ts`.
- `game/reports/balance-rags.md`: regenerate it.
- `tickets/g68-rags-balance-and-playtest.md`: read only, for the targets.
- **Do not touch:** `game/src/content/tuning.json`, sim code, other levels. If a rule is the problem, write it up instead.

## Scope
**Goal:** The level is still the hardest, but the time goes on decisions and not on waiting.

- **Win targets** are the same as g68: Balanced 50–65% on Easy, 35–50% on Normal and 10–25% on Hard; Cautious 15–30% on Normal; Idle 0%.
- **Feel targets (Normal):** keep g68's, and add:
  - A bot that turns down half its applicants still has three members by week 5 in at least 70% of games.
  - A bot that trains its first three wins within 10 points of one that replaces them.
  - Bots that play no legs, one, two and all four can all win. The best of them is no more than 10 points ahead of Balanced, so there's no one right number of legs.
  - Balanced can afford its first leg by about week 15 in most games.
- **New one-trick plans to try:** train one cheap musician to the top and go solo, play all four legs back to back as early as possible, and take the best newsagent applicant and train them. Keep g68's list too. Report any that beat Balanced by more than 10 points on Normal.
- If it's too easy, make the chart harder before slowing hiring or training down again.
- Tune on one set of seeds and check on another.

**Done when:**
- The report shows the targets met on all three difficulties, with before and after values.
- The other five levels' reports are unchanged.
- `npm test` passes with the tuned numbers.

**Decisions needed from Joe:**
- Play it on Normal. Does the start still drag?

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only.

## Status note (26 Dec 2026)
Every target is met on all three difficulties, on the report's seeds (1 to 300) and on fresh checking seeds (from 10001, 600 or 1,000 games a cell). `game/reports/balance-rags.md` has the results, before and after.

- **One number moved:** other acts' singles sell more (`chart.rivalUnitsPerPopularity`, 16.9 to 17.5). Hiring, training, the tour and the starting cash are as g70 to g72 left them, and no words changed.
- **Balanced wins** 54.3% on Easy, 47.7% on Normal and 22.7% on Hard (it was 68%, 57.7% and 27%). Cautious wins 19% on Normal (it was 27.3%).
- **The tightest two** are Balanced on Easy (52.2% on the checking seeds) and Cautious on Normal (17.6%), both near the bottom of their bands.
- **Training or replacing** the first three wins about the same. **Touring** makes money but doesn't win more: no touring plan beats Balanced on the report's or the checking seeds.
- **Still open from g68:** start with one good musician, then sign the biggest advance. It's 7.6 points better than Balanced in the report, 11.4 on the checking seeds and 16.7 on the tuning seeds. One musician plays as well as three, so closing it needs a rule change.
- **New bots:** halfTurnedDown, trainer, replacer, trainSolo, newsagentTrained, tourFirst, twoLegs, oneLegEarly and twoLegsEarly. The touring bots are in the report now.

For Joe:
- Play it on Normal. Does the start still drag?
- Should a band of one or two be worse on stage or in the studio?
