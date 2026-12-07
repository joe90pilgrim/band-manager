"""Round 3 mix pass for the sample engine: measure stem levels vs drums per style (average of seeds)
and write STYLE_TRIM3_DB into src/render/sampler.mjs. Usage: python3 test/calibrate_mix3.py [--write] [seeds...]"""
import json, re, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib3 import *
from playwright.sync_api import sync_playwright
TARGET_MID = {'bass': -1, 'rhythm': -1, 'vocals': 2.2, 'lead': -1, 'keys': -6, 'backing': -5}
args = [a for a in sys.argv[1:] if a != '--write']; write = '--write' in sys.argv
seeds = [int(a) for a in args] or [42, 1, 2]
SRC = ROOT / 'src/render/sampler.mjs'
cur = json.loads(re.sub(r'(\w+):', r'"\1":', re.search(r'STYLE_TRIM3_DB = (\{.*\});', SRC.read_text()).group(1)))
out = {}
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    page = br.new_page(); page.goto(PAGE); page.wait_for_function('window.__spike')
    for style in ['punk', 'rock', 'metal', 'pop', 'indie']:
        ms = [stem_levels(page, style, sd) for sd in seeds]; m = {k: round(float(np.mean([x[k] for x in ms])), 1) for k in ms[0]}
        print(style, m, flush=True)
        out[style] = {k: round(cur.get(style, {}).get(k, 0) + TARGET_MID[k] - m[k], 1) for k in TARGET_MID}
    br.close()
line = 'STYLE_TRIM3_DB = ' + json.dumps(out).replace('"', '')
print(line)
if write: SRC.write_text(re.sub(r'STYLE_TRIM3_DB = \{.*\};', line + ';', SRC.read_text())); print('written')
