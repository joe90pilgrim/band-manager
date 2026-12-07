# Ticket: Gigs tab: venues, style badge, booking and the gig review (no audio)

## Summary
- **Status:** Ready once g05 is done
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** g05. It uses `livePerformance` and `reviewGig` from the music system.

## Target Files
- `game/src/sim/gigs.ts` (new), `game/src/sim/steps/gigs.ts` (fill in the stub)
- `game/src/screens/Gigs.tsx`, `game/src/components/VenueCard.tsx`, `game/src/components/GigReport.tsx` (new)
- `game/src/content/tuning.json`: venues section only.
- `game/test/gigs.test.ts`, `game/test/ui/gigs.spec.ts`
- **Do not touch:** `code/src/gen/review.mts` and `perform.mts` (read-only, frozen behaviour).

## Scope
**Goal:** `SPEC-gameplay.md` §4.4, using the round 2 and 3 models unchanged.

- **Venues:** pub and club tiers for the slice (from g04 content), with capacity, demand, base fee, ticket split, crowd mix and openness. Map the game venues to the music system's `VENUES` style data.
- **Style badge:**
  - Before booking, show Great Fit, Risky or Style Clash from the `reviewGig` mismatch for the band's style.
  - Also show the expected payout range.
- **Booking:**
  - Uses the Gigs action and a date. The player sets the ticket price.
  - Attendance depends on hype, venue size and price.
- **Resolution** (week step):
  1. Build the live plan with `livePerformance(song, band, { id, demand, venue })` for the set's lead song, the band's best recording or song.
  2. Pass its stats to `reviewGig`.
  3. Add the money: tickets × split, plus merch, minus costs.
  4. Change hype by the final score.
  5. Change member moods by the score.
- **Audio:** none at gigs, as Joe decided. The music system is still the source of every number, so the review matches what the song would sound like.
- **Gig report card** (also used in the week summary): a headline from the content file by score band and flags, Playing / Crowd Fit / Overall, the standout and weak-link members, net money and hype change.

**Done when:**
- Tests cover:
  - the badge matches the `reviewGig` mismatch bands
  - a skill-35 band at demand 0.9 scores at least 4 points lower than a skill-90 band
  - the same gig replays with an identical review
  - the pop-band-at-metal-festival anchor is 8.0 when the stretch tier is enabled in tests
- The Playwright flow passes: book, advance, read the report.

**Decisions needed from Joe:** none.

## Execution Rules
- Read only the Target Files first, plus `code/src/gen/review.mts` and `songs.mts` (exports only).
- Run tests in a subagent and report pass/fail.
