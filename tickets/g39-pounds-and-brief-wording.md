# Ticket: Pounds, whole numbers and tidier brief wording

## Summary
- **Status:** Ready now
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** nothing
- **Can run alongside:** g38, g40

## Target Files
- `game/src/components/MemberCard.tsx`: `money()` (the one place money is formatted).
- `game/src/content/en.json` and `game/src/content/scenarios/*.en.json`: every "$" in player-facing text; objective wording.
- `game/src/components/objectives.tsx`: how `ALL_OF` joins its parts.
- `game/src/components/BriefStrip.tsx`: what the strip shows when the brief is long.
- Tests: `game/test/screens/` (money and brief), `game/test/content.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/**`, `game/src/content/tuning.json`.

## Scope
**Goal:** Fix the small things from the playtest that make the game look unfinished.

- **Pounds:** every amount shows as £, with no conversion (`$910` becomes `£910`).
- **Whole pounds:** amounts show rounded down to the pound, with thousands separators (`£4,317`, never `£4,317.5`). Display only: the sim keeps its exact values, so balance doesn't move.
- **Add a content test** that fails if "$" appears in any player-facing text.
- **Objective wording:** objective labels are written in lower case after their first word, so `ALL_OF` reads as a sentence: "Get a single into the Top 10, keep the band together and play a festival (opening slot or better)". Commas between parts and "and" before the last. Check every level's briefing, brief strip and drawer.
- **The brief strip:** when the brief won't fit, show the first unfinished objective's short form plus "+2 more" instead of cutting text off mid-word ("TOP 10 AN…").
- Proper nouns and chart terms keep their capitals (Top 10, Top 20).

**Done when:**
- No "$" anywhere in the game's text, and no amount shows pence.
- Each level's brief reads as one sentence, and the strip never cuts a word.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail and the first error.
