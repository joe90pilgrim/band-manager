"""Mix pass helper: measure each stem's active level vs drums per style and suggest trims.
Usage: python3 test/calibrate_mix.py [seed ...]   (averages over the seeds; default 42 1 2)   (prints a STYLE_TRIM_DB table to paste into synth.mjs)"""
import json, re, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib import *
from playwright.sync_api import sync_playwright
TARGET_MID = {'bass': -1, 'rhythm': -2, 'vocals': 0, 'lead': -2, 'keys': -6, 'backing': -4.5}   # backing high in range so its entry is a measurable step
seeds = [int(a) for a in sys.argv[1:]] or [42, 1, 2]
src = (ROOT / 'src/render/synth.mjs').read_text()
cur = json.loads(re.sub(r'(\w+):', r'"\1":', re.search(r'STYLE_TRIM_DB = (\{.*\});', src).group(1)))

def measure(page, style, seed):
    b = band(style, 85); _, rr = render(page, b, seed, toBar=1, tail=0.1); pl = rr['plan']
    c = section_bars(pl, 'chorus')[0]; s = (section_bars(pl, 'solo') or section_bars(pl, 'chorus'))[0]; lv = {}
    for kind, sid in STEM_IDS.items():
        sec = s if kind == 'lead' else c
        y, _ = render(page, b, seed, only=[sid], intensity=1, fromBar=sec['start'], toBar=sec['start'] + sec['bars'], tail=0.5)
        lv[kind] = active_rms_db(y)
    return {k: round(v - lv['drums'], 1) for k, v in lv.items() if k != 'drums'}

if __name__ == '__main__':
    out = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        page = br.new_page(); page.goto(PAGE); page.wait_for_function('window.__spike')
        for style in ['punk', 'rock', 'metal', 'pop', 'indie']:
            ms = [measure(page, style, sd) for sd in seeds]; m = {k: round(float(np.mean([x[k] for x in ms])), 1) for k in ms[0]}; print(style, m)
            out[style] = {k: round(cur.get(style, {}).get(k, 0) + TARGET_MID[k] - m[k], 1) for k in TARGET_MID}
        br.close()
    print('STYLE_TRIM_DB = ' + json.dumps(out).replace('"', ''))
