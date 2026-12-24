# Ticket: Rags to Riches: the level, its words and starting with no band

## Summary
- **Status:** Done 24 Dec 2026 (see the status note at the end); the words need Joe’s edit pass
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g62 (done)
- **Can run alongside:** g63
- **Level:** 6, Rags to Riches

## Decisions from g63 (Joe, 24 Dec 2026): don't miss these
These are also in `design/g63-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g63 designs approved.** This ticket builds screen 01 (the five empty places) and screen 02 (the other tabs with no band).
- **No "Place an advert" button yet.** g65 adds it. Until then, keep the lead card and the five places, with the debug-only market underneath.
- **The win headline is "Top of the World".** Put it in `rags.en.json` with the win text; g67 builds the screen.
- **Names approved:** Kiosk Romance and Tupperware Heart (songs) and Tamsin Vole (HmmTv's presenter). Still check them against real songs and people, along with this ticket's own names.

## Target Files
- `game/src/content/scenarios/rags.json` and `rags.en.json` (new): the level and all its words, including its welcome letter.
- `game/src/content/scenarios/index.ts`: add it as level 6 (id `level-6`).
- `game/src/content/schema.ts`: allow a starting roster of nobody.
- `game/src/screens/Band.tsx`: the Band tab with no members, and no hire market on levels with `adverts`.
- `design/g63-notes.md` (section 1) and `design/g63/`: read first; screens 01 and 02 are the brief.
- `game/src/screens/Studio.tsx`, `Gigs.tsx`, `Release.tsx` and `PrFixer.tsx`: only their "you need a band first" states. Reuse the closed note World Tour already has (`rm-closed`, in `gigs.css`).
- `game/src/screens/WeekSummary.tsx`: only the week review with nobody in the band.
- `game/src/screens/band.css`: the five empty places.
- `game/src/content/en.json`: words for the empty states.
- `game/test/content.test.ts`, `band.test.ts`, `sim.test.ts`, `levelselect.test.ts`.
- **Do not touch:** `code/**`, `game/src/content/tuning.json`, the other levels' files.

## Scope
**Goal:** Level 6 loads with an empty band, and every screen copes with that. Adverts, looks and videos arrive in g65 to g67.

- **Checked already (24 Dec 2026):** the week resolver runs happily with nobody in the band. It costs £30 a week, and the "band collapsed" loss doesn't start counting until the band has first reached three members. One person alone can write a song. So this is mostly about screens and data, not rules.
- **Start:** nobody in the band, no songs, £600, hype 0. **Length:** 30 weeks. All placeholders for g68.
- **Roster:** `size: 0` and no roles. The schema currently insists on at least one.
- **No hire market** on this level. Until g65 lands, in debug mode only, keep the old market so the level can be played and tested.
- **Every tab with no band** says what's missing and points to the Band tab. Go through all five and the week review. Nothing should show an empty box, a zero with no meaning, or a button that can't do anything without saying why.
- **Objective until g67:** `CHART_PEAK` 1. g67 adds the video half.
- **Unlocks:** hiring, studio, label, local gigs, chart, press, interviews, merch, events, rival. g65 to g67 add `adverts`, `image` and `videos`. Not scandals, rehab, festivals, lessons, crew or tours.
- **Venues:** six for a band nobody has heard of, from a youth club and a working men's club up to a proper theatre. The bottom two should be playable by one or two people.
- **The rival:** HmmTv's favourite act, all cheekbones and no tunes. Use the existing `rival` system.

**Words to draft:** pitch, briefing, welcome letter, win text, a loss text for each way to lose (ran out of time, bankrupt, band collapse), venue blurbs, level bios, quirks and quotes for applicants (at least 20 of each, because every member on this level is a stranger), 12 level gossip lines, and four level-only deck events (for example a drummer's mum with conditions, a rival's hairspray shortage, a neighbour who hates rehearsals, a fan club of one).

Starting points for Joe to edit:
- **Patron:** Morrie Glass, aged 24, not yet of anywhere. It's the promoter from Final World Tour, forty years earlier, on his very first job. He's just as wrong about everything.
- **Pitch:** "No band, no money, no idea. Turn nobody into number one, and get them on the telly."
- **Briefing:** "It is the early eighties, and Morrie Glass has seen the future. It's called HmmTv, it plays music videos all day, and it has made it illegal to be successful and ugly. Morrie has a briefcase, a phone box he considers his office, and six hundred pounds he says is his. What he doesn't have is a band. That's your job. Put a card in a window, see who turns up, and try not to hire the first person who owns a guitar. You have thirty weeks to get a single to number one and a video to the top of HmmTv. Nobody has heard of you, which Morrie says is the best possible place to start."
- **Rival:** Velvet Cheekbone.

"Illegal to be successful and ugly" is Morrie's view, and the joke is on him and on television. Don't write jokes about any member's looks. Check every name against real bands, people and venues before using it.

**Done when:**
- Tests cover: the schema accepting an empty roster, ten weeks with nobody in the band, the first member joining, and saving and loading an empty band.
- A UI test opens every tab with no members at 375 and 430 px.
- The level can be chosen in debug mode and played to the end.
- Every other level ends in an identical state with a fixed seed.
- Tests check the rules, not the placeholder numbers.
- `npm test`, `npm run test:ui` and `npm run build` pass.
- The draft words are listed at the end of the session report for Joe's edit pass.

**Decisions needed from Joe:**
- Edit pass on all the writing.
- Happy with young Morrie Glass as the patron?

## Execution Rules
- Read only the Target Files first, plus `world-tour.json` and its text file as the pattern. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail and the first error.

## Status note (24 Dec 2026)
Built: level 6 (`rags.json`, `rags.en.json`), an empty roster in the schema, screens 01 and 02, the week review with no band, and `game/test/ui/rags.spec.ts`. Level 6 applies the no-band states only to itself (a level that starts with nobody, or hires by advert).

Left as they are, because they sit outside the target files:
- The brief strip reads "Get a single into the Top 1". g67 already writes the short goal in `BriefStrip.tsx`.
- The rival can pull a stunt from week 3 with nobody in the band. It can be answered from the inbox. Stopping it needs a line in `sim/rival.ts`.
- The strip and "End week" still count actions that can’t be used with no band.
- Screen 01’s wording mentions an advert, which arrives in g65. In debug mode the old hire market sits under the five places; g65 should remove that.

Also added, in level data: the shared "dodgy promoter" event needs at least one member on this level.
