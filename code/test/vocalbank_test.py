"""Tests for the vocal phrase bank (m3).

    python3 test/vocalbank_test.py              # bank files and index, licences, pitch shifts, mix against the old listening files
    python3 test/vocalbank_test.py --rebuild    # also rebuild the bank into a temp folder and prove every byte is the same

Needs the built bank (python3 tools/build_vocalbank.py), ffmpeg with librubberband, numpy and scipy.
The mix check also needs spikes/round4 (the mixer stems and the "c" listening files); without it that one test is skipped and says so.
It renders each song twice, from the bank and the prototype's way (test/render_real_vocals.py: whole file shifted, cuts found in it), and compares them.
It also reports both against the existing "c" files. Those files were made from inputs this repo no longer has the exact state of: the prototype itself
is 0.3 to 0.5 dB off them overall, so the bank is held to the prototype render, not to the files.
"""
import hashlib, json, pathlib, re, subprocess, sys, tempfile
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / 'tools'))
from vocal_lib import SR, load, rb, fade, active_rms, phrase_cuts, chop_cuts, pitch_centre, f0_midi, shift_between  # noqa: E402
import build_vocalbank as B  # noqa: E402
from scipy import signal  # noqa: E402

BANK = ROOT / 'bank' / 'rm-vocals-1'
SPIKES = ROOT.parent / 'spikes' / 'round4'
MIX, LISTEN = SPIKES / 'mixer', SPIKES / 'listening' / 'r3-with-loop-drums'
results, TESTS = {}, []


def t(name):
    def deco(fn): TESTS.append((name, fn)); return fn
    return deco


def run_all():
    npass = nfail = nskip = 0
    for name, fn in TESTS:
        try:
            r = fn()
            if r == 'skip': nskip += 1; print(f'  skip {name}'); continue
            if r is not None: results[name] = r
            print(f'  ok   {name}'); npass += 1
        except Exception as e:  # noqa: BLE001
            print(f'  FAIL {name}\n       ' + str(e).replace('\n', '\n       ')); nfail += 1
    print(f'\n{npass} passed, {nfail} failed, {nskip} skipped')
    for k, v in results.items(): print(k, json.dumps(v))
    return 1 if nfail else 0


def bank():
    return json.loads((BANK / 'bank.json').read_text())


sha = lambda p: hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
decode = lambda item, shift, fmt='opus': load(BANK / item['files'][str(shift)][fmt]['path'])


# ---- A. the bank is what its record says -----------------------------------------------------------------------

@t('manifest section validates and every bank file matches its hash')
def _():
    m = B.read_manifest(); B.validate(m); b = bank(); n = 0
    for it in b['items']:
        for s, f in it['files'].items():
            for fmt in ('opus', 'mp3'):
                assert sha(BANK / f[fmt]['path']) == f[fmt]['sha256'], f"{it['id']} {s} {fmt}"; n += 1
    listed = {f[fmt]['path'] for it in b['items'] for f in it['files'].values() for fmt in ('opus', 'mp3')}
    on_disk = {f'{sub}/{p.name}' for sub in ('opus', 'mp3') for p in (BANK / sub).iterdir()}
    assert listed == on_disk, f'files and record differ: {sorted(listed ^ on_disk)[:5]}'
    return {'ref': b['ref'], 'items': len(b['items']), 'files': n}


@t('every item has the shifts -3 to +3, and a voice, kind and key')
def _():
    b = bank(); voices = {v['voice']: v for v in b['voices']}
    for it in b['items']:
        assert it['shifts'] == b['shifts'] == list(range(-3, 4)), it['id']
        assert it['voice'] in voices and it['kind'] in B.KINDS
        assert it['durationSeconds'] > 0 and (it['durationBeats'] is None) == (voices[it['voice']]['bpm'] is None), it['id']
        assert it['samples'] > 0
    for v in voices.values(): assert v['keyCentre'] in B.PITCH_CLASS and v['tonality'] in B.TONALITY
    assert {v['voice'] for v in b['voices']} == {it['voice'] for it in b['items']}


@t('the generator index (src/gen/v5/vocalIndex5.mts) describes the built bank')
def _():
    b = bank(); src = (ROOT / 'src' / 'gen' / 'v5' / 'vocalIndex5.mts').read_text()
    assert b['ref'] in src and f"DEFAULT_VOCAL_BANK = {json.dumps(b['ref'])}" in src, 'index names another bank'
    ids = re.findall(r'"id": "([^"]+)"', src)
    assert ids == [it['id'] for it in b['items']], 'index items differ from the bank'
    assert 'Math.' not in src


@t('the bank stays under 6 MB of Opus, and reports what a song holds decoded')
def _():
    b = bank(); tot = b['totals']
    assert tot['opusBytes'] < B.MAX_OPUS_BYTES, f"opus is {tot['opusBytes']} bytes"
    assert tot['opusBytes'] == sum(f['opus']['bytes'] for it in b['items'] for f in it['files'].values())
    return {'opusMB': round(tot['opusBytes'] / 1e6, 2), 'mp3MB': round(tot['mp3Bytes'] / 1e6, 2),
            'decodedMBPerVoiceOneShift': {k: round(v['decodedBytesOneShift'] / 1e6, 2) for k, v in tot['perVoice'].items()}}


@t('every voice traces to a shippable manifest entry (CC0 or CC-BY, never a Looperman file)')
def _():
    m = B.read_manifest(); by = {L['id']: L for L in m['loops']}
    for v in bank()['voices']:
        e = by[v['source']]
        assert e['role'] == 'vocal' and e['shipSafe'] and e['source']['licence'] in B.SHIP_LICENCES and e['licenceCheckedOn'], v['voice']
        assert not e['file'].startswith('looperman'), v['voice']


@t('the bank hash is frozen (a released bank is never rebuilt differently)')
def _():
    b = bank(); f = HERE / 'golden' / 'vocalbank-rm-vocals-1.json'
    if not f.exists(): f.write_text(json.dumps({'ref': b['ref'], 'bankHash': b['bankHash']}))
    assert json.loads(f.read_text())['bankHash'] == b['bankHash'], 'the bank differs from its frozen hash: bump the bank version instead'


# ---- B. pitch shifts really move the pitch ---------------------------------------------------------------------

@t("each voice's most pitched item moves by the intended number of semitones at every shift (+/-0.5)")
def _():
    # The pitch of a frame is found with YIN. The move is the median, over every frame that is pitched both before and after,
    # of how far its pitch went. (The median pitch of a whole item is no good for gliding or busy material: one note change
    # or octave slip moves it by more than the shift we are testing for.)
    b = bank(); out = {}; worst = 0.0
    for v in b['voices']:
        its = [it for it in b['items'] if it['voice'] == v['voice']]
        frames = {it['id']: len(f0_midi(decode(it, 0))[0]) for it in its}
        pick = max(frames, key=frames.get); assert frames[pick] >= 8, f"{v['voice']}: no item has a measurable pitch"
        it = next(i for i in its if i['id'] == pick); x0 = decode(it, 0); moves = {}
        for s in b['shifts']:
            mv, n = shift_between(x0, decode(it, s)); assert mv is not None, f"{pick} at {s:+d}: too little pitched sound to measure"
            moves[s] = round(mv, 2); err = abs(mv - s); worst = max(worst, err)
            assert err <= 0.5, f"{pick}: {s:+d} semitones measured as {mv:+.2f} over {n} frames"
        out[pick] = moves
    out['worstError'] = round(worst, 2)
    return out


# ---- C. a rebuild is bit-identical -----------------------------------------------------------------------------

@t('rebuilding from the manifest gives every file and the hash again (--rebuild)')
def _():
    if '--rebuild' not in sys.argv: return 'skip'
    with tempfile.TemporaryDirectory() as td:
        subprocess.run([sys.executable, str(ROOT / 'tools' / 'build_vocalbank.py'), '--out', td], check=True, capture_output=True)
        a, c = BANK, pathlib.Path(td)
        names = sorted(p.relative_to(a).as_posix() for p in a.rglob('*') if p.is_file())
        assert names == sorted(p.relative_to(c).as_posix() for p in c.rglob('*') if p.is_file()), 'different files'
        diff = [n for n in names if sha(a / n) != sha(c / n)]
        assert not diff, f'{len(diff)} files differ, first {diff[:3]}'
        return {'files': len(names), 'bankHash': bank()['bankHash'][:12]}


# ---- D. the old listening mixes, re-rendered from the bank ---------------------------------------------------------

# Per song: lead source and semitone shift into the song's key, same plan as test/render_real_vocals.py
PLAN = {
    'metal': {'lead': ('rock', +2)}, 'punk': {'lead': ('rock', -1)}, 'rock': {'lead': ('rock', +1)},
    'indie': {'lead': ('rock', -1), 'backing': [('chops', -3), ('gib', 0)]}, 'pop': {'lead': ('chops', +2)},
}
NUM = {'metal': 1, 'punk': 2, 'rock': 3, 'indie': 4, 'pop': 5}


def limit(x, ceil, release=0.06):
    """Look-ahead peak limiter (2 ms), as in make_r3_loopdrums.py."""
    from scipy.ndimage import maximum_filter1d
    look = int(0.002 * SR); pk = maximum_filter1d(np.abs(x).max(0), 2 * look + 1)
    g = np.minimum(1.0, ceil / np.maximum(pk, 1e-9)); a = np.exp(-1 / (release * SR))
    red = 1 - g; out = np.empty_like(red); acc = 0.0
    for i in range(len(red)): acc = max(red[i], acc * a); out[i] = acc
    return x * (1 - out)


def first_onset(c):
    m = np.abs(c).mean(0); return int(np.argmax(m > 0.15 * m.max()))


def room(x, seconds=1.3, mix=0.18, pre=0.02):
    n = int(seconds * SR); rng = np.random.default_rng(7)
    ir = rng.standard_normal((2, n)) * np.exp(-np.arange(n) / (n / 5)); ir[:, :int(pre * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
    wet = np.stack([signal.fftconvolve(x[c], ir[c])[:x.shape[1]] for c in range(2)])
    return x + mix * wet * (np.sqrt(np.mean(x ** 2)) / max(np.sqrt(np.mean(wet ** 2)), 1e-9))


def place(track, clip, tt):
    a = int(round(tt * SR)) - first_onset(clip)
    if a < 0: clip, a = clip[:, -a:], 0
    k = min(clip.shape[1], track.shape[1] - a)
    if k > 0: track[:, a:a + k] += clip[:, :k]


rms = lambda x: float(np.sqrt(np.mean(x ** 2)))


class FromBank:
    """The vocal parts as the engine will get them: the bank's items at the shift the plan names. Only the gibberish loop is time-stretched."""
    def __init__(self): self.b = bank(); self.cache = {}

    def items(self, voice, shift):
        key = (voice, shift)
        if key not in self.cache:
            its = [it for it in self.b['items'] if it['voice'] == voice]
            self.cache[key] = [(it, decode(it, shift)) for it in its]
        return self.cache[key]

    def phrases(self, semis): return [x for _, x in self.items('male-rock-1', semis)]
    def chops(self, semis): return [x for _, x in self.items('female-chops-1', semis)]

    def gib(self, semis, bpm):
        it, x = self.items('loop-gibberish-1', semis)[0]
        x = x[:, it['pad']:x.shape[1] - it['pad']]
        with tempfile.TemporaryDirectory() as td:
            raw = pathlib.Path(td) / 'in.f32'; raw.write_bytes(np.ascontiguousarray(x.T).astype('<f4').tobytes())
            cmd = ['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', str(raw), '-af',
                   f"rubberband=tempo={bpm / 118:.6f}:pitch=1:formant=preserved:pitchq=quality", '-ar', str(SR), '-f', 'f32le', '-']
            return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).T.copy()


class Live:
    """The prototype's own way: render the whole source file at the shift, then find the cuts in it. For diagnosis only."""
    def __init__(self):
        loops = ROOT / 'assets' / 'loops'
        self.rock = next(loops.glob('378695*')); self.chop = next(loops.glob('478625*')); self.g = next(loops.glob('649429*'))

    def phrases(self, semis):
        x = load(self.rock, rb(semis)); return [fade(x[:, a:b]) for a, b in phrase_cuts(x)]

    def chops(self, semis):
        x = load(self.chop, rb(semis)); return [fade(x[:, a:b]) for a, b in chop_cuts(x)[:8]]

    def gib(self, semis, bpm): return load(self.g, rb(semis, tempo=bpm / 118))


def render(style, src, stems, lv):
    s = next(x for x in stems if x['style'] == style); bpm = s['bpm']; bar = 240 / bpm; beat = bar / 4
    tracks = {st['id']: load(MIX / st['file']) for st in s['stems']}
    n = min(tr.shape[1] for tr in tracks.values())
    band = sum(tracks[k][:, :n] * 10 ** (lv.get(k, 0) / 20) for k in ('loop', 'bass1', 'gtr1', 'keys1', 'gtr2') if k in tracks)
    synth = tracks['vox1'][:, :n]; plan = PLAN[style]
    lead = np.zeros_like(band); back = np.zeros_like(band); secs = s['sections']
    sung = [x for x in secs if x['type'] in ('verse', 'chorus')]
    kind, semis = plan['lead']
    if kind == 'rock':
        ph = src.phrases(semis); hook = sorted(range(len(ph)), key=lambda i: -ph[i].shape[1])[:2]; vi = 0
        for sec in sung:
            for blk in range(0, sec['bars'], 2):
                tt = sec['start'] + blk * bar
                if sec['type'] == 'chorus': c = ph[hook[(blk // 2) % 2]]
                else: c = ph[vi % len(ph)]; vi += 1
                place(lead, c, tt + (beat * 0.5 if sec['type'] == 'verse' else 0))
        lead = room(lead, mix=0.22)
    else:
        cs = src.chops(semis)
        pat_a = [(0, 0), (1.5, 1), (2, 2), (3, 3), (3.5, 1)]; pat_b = [(0, 4), (0.5, 4), (1.5, 5), (2.5, 2), (3, 6)]
        for sec in sung:
            for b in range(sec['bars']):
                if sec['type'] == 'verse' and b % 2: continue
                for pos, ci in (pat_a if b % 2 == 0 else pat_b):
                    place(lead, fade(cs[ci % len(cs)][:, :int(beat * 0.95 * SR)]), sec['start'] + b * bar + pos * beat)
        lead = room(lead, mix=0.25)
    for bsrc, bsemis in plan.get('backing', []):
        if bsrc == 'chops':
            cs = src.chops(bsemis)
            for sec in [x for x in secs if x['type'] == 'chorus']:
                for b in range(0, sec['bars'], 2):
                    for pos, ci in [(1, 0), (2.5, 1), (3, 2)]: place(back, fade(cs[ci % len(cs)][:, :int(beat * 0.9 * SR)]), sec['start'] + b * bar + pos * beat)
        if bsrc == 'gib':
            g = src.gib(bsemis, bpm); g = fade(g[:, :int(bar * SR)], 5)
            for sec in [x for x in secs if x['type'] == 'chorus']:
                for b in range(1, sec['bars'], 2): place(back, g, sec['start'] + b * bar)
        back = room(back, mix=0.35)
    base = active_rms(synth); lead *= base / active_rms(lead)
    if np.abs(back).max() > 0: back *= base * 10 ** (-9 / 20) / active_rms(back)
    g_lead = lv.get('rvox', lv.get('vox1', 0)); g_back = lv.get('rback', g_lead)
    mix = band + lead * 10 ** (g_lead / 20) + back * 10 ** (g_back / 20)
    ref = load(next(LISTEN.glob(f'{NUM[style]}b_*.mp3')))[:, :n]
    mix *= 0.7 * 10 ** (3 / 20) / np.abs(mix).max(); mix = limit(mix, 0.7)
    mix *= rms(ref) / rms(mix); return limit(mix, 0.7)


def levels_db(x, win=1.0):
    m = x.mean(0); n = int(win * SR); k = len(m) // n
    return 20 * np.log10(np.sqrt((m[:k * n].reshape(k, n) ** 2).mean(1)) + 1e-9)


def diff(x, y):
    """Overall level difference and the median second-by-second difference, in dB (x against y)."""
    n = min(x.shape[1], y.shape[1]); per = levels_db(x[:, :n]) - levels_db(y[:, :n])
    return {'overallDb': round(float(20 * np.log10(rms(x[:, :n]) / rms(y[:, :n]))), 2), 'medianSecondDb': round(float(np.median(np.abs(per))), 2), 'worstSecondDb': round(float(np.abs(per).max()), 2)}


@t('the five "c" mixes re-rendered from the bank are within 0.5 dB of the prototype render (overall, and median second by second)')
def _():
    if not (MIX / 'stems.json').exists() or not LISTEN.exists(): print('       (spikes/round4 mixer and listening files not found)'); return 'skip'
    stems = json.loads((MIX / 'stems.json').read_text()); lv = json.loads(sorted(MIX.glob('joe-levels-*.json'))[-1].read_text())
    bank_src, live_src = FromBank(), Live(); out = {}; bad = []
    for style in PLAN:
        from_bank = render(style, bank_src, stems, lv); from_proto = render(style, live_src, stems, lv)
        old = load(next(LISTEN.glob(f'{NUM[style]}c_*.mp3')))
        out[style] = {'bankVsPrototype': diff(from_bank, from_proto), 'bankVsFile': diff(from_bank, old), 'prototypeVsFile': diff(from_proto, old)}
        d = out[style]['bankVsPrototype']
        if abs(d['overallDb']) > 0.5 or d['medianSecondDb'] > 0.5: bad.append(f"{style}: overall {d['overallDb']:+.2f} dB, median second {d['medianSecondDb']:.2f} dB")
    assert not bad, '; '.join(bad)
    return out


if __name__ == '__main__':
    sys.exit(run_all())
