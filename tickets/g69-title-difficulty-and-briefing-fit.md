# Ticket: Title buttons, difficulty cards and the briefing box

## Summary
- **Status:** Done 26 Dec 2026, apart from the phone check for part 1 (see the status note)
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g68
- **Comes from:** Joe's snagging list, 26 Dec 2026, items 1 to 3

## What's wrong
1. **Title screen:** in the installed app on Joe's Android phone, Credits is cut off by Android's own buttons (screenshot, 26 Dec 2026). **The page runs underneath them.**
   - `game/index.html` has `viewport-fit=cover`, which lets the page draw behind Android's buttons. The CSS then relies on `env(safe-area-inset-bottom)` to keep clear of them, and on this phone that value looks to be 0.
   - Checked in headless Chrome at 412 × 866 (Joe's screen without the status bar), where Android's buttons start at about 818. With the inset at 0, Credits runs from 798 to 850, which matches the screenshot. With it at 48, Credits ends at 802 and everything fits.
   - The same fault would hide most of the action bar (its buttons would run from 802 to 854) and most of the tab bar. That may be part of snag 3. If those look fine on the phone, the inset is probably only wrong when the app first opens.
   - g49 tried to fix this and couldn't test it, because a normal headless window has no Android buttons.
2. **Start a new band:** the difficulty cards have no padding at the top or bottom. `.btn` sets `padding: 0 var(--space-3)` and `.difficulty-btn` never overrides it, so EASY and HARD touch the border. Each card is only 67 px tall.
3. **Briefing:** on Rags to Riches the letter alone is 565 px tall at 412 wide. The page needs 878 px, so on a 780 px screen "What you're after" is cut off by the action bar, and at 375 × 667 it's off screen altogether.

## Target Files
- `game/src/app/frame.css`: `.briefing`, `.letter`, `.goal-list`.
- `game/src/screens/newgame.css` and `NewGame.tsx`: the difficulty cards.
- `game/src/screens/Briefing.tsx`: the letter box.
- `game/index.html`: the viewport meta (part 1).
- `game/src/app/theme.css`: read only.
- `design/system/components.md` and `design/g38/png/06-action-bar-long-briefing.png`: read only.
- Tests: `game/test/ui/fit.spec.ts`, `game/test/ui/flow.spec.ts`.
- **Do not touch:** `code/**`, `game/src/sim/**`, `game/src/state/**`, `design/**`. `.letter` is also used by the ending, so scope the briefing's changes to `.briefing .letter`.

## Scope
**Goal:** Nothing the player needs on these three screens is ever cut off.

1. **Android's buttons.** Take `viewport-fit=cover` out of `game/index.html`, so the phone keeps the page above its own buttons and nothing depends on the inset. Keep the `env()` padding in the CSS: it does no harm at 0. Check that no other file relies on `cover`. This is the likely fix, not a proven one: only Joe's phone can confirm it. If Credits is still cut off, stop and report. Don't add a fixed 48 px gap, because phones that swipe instead of using buttons would get an empty strip.
2. **Difficulty cards.**
   - The same padding on all four sides, `--space-4`, on all three cards.
   - Bigger words: the name at `--fs-section`, the line underneath at `--fs-body`.
   - All three stay the same height, set by the tallest, with their text starting in the same place.
   - All three are fully visible above the action bar without scrolling at 390 × 844 and 412 × 780. At 375 × 667, tighten the gaps between the blocks above first. If they still don't fit, let the screen scroll and say so.
3. **Briefing.** This is Joe's own design and replaces the g38 rule that the whole page scrolls.
   - The level name, the letter box, "What you're after" with its goals, and the buttons all fit on one screen.
   - The letter box takes the height that's left, and only the text inside it scrolls. A short letter gets a box its own size, not a big empty one.
   - Keep the "From" line in place at the top of the box while the letter scrolls.
   - Make it obvious there's more to read: a fade at the bottom edge that goes once you reach the end. Use existing colours.
   - It can be scrolled with a keyboard (`tabindex="0"`, a label and a visible focus ring).
   - The same on all six levels.

**Done when:**
- `fit.spec.ts` also runs at 412 × 780.
- A test checks that each difficulty card's text is at least 16 px from every edge of the card.
- A test opens all six briefings at 375 × 667, 390 × 844, 412 × 780 and 412 × 914, and checks that the goals and both buttons are fully on screen, `.screen` doesn't scroll, and the last line of the letter can be reached.
- A test checks that the page's viewport meta doesn't contain `viewport-fit=cover`, so it can't creep back in.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- **This decides whether part 1 is done.** On your phone, close the installed app fully and open it again (twice, so the update loads). Check that Credits, the briefing's buttons and the tab bar all sit clear of Android's buttons.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail, key numbers and the first error.

## Status note (26 Dec 2026)
- **Android's buttons:** `viewport-fit=cover` is out of `game/index.html` and nothing else relied on it. **Not confirmed on a phone:** Joe's check (above) is still outstanding.
- **Difficulty cards:** `--space-4` padding all round, bigger words, all three the same height (107px). At 375 x 667 the gaps and the screen's top padding close up, and all three fit without scrolling.
- **Briefing:** one screen on all six levels; only the letter scrolls, with a fade while there's more. At 375 x 667 it hides about 200 to 310px of the letter; at 412 x 914 nearly every letter shows in full.
- **New words:** "The letter", read out by screen readers as the name of the scrolling box (`frame.briefing.letterLabel`).
- **Checks:** `npm test` 911 passed, `npm run test:ui` 66 passed, `npm run build` passed.
