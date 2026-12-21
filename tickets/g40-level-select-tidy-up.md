# Ticket: Level select tidy-up and Sibling Squabbles

## Summary
- **Status:** Ready now
- **Ceiling:** Sonnet · Low
- **Worker:** Claude Code
- **Depends on:** nothing
- **Can run alongside:** g38, g39

## Target Files
- `game/src/screens/LevelSelect.tsx` and `levelselect.css`.
- `game/src/content/scenarios/index.ts`: add entries for levels 4 and 5 with no files (title only).
- `game/src/content/scenarios/siblings.en.json`: the new title and level select description.
- `game/src/content/en.json`: level select text, the names of each system for the NEW tags, and titles for levels 4 and 5.
- Tests: `game/test/screens/` (level select).
- **Do not touch:** `code/**`, `game/src/sim/**`, the siblings level's numbers.

## Scope
**Goal:** Every level card is complete and tells you what's new.

- **Rename level 3** from "Two Sisters, One Van" to **Sibling Squabbles**, everywhere it appears (level select, briefing banner, save slots). Its id stays `siblings`.
- **Description:** give it a one or two line description in the style of the others (draft: "Two sisters, one van and a lot of history. Land a Top 10 hit and a festival slot before they stop speaking for good.").
- **NEW tags:** work them out from each level's unlocks compared with the level before, rather than writing them by hand, so they can't be forgotten. Level 3 shows "NEW: EVENTS, FEUD, RIVAL, FESTIVALS". First Steps shows none.
- **Levels 4 and 5:** show their real names, **Christmas Number 1** and **Final World Tour**, with "Coming soon" as the description and "NEW: ???" as the tag. No more "[LEVEL 4 TITLE]".

**Done when:**
- All five level cards look complete.
- A test checks that every playable level has a title, a description and the right NEW tags.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the Sibling Squabbles description.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail and the first error.
