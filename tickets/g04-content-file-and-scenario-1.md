# Ticket: Content file and Scenario 1, "First Steps" (Claude drafts, Joe edits)

## Summary
- **Status:** Ready. Can run in parallel with g01–g03.
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code, with an edit pass by Joe
- **Depends on:** nothing to start. It must match the g02 types before merging.

## Target Files
- `game/src/content/en.json` (new): all player-facing text and names.
- `game/src/content/scenarios/first-steps.json` (new): the `ScenarioDefinition`.
- `game/src/content/tuning.json` (new): every gameplay number in one place.
- `game/src/content/schema.ts` (new): types and a validator.
- `game/test/content.test.ts`
- **Do not touch:** sim code and screens. They read content and never embed text or numbers.

## Scope
**Goal:** every word and number Joe might want to change lives in three files.

**Writing rules:**
- Original names only. No *Rock Manager* names, characters or script text, and no real bands, labels or venues.
- Cynical, funny music-industry satire, in UK English. Keep it PG-13: drink and egos yes, nothing explicit.

**Content to draft:**
- Scenario 1 briefing (about 120 words), patron, win and lose text.
- Name generators for bands and musicians. Musicians come from first-name and nickname lists.
- 3 labels: indie, mid and major, each with a one-line personality.
- 8 venues across the pub and club tiers, plus 1 theatre as a stretch goal.
- 12 licensed songs: title, writer, style, `hookPotential`, fee and seed.
- 30 rival chart acts, each with a style and a base popularity.
- 40 gig review headlines, sorted by score band and flag (`tight`, `sloppy`, `style_clash`, `capped`, `greatNight`).
- 25 gossip events (`mood`, `ego`, `chemistry`).
- 10 gift items.

**Scenario 1 (*First Steps*):**
- Start with $5,000 over 24 weeks, and a 3-person starter band of random, low-skill members.
- Hiring, studio, label, local gigs and chart are unlocked.
- Objective: `CHART_PEAK` Top 20. Secondary: finish with cash of $0 or more.

**`tuning.json`:** wages by skill, studio prices and takes per tier, venue fees and capacities, label offer formulas, chart formula constants, mood rules.

**Done when:**
- `content.test.ts` passes:
  - the validator accepts every file
  - every text key used in code exists
  - no names repeat
  - the banned-word list (original game names) is clean

**Decisions needed from Joe:**
- An edit pass on `en.json`, especially the briefing, the review headlines and the gossip.

## Execution Rules
- Read only the Target Files first, plus `SPEC-gameplay.md` §2 and §4.
- Write content in batches by section. Don't reread whole files to append; edit sections in place.
