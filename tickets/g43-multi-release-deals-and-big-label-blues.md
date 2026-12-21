# Ticket: Deals covering several releases, self-releasing while signed, and big-label blues

## Summary
- **Status:** Ready once g42 is done
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g42

## Target Files
- `game/src/sim/labels.ts`: offers and deals that cover one to three releases; self-releasing while signed; the mood drain.
- `game/src/state/types.ts`: `LabelDeal.releasesAllowed?` and `LabelDeal.releasesUsed?` (optional; a missing value means one release, as now) and `LabelOffer.releases?`.
- `game/src/sim/steps/moodsAndEvents.ts`: apply the weekly mood drain while signed.
- `game/src/state/store.ts`: releasing through the label uses one of the deal's releases; self-releasing is allowed alongside a deal.
- `game/src/screens/Release.tsx`: show "2 of 3 releases used" and both release routes. Keep layout changes minimal (g48 reorders the tab).
- `game/src/screens/WeekSummary.tsx`: the mood drain line.
- `game/src/content/tuning.json`, `schema.ts`, `en.json`.
- `game/tools/bots.ts`: bots use multi-release deals and self-release while signed.
- `game/reports/balance-*.md`: regenerate all three.
- Tests: `game/test/labels.test.ts`, `game/test/band.test.ts`, `game/test/save.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** A label that loves you can offer more, but being on a big label wears the band down.

- **Deals covering several releases:** a label's offer covers one release as now. If its offer score for the band is high enough, it can offer two or three. The thresholds, and how the advance grows with each extra release, are data. Each label release uses one; the deal ends when its releases are used or its weeks run out, whichever comes first.
- **One label at a time:** the band can only be signed to one label at once.
- **Self-releasing while signed:** allowed for any recording the deal doesn't cover, with the self-release terms as now.
- **Big-label blues:** every week the band is signed, every member's mood drops by an amount set by the label's tier (placeholders: indie 0, mid 1, major 2 a week). `purist` members feel it twice as much, and `sellout` members not at all. A week-review line the first week it starts and whenever someone's mood crosses into unhappy because of it.
- Old saves keep their one-release deals.

**Done when:**
- Tests cover: multi-release offers at high scores only, releases used and the deal ending, self-release alongside a deal, a second label refused while signed, the drain by tier and trait, old saves.
- All three balance reports are regenerated with before and after win rates, including Reckless (whose route this touches). Tune only the new numbers, and only enough to keep Balanced on Normal within 10 points of its g42 win rate on each level.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the new week-review lines.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and bot sweeps in a subagent. Report only pass or fail, key numbers and the first error.
