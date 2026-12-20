# Ticket: Claude Design: campaign screens and new UI patterns

## Summary
- **Status:** Done. Approved by Joe on 19 Dec 2026. Output: `design/g21-notes.md`, `design/g21/`, `design/system/`
- **Ceiling:** n/a
- **Worker:** Claude Design (Joe runs it, not Claude Code)
- **Depends on:** nothing
- **Can run alongside:** g19 and g20
- **Feeds:** g25 (tabs and unlock card), g22 (decision card), g28 (Press tab), g29 (merch); the tour planner is a concept for level 5

## What to give Claude Design
- Screenshots of the current game at 390 px wide: title, briefing, each tab, a gig report and the week summary (Joe to capture).
- `game/src/app/theme.css` (colours, type, spacing) and `game/src/app/frame.css`.
- This brief.

## Brief
Rock Manager is a phone-first management game with a zine and gig-poster look. The look is set; this work extends it to new screens without changing it. Portrait, 375 to 430 px, tap targets at least 44 px, no sideways scrolling, and a reduced-motion version of anything that moves.

Design these:

1. **Tab bar, regrouped.** Still five tabs: Band, Studio, Release, Live (was Gigs), Press (was PR & Fixer). Inside each tab, sections that appear as levels unlock them: Band gets Crew; Release gets Licensing offers; Live gets Merch, Festivals and Tours; Press gets Interviews, Scandals, Rival band and the Fixer. Show how a tab with one section and a tab with four both look tidy.
2. **Decision card and inbox.** One card used for random events, scandals, rival stunts, licensing offers and festival invites. It has a headline, a short story, two or three choices, a deadline ("Answer by week 9") and which choice happens if ignored. The inbox is a badge visible from every tab that opens a stack of cards.
3. **Level select.** Five levels in order: playable, locked ("Win First Steps to unlock"), coming soon, and won (with best result). Include the small "Debug" stamp state.
4. **"Something new" card.** Shown once when a level brings in a new system (e.g. "New: Merch"). A one-line explanation and a "Show me" button that jumps to it.
5. **Merch panel.** Choose a range (three options, each with a funny product line) and an order size; show stock left and what's been sold.
6. **Press tab.** An interview booking card and how a scandal appears there.
7. **Tour planner (concept only).** A run of dates across several weeks, travel between them, and a tiredness warning. This one is exploratory: level 5 is a long way off.

## What to hand back
- The designs, plus short notes for each screen: components used, states, and anything new for `theme.css`.
- Save the notes as `design/g21-notes.md` and any exported images in `design/g21/`.

## Decisions needed from Joe
- Approve the designs before g25 starts. Anything that looks off goes back to Claude Design, not to Claude Code.
