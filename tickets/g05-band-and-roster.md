# Ticket: Band tab: hire, fire, rest, train, gifts and mood

## Summary
- **Status:** Ready once g03 and g04 are done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g01–g04

## Target Files
- `game/src/sim/steps/moods.ts` (fill in the stub)
- `game/src/sim/band.ts` (new): hire pool generation, and the hire, fire, rest, train and gift actions.
- `game/src/screens/Band.tsx` and `game/src/components/MemberCard.tsx` (new)
- `game/src/content/tuning.json`: band section only.
- `game/test/band.test.ts`, `game/test/ui/band.spec.ts`
- **Do not touch:** `code/src/gen/traits.mts`, which is read-only. Reuse its trait names and effects, and don't redefine them.

## Scope
**Goal:** `SPEC-gameplay.md` §4.1 for one band.

- **Members:** `skill`, `starQuality`, `ego`, `stamina`, `mood`, `weeklyWage`, `primaryStyle`, `traits`, `favoriteGift`.
  - Music traits use the existing ids from `traits.mts` (`reliable`, `unpredictable`, `betterLive`, `betterStudio`). Map the spec's names to these.
  - Add `party_animal`, `perfectionist`, `sellout` and `purist` as game-only traits.
- **Hire market:** 6 candidates are re-rolled every 4 weeks. Wage scales with skill and ego. A band has at most 5 members (one per role) and at least 3.
- **Actions:** hire, fire (pay a one-week severance), rest week (+mood, +stamina, no gigs or studio for that member), training (+1 to +3 skill and −mood, costs cash), gift (the right gift gives a big mood boost, a wrong one a small boost, and alcohol gives +mood now but −reliability next gig).
- **Weekly mood:**
  - Mood rises with paid wages, good reviews and chart climbs.
  - Mood falls with bad reviews, overwork and ego clashes (two members both above 70 ego).
  - Below 25: a chance of a missed rehearsal, which costs an extra Studio action, and a chance of quitting.
- **Effects on music:**
  - Mood feeds the music system as a form modifier (a skill offset of up to ±8).
  - Chemistry is the average mood minus clashes, and goes to `band.chemistry`.
- **Band tab UI:** the lineup as zine member cards (role stamp, meters, trait chips), the hire market sheet, and an action sheet per member.

**Done when:**
- Tests cover:
  - the wage and mood maths
  - a quit happens only below 25 mood
  - a member's skill and mood reach the music `Member` correctly
- The Playwright flow passes: hire, gift and fire on a 390 px screen.

**Decisions needed from Joe:** none. Tune in g11.

## Execution Rules
- Read only the Target Files first, plus `code/src/gen/traits.mts` and `code/src/gen/types.mts` (types only).
- Run tests in a subagent and report pass/fail.
