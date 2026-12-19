"""UI checks. Run after build.py: python3 test/ui_test.py

1. The playable page at phone width (round 3 spike).
2. AudioPreviewService (ticket m6) in headless Chrome: a tap starts sound inside 1.5 s, no console errors,
   and what is decoded stays flat across 10 song switches. This part needs Node 22.13+ (it strips the TypeScript
   of the service on the fly) and Chromium, which Playwright installs.
"""
import http.server, json, os, pathlib, subprocess, threading, time
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / 'rock-manager-music-spike.html').as_uri()
CHROME = '/usr/bin/google-chrome'


def launch(pw, *extra):
    """The system Chrome if it is there (the build box), otherwise the Chromium Playwright installed."""
    kw = {'executable_path': CHROME} if os.path.exists(CHROME) else {}
    return pw.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required', *extra], **kw)

R = {}
with sync_playwright() as pw:
    br = launch(pw)
    page = br.new_page(viewport={'width': 390, 'height': 900}, device_scale_factor=2)
    errs = []; page.on('pageerror', lambda e: errs.append(str(e))); page.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    page.goto(PAGE)
    R['info'] = page.inner_text('#info')
    R['timeline_sections'] = page.locator('#timeline div').count()
    R['horizontal_overflow_px'] = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')

    # gig pressure: a bigger gig makes the report worse
    def total_wrong():
        return sum(int(l.split('wrong ')[1].split()[0]) for l in page.inner_text('#report').splitlines() if 'wrong ' in l)
    page.fill('#demand', '10'); page.dispatch_event('#demand', 'input'); small = total_wrong()
    page.fill('#demand', '95'); page.dispatch_event('#demand', 'input'); big = total_wrong()
    R['wrong_notes_small_vs_stadium'] = [small, big]
    R['venue_label_at_95'] = page.inner_text('#demandLbl')
    before = page.inner_text('#report'); page.click('#newGig'); R['new_gig_changes_report'] = page.inner_text('#report') != before

    # round 3: songs are under a minute; the venue drives the review
    R['song_length'] = page.inner_text('#info').split(' · ')[3]
    page.select_option('#style', 'pop'); page.fill('#demand', '20'); page.dispatch_event('#demand', 'input')
    for mid in ['drums1', 'bass1', 'gtr1', 'keys1', 'vox1', 'gtr2', 'vox2']: page.fill('#s_' + mid, '98'); page.dispatch_event('#s_' + mid, 'input')
    page.select_option('#venue', 'popArena'); home = page.inner_text('#review')
    page.select_option('#venue', 'metalFest'); away = page.inner_text('#review')
    page.select_option('#venue', 'metalClub'); club = page.inner_text('#review')
    score = lambda t: float(t.split('Review ')[1].split('/')[0])
    R['pop_review_home_fest_club'] = [score(home), score(away), score(club)]; R['metal_fest_text'] = away
    page.select_option('#style', 'rock'); page.select_option('#venue', 'pub')

    # traits: tapping a chip toggles it and shows in the report
    page.click('.chip[data-m="bass1"][data-t="reliable"]')
    R['trait_in_report'] = 'reliable' in page.inner_text('#report')
    # studio hides the gig controls
    page.click('#ctxSeg button[data-v="studio"]'); R['gig_hidden_in_studio'] = not page.is_visible('#demand')
    page.click('#ctxSeg button[data-v="live"]')

    # layering: manual mode enables the slider and changes the active chips
    page.click('#intSeg button[data-v="manual"]'); page.fill('#int', '10'); page.dispatch_event('#int', 'input')
    R['chips_on_at_manual_10'] = page.locator('#chips .chip.on').count()
    page.click('#intSeg button[data-v="section"]')

    # persistence: save, reload page, record, replay the recording
    page.evaluate('localStorage.clear()')
    page.click('#save'); R['saved_record_bytes'] = int(page.inner_text('#persistInfo').split('Saved: ')[1].split(' ')[0])
    page.click('#record'); R['record_msg'] = page.inner_text('#persistInfo').splitlines()[0]
    R['recording_has_bank'] = 'rm-proc@1#' in page.evaluate("localStorage.getItem('rm.recordings')")
    page.reload(); page.wait_for_selector('#saved button')
    R['items_after_reload'] = page.locator('#saved button').count()
    page.click('#saved button[data-rec]'); R['replay_msg'] = page.inner_text('#persistInfo')

    # live play: playhead moves, a skill change mid-song keeps the position (same song)
    page.click('#play'); page.wait_for_function("document.getElementById('play').textContent.includes('Stop')", timeout=20000); time.sleep(2.0)
    p1 = page.evaluate("parseFloat(document.getElementById('ph').style.left)")
    page.fill('#s_bass1', '10'); page.dispatch_event('#s_bass1', 'input'); time.sleep(2.5)
    R['engine_running'] = page.evaluate("document.getElementById('play').textContent")
    p2 = page.evaluate("parseFloat(document.getElementById('ph').style.left)")
    R['playhead_pct_before_after_skill_change'] = [round(p1, 2), round(p2, 2)]
    page.screenshot(path=str(ROOT / 'test' / 'mobile.png'), full_page=True)
    page.click('#play'); R['stop_label'] = page.inner_text('#play')
    R['page_errors'] = errs
    br.close()
print(json.dumps(R, indent=1))
assert not R['page_errors'] and R['horizontal_overflow_px'] <= 0 and R['timeline_sections'] >= 5
assert R['wrong_notes_small_vs_stadium'][1] > R['wrong_notes_small_vs_stadium'][0] and R['new_gig_changes_report']
assert R['trait_in_report'] and R['gig_hidden_in_studio'] and R['chips_on_at_manual_10'] == 1
assert R['items_after_reload'] == 2 and 'identically' in R['replay_msg'] and R['recording_has_bank']
h, a, c = R['pop_review_home_fest_club']; assert h > a > c and abs(a - 8) <= 0.3, R['pop_review_home_fest_club']
assert int(R['song_length'].split(':')[0]) == 0, R['song_length']
assert R['playhead_pct_before_after_skill_change'][1] > R['playhead_pct_before_after_skill_change'][0] > 0
print('UI CHECKS PASSED')


# ---- AudioPreviewService (ticket m6) -------------------------------------------------------------------------
# A tiny local server hands the browser the repo as it is, except that .mts files (the service) are sent with their
# TypeScript types stripped. The harness page below stands in for the game: it only calls the service.

def strip_types(path):
    js = "const m=require('node:module');process.stdout.write(m.stripTypeScriptTypes(require('fs').readFileSync(process.argv[1],'utf8')))"
    return subprocess.run(['node', '-e', js, str(path)], capture_output=True, text=True, check=True).stdout


HARNESS = """<!doctype html><meta charset="utf-8"><title>preview harness</title><button id="tap">tap</button>
<script type="module">
import * as G from '/dist/gen/index.mjs';
import { createAudioPreviewService } from '/src/audio/AudioPreviewService.mts';
const ROLES = [['drums1', 'drums'], ['bass1', 'bass'], ['gtr1', 'guitar'], ['keys1', 'keys'], ['vox1', 'vocals'], ['gtr2', 'guitar'], ['vox2', 'vocals']];
const band = (style) => ({ style, chemistry: 0.6, members: ROLES.map(([id, role]) => ({ id, role, skill: 80, flair: 50, traits: [] })) });
const song = (seed, style) => G.createSong({ id: 's' + seed, title: 'Song ' + seed, seed, style, generatorVersion: 5 });
// Listen to what reaches the speakers: every connection into the destination is also sent to an analyser.
let ac = null, analyser = null, peak = 0, firstSoundAt = null;
const connect = AudioNode.prototype.connect;
AudioNode.prototype.connect = function (d, ...r) { const x = connect.call(this, d, ...r); if (ac && d === ac.destination && this !== analyser) connect.call(this, analyser); return x; };
const svc = createAudioPreviewService({ bankUrl: '/bank/', createContext: () => { ac = new AudioContext(); analyser = ac.createAnalyser(); analyser.fftSize = 2048; return ac; } });
const samples = new Float32Array(2048);
let t0 = 0;
setInterval(() => {
  if (!analyser) return;
  analyser.getFloatTimeDomainData(samples);
  let p = 0; for (const v of samples) p = Math.max(p, Math.abs(v));
  peak = Math.max(peak, p);
  if (p > 0.001 && firstSoundAt === null && t0) firstSoundAt = performance.now() - t0;
}, 10);
const statuses = [];
svc.onStatus((s, d) => statuses.push(s + (d ? ': ' + d : '')));
window.__h = { G, svc, band, song, statuses, peak: () => peak, state: () => ac && ac.state };
document.getElementById('tap').onclick = async () => {
  t0 = performance.now(); firstSoundAt = null;
  svc.unlock();                                    // from the tap, as the game does
  const h = await svc.playSongPreview(band('rock'), song(7, 'rock'), { kind: 'studio' });
  window.__first = { playingMs: performance.now() - t0, engine: h.engine, fallback: h.fallback, durationSec: h.durationSec };
  window.__handle = h;
};
window.__ready = true;
</script>"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a): pass
    def _send(self, text, ctype):
        b = text.encode()
        self.send_response(200); self.send_header('Content-Type', ctype + '; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/harness.html': return self._send(HARNESS, 'text/html')
        if p == '/favicon.ico': self.send_response(204); self.end_headers(); return
        if p.endswith('.mts'): return self._send(strip_types(ROOT / p.lstrip('/')), 'text/javascript')
        super().do_GET()


Handler.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.mts': 'text/javascript', '.ogg': 'audio/ogg'}
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
P = {}
try:
    with sync_playwright() as pw:
        br = launch(pw, '--js-flags=--expose-gc')
        page = br.new_page(viewport={'width': 1280, 'height': 800})
        errs = []; page.on('pageerror', lambda e: errs.append(str(e))); page.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        page.goto(f'http://127.0.0.1:{server.server_address[1]}/harness.html')
        page.wait_for_function('window.__ready === true', timeout=20000)

        # a tap starts audio: the status is playing inside 1.5 s, and sound is really coming out
        page.click('#tap')
        page.wait_for_function('window.__first !== undefined', timeout=20000)
        P['first'] = page.evaluate('window.__first')
        page.wait_for_function('window.__h.peak() > 0.001', timeout=5000)
        P['peak_after_tap'] = round(page.evaluate('window.__h.peak()'), 4)
        P['context_state'] = page.evaluate('window.__h.state()')
        P['statuses_after_first_tap'] = page.evaluate('window.__h.statuses')

        # ten song switches across all five genres: what is decoded stays at one song's worth, and the JS heap does not climb
        P['switches'] = page.evaluate("""async () => {
          const { svc, band, song } = window.__h, styles = ['rock', 'metal', 'pop', 'punk', 'indie'], out = [];
          const heap = () => { if (window.gc) { gc(); gc(); } return performance.memory ? performance.memory.usedJSHeapSize : 0; };
          for (let i = 0; i < 10; i++) {
            const style = styles[i % 5], t = performance.now();
            const h = await svc.playSongPreview(band(style), song(200 + i, style), { kind: 'studio' });
            await new Promise((r) => setTimeout(r, 400));
            const st = svc.stats();
            out.push({ style, engine: h.engine, fallback: h.fallback, ms: Math.round(performance.now() - t), cachedBytes: st.bytes, neededBytes: st.lastLoad.bytes, buffers: st.buffers, heap: heap() });
          }
          window.__handle && window.__handle.stop();
          return out;
        }""")
        P['statuses_end'] = page.evaluate('window.__h.statuses.slice(-4)')
        P['page_errors'] = errs
        br.close()
finally:
    server.shutdown()

sw = P['switches']
print(json.dumps({k: v for k, v in P.items() if k != 'switches'}, indent=1))
print('switches (style, ms, cached KB, needed KB, heap MB):')
for s in sw: print(f"  {s['style']:6} {s['ms']:5} ms  {s['cachedBytes'] / 1024:8.0f}  {s['neededBytes'] / 1024:8.0f}  {s['heap'] / 1048576:6.1f}")
assert not P['page_errors'], P['page_errors']
assert P['first']['engine'] == 'hybrid-v1' and not P['first']['fallback'], P['first']
assert P['first']['playingMs'] <= 1500, f"tap to playing took {P['first']['playingMs']:.0f} ms"
assert P['context_state'] == 'running' and P['peak_after_tap'] > 0.001, 'no sound reached the output'
assert all(s['engine'] == 'hybrid-v1' and not s['fallback'] for s in sw), 'a switch fell back'
assert all(s['cachedBytes'] <= s['neededBytes'] * 1.10 for s in sw), 'something from an earlier song is still decoded'
base = max(s['cachedBytes'] for s in sw[:5])
assert max(s['cachedBytes'] for s in sw[5:]) <= base * 1.10, 'decoded audio grew across switches'
if sw[0]['heap']:
    warm, end = sw[3]['heap'], sw[9]['heap']
    assert end <= warm * 1.10, f'JS heap grew from {warm / 1048576:.1f} to {end / 1048576:.1f} MB across switches'
print('PREVIEW UI CHECKS PASSED')
