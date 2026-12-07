# Ticket: Top 40 chart, sales and cashflow

## Summary
- **Status:** Ready once g07 and g08 are done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g07 (releases) and g08 (gig momentum)

## Target Files
- `game/src/sim/chart.ts` (new), `game/src/sim/steps/sales.ts` (fill in the stub)
- `game/src/screens/Release.tsx`: add the chart section only.
- `game/src/components/ChartTable.tsx` (new)
- `game/src/content/tuning.json`: chart and economy section only.
- `game/test/chart.test.ts`
- **Do not touch:** label signing logic (g07) and gig logic (g08), except to read their outputs.

## Scope
**Goal:** `SPEC-gameplay.md` §4.6 for singles.

- **Rival acts:**
  - 30 rival acts from content. Each week, some of them release singles on seeded schedules.
  - Rival weekly units follow the same formula, from base popularity and decay.
- **Player single weekly units:** `baseAppeal × labelMarketing × (pressHype + radioAirplay + gigMomentum) × decayCurve`.
  - `baseAppeal` comes from `hitPotential`. `pressHype` is band hype; there's no press system in the slice.
  - `radioAirplay` grows with the chart position from last week.
  - `gigMomentum` comes from the last 3 gig reviews.
  - Decay over 6–10 weeks.
- **Chart:** top 40 by units each week, with arrows (▲▼ new, re-entry) and peak position tracking.
- **Money:**
  - Revenue = units × price × `royaltyRate` (after the advance is recouped).
  - Weekly wages, studio and gig costs are already deducted by the steps.
  - Cash history is kept for the summary.
- **Chart table:**
  - zine-style list with 40 rows
  - the player's entry highlighted and stamped
  - a play button on the player's row
  - the table renders fast on phones; no sticky cells

**Done when:**
- Tests cover:
  - the chart is deterministic
  - a strong release (`hitPotential` 80, mid label, hype 50) peaks in the Top 20 in over 60% of 200 seeds
  - a weak release (30, no label, hype 10) almost never charts
  - money adds up week by week, including recouping

**Decisions needed from Joe:** none. g11 tunes the targets.

## Execution Rules
- Read only the Target Files first.
- Run the seed sweeps in a subagent. Report only the percentages and pass/fail.
