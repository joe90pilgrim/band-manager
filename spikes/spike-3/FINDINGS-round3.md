# Rock Manager remake: generative music spike, round 3 findings

Date: 6 Dec 2026 · Status: for review · Follows `../round2/FINDINGS-round2.md` and `../BRIEF-round3.md`

## 1. Summary

Round 3 delivered the four shifts you asked for, and each has a passing measured check:

1. **A sampled band** replaces the pure synth, with genre-specific amps and mix.
2. **Genre idioms** in the writing: metal chugs and double kick, punk two-beat, pop four-on-the-floor, indie off-beat hats.
3. **An independent, wordless singer** who rests while the band answers.
4. **Songs under 60 seconds.**

There's also a **venue and crowd style-fit model** for reviews that reproduces your example: a near-flawless pop band scores 8.0/10 at a metal festival.

The v1 and v2 generators are untouched and still pass their golden files. Generator v3 sits beside them, frozen with its own 45 reference plans.

**The biggest caveat:** shell network access was blocked in this session, so I couldn't download any real sample packs. The sampled band plays a **stand-in bank** I built from instrument models (plucked strings, a struck piano, a modelled voice, synthesised drums). It proves every part of the pipeline: file format, zones, round robins, versioning, decode cost, persistence and mix. Whether it actually sounds less like "Pokémon background music" needs your ears. Real CC0 recordings would sound better again (section 3).

**Recommendations:**

- **Samples:** go CC0-first (Karoryfer drums and bass, FreePats guitar, Versilian keys), with the MIT FluidR3/MuseScore set for gaps. Avoid typical commercial "royalty-free" packs, because their licences forbid shipping extractable samples, and a web app does exactly that.
- **Format:** ship a curated bank of about 2 to 5 MB as Opus, with MP3 as the fallback, cached at install. The phone test page now tells us what your iPhone can decode.
- **Guitars:** record or source clean DI guitar once, and make the genre tone with per-style amps (as the prototype does). One guitar library then covers all five styles.
- **Versioning:** version and freeze banks exactly like generators. Recordings store the bank reference; if a build can't find that bank, it falls back to the synth and says so.
- **Reviews:** keep playing quality and style fit as separate scores. The fit caps the review and dampens the crowd.

## 2. What you need to do (about 25 minutes)

1. Listen to `round3/listening/` using `LISTENING.md`.
2. **Phone test (still outstanding from round 2):** host `device-test/` and run it on your iPhone. It now also checks round 3 song stability (90 songs) and which sample formats your phone can decode, which decides the shipping format.
3. Answer `QUESTIONS-for-Joe.md`.

## 3. A. Royalty-free samples and the sampled renderer

### Sourcing and licensing (researched on the web; nothing downloaded or listened to)

| Source | What | Licence | Fit for a commercial PWA | Notes |
|---|---|---|---|---|
| Karoryfer Samples (Big Rusty, Swirly, Unruly, Gogodze Phu drums; Growlybass, Fashionbass, Black and Blue basses) | Acoustic drum kits; electric basses | CC0 | **Yes**, no credit needed | Large (133 MB to 2.3 GB raw). Needs heavy curation. |
| FreePats Clean Electric Guitar | Fender DI, bridge pickup | CC0 | **Yes** | Has a small (about 3 MB) variant. DI is ideal for our per-style amps. |
| Versilian Community Sample Library (VCSL) | General instruments incl. keys and percussion | CC0 | **Yes** | Designed for lightweight software use. |
| FluidR3 GM / MuseScore General | Full General MIDI set: guitars incl. overdrive and distortion, basses, kits, choir "aahs" and "oohs" | MIT (parts CC0/public domain) | **Yes, with a notice** | The copyright notice must ship with the app (a credits or licences screen). |
| GeneralUser GS | General MIDI set | Permissive custom licence | Risky | Explicitly allows software use, but the author can't vouch for where every sample came from. |
| Salamander Grand Piano / DrumGizmo kits | Piano / drums | CC-BY 3.0 / CC-BY 4.0 | Yes, with credits | Attribution required. |
| Salamander Drumkit | Drums | CC-BY-SA 3.0 | **Avoid** | Share-alike would apply to our derived bank. |
| Freesound | Individual sounds | Per sound: CC0, CC-BY, CC-BY-NC | CC0 yes, CC-BY with credits, NC no | Filter to CC0, and keep a record of each licence at download time. |
| Commercial "royalty-free" packs (Splice, Cymatics and the like) | Anything | Use in your music; no redistribution | **Avoid by default** | Typical terms forbid making the samples available in a way others can extract. A web app ships the raw files to every player. |

**I found no CC0 source of wordless sung vocal one-shots.** The round 3 voice is modelled (glottal pulses through vowel filters). For backing "oohs", MIT choir samples are an option.

### What the prototype does (all measured, headless Chrome)

- **Bank `rm-proc@1`:** 135 one-shot files, 305 s of audio. Guitar and bass DI zones every 4 semitones, palm-muted guitar, piano, organ, pad, voice (5 vowels × 11 pitches), consonants, three drum kits (rock, metal, pop) with 2 or 3 round robins.
  - **Size:** 26.9 MB as WAV, **2.20 MB as Opus**, 3.76 MB as MP3.
  - **Tuning:** all 92 pitched zones within ±2.1 cents.
  - **Reproducible build:** the build tool needed a "bit-exact" Ogg fix; it was producing random stream serials.
- **Decode time** for the whole bank: Opus 0.7 to 0.8 s, MP3 about 0.5 s (desktop headless Chrome; a phone will be slower). With the CPU slowed 6×, decode took 0.9 s.
- **Memory after decoding:** **54 MB** at 44.1 kHz and 59 MB at 48 kHz, because decoded audio is uncompressed 32-bit. Loading only one style's instruments needs 41 to 43 MB. **This is the main mobile risk.** Mitigations: trim tails, fewer zones, and decode only the style being played.
- **Renderer:** same interface as the synth. Per-stem buses with genre amps:
  - metal high-gain with mid scoop
  - punk fuzz
  - rock crunch
  - pop clean with chorus
  - indie jangle
  - double-tracked rhythm guitar panned hard left and right
  - a shared room reverb, bus compression and a final safety clipper
- **Cost:** 63 to 129 audio nodes per second. Offline render of a full sub-60 s song takes 4.5 to 7.3 s. The live scheduler stayed at least 119 ms ahead with the CPU slowed 6×, nothing late.
- **Timing:** kicks land within 0.08 ms of each other relative to the plan (standard deviation). Every stem carries the same fixed latency: Chrome's compressors each add 6 ms of look-ahead, and stems with fewer compressors are delayed to match. Drums, bass and guitar land within 5 ms of each other.
  - **Safari's compressor delay is not verified.**
- **Fallback:** if the bank is missing, can't be decoded, or a recording references a bank this build lacks, the game plays the round 2 synth and flags it (tested).

### Sample-bank versioning (tested)

- A bank is `id@version`, with a hash over every file, onset, zone map and style map. Recordings store `soundBank: "rm-proc@1#2aff0b940b2a"`. Song records don't store a bank: a song is its notes, and how a gig sounds tonight is up to the current build.
- A golden test freezes each bank's hash and refuses to re-baseline a released bank. A file check verifies every Opus and MP3 file against the manifest.
- Five v3 recordings with bank references survived save, a fresh process and reload, with identical plans and the bank resolved. Unknown or altered bank references resolve to "none", which triggers the explicit fallback.

### Bugs the tests caught

1. **Silent drum hits.** The round-robin picker returned negative indexes (a signed XOR), so about 40% of sampled drum hits were silent. Fixed, with a unit test added.
2. **Late attacks.** Plucked-string and voice samples swell in over about 25 ms, so they sounded late against drums. Each sample now has a measured onset, and the renderer starts it that much early.
3. **Different delays per stem.** Each Web Audio compressor adds 6 ms of delay, so stems drifted apart. Stems are now aligned.
4. **A crushed mix.** The first sampled mix was so hot that the limiter flattened every section (all within 2 dB) and clipped. Headroom was added, plus "section dynamics": quieter sections play up to 4 dB softer, so the chorus lifts.
5. **Three of my own measurement traps:**
   - Distorted amps make legitimate energy above 6 kHz, so the click check now uses the dry bass.
   - Overlapping kick tails fooled a level threshold.
   - Rendering at time zero hid the onset alignment.

## 4. B. Genre idioms

| Style | Tempo | Drums | Bass | Guitar | Harmony |
|---|---|---|---|---|---|
| Punk | 172 to 196 | D-beat verses, two-beat "polka" choruses with crashes | Driving 8th roots | Palm-muted 8ths, open downstroke power chords | Major, I-IV-V |
| Rock | 120 to 144 | Backbeat, ride in choruses | Roots with approach notes | Power chord plus pentatonic riff | Mixolydian (flat-seven chords) |
| Metal | 150 to 178 | Gallop kicks locked to the riff, double kick with half-time snare in choruses, breakdown bridge | Locked 16th chugs | Palm-muted low chugs, held power chords | Phrygian (flat-second chords) |
| Pop | 100 to 122 | Four-on-the-floor, 16th hats | Syncopated octaves | Muted "chk" strums, clean chords; piano | Major, I-V-vi-IV with add-9s |
| Indie | 126 to 152 | Motorik, open hats off the beat | Melodic walking lines | Jangly arpeggios | Major with maj7 colour |

**Measured separation** (14 features from the plan, 20 songs per style):

- Every song is classified as its own style in both rounds. The distance between styles roughly doubled from v2 to v3: **metal–pop went from 5.5 to 8.2**, and every pair is now ≥ 4.0 (v2 had pairs at 2.4).
- Metal plays 12 kicks per bar (pop: 4), with 71% of its guitar palm-muted.
- Pop's chords average 4 notes; metal's are power chords and single-note chugs.

**Sound** (full-mix chorus and guitar alone, same seed):

- Metal–pop timbre distance went from 1.19 (round 2 synth) to 2.72 (sampled band). The average across all pairs went from 0.66 to 1.36.
- Metal's guitar is now the noisiest (spectral flatness 0.22 vs pop 0.10). In round 2 all guitars sat between 0.004 and 0.027.

**Not proven:** whether these idioms *sound* idiomatic. That's for your ears (listening pair 2).

## 5. C. Distinct, meandering, wordless vocals

**Design.** The singer has their own phrasing in 4-bar units:

- Sings 2 or 3 bars, then rests while the lead guitar answers.
- Rhythm comes from its own cells (syncopated pick-ups, held notes), not from any instrument.
- Pitch walks with momentum, mostly by step, and lands on chord tones when it holds.
- Glides between close notes, with delayed vibrato.
- Wordless syllables ("ah", "oh", "na", "hey", "ooh"), with a breath at phrase ends.
- Choruses repeat one hook.
- Backing vocals are long "ooh" pads, not doubles of the lead.
- When the singer holds a note, guitars, keys and backing vocals dip around 2.6 kHz to make room.

**Measured** (50 songs; v2 baseline in brackets):

| Measure | v3 | v2 |
|---|---|---|
| 4-bar phrases with a full bar of rest | **100%** | 0.1% |
| Lead guitar over the singer (sounding overlap) | **0%** | 5% |
| Vocal notes that start with a keys note | **31%** | 68% |
| Glides | 20% | 0% |
| Stepwise motion | 87% | 87% |

- Pitch correlation with guitar and keys is near zero in both rounds: round 2's vocal was never a doubled melody. The problem was timbre and masking, which matches your "sounded like a synth".
- The vocal sits 3 to 11 semitones above the rhythm guitar in every style.
- **Evenness:** note-to-note loudness spread is now 1.5 to 2.2 dB in a chorus (round 2: 4.7 to 9.3 dB).
- **Presence (honest result):** in the 1 to 4 kHz band the singer is −6.0 dB (rock), −2.1 dB (metal) and −5.2 dB (pop) against the rest of the band. Round 2 measured −4.7, −0.3 and +1.2, because its synth band was thin.
  - My first version was much worse (−10 to −14 dB). Ducking, presence EQ and a fairer measurement got it to the −6 dB floor I set after seeing the first results; I didn't set that floor in advance.
  - This is the claim most in need of your ears.

## 6. D. 60-second songs

- Templates are now: intro → verse → chorus → turnaround (solo or bridge) → final chorus → one-bar held final chord.
- The generator picks the longest template that fits under 60 s at the song's tempo (including a 2 s ring-out), and the seed chooses between the top two.
- **Measured, 30 seeds per style:**

  | Style | Shortest | Longest |
  |---|---|---|
  | Punk | 41 s | 53 s |
  | Rock | 52 s | 60 s |
  | Metal | 46 s | 60 s |
  | Pop | 43 s | 59 s |
  | Indie | 50 s | 60 s |

  None over 60 s; every structure is complete.
- Every style rings out (the final chord is still sounding 0.3 to 0.6 s later) and ends in silence, with no clipping.
- **Sections lift (sampled render, active level):** rock intro −11.9, verse −9.2, chorus −6.7 dB. Every style shows chorus > verse > intro by at least 1 dB.
- **Clicks:** note ends are no brighter than plucks (rock −36.5 vs −22.4 dB; pop −50.2 vs −19.3). A deliberate hard cut is caught.
  - Metal's back-to-back 16ths leave no clean gaps, so there I can only show that note ends are 6 dB below the hard-cut level.
- **Benchmarks:**

  | | Round 3 |
  |---|---|
  | Plan size (raw) | 41 to 68 KB |
  | Plan size (gzipped) | **8 to 13 KB** (round 2: 21 to 29 KB) |
  | Song record | 243 to 249 bytes |
  | Recording record with bank reference | about 766 bytes |
  | Render time | 4.5 to 7.3 s per song (sampled) |
  | Live scheduler | at least 119 ms ahead at 6× CPU throttle |

## 7. E. Venue and crowd style fit

- **Styles are points on four axes** (heaviness, energy, polish, alternative). Distances are stored as a fixed table so every device computes the same numbers.
  - Pop–metal is the furthest pair (1.0); punk–metal is close (0.38).
- **Venues** have a crowd mix and an openness: pubs and festivals forgive more than specialist clubs.
- **The breakdown fields the UI gets:**
  - `technicalScore`: playing only, from mistakes.
  - `styleFitScore`
  - `crowdScore`: playing dampened by mismatch, plus fame.
  - `reviewCap = 10 − 7.7 × mismatch²`
  - `finalReviewOutOf10 = min(cap, 0.6 × technical + 0.4 × crowd)`
  - Flags: tight, sloppy, home crowd, style mismatch, style clash, capped, nerves, off night, great night.
  - Standout and weak-link members.

**Tested:**

- A pop band at skill 95 plays a clean set (9.9 for playing) and gets **8.0/10 at a metal festival** (capped, style clash). It gets 3.5 at a specialist metal club and 9.6 at a pop arena.
- Reviews never improve as style distance grows: checked across every style and venue, and along a pop-to-metal crowd blend.
- Skill never changes fit, and the venue never changes the playing score. Good playing never lifts a review past the cap. A sloppy metal band at a metal club still scores under 6.
- Same input, same review.

| Top band (skill 95) | Pub | Rock club | Indie venue | Punk squat | Metal club | Metal festival | Pop arena |
|---|---|---|---|---|---|---|---|
| Punk | 9.3 | 9.2 | 9.1 | 9.6 | 9.0 | 9.2 | 8.2 |
| Metal | 9.1 | 9.1 | 8.4 | 9.0 | 9.5 | 9.4 | 7.5 |
| Pop | 9.3 | 8.2 | 8.1 | 5.7 | 3.5 | **8.0** | 9.6 |

## 8. Risks

1. **Decoded memory (about 54 MB for the whole bank)** on older phones. Curate the bank, trim tails, and load per style.
2. **Safari support** for Ogg Opus and its compressor delay are both unknown. The device test now checks the format; MP3 is the safe fallback.
3. **The stand-in bank is not real recordings.** The real test of "less Pokémon" is real CC0 samples through the same pipeline.
4. **Vocal presence** is still behind round 2's in the 1 to 4 kHz band (section 5).
5. **Per-style mix trims are large** (up to +30 dB on pop's sparse lead guitar). They work, and they hold on songs they weren't tuned on, but they should be re-done once real samples arrive.
6. **One-file prototype size:** the page grew to 3.1 MB because the bank is embedded. Production should cache sample files with the service worker instead.

## 9. Limits

- Nothing was judged by ear.
- No real phone, no Safari: headless Chrome on a server.
- No real samples, because downloads were blocked.
- Melodies are still rule-based.
- Review numbers are a first calibration around your one example.

## 10. How to run (from `code/`)

| What | Command |
|---|---|
| Build (TypeScript, bank embed, pages) | `python3 build.py` |
| Build the sample bank (reproducible) | `python3 tools/build_bank.py` |
| Check bank tuning | `python3 tools/check_tuning.py` |
| Round 3 logic tests (13) | `node test/v3.test.mjs` |
| Persistence with banks | `node test/persist3.test.mjs` |
| Round-robin picker | `node test/sampler.test.mjs` |
| Bank versioning | `python3 test/bank_test.py` |
| Golden files (v1, v2, v3: 105 plans) | `node test/golden.test.mjs` |
| Round 3 audio | `python3 test/audio_test3.py` |
| Round 3 mix calibration | `python3 test/calibrate_mix3.py --write` |
| Listening set | `python3 test/make_listening3.py` |

Round 2 suites still run unchanged: `logic.test.mjs`, `persist.test.mjs`, `audio_test.py`, `ui_test.py`.
