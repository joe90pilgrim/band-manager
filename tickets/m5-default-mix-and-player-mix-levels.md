# Ticket: Joe's levels as the default mix, plus player-set mix levels on recordings

## Summary
- **Status:** Ready once m4 is done
- **Ceiling:** Sonnet · Medium
- **Worker:** Claude Code
- **Depends on:** m4. It also feeds the Studio tab's mixer in the gameplay tickets (set 2).

## Target Files
- `round4/mixer/joe-levels-2026-12-07b.json` (input, read-only)
- `code/src/render/mixDefaults.mjs` (new): per-genre default fader dB.
- `code/src/render/hybridRenderer.mjs`: apply the defaults, then the player's offsets.
- `code/src/gen/types.mts`: add `mixLevels?: Partial<Record<'drums'|'bass'|'guitar'|'keys'|'vocals', number>>` (dB) on `RecordingRecord`.
- `code/src/gen/songs.mts`: `createRecording(…, { mixLevels })` stores the levels and includes them in the record hash.
- `code/test/v5.test.mjs`, `code/test/audio_test5.py`
- **Do not touch:** any `src/gen/v*/` generator file or golden plan. The mix is render-time only and must never change a plan.

## Scope
**Goal:** songs sound like Joe's mix by default, and the player's Studio faders are saved with each recording and replayed exactly.

- Convert Joe's per-stem levels into per-genre defaults:
  - drum loop → `drums`
  - bass → `bass`
  - rhythm and lead guitar → `guitar`
  - keys → `keys`
  - real vocal and real backing → `vocals`
  
  Keep the in-group offsets, for example lead guitar relative to rhythm guitar.
- The player's offsets range from −12 to +12 dB around the default, in 0.5 dB steps.
- The master bus ends in a safety limiter, set the same as the mixer page. Measure and report how hard the limiter works per genre; it should average under 3 dB of gain reduction.
- **Old recordings:** a recording without `mixLevels` plays at the defaults. Its plan hash is unchanged, because the mix never enters the plan.

**Done when:**
- Rendering each genre at the defaults matches the matching `round4/listening/r3-with-loop-drums/*c_*.mp3` file in stem balance, within 1 dB per stem.
- Measure stem balance by rendering each stem alone and comparing RMS against the mixer stems.
- A recording with `mixLevels` survives a JSON round-trip and a fresh process, and renders identically.

**Decisions needed from Joe:**
- Should the default mix differ between the Garage, Indie and Pro studio tiers from the gameplay spec §4.2? I suggest the tiers change tone (noise floor, polish) rather than balance.

## Execution Rules
- Read only the Target Files first.
- Run renders and tests in a subagent. Report per-genre stem deltas and limiter gain reduction as a small table.
