# G57 notes: Final World Tour screens (level 5)

**Approved by Joe on 22 December 2026**, with the changes listed under "Joe's decisions" at the end. This is the brief for g58 (the level and back catalogue), g59 (lessons), g60 (the tour) and g61 (the crew). Anything that looks off goes back to Claude Design, not to Claude Code.

- **Screens:** `design/g57/png/` (2x pictures, 390 px wide, taken with reduced motion on) and `design/g57/html/` (standalone HTML, one file per screen). As before, the HTML is a reference for measurements, not code to paste: words go in the text files, numbers in `tuning.json`.
- **Look:** built from `design/system/`, g21, g31, g38 and g51. The Christmas Number One screenshots weren't attached, so this follows the approved designs rather than the running game. **No new colours, text sizes, spacing, borders or shadows.** It uses the g38 sizes already approved (reading text, the 52 px action bar button). Every screen was checked at 375, 390 and 430 px: no sideways scrolling, no text under 12 px, and every new button at least 44 px. The menu icon stays 40 px wide and the brief strip 34 px, as now.
- **The slant rule** is followed: long boxes (cards, the booking forecast, the week review, the win newspaper, the loss clipping) are flat. Only stamps, tapes and buttons tilt.
- **End week has no ›**, as decided in g51.
- **Numbers are placeholders**, taken from the tickets where they exist (teacher prices, crew wages, leg lengths, refunds under 5 out of 10). g62 tunes them. The tour money on screens 13, 14, 18, 23 and 25 adds up from one leg to the next.
- **Names used:** the four members, Morrie Glass and the six old hits come from g58's drafts (the drummer is now **Mona Eliza**, and one hit is now **"Party Like It Is 1989"**). New here, approved by Joe: **Pat Kettle** (tour manager), **Clive Hum** (sound engineer), **Big Dougie** (roadie), and the venues **The Old Gasworks** (Rotterdam), **Le Grand Hangar** (Lyon), **Halle Nord** (Düsseldorf) and **The Harbour Shed** (Copenhagen). Real cities only. g60 must check the venue names aren't real venues in those cities before using them.

## Which ticket builds what

| File | Screen | Built in |
| --- | --- | --- |
| 01-band-tab-rust | 1A. Band tab, full length: all four very rusty | g58 (rust bar), g59 (Lesson button) |
| 02-rust-three-stages | 1B. Rust bar: very rusty, halfway back, back to their best | g58 (bar and words), g59 ("Nothing left to teach") |
| 03-lesson-sheet | 2A. Book a lesson: the sheet | g59 |
| 04-lesson-cant-afford | 2B. A teacher they can't afford | g59 |
| 05-lesson-booked | 2C. Result slip and "Lesson this week" | g59 |
| 06-week-review-lessons | 2D. Week review: what came back | g59 |
| 07-crew-nobody | 3A. Crew section: nobody hired | g61 |
| 08-crew-confirm | 3B. Hiring: the confirm step | g61 |
| 09-crew-one-hired | 3C. One hired, with the result slip | g61 |
| 10-crew-all-three | 3D. All three | g61 |
| 11-crew-let-go | 3E. Letting one go | g61 |
| 12-tour-before | 4A. The tour before it starts | g60 |
| 13-tour-halfway | 4B. Halfway round, home between legs | g60 |
| 14-tour-finished | 4C. The tour finished | g60 |
| 15-book-leg | 5A. Booking a leg | g60 (the forecast's crew line: g61) |
| 16-book-leg-warnings | 5B. Room too big, pace too hard, a home gig in the way | g60 |
| 17-book-leg-no-crew | 5C. "You can't set off without a crew" | g61 |
| 18-on-the-road | 6A. On the road (Live tab) | g60 |
| 19-pull-show | 6B. Pulling a show | g60 |
| 20-on-the-road-back-out | 6C. On the road, with Barry's back out | g60 |
| 21-band-tab-on-tour | 7B. Band tab on tour, and the back-out card | g60 |
| 22-studio-shut-on-tour | 7A. What's shut while away (Studio tab) | g60 |
| 23-week-review-tour-money | 8. Tour money in the week review | g60 |
| 24-back-catalogue | 9. Old hits (Release tab) | g58 |
| 25-win-last-night | 10A. The win: the last night | g60 (the tour objective decides the win) |
| 26-lost-founder-left | 10B. Lost: one of the four has left | g58 (adds `founderLeft`) |
| 27-lost-tour-loss | 10C. Lost: the tour finished at a loss | g60 (adds `tourLoss`) |

Nothing here is left without a ticket. Two pieces need two tickets in turn: the member card (g58 draws the rust bar, g59 adds the Lesson button and its states) and the booking screen (g60 builds it, g61 adds the no-crew refusal and the crew line under the tiredness forecast). The week review line for royalties (g58) and the back-out card in the week review (g60) use the existing review card with no new parts, so they're described below rather than drawn.

## 1. How rusty they are (Band tab, member card): g58, g59

**New component: RustBar** (`rm-rust`). On this level it replaces the Skill bar on the member card and sits under the quote, full width, because it's the first thing you look at. Star, Ego, Stamina and Mood stay as the usual small bars underneath.

- **Top line:** "Skill", the number now (22 px), "· best 88", and the stage word on the right.
- **The bar** (16 px tall, 2 px ink border): solid ink from 0 to their skill now; **diagonal ink stripes** from there to their best (the rust); a tall 3 px ink line at their best that sticks out above and below the bar; plain card colour after it.
- **A small key** under the bar: Now · Rust · | At their best.
- **Three stages, in words** (thresholds are placeholders for `tuning.json`):
  - **Very rusty:** under half their best.
  - **Halfway back:** half their best or more.
  - **Back to their best:** at their best. The stage word becomes a yellow tape, the stripes disappear, and Lesson is switched off with "Nothing left to teach: she's back to her best. Shows keep her there."
- **Never relies on colour:** it's only ink, and the word, the two numbers and the stripes each say it alone.
- `role="meter"` with `aria-valuetext` such as "Skill 24, at their best 85. Very rusty".
- When a lesson or show adds skill, the solid part grows (300 ms, as on the feud meter). With reduced motion it's simply there.
- **Buttons on the card:** Lesson (wide, secondary) and Manage. On this level Lesson replaces the usual Train button (g59). Disabled states carry a reason under them: "One lesson a week", "Nothing left to teach", "On tour".
- **Section summary:** "All four rusty", then "2 rusty", then "All back to their best".
- The Hire market button isn't shown: the line-up is the four founders.

## 2. Lessons (Band tab): g59

**Components used:** Sheet, ChoiceRow with a price (`rm-choice--cost`, from g51), sheet footer (`rm-sheet__foot`, from g51), RustBar, ResultSlip, outlined tape, week review card.

- **The sheet** ("Book a lesson"): the member's role and name, their RustBar, one line on how lessons work ("One lesson a week each. It finishes when the week ends, so you'll see what came back in the week review."), then the three teachers as radio rows: name, what it gives in skill points and as a share of the gap, the catch, and the price on the right.
- Under the rows: the forecast for the chosen teacher ("Skill 24 → about 39 by the end of the week. A little stamina goes too.").
- **Footer:** price and "1 Band action" on the left, the member's name under it, **Book it** on the right.
- **Can't afford it (2B):** the row goes dashed on `paper-dark`, says how much you're short ("£200 short") in place of the price, can't be chosen, and a line under the rows says why ("Retired session player: you have £400. Their fee is £600."). The first affordable teacher is selected.
- **The eleven-year-old's catch** is said plainly in the row: "Mood drops: it's humiliating."
- **Result slip:** **Booked** · "Gordon's with the session player. See what comes back at the end of the week."
- **The card that week (2C):** an outlined "Lesson this week" tape under the name; Lesson disabled with "One lesson a week: he's with the session player. Back to it next week."
- **Week review (2D):** a "Lessons" card. One row per lesson: name, who taught them, skill before → after on the right, and their line for that stage in italics (and "Mood dropped." for the eleven-year-old). A last row for shows that week: "Thursday's gig at The Anchor · Everyone on stage · +2 each". One line of reading text to finish.

## 3. The crew (Band tab section): g61

**Where:** a second section on Band, so the tab gets a jump row: **Lineup · Crew**. Summary: "Nobody hired", "1 of 3", "2 of 3", "All three".

**New component: CrewSlot** (`crew`).
- **Nobody in the job:** the dashed `paper-dark` style used for empty things (as the free rehab bed): job title, "Nobody", what they do in one line, the weekly wage and **Hire**.
- **Hired:** a normal card with a yellow "Hired" tape: job, their name (22 px), their one-line history in italics, what they do, the wage and **Let go**.
- **Top of the section:** with nobody hired, a "No crew" line: "You can't set off on tour without at least one. Nobody in the band can lift an amp, or knows which city they're in: they haven't planned their own tea since 1983." Once anyone is hired: "Crew wages: £500/wk, at home and away. Away weeks count in the tour money; home weeks come out of cash."
- **The confirm step (3B):** a sheet with their name, history, three stat boxes (Wage, Starts, Costs: 1 action), then "What she does" and "What it costs", the second saying plainly that wages start now and run at home too. Buttons: **Not now** and **Hire Pat**.
- **Result slip:** **Hired** · "Pat Kettle starts this week. She's already made a list."
- **Letting go (3E):** a small sheet: Saves £350/wk, Costs Nothing, what changes (travel goes back to full price), **Keep him** and **Let him go**. In the middle of a leg, Let go on the card is disabled with "Not in the middle of a leg: he's driving. Let him go when you're home."

## 4. The tour (Live tab section): g60

**Where:** a new first section on Live, so the jump row is **Tour · Gigs · Merch**. Summary: "Not started", "2 of 4 done", "All 4 done". The stamp row shows a tape for where the band is: "Home", "On tour" (black tag) or "Tour done".

**New components: TourCard and TourLegs** (`leg`, `leg--done`, `leg--next`, `leg--todo`, `hop`).
- **The tour card:** "Tour money so far" at 44 px (with a minus sign and `accent-text` when it's down), a one-line note, and three stat boxes (Legs, Weeks away or Weeks left, Finish by).
- **The legs,** in order, joined by a dotted line: a numbered square, the leg name, "2 weeks away · travel: medium", and on the right a black **Done** tag with that leg's profit, a yellow **Next** tape, or "To come". Done legs are `paper-dark` with an ink number; legs to come are dashed. The words say the state, so it never relies on the fill.
- **The last week it can all be finished by:** before the tour, "Latest you can set off: week 18, if you go straight round with no breaks." Between legs, on the next leg's row: "Set off by week 22 to fit everything in." Both are worked out from the weeks left and the legs still to go.
- **Before (4A):** money £0, **Book Britain and Ireland** (primary, full width) under the legs.
- **Halfway (4B):** "Between legs. Go straight on next week, or stay home a while for lessons and rest. Book when you're ready." Straight on simply means booking with next week as the start.
- **Finished (4C):** all four done, the total, and Shows and Refunds boxes. In practice the win moment shows first; this is what Live looks like afterwards, in free play.

## 5. Booking a leg: g60, g61

**A full screen, not a sheet** (it's long), with the g38 action bar: **Back** and **Book Europe · £4,800** (the cost up front is on the button).

Top to bottom:
1. "Leg 2 of 4 · 1 Live action" and the title stamp.
2. **When do they set off?** Four week chips (next week to four weeks ahead), then "Away weeks 10 and 11. Home in week 12."
3. **A clash, if there is one (5B):** a red-bordered box: "Clash · Home gig at The Anchor, week 10. You can't be in two places. Cancel it first." with **Cancel The Anchor gig**. Book is disabled until it's sorted, with "Can't book yet: cancel the gig at The Anchor first." above the bar.
4. **Where do they play?** Three venue sizes as price rows (capacity, whether the band is good enough in words, takings a night on the right).
5. **How hard?** Two chips: 1 show a week, 2 shows a week.
6. **Before you book:** Up front, Shows, Likely takings, Good enough? ("Just. Skill 48 against the room's 45. A bad night could mean refunds." or, in red, "No. Skill 48 against the room's 70. Shows under 5 out of 10 give money back, and at 1 they give all of it.").
7. **Tiredness by the last night:** one row per member: name, a bar of their stamina at the last night, "52 → 31", and a word: Fine, Tired, Very tired, or **"Done in. Below 15 he may put his back out."** Under 15 the bar is striped red and the words go `accent-text` and bold, so it's clear without colour. Then, from g61, the crew line: "With your tour manager: 40% less tired than without one."

**No crew (5C), g61:** the forecast is replaced by a dashed box with a black "No crew" tag: "You can't set off without a crew. Nobody in the band can lift an amp, or knows which city they're in: they haven't planned their own tea since 1983. Hire at least one: a tour manager, a sound engineer or a roadie." and **Hire crew** (opens Band, Crew). Book is disabled with "Can't book yet: hire at least one crew member."

Everything on this screen updates as soon as a chip or row changes.

## 6. On the road (Live tab): g60

- **A black "On tour · Europe" strip** at the top of the section with "Home week 12".
- **Section** "Europe · leg 2 of 4", summary "Week 2 of 2", then three stat boxes: Takings, Tour so far, Shows.
- **New component: DateRow, with travel between** (`date`, `date--played`, `date--pulled`, `travel`): week and day, city (18 px), venue and capacity, and on the right:
  - **played:** the review score ("7.4/10") and the money. A show with refunds says so in its note line: "Refunds −£3,100: they wanted their money back";
  - **to come:** a **Pull** button;
  - **pulled:** a black "Pulled" tag on a dashed row.
  - Between dates, a dotted line and the travel: "Overnight coach · 380 miles".
- **Tiredness:** the same rows as the booking forecast, "now → by the last night".
- **Pulling a show (6B):** a sheet, "Pull Düsseldorf?": the date and venue, three boxes (Fee £1,500, Hype −3, Stamina +12 each), "Everybody gets a night off. The fee counts in the tour money. You can't undo it." **Keep it** and **Pull the show**.
- **A back goes out (6C):** it happens when the week ends, so the week review reports it (a normal review card: "Barry's put his back out. Lifting his own amp, against advice."). After that, his tiredness row reads "Out: put his back out. Misses the rest of this leg, fine by week 12." in red, and the shows still to come say "Without Barry: no bass". No result slip: slips are only for things the player taps.

## 7. What's shut while they're away: g60

**New component: ClosedNote** (`rm-closed`), used everywhere something is off because of the tour:
- a dashed `paper-dark` box with a black **On tour** tag and "Home week 12";
- what's shut, in the section heading size: "The studio's shut", "Home gigs are off";
- "Back home in week 12." and what still works: "Interviews, releases, gifts and the inbox still work."

Where it appears:
- **Studio tab (7A):** at the top, in place of booking a session. Songs can still be listened to.
- **Live tab, Gigs section:** "Home gigs are off. You can book them again from week 12." (bottom of 6A).
- **Band tab (7B):** buttons stay where they are but are disabled, with one line under them in the same words: "On tour: lessons and rest are off until you're home in week 12."
- The tab's stamp row shows the black "On tour" tag on every tab while they're away.

**The back-out card (7B):** the member's card in the g31 away style (dashed, `paper-dark`, role badge in ink), a black "Out" tag, "Put his back out" at 22 px, one line on how, then Misses (2 shows) and Back (week 12). No bars or buttons. Tone: a mild, everyday injury. They're fine by the time they're home.

## 8. Tour money (week review): g60

The first review card after a leg ends: the g38 receipt with a black "Tour money" tag and the leg's name.
- **Lines:** Tickets (shows played), Tour merch, **Refunds** (in `accent-text`, with which shows and their scores), Travel (paid up front, week N), Crew wages (weeks, crew), Band wages (weeks away), Pulled shows (which).
- **This leg** under a heavy rule, then **Tour so far** with "Must end above £0".
- **Refunds sting:** a second card straight after, with a red border, a red "Refund" rubber stamp and the amount at 26 px, a quote from a ticket holder in reading text ("They played Motorway Woman twice. Neither time was Motorway Woman."), and one line on the rule: "A show under 5 out of 10 gives money back; at 1 it gives all of it." It only appears when there were refunds.

## 9. The back catalogue (Release tab section): g58

**Where:** a new last section on Release: **Ready · Deal · Singles · Old hits**. Summary: "£1,410 this week".
- Two boxes at the top: **This week** and **Tour lift** (×1.4 with ▲ or ▼), then one line on how it works ("Roughly covers the wages. It won't pay for the tour.") and what last lifted it ("Lifted by: Rotterdam, 7.4 out of 10").
- **New component: HitRow** (`hit`): title (18 px), year, this week's money, and a move in words and arrows: "▲ Lifting", "= Steady", "▼ Slipping" (in `accent-text`).
- The week review gets one line, in the existing review style: "Old hits paid £1,410 this week (lift ×1.4)."
- **Royalties don't count in the tour money,** so this section never says they do.

## 10. Winning and losing: g58, g60

**Win (10A), g60:** the g38/g48 win moment, unchanged in layout and timing:
- masthead "Farewell tour edition", headline **"Last night. Probably."**;
- one line under the headline: "Promoter Morrie Glass calls it 'the final farewell' and has already booked the next one.";
- **the picture:** all four on a big stage under three spotlights, a red "Farewell tour · again" banner above them, drawn in the game's two colours. Caption: "All four, last night, playing the same song at the same time";
- the **Level won** stamp sits on the picture's lower right corner, as in g38, so it covers neither the headline nor the caption;
- under the page: "Level won" and "Tour profit +£27,650 · all four home".
- The picture is drawn for this level only (like the Christmas one), not a reusable part. The page is flat (slant rule).

**Lost, one of the four has left (10B), g58:** the g38 quiet loss: "Level lost" stamp in ink, a flat clipping from page 41 ("Guitarist quits farewell tour to start his own farewell tour"), two boxes (Who left, His mood) and "All four have to finish. A founder can't be replaced, so the level ends the week one leaves."

**Lost, the tour finished at a loss (10C), g60:** the same layout: "Farewell tour comes home £4,100 short", boxes Tour money (−£4,100, in `accent-text`) and Needed (£0 or more), and "Judged when the last leg ends. Only tour shows count: old hits and home gigs don't."

Both use the g38 action bar: **See the week ›**.

## New for `design/system/`

**No new tokens.** The diagonal stripes on the rust bar and the tiredness bars are drawn with existing colours (ink; accent and accent-text under 15 stamina).

**New components:**
1. **RustBar** (`rm-rust`, with `__head`, `__track`, `__now`, `__gap`, `__peak`, `__key`): member cards on levels where members have a best.
2. **CrewSlot** (`crew`, `crew--empty`).
3. **TirednessRows** (`tired`): booking forecast and on the road.
4. **TourCard and TourLegs** (`leg`, `leg--done`, `--next`, `--todo`, `hop`, `acct`).
5. **DateRow and travel** (`date`, `date--played`, `date--pulled`, `travel`).
6. **ClosedNote** (`rm-closed`) and the reason line under a disabled button (`rm-why-off`). Any future "you can't do this right now" state should use these.
7. **HitRow** (`hit`, `mv`, `mv--down`).
8. **Refund card:** a week review card with an `accent-text` border and the deadline-style stamp reading "Refund". Final World Tour only.

Reused without change: ChoiceRow with a price and the sheet footer (g51), the receipt and action bar (g38), the away card style (g31), ResultSlip, Sheet, Section, jump row.

## Joe's decisions (22 December 2026)

1. **Designs approved.** g58 to g61 build from them; the table at the top says which ticket builds which screen.
2. **Tone:** age jokes are fine. They can't carry their own gear, and they've been pampered for so long that someone else does everything for them, including knowing where they're going: they haven't planned their own tea since 1983. No jokes about memory loss (or illness, falls, hospital or dying). g61's hearing aids line and "remember which city they're in" have been rewritten in the ticket.
3. **The drummer is Mona Eliza.**
4. **One old hit is "Party Like It Is 1989"**, replacing "Carry My Amplifier" (year on screen: 1988, a placeholder).
5. **Approved as designed:** the crew names (Pat Kettle, Clive Hum, Big Dougie), the four venues (still to be checked against real venues in g60), booking a leg as a full screen, and the headline "Last night. Probably."
6. Screen 02 no longer says out loud that the bar doesn't rely on colour; the design still works that way.
