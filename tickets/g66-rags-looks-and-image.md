# Ticket: Rags to Riches: the band's look and Image

## Summary
- **Status:** Built 24 Dec 2026, with two gaps that need two files outside the Target Files (see the status note at the end)
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code (Claude drafts the writing, Joe edits)
- **Depends on:** g63 (approved, with the six looks), g65
- **Level:** 6, Rags to Riches

## Decisions from g63 (Joe, 24 Dec 2026): don't miss these
These are also in `design/g63-notes.md` under "Joe's decisions". They override anything older in this ticket.
- **g63 designs and the six looks approved.** This ticket builds screens 10 to 15. Screen 16 is the artwork sheet, not a screen in the game.
- **Image and Hype always show together,** one bar above the other (`pair` in the notes). Use one component in both places: the Look section on the Band tab and the brief sheet.
- **The game doesn't explain Hype anywhere today,** so this is the first time the player is told how it works. It isn't in `objectives.tsx`; the brief sheet is in `BriefStrip.tsx`.
- **Nothing changes in the status bar.** There's no room for Image at 375 px.
- **Which look suits which style** is in the table in section 6 of the notes. Every style has at least two.
- **In the brief sheet, show only the goals that exist so far.** The video goal on screen 11 arrives in g67.

## Target Files
- `design/g63-notes.md`, `design/g63/` and `design/g63/art/`: read first; the look sheet, the Image states and the six pictures.
- `game/src/assets/looks/` (new): the six SVGs, copied from `design/g63/art/`.
- `game/src/sim/image.ts` (new): the number, the two ways to change it, and the hype limit.
- `game/src/sim/steps/mediaAndHype.ts`: Image fades, and hype is held under the limit.
- `game/src/sim/difficulty.ts` (`rulesForLevel` only), `game/src/sim/events.ts`, `game/src/state/types.ts`, `game/src/state/store.ts` (`changeLook`).
- `game/src/screens/Band.tsx`, `band.css`, `game/src/screens/WeekSummary.tsx`, `game/src/components/BriefStrip.tsx` and `game/src/app/frame.css` (the brief sheet, where Image and Hype are explained).
- `game/src/content/tuning.json` (a new `image` block only), `schema.ts`, `en.json` (including the "Something new" card and the level select "New" tag).
- `game/src/content/scenarios/rags.json` and `.en.json`: switch on `image`; the looks' words.
- `game/tools/bots.ts`: a bot move for the look.
- Tests: `game/test/image.test.ts` (new).
- **Do not touch:** `code/**`, `game/src/sim/chart.ts`.

## Scope
**Goal:** Image is a second number that matters as much as Hype on this level, and changing it is one quick decision.

**Keep it small.** Joe, 24 Dec 2026: "it's an added feature, not a mini game." One sheet, one tap, one result slip. No choosing garments, no colours, no outfit per member. If this ticket seems to need any of those, stop and ask.

- **Image** runs from 0 to 100 and starts at 15. Any band whose look hasn't been sorted out is wearing whatever it turned up in.
- **What it does on its own:** hype can't go above Image + 40. At 15, hype stops at 55, however good the gigs are. At 60 or more there's no limit. The game says so when the limit is what's holding hype back. g67 also uses Image for videos.
- **Two ways to change the look,** each one Band action, for the whole band at once:

  | | Price | Result |
  | --- | --- | --- |
  | Hire a stylist | £2,500 | Image 65–80. They pick the look that suits the band |
  | Do it yourself | £150 | Pick one of six looks. Suits the band's sound: 40–60. Doesn't: 15–35. One time in ten it goes gloriously right and adds 20 |

- **"Suits the band's sound"** means the style of the song they'd open a gig with (`leadSong` in `gigs.ts`), or rock if they have no songs. Each look suits one or two of the five styles. The sheet names the band's sound and what each look suits, so it's a choice and not a guessing game.
- **Fashion moves on:** Image drops by 1 a week, so most games will want two or three changes.
- A new look replaces the old one even if it's worse. The sheet says so.
- **The picture** of the current look shows in the Image section on the Band tab. It isn't matched to the actual members.
- **No code from Hue-drobe.** Its 2D figure is the drawing style for the six pictures, and that's all. Don't copy its garment or colour code.
- **Words:** six look names with a line each, three result lines each (good, bad, gloriously right), and four stylist lines.

**Done when:**
- Tests cover: the hype limit at 15, 40 and 60, both ways to change the look, a look that suits and one that doesn't, the fade, refusals, and saving and loading.
- The six pictures are bundled for offline use and add under 100 KB.
- Every other level ends in an identical state with a fixed seed and shows no Image.
- Tests check the rules, not the placeholder numbers.
- Screens match the approved g63 designs at 375 and 430 px.
- `npm test`, `npm run test:ui` and `npm run build` pass.

**Decisions needed from Joe:**
- Edit pass on the looks and lines.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run builds and tests in a subagent. Report only pass or fail, key numbers and the first error.

## Status note (24 Dec 2026)
Built: `sim/image.ts`, screens 10 to 15, the six pictures, the "Something new" card, the "New" tag, the bot move, `test/image.test.ts` and the look in `test/ui/rags.spec.ts`.

**Not done: each needs a file outside the Target Files.**
- **Hype can end a week above the limit.** The hold is in step 4 (`mediaAndHype`), but magazine reviews and the rival are worked out in step 5. Fix, at the end of `sim/steps/salesAndChart.ts`: when `ctx.rules?.image` is set, run `holdHype(state, ctx.rules.image)` from `sim/image.ts` and add its events.
- **The brief sheet has no "Sort out the look" button (screen 11).** `BriefStrip` shows it once it is given `onJump`. Fix, in `app/App.tsx`: pass `<BriefStrip onJump={(to, section) => { setTab(to as TabId); if (section) requestSection(section); }} />`, the same as the status bar gets.

Every other level is unchanged: levels 1 to 5, on all three difficulties, with four bots and five seeds (300 runs), have the same state as main at the end of every week.

Words for Joe's edit pass: `image` in `rags.en.json` (six looks, each with a name, a line and three result lines, and four stylist lines), and `image`, `unlock.systems.image`, `hypeReason.image` and the "Image" tag in `en.json`.

Choices worth a look:
- **Image only starts slipping once there is a look.** The g63 screens still show 15 in week 11.
- **The result pop-up adds the look's (or the stylist's) line after the numbers.** Screen 15 shows the numbers only.
- **Type sizes** use the nearest ones in `theme.css`, so a few are a point or two off the pictures.
- **The brief sheet keeps its current title,** "Objectives"; screen 11 says "Your brief".
