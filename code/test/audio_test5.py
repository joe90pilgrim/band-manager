"""Round 4 hybrid engine audio checks: v5 plans rendered by the hybrid renderer in headless Chrome, measured in numpy.

    py test/audio_test5.py        (after tsc -p . ; needs Chrome, Playwright, numpy and scipy)

Serves the `code/` folder on localhost and loads the real source modules (dist/gen, src/render) and the built banks,
so there is no bundling step. Set CHROME_PATH if Chrome is somewhere unusual.
Writes test/audio5_results.json. Fails (exit 1) if a check fails.
"""
import base64, functools, http.server, json, os, pathlib, sys, threading
import numpy as np
from scipy import signal
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib import SR, mono, rms, db, frames_db  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = pathlib.Path(__file__).parent / 'audio5_results.json'
ROLES = [('drums1', 'drums'), ('bass1', 'bass'), ('gtr1', 'guitar'), ('keys1', 'keys'), ('vox1', 'vocals'), ('gtr2', 'guitar'), ('vox2', 'vocals')]
STYLES = ['punk', 'rock', 'metal', 'pop', 'indie']
results, failures = {}, []

def band(style, skill):
    return {'style': style, 'chemistry': 0.6, 'members': [{'id': i, 'role': r, 'skill': skill, 'flair': 50} for i, r in ROLES]}
STUDIO = {'kind': 'studio', 'id': 'take1'}
def gig(demand, venue='pub'): return {'kind': 'live', 'id': 'gig1', 'demand': demand, 'venue': venue}

HARNESS = """<!doctype html><meta charset=utf-8><title>hybrid harness</title><script type=module>
import * as G from '/dist/gen/index.mjs';
import { loadBank, createSampleEngine } from '/src/render/sampler.mjs';
import * as H from '/src/render/hybridRenderer.mjs';
const json = async (p) => (await fetch(p)).json();
const bytes = async (p) => new Uint8Array(await (await fetch(p)).arrayBuffer());
const man = await json('/bank/rm-proc-1/manifest.json'), vocals = await json('/bank/rm-vocals-1/bank.json');
const drums = {}; for (const s of ['punk','rock','metal','pop','indie']) drums[s] = await json(`/bank/rm-drums-${s}-1/bank.json`);
const dirOf = { drums: (plan) => `/bank/rm-drums-${plan.style}-1/`, vocals: () => '/bank/rm-vocals-1/' };
const cache = {};
// the sound bank for the notes: only the instruments this style plays (bass, guitar, keys), as a phone would load
function noteFiles(style) {
  const S = man.styles[style], ids = new Set();
  for (const name of ['bass', 'gtr', 'gtr_pm', S.keys]) for (const z of man.instruments[name].zones) ids.add(z.file);
  return [...ids];
}
async function notesBank(ctx, style) {
  const ids = noteFiles(style), files = Object.fromEntries(ids.map((i) => [i, man.files[i]]));
  return loadBank(ctx, { ...man, files }, async (fid) => (await bytes('/bank/rm-proc-1/' + man.files[fid].opus.path)).buffer);
}
const enc = (a) => { const u8 = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
window.__h = {
  ready: true,
  plan: (a) => G.generatePlan5({ seed: a.seed, style: a.style }, a.band, a.ctx),
  async render({ band, seed, style, ctx, opts }) {
    const plan = G.generatePlan5({ seed, style }, band, ctx);
    if (opts.perfect) { for (const x of plan.drums?.slices ?? []) { delete x.off; delete x.p; delete x.x; } for (const v of plan.vocals) for (const h of v.hits) { delete h.off; delete h.det; delete h.p; delete h.x; delete h.m; } }
    if (opts.mute && plan.drums) for (const x of plan.drums.slices) if (opts.mute.includes(x.i)) x.m = 1;
    const oc = new OfflineAudioContext(2, 44100, 44100);
    const key = style;
    const loaded = await H.loadHybrid(oc, plan, { drums: drums[style], vocals }, async (kind, path) => bytes((kind === 'drums' ? dirOf.drums(plan) : dirOf.vocals()) + path), 'opus');
    const nb = cache[key] ??= await notesBank(oc, style);
    if (opts.synth) {   // click test: swap every drum part and vocal item for a pure tone with whole cycles over it
      let k = 0;
      for (const [id, b] of Object.entries(loaded.drumBuffers)) {
        const P = drums[style].parts.find((x) => x.id === id), n = P.samples, pad = P.pad, f = Math.round((180 + 70 * k++) * n / 44100) / n * 44100;
        const nbuf = new AudioBuffer({ length: b.length, numberOfChannels: 2, sampleRate: b.sampleRate });
        for (let c = 0; c < 2; c++) { const d = nbuf.getChannelData(c); for (let i = 0; i < b.length; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * f * (i - pad) / b.sampleRate); }
        loaded.drumBuffers[id] = nbuf;
      }
      for (const [key2, b] of Object.entries(loaded.vocalBuffers)) {
        const nbuf = new AudioBuffer({ length: b.length, numberOfChannels: 2, sampleRate: b.sampleRate }); const f = Math.max(1, Math.round((220 + 55 * (k++ % 4)) * b.length / b.sampleRate)) / b.length * b.sampleRate;   // whole cycles, so a looping item wraps cleanly
        for (let c = 0; c < 2; c++) { const d = nbuf.getChannelData(c); for (let i = 0; i < b.length; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * f * i / b.sampleRate); }
        loaded.vocalBuffers[key2] = nbuf;
      }
    }
    const o = { ...opts }; delete o.perfect; delete o.mute; delete o.synth; delete o.measureGR;
    // limiter probe: the sample engine's master limiter is the last compressor made with threshold -2 and ratio 20;
    // read its gain reduction every ~94 ms while the render runs
    let gr = null, restore = null;
    if (opts.measureGR) {
      const OC = OfflineAudioContext.prototype, mkC = OC.createDynamicsCompressor, start = OC.startRendering, comps = []; gr = [];
      OC.createDynamicsCompressor = function () { const c = mkC.call(this); comps.push(c); return c; };
      OC.startRendering = function () {
        const lim = comps.filter((c) => c.ratio.value === 20).pop(), dur = this.length / this.sampleRate;
        if (lim) for (let t = 0.3; t < dur; t += 0.0937) this.suspend(t).then(() => { gr.push([t, lim.reduction]); this.resume(); }).catch(() => {});
        return start.call(this);
      };
      restore = () => { OC.createDynamicsCompressor = mkC; OC.startRendering = start; };
    }
    let r; try { r = await H.renderHybridOffline(plan, loaded, nb, o); } finally { if (restore) restore(); }
    return { L: enc(r.buf.getChannelData(0)), R: enc(r.buf.getChannelData(1)), seconds: r.seconds, musicalSeconds: r.musicalSeconds, renderMs: r.renderMs, sources: r.sources,
      gr, hybridBytes: loaded.decodedBytes, notesBytes: nb.decodedBytes, plan: { bpm: plan.bpm, bars: plan.bars, rate: plan.rate, sections: plan.sections, stats: plan.stats, drums: plan.drums, vocals: plan.vocals } };
  },
};
</script>"""

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg'}
    def do_GET(self):
        if self.path.startswith('/__harness.html'):
            body = HARNESS.encode(); self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        super().do_GET()
    def log_message(self, *a): pass

def chrome_path():
    for p in [os.environ.get('CHROME_PATH'), 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']:
        if p and pathlib.Path(p).exists(): return p
    return None

def check(name, ok, detail):
    results[name] = {'ok': bool(ok), **detail}
    print(('  ok  ' if ok else '  FAIL ') + name, json.dumps(detail, default=float)[:400], flush=True)
    if not ok: failures.append(name)

def render5(page, b, style, seed=42, ctx=None, **opts):
    r = page.evaluate('async (a) => window.__h.render(a)', {'band': b, 'seed': seed, 'style': style, 'ctx': ctx or STUDIO, 'opts': opts})
    L = np.frombuffer(base64.b64decode(r['L']), dtype=np.float32).copy(); R = np.frombuffer(base64.b64decode(r['R']), dtype=np.float32).copy()
    return np.stack([L, R]), r

HP = signal.butter(4, 5000, 'highpass', fs=SR, output='sos')
def hf_burst_db(y):
    """Loudest 3 ms burst above 5 kHz relative to the tone's level. Pure tones have none; a click does."""
    h = signal.sosfilt(HP, mono(y)); n = int(0.003 * SR); k = len(h) // n
    e = np.sqrt(np.mean(h[:k * n].reshape(k, n) ** 2, axis=1)).max()
    return float(db(e) - db(rms(y)))

def onsets(x):
    m = mono(x); hop = 128; n = 1024
    fr = np.lib.stride_tricks.sliding_window_view(m, n)[::hop] * np.hanning(n)
    S = np.log1p(50 * np.abs(np.fft.rfft(fr, axis=1)))
    flux = np.maximum(0, np.diff(S, axis=0)).sum(1)
    peaks, _ = signal.find_peaks(flux, height=flux.max() * 0.25, distance=int(0.09 * SR / hop))
    return (peaks + 1) * hop / SR + n / 2 / SR

def main():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    exe = chrome_path()
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=exe, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required']) if exe else pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        page = br.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(base + '/__harness.html'); page.wait_for_function('window.__h && window.__h.ready', timeout=120000)
        check('page loads without errors', not errs, {'errors': errs})

        # ---- A. memory per song: banks decoded for the notes, the drums and the vocals ----------------
        mem = {}
        for style in STYLES:
            tot = []
            for seed in (1, 2, 3):
                _, r = render5(page, band(style, 80), style, seed, toBar=1, tail=0)
                tot.append((r['hybridBytes'] + r['notesBytes']) / 1e6)
            mem[style] = {'worstMB': round(max(tot), 1), 'hybridMB': round(r['hybridBytes'] / 1e6, 1), 'notesMB': round(r['notesBytes'] / 1e6, 1)}
        check('decoded memory per song is under 35 MB (notes bank for the style plus the drum parts and vocal items used)', max(v['worstMB'] for v in mem.values()) < 35, mem)

        # ---- B. clicks: seams, section changes, fills, drop-outs (every drum part and vocal swapped for a pure tone) ----
        worst = {}
        for style in ('rock', 'pop'):
            y, _ = render5(page, band(style, 90), style, 42, perfect=True, only=['drums1'], synth=True, tail=0.5); worst[style + ' drums'] = round(hf_burst_db(y), 1)
            y, _ = render5(page, band(style, 90), style, 42, perfect=True, only=['vox1', 'vox2'], synth=True, tail=0.5); worst[style + ' vocals'] = round(hf_burst_db(y), 1)
        # offsets, repeated beats, missed hits. 12 dB down: at the part levels set by hand (the default mix is m5's) a live render of two tone stems
        # drives the sample engine's limiter and soft clip, whose distortion is not a slicing click and would hide one
        y_sloppy, _ = render5(page, band('rock', 35), 'rock', 42, ctx=gig(0.9), only=['drums1', 'vox1', 'vox2'], synth=True, levels={'drums': -12, 'vocal': -12, 'backing': -21}, tail=0.5)
        y_hard, _ = render5(page, band('rock', 90), 'rock', 42, perfect=True, only=['drums1'], mute=list(range(9, 120, 7)), xf=0.0002, synth=True, tail=0.5)
        sl, hard = hf_burst_db(y_sloppy), hf_burst_db(y_hard)
        check('no clicks at beat seams, groove changes, fills, hits, drop-outs or sloppy playing (a hard cut is caught)',
              max(worst.values()) < -50 and sl < -50 and hard > -50, {'worstHfBurstDb': worst, 'sloppyDb': round(sl, 1), 'hardCutDb': round(hard, 1)})

        # ---- C. skill and pressure are audible ------------------------------------------------------------
        def timing_ms(y, y_ref):
            """Audible timing slop: how far each drum onset moved against the same plan played perfectly (ms, sd)."""
            on, ref = onsets(y), onsets(y_ref)
            d = np.array([on[np.argmin(np.abs(on - t))] - t for t in ref]); d = d[np.abs(d) < 0.04]
            return float(np.std(d) * 1000)
        y_hi, r_hi = render5(page, band('rock', 90), 'rock', 42, only=['drums1'], tail=0.5)
        y_hi0, _ = render5(page, band('rock', 90), 'rock', 42, only=['drums1'], perfect=True, tail=0.5)
        y_lo, r_lo = render5(page, band('rock', 35), 'rock', 42, ctx=gig(0.9), only=['drums1'], tail=0.5)
        y_lo0, _ = render5(page, band('rock', 35), 'rock', 42, ctx=gig(0.9), only=['drums1'], perfect=True, tail=0.5)
        sd_hi, sd_lo = timing_ms(y_hi, y_hi0), timing_ms(y_lo, y_lo0)
        def vox_det(r): return float(np.std([h.get('det', 0) for v in r['plan']['vocals'] for h in v['hits'] if not h.get('m')]))
        def vox_miss(r): return sum(1 for v in r['plan']['vocals'] for h in v['hits'] if h.get('m'))
        _, v_hi = render5(page, band('rock', 90), 'rock', 42, toBar=1, tail=0); _, v_lo = render5(page, band('rock', 35), 'rock', 42, ctx=gig(0.9), toBar=1, tail=0)
        drop = lambda r: sum(s['dropped'] for s in r['plan']['stats'].values())
        detail = {'drumOnsetTimingSdMs': {'skill90_studio': round(sd_hi, 1), 'skill35_bigGig': round(sd_lo, 1)},
                  'vocalDetuneSdCents': {'skill90_studio': round(vox_det(v_hi), 1), 'skill35_bigGig': round(vox_det(v_lo), 1)},
                  'vocalHitsMissed': {'skill90_studio': vox_miss(v_hi), 'skill35_bigGig': vox_miss(v_lo)},
                  'beatsAndNotesDropped': {'skill90_studio': drop(v_hi), 'skill35_bigGig': drop(v_lo)}}
        check('skill 35 under pressure is measurably sloppier than skill 90 in the studio',
              sd_lo > 2 * sd_hi and vox_det(v_lo) > 3 * vox_det(v_hi) and drop(v_lo) > drop(v_hi) + 5, detail)

        # ---- D. the ending fades to silence ------------------------------------------------------------------
        ends = {}
        for style, seed in [('punk', 1), ('rock', 2), ('metal', 3), ('pop', 4), ('indie', 5)]:
            y, r = render5(page, band(style, 85), style, seed, tail=1.0)
            p = r['plan']; t_fin = 0.05 + (p['bars'] - 1) * 4 * 60 / p['bpm']
            f = frames_db(y); fps = 20
            ring = f[int((t_fin + 0.5) * fps)] - f.max(); last = f[-6:].max()
            ends[f'{style}/{seed}'] = {'seconds': round(r['musicalSeconds'], 1), 'ring05sDb': round(ring, 1), 'lastFrameDbFS': round(last, 1), 'peak': round(float(np.abs(y).max()), 3)}
        check('songs end with a ringing hit that fades to silence, no clipping, at most 60 s', all(e['ring05sDb'] > -30 and e['lastFrameDbFS'] < -60 and e['peak'] < 1 and e['seconds'] <= 60 for e in ends.values()), ends)
        br.close()
    OUT.write_text(json.dumps(results, indent=1, default=float))
    print(f"\n{len(results) - len(failures)} passed, {len(failures)} failed")
    return 1 if failures else 0

if __name__ == '__main__':
    sys.exit(main())
