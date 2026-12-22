# Ticket: Final World Tour: the level, its words and the back catalogue

## Summary
- **Status:** Done, 22 Dec 2026. Waiting on Joe's edit pass on the words (`game/src/content/scenarios/world-tour.en.json`) and his OK on the tribute act as the rival. For g60: put `tourPlace` on a tour show's `gigReview` event and its review moves the old hits' lift; the loss text for a tour that lost money is written (`loseTourLoss`) but nothing uses it yet.
- **Ceiling:** Opus · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g56 (both change the Release tab)
- **Can run alongside:** g57
- **Level:** 5, Final World Tour

## Decisions from g57 (Joe, 22 Dec 2026): don't miss these
These are also in `design/g57-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g57 designs approved.** Build the rust bar (screens 01 and 02), the Old hits section (24) and the founder-left loss (26) from `design/g57/`.
- **The drummer is Mona Eliza** (was Maureen Stack).
- **One old hit is "Party Like It Is 1989"** (replacing "Carry My Amplifier"; the year on screen is 1988, a placeholder).
- **Tone (Joe, 22 Dec 2026):** age jokes are fine. They can't carry their own gear, and they've been pampered for so long that someone else does everything for them, including knowing where they're going: they haven't planned their own tea since 1983. No memory loss, illness, falls, hospital or dying.

## Target Files
- `design/g57-notes.md` and `design/g57/`, if approved by then: the rust bar and the back catalogue section.
- `game/src/content/scenarios/world-tour.json` and `world-tour.en.json` (new): the level and all its words, including its welcome letter.
- `game/src/content/scenarios/index.ts`: add it as level 5 (id `level-5`).
- `game/src/sim/catalogue.ts` (new): the old songs at the start, and what they earn each week.
- `game/src/sim/studio.ts`: read only, for `catalogueSong` (how a song record is made).
- `game/src/sim/band.ts` (`startBand`, `fireMember`) and `game/src/screens/Band.tsx`: optional `peakSkill` and `stamina` on a fixed member, and founders.
- `game/src/sim/steps/salesAndChart.ts` (royalties), `game/src/sim/steps/checkObjectives.ts` (a founder leaving), `game/src/sim/events.ts`.
- `game/src/state/types.ts`, `game/src/content/schema.ts`, `game/src/sim/difficulty.ts` (`rulesForLevel` only).
- `game/src/components/MemberCard.tsx`, `game/src/screens/Release.tsx`, `release.css`, `game/src/screens/WeekSummary.tsx`.
- `game/src/content/tuning.json` (a new `catalogue` block only) and `en.json`.
- Tests: `game/test/catalogue.test.ts` (new), `band.test.ts`, `content.test.ts`, `sim.test.ts`, `levelselect.test.ts`.
- **Do not touch:** `code/**`, the other levels' files.

## Scope
**Goal:** Level 5 loads and can be played: a rusty band of four, a set of old hits that still pay a little, and the end of the road if any of them leaves. Lessons, the tour and the crew arrive in g59 to g61.

**The setup:** four people who filled arenas forty years ago have agreed to do it one more time. Everything is still there except the ability to play.

- **Length:** 26 weeks (placeholder). **Starting cash:** £15,000. **Hype:** 40, because people remember them. g62 tunes all three.
- **Roster:** four fixed members (vocals, guitar, bass, drums), skill now 15–25, `peakSkill` 78–90, `stamina` 40–60. The level is about these four, so set `band.maxMembers` to 4 and don't show the hire market.
- **`peakSkill`:** optional on a member. It's how good they used to be. It does nothing yet except show on the card.
- **Founders:** all four carry `founder: true`. A founder can't be fired, but unlike a locked member they *can* walk out when their mood is low. If one leaves, the level is lost that week, with a new cause `founderLeft` and its own text. Don't make the player sit through weeks they can't win.
- **Back catalogue:** a level may list `backCatalogue` songs: id, title key, seed, style, hook, year and weekly royalty. At the start they go into the band's songs, marked as their own, so gigs work from week 1 with no recording. Draft six.
- **Royalties:** each week every old hit pays its royalty times a lift. The lift starts at 1, goes up after a good tour review and slips back slowly. The whole catalogue should roughly cover the band's wages and no more: it keeps the lights on, it doesn't win the level. One line in the week review, itemised in the Release section.
- **Objective until g60:** a placeholder (`BAND_INTACT` for all four, judged at the end). g60 replaces it with the real one.
- **Unlocks:** studio, label, local gigs, chart, press, interviews, merch, events, rival. Not scandals, rehab, festivals or a calendar.
- **The rival:** a tribute act to your own band. They're half the age, they know all the songs, and they've started releasing singles.

**Words to draft:** pitch, briefing, welcome letter, win text, a loss text for each way to lose (a founder left, the tour lost money, ran out of time, bankrupt, band collapse), member bios, quirks and quotes, venue blurbs for a few home warm-up venues, 12 level gossip lines, and four level-only deck events (for example a biography with everyone else's version of events, a dispute over who owns the band's name, a stage outfit that no longer does up, a fan with a forty-year-old complaint).

Starting points for Joe to edit:
- **Patron:** Morrie Glass, of Glass Half Full Touring.
- **Pitch:** "They wrote the songs. They just can't play them any more. Get four old rockers round the world, in profit and still speaking."
- **Briefing:** "Forty years ago this band filled arenas on four continents. Then they stopped, for reasons all four of them remember differently. The songs never stopped. They're on the radio, they're in lifts, and one of them sells a stairlift. Morrie Glass, of Glass Half Full Touring, has booked a farewell tour on the strength of a very old photograph. There's one problem. Nobody has touched an instrument since the last farewell tour. You have twenty-six weeks to teach a band its own songs, get them round the world, and come home with more money than you left with. Bring all four back. The posters have already been printed."
- **Members:** Duke Merriweather (vocals, `betterLive`, `unpredictable`), Gordon Thrupp (guitar, `perfectionist`, `purist`), Barry Plume (bass, `reliable`), Mona Eliza (drums, `party_animal`).
- **Old hits:** "Motorway Woman", "Dynamite Caravan", "Midnight in Kettering", "Slow Train to Crewe", "Party Like It Is 1989", "(Don't Touch) The Thermostat".

Check every name and title against real bands and songs before using it. The jokes are about reunion tours and not practising. Nothing about illness, memory loss or dying.

**Done when:**
- Tests cover: the old songs being there and playable in week 1, royalties and the lift, a founder who can't be fired, a founder walking out ending the level that week, and saving and loading.
- The level can be chosen in debug mode and played to the end.
- Every other level ends in an identical state with a fixed seed.
- Tests check the rules, not this level's placeholder numbers, so g62 can tune without breaking them. (g55 broke 11 tests that way.)
- `npm test`, `npm run test:ui` and `npm run build` pass.
- The draft words are listed at the end of the session report for Joe's edit pass.

**Decisions needed from Joe:**
- Edit pass on all the writing, including the four names and the six old hits.
- Happy with a tribute act as the rival?

## Execution Rules
- Read only the Target Files first, plus `christmas.json` and its text file as the pattern. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail and the first error.
