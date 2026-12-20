# Ticket: Balance bots can run any level

## Summary
- **Status:** Ready once g19, g22 and g23 are done
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g19, g22, g23

## Target Files
- `game/tools/bots.ts`: bots play whichever level they're given, use only its unlocked systems, and answer decisions.
- `game/tools/balance.ts`: a `--level <id>` option (default `first-steps`); the report is written to `game/reports/balance-<id>.md`.
- `game/reports/balance-first-steps.md`: regenerate it.
- **Do not touch:** `code/**`, `game/src/**` (this ticket changes no game numbers).

## Scope
**Goal:** Every new level can be balanced the same way First Steps was, without rewriting the bots each time.

- Each bot gets a simple policy for decisions: Balanced picks the choice with the best expected outcome for its current goal, Cautious picks the safest, Reckless picks the riskiest, Idle ignores them (so defaults happen).
- Bots read the level's objectives, so a level with `CHART_HITS` or `BAND_INTACT` is played towards that goal.
- The report shows each objective separately as well as wins overall, so it's clear which one is too hard.
- New systems added in later tickets (Press, merch) add their own bot moves in those tickets.

**Done when:**
- First Steps' report shows the same numbers as the g18 report (within the noise of the same seeds: they should be identical).
- A run against the test level from g19 completes and writes its report.
- A full First Steps run still takes under 3 minutes.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run every bot sweep in a subagent. Report the summary table only.
