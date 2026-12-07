# Rock Manager remake: generative music spike, round 2 findings

Date: 6 Dec 2026 · Status: for review · Follows `../round1/FINDINGS-round1.md` and `../BRIEF-round2.md`

## 1. Summary

Round 2 turned your answers into working, tested behaviour. Songs now have a shape (intro, verses, choruses, solo or bridge, outro and a final chord), gigs put measurable pressure on weaker players, members have traits, and songs can be saved and recorded so they play back identically. Every objective from A to F has a passing check, except the things that need your ears or your phone, which are packaged for you to run.

**Recommendations in one breath:**

1. **Songs:** store a tiny song record (about 260 bytes) and regenerate the music from it using frozen, versioned generators. For released recordings (singles and albums), also keep a compressed copy of the plan (about 30 KB) as a safety net. Don't store audio.
2. **Gig pressure:** per member, from the gap between gig demand and that member's ability. Pressure lowers the average and widens the range, with bad nights much bigger than good ones, and part of each night's form is shared by the whole band.
3. **Traits:** a small data registry of modifiers on the performance layer. Four traits are in; adding one is a data change.
4. **Layering:** follow the song by default (choruses fullest), with a manual override. This needs your sign-off.
5. **Sound:** keep the drums as they are. Choose a vocal approach (A or B) and a guitar drive by ear from the A/B files.
6. **Before more audio work:** run the phone check page on your iPhone. It's the biggest unknown left.

**What I could not verify:** anything by ear; real iPhone and Android behaviour; Safari's JavaScript engine producing identical songs (the device page checks this for you).

## 2. What you need to do (about 20 minutes)

1. Listen to the files in `listening/` using `listening/LISTENING.md`.
2. Put `device-test/` on a web address and run it on your iPhone (`device-test/README.md`). Paste the copied results back to me.
3. Answer the questions in section 10.

## 3. A. Gig pressure model

**Design decisions**

| Question | Decision | Why |
|---|---|---|
| Band-level or per-member ability? | **Per member.** Each member's gap is `demand - ability` (after traits), zero if they are comfortable. | Weak players crack and strong ones don't, which is realistic and gives gig-review stories ("the bassist fell apart"). The band still varies more overall because the weakest members drive it. |
| Mean, variance or both? | **Both, asymmetrically.** Pressure takes a fixed amount off skill every night, and adds a "form" draw where bad nights are about three times bigger than good ones. Pressure also adds bar-to-bar dips (some bars go much worse than others). | Matches "more variation, especially at the lower end with missed notes". |
| Shared or individual nights? | **Both.** 60% of each night's form is shared by the band, 80% is personal (the weights keep the overall spread the same). | With purely individual form, the band's overall result averaged out and the spread hardly grew. Measured and fixed. |
| Where do performance seeds come from? | From (song seed, context, gig id, member id). | The same gig replays identically; a new gig is a new night. Tested. |
| Studio | No gig pressure; each member keeps their best of three takes; error rates halved; timing slop reduced. | "Studio should be cleaner overall". |

Demand is a number from 0 to 1 that the game supplies. The page maps it to venue names (rehearsal room, pub, club, theatre, arena, stadium) as a suggestion only.

**Measured** (rock song, all seven members at skill 50, 150 different gigs per row; "errors" are wrong plus missed notes as a percentage of notes)

| Gap (demand minus ability) | Errors: average | Errors: best night (10th pct) | Errors: worst night (90th pct) | Timing slop (ms) | Skill on the night: spread |
|---|---|---|---|---|---|
| 0 (comfortable) | 9.2% | 8.4% | 10.2% | 16.7 | 0 |
| 0.1 | 12.0% | 10.5% | 13.4% | 19.2 | 2.4 |
| 0.2 | 14.6% | 12.3% | 16.9% | 21.7 | 4.8 |
| 0.3 | 17.1% | 14.2% | 20.5% | 24.1 | 7.2 |
| 0.4 | 19.0% | 16.0% | 22.0% | 25.8 | 8.9 |
| 0.5 | 20.3% | 17.5% | 23.2% | 27.0 | 9.9 |

- Average errors, worst nights, timing slop and night-to-night spread all rise steadily with the gap. Tested.
- When ability meets or exceeds demand, the plan is **byte-identical** to the same gig with no demand at all. Tested.
- For one member, bad nights outweigh good nights by more than two to one (gap 0.3: median skill 39.5, worst-tenth 15.6, best-tenth 47.1). Tested.
- A skill-95 drummer is completely unaffected at a gig that pushes skill-50 bandmates around. Tested.
- **Finding:** the spread of *error rates* stops widening beyond a gap of about 0.3, because weak players hit the floor (there is a ceiling on how many mistakes a player can make). Skill spread keeps widening. This is a tuning question: how bad should a disaster gig get? File `05b` lets you judge.

## 4. B. Traits and live/studio context

Traits are data in `src/gen/traits.mts`. Each one changes only the performance layer, never the song. A test adds a made-up trait at run time and shows it working with no code change.

| Trait | What it changes | Applies |
|---|---|---|
| Reliable | Halves the effect of gig pressure; halves night-to-night and bar-to-bar variation | Wherever there is pressure or variation |
| Unpredictable | Adds variation even when comfortable (±12 skill points); 1.6× wider spread; good nights 2.5× bigger | Live and studio |
| Better live | +12 skill | Live only |
| Better recording artist | +12 skill | Studio only |

How they combine: skill bonuses add; multipliers multiply.

**Measured** (all members skill 50 with the trait, 150 gigs or takes each; "big gig" means demand 0.9)

| | Studio errors | Relaxed gig errors | Big gig errors (average, spread) |
|---|---|---|---|
| No trait | 4.7% | 9.2% | 19.0%, ±2.2 |
| Reliable | 4.7% (no change) | 9.2% (no change) | **13.0%, ±1.1** |
| Unpredictable | **3.0%** | 10.0%, now varies ±3.1 | 17.6%, **±4.5** |
| Better live | 4.7% (no change) | **5.7%** | **13.2%** |
| Better recording artist | **2.9%** | 9.2% (no change) | 19.0% (no change) |

Every trait has its effect in its own context and none in the wrong one. Tested. Studio is cleaner than a relaxed gig for the same band (4.7% vs 9.2%). Tested.

**Balance flag:** "Unpredictable" currently comes out *better* on average in the studio (+13 skill points, because the best of three takes rewards variance) and slightly better at big gigs, while being much riskier. Do you want it to be a gamble that pays off on average, or a liability? Easy to tune either way.

## 5. C. Persistent songs and stable regeneration

**Records** (full detail in the spec):

- **Song record:** id, title, seed, style, generator version, plus a summary (bars, tempo, length, structure) and a fingerprint of the composition. About **263 bytes**.
- **Recording record:** the song id, generator version, the studio take id, a frozen snapshot of the lineup (skills and traits at the time) and a hash of the plan. About **790 bytes**.
- **Recording vs live performance:** same song, different performance. A recording is a studio performance with its lineup frozen, so it plays the same forever even after members leave or improve. A live performance is regenerated each gig from the current lineup, the gig id and the gig size.

**The stability problem, measured**

| Option | Size per song (full length, about 1:50 to 2:50) | Survives generator changes? | Sound improvements still apply? | Notes |
|---|---|---|---|---|
| 1. Frozen versioned generators (store seed) | 263 bytes (song), 790 bytes (recording) | Yes, if old generators are never edited (enforced by a test) | Yes | Every release must ship all old generator versions. Small: the v1 generator is about 14 KB of code, v2 about 40 KB unminified. |
| 2. Store the full plan JSON | 118 to 168 KB raw, **21 to 29 KB gzipped**; about 29 to 39 KB inside a JSON record | Yes, unconditionally | Yes | Plan schema must stay readable by the renderer forever. |
| 3. Store rendered audio | WAV 27.1 MB; Opus 64 kbps 1.33 MB; Opus 32 kbps 0.68 MB; MP3 128 kbps 2.46 MB (2:34 song, measured) | Yes | **No**: the sound is frozen | Also costs seconds of rendering on the phone per song. |
| 4. Hybrid: 1 for everything, plus 2 for released recordings | 263 bytes per song; plus about 35 KB per released recording | Yes, with a fallback | Yes | Recommended. |

**Recommendation: option 4.** Regenerate from the record with the frozen generator, check the hash, and fall back to the stored plan if it ever doesn't match. 50 released recordings cost under 2 MB. Rendered audio is out: 20 to 50 times bigger, and it locks in today's placeholder sound.

**Evidence**

- **Golden-file test:** 60 reference plans (v1 and v2, every style, three contexts, traits) are hashed. Changing one tuning number by 0.01 made 15 of them fail with a clear message ("copy the generator to a new version"). Re-baselining a frozen version is refused by the tool.
- **Round trip:** 10 songs (v1 and v2) were saved to JSON, a **separate process** loaded them, and the recordings and live gigs regenerated **identically**. A recording whose stored lineup was tampered with is detected on replay.
- **Cross-device:** browsers are allowed to compute `Math.sin`, `Math.log` and similar slightly differently, so a song could differ between Chrome and Safari. The v2 generator avoids those functions entirely (a test enforces it) and uses only arithmetic that is exactly specified. Verified identical in Chrome and Node only. The device page checks Safari on your iPhone.
- The round 1 generator is frozen as v1 and still produces exactly the round 1 output, so an old song keeps working alongside new ones.

**Two consequences for the spec**

1. **Mix levels moved out of the plan.** In round 1 the plan carried each part's volume, which meant a mix tweak would have counted as changing every stored song. Volumes now belong to the renderer.
2. **Sound changes are a separate question from song changes.** The plan (the notes and timing) is frozen. The renderer (how a note sounds) is not, so a better guitar sound would change how old recordings sound, like a remaster. I'd allow that until launch, then decide. See question 6.

## 6. D. Song structure

Each style has two song templates, picked by seed. Choruses repeat exactly (same melody every time), so songs have a recognisable hook. Verses alternate two phrases. Drums play a fill into every new section (longer fills for skilled drummers going into a chorus), crash on section starts, build in intros, half-time in bridges, and a pre-chorus snare build. Everyone ends on a held final chord with a crash.

**Measured** (all tests pass)

- **Lengths** (30 seeds per style): punk 1:19 to 1:51, rock 2:13 to 2:52, metal 2:10 to 2:41, pop 1:52 to 2:47, indie 2:09 to 2:42.
- **Density by section** (all styles, 10 seeds; drums, bass and rhythm guitar events per bar): intro 26, verse 27, pre-chorus 29, chorus 32.5, solo 34, bridge 14, outro 22. Vocals sing in verse, pre-chorus, chorus and bridge, never in intro or solo. Lead guitar fills in choruses and takes the solo (6.8 notes per bar).
- **Layering follows the song:** intro 3 parts, verse 5, pre-chorus 6, chorus and solo all 7. Rendered loudness across the rock song: intro −17.6 dB, verse −15.7, chorus −13.7, outro −16.9. Choruses are 2 dB louder than verses.
- **Endings:** every style's final chord is still ringing 0.3 to 0.6 s after it is struck, the file is silent at the end, and there is no click-like burst in the ending.
- **No clicks:** a click detector (with a deliberate hard cut as a control, which it flags at −12 dB) finds nothing in the bass across a looped chorus (−62 dB overall, −83 dB at the loop point).

**Default layering (open question):** I've proposed "follow the song" (section-driven) as default, with a manual mode that holds a fixed level. The game could later scale it with crowd mood or gig progress. Question 2 asks you to confirm.

## 7. E. Retro voice pass and mix

**Voices** (all synthesised, no samples)

- Drums: unchanged, as you liked them.
- Bass: square wave with a sub sine and a pluck envelope.
- Keys: 25% pulse wave (classic chiptune organ) with a soft filter.
- Lead guitar: square wave with slides between close notes, delayed vibrato and a tracker-style echo.
- Rhythm guitar: two options for you to choose by ear: round 1 drive (default, unchanged) or a lighter "crunch" (measured: half the brightness, 262 Hz vs 500 Hz centroid).
- Vocals: two approaches.
  - **A, formant singer:** a buzzy tone through moving vowel filters (a, e, i, o, u per syllable), scooping into notes, delayed vibrato, consonant ticks, breath noise after phrases and gaps between phrases. Measured: the timbre follows the syllable ("ee" is 7.6 dB brighter than "oo"; round 1 was 2.6 dB, which was just pitch).
  - **B, chip voice:** a pulse wave with a "wah" opening on each syllable, slides between notes and wide vibrato. More obviously chiptune, very even in level.

**Mix**

Targets were set before tuning, relative to the drums: bass −3 to +1 dB, rhythm guitar −4 to 0, lead vocal −2 to +2, lead guitar −4 to 0, keys and backing vocals −8 to −4. Each style has its own trims because styles differ in density. Trims were calibrated on three seeds and **checked on two different seeds per style**: all ten pass. Bass, guitars and keys land within about ±0.5 dB of target. Vocals are less predictable song to song (the vowel filters respond differently to different pitches); backing vocals vary by up to 3 dB on the high side.

Round 1 had the bass 13 dB louder than the drums, which buried everything. Now:

| Layer added | Mix gets louder by | New part relative to the mix it joins |
|---|---|---|
| Bass | +1.8 dB | +0.9 dB |
| Rhythm guitar | +1.4 dB | −4.1 dB |
| Keys | +0.5 dB | −9.5 dB |
| Lead vocal | +1.6 dB | −3.6 dB |
| Backing vocals | +0.5 dB | −8.7 dB |
| Lead guitar (solo) | +1.0 dB | −5.7 dB |

Full band is 5.6 dB louder than drums alone (round 1: adding everything above intensity 0.35 changed loudness by 0.03 dB). No clipping (peak 0.91).

**Changed targets, honestly:** I first set keys and backing at −10 to −5. At those levels backing vocals added only 0.28 dB when they came in, which fails "audible step". I raised both ranges by 2 dB. Keys and backing are still the subtlest entries; your ears decide.

## 8. F. Real-device audio

`device-test/` is a self-contained page plus what's needed to install it as an app. It walks you through first-tap unlock, switching apps, locking the screen, an alarm or call interruption, the silent switch, a backup player, and the song stability check, first in Safari and then from the Home Screen. It logs every relevant event and copies a results report to paste back. Tested headless for errors, phone-width layout, clock tracking and the stability check (45 of 45 identical in Chrome).

The WebKit report about audio going silent after an installed web app returns from the background (bug 291892) is still open, last updated November 2025. One commenter said it seemed fixed on an iOS 26.2 beta; WebKit hasn't confirmed it. **Not verified: needs your phone.**

## 9. G. Types and structure, and engineering notes

- The generator is now **TypeScript** (strict mode), compiled offline with the installed `tsc`. `Plan`, `SongRecord`, `RecordingRecord`, `Member`, `Band` and `PerformanceContext` interfaces are in `src/gen/types.mts`; the plan carries `schema: 2` and `generator: 2`.
- Composition, arrangement and performance are separate modules. All randomness comes from named streams, so adding a new random choice in one place doesn't shift any other.
- `build.py` compiles, then bundles everything into single HTML files with a tiny bundler (no npm).

**Performance (headless Chrome, not a phone)**

- Plan generation: 3 to 23 ms per full song in Node.
- Offline render of a 2:34, seven-piece song: about 7 s. It was **over 160 s** at first, because creating every note up front made Chrome do work for thousands of not-yet-playing notes on every audio block. Fixed by scheduling in 2-second chunks.
- Live: 113 audio nodes per second for metal; the scheduler stayed at least 117 ms ahead of the audio clock with the CPU slowed 6×, with nothing late.
- Renderer accuracy: kicks land within 0.8 ms (standard deviation) of where the plan puts them. A skill-95 drummer is 4.6 ms from the grid, skill 15 is 25.6 ms.

**What the tests caught this round**

1. Negative zero in timing values broke exact save-and-reload (JSON writes −0 as 0).
2. Offline rendering time grew roughly with the square of song length (above).
3. Vowel voice levels swung 26 dB from note to note; widening the vowel filters and adding a "chest" path cut that to about 10 dB.
4. Band-level variation didn't grow with pressure until form was partly shared across the band.
5. Mix volumes stored in the plan would have made a mix tweak look like a changed song.
6. Three of my own measurement mistakes, now fixed and worth remembering: slicing audio before filtering creates a fake transient; short-window level checks mistake low-note zero crossings for cut-offs; tom fills confuse a low-frequency kick detector.

## 10. Questions for you (also in `QUESTIONS-for-Joe.md`)

1. **Listening:** your answers to the six comparisons in `listening/LISTENING.md`, especially vocal A or B, and guitar drive.
2. **Layering default:** happy for layering to follow the song (sparse intro, full chorus), with a manual override? Or should something else drive it, such as crowd mood or how the gig is going?
3. **Disaster gigs:** at a big mismatch, should the band sound more broken than `05b`, less, or about right?
4. **Unpredictable:** a gamble that pays off on average, or a liability?
5. **Gig size:** happy for gig demand to be a single number from venue size? Should hype, ticket sales or the crowd's expectations feed it too?
6. **Sound changes after launch:** if we improve an instrument sound after release, should old recordings get the new sound (like a remaster), or must they sound exactly as they did when first released?
7. **Song length:** punk about 1:20 to 1:50, others about 2 to 2:50. Right for the game, or should songs played in-game be shorter (for example, one verse and chorus) with the full song kept for the charts?
8. **Phone test:** please run `device-test` on your iPhone and paste the results.

## 11. Limits of this round

- Nothing has been judged by ear. Every quality claim above is a measurement.
- No Safari, no iPhone, no Android. Headless Chrome on a server only.
- Melodies are still simple rule-based phrases. They repeat sensibly now, but whether they're catchy is untested.
- Level targets are my starting proposal, not a mastering standard, and loudness is measured as plain RMS rather than a perceptual loudness scale.
- Song lengths and pressure tuning are first guesses designed to be changed.

## 12. How to run

From `code/`:

- Build (compiles TypeScript, bundles the pages): `python3 build.py`
- Logic tests (25): `node test/logic.test.mjs`
- Golden files: `node test/golden.test.mjs`
- Persistence and sizes: `node test/persist.test.mjs`
- Audio tests (headless Chrome): `python3 test/audio_test.py`
- UI test: `python3 test/ui_test.py`
- Regenerate the listening files: `python3 test/make_listening.py`
- Recalibrate the mix after a sound change: `python3 test/calibrate_mix.py`
- Play it: open `rock-manager-music-spike.html`.
