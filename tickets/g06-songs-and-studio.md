# Ticket: Studio tab: song catalogue, band originals, studio tiers, mixer preview and recording

## Summary
- **Status:** Ready once g05 and m6 are done. Until m6, build against v4 and the stub service.
- **Ceiling:** Opus · High
- **Worker:** Claude Code
- **Depends on:** g05; m5 (mix levels), m6 (AudioPreviewService)

## Target Files
- `game/src/sim/studio.ts` (new): licensing, writing, booking and the recording outcome.
- `game/src/sim/steps/studio.ts` (fill in the stub)
- `game/src/screens/Studio.tsx`, `game/src/components/Mixer.tsx`, `game/src/components/SongCard.tsx` (new)
- `game/src/audio/preview.ts` (new): a thin wrapper over `@music/audio/AudioPreviewService`.
- `game/test/studio.test.ts`, `game/test/ui/studio.spec.ts`
- **Do not touch:** `code/src/**` (use `createSong`, `createRecording` and `playSongPreview` only), and the music banks.

## Scope
**Goal:** `SPEC-gameplay.md` §4.2. This is the first place the player hears their band.

- **Songs:**
  - Licensed: pay the fee and get the catalogue song (`createSong` with its content seed).
  - Band original: free, takes 1–2 weeks, with the seed derived from the game seed. `hookPotential` comes from the average skill, the best `starQuality` and how well members' styles match.
  - Songs use `CURRENT_GENERATOR` (v5 after m7).
- **Studio tiers** (from `tuning.json`):
  - Garage: cheap, 2 takes, quality capped
  - Indie: mid price, 3 takes
  - Pro: expensive, 5 takes, polish bonus
- **Session and takes:**
  - Booking a session uses the Studio action and the cash.
  - Each take is `createRecording` with a different take id, and its `technicalScore` comes from the plan's stats (as in `reviewGig`'s technical part).
  - The player keeps the best take, or auditions takes.
  - `productionScore` combines tier, take quality and mix balance (how far the mix is from the genre defaults).
  - `hitPotential` combines `hookPotential`, both scores and the style.
- **Mixer:**
  - 5 faders (Drums, Bass, Guitar, Keys, Vocals) from −12 to +12 dB around the defaults (m5), plus a Reset button.
  - Play ≤60 s Preview calls `playSongPreview(band, song, { kind: 'studio', studioTier, mixLevels })`.
  - Record Master stores the `RecordingRecord` with its `mixLevels`.
- **Audio:**
  - The first tap unlocks audio.
  - A loading state shows while stems decode.
  - Never block the UI on audio. If the service reports `fallback`, show a small "demo sound" chip.

**Done when:**
- Tests cover:
  - the score maths
  - a recording replays with the same plan hash after save and load
  - a band original is ready after its weeks have passed
- The Playwright flow passes: license a song, book Indie, move faders, preview, record.
  - audio starts within 1.5 s on desktop
  - no console errors
  - `RecordingRecord` appears in state
- Two screenshots are saved.

**Decisions needed from Joe:**
- Should the player hear every take, or only the best one? I suggest showing all takes with scores and letting the player play any of them.

## Execution Rules
- Read only the Target Files first, plus `code/src/gen/songs.mts` (exports only) and the m6 interface file.
- Run Playwright and audio checks in a subagent. Report pass/fail, timings and screenshot paths.
