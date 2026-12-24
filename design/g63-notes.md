# G63 notes: Rags to Riches screens and the six looks (level 6)

**Approved by Joe on 24 December 2026**, with the changes listed under "Joe's decisions" at the end. This is the brief for g64 (the level), g65 (adverts), g66 (looks and Image) and g67 (videos and the win). Anything that looks off goes back to Claude Design, not to Claude Code.

- **Canvas:** https://claude.ai/artifact/GbCUEtWCLD9NDUARecH4VY (all 24 screens laid out in order, Joe can open it). Claude Code works from the files below.
- **Screens:** `design/g63/png/` (2x pictures, 390 px wide, reduced motion on) and `design/g63/html/` (standalone HTML, one file per screen). The HTML is a reference for measurements, not code to paste: words go in the text files, numbers in `tuning.json`.
- **Artwork:** `design/g63/art/`: the six looks and HmmTv's logo, as SVG.
- **Look:** built from `design/system/`, g21, g31, g38, g51 and g57. **No new colours, text sizes, spacing, borders or shadows.** Only the pictures use other colours. Checked at 375, 390 and 430 px: no sideways scrolling, no text under 12 px, every new button at least 44 px. The menu icon and brief strip keep their current sizes.
- **The slant rule** is followed: the television, the letter, the cards and the charts are flat. Only stamps and short tapes tilt.
- **What wasn't attached:** the Final World Tour screenshots, and the ones of Hue-drobe's figure. These designs follow the approved designs and the current game code. The figure style comes from the Hue-drobe design canvases (front-on, flat colour), plus the ink outline this brief asks for. None of Hue-drobe's drawings or code were used.
- **Numbers are placeholders** from g64 to g67. The sums shown do add up.
- **Placeholder names and words:** the band is The Cardboard Kettles, the applicants are Dot "Crash", Colin "Mothball" and Wayne "Lurch", and the Top 10 acts come from the game's existing list (`en.json`). New here: the singles **Kiosk Romance** and **Tupperware Heart**, and HmmTv's presenter **Tamsin Vole**. None of the new names have been checked against real people, bands or songs: g64 and g67 do that.

## Which ticket builds what

| File | Screen | Built in |
| --- | --- | --- |
| 01-band-empty | 1. An empty band | g64 (the five places), g65 (Place an advert) |
| 02-other-tabs-no-band | 1B. The other tabs with no band (Studio shown) | g64 |
| 03-advert-sheet | 2A. Placing an advert | g65 |
| 04-advert-cant-afford | 2B. Can't afford it | g65 |
| 05-advert-placed | 2C. Result slip, and the advert running | g65 |
| 06-band-part-built | 2D. Two in, two adverts running, one empty | g65 |
| 07-inbox-applicant | 3A. An applicant | g65 |
| 08-inbox-applicant-job-filled | 3B. The job's already filled | g65 |
| 09-week-review-nobody-wrote | 3C. Nobody replied | g65 |
| 10-image-three-states | 4A. Image low, middling and high | g66 |
| 11-image-in-the-brief | 4B. Image beside Hype, in the brief | g66 (the video goal: g67) |
| 12-look-section | 5A. The Look section, before anything's done | g66 |
| 13-look-do-it-yourself | 5B. Do it yourself: pick one of six | g66 |
| 14-look-stylist | 5C. Hire a stylist | g66 |
| 15-look-result | 5D. Result slip, picture and new Image | g66 |
| 16-six-looks | 6. The six looks | g66 (artwork, not a screen in the game) |
| 17-video-sheet | 7A. Making a video | g67 |
| 18-video-in-production | 7B. In production, and a single with no video | g67 |
| 19-hmmtv-no-video | 8A. HmmTv before you've made one | g67 |
| 20-hmmtv-top-10 | 8B. HmmTv's Top 10 with yours on it | g67 |
| 21-hmmtv-logo | 8C. HmmTv's logo | g67 (artwork, not a screen in the game) |
| 22-week-review-first-night | 9. A video's first night | g67 |
| 23-win-on-the-telly | 10A. The win | g67 |
| 24-score-thats-all-six | 10B. The score, and that's all six | g67 |

Until g65 lands, 01's button has nothing to open. g64 should show the five places without the button, or keep its debug-only market behind it.

## 1. An empty band: g64, g65

- **Lead card** (`shadow-card-lg`): "You haven't got a band", one line on what to do, **Place an advert** (primary, full width), and "From £5. Uses 1 Band action." It's the only button on the tab.
- **New component: PlaceRow** (`place`). Five rows, one per job: a line icon, the job, "Nobody yet". Dashed on `paper-dark`, the style for anything empty. No button on them while the band is empty, so there's one obvious thing to do.
- No Chemistry, Wages or Members boxes, and no jump row, until somebody joins.
- **The other tabs (02):** the g57 ClosedNote with a black "No band" tag, what's missing, one line, and **Go to the Band tab** (primary). Suggested headings: Studio "You need somebody to record", Release "You need a song to sell", Live "You need somebody to play", Press "You need something to talk about".

## 2. Adverts: g65

- **The sheet:** two questions. **Who are you after?** Five chips (Vocals, Guitar, Bass, Drums, Keys; they fit in one row at 375 px). **Where does it go?** Three price rows (`rm-choice--cost`), each saying who reads it, how likely a reply is, in words, and how good they tend to be. A note gives the three weeks and one reply a week. Footer: price, "1 Band action", **Place it**.
- A job that's filled or already advertised: its chip is dashed and off, with the reason under the row ("There's already an advert out for a drummer.").
- **Can't afford it (04):** the g57 pattern. The row goes dashed, says "£8 short" instead of the price, and a line underneath says what you have.
- **Result slip:** **Placed** · "Drummer wanted, in the local paper. See who writes in next week."
- **Running (05, 06):** the place turns from dashed to solid (`place--ad`), with an outlined "Advert running" label, where it is, three blocks for the weeks and "2 weeks left" in words. If nobody wrote last week it says so.
- **Part-built (06):** members first, then running adverts, then empty places, which now each get their own **Advertise** button (it opens the sheet with that job picked). The Chemistry, Wages and Members boxes appear with the first member.

## 3. Applicants: g65

- **New component: ApplicantCard**, a DecisionCard with a person in it: black "Applicant" tag, deadline stamp "Answer this week", name (26 px) and role badge, which advert they saw, Skill and Star as bars with their numbers, two boxes (Wants, Known for), then **their letter** in reading-size italics on a paper panel.
- **Take them on:** "They join today, wages start this week and the advert comes down."
- **Turn them down**, with the "If ignored" tape: "Gone for good. Somebody better might write next week."
- **The job's filled (08):** Take them on goes dashed and off, with the reason inside it: "You've already got a drummer. Let Dot go first, on the Band tab."
- Result slips: **Hired** · "Dot starts today. So do the complaints." and **Turned down** · "Dot's gone. The advert's still up."
- Several traits: list them in the Known for box, one per line.
- **Nobody replied (09):** a week review card with an "Adverts" tag, "Nobody wrote in", one line of story, and a row per advert with its weeks left or "Advert's over". When some adverts got replies and some didn't, use the same card headed "The post" and say so on each row.

## 4. Image: g66

**New component: ImageHypePair** (`pair`). Image and Hype always appear together, one bar above the other, because the point of Image is what it does to Hype.
- **Image:** the number (24 px), a word, a 16 px ink bar. Words (thresholds for `tuning.json`): under 40 "Whatever they turned up in", 40 to 59 "Starting to look like a band", 60 and over "Ready for the telly".
- **Hype:** the same bar, plus how far it can go: a red line at the limit, ink stripes beyond it, and "Stops at 55" in words. At Image 60 or more the line and stripes go and it says "Nothing holding it back".
- **The line underneath:**
  - Held back: a red-bordered box, "**Your hype can't go above 55 until you look better.** Another gig won't help. A new look will."
  - Not there yet: "At this Image, hype stops at 84. You're not there yet."
  - No limit: "Image is 60 or more, so hype can go as high as you can push it."
- `role="meter"` on each bar, with the word and number read out.
- **Where it goes:** the Look section (12, 15) and the brief sheet (11), with a **Sort out the look ›** button that jumps to the section. The held-back line also goes in the week review whenever the limit stopped hype that week.
- **Not in the status bar.** At 375 px there's no room for a sixth thing.

## 5. Sorting out the look: g66

**Where:** a second section on Band: **Lineup · Look**. Summary: "Image 15".
- **The section:** the current look's picture, its name and line, the Image and Hype pair, and one button. Before the first change the picture is two dashed outlines, "No look yet", and the button is primary (**Sort out the look**). Afterwards it's secondary (**Change the look**).
- **One sheet, one decision.** Two price rows: **Hire a stylist** and **Do it yourself**.
  - **Do it yourself (13)** opens the six pictures straight underneath, three across. Your sound is named above them. Each picture says "Suits you" in bold, or which styles it does suit. Tap one, tap **Wear it**.
  - **Stylist (14):** no pictures, because they choose. Footer: £2,500, **Hire them**.
- A note says a new look replaces the old one even if it's worse, and that Image slips by 1 a week.
- **Result slip (15):** **New look** · "Image 15 → 52. Hype can go up to 92 now." If it got worse: "Image 48 → 22. Hype stops at 62 now." A gloriously right one gets its own line from the text file.
- The bars grow or shrink to the new number (300 ms). With reduced motion they're simply there.
- **That's all of it.** No garments, colours or outfits per member.

**New component: LookPicker** (`lookgrid`, `lookpick`): radio buttons with pictures. The selected one turns yellow with a hard shadow and `aria-checked`.

## 6. The six looks: g66

| File in `art/` | Look | Suits | Line |
| --- | --- | --- | --- |
| look-charity-shop.svg | Charity Shop | Indie, punk | Nothing fits. That's the idea. |
| look-leather-and-studs.svg | Leather and Studs | Metal, rock | Squeaks when they walk. |
| look-shoulder-pads.svg | Shoulder Pads | Pop, rock | Doors become a problem. |
| look-frills-and-eyeliner.svg | Frills and Eyeliner | Pop, indie | Pirates, but sad about it. |
| look-safety-pins.svg | Safety Pins | Punk, metal | Do not hug. |
| look-matching-jumpers.svg | Matching Jumpers | Pop | Somebody's nan was very quick. |

- Every style is suited by at least two looks, so nobody is stuck with one answer.
- Each is a single SVG, 5 to 11 KB (about 50 KB for all six), `viewBox="-4 -8 208 248"`, transparent background, no fonts, filters or ids, so several can go on one page. Drawn from scratch, and not based on any real performer.
- Use them at 100 px tall or more. They're still readable at 60 px (bottom of screen 16).
- Each file has its own `aria-label`. In the picker, hide it (`aria-hidden`) and let the button's name speak.
- The picture is of the look, not of the band's actual members.

## 7. Making a video: g67

- **On each single's card, a new strip** (`vid`) under the stat boxes: "No video" with **Make a video**; "In production" with who's making it, what's in it and the week it airs, and an outlined "Filming" label; "#3 on HmmTv" with its move while it's on air; "Off HmmTv" when it has faded.
- **The sheet:** the single's name and "Image now: 49", then in bold "**A video keeps today's Image for good.** If the look needs sorting out, do that first." Then **Who makes it?** (three price rows) and **What happens in it?** (three radio rows, no price). Footer: price, "1 Release action", **Roll cameras**.
- **Result slip:** **Rolling** · "Kiosk Romance is being filmed. On HmmTv next week."

## 8. HmmTv: g67

**Where:** a new last section on Release: **Ready · Deal · Singles · HmmTv**. Summary: "No video yet" or "You're #3". Write the name as **HmmTv** everywhere, even where the style would put it in capitals (`text-transform: none`).
- **New component: VideoChart** (`hmm`, `hrow`): a black header with the logo and the week, then ten rows: place (26 px), act, what happens in the video, and the move ("▲ 2", "▼ 1", "=", "New"). Your row is yellow with a "You" tag; the rival's rows carry a "Rival" tag. The tags do the work, so it doesn't rely on colour.
- **Above it:** your best video on air (title, weeks on air, place at 44 px). With none, a dashed card, "You're not on it", with **Make a video** for the latest single that can have one. With no single out, the button becomes **See what's ready**.
- The move column has a spoken version ("Up 2").
- **The logo** (`art/hmmtv-logo.svg`, and `-on-ink` for black backgrounds): an old portable television with the whole name on its yellow screen, two dials and a speaker down the side, little legs, and a rabbit-ear aerial fixed to the top that makes a pair of raised eyebrows. At least 38 px tall (58 px in the chart header and on the first night card). The lettering is drawn as shapes, so it needs no font and works inline or in an `<img>`.

## 9. First night: g67

A week review card: "First night" tag and the logo, the video's title with a "New at #5" tape, a line from the presenter in reading text, then three rows: copies sold this week against last week, the single's chart move, and hype. A note says it keeps selling while it's on air.

## 10. Winning, and finishing the game: g67

**The win (23):** the g48 win moment as a **television**. Same dark screen, timing and action bar, with a set in place of the newspaper:
- V-shaped aerial, thick black screen surround, two knobs and a speaker grille; the red offset shadow stays;
- on the screen, four of the band under a big number one, with HmmTv's logo in the corner. It's built from the Frills and Shoulder Pads drawings. It isn't matched to the player's look, to keep this simple;
- underneath, still on the screen, "Number one, week 24", the headline at 52 px (**Top of the World**) and one line of story;
- the **Level won** stamp sits on the speaker grille, clear of the words.
- **Motion:** the picture opens from a thin bright line, like an old set warming up (0.45 s), then the stamp lands. With reduced motion everything fades in together.
- Losses use the existing quiet clipping, with g64's words.

**That's all six (24):** the score screen, with a black card straight under the number where Next level would lead: "The end" tape, **That's all six** (44 px), two lines, your best score on each level (any difficulty) and the total. How the score added up moves below it. Action bar: **Keep playing** and **Back to title** (primary).
- Shows on any win of level 6. A level with no score yet shows "–" and isn't in the total (possible in debug mode).
- "Beat the brief" isn't on the receipt for this level: there's nothing above number one. The Subtotal row stays, as in the game now; the picture leaves it out.

## New for `design/system/`

**No new tokens.**

New components: PlaceRow (`place`, `place--ad`, `weeks`), ApplicantCard, ImageHypePair (`pair`, `track`), Look section and LookPicker (`look`, `lookgrid`, `lookpick`), the video strip (`vid`), VideoChart (`hmm`, `hrow`), the television win (`telly`), and the end-of-campaign card (`six`).

Reused without change: Sheet and its footer, ChoiceRow with a price, DecisionCard, ClosedNote, ResultSlip, the receipt, the sales graph, week review cards, action bar.

## Joe's decisions (24 December 2026)

1. **Designs and the six looks approved.** g64 to g67 build from them; the table at the top says which ticket builds which screen.
2. **HmmTv's logo redrawn** as a proper television: the whole name on the yellow screen, and the eyebrows are now an old-fashioned aerial fixed to the set.
3. **Win headline: "Top of the World".**
4. **Names approved:** Kiosk Romance, Tupperware Heart and Tamsin Vole. Still to be checked against real songs and people (g64 and g67).
5. **Tickets updated to match** (g64 to g67). Each has a "Decisions from g63" section, and these gaps in their file lists are filled:
   - g64: the Release and Press tabs, the week review and `band.css`, because every tab needs a "no band" state.
   - g65: `decision.css`, for the applicant card.
   - g66: `BriefStrip.tsx` and `frame.css` in place of `objectives.tsx`. Hype isn't explained anywhere in the game today, so the Image and Hype pair is the first explanation.
   - g67: `BriefStrip.tsx` (the short goal), `frame.css` and the logo files.

**Worth knowing for g65:** a filled job with an applicant waiting (08) should be rare, because an advert stops when its job is filled. It can only happen with a reply already in the inbox.
