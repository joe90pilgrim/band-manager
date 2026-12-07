# Ticket: Release tab: pitch to labels, sign a deal, release a single

## Summary
- **Status:** Ready once g06 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g06

## Target Files
- `game/src/sim/labels.ts` (new): pitching, offers and signing.
- `game/src/sim/release.ts` (new): scheduling and the release lifecycle.
- `game/src/screens/Release.tsx`, `game/src/components/OfferCard.tsx` (new)
- `game/src/content/tuning.json`: labels section only.
- `game/test/labels.test.ts`, `game/test/ui/release.spec.ts`
- **Do not touch:** the music code. The chart maths belongs to g09.

## Scope
**Goal:** `SPEC-gameplay.md` §4.3 without the cover designer, which is Phase 2.

- **Pitching:**
  - Pitch a recording to the 3 labels, which uses the Release action.
  - Offers arrive next week, based on how well the label's style matches, band hype and the recording's `hitPotential`.
  - Each offer has `advanceCash`, `royaltyRate` (indie 30–35%, mid about 18%, major 8–12%) and `marketingSupport`. Majors also attach a `creativeControl` note (flavour only in the slice).
  - A label can turn you down with a quote from the content file.
- **Signing:** take one deal. The advance is paid now and recouped from royalties. One deal is active at a time.
- **Release:**
  - Schedule a single 1–2 weeks ahead.
  - A release lasts 6–10 weeks of chart life. Sales come from g09.
  - Self-release without a label is allowed: no advance, 100% of revenue, weak marketing.
- **UI:**
  - offer cards set like stamped contracts, with an advance/royalty comparison
  - a release button
  - an active-release card with chart position and a play button: `playRecording` via the preview wrapper (music on release and chart screens)

**Done when:**
- Tests cover:
  - offer maths per label
  - recouping the advance
  - the self-release path
- The Playwright flow passes: pitch, then advance a week, then see offers, sign, schedule, and play the single.

**Decisions needed from Joe:** none. Tune in g11.

## Execution Rules
- Read only the Target Files first.
- Run tests in a subagent and report pass/fail.
