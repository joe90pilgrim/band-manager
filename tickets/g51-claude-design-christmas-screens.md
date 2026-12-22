# Ticket: Claude Design: Christmas Number One screens

## Summary
- **Status:** Done. Approved by Joe 22 Dec 2026; see `design/g51-notes.md`
- **Ceiling:** n/a
- **Worker:** Claude Design (Joe runs it, not Claude Code)
- **Depends on:** nothing
- **Can run alongside:** g52
- **Feeds:** g53 (scandals and tasks), g54 (rehab), and the date and Christmas race from g52
- **Level:** 4, Christmas Number One

## What to give Claude Design
- `design/system/` (tokens, components and their notes), `design/g21-notes.md`, `design/g31-notes.md` and `design/g38-notes.md`: the approved look. Nothing here changes it.
- Screenshots at 390 px wide of the Band tab, the Press tab, the Release tab, a scandal card and the week summary, from Sibling Squabbles.
- This brief.

## Brief
Si Cawl has put five egomaniacs in one supergroup. They have the talent, the money and the fame, and twenty weeks to get the Christmas number one. Left to themselves, they end up in the papers, and every scandal costs hype. The player keeps them busy, sends them to rehab, or takes the hit.

Same rules as before: portrait 375 to 430 px, tap targets at least 44 px, nothing smaller than 12 px, no horizontal scroll, a reduced-motion version of anything that moves, and only the existing design tokens.

1. **Scandal risk on a member card (Band tab).** How likely this member is to be in the paper next week, in three steps: Behaving, Restless, Trouble. It must read without relying on colour. Show all three, plus a member who is "Busy this week" (no risk) and one who is "Fresh out of rehab" (low risk, wearing off).
2. **Keep them busy (Band tab).** The sheet for giving one member a task: four tasks, each with its cost, its side effect and "1 Band action". Show the sheet, a task that can't be afforded, and the result slip.
3. **Rehab (Band tab section).** A clinic with two beds. Show: both free; one taken, with who is in it and when they're back; both full; the confirm step (cost, weeks away, what the band can't do meanwhile); the result slip; and the member's card while they're away. Start from the "stormed off" card in g31.
4. **A scandal that hurts (inbox and week summary).** The existing decision card, but it should feel like a front page: what it will cost in hype is clear before the player chooses. Also show a week with two scandals, and a clean week ("Nobody was in the paper. Si is suspicious.").
5. **The date.** The week as a real date ("Wk 14 · 9 Nov") and a countdown to Christmas, somewhere the player sees it from every tab. The status bar and brief strip are already tight at 375 px, so show exactly what gives way.
6. **The Christmas race (Release tab).** From week 17: your single and the favourite's, side by side, with "3 weeks to go". It also needs a "you haven't got a single out" state.
7. **Christmas Number One win moment.** A festive version of the g48 win screen. Paper hats and zine snow, not a greetings card.

**Tone:** the joke is on the celebrity machine, the clinic and the newspapers. It is never on addiction or on being ill. Si Cawl is an invented character: no likeness, clothing or catchphrases borrowed from any real person.

## What to hand back
- The designs, plus short notes for each screen: components used, states, and anything new for `design/system/`.
- Save the notes as `design/g51-notes.md`, and the screens in `design/g51/html/` and `design/g51/png/`.

## Decisions needed from Joe
- Approve the designs before g53 starts. Anything that looks off goes back to Claude Design, not to Claude Code.
