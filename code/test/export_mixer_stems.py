"""Export per-stem MP3s for the round 3 + real drum loop mixer page (round4/mixer/).
Each round 3 stem is rendered alone (same start, same length); the drum loop stem is the loop
lined up to bar 1, gated and level-matched to round 3's drums per section, with no limiter."""
import json, subprocess, sys, tempfile, wave, pathlib
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import make_r3_loopdrums as M   # noqa: E402  (reuses PAIRS, stretched_loop, flux)
from audio_lib3 import *  # noqa: F403
from playwright.sync_api import sync_playwright
OUT = ROOT.parent / 'round4' / 'mixer' / 'stems'; OUT.mkdir(parents=True, exist_ok=True)
NAMES = {'drums1': 'Round 3 drums', 'bass1': 'Bass', 'gtr1': 'Rhythm guitar', 'keys1': 'Keys', 'vox1': 'Vocals', 'gtr2': 'Lead guitar', 'vox2': 'Backing vocals'}
def mp3(x, path):
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'; pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
        with wave.open(str(w), 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '96k', str(path)], check=True)
index = []
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    page = br.new_page(); page.goto(PAGE); page.wait_for_function('window.__spike')
    for style, seed, fname in M.PAIRS:
        b = band(style, 85)
        stems = {}
        for sid in NAMES:
            y, r = render3(page, b, seed, only=[sid], tail=2.5); stems[sid] = y
        p = r['plan']; bpm = p['bpm']; bar_n = int(round(240 / bpm * SR)); drums = stems['drums1']
        d_ev = next(s for s in p['stems'] if s['id'] == 'drums1')['events']
        hop = 64; fl = M.flux(mono(drums), hop); train = np.zeros(len(fl))
        for e in d_ev:
            i = int(round((e['s'] * p['stepDur'] + e.get('off', 0)) * SR / hop))
            if i < len(train): train[i] += e['v']
        t0 = hop * max(range(0, int(0.08 * SR / hop)), key=lambda l: float(np.dot(fl[l:], train[:len(fl) - l])))
        loop, lbars, stretch = M.stretched_loop(M.LOOPS / fname, bpm)
        end_bar = p['endStep'] // 16; out = np.zeros_like(drums)
        for bi in range(end_bar):
            s = t0 + bi * bar_n; seg = loop[:, (bi % lbars) * bar_n:(bi % lbars + 1) * bar_n]; k = max(0, min(seg.shape[1], out.shape[1] - s))
            out[:, s:s + k] += seg[:, :k]
        hit = loop[:, :int(1.8 * SR)] * np.linspace(1, 0, int(1.8 * SR)) ** 2; s = t0 + end_bar * bar_n
        out[:, s:s + hit.shape[1]] += hit[:, :max(0, out.shape[1] - s)]
        r_ = lambda y: float(np.sqrt(np.mean(mono(y) ** 2))); ref_all = r_(drums); gain = np.zeros(out.shape[1])
        secs = [(x['start'], x['bars']) for x in p['sections']]; secs[-1] = (secs[-1][0], secs[-1][1] + 1)
        for st0, nb in secs:
            on = [bi for bi in range(st0, st0 + nb) if r_(drums[:, t0 + bi * bar_n:t0 + (bi + 1) * bar_n]) > 0.1 * ref_all]
            if not on: continue
            g = min(8.0, np.mean([r_(drums[:, t0 + bi * bar_n:t0 + (bi + 1) * bar_n]) for bi in on]) / (np.mean([r_(out[:, t0 + bi * bar_n:t0 + (bi + 1) * bar_n]) for bi in on]) + 1e-6))
            for bi in on: gain[t0 + bi * bar_n:t0 + (bi + 1) * bar_n] = g
            if st0 + nb > end_bar: gain[t0 + end_bar * bar_n:t0 + end_bar * bar_n + int(1.8 * SR)] = g
        gain = np.convolve(gain, np.ones(441) / 441, mode='same'); loopd = out * gain
        tracks = [('loop', 'Drum loop (real)', loopd)] + [(sid, NAMES[sid], stems[sid]) for sid in NAMES]
        # one shared scale per style so relative levels are exactly as rendered; MP3 needs headroom
        peak = max(np.abs(sum(t[2] for t in tracks if t[0] != 'drums1')).max(), np.abs(sum(t[2] for t in tracks if t[0] != 'loop')).max())
        sc = 0.7 / peak
        files = []
        for tid, name, y in tracks:
            if np.abs(y).max() < 1e-4: continue    # this style has no such part
            f = f'{style}-{tid}.mp3'; mp3(y * sc, OUT / f)
            files.append({'id': tid, 'name': name, 'file': 'stems/' + f})
        index.append({'style': style, 'seed': seed, 'bpm': bpm, 'loop': fname, 'stretch': round(stretch, 4), 'seconds': round(drums.shape[1] / SR, 2),
                      'sections': [{'type': x['type'], 'start': round((t0 + x['start'] * bar_n) / SR, 3), 'bars': x['bars']} for x in p['sections']], 'stems': files})
        print(style, len(files), 'stems', flush=True)
    br.close()
(OUT.parent / 'stems.json').write_text(json.dumps(index))
