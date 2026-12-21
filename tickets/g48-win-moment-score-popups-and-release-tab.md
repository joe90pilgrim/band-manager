# Ticket: Win moment, score screen, pop-ups, Release tab and sales graph

## Summary
- **Status:** Ready once g42 to g47 are done (g38 approved by Joe on 21 Dec 2026)
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g38 (approved), g42, g43, g44, g45, g46, g47

## Decisions from g38 (Joe, 21 Dec 2026): don't miss these
These are also in `design/g38-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **Pop-ups are the existing ResultSlip,** not a new look. If you make `Toast.tsx`, it must use the slip's styles, plus the 5-second timer line, tap or swipe to dismiss, and the position above the action bar on non-tab screens (notes, section 6).
- **Free play marker goes in the brief strip**, not the status bar: `paper-dark` strip, black "Free play" tag, "Level over · nothing counts". The week shows "Wk 23" with no limit.
- **Placeholder names approved:** Damp Squib Records (example label: use the existing label names in `en.json`), Maureen Murphy as the Sibling Squabbles patron, and the song titles Bins Night, Mum's Sofa, Last Bus to Didcot and Pigeon Song.
- **Win moment headlines and photo captions** are per level, in `en.json`. Claude drafts them, Joe edits.

## Target Files
- `design/g38-notes.md` and `design/g38/`: read first; they are the brief.
- **Win moment and score:** `game/src/screens/WeekSummary.tsx` (the win or loss interrupts the review before its cards), `game/src/screens/Ending.tsx`, `game/src/screens/LevelSelect.tsx` (personal bests).
- **Pop-ups:** a new `game/src/components/Toast.tsx`; used wherever an action now shows a message on the page, starting with `Release.tsx`, `Gigs.tsx`, `Studio.tsx`, `Band.tsx` and `PrFixer.tsx`.
- **Release tab:** `game/src/screens/Release.tsx` and `release.css`.
- **Label replies in the inbox:** `game/src/sim/labels.ts` and `game/src/sim/decisions.ts` (offers become inbox cards), `game/src/components/Inbox.tsx`.
- **Sales graph:** a new `game/src/components/SalesGraph.tsx` on each single's card, from `Release.salesByWeek` (g42).
- **Letters and free play:** `game/src/components/LetterCard.tsx` (g46) and `game/src/app/StatusBar.tsx` (g45): apply the designed look. `game/src/components/BriefStrip.tsx`: the free play variant of the strip (`paper-dark`, black "Free play" tag).
- `game/src/content/en.json`, `game/src/content/tuning.json` (only for the offer decision templates).
- `game/tools/bots.ts`: bots answer offers through the inbox.
- Tests: `game/test/labels.test.ts`, `game/test/decisions.test.ts`, `game/test/ui/`, `game/test/screens/`.
- **Do not touch:** `code/**`, chart and score maths.

## Scope
**Goal:** The big moments feel big, and nothing you do happens somewhere you can't see.

- **Win and loss moments:** the full-screen moment from g38 appears straight away when the level is decided, before the week review cards. Then the review, then the score screen.
- **Score screen:** the number, its breakdown, "New personal best", and Next level, Keep playing, Back to title. Personal bests on level select as designed.
- **Pop-ups:** any action that used to show a message somewhere on the page shows a short pop-up from the bottom instead (e.g. "Pitched to all three labels. Replies next week."). It disappears by itself and can be tapped away. It's announced to screen readers.
- **Label offers in the inbox:** each offer arrives as an inbox card with Sign or Turn down, its deadline, and "Turn down" as the default if ignored. Same offers, same numbers, same expiry as now; only where they appear changes. A fixed-seed run gives the same result as before.
- **Release tab order:** ready to release, then your deal ("2 of 3 releases used"), then your singles.
- **Sales graph:** each single's weekly sales as a small graph, and this week's chart move, as designed.
- **Letters and free play marker** in the designed look.

**Done when:**
- Screens match the approved g38 designs at 375 and 430 px.
- A fixed-seed run of each level gives the same final state before and after (only presentation changed).
- UI tests cover: the win moment before the review, a pop-up after pitching, signing an offer from the inbox.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Play through a win on your phone and say whether it feels like a moment.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds, tests and headless browsers in a subagent. Report only pass or fail and the first error.
