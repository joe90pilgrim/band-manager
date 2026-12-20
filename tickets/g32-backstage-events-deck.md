# Ticket: Backstage events deck

## Summary
- **Status:** Ready now
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g22 (decision inbox), g24 (bots answer decisions)
- **Can run alongside:** g31
- **Level:** shared, first switched on in level 3

## Target Files
- `game/src/sim/eventsDeck.ts` (new): picks at most one backstage event a week and turns it into a decision.
- `game/src/sim/decisions.ts`: read only, to build on `createDecision` and the existing effect kinds. Add an effect kind only if an event truly can't be done without it, and say so.
- `game/src/sim/steps/moodsAndEvents.ts`: draw from the deck after gossip, using `streamFor`.
- `game/src/state/types.ts`: `eventsSeen?` (optional): event id to the last week it fired.
- `game/src/content/tuning.json`, `game/src/content/schema.ts`: `eventsDeck` (weekly chance, cooldown, the events and their conditions) and the decision templates for each event.
- `game/src/content/en.json`: the events' words.
- `game/src/content/scenarios/*.json`: read only. Levels switch the deck on with the `events` unlock and may add their own events in `tuningOverrides.eventsDeck.extra`.
- Tests: `game/test/eventsDeck.test.ts` (new).
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`, the First Steps and Talent Show level files (the deck stays off there, so their balance doesn't move).

## Scope
**Goal:** Random encounters with a choice attached, shared by every level from 3 onwards, built on the inbox rather than as a new system (spec §4.8).

- Each week, with the deck switched on, there's a seeded chance (placeholder 30%) of one event. Only events whose conditions are met can be drawn, weighted by `weight`. An event can't come back within its cooldown.
- Conditions are data, from a small fixed set: a trait in the band (`party_animal`, `purist`, `unpredictable` and so on), a member's mood below or above a number, hype above or below a number, cash above or below a number, a week range, a decision flag set or not set, and "a gig was played last week".
- Each event is a decision with two or three choices, using the existing effect kinds (cash, hype, one member's mood, everyone's mood, chemistry, flag, chance). Events naming one member pick them from those who meet the condition.
- Draft 14 shared events in the satirical tone of First Steps. A rough mix: the van breaks down before a gig, a member is offered a solo deal, a fan wants a song named after them, the drummer's side project, a celebrity chef wants a jingle, a lost passport, a dodgy promoter, a charity single invite, a reality TV offer, a guitar "borrowed" from a museum. No real people, bands or brands.

**Done when:**
- Tests cover: no event when switched off, conditions respected, cooldown respected, the same seed draws the same events, level extras added to the shared deck.
- A fixed-seed run of First Steps and of Talent Show gives an identical final state before and after.
- `npm test` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the events' words.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
