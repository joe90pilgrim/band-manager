# G31 notes: Siblings screens (level 3)

**Approved by Joe on 20 December 2026**, with the changes listed under "Joe's decisions" at the end. This is the brief for g34 (feud meter), g35 (rival band) and g36 (festivals). Anything that looks off goes back to Claude Design, not to Claude Code.

- **Screens:** `design/g31/png/` (2x pictures, 390 px wide, taken with reduced motion on) and `design/g31/html/` (standalone HTML, one file per screen). As with g21, the HTML is a reference for measurements, not code to paste: words go in `en.json`, numbers in `tuning.json`.
- **Design canvas (live):** https://claude.ai/artifact/NhhaVvKUmyXYc9GFD75b69
- **Look:** built from `design/system/` and the g21 screens. The only additions are two orange colours for the Rows state (see "New for `design/system/`"). No new sizes, spacing, borders or shadows. Everything is 12 px or bigger and every tap target is at least 44 px.
- **Names (approved):** the siblings are sisters, Leah Murphy (vocals) and Nell Murphy (guitar). The rival band The Static Lemons and their singer Dazz; the singles "Shed Life" (yours) and "Kiss Me in Croydon" (theirs); the festivals Mudbath, Pier Pressure Long Weekender, Bramley Fields and Kettle Fest. The player's own band is still named by the player. Real towns only (Frome, Swindon, Didcot, Croydon, Leeds).

| File | Screen |
| --- | --- |
| 01-band-tab-feud-meter | Band tab: feud meter at Bickering, joined to the two siblings' cards |
| 02-feud-states-compact-peace-talks | The four states, crossing into a new one, the compact brief-strip version, both Peace talks results |
| 03-band-tab-stormed-off | Band tab at On the edge: Nell has stormed off, with when she's due back |
| 04-band-tab-after-peace-talks | Band tab after Peace talks: meter back down, button used, result slip |
| 05-press-tab-rival-band | Press tab: Rival band section (singles side by side, head to head, rivalry level) |
| 06-inbox-rival-stunt-card | Inbox: a rival stunt decision card |
| 07-live-tab-festivals-apply | Live tab: festival on the plan strip, festival you're in, applying to another |
| 08-live-tab-festival-states | Live tab: waiting to hear, accepted with a slot, turned down, can apply; Applied slip |

## 1. Sibling feud meter (Band tab) — g34

**Where:** Band tab, Lineup section, between the Lineup header and the member cards. The two siblings' cards come straight after it; other members follow below.

**Components used:** Card, a new FeudMeter block (below), Button (primary), Tape, Role, Bar (`rm-bar--warn` for low mood), ResultSlip, StatBox.

**The meter card**, top to bottom:
- Label "Sibling feud · Leah and Nell", with an optional tape on the right ("Down from Rows" after talks).
- The state name in `headline` (26 px): ink for Getting on and Bickering, `warn-text` (orange) for Rows, `accent-text` (red) for On the edge.
- Four equal blocks, 14 px tall, 2 px ink border, 4 px gaps. Filled blocks are ink for Getting on and Bickering, `warn` (orange) for Rows and `accent-text` (red) for On the edge (same idea as `rm-bar--warn`). `role="meter"` with `aria-valuenow` 1–4 and `aria-valuetext` set to the state name.
- The four state names under the blocks in `label` style; the current one is semi-bold in the state's colour, the rest `ink-soft`.
- One `note` line saying how it feels ("Snide comments in the van.").
- Peace talks row: cost on the left ("1 Band action · $150"), primary Peace talks button on the right.

**Joining the siblings:** a 3 px ink rail runs down from the meter card, 10 px in from the left, with a 16 px tick into each sibling card. The sibling cards are indented 26 px to make room. Both also carry a "Sibling" tape. The rail is decoration (`aria-hidden`); the meter's label names the two members.

**The four states:** Getting on, Bickering, Rows, On the edge (1 to 4 of 4). One-line feel for each is on screen 02.

**Crossing into a new state:** this happens at End week, so it shows in the week summary, not as a slip: a "Feud" tag, "Bickering → Rows", a "Worse" (or "Better") tape, a one-line story, and the meter with the new block. With motion, the new block grows in from the left over 300 ms (`.newseg`); with reduced motion it's simply there. For the first week after a crossing, the compact meter carries a small "New" tape.

**Storming off:** the sister's card swaps to the away style: `paper-dark` fill, 3 px dashed `ink-soft` border (same as a locked level row), a black "Away" tag, one line of story, two stat boxes ("Due back · Week 9", "Away for · 2 more wks") and a line on what it means ("No gigs or recording without a guitarist. Her wages are still due."). No bars and no Manage button while away. The Members box reads "3 of 5 · 1 away".

**Peace talks:**
- Ready: primary button with its cost beside it.
- Used this week: button disabled (45 %) with the reason next to it, "Talks done this week. You can try again in week 7.", following the Button rule.
- Result slip, × to dismiss (not undoable): **Talked it out** · "Leah and Nell shook hands. Back to Bickering." or **Walked out** · "Nell left after ten minutes. Still on Rows."
- The meter card picks up a "Down from Rows" tape for the rest of the week.

**Compact version (every tab):** in the brief strip, between the goal and the actions count: the word "Feud" (15 px) and four 8 × 14 px blocks. On the yellow strip the light orange is too close to the tape, so the compact Rows blocks use `warn-text` instead of `warn`. To make room, "2 actions left" becomes "2 left" on levels that have the feud, and the goal text is cut with an ellipsis if it's still too long. The strip's `aria-label` reads the feud state out in words. It's part of the brief-strip button, so tapping it opens the objectives drawer as usual.

## 2. Rival band (Press tab) — g35

**Where:** a new "Rival band" section on Press. It comes first in the jump row (Rival · Scandals · Interviews) when a rival stunt is waiting for an answer, following the "answers first" rule; otherwise it goes after Scandals.

**Components used:** Section, jump row, compact DecisionCard row (`shadow-urgent`), Card, StatBox, Tape, the FeudMeter block reused for rivalry level.

**Contents:**
- A waiting rival stunt as the usual compact row, with "Rival stunt · The Static Lemons" as a label above the headline.
- The rival card: "Your rivals" label, band name (22 px), what they are and where from, a tape on the right ("They're ahead" / "You're ahead").
- Singles side by side in two stat boxes: title and chart place (26 px) with the week's movement. Theirs is on `paper-dark` so the two are easy to tell apart without relying on colour.
- Head to head in a sunken box: "You 2 – 1 Them", plus a note line explaining what counts as a battle.
- Rivalry level, using the same four-block meter: Nodding terms, Simmering, Needle, Bad blood. It stays ink at every level (orange and red are kept for the sibling feud).

**Rival stunt card (in the inbox):** a normal DecisionCard (Rival stunt tag, deadline stamp, 26 px headline, three choices, "If ignored" tape) with two additions:
- a black "From · The Static Lemons" strip under the tag row;
- a mocking pull-quote in a sunken paper box with a large `accent-text` opening quote mark, the quote in italic `body`, and who said it in `label` style. Marked up as `figure` / `blockquote` / `figcaption`.

## 3. Festivals (Live tab) — g36

**Where:** the Festivals section that g21 already reserved on Live. Its summary reads "Season wk 10–16 · 1 in".

**Components used:** Section, jump row, Plan strip, Card, ChoiceRow-style radio boxes for the slot, sunken odds box (as on Interviews), Tape, Tag, ResultSlip.

**States:**
- **Can apply (full card):** name, weeks and place, "Apply by wk 8" in `accent-text` at the top right, "What they look for" as up to three lines (buzz, chart place, good reviews) each with a tick or a red cross, the requirement, and your current figure on the right. Then "Slot you're asking for" as three radio boxes (Opening act, Afternoon, Headliner) each with a chance in words, a sunken box with the overall chance, and a full-width Apply.
- **Can apply (folded row):** name, weeks, what it looks for, deadline, and "Apply ›" to open it.
- **Waiting to hear:** a "Waiting to hear" tape, which slot you asked for and when they'll answer, and Withdraw.
- **Accepted:** "Accepted" tape, stat boxes for your slot and the fee, one note line. In folded form: "In · Afternoon" tape.
- **Turned down:** the away/locked style (`paper-dark`, dashed border), a black "Turned down" tag and the reason in one line.
- **On the plan strip:** a "Festival" tape before the name, "Mudbath · wk 11 · afternoon slot".
- **Slip after applying:** **Applied** · "Pier Pressure Long Weekender, afternoon slot. Answer in week 9." with Undo (you can undo it this week).

## New for `design/system/`

1. **FeudMeter** (new component): a four-block meter with state names underneath. Used for the sibling feud and for rivalry level. Classes would be `rm-meter`, `rm-meter__seg`, `rm-meter--warn` (all blocks `accent-text`). Compact form: 8 × 14 px blocks with 2 px gaps.
2. **Away style** for a member card: the LevelRow "locked" look (`paper-dark`, dashed `ink-soft` border) plus a black "Away" tag. Also used for a turned-down festival. Suggest naming it `rm-card--away`.
3. **Outlined tape** ("Waiting to hear", "New"): tape shape and type on `card` fill with a 2 px ink border, for "pending" rather than good news. This is the one genuinely new variant; if Joe would rather not have it, plain tape works.
4. **Pull-quote** inside a DecisionCard (for rival stunts).
5. **"From" strip** on a DecisionCard: black bar with a `label` "From" and the sender's name.
6. **Brief strip** gains an optional slot for the compact feud meter, with the actions count shortened to "N left".
7. **Sibling rail**: the 3 px rail and ticks that join the meter to the siblings' cards.

**Two new tokens**, added to `design/system/tokens.json` and the live design system on 20 December 2026 (Claude Code still needs to add them to `theme.css` as `--warn` and `--warn-text`):

| Token | Value | Use |
| --- | --- | --- |
| `warn` | `#f08a1c` | Fills only: the Rows blocks on the big meter. Clearly lighter than `accent-text`, so Rows and On the edge differ by more than hue. |
| `warn-text` | `#a34a00` | Orange words on paper or card (4.8:1 on paper, 5.3:1 on card), and the compact Rows blocks on the yellow brief strip. |

## Joe's decisions (20 December 2026)

1. **Designs approved.** g34 can start.
2. **Compact feud in the brief strip** is fine, including "2 left" in place of "2 actions left".
3. **Rows is orange**, On the edge stays red (new `warn` and `warn-text` tokens above).
4. **Peace talks:** one Band action plus $150, once a week, two outcomes; talks can bring a sister who has stormed off back early. Numbers go in `tuning.json`.
5. **Storming off:** the sister can't gig or record while away, and is still paid.
6. **"Walked out" slip** keeps the usual tick.
7. **Outlined tape** for "Waiting to hear" and "New": yes.
8. **Names:** the siblings are sisters, Leah Murphy (vocals) and Nell Murphy (guitar). The festival is Pier Pressure Long Weekender. All other names approved; the player names their own band.
