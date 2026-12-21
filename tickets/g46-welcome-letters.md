# Ticket: Welcome letters

## Summary
- **Status:** Done (edit pass on the letter text still needed)
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g45 (the flows these letters explain need to be final)

## Target Files
- `game/src/state/types.ts`: an inbox letter (no choices), stored as `GameState.letters?` (optional) with read or unread.
- `game/src/components/Inbox.tsx` and a new `game/src/components/LetterCard.tsx`: letters sit in the inbox alongside decisions, with a "Show me" button for each feature that jumps to it (reuse the unlock card's jump).
- `game/src/state/store.ts`: `newGame` adds the level's welcome letter in week 1.
- `game/src/content/scenarios/*.en.json`: one letter per level.
- `game/src/content/schema.ts`: validate letters.
- Tests: `game/test/screens/` (inbox), `game/test/content.test.ts`.
- **Do not touch:** `code/**`, sim maths, the unlock cards (they stay as they are).

## Scope
**Goal:** Every level explains its new features in the game's own voice, so nobody is left guessing.

- One letter per level, from that level's patron, waiting in the inbox in week 1 with the inbox badge showing.
- Each letter has two parts: an in-character opening (a few lines), then a plain **What's new** section with one short how-to for each new feature and a "Show me" button.
- **First Steps** gets a short how-to-play letter from Derek: actions and weeks, recording, releasing, gigs, the brief, and ending the week.
- **Talent Show:** Press and merch. **Sibling Squabbles:** from **Maureen Murphy**, the sisters' mum (approved by Joe in g38, 21 Dec 2026; see `design/g38/png/19-inbox-welcome-letter.png` for a sample opening). Covers events, the feud meter and peace talks, the rival band, festivals.
- The How-to part is written in plain, short sentences, the same as Joe's other UI text. No jargon.
- The unlock cards stay as they are; the letters sit alongside them.
- Plain card look for now; g48 applies the design.

**Done when:**
- Each level starts with its letter unread, and "Show me" opens the right place.
- A test checks every level has a letter and every "Show me" points somewhere real.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on all four letters.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail and the first error.
