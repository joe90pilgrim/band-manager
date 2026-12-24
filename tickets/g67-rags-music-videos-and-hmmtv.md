# Ticket: Rags to Riches: music videos and HmmTv

## Summary
- **Status:** Ready once g66 is done
- **Ceiling:** Opus · High
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g63 (approved), g64, g66
- **Level:** 6, Rags to Riches

## Decisions from g63 (Joe, 24 Dec 2026): don't miss these
These are also in `design/g63-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g63 designs approved.** This ticket builds screens 17 to 20 and 22 to 24, and adds the video goal to 11. Screen 21 is the logo sheet, not a screen in the game.
- **HmmTv's logo is the television** (redrawn on 24 Dec): the whole name on a yellow screen, with the aerial fixed to the top as raised eyebrows. Use `design/g63/art/hmmtv-logo.svg` on paper and `hmmtv-logo-on-ink.svg` on black. Don't redraw it in code.
- **The win headline is "Top of the World"** (not "Turn it up, Mum").
- **Write HmmTv with that spelling everywhere,** even where the style uses capitals.
- **Names approved:** the presenter is Tamsin Vole. Kiosk Romance and Tupperware Heart can be used as song titles. All still need the real-names check.
- **The score on this level** leaves out "Beat the brief", because there's nothing above number one. The other rows and the subtotal stay as they are now.
- **"That's all six"** sits straight under the score, above how it added up (screen 24). Keep playing and Back to title both stay.

## Target Files
- `design/g63-notes.md` and `design/g63/`: read first; the video, HmmTv chart, first night and win screens are the brief.
- `game/src/sim/videos.ts` (new): making a video, how good it is, and HmmTv's weekly Top 10.
- `game/src/sim/chart.ts` (`playerUnits` only): a video on air sells the single.
- `game/src/sim/promo.ts`: no YouTube video on levels with `videos`. Local radio stays.
- `game/src/sim/steps/mediaAndHype.ts` (the video is finished) and `game/src/sim/steps/salesAndChart.ts` (the video chart).
- `game/src/sim/advanceWeek.ts`, `game/src/sim/steps/checkObjectives.ts`, `game/src/components/objectives.tsx`, `game/src/sim/score.ts`: the `VIDEO_PEAK` objective.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only), `game/src/sim/events.ts`, `game/src/state/types.ts`, `game/src/state/store.ts` (`makeVideo`).
- `game/src/components/BriefStrip.tsx`: the level's short goal, "No. 1 single, No. 1 video · 0 of 2". Today only levels with a tour or a countdown can set one (`briefGoal`).
- `game/src/app/frame.css`: the television win, the first night card and "That's all six".
- `game/src/assets/` (new files): HmmTv's two logos, copied from `design/g63/art/`. `game/src/assets/looks/` (from g66): read only, for the win picture.
- `game/src/screens/Release.tsx`, `release.css`, `game/src/screens/WeekSummary.tsx`, `Ending.tsx`, `game/src/app/App.tsx` (the end of the campaign only).
- `game/src/content/tuning.json` (a new `videos` block only), `schema.ts` (including a new `winMoment`), `en.json` (including the "Something new" card and the level select "New" tag).
- `game/src/content/scenarios/rags.json` and `.en.json`: switch on `videos`, the real objective, the video words.
- `game/tools/bots.ts`: a bot move for making a video.
- Tests: `game/test/videos.test.ts` (new), `chart.test.ts`, `promo.test.ts`, `score.test.ts`.
- **Do not touch:** `code/**`.

## Scope
**Goal:** A hit needs a good song. A number one needs a good song that people have seen.

- **Making a video:** one Release action and the price, for a single that's scheduled or on sale. One video per single, whether it's self-released or on a label. It's finished when the week ends and on air from the next week.
- **Two quick choices** (numbers are starting points):

  | Budget | Price | Quality |
  | --- | --- | --- |
  | A cousin with a camcorder | £300 | 20–45 |
  | A proper crew | £2,500 | 45–70 |
  | A famous director, with doves | £9,000 | 65–95 |

  | Idea | Effect |
  | --- | --- |
  | Just play the song | No surprises. Better players make it better |
  | Tell a story | Middle of the range, with a small bonus for star quality |
  | Something nobody understands | Adds or takes away up to 25. Could be art, could be a man with a ladder |

- **How strong a video is:** its quality, the band's Image that week and the song's hook, in roughly equal parts. The video keeps that number for good, so it pays to sort the look out first. The sheet says so.
- **HmmTv's Top 10:** a new chart each week. The other nine or so come from the existing chart acts, seeded, and the rival's are always strong. A video starts fresh, then fades over about eight weeks.
- **What it does for the single:** while it's on air, a video adds sales. It works like the local radio boost, and it's stronger the higher the video is on HmmTv. It also adds a little hype on its first night.
- **Objective:** `ALL_OF` `CHART_PEAK` 1 and a new `VIDEO_PEAK` 1 (a video reaches number one on HmmTv). They can happen in different weeks, and with different singles.
- **Score:** both number ones are the best there is, so there's no margin to beat. Weeks to spare do the work here.
- **Winning:** a `winMoment` for this level (the television set). As it's the last level, the score screen shows the "that's all six" moment, with the best score from each level, where "Next level" would be. Keep playing still works.
- **Words:** three result lines per budget and per idea, 20 invented video titles or descriptions for the other acts, HmmTv's presenter with six short links, the first-night lines and the end-of-campaign text.

HmmTv is invented. Don't borrow a real channel's name, logo or slogans, or describe a real video closely enough to recognise.

**Done when:**
- Tests cover: making one and every refusal, each budget and idea staying in range, Image and hook both changing the result, the Top 10 always having ten and the same seed giving the same chart, fading, the boost to sales starting and stopping, no YouTube option here and still there on other levels, the objective done in either order, and saving mid-production.
- Every other level ends in an identical state, with identical scores, with a fixed seed.
- Tests check the rules, not the placeholder numbers.
- Every g63 screen that the notes give to this ticket is built and matches at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the video, HmmTv and end-of-campaign words.

## Execution Rules
- Build and test the rules first and commit, then do the screens.
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.
