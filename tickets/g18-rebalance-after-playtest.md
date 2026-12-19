# Ticket: Rebalance after the playtest changes

## Summary
- **Status:** Built 19 Dec 2026, waiting on Joe's playtest of Easy and Normal. All targets met on all three levels (300 seeds, 94 s). Built on g13a, which was done first in the same session. Tests outside the Target Files changed with Joe's OK: band, chart, labels and promo tests read tuned numbers from tuning.json, and the strong-single chart check moved from hype 50 to 60.
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g13, g13a, g14, g15, g16 (g17 is optional)
- **From:** Joe's playtest, 17 Dec 2026 ("too hard, you lose money every week unless you have a hit")

## Target Files
- `game/tools/bots.ts`: teach the bots the new actions (self-release promo, studio perks), and sweep all three difficulties.
- `game/tools/balance.ts`: add difficulty and a "weeks in the red" measure to the report.
- `game/src/content/tuning.json`: the only file whose numbers change.
- `game/reports/balance-first-steps.md`: regenerate it.
- **Do not touch:** sim code. If a rule is the problem, write it up instead.

## Scope
**Goal:** Normal feels fair to a human, not just to a bot. Bots won 70% on the old Normal, yet Joe still lost money most weeks, so measure the week-to-week money, not just the final result.

- **New measure:** for each bot and difficulty, the share of weeks with a net loss, and the longest losing run.
- **Targets:**
  - **Easy:** Balanced wins 80–90%, Cautious 55–70%. Balanced loses money in fewer than 30% of weeks before its first Top 20.
  - **Normal:** Balanced wins 60–75%, Cautious 35–50%. A band playing 2 gigs a week at a pub roughly breaks even by week 4.
  - **Hard:** Balanced wins 35–50%.
  - **All levels:** Idle stays at 0%.
- **Known suspects from the last report:**
  - Starting wages (about $250–300 a week) against pub gigs (about $40–95 net each at low hype).
  - Flat venue fees that pay even for empty rooms.
- You may tune within ±50% of the current values, and set the difficulty multipliers freely.

**Done when:**
- The report shows the targets met for all three difficulties.
- The report lists every `tuning.json` change with before and after values.
- The full run takes under 3 minutes.

**Decisions needed from Joe:**
- Play Easy and Normal, and say whether Normal now feels right.

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only.
