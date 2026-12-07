# Ticket: Balance bots and the first tuning pass for Scenario 1

## Summary
- **Status:** Ready once g05–g10 are done
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g05–g10

## Target Files
- `game/tools/bots.ts` (new): scripted players.
- `game/tools/balance.ts` (new): runs bots over many seeds and writes a report.
- `game/src/content/tuning.json`: the only file whose numbers change.
- `game/reports/balance-first-steps.md` (new, generated)
- **Do not touch:** sim code. If a rule is broken, write it up; don't patch it here.

## Scope
**Goal:** Scenario 1 is winnable, not trivial, and losing feels fair. All tuning happens through `tuning.json`.

- **Bots:**
  - Cautious: cheap studio, pub gigs, self-release.
  - Balanced: hires up to 4, Indie studio, mid label, steady gigs.
  - Reckless: Pro studio early, high-ego hires, expensive gigs.
  - Idle: does nothing.
- Run each bot over 500 seeds and record win rate, bankruptcy rate, peak chart position, final cash and the week of the first Top 20.
- **Targets:**

  | Bot | Win rate |
  |---|---|
  | Balanced | 55–75% |
  | Cautious | 25–45% (slow but safe) |
  | Reckless | 20–40% (and over 30% bankrupt) |
  | Idle | 0% |

  Also: the median Balanced win comes between weeks 12 and 20.
- Tune only within ±50% of g04's numbers. If a target can't be reached that way, report which rule is the problem.

**Done when:**
- `balance-first-steps.md` shows all targets met.
- The full run takes under 2 minutes in Node.
- The report lists every `tuning.json` change with before and after values.

**Decisions needed from Joe:**
- Play the slice and say whether it feels too easy or too hard. Bot targets are the starting point, not the verdict.

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only, never per-seed logs.
