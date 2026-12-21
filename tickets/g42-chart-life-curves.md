# Ticket: Chart life curves

## Summary
- **Status:** Ready once g41 is done (so the balance re-run measures one change at a time)
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g41

## Target Files
- `game/src/sim/chart.ts`: `decayCurve` is replaced by a life curve for both the band's and rivals' singles; buzz goes stale with age.
- `game/src/sim/release.ts`: no fixed sale window; a single ends when its sales tail off.
- `game/src/sim/steps/salesAndChart.ts`: record each single's weekly sales; work out its chart move.
- `game/src/state/types.ts`: `Release.curve?` (which shape) and `Release.salesByWeek?` (weekly units), both optional.
- `game/src/screens/WeekSummary.tsx`: chart move lines ("Up 4 to #6", "Down 2 to #11", "New entry at #18", "Dropped out").
- `game/src/content/tuning.json`, `schema.ts`, `en.json`.
- `game/tools/bots.ts`, `game/tools/balance.ts`: only if the bots relied on the fixed window.
- `game/reports/balance-*.md`: regenerate all three.
- Tests: `game/test/chart.test.ts`, `game/test/state.test.ts`, `game/test/save.test.ts`.
- **Do not touch:** `code/**`, labels and deals (g43).

## Scope
**Goal:** Singles build up, peak and tail off, like real ones, and the chart feels alive.

**How it works now:** every single starts at its strongest and loses 15% a week (`decayPerWeek` 0.85). For the band's singles that's hidden by buzz (hype, airplay, gig momentum, promotion), which usually rises, so sales feel flat. Then the single vanishes after a fixed number of weeks. Rivals always go in at their highest and slide.

- **Curve shapes** in `tuning.json` under `chart.curves`: a list of weekly multipliers for each shape, then a `tailPerWeek` multiplier applied each week after the list ends. Three shapes to start:
  - **grower:** climbs for three or four weeks, peaks, then falls (a new act with little hype);
  - **bigLaunch:** near its peak in week 1, falls faster (lots of hype or a big label behind it);
  - **sleeper:** climbs slowly and hangs on (rare).

  Use only `+ - * /` and lookups, no powers, so results are exact on every device (same rule as the music generators).
- **Which shape:** chosen once, at release, from hype and label marketing, with a seeded small chance of a sleeper. The thresholds are data.
- **Buzz goes stale:** hype, airplay and gig momentum count for less as the single gets older (a per-week factor, multiplied in), so a popular band can't keep one single big forever.
- **No fixed window:** a single stays on sale until its weekly sales fall below `chart.endBelowUnits`, with a safety cap of `chart.maxWeeksOnSale`. Labels' `singleLifeWeeks` and the self-release life stop deciding when a single ends. Deals still last their weeks.
- **Rivals** use the same shapes (chosen from their popularity and quality, seeded), so some climb past you. Their life length comes from the curve, not `rivalLifeMin` and `rivalLifeMax`.
- **Record weekly sales** per single (for the graph in g48) and work out each week's chart move for the week review.
- **Old saves:** singles already out keep their old `lastWeek` and the old decay, so nothing in a saved game jumps.

**Done when:**
- Tests cover: each shape's weekly multipliers, shape choice repeating with the same seed, a single ending on the tail threshold, the safety cap, stale buzz, rivals climbing, an old save's single finishing as before.
- A short table in the session report shows a typical single's weekly sales before and after for each shape.
- All three balance reports are regenerated with before and after win rates listed. Tune only `chart.*` numbers, and only enough to keep Balanced on Normal within 10 points of its current win rate on each level. Everything else is for the end-of-project balance pass.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Play a level and say whether singles now feel like they rise and fall.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and bot sweeps in a subagent. Report only pass or fail, key numbers and the first error.
