# Ticket: Talent Show: locked member and fame drain

## Summary
- **Status:** Ready once g26 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g26 (and g19b for the member card look)
- **Can run alongside:** g28, g29
- **Level:** 2, Talent Show Winners

## Target Files
- `game/src/state/types.ts`: `BandMember.locked?` (optional, a missing key means no).
- `game/src/state/store.ts`: firing a locked member is refused; `newGame` builds the scenario's `lockedMembers`.
- `game/src/sim/band.ts`: a locked member never walks out. When their mood is low they sulk instead (a mood and chemistry penalty, with its own gossip line).
- `game/src/sim/steps/mediaAndHype.ts`: the fame drain (below).
- `game/src/components/MemberCard.tsx` and `game/src/screens/Band.tsx`: a "Can't be fired" badge (a tape label, as in `design/system/components.md` › Tape), and the Fire button replaced by a short explanation in the `note` text style.
- **Read first, change never:** `design/system/components.md` (Tape, Card) and `design/g21/png/03-band-tab-one-section.png` for the member card.
- `game/src/content/tuning.json` and `schema.ts`: `week.hypeDrainRampFromWeek` and `week.hypeDrainRampPerWeek` (both off by default).
- `game/src/content/scenarios/talent-show.json` and `.en.json`: switch both on, mark the winner as locked, add the sulk lines.
- Tests: `game/test/band.test.ts`, `game/test/sim.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** The two twists that make Talent Show feel different: you're stuck with the winner, and the fame runs out.

- **Locked member:** can't be fired, never quits, still has moods, wages and traits. Their sulks are the cost.
- **Fame drain:** from week `hypeDrainRampFromWeek`, hype decay rises by `hypeDrainRampPerWeek` each week, on top of the normal decay. Gigs, releases and promo still add hype as normal, so the player is racing the drain rather than stopped by it.
- The week summary shows the drain once, the first week it starts ("The nation is starting to forget...").
- First Steps is unchanged (both settings off, no locked members).

**Done when:**
- Tests cover: fire refused, no walkout, sulk at low mood, drain starts and grows on time, First Steps identical with a fixed seed.
- `npm test` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the sulk and drain lines.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
