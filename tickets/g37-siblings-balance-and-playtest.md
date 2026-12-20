# Ticket: Siblings: balance and playtest

## Summary
- **Status:** Bots done 20 Dec 2026 (all targets met after the feud followed difficulty: see `game/reports/balance-siblings.md`); waiting on Joe's playtest
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g32, g33, g34, g35, g36
- **Level:** 3, Siblings

## Target Files
- `game/src/content/scenarios/siblings.json`: the only file whose numbers change (its `tuningOverrides`, starting cash and hype, length, roster, festivals).
- `game/reports/balance-siblings.md`: write it.
- `game/reports/balance-first-steps.md` and `game/reports/balance-talent-show-winners.md`: regenerate to prove nothing moved.
- **Do not touch:** `game/src/content/tuning.json` (shared numbers), sim code. If a rule is the problem, write it up instead.

## Scope
**Goal:** Siblings feels like keeping a lid on a pressure cooker: the band is good enough to succeed, and the danger is the two of them.

- **Targets (Normal):** Balanced wins 50–65%, Cautious 30–45%, Idle 0%. Reckless has no target (the shared studio and label route it uses is being fixed at the very end), but report it. Easy and Hard sit either side, as before.
- **Feel targets:**
  - At least half of Balanced's losses come from the feud (a sibling leaving), not time or money.
  - The feud reaches "Rows" at least once in most Balanced games, so the player has to deal with it.
  - Peace talks are worth using but not a fix-all: Balanced uses them, and an "always peace talks" bot doesn't win more than Balanced.
  - The festival slot is the last objective done in most wins, so it feels like the summer's finale.
- Tune within the level's own overrides only.

**Done when:**
- The report shows the targets met for all three difficulties and lists every change with before and after values.
- First Steps' and Talent Show's reports are unchanged.

**Decisions needed from Joe:**
- Play Siblings on Normal and say whether the feud feels like the thing you're managing, rather than a background number.

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only.
