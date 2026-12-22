# Ticket: Claude Design: Final World Tour screens

## Summary
- **Status:** Ready now
- **Ceiling:** n/a
- **Worker:** Claude Design (Joe runs it, not Claude Code)
- **Depends on:** nothing
- **Can run alongside:** g56, g58
- **Feeds:** g58 (back catalogue), g59 (lessons), g60 (tours), g61 (crew)
- **Level:** 5, Final World Tour

## What to give Claude Design
- `design/system/` (tokens, components and their notes), and the notes for g21, g31, g38 and g51: the approved look. Nothing here changes it.
- `design/g21/html/09-tour-planner-concept.html`: the early tour planner idea. It's a starting point, not an approved screen. It still shows dollars; the game uses pounds.
- Screenshots at 390 px wide of the Band tab, the Live tab, the Release tab, a gig report, the week review and the score screen, from Christmas Number One.
- This brief.

## Brief
Four rock stars who last played together decades ago are going round the world one last time. The songs still earn money. The band can't play them any more. The player books lessons, hires a crew, then takes them out on four legs of a tour that has to finish in profit, with all four still in the band.

Same rules as before: portrait 375 to 430 px, tap targets at least 44 px, nothing smaller than 12 px, no horizontal scroll, a reduced-motion version of anything that moves, and only the existing design tokens.

1. **How rusty they are (Band tab, member card).** Skill now, and how good they used to be, on one bar. Show very rusty, halfway back and "back to their best". It must read without relying on colour.
2. **Lessons (Band tab).** The sheet for booking one member a lesson: three teachers, each with a price, how much it helps and a catch. Show the sheet, a teacher they can't afford, the result slip, the card marked "Lesson this week", and the line in the week review saying what came back.
3. **The crew (Band tab section).** Three jobs: tour manager, sound engineer, roadie. Show: nobody hired; one hired; all three; the confirm step (weekly wage and what they do); letting one go.
4. **The tour (Live tab section).** The whole tour at a glance: four legs in order, each one done, next, or still to come, with the running profit or loss and the last week it can all be finished by. Show it before the tour starts, halfway round, and finished.
5. **Booking a leg.** Choose the week it starts, the size of venue and the pace (one or two shows a week). The player has to see, before booking: which weeks they'll be away, what it costs up front, the likely takings, whether the band is good enough for the room, and how tired each member will be by the last night. Include "you can't set off without a crew".
6. **On the road.** The Live tab while they're away: the run of dates with travel between them, shows played with their score and money, shows to come, and tiredness. Include pulling a show (what it costs, are you sure) and a member who has "put their back out" and misses the rest of the leg.
7. **What's shut while they're away.** Studio, lessons, rest and home gigs can't be used on tour. One consistent way to say so and when they're home, used on every tab it affects.
8. **Tour money.** The leg's result in the week review: takings, refunds, travel, crew and wages, then the leg's profit or loss and the tour's total. Refunds need to sting: the crowd wants its money back after a bad show.
9. **The back catalogue (Release tab section).** The old hits, with the year they came out, what they earned this week, and an arrow for whether the tour is lifting them.
10. **Winning.** The g48 win screen for a farewell tour: the last night, all four on stage. Also the two new ways to lose: one of the four has left, and the tour finished at a loss.

**Tone:** the joke is on reunion tours, promoters, riders and forty years of not practising. They've forgotten because they stopped, not because anything is wrong with them. Nothing about illness, memory loss, falls, hospital or dying.

## What to hand back
- The designs, plus short notes for each screen: components used, states, and anything new for `design/system/`.
- In the notes, say which ticket builds each screen, using the "Feeds" list. On Christmas, a few approved screens were nobody's job and had to be picked up in g56.
- Save the notes as `design/g57-notes.md`, and the screens in `design/g57/html/` and `design/g57/png/`.

## Decisions needed from Joe
- Approve the designs before g59 starts. Anything that looks off goes back to Claude Design, not to Claude Code.
