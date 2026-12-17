# Ticket: Studio tiers that matter beyond extra takes

## Summary
- **Status:** Ready
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** –
- **From:** Joe's playtest, 17 Dec 2026 (change 6)

## Target Files
- `game/src/sim/studio.ts`: `TierTuning`, `technicalScore`, `productionScore`, `hitPotential`.
- `game/src/sim/steps/runStudioSessions.ts`: the mood and stamina effects of a session.
- `game/src/sim/labels.ts`: read only. The pitch score has a `demoQuality` weight. Only touch it if the "label ears" perk below needs it, and if so, flag it.
- `game/src/screens/Studio.tsx` and `game/src/screens/studio.css`: the tier picker shows only takes today. Show what each tier gives you.
- `game/src/content/tuning.json`: the `studio.<tier>` block (garage $120/2 takes/cap 6.5/polish 0, indie $450/3/8.5/0.5, pro $2000/5/10/1.2).
- `game/src/content/schema.ts`: validators for the new tier keys.
- `game/src/content/en.json`: `studio.tier.*` blurbs and perk lines.
- Tests: `game/test/studio.test.ts` (it expects garage cap 6.5, which stays), `game/test/ui/studio.spec.ts`.
- **Do not touch:** `code/**`. The generators and banks are frozen, and tier perks change only game scores, never the generated audio.

## Scope
**Goal:** Paying for a better studio feels worth it. The tiers already raise the quality ceiling, but a new band's skill sits below even the garage cap, so in practice only the extra takes show.

- **New per-tier keys, all in tuning:**
  - `skillBoost`: a session engineer or producer lifts the band's effective skill for the session (garage 0, indie +6, pro +15). This is what makes the higher cap reachable.
  - `hookBonus`: a producer tightens the song (garage 0, indie +3, pro +8 on the 0–100 hook).
  - `moodDelta`: the band's mood after a session (garage −2 "smells of damp", indie +2, pro +5). `perfectionist` members get an extra −5 in the garage (as SPEC §4.1 says), and `purist` members get −3 in pro ("too slick").
  - `labelEars` (pro only, optional): demos from this tier get a pitch bonus with labels.
- **Studio screen:**
  - Each tier card lists its perks in plain words ("A proper producer: songs come out catchier").
  - After recording, the result card shows how much the tier added, for example "Studio added +1.2 to production".

**Done when:**
- With the same band and song, an indie or pro recording shows a clear rise in hit potential over garage. Aim for pro at roughly 1.5× garage for a starting band.
- Mood effects and trait exceptions work.
- The UI shows the perks.
- Tests pass, with the existing garage expectations unchanged.

**Decisions needed from Joe:**
- Does the gap between tiers feel right in play?
- The tier perk wording.

## Execution Rules
- Read only the Target Files first. If you need another file, stop and say why.
- Run tests in a subagent. Report only pass or fail, the hit-potential numbers per tier for 3 sample seeds, and the first error.
- List every `tuning.json` change with before and after values.
