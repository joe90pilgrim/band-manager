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
- `game/src/sim/magazines.ts` (new): magazine song reviews.
- `game/src/content/tuning.json`: chart, economy and `magazines` / `songReviews` sections only. `en.json` is read-only here: the `magazines` and `songReviews` text already exists (g04).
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
- **Magazine song reviews** (*Queue Magazine* and *The En-em-y*, content from g04):
  - Each new player single is reviewed by both magazines, `reviewDelayWeeks` after release (tuning).
  - Score each review from the recording's technical score, production score and `hitPotential`, using that magazine's `weights`. Add its `styleBias` for the song's style and take off its `harshness`. The En-em-y also rates "attitude": use band hype and the members' average `starQuality`.
  - Turn the 0–10 score into 1–5 stars with `songReviews.starThresholds`.
  - Pick the review line from `songReviews` for that magazine and rating, by seeded stream `stream(seed, week, 'magazine', id)`.
  - Stars add band hype (`hypePerStar × (stars - 3)`, so one star costs hype) and feed `pressHype` in the unit formula.
  - Reviews appear as events in the week summary and as two lines on the single's row. Text comes from `en.json`, never from code.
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
  - magazine reviews are deterministic for a seed, and every score gives a rating from 1 to 5
  - The En-em-y rates a punk or indie single higher than a pop one of equal quality, and Queue Magazine does the opposite
  - the review lines used all exist in `en.json`

**Decisions needed from Joe:** none. g11 tunes the targets, and an edit pass on the review lines in `en.json` is still Joe's.

## Execution Rules
- Read only the Target Files first.
- Run the seed sweeps in a subagent. Report only the percentages and pass/fail.
