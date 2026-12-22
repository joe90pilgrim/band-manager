# Ticket: Final World Tour: balance and playtest

## Summary
- **Status:** Done, 22 Dec 2026, apart from Joe's playtest. Every target is met on seeds 1 to 300 and 1001 to 1300, but one is tight: "always hires all three crew" may beat Balanced by at most 5 points on Normal, and on fresh seeds 5001 to 5300 it beat it by 8.3. Four other sets gave 0 to 2.7, so the typical gap is inside the limit but it depends on the seeds. See `game/reports/balance-world-tour.md` for the results, the number changes and the rule problems. Joe to decide: small rooms twice a week win 97% of the time on Normal (no set bot plays that way), and it needs a rule change to fix; and whether refunds under 7.5 out of 10 (it was 5) feel fair.
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g58, g59, g60, g61
- **Level:** 5, Final World Tour

## Target Files
- `game/src/content/scenarios/world-tour.json`: the only game file whose numbers change (its `tuningOverrides`, starting cash and hype, length, roster, old hits, legs and venues).
- `game/tools/balance.ts`: this level's targets and its feel numbers.
- `game/tools/bots.ts`: when the bots think the band is ready, plus the test bots below.
- `game/reports/balance-world-tour.md`: write it.
- The other four levels' reports: regenerate to prove nothing moved.
- **Do not touch:** `game/src/content/tuning.json`, sim code. If a rule is the problem, write it up instead.

## Scope
**Goal:** The player should feel pulled three ways: one more week of lessons, one more week of rest, and the calendar.

- **First, teach the bots the trade-off.** Balanced leaves when the band is good enough for a mid-sized room, goes home when anyone is close to worn out, and always leaves enough weeks for the legs that remain. Cautious leaves later, plays small rooms at one show a week. Reckless leaves as soon as it can and plays the biggest rooms twice a week.
- **Targets:**

  | | Easy | Normal | Hard |
  | --- | --- | --- | --- |
  | Balanced wins | 55–70% | 40–55% | 15–30% |
  | Cautious wins | – | 20–35% | – |
  | Reckless wins | – | under 25% | – |
  | Idle wins | 0% | 0% | 0% |

  These are a step harder than Christmas Number One. Reckless does get a target here: its usual studio and label route earns nothing in the tour accounts.
- **Feel targets (Normal):**
  - Balanced sets off on the first leg between weeks 6 and 10.
  - Balanced's losses are a mix. A tour that lost money, a founder leaving and running out of time each cause at least 15%, and none causes more than 60%.
  - **No lessons, no win:** a bot that never books a lesson wins under 5%.
  - **No single right crew:** bots limited to one crew member, and one that always hires all three, are each within 15 points of Balanced and none beats it by more than 5.
  - Going straight round the world without a week at home wins less often than Balanced.
  - Royalties are under a third of the money coming in, and nobody goes bankrupt before the first leg on Normal except Idle.
- Tune within the level's own overrides only.

**Done when:**
- The report shows the targets met on all three difficulties and lists every change with before and after values.
- The other four levels' reports are unchanged.
- `npm test` passes with the tuned numbers. If a test fails because it expected a placeholder, fix the test in this ticket and list it.

**Decisions needed from Joe:**
- Play it on Normal and say whether deciding *when to leave* feels like the heart of the level.
- Is there enough to do in the weeks away, and enough of a finish on the last night?

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only.
