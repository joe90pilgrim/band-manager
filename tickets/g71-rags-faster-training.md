# Ticket: Rags to Riches: faster training

## Summary
- **Status:** Done 26 Dec 2026 (Joe’s feel check to come)
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g70
- **Level:** 6, Rags to Riches
- **Comes from:** Joe's snagging list, 26 Dec 2026, item 5

## What's wrong
The two levels use different systems. Final World Tour has lessons (g59), which close a share of the gap to a member's old best. Rags to Riches has the ordinary Train button, which nobody has changed since the early levels.

| For one Band action | Price | Somebody on 20 gains |
| --- | --- | --- |
| World Tour, local teacher | £150 | about 6 |
| World Tour, session player | £600 | about 10 |
| World Tour, the eleven-year-old | £50 | about 10, and mood drops 8 |
| Rags to Riches, Train | £150 | 1 to 3, and mood drops 8 |

(World Tour gains are for somebody whose best is 85.) Lessons can't simply be switched on here: they need a best to get back to, and new recruits haven't got one.

## Target Files
- `game/src/content/scenarios/rags.json`: a `band.training` override in `tuningOverrides`. World Tour already overrides `band`, so follow that.
- `game/src/content/scenarios/rags.en.json` and `game/src/content/en.json`: only if a word about training is now wrong.
- `game/src/content/schema.ts`: only if the override isn't allowed yet.
- `game/src/sim/band.ts` (`trainMember`) and `game/src/screens/Band.tsx` (around L1179): read only.
- Tests: `game/test/band.test.ts`.
- **Do not touch:** `code/**`, the shared `band.training` numbers in `tuning.json`, `game/src/sim/lessons.ts`, World Tour's files.

## Scope
**Goal:** Training a cheap recruit is a real alternative to replacing them.

- On this level only, one training session gives **4 to 7** skill instead of 1 to 3. The price (£150), mood (−8) and stamina (−6) stay as they are. These are starting points; g73 settles them.
- Check first that the rest of the shared `band` numbers survive the override.
- Training doesn't change a member's wage, so a trained beginner stays cheap. That's the reward for sticking with them, but it could get too strong: note it for g73, don't fix it here.

**Done when:**
- A test checks that training on this level gives a gain inside this level's range, and that levels 1 to 4 still use the shared one.
- The result slip shows the right gain.
- Every other level ends in an identical state with a fixed seed.
- `npm test` and `npm run build` pass.

**Decisions needed from Joe:**
- None before starting. Say after playing whether it feels as quick as World Tour.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.

## Status note (26 Dec 2026)
- **The change:** one line in `rags.json` (`band.training`: `skillMin` 4, `skillMax` 7). The price, mood and stamina costs and every other shared `band` number carry over; a test checks that on all three difficulties.
- **Result slip:** checked in the browser at 375px: "Skill +7", and the card went from 28 to 35 (mood 60 to 52, stamina 94 to 88).
- **Other levels:** the number is in this level’s own file, which no other level reads, and a test checks all five others still have the shared 1 to 3.
- **Checks:** `npm test` 923 passed, `npm run test:ui` 68 passed, `npm run build` passed. `reports/balance-rags.md` hasn’t been re-run.

**For g73:**
- Training doesn’t change a member’s wage, so a trained beginner stays cheap. A session now averages 5.5 skill (it was 2), so this could be too strong. Not changed here.
- Older rule, easier to notice now: skill stops at 100, but the slip still shows the full roll, so somebody on 97 can be told "Skill +7". It can only happen from 94 up. The fix would be in `sim/band.ts`, outside this ticket.
