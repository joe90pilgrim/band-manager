# Ticket: Final World Tour: lessons

## Summary
- **Status:** Done, 22 Dec 2026. Waiting on Joe's edit pass on the teachers and lines (`lessons` in `game/src/content/scenarios/world-tour.en.json`, and `lessons` in `game/src/content/en.json`). For g62: the bots now start level 5 with its real four and book lessons, but still without the old hits.
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g57 (approved), g58
- **Level:** 5, Final World Tour

## Decisions from g57 (Joe, 22 Dec 2026): don't miss these
These are also in `design/g57-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g57 designs approved.** Lesson screens 03 to 06, and the Lesson button and "Nothing left to teach" state on the member card (01, 02).
- **Tone (Joe, 22 Dec 2026):** age jokes are fine. They can't carry their own gear, and they've been pampered for so long that someone else does everything for them, including knowing where they're going: they haven't planned their own tea since 1983. No memory loss, illness, falls, hospital or dying.

## Target Files
- `design/g57-notes.md` and `design/g57/`: read first; the lesson screens are the brief.
- `game/src/sim/lessons.ts` (new): teachers, booking, and what comes back.
- `game/src/sim/rehab.ts`: read only, as the pattern for a system a level switches on.
- `game/src/sim/steps/moodsAndEvents.ts`: lessons finish when the week ends.
- `game/src/sim/steps/runGigs.ts`: a show brings a little skill back.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only), `game/src/sim/events.ts`, `game/src/state/types.ts`, `game/src/state/store.ts` (the `bookLesson` action).
- `game/src/screens/Band.tsx`, `band.css`, `game/src/components/MemberCard.tsx`, `game/src/screens/WeekSummary.tsx`.
- `game/src/content/tuning.json` (a new `lessons` block only), `schema.ts`, `en.json` (including the "Something new" card and the level select "New" tag).
- `game/src/content/scenarios/world-tour.json` and `.en.json`: switch on `lessons`, the teachers' words.
- `game/tools/bots.ts`: a bot move for lessons.
- Tests: `game/test/lessons.test.ts` (new), `band.test.ts`.
- **Do not touch:** `code/**`, `game/src/sim/gigs.ts`.

## Scope
**Goal:** Skill comes back quickly at first and then slowly, so the question each week is "are they good enough yet?"

**Why training won't do:** the usual training adds 1 to 3 skill, and there are two Band actions a week. That's about 4 points a week across the whole band. Getting four people from 20 to 65 would take most of a year.

- **Each lesson closes part of the gap** between a member's skill now and their `peakSkill`. At 25%, someone at 20 who used to be 85 goes 36, 48, 58, 64, 70. The first lessons feel great, and the last few points are expensive.
- **Never past their peak.** At their peak, lessons are switched off for them, with a reason.
- **Booking:** one Band action, one lesson per member a week. It finishes when the week ends, so the result is in the week review. They can't be resting. They can still play a home gig that week, at the skill they had before the lesson. It costs a little stamina.
- **Three teachers** (numbers are starting points):

  | Teacher | Price | Gap closed | Catch |
  | --- | --- | --- | --- |
  | Local music teacher | £150 | 15% | None. Also teaches the recorder |
  | Retired session player | £600 | 25% | None but the price |
  | Eleven-year-old who learned it all online | £50 | 25% | Mood −8. It's humiliating |

- **Playing helps too:** every show closes about 3% of the gap for everyone on stage. Warm-up gigs at home are a slow, cheap way to practise in public.
- **On this level, lessons replace the usual training button.** Other levels keep it.
- **Words:** the teachers, and a line for each of the four members at three stages: hopeless, getting there, back to their best.

**Done when:**
- Tests cover: the gap closing by the right share, stopping at the peak, each teacher's catch, one lesson a week, refusals (no cash, no actions, resting), skill from shows, and the same seed giving the same run.
- Every other level ends in an identical state with a fixed seed.
- Tests check the rules, not the placeholder numbers.
- Screens match the approved g57 designs at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the teachers and the lines.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
