# Ticket: Siblings: the level and its words

## Summary
- **Status:** Ready once g32 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g32
- **Level:** 3, Siblings

## Target Files
- `game/src/content/scenarios/siblings.json` (new): the level.
- `game/src/content/scenarios/siblings.en.json` (new): all its words.
- `game/src/content/scenarios/index.ts`: add it as level 3.
- `game/src/sim/band.ts` (`startBand` only) and `game/src/content/schema.ts`: a new optional `startingRoster.fixedMembers`, so a level can fix a starting member's name key, traits and skill. Members not listed are generated as now.
- Tests: `game/test/content.test.ts`, `game/test/band.test.ts` (fixed members are built as listed; a level without them is unchanged).
- **Do not touch:** `code/**`, the rest of `game/src/sim/**`, `game/src/content/en.json`, `game/src/content/tuning.json`.

## Scope
**Goal:** A playable level 3 using today's systems plus the events deck. The feud meter, the rival band and festivals arrive in g34 to g36 and are switched on in this file as they land.

**The setup:** a genuinely good rock/indie band built around two siblings. The older one writes the songs and thinks they are the band; the younger one fronts it and knows the crowd came for them. They've been barely speaking since a family wedding. A small indie label has given you one summer to turn them into a proper act before they kill each other.

- **Patron:** the indie label's founder (invented).
- **Starting roster:** four or five members, decent skill (40–60). The two siblings are `start-0` (vocals, the younger) and `start-1` (guitar, the older), fixed through `fixedMembers` with their own names and traits. They are not locked: they can walk out, which is the whole risk. Pick fitting traits from `band.gameTraits` and the g17 personality list (e.g. the older one `purist` and studio-minded, the younger one a live performer and unpredictable).
- **Starting cash and hype:** modest cash, low-to-middling hype (placeholders; g37 tunes them).
- **Length:** placeholder 20 weeks.
- **Objectives:** `ALL_OF` a Top 10 single (`CHART_PEAK` 10) and `BAND_INTACT` with both siblings. g36 adds a festival slot to the `ALL_OF`.
- **Unlocks:** everything Talent Show has, plus `events`. g34 to g36 add `feud`, `rival` and `festivals`.
- **Venues:** a list for a credible indie band: student union, arts centre, a converted chapel, a record shop in-store, a bigger club circuit, the existing theatre tier.
- **Words to draft:** title, patron line, briefing, win text, a loss text for each way to lose (on time, bankrupt, band split, and "a sibling left": that one can name the rival band they went off to form), member bios and quotes matching the g17 style, venue blurbs, 10–12 level gossip lines, and 4 level-only events for the deck (sibling-flavoured: a borrowed jumper, the mum phoning the manager, the old school band reunion, a songwriting credit row).

Avoid echoing any real sibling band: no Manchester accent jokes, no real song titles, no lookalike names.

**Done when:**
- A fixed-seed run of First Steps and of Talent Show gives an identical final state before and after.
- The level can be chosen in debug mode and played to the end.
- Content validation passes and every text key resolves.
- The draft words are listed at the end of the session report for Joe's edit pass.

**Decisions needed from Joe:**
- Edit pass on all the writing.
- The band's name and the two siblings' names.

## Execution Rules
- Read only the Target Files first, plus `game/src/content/scenarios/talent-show.json` and its text file as the pattern. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail and the first error.
