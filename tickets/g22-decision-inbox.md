# Ticket: Decision inbox

## Summary
- **Status:** Ready once g19b is done. Build the card and inbox in the approved g21 look.
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g19, g19b (uses the Sheet and ResultSlip from g19a)
- **Can run alongside:** g23

## Target Files
- **Read first, change never:** `design/g21-notes.md` ("DecisionCard and Inbox"), `design/system/components.md` (DecisionCard, ChoiceRow, Sheet, StatusBar), `design/g21/png/04-inbox-decision-card.png`, and `08-press-tab.png` for the compact in-tab row.
- `game/src/state/types.ts`: a `Decision` type and `GameState.decisions?` (optional, so older saves stay valid).
- `game/src/sim/decisions.ts` (new): creating decisions, answering them, and applying their effects.
- `game/src/sim/steps/mediaAndHype.ts`: answered and expired decisions resolve here, where the label promo resolves today. Do not add a step to `STEP_ORDER`.
- `game/src/sim/labels.ts` and `game/src/state/store.ts`: move the g14 label promo onto the new system.
- `game/src/sim/events.ts`: a `decisionResolved` event.
- `game/src/components/DecisionCard.tsx` and `game/src/components/Inbox.tsx` (new); `game/src/app/StatusBar.tsx`: the inbox button and badge, in the space g19a left between Hype and End week.
- `game/src/screens/WeekSummary.tsx`: show resolved decisions.
- `game/src/content/en.json`, `game/src/content/tuning.json`, `game/src/content/schema.ts`.
- Tests: `game/test/decisions.test.ts` (new), `game/test/labels.test.ts`, `game/test/save.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** One card for every "something happened, what do you do?" moment (spec §4.8). Later levels add decisions as data, not code.

- A decision has: id, kind, the week it arrived, an answer-by week, two or three choices, a default choice, and the text keys.
- Each choice has a list of effects drawn from a small fixed set: cash, band hype, one member's mood, every member's mood, chemistry, and a named flag the level can check later. Effects may be certain or seeded chances ("60%: hype +8, otherwise hype -4"), drawn with `streamFor`.
- Decision templates (kind, choices, effects, numbers) live in `tuning.json` or a level's `tuningOverrides`; their words live in `en.json` or the level's text file. Validate both in `schema.ts`.
- A decision ignored until its deadline takes its default choice when that week ends.
- The label promo becomes the first decision kind: same stunts, same numbers, accept as default.

- **Look:** the inbox is a Sheet with the cards stacked; each card has the kind tag, the "Answer by week N" stamp, headline, story, two or three choices with a one-line hint, and an "If ignored" tape on the default. Answering shows a ResultSlip.

**Done when:**
- A fixed-seed run of First Steps gives an identical final state before and after (the label promo behaves exactly as before).
- Tests cover: default on expiry, each effect kind, seeded chances repeat with the same seed, an old save with a pending `promo` still works.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
