# Rock Manager zine: components

Guidelines for each shared part. The CSS is in `components.css` (class prefix `rm-`; use the game's own class names, keeping the values). The live version with previews is at https://claude.ai/artifact/HAsVdacihWJfRH7r7SpjWH (Joe can open it; Claude Code works from these files).


## StatusBar
The black bar at the top of every in-game screen: menu, week, cash, hype, the inbox and End week.

- **Order is fixed:** Menu icon, Wk, Cash, Hype, Inbox, End week. Chart position moved to the BriefStrip.
- **End week** replaces the old Advance Week bar above the tabs (agreed by Joe, 19 Dec 2026). It still opens the "are you sure?" sheet when actions are unused.
- **Inbox** shows a tape badge with the number of decisions waiting; no badge at zero. It opens the Inbox sheet from any tab.
- Labels are 12px `on-ink-muted`; values use the `number` style. Keep `min-width: 0` on stats so $12,000 still fits at 375px.
- Consumer provides: the numbers, the inbox count and the two handlers.


## BriefStrip
The yellow strip under the StatusBar: the level's goal and progress on the left, actions left this week on the right. Tapping it opens the objectives drawer (the old Goals button).

- Left text comes from the objective's progress line (g23), e.g. "1 of 2 hits", "Christmas week: not there yet".
- Right text counts all actions left across tabs. Each tab's own count sits next to its stamp.
- One line only. If the goal text is too long, shorten the wording in `en.json`, don't wrap.


## TabBar
Five tabs: Band, Studio, Release, Live (was Gigs), Press (was PR & Fixer). 60px tall, ink background, the selected tab in accent.

- Keep the internal hub ids (`gigs`, `prFixer`); only labels change.
- A tab whose sections are all locked is hidden (Press on First Steps), and the others widen to fill.
- Nothing sits between the tab bar and the content: Advance Week has moved to the StatusBar.


## Stamp
The tab or screen title: uppercase display type in `accent-text` inside a 3px ink box, rotated -2deg. One per screen.

- Tab screens use 36px with the tab's actions-left label on the right. Level select and the something-new card use `rm-stamp--xl` (44px).
- `accent-text`, never `accent`: red on paper needs the darker red to be readable.
- Reduced motion doesn't change it; the tilt is static.


## Button
Square, 3px ink border, uppercase 19px display type, at least 44px tall.

- **Primary** (`rm-btn--primary`): accent fill, white text. One per card or sheet: the thing you came to do (Book, Order, Play, Show me).
- **Secondary** (default): card fill. Back, Manage, Undo, Got it.
- **On ink** (`rm-btn--on-ink`): inside the black plan strip.
- **Disabled:** 45% opacity plus a reason next to it ("You need a song to play"). Never a disabled button with no reason.
- Pressed: moves 2px down-right (skipped with reduced motion).


## Tape
Small labels. Five kinds, each with one job:

- **Tape** (`rm-tape`): yellow masking tape for good news and traits: Great fit, Won, Sellout, If ignored.
- **Tag** (`rm-tag`): black, for the kind of decision: Scandal, Rival stunt, Licensing offer, Festival invite.
- **Role** (`rm-role`): outlined red, for a member's instrument.
- **Deadline** (`rm-deadline`): a red rubber stamp for "Answer by week N". Only on decisions.
- Vary the tilt between -3deg and 2deg so a row doesn't look machine-made.
- **The slant rule (Joe, 21 Dec 2026):** Don't slant anything that runs below the fold when the screen first loads. If you can't see the bottom of something, a tilt looks like a mistake. Buttons, tags, stamps and one-line labels can be slanted. Long or variable boxes (letters, week review cards, notes, the win newspaper) stay flat; check with a 375 x 667 phone. Small tape strips on a flat box can keep their own tilt.


## Card
The basic block: card fill, 3px ink border, 4px hard shadow, 12px padding. Inside it: StatBox pairs (`rm-box`) and Bars (`rm-bar`).

- No rounded corners and no blurred shadows, ever.
- `rm-card--urgent` swaps the shadow for `shadow-urgent` (red) on anything waiting for an answer.
- Bars: 10px, ink fill. `rm-bar--warn` turns the fill `accent-text` for danger (tiredness over 80).


## Section
How a tab holds more than one system (g25). Three parts:

1. **Jump row** (`rm-jump`): one chip per unlocked section, sticky under the stamp. Tapping a chip scrolls to that section and opens it. Only shown when a tab has two or more sections.
2. **Plan strip** (`rm-plan`): black, at the top of the tab: what's already booked this week. This is where results live, so you never have to scroll up to find them.
3. **Section header** (`rm-section`): 22px title, a one-line summary on the right ("312 left", "1 invite") and +/– to fold. Only one section is open at a time; the summary means a folded section still tells you something.

- A tab with one section has no jump row and its header doesn't fold.
- Sections hide until their system is unlocked; the unlock card introduces them.
- Order: a section with something waiting for an answer goes first (Scandals above Interviews on Press).


## ChoiceRow
Pick one of a few options: merch ranges, interview outlets, decision choices, studio tiers. A full-width row, 56px or taller, title plus one-line hint. The selected row turns ink.

- Short fixed options (order sizes, who goes) use chips in a row instead.
- On decision cards, the choice that happens if ignored carries an "If ignored" tape.
- Real radio semantics: `role="radiogroup"` and `aria-checked`.


## ResultSlip
The answer to Joe's "things appear above where I'm looking" note. Every action's result appears here, just above the tab bar, whatever tab you're on and wherever you've scrolled.

- Bold verb first ("Booked", "Ordered", "Hired", "Recorded"), then one line of detail.
- Undo when the action can be undone this week; otherwise a × to dismiss.
- Stays for 5 seconds or until the next action; one slip at a time (a new one replaces it).
- `role="status"` so screen readers announce it.
- Slides up 16px on arrival; with reduced motion it just appears.


## Sheet
The one pop-up pattern. Slides up from the bottom over a scrim, with a yellow header holding the title and Close. Replaces every modal: Song catalogue, Advance the week?, Menu, Inbox, Hire market.

- Max 86% of the screen height; its body scrolls, the page behind doesn't.
- Close, tapping the scrim, and the back gesture all close it.
- Focus goes to the header on open and back to the button that opened it on close.
- Slides up on open; with reduced motion it just appears.


## DecisionCard
One card for every "something happened, what do you do?" moment (g22): random events, scandals, rival stunts, licensing offers, festival invites, the label promo.

Parts, top to bottom: kind Tag, Deadline stamp, headline (26px), story (one or two sentences, `body-small`), two or three choices as ChoiceRows, each with a one-line hint at the effect. The default choice carries an "If ignored" tape.

- **In the inbox:** cards stack in a Sheet with the next card's edge showing; "1 of 2 · swipe for …" under the stack.
- **In a tab:** a compact row (headline, deadline line in `accent-text`, "Answer ›") with `rm-card--urgent`, at the top of its tab. It opens the same card.
- Hints describe the feel, not exact numbers, unless the number is a cost.
- After answering: a ResultSlip ("Denied. The Squawk moves on."), and the card leaves the inbox. Resolved decisions show in the week summary.


## UnlockCard
The "something new" card (g25). Shown once per system per campaign when a level brings it in, over a scrim, before the first week.

- A tape "New!", a simple line drawing of the thing (stroke icon, not a picture), the system name as an xl stamp, one sentence in the game's voice, then Got it and Show me.
- **Show me** closes the card, switches to the right tab, opens that section and scrolls to it.
- Several new systems: one card each, "1 of 2 new things this level".
- Never again after Got it or Show me. Not in debug mode unless `?debug=1&intro=1`.


## LevelRow
One level on the level select screen (g20, g25). Four states:

- **Won:** card, "Won" tape, best result (weeks taken, peak chart place), Play again.
- **Playable:** card, one-line pitch, primary Play, "New: …" listing the systems it introduces.
- **Locked:** dashed border on `paper-dark`, padlock, "Win <previous level> to unlock". Not tappable.
- **Coming soon:** same as locked, text "Coming soon".
- **Debug** (`?debug=1`): a black-and-tape "Debug" stamp by the screen title, every level with files playable, and a line saying wins aren't saved.
