# Ticket: Talent Show: merch

## Summary
- **Status:** Ready once g25 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g25, g26
- **Can run alongside:** g27, g28
- **Level:** 2, Talent Show Winners

## Target Files
- `game/src/sim/merch.ts` (new): ordering stock and selling it.
- `game/src/state/types.ts`: `merch?` (optional): the range on order, stock left, units sold.
- `game/src/state/store.ts`: the `orderMerch` action (uses a Live action, pays up front).
- `game/src/sim/steps/runGigs.ts` and `game/src/sim/gigs.ts`: with merch unlocked, gig merch comes out of stock instead of the flat `merchPerHead`; no stock means no merch income.
- `game/src/sim/steps/salesAndChart.ts`: a little stock also sells each week from hype alone (the online shop).
- `game/src/screens/Gigs.tsx` (the Live tab): the Merch section, as designed in g21.
- **Read first, change never:** `design/g21-notes.md` ("Merch section"), `design/system/components.md` (Section, ChoiceRow, Card), `design/g21/png/07-merch-panel.png`.
- `game/src/screens/WeekSummary.tsx`: units sold and money made.
- `game/src/content/tuning.json`, `schema.ts`, `en.json`.
- `game/src/content/scenarios/talent-show.json`: unlock `merch`.
- `game/tools/bots.ts`: a bot move for ordering merch.
- Tests: `game/test/merch.test.ts` (new), `game/test/gigs.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** One decision with a real risk: how much tat to order before the fame runs out.

- Three ranges, each with a cost per unit, a sale price, and a funny product line: cheap tat (e.g. the lunchbox), standard (T-shirts), premium (the "limited edition" box set).
- Order sizes in fixed steps (e.g. 100, 250, 500, 1,000), paid up front. One order at a time; a new order replaces what's left, and leftover stock is written off.
- Gig sales per head and weekly online sales both depend on hype, so stock bought late in a fading level doesn't sell.
- First Steps keeps its current flat merch income (merch stays locked there).

- **Look:** a stock card (stock left, a bar, sold and money made, rough weekly sales), then three ranges as choice rows with their funny line, order-size chips, the up-front cost with the write-off warning, and Order. Ordering shows a ResultSlip.

**Done when:**
- Tests cover: no stock means no merch income, stock runs out, write-off on reorder, First Steps identical with a fixed seed.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the product names and lines.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
