"""Round 4 audio checks: the loop engine rendered in headless Chrome, measured in numpy.

    python3 test/audio_test4.py        (after python3 build.py)

Writes test/audio4_results.json. Fails (exit 1) if a check fails.
"""
import json, pathlib, sys, time
import numpy as np
from scipy import signal
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib4 import *  # noqa: F403
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).parent / 'audio4_results.json'
results, failures = {}, []

def check(name, ok, detail):
    results[name] = {'ok': bool(ok), **detail}
    print(('  ok  ' if ok else '  FAIL ') + name, json.dumps(detail, default=float)[:300], flush=True)
    if not ok: failures.append(name)

def beat_times(plan, start=0.05):
    beat = 60 / plan['bpm']
    return np.array([start + i * beat for i in range(plan['bars'] * plan['beatsPerBar'])])

HP = signal.butter(4, 5000, 'highpass', fs=SR, output='sos')
def click_db(x, times, win=0.003):
    """Worst boundary: high-band energy in a 3 ms window at a beat boundary vs the median nearby (dB)."""
    h = signal.sosfilt(HP, mono(x)); n = int(win * SR); worst = -99.0
    for t in times:
        c = int(t * SR)
        if c - 4000 < 0 or c + 4000 > len(h): continue
        e = np.mean(h[c - n // 2:c + n // 2] ** 2)
        around = [np.mean(h[k:k + n] ** 2) for k in range(c - 4000, c + 4000, n) if abs(k - c) > 2 * n]
        ref = np.median(around) + 1e-12
        worst = max(worst, 10 * np.log10(e / ref + 1e-12))
    return worst

def onsets(x, thr_db=-30):
    """Onset times from a spectral-flux envelope (drums)."""
    m = mono(x); hop = 128; n = 1024
    fr = np.lib.stride_tricks.sliding_window_view(m, n)[::hop] * np.hanning(n)
    S = np.log1p(50 * np.abs(np.fft.rfft(fr, axis=1)))
    flux = np.maximum(0, np.diff(S, axis=0)).sum(1)
    peaks, _ = signal.find_peaks(flux, height=flux.max() * 0.25, distance=int(0.09 * SR / hop))
    return (peaks + 1) * hop / SR + n / 2 / SR

def band_db(x, lo, hi):
    f, P = signal.welch(mono(x), SR, nperseg=8192)
    return 10 * np.log10(P[(f >= lo) & (f < hi)].mean() / P[(f >= 100) & (f < 8000)].mean())

with sync_playwright() as pw:
    br, page, errs = open_page(pw)
    check('page loads without errors', not errs, {'errors': errs})

    # ---- A. memory and load per song ---------------------------------------------------------
    mem, dec = [], []
    for seed in range(1, 11):
        page.evaluate('window.__cache = {}')
        _, r = render4(page, band(80), seed, toBar=1, tail=0)
        mem.append(r['decodedBytes'] / 1e6); dec.append(r['decodeMs'])
    bank = json.loads((ROOT / 'bank/rm-loops-indie-1/bank.json').read_text())
    check('decoded memory per song is well under round 3 (54 MB)', max(mem) < 30,
          {'perSongMB': [round(m, 1) for m in mem], 'maxMB': round(max(mem), 1), 'allLoopsMB': round(bank['totals']['decodedBytesAll'] / 1e6, 1),
           'decodeMsOpus': [round(d) for d in dec], 'opusKB': round(bank['totals']['opusBytes'] / 1024), 'mp3KB': round(bank['totals']['mp3Bytes'] / 1024)})

    # ---- B. a tight studio take is the loops, near enough untouched ---------------------------
    perfect = {'off': 0, 'det': 0}
    x_90, r_90 = render4(page, band(90), 42, tail=1.5)
    st90 = r_90['plan']['stats']
    sl = [x for s in r_90['plan']['stems'] for x in s['slices']]
    off_sd = float(np.std([x.get('off', 0) for x in sl]) * 1000); det_sd90 = float(np.std([x.get('det', 0) for s in r_90['plan']['stems'] if s['role'] != 'drums' for x in s['slices']]))
    slips = sum(s['wrong'] for s in st90.values()) / sum(s['ideal'] for s in st90.values())
    check('skill 90 studio is clean: no missed beats, timing within a few ms, tuning within a few cents',
          all(s['dropped'] == 0 for s in st90.values()) and off_sd < 4 and det_sd90 < 3 and slips < 0.02,
          {'timingSdMs': round(off_sd, 2), 'detuneSdCents': round(det_sd90, 2), 'slipRate': round(slips, 3), 'renderMs': round(r_90['renderMs']), 'sources': r_90['sources'], 'seconds': round(r_90['musicalSeconds'], 1)})
    x_again, _ = render4(page, band(90), 42, tail=1.5)
    check('same plan renders the same twice (to float rounding)', float(np.abs(x_again - x_90).max()) < 1e-5, {'maxDiff': float(np.abs(x_again - x_90).max())})
    x_mp3, _ = render4(page, band(90), 42, fmt='mp3', tail=1.5)
    c = signal.correlate(mono(x_mp3)[44100:132300], mono(x_90)[44100 + 2000:132300 - 2000], 'valid'); lag = int(np.argmax(c)) - 2000
    check('MP3 fallback lines up with Opus to the sample', abs(lag) <= 1, {'lagSamples': lag})

    # ---- C. clicks: seams, loop changes, drop-outs (each loop swapped for a pure tone) ---------
    def hf_burst_db(y):
        """Loudest 3 ms burst above 5 kHz relative to the tone's level. Pure tones have none; a click does."""
        h = signal.sosfilt(HP, mono(y)); n = int(0.003 * SR); k = len(h) // n
        e = np.sqrt(np.mean(h[:k * n].reshape(k, n) ** 2, axis=1)).max()
        return float(db(e) - db(rms(y)))
    worst = {}
    for sid in ('drums1', 'bass1', 'gtr1'):
        y, _ = render4(page, band(90), 42, mutate=perfect, only=[sid], synth=True, tail=0.5)
        worst[sid] = round(hf_burst_db(y), 1)
    y_band, _ = render4(page, band(35), 42, ctx=gig(0.9, 'pub'), synth=True, tail=0.5)   # sloppy: offsets, detune, misses
    mutes = list(range(9, 120, 7))
    y_hard, _ = render4(page, band(90), 42, mutate=perfect, only=['bass1'], mute=mutes, xf=0.0002, synth=True, tail=0.5)
    hard = hf_burst_db(y_hard)
    check('no clicks at beat seams, loop changes, fills, drop-outs or sloppy beats (a hard cut is caught)',
          max(worst.values()) < -50 and hf_burst_db(y_band) < -50 and hard > -50,
          {'worstHfBurstDbPerStem': worst, 'sloppyFullBandDb': round(hf_burst_db(y_band), 1), 'hardCutDb': round(hard, 1)})

    # ---- D. song length and the ending ---------------------------------------------------------
    ends = {}
    for seed in (1, 2, 3, 4, 5):
        y, r = render4(page, band(85), seed, tail=1.0)
        p = r['plan']; fin = [s for s in p['sections'] if s['type'] == 'final'][0]
        t_fin = 0.05 + fin['start'] * p['beatsPerBar'] * 60 / p['bpm']
        f = frames_db(y); fps = 20
        ring = f[int((t_fin + 0.5) * fps)] - f.max()
        tail = f[-6:].max()
        ends[seed] = {'seconds': round(r['musicalSeconds'], 1), 'ring05sDb': round(ring, 1), 'lastFrameDbFS': round(tail, 1), 'peak': round(float(np.abs(y).max()), 3)}
    check('songs end with a ringing hit that fades to silence, no clipping', all(e['ring05sDb'] > -30 and e['lastFrameDbFS'] < -60 and e['peak'] < 1 and e['seconds'] <= 60 for e in ends.values()), ends)

    # ---- E. sections lift -----------------------------------------------------------------------
    lv = {}
    for seed in (1, 3, 5):
        y, r = render4(page, band(90), seed, mutate=perfect, tail=0.5); p = r['plan']; beat = 60 / p['bpm']
        f = frames_db(y)
        def sec_db(t):
            out = []
            for s in p['sections']:
                if s['type'] != t: continue
                a, b = 0.05 + s['start'] * 4 * beat, 0.05 + (s['start'] + s['bars']) * 4 * beat
                out.append(float(10 * np.log10(np.mean(10 ** (f[int(a * 20):int(b * 20)] / 10)))))
            return round(float(np.mean(out)), 1)
        lv[seed] = {k: sec_db(k) for k in ('intro', 'verse', 'chorus')}
    check('choruses are louder than verses and intros', all(v['chorus'] > v['verse'] and v['chorus'] > v['intro'] for v in lv.values()), lv)

    # ---- F. variation: different seeds, same loop pool -----------------------------------------
    def env(y):
        f = frames_db(y); return f - f.mean()
    y1, r1 = render4(page, band(90), 1, mutate=perfect, tail=0); y2, r2 = render4(page, band(90), 4, mutate=perfect, tail=0)
    n = min(len(env(y1)), len(env(y2)))
    corr = float(np.corrcoef(env(y1)[:n], env(y2)[:n])[0, 1])
    check('two seeds give audibly different arrangements', corr < 0.6 and r1['plan']['arrangement'] != r2['plan']['arrangement'],
          {'seedA': r1['plan']['arrangement'], 'seedB': r2['plan']['arrangement'], 'loudnessEnvelopeCorrelation': round(corr, 2)})

    # ---- G. skill and pressure are audible ------------------------------------------------------
    worst_ctx = gig(0.9, 'pub')
    y_lo, r_lo = render4(page, band(35), 42, ctx=worst_ctx, only=['drums1'], tail=0.5)
    y_hi, r_hi = render4(page, band(90), 42, only=['drums1'], tail=0.5)
    def timing_ms(y, r):
        on = onsets(y); p = r['plan']; grid = beat_times(p); eighth = 30 / p['bpm']
        g8 = np.concatenate([grid, grid + eighth])
        d = np.array([on_t - g8[np.argmin(np.abs(g8 - on_t))] for on_t in on])
        d = d[np.abs(d) < eighth / 2]
        return float(np.std(d) * 1000), len(d)
    (sd_hi, n_hi), (sd_lo, n_lo) = timing_ms(y_hi, r_hi), timing_ms(y_lo, r_lo)
    yb_hi, rb_hi = render4(page, band(90), 42, only=['bass1', 'gtr1'], tail=0.5)
    yb_lo, rb_lo = render4(page, band(35), 42, ctx=worst_ctx, only=['bass1', 'gtr1'], tail=0.5)
    def silent_beats(y, r):
        p = r['plan']; beat = 60 / p['bpm']; m = mono(y); k = 0
        for i in range(p['bars'] * 4 - 4):
            a = int((0.05 + i * beat + 0.03) * SR); b = int((0.05 + (i + 1) * beat - 0.03) * SR)
            if db(np.sqrt(np.mean(m[a:b] ** 2))) < db(rms(y)) - 30: k += 1
        return k
    def det_sd(r):
        d = [x.get('det', 0) for s in r['plan']['stems'] for x in s['slices'] if s['role'] != 'drums' and not x.get('m')]
        return float(np.std(d))
    def plan_off_ms(r):
        o = [x.get('off', 0) for s in r['plan']['stems'] for x in s['slices'] if not x.get('m')]
        return float(np.std(o) * 1000)
    from_review = {}
    for lbl, b, ctx in (('skill90_studio', band(90), STUDIO), ('skill35_bigGig', band(35), worst_ctx)):
        p = page.evaluate("([b, c]) => { const S = window.__spike4; const p = S.G.generatePlan4({seed: 42, style: 'indie'}, b, c); return S.G.reviewGig({plan: p, venue: S.G.VENUES.find(v => v.id === 'indieVenue')}); }", [b, ctx])
        from_review[lbl] = p['technicalScore']
    lo_sil, hi_sil = silent_beats(yb_lo, rb_lo), silent_beats(yb_hi, rb_hi)
    detail = {'drumOnsetTimingSdMs': {'skill90_studio': round(sd_hi, 1), 'skill35_bigGig': round(sd_lo, 1)},
              'planTimingSdMs': {'skill90_studio': round(plan_off_ms(r_90), 1), 'skill35_bigGig': round(plan_off_ms(rb_lo), 1)},
              'silentBeatsBassGuitar': {'skill90_studio': hi_sil, 'skill35_bigGig': lo_sil},
              'detuneSdCents': {'skill90_studio': round(det_sd(r_90), 1), 'skill35_bigGig': round(det_sd(rb_lo), 1)},
              'playingScore': from_review}
    check('skill 35 at a big gig is measurably sloppier than skill 90 in the studio',
          sd_lo > 2 * sd_hi and lo_sil > hi_sil + 5 and det_sd(rb_lo) > 3 * det_sd(r_90) and from_review['skill90_studio'] > from_review['skill35_bigGig'] + 4, detail)

    # ---- H. live tone ---------------------------------------------------------------------------
    y_st, _ = render4(page, band(70), 42, tail=1.5)
    y_pub, _ = render4(page, band(70), 42, ctx=gig(0.4, 'punkSquat'), mutate=perfect, tail=1.5)
    y_arena, _ = render4(page, band(70), 42, ctx=gig(0.4, 'popArena'), mutate=perfect, tail=1.5)
    tone = {k: {'lowMid200to320Db': round(band_db(y, 200, 320), 1), 'upper2500to4000Db': round(band_db(y, 2500, 4000), 1)} for k, y in (('studio', y_st), ('punkSquat', y_pub), ('popArena', y_arena))}
    check('live rooms sound rougher than the studio (more low-mid mud and upper-mid bite)',
          tone['punkSquat']['lowMid200to320Db'] > tone['studio']['lowMid200to320Db'] + 1 and tone['punkSquat']['upper2500to4000Db'] > tone['studio']['upper2500to4000Db'] + 1, tone)

    br.close()

OUT.write_text(json.dumps(results, indent=1, default=float))
print(f"\n{len(results) - len(failures)} passed, {len(failures)} failed")
sys.exit(1 if failures else 0)
