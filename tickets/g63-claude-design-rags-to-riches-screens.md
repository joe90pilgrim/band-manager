# Ticket: Claude Design: Rags to Riches screens and the six looks

## Summary
- **Status:** Done. Approved by Joe on 24 Dec 2026; see `design/g63-notes.md`
- **Ceiling:** n/a
- **Worker:** Claude Design (Joe runs it, not Claude Code)
- **Depends on:** nothing
- **Can run alongside:** g64
- **Feeds:** g64 (the level), g65 (adverts), g66 (looks and Image), g67 (videos and the win)
- **Level:** 6, Rags to Riches

## What to give Claude Design
- `design/system/` (tokens, components and their notes), and the notes for g21, g31, g38, g51 and g57: the approved look. Nothing here changes it.
- Screenshots at 390 px wide of the Band tab, the Release tab, the inbox with a label offer, the week review and the score screen, from Final World Tour.
- Two or three screenshots of the 2D figure on Hue-drobe's Try On page, as the drawing style for the six looks.
- This brief.

## Brief
It's the early eighties. HmmTv is brand new, and nobody buys a record until they've seen the haircut. The player starts with no band, no songs and next to no money. They put up adverts, wait for replies, build a band, sort out how it looks, and make a video. To win they need a number one single and a video at the top of HmmTv's chart.

Same rules as before: portrait 375 to 430 px, tap targets at least 44 px, nothing smaller than 12 px, no horizontal scroll, a reduced-motion version of anything that moves, and only the existing design tokens.

1. **An empty band (Band tab).** No members at all, five empty places, and one obvious thing to do: place an advert.
2. **Placing an advert.** Pick who you're after (singer, guitarist, bassist, drummer, keyboard player) and where it goes: a card in a newsagent's window, the local paper or the music paper. Each has a price and says what sort of person reads it. Show the sheet, one that can't be afforded, the result slip, and an advert that's running on the Band tab with its weeks left.
3. **An applicant (inbox).** One card per person: what they play, how good they are, what they want a week, and a line from their letter. Two choices: take them on, or turn them down and hope for somebody better next week. Also show a week when nobody replied.
4. **Image.** One number from 0 to 100, beside Hype wherever Hype is explained. Show it low, middling and high, and how it says "your hype can't go above 55 until you look better".
5. **Sorting out the look: one sheet, one decision.** Two ways to do it:
   - **Hire a stylist:** expensive and reliable.
   - **Do it yourself:** cheap, a bit of a gamble. Pick one of six ready-made looks.

   Then a result slip with the new Image. **That's the whole feature.** It's something the player does two or three times a game, in a few seconds. No dressing-up, no choosing garments or colours, no outfit per member.
6. **The six looks (artwork).** Each is two figures side by side, a man and a woman, drawn in the style of Hue-drobe's 2D figure: flat colour, ink outline. Suggested: Charity Shop, Leather and Studs, Shoulder Pads, Frills and Eyeliner, Safety Pins, Matching Jumpers. Each has to be recognisable at about 120 px tall, and suits one or two of the game's five styles (rock, metal, punk, pop, indie). Hand each one back as a single SVG under 15 KB. The clothes may use colours outside the design tokens, because they're pictures; everything around them may not.
7. **Making a video (Release tab).** For one single: pick a budget (three) and an idea (three). Show the sheet, the result slip, and "in production".
8. **HmmTv's Top 10 (Release tab section).** The video chart, with the player's video marked, and a "you haven't made one yet" state. Give HmmTv its own small invented logo.
9. **A video's first night (week review).** How it went down, where it charted and what it did for the single.
10. **Winning, and finishing the game.** The g48 win screen, as a television set. This is the last level, so the score screen also needs a short "that's all six" moment instead of "Next level".

**Tone:** the joke is on early music television, big hair and record companies. HmmTv, its presenters and the rival act are all invented. Don't copy a real channel's logo, a real video or a real star's look.

## What to hand back
- The designs, plus short notes for each screen: components used, states, and anything new for `design/system/`.
- In the notes, say which ticket builds each screen, as g57 did.
- Save the notes as `design/g63-notes.md`, the screens in `design/g63/html/` and `design/g63/png/`, and the six looks in `design/g63/art/`.

## Decisions needed from Joe
- Approve the designs and the six looks before g65 starts. Anything that looks off goes back to Claude Design, not to Claude Code.
