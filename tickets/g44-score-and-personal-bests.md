# Ticket: Score and personal bests

## Summary
- **Status:** Ready once g43 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g43 (so the score is tuned against the final economy)

## Target Files
- `game/src/sim/score.ts` (new): works out a level's score.
- `game/src/sim/steps/checkObjectives.ts`: lock the score when the level is won or lost.
- `game/src/state/types.ts`: `GameState.result?` gains `score` and its breakdown (optional).
- `game/src/state/campaign.ts`: personal bests per level and per difficulty.
- `game/src/screens/Ending.tsx`: show the score, its breakdown and "New personal best". Plain layout for now; g48 applies the design.
- `game/src/screens/LevelSelect.tsx`: show each level's best per difficulty.
- `game/src/content/tuning.json`, `schema.ts`, `en.json`.
- `game/tools/balance.ts`: add average and best score per bot to the reports.
- Tests: `game/test/score.test.ts` (new), `game/test/campaign.test.ts`.
- **Do not touch:** `code/**`, other sim code.

## Scope
**Goal:** One number that says how well you did, and a reason to replay.

- **The score** is a single number (no stars), made of parts that all live in `tuning.json`:
  - weeks to spare when you won;
  - best chart place (more for higher);
  - cash at the end (capped, so hoarding doesn't dominate);
  - objectives beaten by a margin (e.g. Top 10 when Top 20 was asked);
  - multiplied by difficulty (placeholders: Easy 0.8, Normal 1, Hard 1.3).
- **Losing still scores**, lower, so a near miss still feels like progress.
- **Locked** the moment the level is won or lost. Nothing afterwards (including free play from g45) changes it.
- **Personal bests** are stored per level and per difficulty in campaign progress, apart from save slots. Debug mode never records one.
- Aim for a range where a good Normal win scores around 1,000 to 3,000, so numbers feel meaningful. Use the bots' scores to check.

**Done when:**
- Tests cover each part of the score, the difficulty multiplier, a loss scoring lower than a win, the score being locked, bests per difficulty, and debug mode not recording.
- Each balance report shows average and best scores per bot.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Check the score feels fair after a couple of games.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and bot sweeps in a subagent. Report only pass or fail, key numbers and the first error.
