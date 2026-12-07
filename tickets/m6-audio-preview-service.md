# Ticket: AudioPreviewService: the one door between the game and the music system

## Summary
- **Status:** Ready once m4 is done. The interface can start now against v4.
- **Ceiling:** Sonnet · High
- **Worker:** Claude Code
- **Depends on:** m4 (engine) and m5 (mix). The gameplay tickets in set 2 call this and nothing else.

## Target Files
- `code/src/audio/AudioPreviewService.mts` (new): the public interface.
- `code/src/audio/bankLoader.mjs` (new): fetch, decode, cache and evict per song.
- `code/src/render/hybridRenderer.mjs`, `code/src/render/loopRenderer.mjs`: these are used by the service and must not be changed by it.
- `code/test/preview.test.mjs` (new), `code/test/ui_test.py` (extend)
- `SPEC-gameplay.md` §1 and §7: these define `playSongPreview(band, song, context)`.
- **Do not touch:** generators, banks and golden files.

## Scope
**Goal:** gameplay code never touches Web Audio, banks or generators directly.

**Interface:**
- `playSongPreview(band, song, context, opts?)`
  - `context`: `{ kind: 'studio', studioTier, mixLevels }` or `{ kind: 'live', gigId, venueId, demand }`
  - returns `{ stop(), ended: Promise, durationSec, plan }`
- `playRecording(recording)`: replays exactly.
- `preload(song)` and `unloadAll()`
- `onStatus(cb)`: reports `loading | ready | playing | fallback | error`.

**Behaviour:**
- Only one preview plays at a time; starting another stops the current one with a 80 ms fade.
- Decode only the current song's loops, phrases and samples, and evict them on the next song.
- **Unlocking audio:** call `unlock()` from the first tap, and handle the iOS audio session the way `device-test/` does.
- **If a bank is missing or fails to decode:** fall back to the round 3 sampled engine with a `fallback` status, so play is never blocked (gameplay spec, "Gameplay First").
- **Page hidden:** pause; resume when it's visible again.

**Done when:**
- `preview.test.mjs` passes with a fake AudioContext, covering:
  - single playback
  - eviction
  - fallback
  - replaying a recording gives the same plan hash
- `ui_test.py` passes in headless Chrome:
  - a tap starts audio within 1.5 s on desktop
  - no console errors
  - memory stays flat across 10 song switches (±10%)

**Decisions needed from Joe:**
- Run `device-test/` on his iPhone, ticket T4 from round 3, which is still open. This is a gate on shipping, not on building.

## Execution Rules
- Read only the Target Files first. The renderers are read-only context.
- Run headless browser tests in a subagent. Report only pass/fail and timings.
