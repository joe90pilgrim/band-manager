# Ticket: Claude Design: playtest improvements and the new name

## Summary
- **Status:** Ready now
- **Ceiling:** n/a
- **Worker:** Claude Design (Joe runs it, not Claude Code)
- **Depends on:** nothing
- **Can run alongside:** g39 to g46
- **Feeds:** g47 (title, action bar, text sizes) and g48 (win moment, score, pop-ups, Release tab, sales graph, welcome letter)

## What to give Claude Design
- `design/system/` and the notes from g21 and g31: the approved look. This work extends it.
- Screenshots at 390 px wide of: the title screen, the level briefing, a week review card, the win screen, the Release tab with a deal signed, and level select.
- Joe's poster reference image, **as mood only**. It's a watermarked stock image: nothing in it may be copied, traced or reused. The artwork must be original.
- This brief.

## Brief
The game is being renamed **Charts & Chumps**, with the strapline **A Band Management Sim**. Same rules as before: portrait 375 to 430 px, tap targets at least 44 px, nothing smaller than 12 px, a reduced-motion version of anything that moves, and the existing tokens unless a new one is clearly needed (say so).

1. **Title screen poster.** A two-colour screen-print gig poster: distressed texture, one object drawn big and close (a microphone, a guitar head, an amp, a set list taped to a stage: suggest two or three), the title in a huge condensed face, and the strapline smaller underneath. Buttons below: Continue, New game (first time only) or Levels, Load a game, Credits. Also a home-screen icon to match.
2. **A fixed action bar.** On every screen that isn't a tab (briefing, new band setup, week review, win and loss screens, saves), the main buttons (Next, Back, Start, See how it ended) sit in a bar fixed to the bottom of the screen, always in the same place. Show it with short and long content.
3. **Reading text.** The briefing and other reading-heavy screens feel small and cramped. Propose a larger body size and line spacing for these screens only.
4. **The win moment.** Winning a level should be unmissable: a full-screen moment that interrupts the week review, before the review cards. Something like a gold disc, a "Number 1" rosette or a front-page splash. Also a quieter version for losing.
5. **Score screen.** After the win or loss moment: the score as one big number (no stars), how it was made up (weeks to spare, best chart place, cash, objectives beaten, difficulty), "New personal best" when it is one, and three buttons: Next level, Keep playing, Back to title. Also show personal bests on the level select cards, per difficulty.
6. **Pop-up messages.** A short message that slides up from the bottom after a tap (e.g. "Pitched to all three labels. Replies next week."), so the player sees it wherever they are on the page.
7. **Release tab, tidied.** Order: ready to release first, then your deal, then your singles. Label replies and deal offers move to the inbox, so they leave this page. Show a deal covering several releases ("2 of 3 releases used").
8. **A single's sales graph.** A small weekly sales graph on each single's card, showing the climb, peak and tail-off, plus the chart move this week ("Up 4 to #6").
9. **Welcome letter.** At the start of each level, a letter in the inbox from that level's patron: an in-character opening, then a plain "What's new" section with a short how-to for each new feature and a "Show me" button. It has no choices, unlike decision cards, so it needs its own look.
10. **Free play.** After choosing Keep playing, a small marker in the status bar ("Free play") so it's clear the level is over and nothing counts.

## What to hand back
- The designs, plus short notes for each screen: components used, states, and anything new for `design/system/`.
- Save the notes as `design/g38-notes.md` and any exported images in `design/g38/`.

## Decisions needed from Joe
- Pick the poster artwork.
- Approve the designs before g47 starts. Anything that looks off goes back to Claude Design, not to Claude Code.
