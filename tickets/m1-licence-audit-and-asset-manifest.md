# Ticket: Licence audit and one asset manifest for all audio

## Summary
- **Status:** Ready
- **Ceiling:** Sonnet · Low
- **Worker:** Claude Code, with Joe checking each Freesound page by hand
- **Depends on:** nothing. Do this first, because every other music ticket builds banks from this manifest.

## Target Files
- `code/assets/loops/manifest.json`: extend it. Today it lists only the Looperman loops.
- `code/tools/build_loopbank.py`: validation only (`validate()`).
- `code/test/v4.test.mjs`: one new test.
- **Do not touch:** the audio files in `code/assets/loops/`, `code/src/gen/**`, `code/bank/**`, or any frozen golden file in `code/test/golden/`.

## Scope
**Goal:** every audio file the game might ship is listed once, with where it came from and what we're allowed to do with it. The build refuses anything without a confirmed licence.

- Add entries for the 5 Hardcore-SCM drum loops and the 6 Freesound vocals (`378695__karolist…`, `478625__f-r-a-g-i-l-e…`, `649429__liquid_tribal…`, `362116__aptbr…`, `523227__szegvari…`, `785311__dpath…`) and any vocals Joe adds later.
  - Fields: `source.site`, `source.url` (`https://freesound.org/s/<id>/`), `source.uploader`, `source.licence` (`CC0-1.0` | `CC-BY-4.0` | `looperman-royalty-free` | `unknown`), `licenceCheckedBy`, `licenceCheckedOn`, and `attribution` (required when the licence is CC-BY).
- List the two Looperman acapellas as `include: false` with `excludeReason: "Looperman acapellas are not royalty-free"`.
- Validation:
  - `licence: "unknown"`, or a missing `licenceCheckedOn`, fails the build for any loop marked `include: true`.
  - CC-BY without `attribution` fails.
- Add a `shipSafe` flag, true only for `CC0-1.0` and `CC-BY-4.0`. Looperman loops stay usable in spikes but get `shipSafe: false`.
- Generate `ATTRIBUTIONS.md` from the manifest, for the game's credits screen.

**Done when:**
- `python3 tools/build_loopbank.py --check` passes once Joe has filled the licences in, and fails with a clear message naming the file if any licence is unknown.
- A new test in `v4.test.mjs` asserts that every bank file traces back to a manifest entry.

**Decisions needed from Joe:**
- Open each Freesound page and record the licence. I couldn't open them from my workspace.
- Before launch, either ask the Looperman uploaders for written permission or drop their loops (see `round4/FINDINGS-round4.md` §3).

## Execution Rules
- Read only the Target Files first. Don't open the audio files or `code/bank/**`.
- Run `build_loopbank.py --check` and the tests in a subagent, and report pass/fail plus the first error only.
- Never re-encode or rename source audio.
