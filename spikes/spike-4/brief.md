# Rock Manager music: spike round 4 brief (pivot to real CC0 loops)

For: Opus (pivoting from round 3) · From: Joe · Prepared 6 Dec 2026

## 0. In one paragraph

Joe is building a homebrew reimagining of the 2000s PC management sim *Rock Manager* as a mobile-first PWA. Listening tests on rounds 1–3 showed that procedural synthesis and procedural stand-in samples still sound like 90s game background music rather than believable bands, and synthesised meandering vocals do not read as singing. Round 4 abandons procedural note/voice synthesis as the primary sound source and pivots to assembling and manipulating **real royalty-free (CC0) audio loops and vocal hooks**, applying Web Audio degradation and arrangement variation driven by band skill, traits, gig pressure, and venue style fit.

## 1. Hard rules (read first)

- **NO procedural stand-ins or synthetic fallbacks.** Do not generate synthetic instruments, formant singers, or fake stand-in banks if audio files are missing. If required loop files are absent from `code/assets/loops/`, stop immediately, report which files are missing, and ask Joe.
- **No synthetic lead "singing".** Drop the round 2/3 synth/formant lead vocal completely. Vocals in round 4 come only from real CC0 vocal loops/chops/hooks where available, or are omitted cleanly if a track is instrumental.
- **Preserve v1–v3 tests as frozen legacy references** (or archive cleanly without breaking existing checks), and build the loop-based engine as `generator: 4` / `engine: "loop-v1"`.

## 2. Project context & carried-forward decisions

- **Game loop:** Hire band members, record singles/albums in the studio, and play gigs/festivals where band skill, traits, gig demand, and **venue/crowd genre correlation** determine performance and review scores (e.g. a skilled pop band capped around 8.0/10 at a metal festival).
- **Song length:** **40 to 60 seconds max** (1 minute ceiling). Joe confirmed 1 minute is the right length for the game.
- **Persistence:** Songs and released recordings must replay identically from compact records + versioned loop bank manifests.
- **Tone:** Plain, direct, conversational prose. State clearly what was measured, what requires Joe's ears, and any blockers.

## 3. Round 4 objectives

### A. Loop bank manifest & ingestion (`code/assets/loops/`)
- Read the human-curated CC0 audio files placed in `code/assets/loops/` along with a `manifest.json` (genre, stem role: `drums` | `bass` | `guitar` | `keys` | `vocal` | `full`, section tag: `intro` | `verse` | `chorus` | `outro`, BPM, key, bar count, licence source URL).
- Encode/optimise into web-ready formats (Opus + MP3 fallback), measure total bundle size and decoded memory footprint (keeping decoded RAM well below round 3's 54 MB by loading only the active song's stems).
- Hash and version the loop bank (`loopBank: "<id>@<version>#<hash>"`) so `SongRecord` and `RecordingRecord` reproduce the exact same arrangement and stem selection deterministically.
- **Done when:** manifest validation passes, deterministic reload tests pass across processes, and decoded memory is measured per song.

### B. Arrangement & variation from real loops (≤60 s)
- Build a loop-arrangement planner that stitches 4-bar / 8-bar loops into a complete **45–60 second** song arc (`intro` → `verse` → `chorus` → `turnaround/bridge` → `final chorus` → `clean ring-out/fade ending`) with zero clicks or abrupt cut-offs.
- Generate distinct song variations from the same loop pool using seed-driven stem combinations, bar drop-outs (e.g., drums + bass only in verse, full band + vocal hook in chorus), rhythmic slice/stutter variations, and time-stretch/pitch-shift within safe limits (±2 semitones / ±5% BPM) so songs feel genuinely distinct without sounding chipmunked.
- **Done when:** multiple seeds in the same genre produce audibly distinct arrangements under 60 s with smooth crossfades/zero-crossing cuts and clean endings.

### C. Skill, trait & gig-pressure degradation in Web Audio
- Apply real-time Web Audio manipulation per member stem based on round 2/3's performance model (member skill, traits like `reliable` / `unpredictable` / `better live` / `better recording artist`, `live` vs `studio` context, and gig pressure gap):
  - **Timing slop & missed beats:** micro-delay offsets, brief stem dropouts/mutes on missed bars, or subtle playback-rate wobble for low skill / high pressure.
  - **Pitch/tuning drift:** slight detune/cents wobble on guitar/bass/vocal stems for poor players or bad nights.
  - **Tone/production quality:** studio recordings sound tight and balanced; low-budget/sloppy live gigs add room mud, harshness, or sloppy dynamics.
- **Done when:** playing the same loop arrangement with a skill-90 band vs a skill-35 band under high gig pressure produces measurable timing/dropout/pitch differences while keeping high-skill studio renders clean.

### D. Venue & crowd style-fit integration
- Carry forward round 3's venue/crowd style-fit scoring (`technicalScore`, `styleFitScore`, `crowdScore`, `finalReviewOutOf10`, review cap on genre mismatch) into the playable round 4 prototype so Joe can test bands across matching and mismatched venues alongside the new loop audio.
- **Done when:** all style-fit unit tests pass and the UI exposes venue/crowd selection alongside band skill and song generation.

### E. Outputs
1. `round4/FINDINGS-round4.md` with measured memory, load times, audio checks, and honest limits.
2. Refreshed single-file or local-server playable prototype (`rock-manager-music-spike.html` or `dev_server.py` if local audio assets require HTTP fetch rather than `file://`).
3. A short set of A/B exports (`round4/listening/`) comparing:
   - Genre contrast (e.g. Metal vs Pop using real loops)
   - Variation (two different seeds generated from the same genre loop pool)
   - Performance impact (skill 90 studio vs skill 40 high-pressure gig on the same song)
4. Updated `SPEC-music-system.md` and Claude Code tickets once Joe signs off by ear.

## 4. Environment & technical notes

- Note on `file://` vs HTTP: browsers block `fetch()` of external `.opus`/`.mp3` files over `file://`. Either serve via a lightweight local Python HTTP server (`python3 -m http.server`) or bundle active test assets cleanly—document how Joe opens the page.
- Keep `OfflineAudioContext` tests deterministic and measure actual decoded buffer RAM per song.