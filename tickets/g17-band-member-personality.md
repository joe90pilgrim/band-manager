# Ticket: Band members with personality

## Summary
- **Status:** Built on `feat/g17-band-member-personality` (19 Dec 2026), waiting on Joe's writing review: [g17-writing-review.md](g17-writing-review.md). Adds one key the Target Files didn't name: optional `BandMember.nextGigBoost` (a party animal's one-week buzz), because the gig step was out of scope.
- **Ceiling:** Opus · High (mostly writing and judgement, with some sim work)
- **Worker:** Claude Code
- **Depends on:** –
- **From:** Joe's playtest, 17 Dec 2026 (change 5)

## Target Files
- `game/src/state/types.ts`: `BandMember` gets optional `bio?`, `quirk?` and `quote?` keys (ids into en.json, not raw text).
- `game/src/sim/band.ts`: `makeCandidate` and `startBand` pick them, each from its own seeded stream per member id, so existing rolls don't shift.
- `game/src/sim/steps/moodsAndEvents.ts`: the weekly gossip currently picks from 25 generic lines. Make picks favour lines that match the member's traits.
- `game/src/sim/events.ts`: read only, for the event shape.
- `game/src/components/MemberCard.tsx` and `game/src/screens/Band.tsx`, `game/src/screens/band.css`: show a quote line on the card and a short bio on the member sheet.
- `game/src/content/en.json`: new `members.bios`, `members.quirks`, `members.quotes` (tagged by trait), and trait-tagged `gossip` lines.
- `game/src/content/tuning.json`, `game/src/content/schema.ts`: trait weighting for gossip, and validators.
- Tests: `game/test/band.test.ts`, `game/test/content.test.ts`, `game/test/ui/band.spec.ts`.
- **Do not touch:** `code/**`, other sim steps.

## Scope
**Goal:** By week 3 you know who your bandmates are. Today a member is a name, five meters and up to three trait chips, and the game-only traits (party animal, perfectionist, sellout, purist) do nothing.

- **Bios and quirks:**
  - Each member gets a one-line bio and a quirk, written to fit their traits and role.
  - Write about 12 per trait and 6 general ones.
  - Original, satirical, UK English, no real people.
- **Quotes:**
  - Each member has a short line that changes with mood: a happy, a neutral and a fed-up version.
  - It's shown on the MemberCard.
- **Trait-driven gossip:**
  - Weekly stories favour members whose traits fit the story (party animal → late nights, perfectionist → re-recording the hi-hat).
  - Add about 4 tagged lines per trait.
  - Keep the 25 existing generic lines.
- **Traits that do something:**
  - Hook the four game traits up to the effects SPEC §4.1 describes, where they don't already exist.
  - g14 (label promo) and g16 (studios) cover sellout, purist and perfectionist. Here, do party animal: stamina drops faster, and there's a small chance of a great gig.
- **Old saves:** members without the new keys show their traits only, with no errors.

**Done when:**
- Every new and starting member has a bio, quirk and quote that match their traits.
- Gossip visibly favours trait matches over 50 seeded weeks.
- `content.test` checks that every tagged line exists.
- Tests pass.

**Decisions needed from Joe:**
- This ticket is mostly writing. Read the new bios, quotes and gossip and mark which to keep, cut or rewrite.
- How much is enough? A starting suggestion: about 60 bios, 30 quirks, 3 quotes per trait, 16 new gossip lines.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run tests in a subagent. Report only pass or fail and the first error.
- Put all the new writing in one list in your report for Joe to review. Don't mark it done until he has.
