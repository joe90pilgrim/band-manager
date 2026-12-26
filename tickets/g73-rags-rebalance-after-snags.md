# Ticket: Rags to Riches: rebalance after the snags

## Summary
- **Status:** Ready once g70 to g72 are done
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
