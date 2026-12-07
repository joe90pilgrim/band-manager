"""Round 3 audio checks: sampled renderer, 60 s songs, genre timbre separation, vocal presence, bank costs.
Measurements only; nothing here can judge taste. Run after build.py: python3 test/audio_test3.py"""
import json, sys, time, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib3 import *
from scipy import signal
from playwright.sync_api import sync_playwright

R, fails = {}, []
STYLES = ['punk', 'rock', 'metal', 'pop', 'indie']
# dB relative to drums. Lead range is wider at the low end because in pop/metal the lead only answers the singer.
# Lead: answers are a few short notes, so its level estimate swings by song; wider range, documented in findings.
TARGETS = {'bass': (-3, 1), 'rhythm': (-3, 1), 'vocals': (0, 3), 'lead': (-7, 4), 'keys': (-8, -4), 'backing': (-8, -3)}
def check(c, msg):
    if not c: fails.append(msg); print('  FAIL', msg, flush=True)
def hf(x, fc=6000): return signal.sosfilt(signal.butter(8, fc, 'high', fs=SR, output='sos'), mono(x))
def peak_db(a, ref): return round(db(float(np.abs(a).max())) - db(ref), 1)
def band_energy_db(x, lo, hi):
    f, p = signal.welch(mono(x), SR, nperseg=4096); return 10 * np.log10(p[(f >= lo) & (f < hi)].sum() + 1e-20)
def flatness(x):
    f, p = signal.welch(mono(x), SR, nperseg=4096); p = p[(f > 80) & (f < 8000)] + 1e-20; return float(np.exp(np.mean(np.log(p))) / np.mean(p))

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    page = br.new_page(); logs = []
    page.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e))); page.on('console', lambda m: m.type == 'error' and logs.append(m.text))
    page.goto(PAGE); page.wait_for_function('window.__spike')

    # A. full songs, every style: length, level, clipping, cost, endings, section loudness
    full = {}
    for style in STYLES:
        x, r = render3(page, band(style, 85), 7, tail=3.0)
        pl = r['plan']; i_end = int(pl['endStep'] * pl['stepDur'] * SR)
        ring = active_rms_db(x[:, i_end + int(0.3 * SR): i_end + int(0.6 * SR)], floor_db=-60)
        tail_db = db(rms(x[:, -int(0.2 * SR):]))
        secs = {}
        for s in pl['sections']:
            a = int(s['start'] * 16 * pl['stepDur'] * SR); b = int((s['start'] + s['bars']) * 16 * pl['stepDur'] * SR)
            secs.setdefault(s['type'], []).append(active_rms_db(x[:, a:b]))
        sec = {k: round(float(np.mean(v)), 1) for k, v in secs.items()}
        full[style] = {'song_seconds': round(r['musicalSeconds'] + 2, 1), 'peak': round(float(np.abs(x).max()), 3), 'clipped': int((np.abs(x) > 0.99).sum()),
                       'render_ms': round(r['renderMs']), 'nodes_per_s': round(r['stat']['nodes'] / r['musicalSeconds']), 'ring_db': round(ring, 1), 'last_200ms_db': round(tail_db, 1), 'sections_db': sec}
        check(full[style]['song_seconds'] <= 60, f'{style} too long'); check(full[style]['clipped'] == 0, f'{style} clips')
        check(ring > -35 and tail_db < -55, f'{style} ending ring/cut-off {ring:.1f} {tail_db:.1f}')
        check(sec['chorus'] - sec['verse'] >= 1.0 and sec['verse'] - sec['intro'] >= 1.0, f'{style} section layering {sec}')
    R['full_songs_sampled'] = full

    # B. clicks. Distorted amps legitimately make energy above 6 kHz, so: bass DI through the engine with the
    #    amp bypassed; compare the high-frequency burst at note ENDS (where a bad envelope clicks) with the
    #    burst at note STARTS (the pluck), and check a deliberate hard cut is caught.
    clk = {}
    for style in ['rock', 'metal', 'pop']:
        _, rr = render3(page, band(style, 100), 7, toBar=1, tail=0.1)
        js = """async ({style, a, b}) => { const S = window.__spike;
          const plan = S.G.generatePlan3({seed: 7, style}, {style, members: S.G.referenceBand(style).members}, {kind: 'studio', id: 'take1'});
          const {buf} = await S.renderOffline(plan, {only: ['bass1'], intensity: 1, fromBar: a, toBar: b, loops: 2, tail: 1, engine: (ctx) => S.createSampleEngine(ctx, window.__bank, {bypassAmps: true})});
          const ev = plan.stems.find((s) => s.kind === 'bass').events.filter((e) => e.s >= a * 16 && e.s < b * 16);
          return {x: Array.from(buf.getChannelData(0)), ev: ev.map((e) => [e.s, e.d ?? 1, e.off ?? 0]), sd: plan.stepDur}; }"""
        o = page.evaluate(js, {'style': style, 'a': 0, 'b': rr['plan']['bars']})
        y = np.array(o['x'], dtype=np.float64); h = np.abs(hf(y)); ref = float(np.abs(y).max()); span = rr['plan']['bars'] * 16 * o['sd']
        on = sorted({loop * span + s_ * o['sd'] + off for loop in (0, 1) for s_, d_, off in o['ev']})
        starts, ends = [], []
        for loop in (0, 1):
            for s_, d_, off in o['ev']:
                t = loop * span + s_ * o['sd'] + off; te = t + d_ * o['sd'] * 0.95
                starts.append(h[int(t * SR): int((t + 0.02) * SR)].max(initial=0))
                if not any(te - 0.01 < x < te + 0.12 for x in on):          # only note ends with no new note right after
                    ends.append(h[int((te - 0.002) * SR): int((te + 0.08) * SR)].max(initial=0))
        ends = ends or [0.0]
        worst_end = None
        z = y.copy(); z[int(1.0 * SR):] = 0
        clk[style] = {'hf_at_note_starts_db': round(db(float(np.median(starts))) - db(ref), 1), 'hf_at_note_ends_max_db': round(db(float(max(ends))) - db(ref), 1),
                      'control_hard_cut_db': peak_db(hf(z), ref)}
        # Pass if note ends are no brighter than plucks, or (metal's back-to-back 16ths leave no clean gaps) at least
        # 6 dB below what a hard cut produces. The hard cut itself must be caught.
        c_ = clk[style]
        check(c_['hf_at_note_ends_max_db'] <= max(c_['hf_at_note_starts_db'], c_['control_hard_cut_db'] - 6), f'{style} clicks {c_}')
    R['clicks'] = clk

    # C. mix levels on holdout seeds (the trims were set on seeds 42, 1, 2)
    lv = {}
    for style in STYLES:
        for seed in (7, 99):
            m = stem_levels(page, style, seed); lv[f'{style}/{seed}'] = m
            for k, (lo, hi) in TARGETS.items(): check(lo - 0.5 <= m[k] <= hi + 0.5, f'{style}/{seed} {k} {m[k]} outside {lo}..{hi}')
    R['mix_levels_db_vs_drums'] = {'targets': TARGETS, **lv}

    # D. vocal presence and evenness: round 2 (v2 plan, synth) vs round 3 (v3 plan, samples)
    vp = {}
    for style in ['rock', 'metal', 'pop']:
        row = {}
        for tag, gen, eng in (('round2', 2, 'synth'), ('round3', 3, 'samples')):
            _, rr = render3(page, band(style, 90), 7, toBar=1, tail=0.1, gen=gen, engine=eng); c = section_bars(rr['plan'], 'chorus')[0]
            kw = dict(intensity=1, fromBar=c['start'], toBar=c['start'] + 8, tail=0.3, gen=gen, engine=eng)
            v, rv = render3(page, band(style, 90), 7, only=['vox1'], **kw)
            if eng == 'samples':   # the band without the singer, but still ducking as it would when they sing
                o = page.evaluate('''async ({style, gen, a, b}) => { const S = window.__spike;
                  const plan = S.G.regenerate({seed: 7, style, generatorVersion: gen}, {style, chemistry: 0.6, members: S.G.referenceBand(style).members.map((m) => ({...m, skill: 90}))}, {kind: 'studio', id: 'take1'});
                  const {buf} = await S.renderOffline(plan, {intensity: 1, fromBar: a, toBar: b, tail: 0.3, engine: (c) => S.createSampleEngine(c, window.__bank, {mute: ['vocals']})});
                  return Array.from(buf.getChannelData(0)); }''', {'style': style, 'gen': gen, 'a': c['start'], 'b': c['start'] + 8})
                o = np.array(o)
            else:
                o, _ = render3(page, band(style, 90), 7, only=[sid for sid in STEM_IDS.values() if sid != 'vox1'], **kw)
            pres = band_energy_db(v, 1000, 4000) - band_energy_db(o, 1000, 4000)
            ev = [e for s in rv['plan']['stems'] if s['kind'] == 'vocals' for e in s['events'] if c['start'] * 16 <= e['s'] < (c['start'] + 8) * 16 and e.get('d', 1) >= 2]
            lvls = []
            for e in ev:
                a = int(((e['s'] - c['start'] * 16) * rv['plan']['stepDur'] + e.get('off', 0) + 0.06) * SR); seg = v[:, a:a + int(0.06 * SR)]
                if seg.shape[1] > 1000: lvls.append(db(rms(seg)))
            row[tag] = {'vocal_vs_band_1to4k_db': round(pres, 1), 'note_level_p10_p90_db': round(float(np.percentile(lvls, 90) - np.percentile(lvls, 10)), 1), 'notes': len(lvls)}
        vp[style] = row
        check(row['round3']['vocal_vs_band_1to4k_db'] >= -6, f'{style}: vocal buried in the presence band {row}')
        check(row['round3']['note_level_p10_p90_db'] <= 8, f'{style}: vocal notes uneven {row}')
    R['vocal_presence'] = vp

    # E. genre timbre: do metal and pop now sound different? Full-mix chorus, same features both rounds.
    tim = {}
    for tag, gen, eng in (('round2', 2, 'synth'), ('round3', 3, 'samples')):
        feats = {}
        for style in STYLES:
            _, rr = render3(page, band(style, 85), 7, toBar=1, tail=0.1, gen=gen, engine=eng); c = section_bars(rr['plan'], 'chorus')[0]
            g, _ = render3(page, band(style, 85), 7, only=['gtr1'], intensity=1, fromBar=c['start'], toBar=c['start'] + 4, tail=0.2, gen=gen, engine=eng)
            x, _ = render3(page, band(style, 85), 7, intensity=1, fromBar=c['start'], toBar=c['start'] + 4, tail=0.2, gen=gen, engine=eng)
            low = band_energy_db(x, 40, 250) - band_energy_db(x, 250, 4000)
            feats[style] = {'mix_centroid_hz': round(centroid(x)), 'mix_low_vs_mid_db': round(low, 1), 'guitar_centroid_hz': round(centroid(g)),
                            'guitar_flatness': round(flatness(g), 3), 'guitar_above_2k_pct': round(100 * 10 ** ((band_energy_db(g, 2000, 8000) - band_energy_db(g, 40, 8000)) / 10), 1)}
        tim[tag] = feats
    def dist(F, a, b):
        ks = ['guitar_flatness', 'guitar_centroid_hz', 'mix_low_vs_mid_db']; sc = {'guitar_flatness': 0.05, 'guitar_centroid_hz': 300, 'mix_low_vs_mid_db': 3}
        return round(float(np.sqrt(sum(((F[a][k] - F[b][k]) / sc[k]) ** 2 for k in ks))), 2)
    tim['metal_pop_distance'] = {t: dist(tim[t], 'metal', 'pop') for t in ('round2', 'round3')}
    tim['mean_pair_distance'] = {t: round(float(np.mean([dist(tim[t], a, b) for i, a in enumerate(STYLES) for b in STYLES[i + 1:]])), 2) for t in ('round2', 'round3')}
    R['genre_timbre'] = tim
    check(tim['metal_pop_distance']['round3'] > tim['metal_pop_distance']['round2'], 'metal and pop not further apart in timbre')
    check(tim['round3']['metal']['guitar_flatness'] > tim['round3']['pop']['guitar_flatness'], 'metal guitar not more distorted than pop')

    # F. bank: sizes, decode time per format, memory; served from disk to the page
    B = ROOT / 'bank' / 'rm-proc-1'; man = json.loads((B / 'manifest.json').read_text())
    page.route('https://bank.local/**', lambda route: route.fulfill(body=(B / route.request.url.split('bank.local/')[1]).read_bytes()))
    dec = {}
    for fmt in ('opus', 'mp3'):
        dec[fmt] = page.evaluate("""async ({fmt}) => {
          const S = window.__spike, M = S.BANK_MANIFEST, out = [];
          for (let k = 0; k < 3; k++) { const ac = new OfflineAudioContext(2, 44100, k === 2 ? 48000 : 44100);
            const b = await S.loadBank(ac, M, async (f) => (await fetch('https://bank.local/' + M.files[f][fmt].path)).arrayBuffer(), fmt);
            out.push({ms: Math.round(b.ms), bytes: b.bytes, decodedMB: +(b.decodedBytes / 1e6).toFixed(1), sr: ac.sampleRate}); }
          return out; }""", {'fmt': fmt})
    per_style = {}
    for style, mp in man['styles'].items():
        insts = {mp['drums'], mp['bass'], mp['rhythm'], mp['rhythmPm'], mp['keys'], 'voice', 'consonants'}
        fids = set()
        for i in insts:
            I = man['instruments'][i]
            if I['type'] == 'zones': fids |= {z['file'] for z in I['zones']}
            elif I['type'] == 'vowels': fids |= {z['file'] for v in I['vowels'].values() for z in v}
            elif I['type'] == 'kit': fids |= {f for l in I['map'].values() for f in l}
            else: fids |= set(I['map'].values())
        sec = sum(man['files'][f]['seconds'] for f in fids)
        per_style[style] = {'files': len(fids), 'opus_kb': round(sum(man['files'][f]['opus']['bytes'] for f in fids) / 1000), 'decoded_mb_44k': round(sec * 44100 * 4 / 1e6, 1)}
    R['bank'] = {'files': len(man['files']), 'audio_seconds': round(sum(f['seconds'] for f in man['files'].values())),
                 'wav_mb': round(sum(f['wavBytes'] for f in man['files'].values()) / 1e6, 1), 'opus_mb': round(sum(f['opus']['bytes'] for f in man['files'].values()) / 1e6, 2),
                 'mp3_mb': round(sum(f['mp3']['bytes'] for f in man['files'].values()) / 1e6, 2), 'decode_headless_chrome': dec, 'per_style_subset': per_style, 'bankHash': man['bankHash']}

    # G. timing, one variable at a time: kicks only (no toms or snares to confuse the detector), and the
    #    offset between stems (every bus should carry the same compressor look-ahead latency).
    tim = page.evaluate("""async () => { const S = window.__spike;
      const mkplan = () => S.G.generatePlan3({seed: 7, style: 'rock'}, {style: 'rock', members: S.G.referenceBand('rock').members.map((m) => ({...m, skill: 95}))}, {kind: 'live', id: 'g', demand: 0});
      const plan = mkplan(); for (const s of plan.stems) { if (s.kind === 'drums') s.events = s.events.filter((e) => e.drum === 'k' && e.s < 24 * 16 && e.s % 16 === 0); }   // one kick per bar: each decays fully before the next
      const kick = plan.stems.find((s) => s.kind === 'drums').events.map((e) => [e.s, e.off]);
      const r1 = await S.renderOffline(plan, {only: ['drums1'], intensity: 1, toBar: 24, tail: 0.5, engine: (c) => S.createSampleEngine(c, window.__bank)});
      // a bass note and a kick at the same instant, rendered separately: their onsets should match
      const one = (kind, id) => { const p = mkplan(); for (const s of p.stems) s.events = s.kind === kind ? [{...s.events.find((e) => e.s >= 64), s: 68, off: 0}] : []; return S.renderOffline(p, {only: [id], intensity: 1, fromBar: 4, toBar: 6, tail: 0.5, engine: (c) => S.createSampleEngine(c, window.__bank)}); };
      const onset = (buf) => { const d = buf.getChannelData(0); let pk = 0; for (const x of d) pk = Math.max(pk, Math.abs(x)); let i = 0; while (Math.abs(d[i]) < pk * 0.05) i++; return i / buf.sampleRate * 1000; };
      const out = {sd: plan.stepDur, kick, x: Array.from(r1.buf.getChannelData(0))};
      for (const [k, id] of [['drums', 'drums1'], ['bass', 'bass1'], ['rhythm', 'gtr1'], ['vocals', 'vox1']]) out['onset_' + k] = +(onset((await one(k, id)).buf) - 4 * plan.stepDur * 1000).toFixed(2);   // note at step 68 = 4 steps into the render
      return out; }""")
    x = np.abs(np.array(tim['x'])); xs = np.convolve(x, np.ones(44) / 44, 'same'); lags = []
    starts_ = [s_ * tim['sd'] + off for s_, off in tim['kick']]
    for s_, off in tim['kick']:
        t = s_ * tim['sd'] + off; i0 = max(0, int((t - 0.005) * SR)); seg = xs[i0:int((t + 0.04) * SR)]
        if len(seg) < 3 or t < 0.5: continue   # skip the very first hit (compressors settling at render start)
        if seg.max() < 0.05 * xs.max(): continue   # (silent: performance dropped it)
        lags.append(((i0 + int(np.argmax(np.diff(seg)))) / SR - t) * 1000)      # steepest rise
    on = {k: tim['onset_' + k] for k in ('drums', 'bass', 'rhythm', 'vocals')}
    R['timing_sampled'] = {'kicks': len(lags), 'kick_lag_median_ms': round(float(np.median(lags)), 1), 'kick_lag_std_ms': round(float(np.std(lags)), 2),
                           'note_onset_ms_by_stem': on, 'stem_spread_ms': round(max(on.values()) - min(on.values()), 1)}
    R['timing_sampled']['kick_lags_ms'] = [round(x, 1) for x in lags]
    check(np.std(lags) < 2, f"kick timing {R['timing_sampled']}")
    check(max(on['drums'], on['bass'], on['rhythm']) - min(on['drums'], on['bass'], on['rhythm']) < 6, f"stems misaligned {on}")   # vocals excluded: consonants deliberately lead the beat

    # H. live scheduler with the sample engine, CPU throttled
    live_js = """async ({secs, style}) => {
      const S = window.__spike; const ctx = new AudioContext(); await ctx.resume();
      const bk = await S.loadBank(ctx, S.BANK_MANIFEST, async (f) => S.b64(S.BANK_OPUS[f]));
      const p = new S.LivePlayer(ctx, null, (c) => S.createSampleEngine(c, bk)); const plan = S.G.generatePlan3({seed: 3, style}, {style, members: S.G.referenceBand(style).members.map(m => ({...m, skill: 85}))}, {kind:'live', id:'g', demand: 0.5});
      const margins = []; p.onstep = (s, t) => margins.push(t - ctx.currentTime);
      p.start(plan); await new Promise(r => setTimeout(r, secs * 1000)); p.stop();
      const m = margins.slice(8); const nodes = p.engine.stat.nodes; await ctx.close();
      return {bankDecodeMs: Math.round(bk.ms), steps: margins.length, minMarginMs: Math.round(Math.min(...m) * 1000), late: m.filter(v => v < 0).length, nodesPerSec: Math.round(nodes / secs)}; }"""
    cdp = page.context.new_cdp_session(page); live = {}
    for rate in (1, 4, 6):
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': rate}); live[f'cpu_x{rate}'] = page.evaluate(live_js, {'secs': 6, 'style': 'metal'})
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
    R['live_scheduler_sampled_metal'] = live
    check(all(v['late'] == 0 for v in live.values()), 'live scheduler fell behind')
    R['console_errors'] = logs[:10]; check(not logs, 'console errors')
    br.close()

print(json.dumps(R, indent=1, default=float))
(ROOT / 'test' / 'audio3_results.json').write_text(json.dumps(R, indent=1, default=float))
if fails: print('\nAUDIO CHECKS FAILED:', len(fails)); sys.exit(1)
print('\nALL ROUND 3 AUDIO CHECKS PASSED')
