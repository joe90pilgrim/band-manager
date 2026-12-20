# Ticket: Talent Show: balance and playtest

## Summary
- **Status:** Ready once g24 to g29 are done
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g24, g26, g27, g28, g29
- **Level:** 2, Talent Show Winners

## Target Files
- `game/src/content/scenarios/talent-show.json`: the only file whose numbers change (its `tuningOverrides`, starting cash and hype, length, roster ranges).
- `game/reports/balance-talent-show.md`: write it.
- `game/reports/balance-first-steps.md`: regenerate to prove nothing moved.
- **Do not touch:** `game/src/content/tuning.json` (shared numbers), sim code. If a rule is the problem, write it up instead.

## Scope
**Goal:** Talent Show feels like a sprint: easy to get going, hard to finish before the fame runs out.

- **Targets (Normal):** Balanced wins 55–70%, Cautious 30–45%, Reckless 25–45%, Idle 0%. Easy and Hard sit either side, as in g18.
- **Feel targets:**
  - The first Top 10 is reachable by about week 6 for Balanced.
  - Most losses are on time (the fame ran out), not bankruptcy.
  - Fewer than 25% of weeks are net losses before the first hit.
  - Merch makes a profit for Balanced, and a loss for a bot that orders big after week 10.
- Tune within the level's own overrides only.

**Done when:**
- The report shows the targets met for all three difficulties and lists every change with before and after values.
- First Steps' report is unchanged.

**Decisions needed from Joe:**
- Play Talent Show on Normal and say whether it feels like a race against the fame running out.

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only.
