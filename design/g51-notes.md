# G51 notes: Christmas Number One screens (level 4)

**Approved by Joe on 22 December 2026**, with the choices listed under "Joe's decisions" at the end. This is the brief for g53 (scandals and tasks), g54 (rehab), and the date and Christmas race from g52. Anything that looks off goes back to Claude Design, not to Claude Code.

- **Screens:** `design/g51/png/` (2x pictures, 390 px wide, taken with reduced motion on; the date board is 375) and `design/g51/html/` (standalone HTML, one file per screen). As before, the HTML is a reference for measurements, not code to paste: words go in the text files, numbers in `tuning.json`.
- **Design canvas (live):** https://claude.ai/artifact/KQVijL2g45amTELhKc7oDQ
- **Look:** built from `design/system/`, g21, g31 and g38, and checked against the game as it runs today (Sibling Squabbles, 375 px). **No new colours, text sizes, spacing, borders or shadows.** Every screen was checked at 375, 390 and 430 px: no sideways scrolling, no text under 12 px, and every new button at least 44 px. The menu icon stays 40 px wide, as it is now.
- **Numbers are placeholders** (task prices, hype costs, rehab fee, bury price). g53 to g55 set them.
- **Names (approved):** Serenity Paddock (the clinic), Barnaby Sprout (the favourite), and the singles "Bells on the Bypass" and "Tinsel in the Van" (yours) and "Gravy for Two" (his). Members, *The Daily Grub* and *Britain's Got Mediocre* are from g52 and earlier.

| File | Screen |
| --- | --- |
| 01-band-tab-scandal-risk | 1A. Band tab, full length: Trouble, Restless, Busy this week, Fresh out of rehab, Behaving |
| 02-keep-busy-sheet | 2A. Keep them busy: the sheet |
| 03-keep-busy-cant-afford | 2B. The sheet with two tasks out of reach |
| 04-keep-busy-result | 2C. Booked: result slip, and the card changes at once |
| 05-rehab-both-free | 3A. Rehab section, both beds free |
| 06-rehab-confirm | 3B. The confirm step |
| 07-rehab-one-taken | 3C. One bed taken, with the result slip |
| 08-rehab-both-full | 3D. Both beds taken |
| 09-band-tab-member-away | 3E. The member's card while they're away |
| 10-scandal-front-page | 4A. A scandal in the inbox |
| 11-inbox-two-scandals | 4B. Two scandals in one week |
| 12-week-review-two-scandals | 4C. Week review with two scandals |
| 13-week-review-clean-week | 4D. Week review, clean week |
| 14-the-date | 5. The date and countdown: now, proposed, and six moments in the level |
| 15-christmas-race | 6A. Christmas race, week 17 |
| 16-christmas-race-no-single | 6B. You haven't got a single out |
| 17-christmas-race-states | 6C. Week 19 (behind, ahead), Christmas week, nothing recorded |
| 18-christmas-win | 7. The win moment |

## 1. Scandal risk (Band tab): g53

**Where:** on every member card, under the quote and above the bars, because on this level it's the first thing you look for.

**Components used:** member card, the block meter from g31 (three blocks), outlined tape.

**The risk box** (`rm-risk`): paper fill, 2 px ink border. Top to bottom:
- label "Next week's paper";
- the state in `section` (22 px) with three 14 px blocks beside it;
- one `note` line saying why.

| State | Blocks | Word | Why line (example) |
| --- | --- | --- | --- |
| Behaving | 1, ink | ink | "Ego 80, and there's a gig to play." |
| Restless | 2, `warn` | `warn-text` | "Ego 88. This week's gig takes the edge off." |
| Trouble | 3, `accent-text` | `accent-text` | "Ego 94 and a party animal. This week's gig only halves it." |
| Busy this week | 0 | ink | "Judging a vegetable show. No risk." |
| Fresh out of rehab | from the real number, usually 1 | as above | "Wearing off. Back to normal by week 18." plus an outlined "Fresh out of rehab" tape |

- **It never relies on colour:** the word and the number of filled blocks each say it alone.
- "Fresh out of rehab" is a tape, not a sixth state. The meter keeps telling the truth as the effect wears off.
- The why line uses only what the roll uses (ego, traits, what they did this week), so it teaches the rule.
- `role="meter"`, 0 to 3, `aria-valuetext` set to the state.
- When a booking changes the state, the blocks change straight away. A newly filled block grows in from the left over 300 ms, as on the feud meter; with reduced motion it's simply there.
- **Buttons:** Keep busy (wide) and Manage. Both secondary: five red buttons on one page would mean none of them stands out.
- **Section summary:** the worst news first: "1 in trouble", else "2 restless", else "All behaving". With someone away: "1 away".
- The Hire market button isn't shown. The line-up is full and under contract, so there's nothing to do there.

## 2. Keep them busy (Band tab): g53

**Components used:** Sheet, ChoiceRow with a price on the right (`rm-choice--cost`), a fixed sheet footer (`rm-sheet__foot`), ResultSlip.

- **The sheet:** title "Keep Dane busy", one line saying what a task does and doesn't do, then the four tasks as radio rows: name, side effect in words, price on the right ("Free" when it is).
- **Footer:** the chosen task's price and "1 Band action" on the left, **Book it** (primary, 52 px) on the right. It's fixed to the bottom of the sheet, so on a short phone the tasks scroll and the button doesn't.
- **Can't afford it:** the row goes dashed on `paper-dark` and says how much you're short ("£590 short"). It can be read but not chosen. The first affordable task is selected.
- **No actions left:** Keep busy is disabled on the card, with "No Band actions left this week." under it.
- **Result slip:** **Booked** · "Dane is judging a vegetable show. Out of the paper next week."
- Hints describe hype and mood in words, following the DecisionCard rule. Only prices are exact.

## 3. Rehab (Band tab section): g54

**Where:** a second section on Band, so the tab gets a jump row: **Lineup · Rehab**. One section open at a time, as elsewhere. Summary: "2 beds free", "1 bed free", "Full".

**Components used:** Section, jump row, Card, Sheet, chips, StatBox, ResultSlip, the g31 away card.

- **The clinic card:** name, one line, then the two beds side by side. A **free** bed is dashed with an empty bed drawn in it. A **taken** bed is solid, `paper-dark`, with someone asleep in an eye mask, their name, and "Back week 16, 23 Nov".
- **Send someone** (primary) with its cost beside it. When it's disabled the reason takes the cost's place: "Both beds taken. Next one: week 16." or "No Band actions left this week. The bed will keep."
- **Confirm step:** who's going (chips, each with their current risk; from a member's Manage sheet, that member is already chosen), then Fee, Away and Back as stat boxes, then "While Dane's away":
  1. what the band is missing ("No singer");
  2. anything already booked, by name and week;
  3. what they can't do, and that wages are still due.

  Last line: "No early exit." Buttons: **Not now** and **Send Dane**.
- A second stay shows "3 weeks" in the Away box, and the person's chip says "Been once", so the longer stay isn't a surprise.
- **Someone already busy this week can't go** (training, an interview or a task). Their chip goes dashed on `paper-dark`, says "Busy" and can't be picked, and a `note` line under the chips says why: "**Big Tony can't go:** busy until week 15." With more than one, name them all on the same line. If you came from that member's own Manage sheet, Send to rehab is disabled there with the same words.
- **Result slip:** **Checked in** · "Dane is at Serenity Paddock. Back in week 16."
- **Card while away:** the g31 away style (dashed, `paper-dark`, black "Away" tag), Due back and Away for, and a line on what the band is missing. No bars, risk box or buttons. The role badge turns ink here, because red on `paper-dark` is too faint (3.8:1).
- **Tone:** the jokes are the gift shop, the mint on the pillow and the press release. Nothing about why anyone is there.

## 4. A scandal that hurts (inbox and week review): g53

**The front page** (a DecisionCard variant, `rm-front`), top to bottom:
- Scandal tag and an **"Answer this week"** deadline stamp;
- *The Daily Grub* masthead;
- the headline at 44 px (the `stamp-xl` size, in ink);
- a picture with a deadpan caption;
- the story, one or two sentences;
- **the hype box:** ink, "Say nothing and hype goes 78 → 70" with **−8** at 44 px. It sits above the choices, so the damage is clear before you pick;
- three choices, each with its cost on the right (−8 hype, −5 hype, £6,000). "If ignored" sits beside Say nothing.

The card stays flat and carries `shadow-urgent`: it runs below the fold, so the slant rule applies.

- **Hype costs are exact here.** Hints normally describe the feel, but on this level hype is the price, and prices are exact.
- **The picture is optional.** Two are drawn (swan, golf buggy). If the other six don't get one, leave the figure out and nothing else changes.
- **Two scandals:** a line above the stack gives the total ("Ignore both and hype goes 78 → 62"). The second card's edge shows behind, and the position line reads "1 of 2 · swipe for the other scandal". The hype box on the second card starts from wherever the first answer leaves you.

**Week review:** a new first card, **In the paper**.
- **Scandals:** a small clipping for each, then "Ignore both and you lose −16 hype" and when to answer by. With one scandal, one clipping and "Ignore it and you lose −8 hype".
- **Clean week:** the front page is about someone else ("Man finds glove"), then "Nobody was in the paper" and "Si is suspicious." in reading text, with Clean weeks and what they're worth in points so far.

## 5. The date (every tab): g52

**The answer:** the date goes in the status bar, and the countdown goes in the brief strip. Both keep their height.

**What gives way at 375 px** (there's about 144 px for week, cash and hype today):
1. **"/20" goes.** The countdown says it better.
2. **"Wk 14" becomes the small label** and the date is the 20 px value: "9 Nov".
3. **End week loses its ›, on every level.** That frees 10 px, which is what makes the widest case ("30 Nov" with £100,000) fit.
4. **Columns take the width they need** instead of fixed shares.
5. **"0%" goes** from the brief strip. It means nothing before week 20, and the countdown takes its place.
6. **"5 actions left" becomes "5 left"**, as on Sibling Squabbles.

**Brief strip:** "Christmas No. 1", then the countdown in a black tag, then "5 left ›".
- "19 weeks to go" down to "1 week to go", then **"Christmas week"** in week 20, when the tag turns `accent-text`. The words change too, so it isn't only colour.
- From week 17, once a single is charting, the goal reads "Christmas No. 1 · now #4".
- The strip's `aria-label` says all of it in words.

**Only on levels with a calendar.** Others keep "Wk 7/20". In free play the date carries on (28 Dec, 4 Jan) and the strip uses the g38 free play version, with no countdown.

## 6. The Christmas race (Release tab): g52

**Where:** from week 17, a new first section on Release. Jump row: **Race · Ready · Deal · Singles**.

**Components used:** Section, jump row, Card, the countdown tag from the brief strip, ChartMove words from g38.

- **The card:** "Decided 21 Dec" and the countdown tag, then two halves side by side: yours on `card`, his on `paper-dark`, with a red "v" on the join. Each has the single, chart place (44 px), the week's move and one `note`. One line underneath says where things stand.
- **Favourite not out yet** (weeks 17 and 18): "Not out yet · Out 14 Dec, week 19". The date is no secret, so the player can plan round it.
- **You haven't got a single out:** a dash, "You can't win a race you're not in.", the last week that still works (a one-week lead means booking by week 19), and one button. **See what's ready** opens the Ready section; with nothing recorded it becomes **Go to the Studio**.
- **Week 20:** the tag turns red and the line reads "This is the one. End the week and the Christmas chart comes out."
- **Section summary:** "You're #4" or "Not entered".
- After week 20 (free play) the section goes.

## 7. The win moment: g53

The g38/g48 win screen with four festive changes. Layout, timing and action bar are the same.
- "Christmas edition" in the masthead, and the headline **"Five egos, one number one"**.
- **The picture:** the five of them in paper hats round the gold disc, all glaring in different directions, under some bunting. Caption: "The band, yesterday, sharing a cracker".
- **Zine snow:** torn paper, crosses and asterisks in `card`, `tape` and `accent` on the ink background, behind the page. It falls once after the page lands and then stays put. With reduced motion it's simply there.
- **The Level won stamp** moves to the bottom right corner of the page, so it doesn't cover the picture.

The text on the picture is fixed, so this one is drawn for this level and isn't a reusable part. Added to g53 on 22 December 2026.

## New for `design/system/`

**No new tokens.** One new use of an existing size: `stamp-xl` (44 px) in ink for a scandal headline.

**New components:**
1. **RiskBox** (`rm-risk`, `--behaving`, `--restless`, `--trouble`): label, state, three-block meter, reason.
2. **ChoiceRow with a price** (`rm-choice--cost`, `rm-choice__cost`), including the "short" state.
3. **Sheet footer** (`rm-sheet__foot`): a fixed bottom row for a sheet with one main action.
4. **Bed** (`bed`, `bed--taken`): rehab only.
5. **Front page** (`rm-front`): a DecisionCard variant for scandals on levels with `trouble`.
6. **Clipping, small** (`clip`): week review.
7. **Countdown tag** (`rm-count`, `rm-count--final`): brief strip and race card.
8. **Dated status bar** (`rm-status--dated`).
9. **Race card** (`race`): Release tab.

## Joe's decisions (22 December 2026)

1. **Designs approved.** g53 can start once g52 is done.
2. **Names approved:** Serenity Paddock, Barnaby Sprout, "Bells on the Bypass", "Tinsel in the Van" and "Gravy for Two".
3. **Someone who's busy this week can't go to rehab,** and the screen has to say so (label added to screen 06).
4. **End week loses its › on every level,** not only this one.
5. **The festive win screen is built in g53.**
