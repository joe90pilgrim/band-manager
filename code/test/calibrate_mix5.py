"""Ticket m5: measure the v5 stems against Joe's approved mix, and report (or write) the default mix.

    py test/calibrate_mix5.py            measure the defaults now in src/render/mixDefaults.mjs and print the table
    py test/calibrate_mix5.py --solve    same; the result file is what the tuning step reads

Each part is rendered alone and compared, as RMS while playing, with the matching mixer stem plus Joe's fader
(spikes/round4/mixer/stems and joe-levels-2026-12-07b.json), all relative to the rhythm guitar.
"""
import sys, json, pathlib, functools, threading, http.server, subprocess
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import audio_test5 as A
from audio_lib import active_rms_db
from playwright.sync_api import sync_playwright

MIX = A.ROOT.parent / 'spikes' / 'round4' / 'mixer'
LV = json.loads((MIX / 'joe-levels-2026-12-07b.json').read_text())
SONGS = [('metal', 53, 1), ('punk', 9, 2), ('rock', 74, 3), ('indie', 9, 4), ('pop', 9, 5)]
# part: (member id in the band, mixer stem id)
PAIR = {'drums': ('drums1', 'loop'), 'bass': ('bass1', 'bass1'), 'rhythm': ('gtr1', 'gtr1'), 'lead': ('gtr2', 'gtr2'), 'keys': ('keys1', 'keys1'), 'vocal': ('vox1', 'rvox'), 'backing': ('vox2', 'rback')}
ALONE_TRIM_DB = -20   # a part on its own is peaky and, at its default level, hits the master limiter (a whole band does not),
#                       so stems are measured alone at 20 dB below the defaults, where everything is still linear
LIMITER_FLOOR_DB = -50

def load(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-ac', '2', '-ar', '44100', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy()

def joe(style, part):
    """Joe's level for a part in dB, rhythm-relative later. The backing falls back to his lead vocal fader when it has none."""
    mid, cid = PAIR[part]; f = MIX / 'stems' / f'{style}-{cid}.mp3'
    if not f.exists(): return None
    return active_rms_db(load(f)) + LV[style].get(cid, LV[style].get('vox1', 0))

def mean_gr(r):
    g = [x[1] for x in (r.get('gr') or []) if x[0] > 0.5]
    return (round(-float(np.mean(g)), 2), round(-float(np.min(g)), 1)) if g else None

def main():
    solve = '--solve' in sys.argv
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(A.Handler, directory=str(A.ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out, table, solved = {}, [], {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=A.chrome_path()); page = br.new_page()
        page.goto(f'http://127.0.0.1:{srv.server_address[1]}/__harness.html'); page.wait_for_function('window.__h && window.__h.ready', timeout=120000)
        for style, seed, n in SONGS:
            b = A.band(style, 85)
            c = {p: joe(style, p) for p in PAIR}
            v = {}
            for p, (mid, cid) in PAIR.items():
                if c[p] is None: continue
                y, _ = A.render5(page, b, style, seed, only=[mid], tail=0.5, trimDb=ALONE_TRIM_DB)
                v[p] = active_rms_db(y) if np.abs(y).max() > 1e-4 else None
            delta = {p: round((v[p] - v['rhythm']) - (c[p] - c['rhythm']), 1) for p in v if v[p] is not None}
            # the whole song at the defaults: loudness against the approved c file, and the limiter
            cfile = load(A.ROOT.parent / 'spikes' / 'round4' / 'listening' / 'r3-with-loop-drums' / f'{n}c_{style}_real_drums_real_vocals.mp3')
            yfull, r = A.render5(page, b, style, seed, tail=0.5, measureGR=True)
            out[style] = {'delta': delta, 'loudnessVsC': round(active_rms_db(yfull) - active_rms_db(cfile), 1), 'peak': round(float(np.abs(yfull).max()), 3), 'limiterGR(avg,max)': mean_gr(r)}
            print(style, json.dumps(out[style]), flush=True)
        br.close()
    (pathlib.Path(__file__).parent / 'calibrate_mix5_results.json').write_text(json.dumps(out, indent=1))
    worst = max(abs(x) for o in out.values() for x in o['delta'].values())
    print(f'\nworst stem delta {worst} dB')
    return 0 if (not solve and worst <= 1.0) else (0 if solve else 1)

if __name__ == '__main__':
    sys.exit(main())
