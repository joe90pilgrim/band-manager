# Ticket: Talent Show: the Press tab (interviews and small scandals)

## Summary
- **Status:** Ready once g25 and g22 are done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g25, g22, g26
- **Can run alongside:** g27, g29
- **Level:** 2, Talent Show Winners

## Target Files
- `game/src/sim/press.ts` (new): booking an interview and resolving it.
- `game/src/state/types.ts`: `pressQueue?` (optional), and any new event types in `game/src/sim/events.ts`.
- `game/src/state/store.ts`: the `bookInterview` action (uses a Press action).
- `game/src/sim/steps/mediaAndHype.ts`: resolve interviews; roll for a scandal.
- `game/src/screens/PrFixer.tsx` (the Press tab): Scandals then Interviews sections, as designed in g21.
- **Read first, change never:** `design/g21-notes.md` ("Press tab" and "DecisionCard and Inbox"), `design/system/components.md` (Section, ChoiceRow, DecisionCard), `design/g21/png/08-press-tab.png`.
- `game/src/screens/WeekSummary.tsx`: interview results.
- `game/src/content/tuning.json`, `schema.ts`, `en.json`: outlets, numbers, words. Scandal decisions are templates for the g22 inbox.
- `game/src/content/scenarios/talent-show.json`: unlock `press`.
- `game/tools/bots.ts`: a bot move for interviews.
- Tests: `game/test/press.test.ts` (new).
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`, the Fixer (a later level).

## Scope
**Goal:** Hype is the whole game in Talent Show, so give the player ways to make it and ways to lose it.

- **Interviews:** pick an outlet (teen magazine, Saturday morning TV, tabloid, local radio) and which member goes. Free, one Press action. Outcome is seeded and depends on that member's star quality and mood: good (hype up), flat, disaster (hype down, mood down), or viral (big hype, rare). An `unpredictable` member widens the spread.
- **Small scandals:** a seeded weekly chance, higher with `party_animal` members and high hype. Each arrives as a decision card: deny it, spin it, or lean in. Leaning in gives hype now and costs mood or chemistry. 6–8 scandal templates.
- All words are drafted by Claude in the satirical tone of First Steps, for Joe's edit.

- **Look:** Scandals come first (anything waiting for an answer goes on top), as compact decision rows that open the g22 card. Interviews: outlets as a 2 × 2 choice grid, who goes as member chips, a one-line odds note, then Book interview. Booking shows a ResultSlip; the result appears in the week summary.

**Done when:**
- Tests cover each interview outcome, the unpredictable spread, and scandal chances repeating with the same seed.
- First Steps is unchanged: the Press tab stays hidden there.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on interview and scandal writing.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
