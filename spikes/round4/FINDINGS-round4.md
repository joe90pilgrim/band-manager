# Rock Manager remake: music spike, round 4 findings (real loops)

**Status update (m7):** signed off by ear; the hybrid engine (v5) is now the game's default generator. The locked spec is `SPEC-music-system.md` at the repo root.

Date: 6 Dec 2026 · Status: for review by ear · Follows `../spikes/spike-4/brief.md` and `../round3/FINDINGS-round3.md`

## 1. Summary

Round 4 replaces synthesis with real recorded loops, as you asked. It's instrumental, with one indie/grunge test bank, and every measured check passes:

- **Loop bank:** six of your seven Looperman loops have been stretched to 130 BPM, moved into E, encoded, hashed and versioned as `rm-loops-indie@1#134ada3420f8`.
- **Arranger:** generator v4 (engine `loop-v1`) turns a seed into a 49 to 60 second song: intro, verse, chorus, turnaround, chorus, then a final hit that rings out. It varies the drop-outs, fills, loop choice and tempo by seed.
- **Performance:** skill, traits and gig pressure now act beat by beat on the real audio. A player can come in late or early, drift out of tune, or miss beats, and live rooms add mud and harshness. A skill-90 studio take stays clean.
- **Style fit:** round 3's venue and crowd model runs unchanged on v4 plans and is in the new page.
- **Legacy:** v1 to v3 are untouched. Every round 2 and round 3 test still passes, including the 105 golden plans and both audio suites.

**Nothing here has been judged by ear.** Whether it sounds like a band is the open question. My main worry is that loops from different uploaders, forced to one tempo and key, will sound like a collage. That's the first thing to listen for (section 7).

## 2. What you need to do (about 15 minutes)

1. Open `code/rock-manager-loop-spike.html` by double-clicking it. It carries its own audio, so it needs no server, and it works on a phone too. Try a few seeds, drag the skill slider, and switch between venues.
2. Listen to `round4/listening/` using `LISTENING.md` (three A/B pairs).
3. Correct anything wrong in `code/assets/loops/manifest.json`. I estimated tempo and key from the audio, so they're a guess, not Looperman's listings. Then run `python3 tools/build_loopbank.py`.

## 3. A. Loop bank

| Loop | Role | Native | Change | Bars at 130 |
|---|---|---|---|---|
| shorty drums | drums | 130 BPM | none | 16 |
| gunhild drums | drums | 152 BPM | −14.5% tempo | 8 |
| indie dirty bass | bass | 120 BPM, E minor | +8.3% tempo | 8 |
| 140bpm bass | bass | 140 BPM, E♭ minor | −7.1% tempo, +1 semitone | 4 |
| slowcore guitar | guitar | 120 BPM, E major | +8.3% tempo | 8 |
| y2k grunge guitar | guitar | 120 BPM, E minor | +8.3% tempo | 12 |
| underdark guitar | (excluded) | 100 BPM | would need +30% | |

- **Stretch limits.** The brief's ±5% tempo limit was meant for changes at play time. At build time, Rubber Band keeps the pitch while it stretches, so the build allows up to 10% on pitched loops and 15% on drums. Underdark is over that, so it's listed in the manifest with its reason rather than silently dropped.
- **Size.** Opus is 1.1 MB for the whole bank and MP3 is 2.0 MB.
- **Build.** The bank rebuilds bit-identically. A frozen hash check refuses a changed rebuild of a released bank, and every file is checked against its SHA-256.
- **Memory (the round 3 risk).** Only the active song's loops are decoded: **21 to 29 MB per song**, against round 3's 54 MB. The whole bank would be 36.6 MB. Decoding takes 0.2 to 0.3 s in desktop headless Chrome. Most of it is the 16-bar drum loop (10 MB). Decoding at 22 kHz, or keeping bass and drums mono, would roughly halve it if phones struggle.
- **Formats.** Chrome trims the MP3 encoder padding, so the MP3 fallback lines up with Opus to the sample.
- **Licence.** These are Looperman loops: royalty-free but **not CC0**. The manifest records the source URL and licence for every loop. Before shipping, check Looperman's terms for raw loops a player can extract from a web app, or swap in CC0 loops.

## 4. B. Arrangement (measured)

- **Length.** All 300 test seeds fall between 49.5 and 59.9 s, with every section present and tempo within ±5% (124 to 137 BPM).
- **How it works.** One playback rate applies to the whole band, so tempo and pitch move together (under a semitone) and the players stay in tune with each other.
- **Variety.** 50 seeds gave 50 different songs, built from 8 loop combinations and 43 distinct shapes. The shape comes from:
  - 7 templates
  - 4 intro types: guitar alone, drums first, the full band, or the riff then the band
  - 3 verse drop-outs
  - 4 turnarounds: breakdown, guitar alone, half-bar chop, stop-time
  - stutter and stop fills at the end of sections
- **Distinctness by measurement.** The loudness envelopes of seeds 1 and 4 correlate at only 0.2.
- **No clicks.** For this test I swapped each loop for a pure tone, so any glitch shows up as a burst above 5 kHz:
  - Beat seams, loop changes, fills, drop-outs and a sloppy full band all stay at −69 to −77 dB.
  - A deliberate hard cut shows at −36 dB, so the check does catch real clicks.
- **Endings.** The final hit rings out (−11 to −15 dB half a second in) and fades to silence. Nothing clips; the peak is 0.75.
- **Sections lift**, but only slightly. Choruses beat verses by 0.2 to 0.9 dB, because most of the lift comes from which players are in.

## 5. C. Skill, traits and pressure

The v2 performance model (skill, traits, pressure, tonight's form) is reused unchanged and read at beat level:

- **Timing:** each beat slice is nudged early or late. A weak player also loosens the whole band through cohesion.
- **Tuning:** bass and guitar drift slowly, with some beat-to-beat scatter.
- **Missed beats and dropped bars:** muted with 10 ms fades. Studio misses are mostly treated as punched in.
- **Drummer losing the place:** a beat is repeated.
- **Live dynamics:** bar-to-bar level wobble.

Same song, skill 90 in the studio against skill 35 at a gig with 90% pressure:

| Measure | Skill 90, studio | Skill 35, big gig |
|---|---|---|
| Drum onset timing spread (from the audio) | 2.8 ms | 14.2 ms |
| Silent beats, bass and guitar | 0 | 7 |
| Detune spread | 1.3 cents | 8.6 cents |
| Playing score | 10.0 | 2.7 |

Average playing score over 30 seeds:

| Band | Playing score |
|---|---|
| Skill 90, studio | 10.0 |
| Skill 90, live (pressure 0.5) | 9.8 |
| Skill 60, live (pressure 0.7) | 8.2 |
| Skill 35, studio | 8.8 |
| Skill 35, live (pressure 0.3) | 6.8 |
| Skill 35, live (pressure 0.9) | 1.4 |

Traits also show up in the averages:

- Reliable lifts a big gig from 4.3 to 7.3.
- Better live lifts 7.7 to 8.8.
- Better in the studio lifts 8.6 to 9.1.

**Tone.** The studio take is clean, with gentle glue compression and a small room. Live gigs get the venue's room plus mud (250 Hz) and harshness (3 kHz), and sloppier bands get more of both. Measured against the studio, a punk squat adds 1.6 dB of low-mid and 2.0 dB of upper-mid.

## 6. D. Venue and crowd fit

- The new page has venue, gig pressure, fame, studio/live and "another night" controls. It also has a "review the band as" selector, so you can test mismatches the single indie bank can't play yet.
- A skill-95 indie band scores:
  - 9.4 at the indie venue
  - 9.3 at the pub
  - 8.5 to 8.9 at most other venues
  - 6.0 at the metal club, where the review is capped
- Reviewed as a pop band, it still gets round 3's **8.0 at a metal festival**.
- Reviews never improve as the crowd moves further from the band's style, skill never changes fit, and the venue never changes the playing score.

## 7. Risks and limits

1. **It may sound like a collage, not a band.** The loops come from five uploaders with different rooms and guitar tones. This is the biggest risk, and it needs your ears. The fix is matched loop sets, one producer's drums, bass and guitar recorded together per genre.
2. **Key and beat guesses.** The slowcore guitar (E major) under E-minor bass may clash. The y2k riff could be 160 BPM rather than 120, which would put it off the drums' beat.
3. **Too few loops for strong variety.** Two loops per role means seeds mainly change the shape rather than the parts. Three or four loops per role per section would help most.
4. **No vocals, no keys.** Keys and vocal players are kept in the band but play nothing in this bank.
5. **Pitch shifting at play time is coupled to tempo.** Independent ±2 semitone shifts would need build-time copies of each loop (more megabytes) or a time-stretcher on the phone. I'd only do this if songs in one bank feel too samey.
6. **Untested on a real phone, or in Safari.** I measured in desktop headless Chrome. Safari's Ogg Opus support is unknown, which is why the MP3 fallback exists.
7. **Prototype page size.** It's 4.5 MB because both formats are embedded in it. Production would fetch the loops and cache them with the service worker.
8. **Mid-play changes don't land live.** Changing the band during playback restarts the song rather than changing it at the next bar.

## 8. Decisions waiting on you

- **Generator v4 is golden-frozen** (60 plans, `test/golden/v4.json`) so nothing drifts by accident. Nothing has shipped yet, so if your listening changes the arranger, I'll delete that file and re-freeze.
- **`CURRENT_GENERATOR` stays at 3** until you sign off by ear. v4 is available as `LOOP_GENERATOR`.
- **Spec and tickets.** Per the brief, `SPEC-music-system.md` and the Claude Code tickets get updated once you've signed off. Section 9 lists what they will lock.

## 9. What the spec would lock (for gameplay)

- **SongRecord** gains `loopBank`. A v4 song is its seed plus its bank: about 290 bytes.
- **RecordingRecord** copies `loopBank`. It's about 460 bytes, with a plan hash that is checked on replay. If the bank is unknown, the game refuses with a clear error.
- **The game calls:**
  - `createSong({…, generatorVersion: 4})`
  - `createRecording(song, lineup, takeId)`
  - `livePerformance(song, band, {id, demand, venue})`
  - `reviewGig({plan, venue, fame})`
- **The renderer:** `loadLoops(ctx, bank, loopsUsed(plan), …)` then `schedulePlan(ctx, plan, buffers)`.

## 10. How to run (from `code/`)

| What | Command |
|---|---|
| Build everything (TypeScript, banks, both pages) | `python3 build.py` |
| Rebuild the loop bank after editing the manifest | `python3 tools/build_loopbank.py` |
| Check the manifest only | `python3 tools/build_loopbank.py --check` |
| Round 4 logic (14 tests) | `node test/v4.test.mjs` |
| Round 4 audio (11 checks, headless Chrome) | `python3 test/audio_test4.py` |
| Round 4 listening set | `python3 test/make_listening4.py` |
| Golden files (v1 to v4: 165 plans) | `node test/golden.test.mjs` |

The round 2 and 3 suites run unchanged. Round 3's page is still `rock-manager-music-spike.html`, and the new one is `rock-manager-loop-spike.html`.
