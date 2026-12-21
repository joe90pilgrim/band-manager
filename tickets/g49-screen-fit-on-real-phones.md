# Ticket: Screen fit on real phones

## Summary
- **Status:** Ready
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g47, g48
- **Comes from:** Joe's phone test after g38–g48 (21 Dec 2026, Android, installed app, screen about 412 × 914)

## What Joe saw
1. The title screen buttons (Continue, Levels, Load a game, Credits) are below the fold. A title screen should never scroll.
2. On Start a new band, the Back and Start buttons can't be seen, and the three difficulty cards are different heights.
3. On every non-tab screen, only the top few pixels of the action bar show above Android's own buttons.
4. On the tabs, the bottom tab bar is hidden when you're at the top of the page, and the top bar disappears when you scroll to the bottom.
5. Studio tab, Your songs: the Song catalogue button floats above and to the side of the heading, and the help text is butted up against the Write an original button.
6. The yellow brief strip wraps "0 of 2" across two lines.

The approved designs (`design/g38/png/02-title-guitar-head.png`, `06-action-bar-long-briefing.png`) fit at 390 × 844 with room to spare, so this is a build problem, not a design one.

## Likely cause (from scouting; check it)
- `game/src/app/theme.css`: `.shell` is `height: 100dvh`, while `html`, `body` and `#app` are `height: 100%` and only `overflow-x` is hidden.
- `game/index.html` has `viewport-fit=cover`. In the installed app on Android, `100dvh` appears to be the full screen, which is about 70 px taller than the space the page actually gets. So the shell overflows and **the whole document scrolls**. That pushes the tab bar and the action bar under Android's buttons, and lets the status bar scroll away.
- The fix is probably for the shell to fill the space it's given (`height: 100%`, or `position: fixed; inset: 0`) and for `html` and `body` to stop scrolling (`overflow: hidden`). Only `.screen` should ever scroll. Keep the `env(safe-area-inset-*)` padding on the status bar, tab bar and action bar.
- `game/src/components/Section.tsx` (around L42) uses `scrollIntoView`, which also scrolls the document while the document can scroll. Check it still works once only `.screen` scrolls.

## Target Files
- `game/src/app/theme.css`: html, body, `#app`, `.shell`, `.screen`, and the status bar and tab bar padding.
- `game/index.html`: the viewport meta, only if the fix needs it.
- `game/src/app/frame.css`:
  - Title: `.title-screen`, `.poster-art`, `.title-buttons`.
  - Action bar: `.rm-actionbar`, `.screen:has(.rm-actionbar)`.
  - Brief strip: `.brief-main`.
- `game/src/app/App.tsx`: only if the title or shell markup has to change (`Title()` around L106–133, the non-tab phases around L248–335).
- `game/src/components/ActionBar.tsx`, `game/src/components/BriefStrip.tsx` (around L81, `parts.join(' · ')`), `game/src/components/Section.tsx`.
- `game/src/screens/NewGame.tsx` and `game/src/screens/newgame.css`: difficulty cards.
- `game/src/screens/Studio.tsx` (around L252–263), `game/src/screens/studio.css`, and `game/src/screens/band.css` (`.row`, `.section`, `.action-row`, `.why`). `band.css` is shared, so make the Studio fix in `studio.css` unless the shared rule is truly wrong everywhere.
- Tests:
  - `game/playwright.config.ts`
  - `game/test/shell.spec.ts`
  - `game/test/ui/flow.spec.ts`
  - `game/test/ui/tabs.spec.ts`
  - `game/test/ui/studio.spec.ts`
  - `game/test/ui/credits.spec.ts`
  - `game/test/ui/helpers.ts`
- **Do not touch:**
  - `code/**`
  - `game/src/sim/**`
  - `game/src/state/**`
  - `design/**`
  - Any slant or rotate rules. Those belong to g50.

## Scope
**Goal:** Every screen fits the phone it's on. The bars stay where they belong and only the middle of the screen scrolls.

1. **The frame.** The page itself never scrolls; only `.screen` does. The status bar and brief strip always show at the top, and the tab bar or action bar always shows in full at the bottom, clear of Android's buttons.
2. **Title screen.** The poster, Continue, Levels, Load a game and Credits all fit with no scrolling, from 375 × 667 up to 430 × 932. The poster shrinks to make room. The buttons never move off screen.
3. **Start a new band.** Back and Start are always visible in the action bar. The three difficulty cards are the same height, set by the tallest one (for example a grid with `grid-auto-rows: 1fr`).
4. **Studio, Your songs.** The Song catalogue button sits on the same line as the Your songs heading, lined up with it. There's a clear gap between the heading row and the Write an original row, and between that button and its help text. Use the existing spacing variables only (hard rule 10).
5. **Brief strip.** "0 of 2" (and every "N of M") never splits across lines. If the strip has to wrap, it wraps between parts at the " · ".

**Done when:**
- Playwright runs at **375 × 667, 390 × 844 and 412 × 914**, not just 390 × 844.
- A test checks, at each of those sizes, on the title screen, new band setup, briefing, week review, the ending, saves, level select and every tab, that:
  - the document doesn't scroll (`scrollHeight` is no bigger than the window height);
  - the action bar or tab bar sits fully inside the window;
  - the status bar is at the top.
- A test checks the three difficulty cards are the same height, and that the title's Credits button is fully on screen at 375 × 667.
- The screenshots in `flow.spec.ts` are updated, and the screens still match the approved g38 designs.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Check the installed app on your Android phone: the title, Start a new band, the briefing, a week review, the Studio tab, and scrolling up and down on a long tab. Headless tests can't reproduce the installed app's screen height, so this check is what decides whether the ticket is done.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail, key numbers and the first error.
