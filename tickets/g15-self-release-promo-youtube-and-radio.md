# Ticket: Promo for self-releases: YouTube and local radio

## Summary
- **Status:** Built, waiting on tests and Joe's sign-off (outcome lines, signed bands)
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g14 (shares the hype reasons and the summary line)
- **From:** Joe's playtest, 17 Dec 2026 (change 3)

## Target Files
- `game/src/sim/promo.ts` (new): pure functions such as `promoOptions(state)` and `bookPromo(state, kind, releaseId)`, plus the week-step logic.
- `game/src/sim/advanceWeek.ts`: wire the promo results into the existing `mediaAndHype` step. Don't add a new step order.
- `game/src/sim/steps/mediaAndHype.ts`: resolve booked promos.
- `game/src/state/types.ts`: optional `promoQueue?` on GameState, a `PromoKind`, and `'promo'` added to `HypeChangeEvent.reason`.
- `game/src/state/store.ts`: a `bookPromo` action.
- `game/src/screens/Release.tsx` and `game/src/screens/release.css`: a "Push it yourself" panel on a self-released single.
- `game/src/content/tuning.json`, `game/src/content/schema.ts`: a `promo` block.
- `game/src/content/en.json`: `promo.*` strings and outcome texts.
- Tests: new `game/test/promo.test.ts`, `game/test/ui/release.spec.ts`.
- **Do not touch:** `code/**`, `game/src/sim/labels.ts`, `game/src/screens/PrFixer.tsx` (the full PR hub is Phase 2).

## Scope
**Goal:** A band without a label can still build buzz by doing things themselves.

- **Two promo kinds,** only for self-released singles that are scheduled or charting:
  - **YouTube video:**
    - Costs about $150 and one Release action.
    - Hype gain is rolled (`streamFor(s, 'promo', id)`): usually +2 to +4, with a small chance (about 5%) of going viral for +10.
    - The band enjoys it: small mood plus.
  - **Local radio session:**
    - Costs about $60 and one Release action.
    - A steady +2 to +3 hype, plus a small boost to radio units for that single for 2 weeks.
- Limit: one of each kind per single per week.
- The outcome appears in the week summary under the g14 net buzz line, and as a short funny result line ("The video got 40 views, 38 of them your mum.").
- All costs, chances and amounts go in `tuning.json`.

**Done when:**
- Both promo kinds can be booked from the Release screen only for self-releases.
- They cost money and an action, and resolve in the week step with seeded results.
- They appear in the summary.
- Tests pass, including a check that a signed release can't use them.

**Decisions needed from Joe:**
- Approve or rewrite the outcome lines.
- Should signed bands also get these (on top of label promo), or are they self-release only as you asked?

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run tests in a subagent. Report only pass or fail and the first error.
- List every `tuning.json` change with before and after values.
