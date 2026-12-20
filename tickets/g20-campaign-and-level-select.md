# Ticket: Campaign and level select

## Summary
- **Status:** Ready once g19 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g19, g19b (the approved look is in place)
- **Can run alongside:** g21 (Claude Design)

## Target Files
- **Read first, change never:** `design/g21-notes.md` ("Level select" and the LevelRow notes), `design/system/components.md` (LevelRow, Stamp, Button), `design/g21/png/05-level-select.png`.
- `game/src/state/campaign.ts` (new): campaign progress: which levels are unlocked and won, best result per level, and which systems the player has already been introduced to (used by g25). Stored under its own key, using the same storage backend as `save.ts`, never inside a save slot.
- `game/src/screens/LevelSelect.tsx` and `levelselect.css` (new): the list of levels in order.
- `game/src/app/App.tsx`: Title → New game → Level select → setup → briefing. Read `?debug=1`.
- `game/src/screens/NewGame.tsx`: takes the chosen level.
- `game/src/state/save.ts` and `game/src/state/types.ts`: bump `SAVE_SCHEMA` to 2 with a migration (existing saves become First Steps). The slot header shows the level's title.
- `game/src/content/en.json`: level select and lock text.
- Tests: `game/test/save.test.ts`, `game/test/campaign.test.ts` (new), `game/test/ui/` flow spec.
- **Do not touch:** `code/**`, `game/src/sim/**`.

## Scope
**Goal:** Levels unlock one after another, and a debug switch opens them all for testing.

- First Steps is always unlocked. Winning a level unlocks the next one in `scenarios/index.ts`.
- Locked levels show their title and "Win <previous level> to unlock". Levels with no files yet show "Coming soon".
- Won levels show a mark and the best result (weeks taken, peak chart place).
- `?debug=1` shows every level that has files as playable, and shows a small "Debug" stamp. It never changes saved campaign progress, so winning a level in debug mode records nothing.
- Loading a save opens it on the level it was saved in, whatever is unlocked.
- Build it in the approved g21 look: match `05-level-select.png` (won, playable, locked, coming soon, the Debug stamp and its line). No status bar or tab bar on this screen.

**Done when:**
- Tests cover: unlock after a win, no unlock in debug mode, a schema 1 save loads as First Steps, and progress survives a reload.
- The UI flow test goes Title → Level select → First Steps → briefing.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:** none (the look was approved in g21).

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail, key numbers and the first error.
