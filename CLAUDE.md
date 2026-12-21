# CLAUDE.md: Charts & Chumps (the Rock Manager remake)

A mobile-first PWA remake of the 2001 PC game *Rock Manager*: managing a band as music-industry satire. Owner: Joe.

## Repo layout
- `SPEC-gameplay.md`: the game design. Read the section you need, not the whole file.
- `code/`: the music system. It generates songs and performances, renders audio and scores gig reviews.
  - `code/src/gen/`: deterministic generators v1–v4 (v5 is coming in ticket m4), `review.mts`, `perform.mts`, `songs.mts`
  - `code/src/render/`: Web Audio engines (`synth`, `sampler`, `loopRenderer`, `hybridRenderer`)
  - `code/src/audio/`: `AudioPreviewService.mts` (the one door the game calls) and `bankLoader.mjs` (decode and evict per song)
  - `code/bank/`: built, hash-frozen audio banks
  - `code/assets/loops/`: source audio, with `manifest.json` as the single source of truth
  - `code/tools/`: bank builders
  - `code/test/`: test suites
- `game/` (from ticket g01): the Preact + Vite game app. It imports the music system through the `@music/*` alias.
- `design/`: the approved look. `design/system/` is the design system (`tokens.json`, `components.css`, `components.md`, `README.md`); `design/g21-notes.md` and `design/g21/` hold the approved screens (19 Dec 2026). Read-only for Claude Code.
- `tickets/`: one file per task. `tickets/INDEX.md` gives the order and status.
- `round1/` to `round4/`: spike findings, briefs, listening tests and the level mixer (`round4/mixer/`). Treat these as history: don't edit them, except to add a status line.
- `device-test/`: the real-phone audio test page. Phone checks are Android only for now; iPhone is parked.

## How to work here
- One ticket per session. Read only its Target Files first; open anything else only when the ticket says so.
- Run builds, test suites, headless browsers and bot sweeps in subagents, and report only pass/fail, key numbers and the first error.
- If a ticket needs something outside its Target Files, stop and say so. Don't widen the scope silently.
- Anything that needs ears or eyes (sound, look, feel, writing) goes to Joe as a "Decision needed". Never guess at it and call it done.
- Any ticket that changes what the player sees: read the design files its Target Files list, and build to them. If the design doesn't cover something, it's a "Decision needed" for Joe. If the design itself looks wrong, say so; it goes back to Claude Design, not changed in code.
- Joe prefers plain, conversational UK English with no jargon, in UI text, reports and docs.

## Hard rules
1. **Released generators are frozen.** `code/src/gen/v1`–`v4` (and v5 once released) must never change behaviour. A change means a new generator version. `test/golden/*.json` must never be edited by hand; re-freezing (`node test/golden.test.mjs --freeze N`) is only for a version that has never shipped, and only when the ticket says so.
2. **Exact maths in generators.** Inside `code/src/gen/**`, use only `+ - * /` and the seeded streams in `rng.mts`. No `Math.random`, `sin`, `pow`, `exp`, `log`, `sqrt` and so on (tests enforce this). Songs must be identical on every device.
3. **Game randomness is seeded too.** No `Math.random` in `game/src/state` or `game/src/sim`. Use `stream(seed, week, purpose, id)`.
4. **Banks are versioned and hash-frozen.** Never rebuild a released bank with different output: bump the version. Records (`SongRecord`, `RecordingRecord`) name their banks, and an unknown bank fails with a clear error.
5. **Licences.** Only manifest entries with a confirmed licence may ship: `CC0-1.0`, `CC-BY-4.0` (with attribution), or Looperman *loops* (`looperman-royalty-free`, approved by Joe on 2026-12-07 under Looperman's terms: fine in games and apps, credit encouraged but not required). Looperman acapellas are never used, because their licence is personal and non-commercial only.
6. **Audio sits behind one door.** Game code calls only `AudioPreviewService` (`playSongPreview`, `playRecording`, `preload`) and never touches Web Audio, banks or generators directly. Audio never blocks the UI or a turn.
7. **Original IP only.** Copy mechanics and satirical spirit, never *Rock Manager*'s code, art, audio, names, characters or script text. No real bands, labels or venues.
8. **Content and numbers live in data.** Player-facing text goes in `game/src/content/en.json`, and gameplay numbers in `game/src/content/tuning.json`. Never hard-code them in components or sim code.
9. **Mobile first.** Portrait from 375 to 430 px, tap targets of at least 44 px, no horizontal scroll, and respect `prefers-reduced-motion`.
10. **One look.** Colours, text sizes, spacing, borders and shadows come only from the variables in `game/src/app/theme.css`, which mirror `design/system/tokens.json`. No new hex values, font sizes or one-off spacing in components. Nothing smaller than 12px. Red text uses `--accent-text`; `--accent` is for fills. Action results use the result slip, pop-ups use the sheet (see `design/system/components.md`).

## Commands
Music system (`code/`):
- `python3 build.py`: compile the TypeScript, embed banks, bundle the prototype pages.
- `python3 tools/build_loopbank.py [--check]`: rebuild or validate the loop bank from `assets/loops/manifest.json`.
- `node test/golden.test.mjs`, `node test/v4.test.mjs`, `node test/v3.test.mjs`, `node test/logic.test.mjs`, `node test/persist.test.mjs`, `node test/persist3.test.mjs`, `node test/sampler.test.mjs`, `node test/v5.test.mjs`, `node test/preview.test.mjs`
- `python3 test/audio_test4.py`, `python3 test/audio_test3.py`, `python3 test/ui_test.py` (headless Chrome)

Game (`game/`, from g01): `npm run dev`, `npm run build`, `npm test`, `npm run test:ui`.

Needs ffmpeg with librubberband, libopus and libmp3lame; Node 22.13+ (the audio service is TypeScript that Node runs directly); Python 3 with numpy, scipy and playwright.
