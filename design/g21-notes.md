# G21 notes: campaign screens and new UI patterns

Approved by Joe on 19 December 2026. This is the brief for the frame and shared parts (g19a), the text and spacing pass (g19b), and the look of every later screen ticket (g20, g22, g23, g25, g27, g28, g29). Build what's here; anything that looks off goes back to Claude Design, not Claude Code.

- **Screens:** `design/g21/png/` (2x pictures) and `design/g21/html/` (standalone HTML with the exact CSS, one file per screen). The HTML is a reference for measurements, not code to paste: move words into `en.json` and numbers into `tuning.json` as usual.
- **Design canvas (live):** https://claude.ai/artifact/Qj1xSLhNwcLdL6nTCYATqU
- **Design system:** `design/system/` holds `tokens.json` (every value), `components.css` (shared styles, `rm-` prefix) and `components.md` (how to use each part). Use the game's own class names, as long as the values match. Joe's live copy with previews: https://claude.ai/artifact/HAsVdacihWJfRH7r7SpjWH.

| File | Screen |
| --- | --- |
| 00-overview | The three fixes, the type scale, the colours |
| 01-advance-week-top-bar | Where Advance Week goes (top bar chosen) |
| 02-live-tab-four-sections | Live tab with Gigs, Merch, Festivals, Tours; a result slip showing |
| 03-band-tab-one-section | Band tab with only Lineup |
| 04-inbox-decision-card | Inbox sheet open on a scandal |
| 05-level-select | Level select in debug mode: won, playable, locked, coming soon |
| 06-something-new-card | "New: Merch" card at the start of Talent Show Winners |
| 07-merch-panel | Live › Merch |
| 08-press-tab | Press tab: Scandals, then Interviews |
| 09-tour-planner-concept | Level 5 tour planner. Concept only: don't build |

## Decisions Joe made

1. **Advance Week moves into the status bar** as "End week ›", at the right-hand end. The Advance Week bar above the tabs goes. Menu becomes an icon at the left of the status bar.
2. **Goals becomes the brief strip**, a yellow bar under the status bar: goal and progress on the left, actions left on the right. Tapping it opens the objectives drawer.
3. **Sections that need an answer come first.** On Press, Scandals sit above Interviews (and the jump row is in the same order).
4. The invented names in the mockups (Wakey Wakey, Pop Squeal!, The Daily Grub, Radio Muddle, The Big Shed, the Weekly Squawk) are approved as placeholder content. Level 3 to 5 titles are still placeholders.

## theme.css: what changes

Add (keep every existing variable):

```css
:root {
  --card: #f6f1e3;          /* was hard-coded in frame.css */
  --on-ink-muted: #cfc8b6;  /* labels on the black bars */
  --accent-text: #c4260c;   /* red WORDS on paper: stamps, role badges, deadlines, warnings */
  --scrim: rgba(17, 17, 17, 0.55);
  --tab-h: 60px;            /* was 64px */
  --brief-h: 34px;
  --border-thin: 2px solid var(--ink);
  --shadow-card: 4px 4px 0 var(--ink);
  --shadow-card-lg: 6px 6px 0 var(--ink);
  --shadow-urgent: 4px 4px 0 var(--accent-text);
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-6: 24px; --space-8: 32px;
}
```

Change:

- `.stamp` colour: `var(--accent)` → `var(--accent-text)`. `var(--accent)` on paper is 2.9:1 and fails even for large text. `--accent` stays for fills (primary buttons, the selected tab, End week) with white text at 19px bold or bigger.
- `.stamp` size: 2.4rem → 36px (`font-size: 2.25rem`) on tab screens.
- `.stat-label`: 0.65rem → 12px, colour `var(--on-ink-muted)` instead of opacity. Nothing in the game is below 12px.
- All buttons: 19px display type (Barlow Condensed 800, uppercase). Today button sizes vary from screen to screen.
- `.screen` padding: 20px 16px → 16px, gap between blocks 12px.

### The type scale (the only sizes allowed)

| Name | Family | Size / line | Weight | Use |
| --- | --- | --- | --- | --- |
| stamp-xl | display | 44 / 1 | 800 | Level select title, unlock card |
| stamp | display | 36 / 1.1 | 800 | Tab title, one per screen |
| headline | display | 26 / 1 | 800 | Decision card headline |
| section | display | 22 / 1 | 800 | Section headers |
| number | display | 20 / 1 | 800 | Money, stats, status-bar values |
| title | display | 19 / 1.1 | 700 | Card titles |
| button | display | 19 / 1 | 800 | Every button |
| tab | display | 16 / 1 | 600 (chips 700) | Tab bar, jump row chips |
| tape-label | display | 15 / 1.2 | 700 | Tape, tags, traits |
| body | body | 16 / 1.45 | 400 | Letters, briefings |
| body-small | body | 15 / 1.4 | 400 | Card stories, slips |
| note | body | 14 / 1.35 | 400 | Hints, odds, consequences |
| label | body | 12 / 1.3, 0.08em, uppercase | 400 | Labels |

## The frame (every in-game screen) — g19a: `App.tsx`, `StatusBar.tsx`, `frame.css`, `TabBar.tsx`

Top to bottom: status bar 56px, brief strip 34px, scrolling content, tab bar 60px. The Advance Week bar is removed, which gives the content back 64px.

**Status bar:** Menu (icon, 40 × 44, opens the Menu sheet) · Wk · Cash · Hype · Inbox (44 × 44 with a 2px paper border and a tape count badge, hidden at 0) · End week (accent fill, 2px paper border, 19px, rotated -2deg). Chart moves out of the status bar: show it in the brief strip where the brief is about the chart ("best #34"). Stats use `flex: 1; min-width: 0` (Cash `flex: 1.4`) so "$12,000" fits at 375px.

**End week** opens the existing "are you sure?" confirm when actions are unused, now as a Sheet ("End week 3?", Not yet / End it anyway).

**Brief strip:** full-width button, tape background, 3px ink bottom border, display 16px 700 uppercase. Left: the brief plus progress from g23 ("Brief: two Top 10 hits · 1 of 2"). Right: "N actions left ›" across all tabs. Opens the objectives drawer.

**Tab bar:** Band, Studio, Release, Live, Press. Height 60px. Internal ids stay `gigs` and `prFixer`. A tab whose sections are all locked is hidden.

## New shared components

### ResultSlip (new) — fixes "boxes appear above where I'm looking"
Every action that used to add a box to a tab (booked a gig, bought a song, booked a studio, ordered merch, booked an interview, answered a decision) now also shows a slip:

- Position: absolute, 8px from each side, 10px above the tab bar. Tape background, 3px ink border, `shadow-card`.
- Contents: tick icon, a bold verb ("Booked", "Ordered", "Hired") on line 1, one line of detail on line 2, then Undo (when the action can be undone this week) or × to dismiss.
- Stays 5 seconds or until the next action. One at a time. `role="status"`.
- Motion: slides up 16px over 180ms; with reduced motion it just appears.
- The lasting record goes into the tab's **Plan strip** (below), never into a box further down the page.

### Plan strip (new)
Black strip at the top of a tab under the jump row: label "This week's plan", one line per thing booked this week, and a Change button (on-ink style). Replaces "Booked" on Gigs and the yellow "is yours" notes on Studio. Hidden when nothing is booked.

### Section and jump row (new, g25: `Section.tsx`)
- Section header: 44px minimum, display 22px title, one-line summary on the right (`label` style, e.g. "312 left", "1 invite", "Plan a run") and a +/– to fold, 3px ink rule underneath. The whole header is the button, with `aria-expanded`.
- One section open at a time. Opening one folds the others.
- Jump row: shown only when a tab has 2 or more unlocked sections. Chips, equal width, 44px tall, 2px border; the open section's chip is ink. Sticky under the stamp row. Tapping a chip opens that section and scrolls its header to the top.
- A tab with one section (Band on First Steps) has no jump row and its header doesn't fold.
- Order: sections with something waiting for an answer first, then the tab's usual order.

### Sheet (replaces every modal)
Slides up from the bottom over the scrim, max 86% height, tape header with title and Close, body scrolls. Used for: Inbox, Menu, Song catalogue, Hire market, Advance the week?, the objectives drawer. Scrim tap and back gesture close it. Focus moves into it and returns afterwards.

### DecisionCard and Inbox (g22)
- Card: kind tag (black: Scandal, Rival stunt, Licensing offer, Festival invite, Label promo), deadline stamp in `accent-text` ("Answer by week 9", rotated -3deg), headline 26px, story in `body-small` `ink-soft`, then 2 or 3 choice rows. Each choice: display 19px title plus a `note` line describing the effect. The default choice has an "If ignored" tape.
- Inbox: a Sheet titled "Inbox · N waiting" with the cards stacked (next card's edge showing behind at 2deg) and "1 of 2 · swipe for the licensing offer" under it. Swipe or tap the edge to move between cards.
- In a tab (Press › Scandals): a compact row with the headline, "Answer by week 9, or "Deny it" happens" in `accent-text`, and an "Answer ›" box, using `shadow-urgent`. It opens the same card.
- States: waiting, answered (card leaves, ResultSlip confirms), expired (default applied at week end, shown in the week summary).

### UnlockCard (g25)
Over the scrim at the start of a level, one per new system: "New!" tape, a simple stroke drawing (see `06-something-new-card`), the system name as a 44px stamp, one sentence, Got it and Show me (primary), then "1 of 2 new things this level". Rotated -1deg, `shadow-card-lg`. Show me switches tab, opens the section and scrolls to it.

## Screens

### Level select (g20, g25) — `05-level-select`
No status bar or tab bar. Stamp-xl "Pick a level", one line of intro, then a LevelRow per level, Back at the bottom.
- **Won:** card, number box, title, "Won" tape plus "Best: 14 weeks · peaked at #6", Play again.
- **Playable:** card, one-line pitch, primary Play, "New: Press, Merch".
- **Locked:** `paper-dark`, dashed 3px `ink-soft` border, padlock, "Win Talent Show Winners to unlock". Not a button.
- **Coming soon:** as locked, "Coming soon".
- **Debug:** black-on-tape "Debug" stamp top right (rotated 4deg) and a label at the bottom: "Debug: every level with files is playable. Wins here aren't saved."

### Live tab (g25, g29) — `02`, `07`
Stamp "Live" plus "N Live actions left"; jump row Gigs · Merch · Festivals · Tours (only unlocked ones); plan strip; sections. The Gigs venue card is unchanged apart from the type scale and the blurb is optional.
**Merch section** (`07`): stock card (Stock left "312 of 500", a 14px bar, "Sold 188 for $1,504. Selling about 40 a week at this hype."), "New order" title, three range rows as a radio group (tier · item, a funny line in italics, costs/sells on the right; selected row ink), order-size chips 100 / 250 / 500 / 1,000, then the cost line with the write-off warning ("$3,000 up front. The 312 lunchboxes left get written off.") and the Order button. With no stock, the stock card says so and the range rows come first.

### Press tab (g25, g28) — `08`
Stamp "Press"; jump row Scandals · Interviews; Scandals section (compact decision rows); Interviews section: outlet as a 2 × 2 radio grid (name plus "kind · risk"), "Who goes" as member chips with star quality, an odds line in a sunken box ("Likely good. Small chance of a disaster."), and a full-width Book interview. Rival band and the Fixer are later sections and are hidden until unlocked.

### Band tab (g25) — `03`
One section, Lineup, with Hire market on the right of its header. Above it, three stat boxes: Chemistry, Wages, Members. Member cards: role badge, name, wage on the right, quote, a 2-column grid of bars (Skill, Star, Ego, Stamina, Mood; labels 58px wide), traits as tape, Manage. Crew becomes a second section when unlocked.

### Tour planner — `09`
Concept for level 5 only. Not part of g25. Kept to show where the Tours section is going: a vertical run of dates with travel legs between them, a warning leg in `accent-text`, and a tiredness box with a bar per member (red above 80).

## Accessibility checklist for g25
- Everything tappable is at least 44 × 44px; no sideways scrolling at 375px.
- Red text uses `--accent-text`; white on `--accent` only at 19px bold or larger.
- Radio groups use `role="radiogroup"` and `aria-checked`; section headers use `aria-expanded`; the slip uses `role="status"`; sheets are dialogs with a label.
- `prefers-reduced-motion: reduce` removes the slip and sheet slides and the button press shift. Tilts stay (they're static).
