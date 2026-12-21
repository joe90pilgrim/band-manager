# Ticket: Keep playing, and smarter title buttons

## Summary
- **Status:** Ready once g44 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g44

## Target Files
- `game/src/state/types.ts`: `GameState.freePlay?` (optional).
- `game/src/sim/advanceWeek.ts` and `game/src/sim/steps/checkObjectives.ts`: in free play, objectives and the week limit are no longer checked; going bust or the band splitting still ends the game.
- `game/src/state/store.ts`: `keepPlaying` action.
- `game/src/screens/Ending.tsx`: Next level, Keep playing, Back to title.
- `game/src/app/App.tsx` and the title screen it renders: the Continue and New game/Levels logic.
- `game/src/app/StatusBar.tsx`: a plain "Free play" marker and the week with no limit ("Wk 23").
- `game/src/state/campaign.ts`: whether the player has ever started a game.
- `game/src/content/en.json`.
- Tests: `game/test/state.test.ts`, `game/test/campaign.test.ts`, `game/test/ui/` flow spec.
- **Do not touch:** `code/**`, chart, label and band maths.

## Scope
**Goal:** You can stay with a band you like, and the title screen does the obvious thing.

- **Keep playing:** offered after a win, or after a loss by running out of time. Not after going bust or the band splitting, because there's nothing left to play with.
  - No week limit. The score stays locked (g44).
  - Everything else carries on as normal: the chart, gigs, events, the feud and the rival. Things tied to a date that has passed (a festival season that's over) simply don't come back.
  - Free play saves like any game and loads back into free play.
- **Title buttons:**
  - **New game** shows only if the player has never started a game. After that, it becomes **Levels**, which opens level select.
  - **Continue** resumes the most recent save, including free play. If the most recent game ended in a win and the player went back to the title instead of keeping playing, Continue opens the next level's setup screen.
- **Ending screen:** buttons Next level (only after a win, when there is one), Keep playing (when allowed), Back to title. Plain layout for now; g48 applies the design.

**Done when:**
- Tests cover: keep playing after a win and after running out of time, refused after going bust, no week limit, the score unchanged, free play saving and loading, New game becoming Levels, Continue going to the next level after a win.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail and the first error.
