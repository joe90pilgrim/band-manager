# Rock Manager zine

The look of the Rock Manager remake: a photocopied gig poster you can play. Paper, black ink, one loud red, yellow masking tape, hard shadows and stamps knocked slightly crooked. This is the reference Claude Code builds from (g19a onwards). Files here: `tokens.json` (every colour, text size, spacing step, shadow and size), `components.css` (the shared styles), `components.md` (how to use each part). The approved screens are in `design/g21/` with notes in `design/g21-notes.md`.

The live version, with previews, is the "Rock Manager zine" design system: https://claude.ai/artifact/HAsVdacihWJfRH7r7SpjWH. If the two ever differ, ask Joe which is right; don't guess.

## Voice

- Plain, conversational UK English. No jargon, no "leverage", no exclamation-mark marketing.
- The satire is in the content, not the controls. Buttons say what they do: Book, Order, End week, Show me.
- Story text is short: one or two sentences. The joke lands in the second one ("The photographer says he was snoring.").
- Numbers are exact where they cost you money ($300), and described where they're a chance ("Likely good. Small chance of a disaster.").
- No real bands, labels, venues, shows or stations. Real towns are fine.
- All words live in `game/src/content/en.json`; all numbers in `tuning.json`.

## Foundations

**Colour.** Everything sits on `paper`. Cards are `card` with a 3px `ink` border. `accent` is for fills only (primary buttons, the selected tab, End week). Red **words** use `accent-text` (#C4260C), because `accent` on paper is only 2.9:1. `tape` is for good news, labels, the brief strip, slips and sheet headers. Orange (added in g31) is only for the feud meter's Rows state: `warn` (#F08A1C) for fills, `warn-text` (#A34A00) for words; red still means the worst state.

**Type.** Two families. `display` (Barlow Condensed, always uppercase) for stamps, headings, numbers, buttons and tabs. `body` (Work Sans) for anything you read as a sentence. Use only the styles in the type scale; nothing is smaller than 12px.

| Style | Size | Use |
| --- | --- | --- |
| stamp-xl | 44 | Level select, something-new card |
| stamp | 36 | Tab title, one per screen |
| headline | 26 | Decision card |
| section | 22 | Section headers |
| number | 20 | Money and stats |
| title / button | 19 | Card titles, every button |
| tab | 16 | Tab bar, chips |
| tape-label | 15 | Tape, tags |
| body | 16 | Letters, briefings |
| body-small | 15 | Card stories |
| note | 14 | Hints, odds |
| label | 12 | Uppercase labels |

**Spacing.** 4, 8, 12, 16, 24, 32 (`space-1` to `space-8`). Screen padding 16; gaps between blocks 12; card padding 12.

**Shape.** Square corners. Hard, unblurred offset shadows (`shadow-card`). Stamps tilt -2deg and tape tilts the other way. Tilt is static, so it stays with reduced motion; only movement (slides, presses) is switched off.

**Texture.** The paper grain filter from `theme.css` stays, at 0.55 opacity, over the whole shell.

## The frame (every in-game screen)

Top to bottom, on a 375 to 430px portrait screen:

1. **StatusBar** (56px): Menu icon, Wk, Cash, Hype, Inbox with badge, **End week**. End week moved here from above the tabs (agreed 19 Dec 2026).
2. **BriefStrip** (34px): the goal and progress, and actions left. Tapping it opens the objectives (the old Goals button).
3. **Content**: stamp, then the Jump row if the tab has two or more sections, then the Plan strip, then sections.
4. **TabBar** (60px): Band, Studio, Release, Live, Press.

Overlays: one **Sheet** pattern for every pop-up, one **ResultSlip** for every action's result, the **UnlockCard** for new systems.

## Rules that fix the playtest complaints

1. **Results never appear out of sight.** Every action answers with a ResultSlip above the tab bar, and what's booked moves into the Plan strip at the top of the tab. Never insert a box somewhere up the page.
2. **Less scrolling.** Sections fold; one is open at a time; the jump row reaches any of them in one tap. Anything waiting for an answer sits at the top.
3. **One way to do each thing.** One sheet, one slip, one card, one button shape, one type scale.

## Accessibility

- Tap targets at least 44 × 44px. No sideways scrolling.
- Text 4.5:1 or better; white on `accent` only at 19px bold or larger.
- Real buttons, radio groups (`aria-checked`) and `role="status"` on the slip.
- With `prefers-reduced-motion: reduce`, slips and sheets appear without sliding and buttons don't move when pressed.

## Components

StatusBar, BriefStrip, TabBar, Stamp, Button, Tape, Card, Section, ChoiceRow, ResultSlip, Sheet, DecisionCard, UnlockCard, LevelRow. The classes are in `components.css` (prefix `rm-`); each component's guidelines say what it's for and what the game supplies.

## Using it in the game

Copy the tokens into `game/src/app/theme.css` as custom properties (names as here, e.g. `--accent-text`, `--space-3`, `--shadow-card`) and port the `rm-` classes into `frame.css` or per-component CSS. `design/g21-notes.md` in the repo lists the exact changes per screen.
