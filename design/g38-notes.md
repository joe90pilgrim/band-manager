# G38 notes: playtest improvements and the new name

**Approved by Joe on 21 December 2026**, with the choices listed under "Joe's decisions" at the end. This is the brief for g47 (name, title poster, action bar, reading text) and g48 (win moment, score, pop-ups, Release tab, sales graph, welcome letter, free play). Anything that looks off goes back to Claude Design, not to Claude Code.

- **Screens:** `design/g38/png/` (2x pictures, 390 px wide, taken with reduced motion on) and `design/g38/html/` (standalone HTML, one file per screen). As before, the HTML is a reference for measurements, not code to paste: words go in `en.json`, numbers in `tuning.json`. The HTML uses the token names as CSS variables, so values can be read straight off.
- **Artwork:** `design/g38/art/`: the three poster drawings as SVG, and the icons as SVG and PNG (512 and 192). All drawn from scratch. The stock poster reference was used for mood only (two colours, a close-up object, a rough print); nothing in it was copied or traced, and the compositions are different (upright mic, headstock, set list).
- **Look:** built from `design/system/` and the g21 and g31 screens. Every screen was checked at 375, 390 and 430 px: no sideways scrolling, nothing under 12 px, every tap target at least 44 px.
- **Names:** "Charts & Chumps", "A Band Management Sim", short name "C & C" (Joe's choice, replacing "Chumps"). New placeholder names: *The Daily Grub* (already approved in g21) for the newspaper, **Damp Squib Records** for the example label (use the game's existing label names in `en.json`), **Maureen Murphy**, the sisters' mum, as the Sibling Squabbles patron. Song titles: Shed Life (approved), Bins Night, Mum's Sofa, Last Bus to Didcot, Pigeon Song. Real towns only.
- **Money is in pounds** throughout, to match g39.

| File | Screen |
| --- | --- |
| 01-title-microphone | 1A. Title poster, microphone (returning player: Continue, Levels, Load a game, Credits) |
| 02-title-guitar-head | 1B. Title poster, guitar head |
| 03-title-set-list-first-time | 1C. Title poster, set list taped to a stage (first time: New game, Credits) |
| 04-app-icon | 1D. Home-screen icon, sizes, maskable (mock shows "Chumps"; the chosen short name is "C & C") |
| 05-action-bar-short-saves | 2A. Action bar with short content (Saves) |
| 06-action-bar-long-briefing | 2B. Action bar with long content (level briefing; text runs on under the bar) |
| 07-action-bar-week-review | 2C. Action bar on a week review card |
| 08-reading-text | 3. Reading text: now and proposed |
| 09-win-moment | 4A. Win moment: front-page splash |
| 10-loss-moment | 4B. Loss moment, quieter |
| 11-score-win-personal-best | 5A. Score after a win, new personal best |
| 12-score-loss | 5B. Score after a loss |
| 13-level-select-bests | 5C. Level select with bests per difficulty |
| 14-popup-release-tab | 6A. Pop-up after a tap, on a tab, scrolled down |
| 15-popup-above-action-bar | 6B. Pop-up on a screen with the action bar |
| 16-release-tab-tidied | 7A. Release tab, new order, full length |
| 17-inbox-deal-offer | 7B. A label offer as an inbox card |
| 18-sales-graph-states | 8. Sales graph: new entry, climbing, non-mover, falling, finished |
| 19-inbox-welcome-letter | 9. Welcome letter in the inbox, full length |
| 20-free-play | 10. Free play marker |

## 1. Title screen poster — g47

**Layout, top to bottom:** the poster (taped to the screen at two corners, `shadow-card-lg`, tilted -1deg), then the buttons, pinned to the bottom of the screen and clear of the phone's own navigation.

**The poster:** two colours, `accent` and `ink`, on poster paper (`card`), with a rough screen-print texture (speckle and slightly wobbly edges). Top part: the object, huge and cropped by the edges. Bottom part: the title in `ink` with an `accent` misprint shadow (4 px right, 3 px down), the "&" in a red circle sticker that straddles the join, the strapline reversed out of an ink strip, and one small joke line in `label` style ("Doors 7pm · No refunds · No talent").

**Three options for the object (Joe picks one):**
- **A. Microphone:** an upright mic, head-on, so close the grille fills the top. Reads instantly at any size and makes the best icon.
- **B. Guitar head (chosen by Joe):** a headstock with six strings, tilted, on a halftone spotlight.
- **C. Set list taped to a stage:** a hand-written set list (Shed Life, Bins Night, Mum's Sofa, Last Bus to Didcot, ~~(Tune up)~~, "Encore? NO") gaffer-taped to the boards, with a pint ring. The funniest, but the weakest icon (too much detail at 48 px).

**Text and access:** the title is real text (`h1` "Charts and Chumps"), not part of the picture, so screen readers read it and it never blurs. The artwork has `role="img"` and a one-line description. The title colour is `ink` on poster paper: red words on paper would fail contrast.

**Buttons:**
- **Returning player:** Continue (primary, full width, 52 px) with a `note` line under it saying what it continues ("Sibling Squabbles · week 6 of 20"); Levels and Load a game side by side; Credits full width.
- **First time:** New game (primary) and Credits. Load a game is hidden while there are no saves, because a disabled button with nothing to explain is worse than no button.
- After a win where the player went back to the title, the Continue line reads "Next: Christmas Number 1" (g45).

**Motion:** the poster drops in and settles (0.5 s, once). With reduced motion it's simply there.

**App icon:** the poster object cropped closer, no words (the name sits underneath). Maskable: the whole mic head sits inside the middle 80%, so circle, squircle and teardrop masks never cut it. **Chosen: the guitar head.** Use `art/icon-guitar-512.png` (and export a 192 px copy from `art/icon-guitar-512.svg`); the mic and set list icons are kept for reference only. Check the maskable crop: the guitar art reaches nearer the edge than the mic, so trim it into the middle 80% if a circle mask cuts the tuning keys. Short name under the icon: **C & C**.

## 2. Action bar — g47

**Where:** every screen that isn't one of the five tabs: level briefing, new band setup, week review, win and loss moments, score screen, saves and level select.

**Component (new): ActionBar** (`rm-actionbar`)
- Fixed to the bottom of the screen. `paper` background, 3 px `ink` top border, 12 px padding top and bottom, 16 px left and right, plus `env(safe-area-inset-bottom)` underneath so it clears the phone's gesture bar or buttons.
- Buttons are 52 px tall (new `action-btn` token): these are the buttons you came to press, and they sit where thumbs rest.
- **Always the same places:** Back on the left (at least 112 px wide), the main button filling the rest on the right (primary). With only Back (Saves, level select), Back stays on the left and the right is left empty, so muscle memory holds. With only a main button (win and loss moments), it fills the width.
- **Score screen only:** two rows: Next level full width, then Keep playing and Back to title side by side.
- The page scrolls under it. The content gets bottom padding of the bar's height plus 24 px, so the last thing on the page can always be scrolled clear of it.
- Button words: Back, Start ›, Next ›, See the week ›, See how it ended ›, Next level ›, Keep playing, Back to title. On the last week review card of a decided level, Next becomes "See how it ended ›" (it goes to the score screen).
- `footer` with `aria-label="Actions"`.

**States shown:** short content with lots of empty space (2A), long content running on under the bar (2B), a week review card (2C), one full-width main button (4A, 4B), two rows (5A).

## 3. Reading text — g47

**Proposal: a new `body-read` style, 18 px Work Sans, line height 1.6, in full `ink`, 16 px between paragraphs.** At 375 to 430 px that's about 36 to 42 characters a line, which is comfortable on a phone.

**Use it for:** the level briefing, the welcome letter, the story line on week review cards, the loss clipping. Everything else keeps `body` (16 px), `body-small` and `note`. Keep paragraphs to three sentences.

Class: `rm-read` (sets the size and line height on its paragraphs).

## 4. The win moment — g48

**When:** straight after End week, if that week decided the level, before the week's review cards. Then the review cards, then the score screen.

**Win (4A):** the whole screen goes `ink` (no status bar, no tabs), and a front page of *The Daily Grub* spins in and lands at -2deg with a red offset shadow (8 px, `accent`):
- masthead, "Week 18 · Late edition", an "Exclusive" tape;
- the splash headline (new `splash` size, 52 px), written per level in `en.json` ("Sisters smash the Top 10");
- the photo: a framed **gold disc** engraved with what you achieved (Top 10, Number 1…), drawn in the poster style, with a deadpan caption ("Leah and Nell, yesterday, not speaking");
- one `body-small` line about the band;
- a red **Level won** rubber stamp thumped over the photo corner;
- under the page, in paper colour: "Level won" and "Week 18 of 20 · Normal".
- Action bar: one button, **See the week ›**.

**Motion:** the page spins in (0.7 s), the stamp thumps down after it (0.18 s), the line underneath fades in. With reduced motion everything fades in at once (0.15 s), no spin and no thump. A short phone buzz on the stamp is optional.

**Loss (4B), quieter:** no dark screen and no spin. Normal paper, a plain **Level lost** stamp in `ink` (not red), a small clipping from page 34 of *The Daily Grub* with a 26 px headline and a two-sentence story in reading text, then two stat boxes (Needed · Top 10, Best place · #14) and a note saying you can keep playing (when you can). Action bar: **See the week ›**. It just appears.

**Accessibility:** the splash has `role="alert"` so a screen reader announces the win; the stamp is decoration (`aria-hidden`) because "Level won" is also written underneath.

## 5. Score screen — g48 (and g44)

**Layout:** level, difficulty and result as a label ("Sibling Squabbles · Normal · Won"), "Your score", then the number (new `score` size, 96 px, `ink`).

- **New personal best:** a red rubber stamp under the number ("New personal best", 24 px, 4 px `accent-text` border, -6deg) with "Was 1,870 on Normal" beside it. Otherwise a `note` line: "Your best on Easy: 910".
- **How it added up:** a taped receipt (Card with a strip of tape on top). One row per part, with what it was for in a `note` line under it: Weeks to spare, Best chart place, Cash at the end (with its cap), Beat the brief. Then a Subtotal, Difficulty (Easy ×0.8, Normal ×1, Hard ×1.3) and a heavy rule above **Score**. Parts that scored nothing show 0 with a reason ("Ran out of time"), not a blank.
- **Buttons** (action bar): after a win, Next level › (primary, full width), then Keep playing and Back to title. After a loss by running out of time: Back to title and Keep playing (primary). After going bust or the band splitting: Back to title only. Next level only shows when there is one.

**Level select (5C):** each level card gets three small boxes, **Easy · Normal · Hard**, with the best score for each, and "–" for not played (read out as "not played yet"). Losing games count towards a best, so a level you haven't won can still show one. The old "Best: 14 weeks · peaked at #6" line goes; the score replaces it. Level select also gets the action bar (Back).

## 6. Pop-up messages — g48

**This is the existing ResultSlip, not a new component.** The slip from g21 already appears above the tab bar wherever you've scrolled; g38 adds three things to it:
1. **Timer:** a 3 px ink line along its bottom edge shrinks over 5 seconds, then the slip goes. With reduced motion the line isn't shown (the slip still goes after 5 seconds).
2. **Tap to dismiss:** the × button (44 px), or swiping it down.
3. **On non-tab screens** it sits 10 px above the action bar instead of the tab bar (6B).

Format as before: bold verb first ("Pitched", "Saved", "Booked"), then one line ("To all three labels. Replies next week."). Undo replaces the × when the action can be undone this week. One at a time; a new one replaces the old. `role="status"`.

**Note for g48:** the ticket plans a new `Toast.tsx`. Please build it as the ResultSlip (same look, same class) so the game keeps one way to show a result (CLAUDE.md rule 10).

## 7. Release tab, tidied — g48

**Order:** jump row **Ready · Deal · Singles**, then the three sections in that order. Label replies and offers no longer appear here.

- **Ready to release:** a card per finished recording: title, when it was recorded, quality bar, then the two routes stacked full width, each with a `note` under it: **Release with [label]** (primary, only while signed and with releases left) and **Release it yourself**.
- **Your deal (signed):** "Signed to", label name (22 px), a black tag for its size, then **Releases · 2 of 3 used** with the g31 block meter (one block per release in the deal, used blocks ink; `role="meter"`, read out as "2 of 3 releases used"), stat boxes (Your cut, Ends, Advance), and for mid-size and major labels a `warn-text` line: "Being signed wears the band down: a little mood lost each week." (g43). Section summary: "2 of 3 used".
- **Your deal (not signed):** "No deal yet" and **Pitch to labels**. After pitching: "Pitched to 3 labels", the outlined "Waiting to hear" tape from g31, and "Replies (and any offers) arrive in your inbox next week." (6A).
- **Your singles:** one card each, newest first (see 8). Section summary: "2 in the chart".

**Label offers in the inbox (7B):** an ordinary DecisionCard: "Deal offer" tag, deadline stamp, the g31 "From" strip with the label's name, a headline ("Damp Squib want three singles"), one joke line, four stat boxes for the terms (Advance, Releases, Your cut, Lasts), then two choices: **Sign** (hint mentions the mood cost for mid-size and major labels) and **Turn down** with the "If ignored" tape. Label replies with no offer are short letters (see 9) or a one-line entry in the week review.

## 8. A single's sales graph — g48

**On each single's card:** title (22 px), when it came out and how, the chart place top right (44 px), then the chart move, the graph and three stat boxes.

- **Chart move** in words, always with an arrow or symbol so it never relies on colour: "▲ Up 4 to #6" (`ink`), "▼ Down 2 to #11" (`accent-text`), "= Same place, #7", a tape "New entry at #18", or a black "Dropped out" tag.
- **Graph:** one bar per week since release, `ink`, 3 px gaps, on a 2 px baseline. This week's bar is `accent` with an ink outline. The best week carries a small tape ("Peak #4"). Under it, the first and latest week ("WK 3" … "WK 6", 13 px). The bars keep room for at least 8 weeks, so a new single doesn't show one giant bar; past 16 weeks, show the last 16. No y-axis: it's about the shape (climbing, peaking, tailing off), and the exact numbers are in the boxes.
- **Stat boxes:** This week · Total · Weeks out (or Peak once it has peaked).
- **Finished:** the muted card style (`paper-dark`, dashed border), all bars ink, boxes Sold · Peak · Weeks.
- `role="img"` with a sentence describing the shape ("Weekly sales, weeks 1 to 6: peaked at number 4 in week 3, now falling").

## 9. Welcome letter — g48 (and g46)

**Where:** in the inbox sheet alongside decision cards. In week 1 it's the first card; the inbox badge counts it until it's read.

**New component: LetterCard** (`rm-letter`). It looks like a letter taped into a scrapbook, not a decision:
- a strip of tape across the top edge, `shadow-card-lg` (the token already says "letters"), tilted -1deg;
- a letterhead: "A letter from", the patron's name (26 px), who they are ("Their mum · Didcot"), and an outlined "Unread" tape;
- **the in-character part** in reading text, signed off in italic ("Maureen x");
- **What's new**, in a plain sunken box (paper with a 2 px ink border, no tilt, no jokes): a numbered heading per feature, two short sentences on how to use it in 16 px body text, and a **Show me ›** button (secondary) under each. Show me closes the inbox and jumps to the right tab and section, exactly like the unlock card.
- **Got it** (primary, full width) at the bottom marks it read and moves to the next card.
- No tag, no deadline, no choices, no "If ignored": that's what tells it apart from a decision at a glance.
- Read letters stay in the inbox under the decisions (without the Unread tape) so the player can look up a how-to later.

## 10. Free play marker — g48 (and g45)

- **Week:** the Wk value loses its limit: "23" instead of "23/20".
- **Marker: in the brief strip, not the status bar.** The status bar has no room at 375 px (the Wk column is about 43 px wide), and the brief strip, directly under it, is the bit that free play makes meaningless. In free play it turns `paper-dark` instead of yellow, with a black **Free play** tag on the left and "Level over · nothing counts" as its text; actions left stay on the right.
- Tapping it opens a small card instead of the objectives: "Level won in week 18", "Your score of 2,140 is locked in…", "Going bust or the band splitting still ends the game.", and Back to title.

## New for `design/system/`

**New tokens** (add to `tokens.json` and `theme.css`):

| Token | Value | Use |
| --- | --- | --- |
| `body-read` (type) | 18px / 1.6, Work Sans 400, `ink` | Reading screens only: briefing, letters, review stories, loss clipping |
| `splash` (type) | 52px / 0.9, display 800 | The win splash headline |
| `score` (type) | 96px / 0.85, display 800 | The score number |
| `poster` (type) | clamp(88px, 27vw, 116px) / 0.8, display 800 | The title poster only |
| `action-btn` (size) | 52px | Buttons in the action bar and on the title screen |
| `action-bar-h` (size) | 79px plus the safe-area inset | Bottom padding for screens with the action bar |

No new colours. The gold disc uses `tape`, the poster uses `accent`, `ink` and `card`.

**New components:**
1. **ActionBar** (`rm-actionbar`, `__back`, `__main`, `__full`, `__half`).
2. **LetterCard** (`rm-letter`, `__tape`, `__head`, `__sign`) with the What's new box (`rm-new`, `rm-new__row`).
3. **SalesGraph** (`rm-graph`) and the chart move line (`rm-move--up`, `rm-move--down`).
4. **Splash** (win) and **Clipping** (loss), screen-specific, not shared.
5. **Receipt** for the score breakdown.
6. **Brief strip, free play variant** (`rm-brief--free`).
7. **ResultSlip** gains the timer line (`rm-slip__timer`) and a position above the action bar (`rm-slip--bar`).
8. **Poster** (title screen only).

## Joe's decisions (21 December 2026)

1. **Designs approved.** g47 and g48 can be built from these notes, but **no development has started**: Joe will start them himself.
2. **Poster: B, the guitar head.** The title screen uses `02-title-guitar-head`, and the icon is the guitar version.
3. **Short name under the icon: "C & C"** (not "Chumps"). The full name stays "Charts & Chumps: A Band Management Sim".
4. **Free play marker in the brief strip**, as designed.
5. **Reading text at 18 px / 1.6**, as designed.
6. **Placeholder names approved:** Damp Squib Records, Maureen Murphy as the level 3 patron, and the new song titles.
