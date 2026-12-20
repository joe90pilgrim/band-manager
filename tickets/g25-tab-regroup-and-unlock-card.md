# Ticket: Tab regroup, sections and the "something new" card

## Summary
- **Status:** Ready once g20 and g22 are done (g21 approved 19 Dec 2026)
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** g19, g19b, g20, g21 (approved), g22

## Target Files
- **Read first, change never:** `design/g21-notes.md` ("Section and jump row", "UnlockCard", "Live tab", "Band tab"), `design/system/components.md` (Section, TabBar, UnlockCard), and `design/g21/png/02-live-tab-four-sections.png`, `03-band-tab-one-section.png`, `06-something-new-card.png`. The frame, sheet, slip and type scale are already done (g19a, g19b); level select and the decision card were built in the new look (g20, g22).
- `game/src/app/TabBar.tsx`, `game/src/app/frame.css`, `game/src/app/theme.css`.
- `game/src/screens/Gigs.tsx` and `gigs.css`: becomes the Live tab, with sections.
- `game/src/screens/PrFixer.tsx`: becomes the Press tab shell, with sections (content comes in g28).
- `game/src/components/Section.tsx` (new): a section that hides itself unless its system is unlocked.
- `game/src/components/UnlockCard.tsx` (new): the "something new" card.
- `game/src/app/App.tsx`: show the unlock card at the start of a level for any system the player hasn't been introduced to (from `campaign.ts`).
- `game/src/content/en.json`: tab names and unlock card text.
- Tests: `game/test/ui/` flow spec, `game/test/screens/`.
- **Do not touch:** `code/**`, `game/src/sim/**`, `game/src/state/types.ts`.

## Scope
**Goal:** The five tabs from the spec (§6), with sections that appear as levels unlock them.

- Keep the internal hub ids (`gigs`, `prFixer`) so saves and action counts don't change. Only labels, screens and file names that the player sees change.
- **Sections:** a header with a one-line summary and +/– to fold; one section open at a time; a jump row of chips (sticky under the stamp) only when a tab has two or more unlocked sections; sections waiting for an answer go first.
- A tab whose every section is locked is hidden, as PR & Fixer is today.
- The unlock card shows once per system per campaign, never again after "Got it", and not at all in debug mode unless `?debug=1&intro=1`.
- First Steps shows exactly the same four tabs and content as today, renamed where agreed.

**Done when:**
- Screens match the approved g21 designs at 375 and 430 px.
- UI tests cover: hidden section, unlock card shown once, Press tab hidden on First Steps.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Look at the regrouped tabs and the unlock card on a phone.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail, key numbers and the first error.
