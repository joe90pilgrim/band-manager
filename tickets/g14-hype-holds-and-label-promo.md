# Ticket: Hype holds steady, and labels run promo for you

## Summary
- **Status:** Ready
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** – (g18 rebalances after this)
- **From:** Joe's playtest, 17 Dec 2026 (changes 2 and 4)

## Target Files
- `game/src/sim/steps/mediaAndHype.ts`: the decay block at the end, `to = max(0, from - hypeDecayPerWeek)`. This is also where label promo events go, after `tickDeal`.
- `game/src/sim/labels.ts`: `LabelDeal` and the label rules. `marketingSupport` exists but only multiplies sales.
- `game/src/state/types.ts`: add `'label'` to `HypeChangeEvent.reason`, plus a new label promo event type if needed.
- `game/src/content/tuning.json`: `week.hypeDecayPerWeek` (currently 1), and new `labels.<id>.promo` keys.
- `game/src/content/schema.ts`: validators for the new keys.
- `game/src/content/en.json`: promo event text per label tier, a new `band.moodReason.labelPromo`, and summary lines.
- `game/src/screens/WeekSummary.tsx`: line ~89 prints one "Buzz went…" line per hype event.
- Tests: `game/test/labels.test.ts`, `game/test/sim.test.ts`, `game/test/ui/flow.spec.ts`.
- **Do not touch:** `code/**`, `game/src/sim/chart.ts` (the sales maths stays as it is).

## Scope
**Goal:** Hype only goes down for a reason, and being signed to a label actively builds buzz, at a cost to the band's mood.

- **No natural decay:**
  - Set `hypeDecayPerWeek` to 0, but keep the key.
  - Add an optional `hypeDecayAfterIdleWeeks` (suggested 3). Hype drops 1 a week only after that many weeks with no gig, release or promo, so a band that vanishes still cools off.
  - Record the last active week on state as an optional field.
- **Label promo events:**
  - While a deal is active, the label runs a promo event, rolled each week with `streamFor(state, 'label-promo', dealId)`.
  - Chance and size scale with the label's tier:
    - rustbucket: rare, +2 hype
    - voltage: about every other week, +3
    - megacorp: most weeks, +5
  - Each event names the stunt from a list in en.json, for example a signing at a supermarket, a breakfast-TV slot, or a branded energy drink shoot. Keep the satire, use no real brands, and write it in UK English.
  - Every member loses mood (suggested −4), with the reason "forced to do the label's promo". Members with the `sellout` trait don't mind (0), and `purist` members take double.
  - Emit `hypeChange` with reason `'label'`, plus mood events.
- **Week summary:**
  - Show one net buzz line per week ("Buzz up 3 to 27: gig +2, label promo +1…"), not a separate line for every change.
  - GigReport keeps its own +N.

**Done when:**
- A week with a gig and nothing else shows only a rise.
- A signed band gets label promo events at the tuned rates, with the matching mood hits.
- Trait exceptions work.
- Saves without the new fields load fine.
- Tests pass.

**Decisions needed from Joe:**
- Approve or rewrite the promo stunt texts once they're written.
- ~~Should the player be able to say no to a label promo?~~ **Decided by Joe, 19 Dec 2026: yes, it is optional.** Built in g14 at Joe's request: the label lines a stunt up for next week, the player does it or says no on the Release screen (no answer counts as doing it), and saying no costs the band buzz (rustbucket 1, voltage 2, megacorp 3).

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run tests and bot sweeps in a subagent. Report only pass or fail, the key numbers and the first error.
- List every `tuning.json` change with before and after values.
