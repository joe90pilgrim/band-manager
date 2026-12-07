"""Round 4 render helper: v4 loop plans rendered by the loop engine in headless Chrome."""
import base64, pathlib, sys
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib import SR, mono, rms, db, frames_db, active_rms_db  # noqa: F401

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / 'rock-manager-loop-spike.html').as_uri()
MEMBERS = [('drums1', 'drums'), ('bass1', 'bass'), ('gtr1', 'guitar')]

def band(skill, traits=None, chemistry=0.6):
    return {'style': 'indie', 'chemistry': chemistry, 'members': [{'id': i, 'role': r, 'skill': skill if not isinstance(skill, dict) else skill[i], 'traits': (traits or {}).get(i, [])} for i, r in MEMBERS]}

STUDIO = {'kind': 'studio', 'id': 'take1'}
def gig(demand, venue='pub', gid='gig1'): return {'kind': 'live', 'id': gid, 'demand': demand, 'venue': venue}

JS = """async ({band, seed, ctx, opts, fmt}) => {
  const S = window.__spike4;
  const plan = S.G.generatePlan4({seed, style: 'indie'}, band, ctx);
  if (opts.mutate) for (const st of plan.stems) for (const x of st.slices) Object.assign(x, opts.mutate);
  if (opts.mute) for (const st of plan.stems) for (const x of st.slices) if (opts.mute.includes(x.i)) x.m = 1;
  window.__cache = window.__cache || {};
  const key = fmt; const ids = S.loopsUsed(plan);
  const oc = new OfflineAudioContext(2, 44100, 44100);
  const need = ids.filter((id) => !window.__cache[key + id]);
  const t0 = performance.now(); const L = await S.loadLoops(oc, S.LOOP_BANK, need, async (p) => S.b64(S.LOOP_FILES[p]), fmt); const decodeMs = performance.now() - t0;
  for (const [id, b] of Object.entries(L.buffers)) window.__cache[key + id] = b;
  const buffers = Object.fromEntries(ids.map((id) => [id, window.__cache[key + id]]));
  let bytes = 0; for (const id of ids) bytes += buffers[id].length * buffers[id].numberOfChannels * 4;
  if (opts.synth) {   // click test: swap each loop for a pure tone with whole cycles over the loop, same length and padding
    ids.forEach((id, k) => {
      const src = buffers[id], L = S.LOOP_BANK.loops.find((x) => x.id === id), n = L.samples, pad = L.pad;
      const f = Math.round((180 + 70 * k) * n / 44100) / n * 44100, b = new AudioBuffer({length: src.length, numberOfChannels: 2, sampleRate: 44100});
      for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < src.length; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * f * (i - pad) / 44100); }
      buffers[id] = b;
    });
  }
  const o = {...opts}; delete o.mutate; delete o.mute; delete o.synth;
  const r = await S.renderOffline(plan, buffers, o);
  const enc = (a) => { const u8 = new Uint8Array(a.buffer); let s=''; for (let i=0;i<u8.length;i+=0x8000) s += String.fromCharCode.apply(null, u8.subarray(i,i+0x8000)); return btoa(s); };
  return {L: enc(r.buf.getChannelData(0)), R: enc(r.buf.getChannelData(1)), seconds: r.seconds, musicalSeconds: r.musicalSeconds, renderMs: r.renderMs, sources: r.sources,
          decodedBytes: bytes, decodeMs: need.length ? decodeMs : null, loops: ids, plan};
}"""

def render4(page, b, seed=42, ctx=None, fmt='opus', **opts):
    r = page.evaluate(JS, {'band': b, 'seed': seed, 'ctx': ctx or STUDIO, 'opts': opts, 'fmt': fmt})
    L = np.frombuffer(base64.b64decode(r['L']), dtype=np.float32).copy(); R = np.frombuffer(base64.b64decode(r['R']), dtype=np.float32).copy()
    return np.stack([L, R]), r

def open_page(pw):
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    page = br.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(PAGE); page.wait_for_function('window.__spike4', timeout=60000)
    return br, page, errs
