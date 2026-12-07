"""Round 3 render helper: v3 plans through the sample engine (or the round 2 synth for A/B)."""
import base64, pathlib, sys
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib import SR, ROLES, STEM_IDS, mono, rms, db, frames_db, active_rms_db, centroid, section_bars  # noqa: F401

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / 'rock-manager-music-spike.html').as_uri()

def band(style, skill, traits=None):
    return {'style': style, 'chemistry': 0.6, 'members': [{'id': i, 'role': r, 'skill': skill, 'flair': 50, 'traits': (traits or {}).get(i, [])} for i, r in ROLES]}

JS = """async ({band, seed, ctx, opts, gen, engine}) => {
  const S = window.__spike;
  if (!window.__bank) { const ac = new OfflineAudioContext(2, 44100, 44100); window.__bank = await S.loadBank(ac, S.BANK_MANIFEST, async (f) => S.b64(S.BANK_OPUS[f])); }
  const plan = S.G.regenerate({seed, style: band.style, generatorVersion: gen}, band, ctx);
  if (opts.intensity === undefined) delete opts.intensity;
  const o = { ...opts }; if (engine === 'samples') o.engine = (c) => S.createSampleEngine(c, window.__bank);
  if (engine === 'synth') o.voices = { kit: 'r2', vocal: 'formant', guitar: 'r1' };
  const t0 = performance.now(); const {buf, stat, seconds, musicalSeconds} = await S.renderOffline(plan, o); const ms = performance.now() - t0;
  const enc = (a) => { const u8 = new Uint8Array(a.buffer); let s=''; for (let i=0;i<u8.length;i+=0x8000) s += String.fromCharCode.apply(null, u8.subarray(i,i+0x8000)); return btoa(s); };
  return {L: enc(buf.getChannelData(0)), R: enc(buf.getChannelData(1)), stat, seconds, musicalSeconds, renderMs: ms, bankMs: window.__bank.ms,
          plan: {bpm: plan.bpm, stepDur: plan.stepDur, bars: plan.bars, endStep: plan.endStep, sections: plan.sections || null, style: plan.style,
                 stems: plan.stems.map(x => ({id: x.id, kind: x.kind, events: x.events}))}};
}"""

def render3(page, b, seed=42, ctx=None, gen=3, engine='samples', **opts):
    ctx = ctx or {'kind': 'studio', 'id': 'take1'}
    r = page.evaluate(JS, {'band': b, 'seed': seed, 'ctx': ctx, 'opts': opts, 'gen': gen, 'engine': engine})
    L = np.frombuffer(base64.b64decode(r['L']), dtype=np.float32).copy(); R = np.frombuffer(base64.b64decode(r['R']), dtype=np.float32).copy()
    return np.stack([L, R]), r

def lead_section(plan):
    """Bars where the lead guitar plays most: the solo if there is one, else the choruses."""
    return (section_bars(plan, 'solo') or section_bars(plan, 'chorus'))[0]

def stem_levels(page, style, seed, engine='samples'):
    b = band(style, 85); _, rr = render3(page, b, seed, toBar=1, tail=0.1, engine=engine); pl = rr['plan']
    c = section_bars(pl, 'chorus')[0]; ls = lead_section(pl); lv = {}
    for kind, sid in STEM_IDS.items():
        sec = ls if kind == 'lead' else c
        y, _ = render3(page, b, seed, only=[sid], intensity=1, fromBar=sec['start'], toBar=sec['start'] + sec['bars'], tail=0.5, engine=engine)
        lv[kind] = active_rms_db(y)
    return {k: round(v - lv['drums'], 1) for k, v in lv.items() if k != 'drums'}
