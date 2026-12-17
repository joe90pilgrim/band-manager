# Ticket: New game setup: name your band and pick a difficulty

## Summary
- **Status:** Ready
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** –
- **From:** Joe's playtest, 17 Dec 2026 (changes 1 and 7)

## Target Files
- `game/src/app/App.tsx`: the title → `startNew(pickSeed())` → Briefing flow. Add a setup step between Title and Briefing.
- `game/src/screens/NewGame.tsx` and `game/src/screens/newgame.css` (new): the band name field and the difficulty picker.
- `game/src/screens/Band.tsx`: `startingGame(seed)` currently picks the random name. Let it take an optional name and difficulty.
- `game/src/state/store.ts`: `setBandName` already exists but nothing calls it. `newGame(NewGameArgs)` already takes `cash`.
- `game/src/state/types.ts`: add optional `difficulty?: 'easy' | 'normal' | 'hard'` to GameState. If it's missing, treat it as `normal`. No save version bump is needed (optional field, same pattern as before).
- `game/src/content/tuning.json`: new `difficulty` block (see Scope).
- `game/src/content/schema.ts`: validator lines for the new block.
- `game/src/content/en.json`: new `frame.newGame.*` strings.
- `game/tools/bots.ts`: its own copy of `startingGame` needs to accept a difficulty, so the balance run can sweep all three.
- Tests: `game/test/state.test.ts`, `game/test/save.test.ts`, `game/test/ui/flow.spec.ts`.
- **Do not touch:** `code/**`, the other sim rules (except to read difficulty-adjusted tuning, see below).

## Scope
**Goal:** Before week 1, the player names their band and picks Easy, Normal or Hard.

- **Band name:**
  - Text field, pre-filled with the random name from `en.names.band`, plus a "shuffle" button for another random name.
  - Trim it, cap it at 32 characters, and fall back to the random name if it's left blank.
  - It shows everywhere `band.name` already shows (save slot, chart table, status bar).
- **Difficulty:**
  - Three big buttons (tap targets of at least 44 px), each with a one-line blurb from en.json.
  - Normal is selected by default.
  - Store it on GameState, so a loaded save keeps it.
  - Apply it through one function, `tuningFor(base, difficulty)` in a new `game/src/sim/difficulty.ts`. It returns an adjusted copy of tuning, built from multipliers in `tuning.difficulty.<level>`, and `WEEK_CONTEXT` uses it.
  - Don't scatter `if (difficulty)` checks through the sim.
- **Starter multipliers** (placeholders; g18 tunes them properly):
  - `startingCash`: easy ×1.6, normal ×1.0, hard ×0.8
  - `wages`: easy ×0.75, normal ×1.0, hard ×1.15
  - `overheadsPerWeek`: easy ×0.5, normal ×1.0, hard ×1.0
  - `gigPay`: easy ×1.3, normal ×1.0, hard ×0.9
  - `salesUnits`: easy ×1.3, normal ×1.0, hard ×0.9
- **Normal must equal today's game exactly.** Same seed, same results.
- **"Settings":** there is no settings screen yet. Changing difficulty mid-game is out of scope.

**Done when:**
- A new game asks for a name and difficulty, and both survive save and load.
- Old saves load as Normal.
- `npm test` and `npm run test:ui` pass.
- Normal runs match the existing bot results for the same seeds.

**Decisions needed from Joe:**
- Is choosing difficulty at the start enough, or should you be able to change it during a game (as a real settings screen)?
- The blurb wording for each level.
- Does Hard still need to exist, or just Easy and Normal?

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and bot sweeps in a subagent. Report only pass or fail, the key numbers and the first error.
- List every `tuning.json` change with before and after values.
