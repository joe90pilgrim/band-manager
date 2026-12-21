# Ticket: The new name, title poster, action bar and reading text

## Summary
- **Status:** Done (21 Dec 2026, branch feat/g47-new-name-title-action-bar)
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g38 (approved), g45

## Decisions from g38 (Joe, 21 Dec 2026): don't miss these
These are also in `design/g38-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **Poster: the guitar head** (option B). Build the title screen from `design/g38/html/02-title-guitar-head.html` and `design/g38/art/poster-guitar-head.svg`, not the microphone.
- **Icon: the guitar version**, `design/g38/art/icon-guitar-512.png` (export a 192 px copy from the SVG). Check the round (maskable) crop doesn't cut the tuning keys; if it does, it's a "Decision needed", not a redraw in code.
- **Short name under the icon: "C & C"**, not "Chumps". Full name: "Charts & Chumps: A Band Management Sim".
- **Reading text: 18 px / 1.6** (`body-read`), as designed.
- **Load a game is hidden** on the title screen while there are no saves.

## Target Files
- `design/g38-notes.md` and `design/g38/`: read first; they are the brief.
- **Rename:** `game/public/manifest.webmanifest` (name "Charts & Chumps: A Band Management Sim", short name as below), `game/index.html` (title), `game/public/` icons (from g38), `game/src/content/en.json` (any "Rock Manager"), `README.md`, the heading of `CLAUDE.md` and `SPEC-gameplay.md`, `game/public/sw.js` (cache name, so installed copies update).
- **Title screen:** the screen in `game/src/app/App.tsx` (move it to `game/src/screens/Title.tsx` if that's cleaner) and its CSS; poster artwork into `game/public/` or `game/src/assets/`.
- **Action bar:** a new `game/src/components/ActionBar.tsx`, used by `Briefing.tsx`, `NewGame.tsx`, `WeekSummary.tsx`, `Ending.tsx`, `Saves.tsx` and `LevelSelect.tsx` (level select gets the bar too, with Back; see `design/g38/png/13-level-select-bests.png`).
- **Reading text:** `game/src/app/theme.css` and the briefing styles.
- `design/system/`: add anything g38 says is new.
- Tests: `game/test/ui/` and `game/test/screens/`.
- **Do not touch:** `code/**`, `game/src/sim/**`, the repo and folder names, save keys (renaming them would lose saves).

## Scope
**Goal:** The game looks finished from the first screen: a proper title, buttons where you expect them, and text you can read comfortably.

- **The name:** "Charts & Chumps" everywhere the player sees the name, with "A Band Management Sim" as the strapline. The installed app's short name is **"C & C"** (Joe's choice, 21 Dec 2026). Saves, storage keys and file names don't change.
- **Title poster:** as designed in g38, with Continue, New game or Levels (from g45), Load a game and Credits.
- **Action bar:** fixed to the bottom of every non-tab screen (level select included), holding that screen's main buttons, always in the same place, clear of the phone's own buttons (`env(safe-area-inset-bottom)`).
- **Reading text:** the larger body size and spacing from g38 on reading-heavy screens.

**Done when:**
- Screens match the approved g38 designs at 375 and 430 px.
- An installed copy of the game picks up the new name and icon after an update.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Look at the title screen and the action bar on your phone.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail and the first error.
