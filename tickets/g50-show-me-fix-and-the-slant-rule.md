# Ticket: Show me fix and the slant rule

## Summary
- **Status:** Ready
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g49 (the frame has to fit first, so "on screen" means the same on every screen)
- **Comes from:** Joe's phone test after g38–g48 (21 Dec 2026)

## What Joe saw
1. **Show me doesn't show you.** On a level with two new features, tapping Show me on the first new-feature card goes to the right tab. The next card then pops straight up over it, so you can't see the thing you were sent to look at.
2. **Too much slant.** The welcome letter in the inbox is tilted, and because it runs below the fold, it looks like it's falling off the screen. **Joe's rule (21 Dec 2026): anything that runs below the fold when the screen first loads is not slanted. If you can't see the bottom of something, a tilt looks like a mistake.** Buttons, tags, stamps, one-line labels and anything that always fits on screen in full can keep their tilt.

## Likely cause of the Show me bug (from scouting; check it)
- The unlock cards are rendered in `game/src/app/App.tsx` (around L355–358) whenever `intros.length > 0`.
- `dismissIntro(showMe)` (around L186–194) removes only `intros[0]`, then calls `setTab` and `requestSection`. So card 2 mounts right away over the screen the player was just sent to.
- Letter Show me (`game/src/components/LetterCard.tsx` → `Inbox.tsx` around L138) doesn't use the queue, so it should already be fine. A test should prove it.

## Target Files
- `game/src/app/App.tsx`: `dismissIntro`, the intro queue, and where the unlock card renders.
- `game/src/components/UnlockCard.tsx`.
- `game/src/state/campaign.ts`: read only, unless holding cards back needs a change there. Don't change what's saved, or the save format.
- **Slant rules:**
  - `game/src/components/decision.css`: `.rm-letter` and `.rm-letter__tape`.
  - `game/src/app/frame.css`:
    - `.zine-card` and its `--tilt`, plus `game/src/screens/WeekSummary.tsx` around L344, which sets it.
    - `.splash`, `.clipping`, `.poster`, `.unlock-card`.
  - `game/src/screens/band.css`: `.note`.
- `design/system/components.md`: write the new rule down (this ticket allows editing it). It currently says to vary tilt between -3deg and 2deg (around L57), with no size rule.
- Tests:
  - `game/test/ui/letters.spec.ts`
  - `game/src/app/App.test.tsx`
  - `game/test/ui/flow.spec.ts`
  - A new `game/test/ui/unlock.spec.ts`
- **Do not touch:**
  - `code/**`
  - `game/src/sim/**`
  - The frame and layout CSS from g49
  - Tilts on buttons, chips, stamps, tags and one-line labels (`.end-week`, `.stamp`, `.chip`, `.rm-tape`, `.score-pb`, `.splash-stamp`, `.role-stamp`, `.style-stamp`, `.chart-stamp` and so on). They follow the rule already.

## Scope
**Goal:** Show me shows you the thing, and a tilt never makes something look like it's sliding off the screen.

### 1. Show me
- When the player taps Show me, the card closes, the game jumps to the feature, and no other card covers it.
- Any remaining new-feature cards wait until the player moves to a different tab, then show one at a time as before.
- Got it behaves as now.
- "Seen" is still saved the same way, and debug mode (`?intro=1`) still works.
- Check the counter ("2 of 2 new things this level") still reads right when cards are held back.

### 2. The slant rule
- A box goes flat when its content can run past the bottom of the screen on first load at 375 × 667. That means its text or content is long or variable, such as a letter, a card, a newspaper or a list.
- **Goes flat:**
  - The welcome letter (`.rm-letter`).
  - The week review cards (`.zine-card`), unless every one always fits on screen in full.
  - Anything else in the Target Files that can run past the fold. Check `.note` and `.clipping`.
- **Keeps its tilt when it fits.** The win newspaper (`.splash`), the title poster (`.poster`) and the unlock card (`.unlock-card`) keep their tilt only if each one is fully on screen at 375 × 667 after g49. If one isn't, it goes flat.
- The small tape strips on a box that's now flat can keep their own tilt: they're small and always on screen.
- **Write the rule down.** Add it to `design/system/components.md` in Joe's words, so future screens and Claude Design sessions follow it: "Don't slant anything that runs below the fold when the screen first loads. Buttons, tags, stamps and one-line labels can be slanted."

**Done when:**
- A UI test on a two-feature level checks that tapping Show me on card 1 lands on the feature with no card showing, and that card 2 appears after the player switches tab.
- A UI test checks that a letter's Show me lands on its feature with nothing covering it.
- A test checks, at 375 × 667, that no element with a rotate transform extends below the window on first load of the inbox letter, the week review, the win moment and the title screen.
- The screenshots in `flow.spec.ts` are updated.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Look at the inbox letter, a week review and the win moment on your phone, and say whether the balance of flat and slanted feels right.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail, key numbers and the first error.
