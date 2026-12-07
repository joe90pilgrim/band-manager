"""Shared helpers for the headless audio tests: render a plan in Chrome and measure it."""
import base64, pathlib
import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / 'rock-manager-music-spike.html').as_uri()
SR = 44100
ROLES = [('drums1', 'drums'), ('bass1', 'bass'), ('gtr1', 'guitar'), ('keys1', 'keys'), ('vox1', 'vocals'), ('gtr2', 'guitar'), ('vox2', 'vocals')]
STEM_IDS = {'drums': 'drums1', 'bass': 'bass1', 'rhythm': 'gtr1', 'keys': 'keys1', 'vocals': 'vox1', 'lead': 'gtr2', 'backing': 'vox2'}

def band(style, skill, traits=None):
    return {'style': style, 'chemistry': 0.5, 'members': [{'id': i, 'role': r, 'skill': skill, 'flair': 50, 'traits': (traits or {}).get(i, [])} for i, r in ROLES]}

JS = """async ({band, seed, ctx, opts, mutate, v1}) => {
  const S = window.__spike;
  const plan = v1 ? S.G.regenerate({seed, style: band.style, generatorVersion: 1}, band, ctx)
                  : S.G.generatePlan({seed, style: band.style}, band, ctx);
  if (mutate && mutate.drive !== undefined) for (const st of plan.stems) if (st.kind === 'rhythm') st.drive = mutate.drive;
  const t0 = performance.now();
  const {buf, stat, seconds, musicalSeconds} = await S.renderOffline(plan, opts);
  const ms = performance.now() - t0;
  const enc = (a) => { const u8 = new Uint8Array(a.buffer); let s=''; for (let i=0;i<u8.length;i+=0x8000) s += String.fromCharCode.apply(null, u8.subarray(i,i+0x8000)); return btoa(s); };
  return {L: enc(buf.getChannelData(0)), R: enc(buf.getChannelData(1)), stat, seconds, musicalSeconds, renderMs: ms,
          plan: {bpm: plan.bpm, stepDur: plan.stepDur, bars: plan.bars, endStep: plan.endStep, sections: plan.sections || null,
                 stems: plan.stems.map(x => ({id: x.id, kind: x.kind, events: x.events}))}};
}"""

def render(page, b, seed=42, ctx=None, mutate=None, v1=False, **opts):
    ctx = ctx or {'kind': 'studio', 'id': 'take1'}
    r = page.evaluate(JS, {'band': b, 'seed': seed, 'ctx': ctx, 'opts': opts, 'mutate': mutate, 'v1': v1})
    L = np.frombuffer(base64.b64decode(r['L']), dtype=np.float32).copy()
    R = np.frombuffer(base64.b64decode(r['R']), dtype=np.float32).copy()
    return np.stack([L, R]), r

def mono(x): return x.mean(axis=0) if x.ndim == 2 else x
def rms(x): return float(np.sqrt(np.mean(mono(x) ** 2)))
def db(x): return 20 * np.log10(max(x, 1e-9))

def frames_db(x, ms=50):
    m = mono(x); n = int(SR * ms / 1000); k = len(m) // n
    e = np.sqrt(np.mean(m[:k * n].reshape(k, n) ** 2, axis=1) + 1e-12)
    return 20 * np.log10(e)

def active_rms_db(x, floor_db=-30):
    """Level while the part is playing: mean power of 50 ms frames within floor_db of the loudest frame."""
    f = frames_db(x); f = f[f > f.max() + floor_db]
    return float(10 * np.log10(np.mean(10 ** (f / 10))))

def centroid(x):
    f, p = signal.welch(mono(x), SR, nperseg=4096)
    return float((f * p).sum() / max(p.sum(), 1e-12))

def section_bars(plan, kind):
    return [s for s in plan['sections'] if s['type'] == kind]
