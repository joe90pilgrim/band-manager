# Ticket: Rags to Riches: balance and playtest

## Summary
- **Status:** Done 24 Dec 2026, apart from Joe's playtest (see the status note at the end)
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g64, g65, g66, g67
- **Level:** 6, Rags to Riches

## Target Files
- `game/src/content/scenarios/rags.json`: the only game file whose numbers change (its `tuningOverrides`, starting cash, length, venues and rival). The briefing in `rags.en.json` may change only where it quotes a number that moved.
- `game/tools/balance.ts`: this level's targets and its feel numbers.
- `game/tools/bots.ts`: the bots' plan for this level, plus the test bots below.
- `game/reports/balance-rags.md`: write it.
- The other five levels' reports: regenerate to prove nothing moved.
- **Do not touch:** `game/src/content/tuning.json`, sim code. If a rule is the problem, write it up instead.

## Scope
**Goal:** The hardest level, and the most satisfying. The first ten weeks are about survival, the next ten about getting good, and the last ten about getting to number one twice.

- **First, teach the bots to start from nothing.** Balanced takes the first bearable applicant for three roles, plays small rooms to stay afloat, replaces its weakest member when it can afford to, sorts the look out before making a video, and saves the big video for its best song. Cautious waits for better applicants and never spends below six weeks of costs. Reckless uses the music paper from week 1 and hires a stylist as soon as it can.
- **Targets:**

  | | Easy | Normal | Hard |
  | --- | --- | --- | --- |
  | Balanced wins | 50–65% | 35–50% | 10–25% |
  | Cautious wins | – | 15–30% | – |
  | Idle wins | 0% | 0% | 0% |

  A step harder than Final World Tour. Reckless has no target, but report it.
- **Feel targets (Normal):**
  - Balanced has three members by week 5 and plays its first gig by week 6, in at least 80% of games.
  - Under 30% of Balanced's losses are bankruptcies in the first ten weeks. It should be tight, not a coin toss before the game has started.
  - Balanced turns down at least one applicant in most games.
  - Balanced changes the look two or three times a game. More than four, and it's become a chore.
  - Stylist-only and do-it-yourself-only bots both win, and are within 10 points of each other.
  - A bot that never changes the look wins under 5%. So does one that never makes a video.
  - The two number ones come at different times: in most wins they're at least two weeks apart.
- **Go looking for the easy way out.** On Final World Tour every target was met, but nobody had tried small rooms twice a week, and that wins 97% of the time. Before finishing, try at least ten simple one-trick plans (for example only the cheapest adverts, a band of three all game, one big video and nothing else, self-releasing everything, gigs only until week 20). Report any that beat Balanced by more than 10 points on Normal.
- Tune within the level's own overrides only. Tune on one set of seeds and check on another, as g62 did.

**Done when:**
- The report shows the targets met on all three difficulties and lists every change with before and after values.
- The one-trick plans are in the report, with their win rates.
- The other five levels' reports are unchanged.
- `npm test` passes with the tuned numbers. If a test fails because it expected a placeholder, fix the test in this ticket and list it.

**Decisions needed from Joe:**
- Play it on Normal. Is starting from nothing tense or just slow?
- Does the look feel like a quick, worthwhile decision?
- Does the ending feel like the end of the whole game?

## Execution Rules
- Read only the Target Files first.
- Run every bot sweep in a subagent. Report the summary table only.

## Status note (24 Dec 2026)
Every target is met on all three difficulties, on the tuning seeds (2001 to 2300), the report's seeds (1 to 300) and the checking seeds (1001 to 1300). `game/reports/balance-rags.md` has the results, every number before and after, the one-trick plans and the rule problems.

- **One plan beats Balanced by more than 10 points on Normal:** start with one good musician, then sign the biggest advance (12.7 points better in the report, 8.7 and 13.3 on the other two sets). Starting with one good musician is also 12.3 better on the checking seeds, though under 10 on the other two.
- **A band of one won 99% on Normal on the old numbers.** It now wins about as often as Balanced.
- **Nothing outside the level moved:** the other five reports, regenerated outside the repo, have the same numbers as before, so they weren't rewritten.
- **No words changed.** The cash and the length are the same, and the advert hints are still true.

For Joe, besides the three questions above:
- Should you be able to let somebody go from a band of three on this level? It doesn't feel fair as it is. It needs a rule change.
- Tinderby Hippodrome is in the level's venues but can never be booked, because theatres are closed on every level.
- Balanced and Cautious now use the Pro studio when they can afford it, as a player would.
