# Ticket: Talent Show: the level and its words

## Summary
- **Status:** Ready once g19 and g23 are done
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g19, g23
- **Level:** 2, Talent Show Winners

## Target Files
- `game/src/content/scenarios/talent-show.json` (new): the level.
- `game/src/content/scenarios/talent-show.en.json` (new): all its words.
- `game/src/content/scenarios/index.ts`: add it as level 2.
- Tests: `game/test/content.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/**`, `game/src/content/en.json`.

## Scope
**Goal:** A playable level 2 using today's systems. The new mechanics (locked member, fame drain, Press, merch) arrive in g27 to g29 and are switched on in this file as they land.

**The setup:** a band manufactured by a TV talent show. They won on Saturday night, the producer hands them to you, and the nation will forget them by spring. Loads of hype, almost no skill.

- **Patron:** the show's producer (invented show and invented producer; nothing that echoes a real show's name or format).
- **Starting roster:** four pop members, low skill (10–30), high star quality. One is the show's winner and will become a locked member in g27.
- **Starting cash and hype:** more cash than First Steps, hype starting high (placeholder 70). g30 tunes them.
- **Length:** placeholder 16 weeks.
- **Objective:** `CHART_HITS`, two Top 10 singles. Secondary: stay solvent.
- **Unlocks:** First Steps' systems now; `press` and `merch` are added by g28 and g29.
- **Venues:** a list fitting a TV act: shopping centre signing stage, holiday camp ballroom, regional theatre, school-disco circuit, seaside pier, plus the existing theatre and arena tiers. New venues get numbers and a blurb each.
- **Words to draft:** title, patron line, briefing, win and three loss texts, the band members' bios and quotes (matching the g17 style), venue blurbs, and 10–12 gossip lines in the satirical tone of First Steps.

**Done when:**
- The level can be chosen in debug mode and played to the end with today's systems.
- Content validation passes and every text key resolves.
- The draft words are listed at the end of the session report for Joe's edit pass.

**Decisions needed from Joe:**
- Edit pass on all the writing.
- The names of the show and the band.

## Execution Rules
- Read only the Target Files first, plus `game/src/content/scenarios/first-steps.json` and its text file as the pattern. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail and the first error.
