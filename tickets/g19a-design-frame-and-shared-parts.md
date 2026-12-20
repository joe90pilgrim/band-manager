# Ticket: Design foundations 1: the new frame and shared parts

## Summary
- **Status:** Ready once g19 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g19 (both touch `App.tsx` and `TabBar.tsx`), g21 (approved 19 Dec 2026)
- **Feeds:** g19b, then every ticket that changes a screen (g20, g22, g23, g25, g27–g29)
- **From:** g21 design review, 19 Dec 2026

## Target Files
- **Read first, change never:** `design/g21-notes.md` (sections "theme.css: what changes", "The frame", "New shared components"), `design/system/README.md`, `design/system/tokens.json`, `design/system/components.css`, `design/system/components.md`, and the pictures `design/g21/png/01-advance-week-top-bar.png`, `02-live-tab-four-sections.png`, `04-inbox-decision-card.png`.
- `game/src/app/theme.css`: add the new variables (colours, spacing, shadows, sizes) from the notes; `.stamp` uses `--accent-text`; `--tab-h` 60px.
- `game/src/app/frame.css`: remove the Advance Week bar styles; add the brief strip, sheet, result slip and plan strip styles; the type scale classes.
- `game/src/app/StatusBar.tsx`: new layout: Menu icon, Wk, Cash, Hype, End week. Leave room for the inbox button (g22 adds it). Goals and Chart leave the status bar.
- `game/src/components/BriefStrip.tsx` (new): the yellow strip under the status bar. Opens the existing objectives drawer from `components/objectives.tsx`.
- `game/src/components/Sheet.tsx` (new): the one pop-up pattern.
- `game/src/components/ResultSlip.tsx` (new): the result of the last action, above the tab bar.
- `game/src/components/PlanStrip.tsx` (new): "This week's plan" at the top of a tab.
- `game/src/app/App.tsx`: remove the Advance Week bar; End week opens the confirm as a Sheet; Menu opens as a Sheet; render BriefStrip and ResultSlip.
- `game/src/state/store.ts`: `lastResult` for the slip (UI state only: never saved, never read by the sim). Each existing action sets it.
- `game/src/screens/Gigs.tsx` and `gigs.css`: "Booked" becomes a PlanStrip at the top.
- `game/src/screens/Studio.tsx` and `studio.css`: the song catalogue becomes a Sheet; the yellow "is yours" note becomes a ResultSlip; booked sessions go in a PlanStrip.
- `game/src/content/en.json`: End week, brief strip, plan strip and slip wording (verbs: Booked, Bought, Recorded, Hired, Fired, Pitched, Released).
- Tests: `game/src/app/App.test.tsx`, `game/test/ui/` flow spec (advance a week with End week; a booking shows the slip).
- **Do not touch:** `code/**`, `game/src/sim/**`, `game/src/state/types.ts`, `game/src/state/save.ts`, tab names (g25 renames them).

## Scope
**Goal:** Fix the three playtest complaints everywhere at once, so later tickets build on the approved frame instead of each inventing their own.

1. **Advance Week moves into the status bar** as "End week ›" (accent fill, rotated -2deg, 44px tall). It opens the existing "are you sure?" confirm when actions are unused, now as a Sheet.
2. **Goals becomes the brief strip**: goal and progress on the left, actions left across all tabs on the right. Use whatever progress text `objectives.tsx` already gives; g23 improves it.
3. **Every action answers with a ResultSlip** above the tab bar: bold verb, one line of detail, Undo where the action can already be undone this week, otherwise ×. 5 seconds, one at a time, `role="status"`. Nothing new is inserted further up a tab.
4. **Pop-ups become Sheets**: Menu, Advance the week?, Song catalogue, Hire market (if it's a modal today), the objectives drawer.
5. **Reduced motion:** the slip and sheet slide in; with `prefers-reduced-motion: reduce` they just appear.

Sections, the jump row, the inbox and tab renames are not in this ticket (g25, g22).

**Done when:**
- Screens match `design/g21/png/02-live-tab-four-sections.png` for the frame (status bar, brief strip, slip, tab bar) at 375 and 430 px.
- A fixed-seed run of First Steps gives an identical final state (this ticket must change no game numbers).
- UI tests cover: End week advances (with and without the confirm), a gig booking shows the slip and the plan strip, the menu opens as a sheet and closes.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Look at the new frame on your phone (Android): End week in the top bar, the brief strip, a slip after booking a gig.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Anything the design doesn't cover goes to Joe as a "Decision needed". Don't invent new colours, sizes or patterns.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail, key numbers and the first error.
