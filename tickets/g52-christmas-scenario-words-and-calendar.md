# Ticket: Christmas Number One: the level, its words and the calendar

## Summary
- **Status:** Ready now
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g50 (done)
- **Can run alongside:** g51
- **Level:** 4, Christmas Number One

## Target Files
- `game/src/content/scenarios/christmas.json` and `christmas.en.json` (new): the level and all its words, including its welcome letter (g46).
- `game/src/content/scenarios/index.ts`: add it as level 4 (id `level-4`).
- `game/src/content/schema.ts`: check the new optional fields below.
- `game/src/sim/calendar.ts` (new): week number to date, weeks to Christmas, and whether a venue is in season.
- `game/src/sim/band.ts` (`startBand` only) and `game/src/screens/Band.tsx` (only where it maps `fixedMembers`): optional `ego` and `starQuality` on a fixed member.
- `game/src/sim/gigs.ts` and `game/src/screens/Gigs.tsx`: venues with a season.
- `game/src/sim/chart.ts` and `game/src/sim/difficulty.ts` (`chartRulesWithRival` only): the favourite's Christmas single.
- `game/src/app/StatusBar.tsx`: the date.
- `game/src/content/en.json`: date words, and the level select list (six levels now).
- `SPEC-gameplay.md` §2.2 and §4.7: the campaign as now agreed (see "Spec changes").
- Tests: `game/test/calendar.test.ts` (new), `content.test.ts`, `band.test.ts`, `gigs.test.ts`, `chart.test.ts`, `levelselect.test.ts`.
- **Do not touch:** `code/**`, `game/src/content/tuning.json`, `game/src/sim/press.ts`, the other levels' files.

## Scope
**Goal:** Level 4 can be played from start to finish with today's systems, on a real calendar that ends in Christmas week. Harsher scandals, tasks and rehab arrive in g53 and g54.

**The setup:** Si Cawl, a TV mogul, has bought five of the most difficult people in music and called them a band. Everything is there: talent, money and hype. He wants the Christmas number one, and he wants none of them in the newspaper.

- **Length:** 20 weeks. Week 1 starts on Monday 10 August and week 20 on Monday 21 December. No year is ever shown.
- **Objective:** `CHART_NUMBER_ONE_BY_WEEK`, week 20. Only that week's chart counts. Secondary: stay solvent, as in the other levels.
- **Starting cash and hype:** £40,000 and hype 85 (placeholders; g55 tunes them).
- **Roster:** five fixed members, one per role, skill 70–85, ego 80–95, high star quality. All five are in `lockedMembers`: Si has them under contract, so nobody can be fired or walk out. Without this, the easy answer is to sack the lot and hire nice people. They sulk instead (g27).
- **Ego numbers:** with the shared numbers, five egos over 70 make ten clashing pairs, which takes chemistry to 0 and costs every member 6 mood a week. Lower `band.weekly.chemistryClashPenalty` (about 0.02) and `mood.egoClashMoodPenalty` (about 1) in this level's `tuningOverrides`, so it's a drag and not a wipe-out.
- **Unlocks:** everything Sibling Squabbles has, except `festivals` (wrong season) and the feud.
- **Calendar:** a level may carry `calendar: { startDay, startMonth }`. Dates come from plain arithmetic, never the device clock. With a calendar, the status bar shows the date. Build it to `design/g51-notes.md` if that's approved. If not, show the date beside the week as simply as you can and g53 will finish it.
- **Seasonal venues:** a venue may have `fromWeek` and `toWeek`. Outside its season it's listed as "Opens 16 Nov" or hidden once over, and can't be booked. Draft five or six, for example a bonfire night (week 13), a Christmas lights switch-on (weeks 15–16), a shopping-centre grotto (weeks 17–19) and an office-party circuit (weeks 17–19), plus two or three that are open all year.
- **The favourite:** the rival act (existing `rival` system) is this year's winner of *Britain's Got Mediocre*, Marcus Veldt's show from level 2. A level's `rival` may carry `christmasSingle: { week, popularity, quality }`: a single that always comes out that week with that strength. Use week 19 as the placeholder.

**Words to draft:** pitch, briefing, welcome letter, win text, a loss text for each way to lose (on time, meaning the favourite got it; bankrupt; band collapse, which can't happen here but needs a line), member bios, quirks and quotes, venue blurbs, 12 level gossip lines, and four level-only deck events (for example who stands in the middle of the photo, a row over the size of a dressing room, a charity single, a knitwear sponsor).

Starting points for Joe to edit:
- **Title:** Christmas Number One. **Patron:** Si Cawl, owner of Cawl Entertainment.
- **Pitch:** "Five egos, one band, twenty weeks. Get the Christmas number one, and keep them out of the papers."
- **Briefing:** "Si Cawl has formed a supergroup, in the sense that he has bought five people who were famous separately and put them in one minibus. They can all play. They are all rich. Not one of them has ever carried their own bag. Si wants the Christmas number one, and he has told the newspapers he's already got it. You have twenty weeks. Nobody can be sacked, because Si's lawyers wrote the contracts, and nobody will leave, because Si's lawyers wrote the contracts. Just get them to Christmas without anybody ending up in a fountain."
- **Members:** Dane Valour (vocals, `party_animal`, `betterLive`), Crispin Vole (guitar, `perfectionist`, `betterStudio`), Big Tony Marl (bass, `party_animal`, `reliable`), Roxanne Thunder (drums, `unpredictable`), Lady Jessamy Pike (keys, `sellout`).

Si Cawl is an invented character with a silly name. Don't borrow a real person's catchphrases, look or history, and don't echo real supergroups or real Christmas hits.

**Spec changes:** six levels, not five. Level 4 is this one: calendar, seasonal venues, scandals that hurt, rehab. Licensing songs to TV and adverts is dropped. Level 5, Final World Tour: lessons, multi-week tours, crew, back-catalogue royalties, no albums. Level 6, Rags to Riches: adverts and applicants, outfits and Image, music videos and HmmTv. In level select, the last two stay as "Coming soon", and the intro says six jobs.

**Done when:**
- Tests cover: the date for weeks 1, 13 and 20; weeks to Christmas; a seasonal venue before, during and after its season; the Christmas single coming out in the right week for 50 seeds; fixed members with and without the new fields.
- The level can be chosen in debug mode and played to both a win and a loss.
- First Steps, Talent Show and Siblings end in an identical state with a fixed seed.
- Every text key resolves. `npm test`, `npm run test:ui` and `npm run build` pass.
- The draft words are listed at the end of the session report for Joe's edit pass.

**Decisions needed from Joe:**
- Edit pass on all the writing, including the five names.
- Happy that the favourite comes from *Britain's Got Mediocre*, and what they're called.

## Execution Rules
- Read only the Target Files first, plus `siblings.json` and its text file as the pattern. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail and the first error.
