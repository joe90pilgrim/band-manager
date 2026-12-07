Rock Manager music: spike round 3 brief
For: Opus (picking up from round 2) · From: Joe · Prepared 6 Dec 2026
0. In one paragraph
Joe is building a homebrew reimagining of the 2000s PC management sim Rock Manager as a mobile-first PWA. Band composition, style, skill, traits, and venue context should shape both the generated music and how gigs are judged. Round 2 proved persistent song records, gig pressure, traits, song structure, and a rebalanced synthesised mix. After listening to round 2, Joe wants four decisive shifts in round 3: move away from pure chiptune/synth voices by investigating royalty-free sample bases to break the "Pokémon background music" feel across genres; make vocals distinct, meandering, and non-word rather than riding on top of the melody; cap generated song lengths at around 60 seconds for game pacing; and add venue/crowd genre-fit rules to gig reviews. Read sections 3 to 6 first; the rest is reference.
1. Project context
 * The game is an original reimagining of Rock Manager: players complete scenarios by hiring band members, producing records, and promoting the band through gigs, releases, and other activities. Copy mechanics and spirit only—no original code, art, audio, names, or logos. All music is generated or uses properly cleared royalty-free audio, never real songs.
 * Target: mobile-first PWA (phone browser, installable), possibly Android store later.
 * Joe's implementation path: this spike feeds a spec file and tickets that Claude Code will build from. The deliverable is therefore measured evidence, working prototype behaviour, and clear recommendations—not production code.
 * Tone: plain, professional, conversational prose, not jargon. State clearly what was measured, what could not be verified, and what you recommend.
2. Round 2 recap (details in round2/FINDINGS-round2.md)
 * Built & tested: TypeScript plan generator (schema: 2, generator: 2), composition/arrangement/performance split, gig pressure model (per-member demand - ability, shared + individual night form, asymmetric bad nights), trait registry (reliable, unpredictable, better live, better recording artist), live vs studio contexts, multi-section song structures, rebalanced Web Audio mix, golden-file tests (60 plans), persistence round-trip tests, offline audio tests, UI tests, and a standalone device-test/ PWA check page.
 * Persistence architecture: Small song records (~263 bytes) + frozen, versioned generators, with a gzipped full-plan JSON fallback (~21–29 KB) for released recordings. Volumes live in the renderer rather than the plan.
 * Measured: Rock songs ran 2:13–2:52 (punk 1:19–1:51); full band was +5.6 dB over drums alone with no clipping (peak 0.91); offline render of a 2:34 song dropped from >160 s to ~7 s via 2-second scheduling chunks; live scheduler stayed ≥117 ms ahead under 6× CPU throttle in headless Chrome.
 * Still unverified: Real iPhone/Android Safari PWA audio lifecycle (device-test/ is ready for Joe to run).
3. Joe's listening feedback and round 3 decisions (6 Dec 2026)
 * Genre differentiation & samples: "The sounds don't yet reflect enough the genres... I think the heavier rock or metal genres sounded too similar to the pop. They all sound like slight variations of Pokémon background music! I think Round 3 should investigate whether there are appropriate royalty free samples to bring in as a base to generate song variations from."
 * Vocals: "Vocals are non existent... Vocals should not be another layer which sits directly on top of the waves of the melody. It should be distinct and meander. It doesn't have to be proper words though."
 * Gameplay (venue/crowd style fit): "Venues and crowd should have a bearing on how well the gig goes depending on whether there is a correlation with the style of the band. Too far away and the reviews will be poor—for example a successful pop band might get a max 8/10 rating at a metal venue or festival."
 * Song length: "I think for the sake of the game, 1 minute is probably the limit. Nobody will sit and listen to a full 3 minute song."
 * Carried-forward defaults from round 2 (adopt unless evidence conflicts):
   * Section-driven layering by default (sparse intro, fullest chorus) with a manual override.
   * Hybrid persistence (frozen versioned generators + stored plan fallback for released recordings), extended to account for sample banks.
   * Allow renderer/sound remastering on old recordings until launch, then lock or revisit.
4. How to read those decisions
 * "Pokémon background music" is a timbral AND idiomatic problem. Replacing square/pulse synths with samples alone won't fix metal sounding like pop if both play polite, bouncy RPG rhythms and intervals. Pair sample-based instrumentation with distinct genre idioms (grooves, riffs, palm-muted chugs, tempos, harmonic colour).
 * Samples affect persistence, offline/live rendering, and bundle size. Round 2 assumed zero external audio assets and deterministic math-only generation. Bringing in royalty-free samples requires checking licensing (commercial/PWA safe, no attribution headaches), payload size, decoding/caching latency on mobile, and versioning sample banks alongside generator versions.
 * Non-word meandering vocals are a phrasing & arrangement problem, not a lyric problem. Round 2's vocal tracked too closely to the main melodic contour and sat masked in the midrange. Round 3 should decouple the vocal line into its own rhythmic and pitch contour—wandering across chord tones, leaving breath/rests, and using wordless syllables/vocalises ("ooh", "ah", "na", rhythmic chops, or sampled vocal one-shots/phrases)—so it reads as a distinct frontperson rather than a doubled synth lead.
 * Venue/crowd style fit separates playing quality from review reception. A band can play a tight, low-error set (via the existing skill + gig pressure model) and still hit a review ceiling or crowd penalty if their genre clashes with the venue or festival crowd. Model both cleanly so the game can generate rich review feedback.
 * 60-second ceiling changes song structure. Instead of sprawling multi-chorus 2:45 arrangements, songs should hit their hook fast and wrap cleanly at ≤60 seconds (e.g., short intro → verse → chorus → quick turnaround/bridge or mini-solo → final chorus → held ending chord).
5. Round 3 objectives
Each objective has a "done when". Prefer measurable checks; you cannot listen, so say plainly which claims are measurements and which are untested judgements.
A. Royalty-free sample investigation & hybrid renderer prototype
 * Investigate and evaluate appropriate royalty-free sample sources/packs (e.g., CC0 / permissive game-audio libraries for drums, distorted/clean guitars, bass, keys, and optional vocal one-shots/stabs) suitable for a commercial/indie PWA. Document licensing terms, file formats (WAV/OGG/MP3/Opus), total payload sizes, and fallback behaviour if offline/network-restricted.
 * Prototype a sample-backed (or sample + synth hybrid) renderer for at least two contrasting genres (e.g., metal vs pop, plus rock/punk/indie if feasible) so the renderer shifts away from pure chiptune BGM.
 * Define how sample banks are versioned and referenced in SongRecord / RecordingRecord so saved songs and released recordings remain deterministic and reproducible.
 * Done when: a clear sample sourcing & licensing table is documented, bundle/memory sizes and decode times are measured, determinism/persistence tests cover sample-bank versioning, and A/B audio renders compare round 2 synth vs round 3 sample-backed genres.
B. Genre-distinctive arrangement & groove pass
 * Strengthen musical differentiation across styles (rock, metal, punk, pop, indie) in the plan generator so heavier styles no longer share pop's rhythmic and harmonic feel.
 * Differentiate drum grooves (e.g., double-kick/halftime weight for metal, driving eighth/d-beat energy for punk, four-on-the-floor/syncopated pop, jangly/syncopated indie), bass articulation, guitar riff/chug patterns, and harmonic/scale choices.
 * Done when: structural/rhythmic metrics (note density, syncopation, register, interval profile, spectral balance across styles) show clear, measurable separation between genres, and A/B audio clips are exported for Joe to compare by ear.
C. Distinct, meandering, non-word vocals
 * Redesign the vocal generator and voice renderer so vocals no longer mirror the lead melody or sit directly on top of the main riff.
 * Give the vocal its own independent phrasing (rests, syncopated entries, held notes, stepwise meandering over chord tones, call-and-response with instruments) using non-lexical vocalisations (wordless vowels/syllables, pitch glides, vibrato, or sampled vocal syllables/phrases).
 * Carve dedicated frequency/panning/mix space so the vocal stands out clearly without masking or being buried by guitars/keys.
 * Done when: correlation/overlap between lead vocal notes and lead guitar/keys melody is measurably low (independent rhythm and pitch contour), vocal presence meets documented mix targets without wild note-to-note level swings, and A/B audio clips let Joe judge whether it reads as a distinct vocalist.
D. 60-second song structure
 * Tighten all style song templates so generated songs run roughly 40 to 60 seconds (strictly ≤60 s ceiling) while preserving a complete musical arc (intro, verse, chorus, brief turnaround/solo/bridge, final chorus, clean held ending chord with no clicks or abrupt cut-offs).
 * Re-benchmark plan generation, offline render time, and live scheduler headroom at the new ≤60 s length.
 * Done when: 30 seeds per style all generate valid complete structures within ≤60 s, ending checks pass with zero clicks/cut-offs, and render benchmarks are updated in findings.
E. Venue & crowd style-fit model (gig reviews)
 * Extend the gig evaluation layer (alongside the round 2 gig pressure model) with a style-fit / genre-correlation model between the band/song's style and the venue/festival's expected style profile.
 * Define a genre distance matrix (or multi-axis style tags) and show how mismatch affects crowd reception and caps or penalises review scores—specifically verifying Joe's example (e.g., a high-skill pop band playing a metal venue/festival has its review rating capped around 8/10 despite a clean technical performance, while severe mismatches score lower).
 * Expose clear breakdown fields (technicalScore, styleFitScore, crowdScore, finalReviewOutOf10, and review reason flags) so the game UI can explain why a gig got its review.
 * Done when: unit tests verify monotonic style-distance penalties, the pop-at-metal-venue cap scenario, independence from technical skill (good playing doesn't erase a genre mismatch), and determinism for identical inputs.
F. Outputs
 * Updated findings doc (round3/FINDINGS-round3.md) with measured results, sample licensing/size analysis, risks, and clear recommendations.
 * Updated "Music system" spec section (SPEC-music-system.md) incorporating sample banks, ≤60 s structures, meandering vocals, and venue style-fit scoring so Claude Code can implement directly.
 * Updated ticket list with acceptance criteria (updating round 2 tickets for samples, ≤60 s songs, vocal redesign, and venue style-fit).
 * Working code, tests (keeping v1 and v2 generators frozen and passing golden tests while introducing generator: 3), refreshed single-file playable page with controls for venue/crowd style-fit and ≤60 s songs, and A/B MP3s + listening checklist for Joe.
 * Short "questions for Joe" list (including a reminder/check-in on the iPhone device-test/ results if not yet run).
6. Done when (overall)
Round 3 is done when objectives A to E each have either a passing check or an explicit, honest statement of what could not be verified and why, frozen v1/v2 golden tests remain green alongside v3 tests, and the updated spec, tickets, and listening files are ready for Joe.
7. Constraints and environment notes
 * Freeze v1 and v2: Never edit generator: 1 or generator: 2 code or re-baseline their golden files. Add generator: 3 cleanly alongside them.
 * Measure, don't assume. You cannot listen to audio—state clearly which claims are measurements and which require Joe's ears.
 * Environment: Check whether outbound network access is available in this session for inspecting/fetching royalty-free sample packs; if network access is blocked, document candidate packs/sources, licensing requirements, and synthesis/procedural sample-generation fallbacks clearly, and verify the sample-playback pipeline using locally generated/bundled test samples so the architecture is fully tested.
 * Tooling: Node, Python (numpy, scipy), headless Chrome + Playwright, and tsc were available in round 2 (python3 build.py, node test/logic.test.mjs, node test/golden.test.mjs, node test/persist.test.mjs, python3 test/audio_test.py, python3 test/ui_test.py). Note that OfflineAudioContext in headless Chrome is not a real phone or Safari.
8. Lessons from rounds 1 and 2 (avoid repeating)
 * Do not slice audio buffers before filtering (creates fake transients), do not mistake low-note zero crossings for cut-offs in short windows, and watch for tom fills confusing low-frequency kick detectors.
 * Keep mix volumes and sample-bank gain trims in the renderer (not the song plan) so mix tweaks never invalidate stored songs.
 * Normalise -0 to 0 in plan timings so JSON round-trip persistence stays byte-identical.
 * Schedule Web Audio nodes in short lookahead chunks (~2 s) rather than all up front so offline rendering stays fast.
 * Test one variable at a time in A/B comparisons so Joe can hear what actually changed.
9. File map (entering round 3)
BRIEF-round3.md                      this file
round1/FINDINGS-round1.md            round 1 findings and initial tickets
round2/BRIEF-round2.md               round 2 brief
round2/FINDINGS-round2.md            round 2 findings, measurements and open questions
round2/listening/LISTENING.md        round 2 listening checklist
device-test/                         standalone iPhone PWA audio test page & README
code/src/gen/                        TypeScript plan generator (v1 frozen, v2 frozen -> add v3)
code/src/synth.mjs                   Web Audio renderer, live player, offline render
code/src/index.html                  playable page source
code/build.py                        compiles TS and bundles single-file HTML
code/rock-manager-music-spike.html   built single-file prototype
code/test/                           logic, golden, persist, audio, UI, listening & mix scripts

