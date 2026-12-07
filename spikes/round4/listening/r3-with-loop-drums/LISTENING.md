# Round 3 band with real drum loops (A/B)

Each pair is the same round 3 song (same seed, same sampled bass, guitars, keys and singer, skill 85, studio). Only the drums change:

- **a**: round 3's own sampled drum kit
- **b**: one of your Hardcore-SCM drum loops. Each loop is stretched to the song's tempo with pitch kept, and lined up with bar 1. It's level-matched to round 3's drum part section by section, and it drops out wherever round 3's drums do. The last bar is a single hit that rings out.

| Pair | Style, seed | Drum loop | Stretch |
|---|---|---|---|
| 1 | metal, 53 (158 BPM) | 158 bpm metal-ish | none |
| 2 | punk, 9 (172 BPM) | 156 bpm punk-y | +10.3% |
| 3 | rock, 74 (144 BPM) | 148 bpm break-y rock-ish (drums +8 dB, per Joe) | −2.7% |
| 4 | indie, 9 (126 BPM) | 119 bpm kick groove | +5.9% |
| 5 | pop, 9 (100 BPM) | 96 bpm funky rock | +4.2% |

Things the loops can't do yet:

- **Fills don't follow the song.** The loop plays straight through, so its fills land wherever they fall in its own 14 to 20 bars, not at the song's section changes.
- **The groove doesn't follow the writing.** The guitar and bass parts were written for round 3's drum patterns (metal chugs locked to the kick, punk two-beat). The loop's kick won't always match those accents.
- **The two versions aren't mixed the same way.** Round 3's drums go through its genre mix bus; the loop is added after the band's mix, with a peak limiter.

Rebuild with `python3 test/make_r3_loopdrums.py` from `code/`.
