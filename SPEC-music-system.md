# Music system spec (rounds 1 to 5)

Copied from `spikes/round3/SPEC-music-system.md` and extended with section 13. Sections 1 to 12 describe round 3 (v3) and still hold for it; section 13 covers v4 and v5.

Status: draft from spike round 3, 6 Dec 2026. Replaces the round 2 draft. Items marked **[Joe]** wait on a decision (`QUESTIONS-for-Joe.md`). Reference code: `code/src/gen/` (generators v1, v2, v3 and reviews, TypeScript), `code/src/render/` (synth and sample engines), `code/tools/` (bank build).

## 1. Purpose

The game generates original music for each band: who's in it, their style, skill and traits, and the gig all shape what the player hears. Songs persist so singles can chart and appear on albums, and must play back identically. Gigs are reviewed on how well the band played and how well its style suits the venue's crowd.

Everything is generated or uses cleared samples (CC0 first, MIT or CC-BY with credits). No real songs, and nothing from the original game.

## 2. Architecture

1. **Generator** (pure TypeScript, deterministic). Input: song (seed, style, generator version), band, performance context. Output: JSON plan.
2. **Review** (pure TypeScript). Input: plan report, venue, fame. Output: score breakdown and flags. Not versioned; it can be retuned freely.
3. **Renderer** (Web Audio). Two engines with one interface (`buildBuses`, `scheduleStep`, `applyLayers`, `setLayers`):
   - **Sample engine** (default): a versioned sample bank plus Web Audio amps, EQ and reverb.
   - **Synth engine** (round 2): the fallback.

   The renderer owns all levels and tone.
4. **Game integration:** records, gigs, charts, sample-bank loading and caching.

Generator layers, unchanged from round 2:

- **Composition:** song seed only.
- **Arrangement:** role, base skill, flair.
- **Performance:** seeded by song, context and member; uses skill, traits, context and demand.

Changing one member never changes another member's notes.

## 3. Generator versions

| Version | Status | Songs |
|---|---|---|
| 1 | Frozen | Round 1: 8-bar loop |
| 2 | Frozen | Round 2: 2 to 3 minute songs |
| 3 | Frozen | Round 3: 40 to 60 s songs, genre idioms, independent vocal |
| 4 | Frozen | Round 4: arrangements of real loops (`loop-v1`) |
| 5 | **Current** | Round 4 hybrid (`hybrid-v1`): round 3 band over real drums and real vocals |

Rules:

- Never edit a released version or its golden file (`test/golden/v{n}.json`); the freeze tool refuses.
- New behaviour means a new version folder, registered in `songs.mts`.
- No engine-approximated maths in generator code (`Math.sin`, `cos`, `log`, `exp`, `pow`, `sqrt`, `random` and so on; a lint test enforces this).
- Plans contain no −0.
- Style data and templates are part of their generator version.

## 4. Song structure (v3)

- **Templates (bars):**
  - 37: intro 4, verse 8, chorus 8, turn 8, chorus 8, end 1
  - 31: 2, 8, 8, 4, 8, 1
  - 29: 2, 8, 8, 2, 8, 1
  - 27: 2, 4, 8, 4, 8, 1
  - 20: 1, 4, 8, 2, 4, 1
- **Selection:** the templates that fit `bars × barSeconds + 2 ≤ 60`. The seed picks between the two longest.
- **The turn** is the style's solo (punk, rock, indie) or bridge (metal breakdown, pop).
- **The final bar** is a held chord with kick, crash and low tom; nothing plays after it, and the renderer lets it ring 2 s.
- **Section intensities:** intro 0.35, verse 0.62, chorus 1.0, bridge 0.62, solo 0.92, outro 0.5.
- **Layer entries** (fade width 0.08): drums −0.08, bass 0.10, rhythm 0.25, keys 0.40, vocals 0.52, backing 0.66, lead 0.80.
- **Section dynamics (renderer):** stem gain × 10^((intensity − 1) × 4 / 20), so quiet sections are up to 4 dB softer.
- **Default layering:** follow the song, with a manual override (as agreed in round 2).

## 5. Genre idioms (v3 style data, `styles3.mts`)

Per style:

- tempo range and key roots
- mode (major, mixolydian, phrygian)
- melody scale
- chord progressions for verse, chorus and turn
- drum grooves for intro, verse, chorus and turn (lanes: kick, snare, closed hat, open hat, ride, crash, floor tom)
- riff strings for the rhythm guitar (tokens: P power chord, M muted power chord, m muted low chug, N lick note, C open chord, x muted strum, A arpeggio, - ring, . rest)
- bass strings (R root, O octave, F fifth, W walk, A approach)
- keys mode (piano, pad, organ, stabs, arp)
- vocal personality (register, held-note share, syncopation, glide, rest bars, behind-the-beat lag, syllable set)
- tone hint (drive)

The idiom table is in the findings, section 4.

Weak drummers (skill under 45) drop double-kick grooves to a simple kick.

## 6. Vocals (v3)

- **4-bar units:** sing 2 or 3 bars (by style), then at least one bar of rest.
- **Rhythm** from vocal cells: short, syncopated, held. The last note of a unit is held.
- **Pitch:** walk on the melody scale with momentum (reverse with p = 0.3; step 1 at 78%, 2, occasionally 3), snapped to chord tones on downbeats and held notes.
- **Register:** style window (for example metal +12 to +24 semitones above the octave of the root; chorus +2 to +3 higher).
- **Event fields:** `syl` (0 to 4 = a, e, i, o, u), `gl` (glide), `end` (phrase end), `det` (detune from performance).
- **Choruses** reuse one hook. Verses alternate two units.
- **Lead guitar** plays only in bars where the vocal rests, plus the solo.
- **Backing vocals** are "ooh" pads on chord thirds in choruses.
- **Renderer (sample engine):**
  - vowel sample by `syl`, pitched by playback rate within ±1.5 semitones of the zone
  - consonant onsets ("n" on alternating a/o notes, "h" on e)
  - glide by playback-rate ramp (90 ms)
  - delayed vibrato (24 cents lead, 10 cents backing)
  - breath gap at phrase ends
  - vocal bus: high-pass 160 Hz, compressor, −4 dB at 350 Hz, +12 dB at 2.8 kHz, high shelf +4 dB at 5 kHz
- **Ducking:** while the lead vocal sounds, rhythm, lead, keys and backing dip by up to −12 dB at 2.6 kHz (plan-driven automation, 20 ms in, 60 ms out).

## 7. Performance and gig pressure

Unchanged from round 2 (the v2 performance layer and trait registry are reused by v3 as frozen modules).

## 8. Gig reviews (`review.mts`)

**Inputs:** the plan's style and stats, a venue `{ crowd: {style: weight}, openness 0-1 }`, and fame (0 to 1).

```
fit       = Σ weight × (1 − STYLE_DISTANCE[bandStyle][crowdStyle]) / Σ weight
mismatch  = (1 − fit) × (1 − 0.8 × openness)
technical = 10 × (1 − errorRate / 0.25), clamped 0..10        (wrong + dropped notes over ideal notes)
crowd     = technical × (1 − 0.5 × mismatch) + fame
cap       = 10 − 7.7 × mismatch²
final     = min(cap, 0.6 × technical + 0.4 × crowd)
```

- **Flags:** tight (≥ 8.5), sloppy (< 5), homeCrowd, styleMismatch (≥ 0.2), styleClash (≥ 0.45), capped, nerves (any member pressure > 0.15), offNight, greatNight. Standout and weak link when the spread in effective skill is ≥ 10.
- **STYLE_DISTANCE** is a stored table derived from four axes (heaviness, energy, polish, alternative). Regenerate it if the axes change.
- **Starting venue list:** pub, rock club, indie venue, punk squat, metal club, metal festival, pop arena.
- **Calibration anchor:** a near-flawless pop band at a metal festival scores 8.0. **[Joe: confirm the other anchors]**
- **Guarantees (tested):**
  - Monotonic in distance.
  - Skill-independent fit; venue-independent playing score.
  - The final score never exceeds the cap.
  - Deterministic.

## 9. Sample banks

**Manifest** (`bank/<id>-<version>/manifest.json`):

- `bankId`, `version`, `sampleRate`, `license`
- `files: { id: { seconds, onset, opus: {path, bytes, sha256}, mp3: {…} } }`
- `instruments`:
  - `zones`: `[{root, lo, hi, file}]`
  - `vowels`: a set of zones per vowel
  - `kit`: drum id → list of round robins
  - `oneshots`
- `styles`: per style, which instrument plays drums, bass, rhythm (plus palm-muted), lead and keys, and the amp names
- `bankHash`: SHA-256 over file hashes, onsets, instruments and styles

**Rules:**

1. A released bank is frozen: its golden hash is in `test/golden/bank-<id>-<version>.json`, and `test/bank_test.py` verifies every file and refuses re-baselining.
2. Builds are reproducible (fixed seeds, bit-exact encodes).
3. `RecordingRecord.soundBank = "<id>@<version>#<12 hex of bankHash>"`. A song record has no bank.
4. To play a recording, use `resolveBank(ref, banksInThisBuild)`. If nothing resolves, use the synth engine and flag `bankMissing` to the UI.
5. Live gigs use the newest bank in the build.
6. Until launch, a bank may be replaced (with a version bump). After launch, keep any bank a released recording references. **[Joe: sound permanence after launch]**

**Playback rules:**

- Pick the zone containing the note; rate = 2^((note − root)/12).
- Start the sample `min(40 ms, onset/rate)` early.
- Envelope: linear attack, hold, raised-cosine release (no corners).
- Round robin = `pickRR(step, salt, n)`, deterministic and always ≥ 0.
- Distorted rhythm guitar is double-tracked: a second take +11 ms, +7 cents, panned hard right.
- Stems are latency-aligned: a stem with fewer compressors is delayed by 6 ms per missing compressor (Chrome-measured look-ahead; Safari to be checked).

**Loading:**

- Decode once per sample rate.
- Prefer decoding only the current style's instruments (about 41 to 43 MB instead of 54 MB).
- Cache files with the service worker at install; the first gig must not wait on the network.

**Format:**

- Opus at 40 to 48 kbps mono, with MP3 at 96 kbps as the fallback.
- Choose per device with `canPlayType` plus a decode probe. **[device test result pending]**

**Budget (proposed):** ≤ 5 MB compressed, ≤ 30 MB decoded for one style. **[Joe]**

## 10. Mix (sample engine)

- Levels relative to drums, measured as active level over a chorus (lead over its solo, or the chorus where it only answers):

  | Stem | Target |
  |---|---|
  | Bass | −3 to +1 dB |
  | Rhythm guitar | −3 to +1 dB |
  | Lead vocal | 0 to +3 dB |
  | Lead guitar | −7 to +4 dB |
  | Keys | −8 to −4 dB |
  | Backing vocals | −8 to −3 dB |

- `MIX3` base levels plus `STYLE_TRIM3_DB` per style, calibrated on 3 seeds with `test/calibrate_mix3.py` and checked on 2 other seeds. Re-run after any bank change.
- Master: gain 0.3, then a glue compressor, a limiter at −2 dB, and a soft safety clipper. Room reverb sends: vocals 0.28, backing 0.45, lead 0.25, keys 0.2, drums 0.08.

## 11. Records

```ts
SongRecord      { recordSchema: 1, id, title, seed, style, generatorVersion, bars, bpm, durationSec, structure, fingerprint }      // about 250 bytes
RecordingRecord { recordSchema: 1, id, songId, generatorVersion, context, lineup, planHash, planGzB64?, soundBank? }            // about 770 bytes (+ about 13 KB with the stored plan)
```

Hybrid persistence is unchanged from round 2:

- Regenerate from the record with the frozen generator.
- Check `planHash`.
- Fall back to the stored plan for released recordings.

## 12. Quality gates (CI)

| Check | Command |
|---|---|
| Golden files for every generator version | `node test/golden.test.mjs` |
| v2 logic | `node test/logic.test.mjs` |
| v3 logic: 60 s, idioms, vocal independence, reviews, maths lint | `node test/v3.test.mjs` |
| Persistence (v1, v2, v3, bank references) | `node test/persist.test.mjs`, `node test/persist3.test.mjs` |
| Bank integrity and freeze | `python3 test/bank_test.py` |
| Round-robin picker | `node test/sampler.test.mjs` |
| Synth renderer | `python3 test/audio_test.py` |
| Sample renderer: length, clipping, endings, section lift, clicks, holdout levels, vocal presence and evenness, genre timbre, bank decode, timing, live scheduler | `python3 test/audio_test3.py` |
| UI at 390 px | `python3 test/ui_test.py` |

## 13. Rounds 4 and 5 (locked)

The ticket list in the round 3 findings is replaced by `tickets/` (see `tickets/INDEX.md`).

### Banks
- Three kinds of bank: loop banks (`rm-loops-*`), drum banks (`rm-drums-<genre>-1`) and the vocal bank (`rm-vocals-1`).
- Each one is versioned and hash-frozen. Never rebuild a released bank with different output; bump the version.
- Every source loop is listed in `code/assets/loops/manifest.json`, the single source of truth.

### Generator v5 (composition rules)
- The round 3 band plays notes (bass, guitar, keys) over real drum loops and real vocal phrases.
- Drums come from the genre's drum bank, using its cut points. Vocals come from the vocal bank, pre-shifted -3 to +3 semitones.
- Generator maths stays `+ - * /` and the seeded streams only. v1 to v4 stay registered and replay unchanged.
- New songs use v5 (`CURRENT_GENERATOR = 5`). Older songs and recordings replay on the generator they were made with.

### Default mix (m5)
- Each genre has default fader levels, taken from Joe's levels (`mixDefaults.mjs`).
- The player's Studio faders are saved on the recording as dB offsets around that default (-12 to +12, steps of 0.5).

### The one door (m6)
- The game calls only `AudioPreviewService` (`playSongPreview`, `playRecording`, `preload`). It never touches Web Audio, banks or generators directly.
- Audio never blocks the UI or a turn.

### Record fields
- `SongRecord` adds `drumBank` and `vocalBank` (and `loopBank` for v4). An unknown bank fails with a clear error.
- `RecordingRecord` adds `mixLevels`: the player's faders as dB offsets.

### Licences (m1)
- Only manifest entries with a confirmed licence ship: `CC0-1.0`, `CC-BY-4.0` (with credit) and Looperman loops (`looperman-royalty-free`, approved by Joe on 2026-12-07).
- Looperman acapellas are never used (personal, non-commercial licence).

### Open risks
1. It may still sound like a collage rather than a band, because loops come from different uploaders and rooms. Matched sets per genre are the fix.
2. Memory on low-end phones: only the active song is decoded, but that is still tens of MB. Lower sample rates or mono drums would help. Android checks only for now; iPhone is parked.
3. The vocal bank is wordless, so vocals are texture rather than lyrics.
