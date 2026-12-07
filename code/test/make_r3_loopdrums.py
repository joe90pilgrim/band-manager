"""A/B: round 3 sampled band, with its own sampled drums vs a real recorded drum loop.

    python3 test/make_r3_loopdrums.py      (after build.py)

The round 3 song plays without its drum stem; the drum loop is stretched (pitch kept) to the
song's tempo, lined up with bar 1, and follows the round 3 drum part's level section by section
(silent where round 3's drums are silent). The last bar is a single hit that rings out.
Listening test only: nothing here changes generator v3 or v4.
"""
import json, re, subprocess, sys, tempfile, wave, pathlib
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib3 import *  # noqa: F403
from playwright.sync_api import sync_playwright

LOOPS = ROOT / 'assets' / 'loops'
OUT = ROOT.parent / 'round4' / 'listening' / 'r3-with-loop-drums'; OUT.mkdir(parents=True, exist_ok=True)
# style, round 3 seed (chosen for the closest tempo), drum loop
PAIRS = [('metal', 53, '729980__hardcore-scm__2023-12-19-361-158-bpm-metal-ish.wav'),
         ('punk', 9, '729981__hardcore-scm__2023-12-20-362-156-bpm-punk-y.wav'),
         ('rock', 74, '729985__hardcore-scm__2023-12-24-366-148-bpm-break-y-rock-ish.wav'),
         ('indie', 9, '729896__hardcore-scm__2023-09-26-277-119-bpm-kick-groove.wav'),
         ('pop', 9, '729962__hardcore-scm__2023-12-01-343-96-bpm-funky-rock.wav')]
OTHERS = [i for i, _ in ROLES if i != 'drums1']
# per-style drum lift in dB on the loop version (Joe, 6 Dec: rock drums far too quiet)
DRUM_DB = {'rock': 8.0}
ONLY = sys.argv[1:]   # e.g. `python3 test/make_r3_loopdrums.py rock` re-renders just that pair

def save(x, name):
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'; pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
        with wave.open(str(w), 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '160k', str(OUT / name)], check=True)
    print(name, round(x.shape[1] / SR, 1), 's', flush=True)

def stretched_loop(path, song_bpm):
    loop_bpm = int(re.search(r'(\d+)-bpm', path.name).group(1))
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-af', f'rubberband=tempo={song_bpm / loop_bpm:.6f}:transients=crisp:detector=percussive',
                          '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy()
    bars = round(len(x[0]) / SR * song_bpm / 240)
    n = round(bars * 240 / song_bpm * SR)
    x = np.pad(x, ((0, 0), (0, max(0, n - x.shape[1]))))[:, :n]
    return x, bars, song_bpm / loop_bpm - 1

def limit(x, ceil, release=0.06):
    """Look-ahead peak limiter (2 ms): keeps peaks under `ceil` without clipping."""
    from scipy.ndimage import maximum_filter1d
    from scipy.signal import lfilter
    look = int(0.002 * SR); pk = maximum_filter1d(np.abs(x).max(0), 2 * look + 1)
    g = np.minimum(1.0, ceil / np.maximum(pk, 1e-9))
    a = np.exp(-1 / (release * SR))
    # instant attack, smooth release: running max of (1 - g) decayed
    red = 1 - g; out = np.empty_like(red); acc = 0.0
    for i in range(len(red)):
        acc = max(red[i], acc * a); out[i] = acc
    return x * (1 - out)

def flux(m, hop=64, n=512):
    fr = np.lib.stride_tricks.sliding_window_view(m, n)[::hop] * np.hanning(n)
    S = np.log1p(50 * np.abs(np.fft.rfft(fr, axis=1)))
    f = np.maximum(0, np.diff(S, axis=0)).sum(1)
    return np.concatenate([[0], f])[:len(m) // hop]

if __name__ == '__main__':
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        page = br.new_page(); page.goto(PAGE); page.wait_for_function('window.__spike')
        notes = []
        for k, (style, seed, fname) in enumerate(PAIRS):
            if ONLY and style not in ONLY: continue
            b = band(style, 85)
            full, r = render3(page, b, seed, tail=2.5)
            rest, _ = render3(page, b, seed, only=OTHERS, tail=2.5)
            drums, _ = render3(page, b, seed, only=['drums1'], tail=2.5)
            p = r['plan']; bpm = p['bpm']; bar = 240 / bpm; bar_n = int(round(bar * SR))
            # where bar 1 lands in round 3's render (engine latency): first drum hit vs the plan's first drum event
            # cross-correlate the drum render's onset envelope with the plan's drum hits (robust to quiet first hits)
            d_ev = next(st for st in p['stems'] if st['id'] == 'drums1')['events']
            hop = 64; fl = flux(mono(drums), hop); train = np.zeros(len(fl))
            for e in d_ev:
                i = int(round((e['s'] * p['stepDur'] + e.get('off', 0)) * SR / hop))
                if i < len(train): train[i] += e['v']
            lags = range(0, int(0.08 * SR / hop))
            t0 = hop * max(lags, key=lambda l: float(np.dot(fl[l:], train[:len(fl) - l])))
            loop, lbars, stretch = stretched_loop(LOOPS / fname, bpm)
            end_bar = p['endStep'] // 16          # the final hit's bar
            out = np.zeros_like(rest)
            # tile the loop over bars 0 .. end_bar-1, then one hit (bar 1 of the loop) that rings out
            for bi in range(end_bar):
                s = t0 + bi * bar_n; src = (bi % lbars) * bar_n
                seg = loop[:, src:src + bar_n]
                out[:, s:s + seg.shape[1]] += seg[:, :max(0, min(seg.shape[1], out.shape[1] - s))]
            hit = loop[:, :int(1.8 * SR)] * np.linspace(1, 0, int(1.8 * SR)) ** 2
            s = t0 + end_bar * bar_n; out[:, s:s + hit.shape[1]] += hit[:, :max(0, out.shape[1] - s)]
            # follow round 3's drum part: per section, match its level; bars where round 3's drums are silent stay silent
            gain = np.zeros(out.shape[1]); ref_all = rms(drums)
            def r_(y): return float(np.sqrt(np.mean(mono(y) ** 2)))
            secs = [(s_['start'], s_['bars']) for s_ in p['sections']]
            secs[-1] = (secs[-1][0], secs[-1][1] + 1)   # the final hit belongs to the last section
            for st0, nb in secs:
                a = t0 + st0 * bar_n; z = min(out.shape[1], t0 + (st0 + nb) * bar_n + int(1.8 * SR))
                on_bars = [bi for bi in range(st0, st0 + nb) if r_(drums[:, t0 + bi * bar_n:t0 + (bi + 1) * bar_n]) > 0.1 * ref_all]
                if not on_bars: continue
                ref = np.mean([r_(drums[:, t0 + bi * bar_n:t0 + (bi + 1) * bar_n]) for bi in on_bars])
                mine = np.mean([r_(out[:, t0 + bi * bar_n:t0 + (bi + 1) * bar_n]) for bi in on_bars]) + 1e-6
                g = min(8.0, ref / mine)
                for bi in on_bars: gain[t0 + bi * bar_n:t0 + (bi + 1) * bar_n] = g
                if st0 + nb > end_bar: gain[t0 + end_bar * bar_n:z] = g
            ramp = int(0.01 * SR); gain = np.convolve(gain, np.ones(ramp) / ramp, mode='same')
            lift = 10 ** (DRUM_DB.get(style, 0) / 20)
            dr = out * gain * lift
            dr = limit(dr, np.abs(drums).max() * lift)   # tame the loop's raw transients to round 3's drum peaks (plus any lift)
            mix = rest + dr
            mix *= rms(full) / max(rms(mix), 1e-9)  # same loudness as the round 3 version
            mix = limit(mix, 0.7)                   # headroom: MP3 encoding adds overs on dense mixes
            tag = 'abcde'[k]
            full = full * min(1.0, 0.7 / np.abs(full).max())
            save(full, f'{k + 1}a_{style}_round3_sampled_drums.mp3')
            save(mix, f'{k + 1}b_{style}_real_drum_loop.mp3')
            print('drums vs band (dB):', round(db(rms(dr)) - db(rms(rest)), 1), 'round 3:', round(db(rms(drums)) - db(rms(rest)), 1))
            notes.append({'style': style, 'drumLiftDb': DRUM_DB.get(style, 0), 'seed': seed, 'songBpm': bpm, 'loop': fname, 'loopBars': lbars, 'stretch': f'{stretch:+.1%}', 'bar1AtMs': round(t0 / SR * 1000, 1), 'seconds': round(mix.shape[1] / SR, 1)})
        br.close()
    if not ONLY: (OUT / 'pairs.json').write_text(json.dumps(notes, indent=1))
    print(json.dumps(notes, indent=1))
