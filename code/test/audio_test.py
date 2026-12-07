"""Round 2 audio checks. Renders plans in headless Chrome (OfflineAudioContext) and measures them.
We cannot LISTEN here: these are objective proxies, not a judgement of taste.
Run after build.py:  python3 test/audio_test.py   (writes test/audio_results.json)
"""
import json, subprocess, sys, tempfile, time, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib import *
from playwright.sync_api import sync_playwright

R = {}
# Level targets in dB relative to the drums (the reference Joe liked). Set before tuning.
# Keys and backing were first set at -10..-5; raised to -8..-4 so their layer entry is a measurable step (see findings E).
TARGETS = {'bass': (-3, 1), 'rhythm': (-4, 0), 'vocals': (-2, 2), 'lead': (-4, 0), 'keys': (-8, -4), 'backing': (-8, -4)}
VOICE_SLACK = 3   # formant voices vary song to song with pitch (findings E); tolerated, flagged
fails = []
def check(cond, msg):
    if not cond: fails.append(msg); print('  FAIL', msg)

def hf(x, fc=6000):
    """High-passed signal. A click (envelope cut, waveform jump) is broadband, so it shows up above 6 kHz
    in stems that otherwise have little there. Filter the WHOLE render, then slice (slicing first adds a false transient)."""
    sos = signal.butter(8, fc, 'high', fs=SR, output='sos'); return signal.sosfilt(sos, mono(x))
def peak_db(a, ref): return round(db(float(np.abs(a).max())) - db(ref), 1)

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    page = br.new_page(); logs = []
    page.on('console', lambda m: m.type == 'error' and logs.append(m.text)); page.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    page.goto(PAGE); page.wait_for_function('window.__spike')

    # A. full song: not silent, no clipping, cost
    x, r = render(page, band('rock', 85), 42)
    R['full_song_rock'] = {'seconds': round(r['seconds'], 1), 'peak': round(float(np.abs(x).max()), 3), 'rms': round(rms(x), 4),
        'clipped_samples': int((np.abs(x) > 0.99).sum()), 'notes': r['stat']['notes'], 'nodes': r['stat']['nodes'],
        'nodes_per_musical_second': round(r['stat']['nodes'] / r['musicalSeconds']), 'offline_render_ms': round(r['renderMs'])}
    check(rms(x) > 0.01 and np.abs(x).max() < 0.99, 'full song level')
    plan = r['plan']; ch = section_bars(plan, 'chorus')[0]; so = section_bars(plan, 'solo')[0]

    # B. mix levels against targets (active level, chorus; lead measured in the solo)
    levels = {}
    for style, seed in [(st, sd) for st in ['punk', 'rock', 'metal', 'pop', 'indie'] for sd in (7, 99)]:   # holdout: trims were set on seed 42
        b = band(style, 85); _, rr = render(page, b, seed, toBar=1, tail=0.1); pl = rr['plan']
        c = section_bars(pl, 'chorus')[0]; s = (section_bars(pl, 'solo') or section_bars(pl, 'chorus'))[0]
        lv = {}
        for kind, sid in STEM_IDS.items():
            sec = s if kind == 'lead' else c
            y, _ = render(page, b, seed, only=[sid], intensity=1, fromBar=sec['start'], toBar=sec['start'] + sec['bars'], tail=0.5)
            lv[kind] = active_rms_db(y)
        levels[f'{style}/{seed}'] = {k: round(v - lv['drums'], 1) for k, v in lv.items() if k != 'drums'}
    R['mix_levels_db_vs_drums'] = {'targets': TARGETS, **levels}
    for name, lv in levels.items():
        for k, (lo, hi) in TARGETS.items():
            slack = VOICE_SLACK if k in ('vocals', 'backing') else 0
            check(lo - slack <= lv[k] <= hi + slack, f'{name} {k} {lv[k]} dB outside {lo}..{hi} (slack {slack})')

    # C. layering: each entry is a measurable step (manual intensity just past each entry)
    steps = [('drums', 0.0), ('bass', 0.18), ('rhythm', 0.33), ('keys', 0.48), ('vocals', 0.60), ('backing', 0.74), ('lead', 0.88)]
    lay, prev, prev_x = [], None, None
    for kind, it in steps:
        sec = so if kind == 'lead' else ch
        if kind == 'lead':   # compare against the previous intensity in the solo section
            prev_x, _ = render(page, band('rock', 85), 42, intensity=0.74, fromBar=sec['start'], toBar=sec['start'] + 8, tail=0.3); prev = active_rms_db(prev_x)
        y, _ = render(page, band('rock', 85), 42, intensity=it, fromBar=sec['start'], toBar=sec['start'] + 8, tail=0.3)
        lvl = active_rms_db(y)
        row = {'adds': kind, 'intensity': it, 'mix_db': round(lvl, 2)}
        if prev_x is not None:
            n = min(len(mono(y)), len(mono(prev_x))); diff = mono(y)[:n] - mono(prev_x)[:n]
            row['step_db'] = round(lvl - prev, 2); row['added_layer_vs_mix_db'] = round(db(rms(diff)) - db(rms(prev_x)), 1)
            check(row['step_db'] >= 0.3 or row['added_layer_vs_mix_db'] >= -10, f'layer {kind} not a measurable step {row}')
        lay.append(row); prev, prev_x = lvl, y
    R['layer_steps'] = lay
    full_vs_drums = lay[5]['mix_db'] - lay[0]['mix_db']
    R['layer_full_minus_drums_db'] = round(full_vs_drums, 1); check(full_vs_drums >= 3, 'full mix not clearly louder than drums alone')

    # D. section-driven layering across the whole song (same render as A)
    secs = []
    for s in plan['sections']:
        a = int(s['start'] * 16 * plan['stepDur'] * SR); b2 = int((s['start'] + s['bars']) * 16 * plan['stepDur'] * SR)
        secs.append({'type': s['type'], 'bars': s['bars'], 'level_db': round(active_rms_db(x[:, a:b2]), 1)})
    R['section_levels_rock'] = secs
    lvl = lambda t: np.mean([s['level_db'] for s in secs if s['type'] == t])
    check(lvl('chorus') - lvl('verse') >= 1.0, f"chorus not louder than verse: {lvl('chorus') - lvl('verse'):.2f} dB")
    check(lvl('verse') - lvl('intro') >= 1.0, 'verse not louder than intro')

    # E. endings and clicks: every style ends by ringing out, never cut off
    ends = {}
    for style in ['punk', 'rock', 'metal', 'pop', 'indie']:
        y, rr = render(page, band(style, 85), 7, tail=3.0)
        pl = rr['plan']; t_end = pl['endStep'] * pl['stepDur']; i_end = int(t_end * SR)
        f = frames_db(y, 50); fs = 20
        ring = active_rms_db(y[:, i_end + int(0.3 * SR): i_end + int(0.6 * SR)], floor_db=-60)
        tail_db = db(rms(y[:, -int(0.2 * SR):]))
        p_, _ = render(page, band(style, 85), 7, only=['bass1', 'keys1'], tail=3.0); h = hf(p_); ref = float(np.abs(mono(p_)).max())
        ends[style] = {'ring_0.3_0.6s_db': round(ring, 1), 'last_200ms_db': round(tail_db, 1),
                       'hf_peak_ending_db': peak_db(h[i_end - SR:], ref), 'hf_peak_rest_of_song_db': peak_db(h[:i_end - SR], ref)}
        check(ring > -35, f'{style}: final chord does not ring'); check(tail_db < -55, f'{style}: still sounding at the end of the file (cut off)')
        check(ends[style]['hf_peak_ending_db'] <= ends[style]['hf_peak_rest_of_song_db'] + 1, f'{style}: click-like transient in the ending')
    R['endings'] = ends
    # clicks: bass is low-passed, so anything above 6 kHz is an artefact. A deliberate hard cut is the control.
    y, rr = render(page, band('rock', 85), 42, only=['bass1'], intensity=1, fromBar=ch['start'], toBar=ch['start'] + 8, loops=2, tail=1.0)
    ref = float(np.abs(mono(y)).max()); h = hf(y); splice = int(8 * 16 * rr['plan']['stepDur'] * SR)
    z = y.copy(); z[:, int(1.0 * SR):] = 0
    cl = {'bass_whole_hf_peak_db': peak_db(h, ref), 'bass_at_loop_splice_hf_peak_db': peak_db(h[splice - 2205: splice + 2205], ref),
          'control_hard_cut_hf_peak_db': peak_db(hf(z), ref)}
    R['clicks_bass_looped_chorus'] = cl
    check(cl['bass_whole_hf_peak_db'] < -45 and cl['bass_at_loop_splice_hf_peak_db'] < -45, f'bass clicks {cl}')
    check(cl['control_hard_cut_hf_peak_db'] > -25, 'click detector failed its control')

    # F. sound options: guitar drive and vocal approaches (proxies only)
    g = {}
    for name, v in [('r1', {'kit': 'r2', 'guitar': 'r1'}), ('crunch', {'kit': 'r2', 'guitar': 'crunch'})]:
        y, _ = render(page, band('rock', 85), 42, only=['gtr1'], intensity=1, fromBar=ch['start'], toBar=ch['start'] + 4, voices=v, tail=0.3)
        f_, p_ = signal.welch(mono(y), SR, nperseg=4096)
        g[name] = {'centroid_hz': round(centroid(y)), 'energy_above_3k_pct': round(float(100 * p_[f_ > 3000].sum() / p_.sum()), 1)}
    R['rhythm_guitar_options'] = g
    vox = {}
    for name, v, use_v1 in [('round1', {'kit': 'r1'}, False), ('A_formant', {'kit': 'r2', 'vocal': 'formant'}, False), ('B_chip', {'kit': 'r2', 'vocal': 'chip'}, False)]:
        y, rr = render(page, band('rock', 95), 42, only=['vox1'], intensity=1, fromBar=ch['start'], toBar=ch['start'] + 8, voices=v, tail=0.3)
        ev = [e for s in rr['plan']['stems'] if s['kind'] == 'vocals' for e in s['events'] if ch['start'] * 16 <= e['s'] < (ch['start'] + 8) * 16]
        # Does timbre follow the syllable? Ratio of 1.5-2.6 kHz energy (F2 region of 'i') to 250-900 Hz, per note.
        by_vowel = {}
        for e in ev:
            a = int(((e['s'] - ch['start'] * 16) * rr['plan']['stepDur'] + e.get('off', 0) + 0.05) * SR); seg = mono(y[:, a: a + int(0.08 * SR)])
            if len(seg) < 2000 or e.get('d', 1) < 2: continue
            f_, p_ = signal.welch(seg, SR, nperseg=1024)
            ratio = 10 * np.log10(p_[(f_ > 1500) & (f_ < 2600)].sum() / p_[(f_ > 250) & (f_ < 900)].sum())
            by_vowel.setdefault(e.get('syl', 0), []).append(ratio)
        f10 = frames_db(y, 10); gaps = 0; run = 0
        for v_ in f10:
            if v_ < f10.max() - 35: run += 1
            else:
                if run >= 5: gaps += 1
                run = 0
        vm = {k: round(float(np.mean(v)), 1) for k, v in sorted(by_vowel.items())}
        vox[name] = {'brightness_db_by_vowel_aeiou': vm, 'i_minus_ou_db': round(vm.get(2, 0) - np.mean([vm[k] for k in (3, 4) if k in vm]), 1), 'gaps_over_50ms': gaps, 'notes': len(ev)}
    R['vocal_options'] = vox
    check(vox['A_formant']['i_minus_ou_db'] > 6 and abs(vox['round1']['i_minus_ou_db']) < vox['A_formant']['i_minus_ou_db'] / 2, f"formant voice timbre does not follow the syllable {vox}")

    # G. timing: renderer places kicks where the plan says; skill changes looseness
    def kick_check(skill):
        b = band('rock', skill); y, rr = render(page, b, 7, ctx={'kind': 'live', 'id': 'g', 'demand': 0}, only=['drums1'], intensity=1, toBar=16, tail=0.5)
        pl = rr['plan']; sd = pl['stepDur']; y = mono(y)
        toms = [o['s'] for s in pl['stems'] if s['kind'] == 'drums' for o in s['events'] if o['drum'] in ('t1', 't2')]   # toms are low too and ring on
        ev = [e for s in pl['stems'] if s['kind'] == 'drums' for e in s['events'] if e['drum'] == 'k' and 0 < e['s'] < 16 * 16 and not any(0 <= e['s'] - t <= 4 for t in toms)]
        sos = signal.butter(4, 120, 'low', fs=SR, output='sos'); lo = signal.sosfilt(sos, y)
        env = np.abs(signal.hilbert(lo)); env = np.convolve(env, np.ones(40) / 40, 'same'); dets = []
        for e in ev:
            t = e['s'] * sd + e['off']; i0 = int(max(0, t - 0.02) * SR); i1 = int((t + 0.06) * SR)
            seg = env[i0:i1]; hit = np.nonzero(seg > 0.25 * seg.max())[0]
            if len(hit): dets.append(((i0 + hit[0]) / SR, t, e['s'] * sd))
        d = np.array(dets); bias = float(np.median(d[:, 0] - d[:, 1])) * 1000
        resid = (d[:, 0] - d[:, 1]) * 1000 - bias; sloppy = (d[:, 0] - d[:, 2]) * 1000 - bias
        return {'kicks_found': len(d), 'of': len(ev), 'render_vs_plan_std_ms': round(float(resid.std()), 2), 'deviation_from_grid_rms_ms': round(float(np.sqrt(np.mean(sloppy ** 2))), 2)}
    hi, lo_ = kick_check(95), kick_check(15)
    R['kick_timing'] = {'skill95': hi, 'skill15': lo_}
    check(hi['render_vs_plan_std_ms'] < 3 and lo_['render_vs_plan_std_ms'] < 3, f'renderer timing {R["kick_timing"]}'); check(lo_['deviation_from_grid_rms_ms'] > hi['deviation_from_grid_rms_ms'] * 1.5, 'skill timing')

    # H. live scheduler on a full-structure song, normal and CPU-throttled
    live_js = """async ({band, seed, secs}) => {
      const S = window.__spike; const ctx = new AudioContext(); await ctx.resume();
      const p = new S.LivePlayer(ctx); const plan = S.G.generatePlan({seed, style: band.style}, band, {kind:'live', id:'g', demand: 0.6});
      const margins = []; p.onstep = (s, t) => margins.push(t - ctx.currentTime);
      p.start(plan); await new Promise(r => setTimeout(r, secs * 1000)); p.stop();
      const m = margins.slice(8); const nodes = p.engine.stat.nodes; await ctx.close();
      return {steps: margins.length, minMarginMs: Math.round(Math.min(...m) * 1000), late: m.filter(v => v < 0).length, nodesPerSec: Math.round(nodes / secs)};
    }"""
    cdp = page.context.new_cdp_session(page); live = {}
    for rate in (1, 4, 6):
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': rate})
        live[f'cpu_x{rate}'] = page.evaluate(live_js, {'band': band('metal', 85), 'seed': 3, 'secs': 6})
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
    R['live_scheduler_metal'] = live
    check(all(v['late'] == 0 for v in live.values()), 'live scheduler fell behind')

    # I. rendered-audio storage sizes for one full song (for the persistence comparison)
    import wave
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'song.wav'; pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
        with wave.open(str(w), 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
        sizes = {'seconds': round(x.shape[1] / SR, 1), 'wav_bytes': w.stat().st_size}
        for name, args in [('opus_64k', ['-c:a', 'libopus', '-b:a', '64k']), ('opus_32k', ['-c:a', 'libopus', '-b:a', '32k']), ('mp3_128k', ['-c:a', 'libmp3lame', '-b:a', '128k'])]:
            out = pathlib.Path(td) / (name + ('.ogg' if 'opus' in name else '.mp3'))
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), *args, str(out)], check=True); sizes[name + '_bytes'] = out.stat().st_size
    R['rendered_audio_sizes'] = sizes

    R['console_errors'] = logs[:10]
    check(not logs, 'console errors')
    br.close()

print(json.dumps(R, indent=1))
(ROOT / 'test' / 'audio_results.json').write_text(json.dumps(R, indent=1))
if fails: print('\nAUDIO CHECKS FAILED:', len(fails)); sys.exit(1)
print('\nALL AUDIO CHECKS PASSED')
