# Ticket: Christmas Number One: balance and playtest

## Summary
- **Status:** Tuned, 22 Dec 2026: every target met in `game/reports/balance-christmas.md`. Waiting on Joe's playtest, and on his OK to update 11 tests (outside this ticket's files) that still expect g52–g54's placeholder numbers.
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g52, g53, g54
- **Level:** 4, Christmas Number One

## Target Files
- `game/src/content/scenarios/christmas.json`: the only game file whose numbers change (its `tuningOverrides`, starting cash and hype, roster, venues and the favourite's Christmas single).
- `game/tools/balance.ts`: this level's targets and its feel numbers.
- `game/tools/bots.ts`: bots aim a single at week 20, and a new "all rehab" bot.
- `game/reports/balance-christmas.md`: write it.
- `game/reports/balance-first-steps.md`, `balance-talent-show-winners.md` and `balance-siblings.md`: regenerate to prove nothing moved.
- **Do not touch:** `game/src/content/tuning.json`, sim code. If a rule is the problem, write it up instead.

## Scope
**Goal:** The band could have the number one tomorrow. The level is about still having any hype left by Christmas.

- **First, teach the bots the date.** This objective only counts in week 20, so a bot that releases as soon as it can will lose. Balanced, Cautious and Reckless should save their best recording for a release in week 19 or 20.
- **Targets:**

  | | Easy | Normal | Hard |
  | --- | --- | --- | --- |
  | Balanced wins | 60–75% | 45–60% | 20–35% |
  | Cautious wins | – | 25–40% | – |
  | Idle wins | 0% | 0% | 0% |

  These are a step harder than Sibling Squabbles, as it's a later level. Reckless has no target (the shared studio and label route it uses is being fixed at the very end), but report it.
- **Feel targets (Normal):**
  - An idle band has a scandal in at least nine weeks out of ten.
  - Balanced still gets four to eight scandals a game. Fewer, and the threat is gone; more, and nothing the player does matters.
  - In most of Balanced's losses, hype in week 19 is lower than it was in week 1. The level is lost through scandals, not a bad draw in the last week.
  - The "all rehab" bot (beds always full, no tasks) wins less often than Balanced. So does a bot that only uses tasks.
  - The favourite is beaten by a good run, not by luck: report how often Balanced reaches week 20 with hype of 70 or more and still loses.
  - Money never decides it: under 5% of Balanced's losses are bankruptcies.
- Tune within the level's own overrides only.

**Done when:**
- The report shows the targets met on all three difficulties and lists every change with before and after values.
- The other three levels' reports are unchanged.

**Decisions needed from Joe:**
- Play it on Normal and say whether keeping five egos out of the paper is the thing you're managing, and whether week 20 is tense.
- Are 20 weeks too many, given you can't win early?

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only.
