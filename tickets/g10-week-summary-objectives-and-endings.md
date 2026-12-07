# Ticket: Advance Week button, week summary, objectives drawer, briefing and win/lose screens

## Summary
- **Status:** Ready once g03 and g04 are done. It gets richer as g05–g09 land.
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g03 (events), g04 (text)

## Target Files
- `game/src/screens/Briefing.tsx`, `WeekSummary.tsx`, `Ending.tsx`, `Saves.tsx` (new)
- `game/src/app/StatusBar.tsx`: objective drawer.
- `game/src/app/App.tsx`: routing between title, briefing, game, summary and ending.
- `game/test/ui/flow.spec.ts`
- **Do not touch:** sim rules. This ticket only displays the summary events.

## Scope
**Goal:** the frame of a run, from title to ending. `SPEC-gameplay.md` §6.

- **Title:** Continue (autosave), New game (Scenario 1), Load (3 slots), and Save to slot from a menu.
- **Briefing:** the patron's letter from the content file, with objectives and a start button.
- **Advance Week:**
  - a large stamped button, with a confirmation if actions are unused
  - plays the summary as a stack of zine cards, one card per event group: gig review, chart move, money, mood and gossip, objective progress
  - swipe or tap to go to the next card
- **Objective drawer:** the target, current best chart position and weeks left, with a progress bar.
- **Endings:** a win or loss card with the cause, stats and Retry / Back to title.
- **Accessibility:** reduced motion turns the card stack into a list. Everything works one-handed at 375 px.

**Done when:**
- A Playwright flow runs on a seeded scripted run:
  - new game → briefing → 3 weeks of actions → summaries → save to slot 2 → reload → continue → force a loss → ending screen
- No console errors in that run.
- Screenshots of each screen are saved.

**Decisions needed from Joe:**
- Approve the summary card screenshots.

## Execution Rules
- Read only the Target Files first, plus `game/src/sim/events.ts`.
- Run Playwright in a subagent. Report pass/fail and screenshot paths.
