# Ticket: Design foundations 2: text sizes and spacing on every existing screen

## Summary
- **Status:** Ready once g19a is done
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g19a
- **From:** g21 design review, 19 Dec 2026 (Joe's note: font choices, sizing and spacing are inconsistent)

## Target Files
- **Read first, change never:** `design/g21-notes.md` (sections "theme.css: what changes" and "The type scale"), `design/system/tokens.json`, `design/system/components.md` (Button, Tape, Card, Stamp), and `design/g21/png/03-band-tab-one-section.png` (the member card).
- CSS: `game/src/app/frame.css`, `game/src/screens/band.css`, `studio.css`, `release.css`, `gigs.css`, `newgame.css`, `game/src/components/chart.css`.
- Markup, only where a class name has to change: `game/src/components/MemberCard.tsx`, `VenueCard.tsx`, `SongCard.tsx`, `OfferCard.tsx`, `GigReport.tsx`, `objectives.tsx`, and `game/src/screens/Band.tsx`, `Release.tsx`, `WeekSummary.tsx`, `Briefing.tsx`, `NewGame.tsx`, `Saves.tsx`, `Ending.tsx`.
- Tests: `game/test/ui/` (update selectors only if a class name changed).
- **Do not touch:** `code/**`, `game/src/sim/**`, `game/src/state/**`, `game/src/content/**`, anything g19a built.

## Scope
**Goal:** Every existing screen uses only the approved text sizes, spacing steps and colours. Nothing new is added; nothing moves between tabs.

- **Text:** only the 13 styles in the notes' type scale. Every button 19px; card titles 19px; section headers 22px; labels 12px (nothing smaller anywhere); stat values 20px.
- **Spacing:** only `--space-1` to `--space-8`. Screen padding 16px; 12px between blocks; 12px inside cards.
- **Colour:** no hex values outside `theme.css`. Red text uses `--accent-text`; `--accent` only as a fill.
- **Shadows and borders:** `--shadow-card` on cards, 3px borders on cards and buttons, 2px on stat boxes and bars.
- **Member card:** match `03-band-tab-one-section.png`: wage top right, 2-column stat bars including Mood, labels 58px wide so "Stamina" fits, traits and Manage on one row.
- Before starting, list every font size, colour and spacing value in the target CSS and say which approved value each becomes. Put that table in the session report.

**Done when:**
- A search of the target CSS finds no font size, hex colour or spacing value that isn't a `theme.css` variable (except 0 and 1px hairlines).
- Screens look right at 375 and 430 px with nothing cut off or scrolling sideways (headless screenshots of every tab, the week summary and the briefing).
- A fixed-seed run of First Steps gives an identical final state.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- A quick look at every tab on your phone.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Anything the design doesn't cover goes to Joe as a "Decision needed". Don't invent new colours, sizes or patterns.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail, key numbers and the first error.
