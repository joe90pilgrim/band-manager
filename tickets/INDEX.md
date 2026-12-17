# Tickets

Run one ticket per fresh session: `/clear`, then `/run-ticket tickets/<file>.md`. Each ticket lists its model and thinking level, the only files to touch, and what "done" means.

## Set 1: finish the music system (m)

| # | Ticket | Model | Depends on |
|---|---|---|---|
| m1 | [Licence audit and asset manifest](m1-licence-audit-and-asset-manifest.md) | Sonnet · Low | – |
| m2 | [Drum loop bank per genre](m2-drum-loop-bank-per-genre.md) | Sonnet · Medium | m1 |
| m3 | [Vocal phrase bank](m3-vocal-phrase-bank.md) | Sonnet · High | m1 |
| m4 | [Hybrid engine: generator v5](m4-hybrid-engine-generator-v5.md) | Opus · High | m2, m3 |
| m5 | [Default mix and player mix levels](m5-default-mix-and-player-mix-levels.md) | Sonnet · Medium | m4 |
| m6 | [AudioPreviewService](m6-audio-preview-service.md) | Sonnet · High | m4, m5 (interface can start early) |
| m7 | [Switch the game to v5, update the music spec](m7-switch-game-to-hybrid-engine.md) | Sonnet · Low | m4–m6 + Joe's sign-off |

## Set 2: the game, Scenario 1 vertical slice (g)

| # | Ticket | Model | Depends on |
|---|---|---|---|
| g01 | [App scaffold (Preact + Vite, zine theme)](g01-game-app-scaffold.md) | Sonnet · Medium | – |
| g02 | [State, seeded randomness, saves](g02-game-state-and-saves.md) | Sonnet · High | g01 |
| g03 | [Week resolver](g03-week-resolver.md) | Opus · High | g02 |
| g04 | [Content file and Scenario 1](g04-content-file-and-scenario-1.md) | Sonnet · Medium | – (parallel) |
| g05 | [Band and roster](g05-band-and-roster.md) | Sonnet · High | g01–g04 |
| g06 | [Songs and studio](g06-songs-and-studio.md) | Opus · High | g05, m5, m6 |
| g07 | [Labels and single release](g07-labels-and-single-release.md) | Sonnet · High | g06 |
| g08 | [Gigs and venues](g08-gigs-and-venues.md) | Sonnet · High | g05 |
| g09 | [Charts and economy](g09-charts-and-economy.md) | Sonnet · High | g07, g08 |
| g10 | [Week summary, objectives, endings](g10-week-summary-objectives-and-endings.md) | Sonnet · Medium | g03, g04 |
| g11 | [Balance bots and tuning](g11-balance-bots-and-tuning.md) | Opus · High | g05–g10 |
| g12 | [Offline PWA and phone check](g12-pwa-offline-and-device-check.md) | Sonnet · Medium | g01, m6 |

## Set 3: playtest changes, 17 Dec 2026 (g)

| # | Ticket | Model | Depends on |
|---|---|---|---|
| g13 | [New game setup: band name and difficulty](g13-new-game-setup-name-and-difficulty.md) | Sonnet · Medium | – |
| g13a | [Wire difficulty into wages, gig pay and sales](g13a-wire-difficulty-into-the-sim.md) | Sonnet · Medium | g13 |
| g14 | [Hype holds steady, labels run promo](g14-hype-holds-and-label-promo.md) | Sonnet · High | – |
| g15 | [Self-release promo: YouTube and local radio](g15-self-release-promo-youtube-and-radio.md) | Sonnet · High | g14 |
| g16 | [Studio tiers that matter](g16-studio-tiers-that-matter.md) | Sonnet · High | – |
| g17 | [Band members with personality](g17-band-member-personality.md) | Opus · High | – |
| g18 | [Rebalance after the playtest changes](g18-rebalance-after-playtest.md) | Opus · High | g13, g13a, g14–g16 |

Order: g13, then g13a; g14 and g16 in any order, then g15, then g18. g17 can run any time.

## Suggested order

1. **Start now, in parallel:** m1, g01, g04.
2. Then g02 → g03, alongside m2 and m3.
3. Then g05, g08 and g10, alongside m4 → m5 → m6.
4. Then g06 → g07 → g09.
5. Then g11, g12 and m7.

## Joe's to-dos the tickets wait on
- Freesound licence checks (m1).
- Approve the drum cut points (m2).
- More vocal material (m3).
- Sign off v5 by ear (m4, m7).
- Approve the look (g01) and the summary cards (g10).
- Edit pass on the content (g04).
- Playtest (g11).
- iPhone check (g12).
- Review promo, studio and member writing (g14–g17); playtest Easy and Normal (g18).

## Later (not ticketed yet)
Phase 2 from `SPEC-gameplay.md` §7: press and promo, the Fixer, the cover designer, the backstage event deck, Scenario 3. Phase 3: the other scenarios, albums and tours.
