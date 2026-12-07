# Music system (spec section, draft for review)

Status: draft from spike round 2, 6 Dec 2026. Items marked **[Joe]** wait on a decision (see `FINDINGS-round2.md` section 10). Reference implementation: `code/src/gen/` (generator, TypeScript) and `code/src/render/synth.mjs` (renderer).

## 1. Purpose

The game generates original music for each band. Who is in the band, their style, skill and traits, and the size of the gig shape what the player hears. Songs persist: a song the band writes can chart as a single and appear on an album, and it must sound the same each time it's played from there.

All music is generated. No samples, real songs or assets from the original game.

## 2. Architecture

Three parts with one-way dependencies:

1. **Generator** (pure TypeScript, no audio, no DOM). Input: song, band, performance context. Output: a JSON **plan** of timed note and drum events per member. Deterministic.
2. **Renderer** (Web Audio). Plays a plan live or renders it offline. Owns all sound: voices, effects, mix levels.
3. **Game integration.** Owns song and recording records, gigs, charts and albums; calls the generator and the renderer.

Inside the generator, three layers:

| Layer | Decides | Seeded by | Depends on |
|---|---|---|---|
| Composition | Tempo, key, structure, chords, melodies, lead lines | Song seed and style only | Nothing about the band |
| Arrangement | Each member's ideal part (simpler drum beat if unskilled, fills by skill, bass octave jumps by flair) | Song seed | Member role, base skill, flair |
| Performance | Timing, velocity, wrong notes, fumbles, dropped bars | Song seed + context kind + context id + member id | Skill, traits, context, gig demand |

Rules:

- Changing one member's skill or traits must not change any other member's notes. (Micro-timing may shift slightly through band cohesion.)
- Traits, context and gig demand never change composition or arrangement.
- All randomness comes from named streams (`stream(seed, 'prog.verse')`), so adding a random choice never shifts existing ones.

## 3. Data contracts

Types live in `src/gen/types.mts`. Summary:

```ts
Member  { id, role: 'drums'|'bass'|'guitar'|'keys'|'vocals', skill 0-100, flair? 0-100, active?, traits?: string[] }
Band    { style: 'punk'|'rock'|'metal'|'pop'|'indie', chemistry? 0-1, members: Member[] }
PerformanceContext { kind: 'live'|'studio', id: string, demand?: 0-1 (live only) }
Plan    { schema: 2, generator: number, seed, style, bpm, root, scale, stepDur, swing, bars, endStep,
          sections: { type, start, bars, intensity }[], cohesion, context, stems: Stem[], stats: Record<memberId, MemberReport> }
Stem    { id, kind: 'drums'|'bass'|'rhythm'|'lead'|'keys'|'vocals'|'backing', role, entry, pan, drive, events: PlanEvent[] }
PlanEvent { s (step, 16 per bar), n? (MIDI or chord), drum?, d? (steps), v, off? (s), pm?, wrong?, det?, syl? (0-4), end? }
MemberReport { ideal, played, dropped, wrong, droppedBars[], effectiveSkill, pressure, form, traits[] }
```

Stem kinds come from roles: first guitarist is rhythm, second is lead; first vocalist is lead vocal, second is backing.

The plan does **not** carry mix volumes (the renderer owns them), so a mix change never changes a stored song.

## 4. Song structure

- Each style defines two or more templates of `[section, bars]`; the song seed picks one. Section types: intro, verse, pre (pre-chorus), chorus, bridge, solo, outro.
- One chord progression per section type. Bridges change chord every two bars.
- Vocal melody is composed once per section type in 4-bar units: choruses repeat exactly; verses alternate two units.
- Drums: fill into every new section (8 steps into a chorus if skill ≥ 70, otherwise 4), mini fill every 8 bars, crash on section starts, intro builds without snare in its first half, half-time bridge, snare build at the end of pre-choruses.
- Final bar: everyone strikes the final chord on beat 1 and holds it; drums play kick, crash and low tom. Nothing after `endStep`. Renderer lets it ring about 2 s.
- Target lengths (tested): punk 70 to 130 s, rock and metal 110 to 200 s, pop and indie 100 to 200 s. **[Joe: question 7]**

## 5. Layering (intensity)

- Each stem fades in over 0.08 of intensity from its entry point: drums −0.08 (always on), bass 0.10, rhythm 0.25, keys 0.40, vocals 0.52, backing 0.66, lead 0.80. Entries are spaced so no stem sits half-faded.
- **Default: follow the song** using each section's intensity: intro 0.35, verse 0.62, pre 0.76, chorus 1.0, bridge 0.62, solo 0.92, outro 0.5. **[Joe: question 2]**
- Manual mode holds a fixed intensity (game-controlled).
- The renderer ramps layer volumes starting 150 ms before the bar where intensity changes (time constant 80 ms).

## 6. Gig pressure

Per member, for a live context:

```
ability  = clamp(skill + trait skill bonus for this context, 0, 100) / 100
pressure = max(0, demand - ability) × trait pressure multiplier
spread   = (trait base spread + 0.6 × pressure) × trait spread multiplier
z        = 0.6 × bandNight + 0.8 × ownNight            (both standard normal, seeded per gig)
form     = z < 0 ? z × spread : z × spread × 0.3 × trait upside multiplier
effective = clamp(ability − 0.35 × pressure + form, 0, 1)
per bar:  barSkill = effective − 0.5 × pressure × spreadMult × |normal|
```

Error rates per bar from `barSkill` (sk, 0 to 1; q = 1 − sk): timing jitter 28 ms → 2 ms; wrong-note chance 0.12·q·(0.4 + 0.6q); fumble chance 0.1·q; dropped-bar chance 0.14·max(0, 1 − 1.6·sk); velocity spread 0.22 → 0.05.

Studio: demand ignored; each member keeps the best of three takes (max of three `z` draws); error chances × 0.5; jitter × 0.7.

All constants live in `PRESSURE` (`perform.mts`) and are tuning values. **[Joe: question 3]**

Game-side: demand is 0 to 1. Suggested starting mapping: rehearsal 0, pub 0.15, club 0.3, theatre 0.5, arena 0.7, stadium 0.9. **[Joe: question 5]**

## 7. Traits

Registry in `traits.mts`. Each trait is data:

```ts
{ label, skillDelta?: { live?, studio? }, pressureMult?, spreadMult?, baseSpread?, upsideMult? }
```

Skill deltas add; multipliers multiply; unknown ids are ignored. Initial set:

| id | Label | Modifiers |
|---|---|---|
| reliable | Reliable | pressureMult 0.5, spreadMult 0.5 |
| unpredictable | Unpredictable | baseSpread 0.12, spreadMult 1.6, upsideMult 2.5 **[Joe: question 4]** |
| betterLive | Better live | skillDelta.live +12 |
| betterStudio | Better recording artist | skillDelta.studio +12 |

## 8. Persistence and versioning

**Records (game stores these)**

```ts
SongRecord      { recordSchema: 1, id, title, seed, style, generatorVersion, bars, bpm, durationSec, structure, fingerprint }
RecordingRecord { recordSchema: 1, id, songId, generatorVersion, context: { kind: 'studio', id }, lineup: Band, planHash, planGzB64? }
```

- `fingerprint`: SHA-256 of tempo, key, structure and every ideal note, generated with a reference band (all seven members, skill 100). Identifies "the song".
- A **recording** is a studio performance with the lineup frozen. Charts and albums reference recordings. A **live performance** is generated per gig from the current lineup and `{ kind: 'live', id: gigId, demand }`, and isn't stored.
- Released recordings (singles, albums) also store `planGzB64`, the gzipped plan, about 30 to 40 KB.

**Playback of a recording:** regenerate with `GENERATORS[generatorVersion]`; if SHA-256 of the plan equals `planHash`, play it; otherwise play the stored plan and log a warning.

**Generator versioning rules**

1. A released generator version is frozen. Any change that alters `generatePlan` output for an existing input needs a new version (copy the folder, bump `GENERATOR_VERSION`, register it in `GENERATORS`).
2. Style data (tempos, patterns, templates) is part of the generator version. Moving it to JSON config (T2) doesn't change this rule: a config edit is a new version.
3. New songs use the newest version; old songs keep theirs forever. Every build ships all versions.
4. The golden test (`test/golden.test.mjs`) must pass in CI; the `--freeze` tool refuses to re-baseline an existing version.
5. Generator code must not use engine-approximated maths (`Math.sin/cos/tan/log/exp/pow/sqrt/tanh/random/…`); a test enforces this. Plans must not contain −0.

**Renderer (sound) versioning.** Not decided. **[Joe: question 6]** Until launch, renderer improvements apply to all songs. If exact sound permanence is required after launch, add `soundKit` to recordings and keep old kits.

## 9. Renderer

- One bus per stem, effects on the bus (built once per plan), one shared noise buffer, piecewise-linear envelopes that always end at zero.
- Live player: 25 ms timer, 150 ms lookahead. A new plan for the same song swaps at the next bar and keeps the position; a different song restarts. Optional loop with a 2 s ring-out before restarting.
- Offline render (tests, "download"): schedule in 2-second chunks using `OfflineAudioContext.suspend()`. Don't create all notes up front (render time grows with the square of song length).
- Mix: `MIX` per stem kind plus `STYLE_TRIM_DB` per style, in the renderer. Targets relative to drums: bass −3..+1 dB, rhythm −4..0, vocals −2..+2, lead guitar −4..0, keys −8..−4, backing −8..−4. Recalibrate with `test/calibrate_mix.py` after any sound change; verify on different seeds.
- Sound options pending a decision: vocal approach A (formant) or B (chip) **[Joe: question 1]**; rhythm guitar drive round 1 or crunch **[Joe: question 1]**.
- Audio unlock on the first tap (`click`/`pointerup`/`touchend`, never `touchstart`); resume on `visibilitychange` to visible; pause when hidden. Behaviour on iOS installed apps depends on the device test results (T4).

## 10. Quality gates (CI)

| Check | Tool |
|---|---|
| Logic: determinism, isolation, structure, pressure, traits, maths lint | `node test/logic.test.mjs` |
| Golden files for every generator version | `node test/golden.test.mjs` |
| Save, restart, reload, regenerate identical; tamper detection; sizes | `node test/persist.test.mjs` |
| Rendered audio: no clipping, level targets on holdout seeds, layering steps, section loudness, endings, clicks, timing, live scheduler under CPU throttling | `python3 test/audio_test.py` (headless Chrome) |
| UI at 390 px | `python3 test/ui_test.py` |
