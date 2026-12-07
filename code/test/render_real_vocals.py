"""Listening test: the round 3 band with the real drum loop AND real vocal parts.

    python3 test/render_real_vocals.py      (after export_mixer_stems.py; uses Joe's mixer levels)

Takes Joe's mix (round4/mixer, joe-levels-*.json), removes round 3's synth singer and backing
vocals, and builds parts from the three Freesound vocal files in assets/loops/:

- karolist "rock vocal": 5 sung phrases, cut out and placed one per 2 bars in verses and
  choruses (choruses repeat the two longest phrases as a hook). Pitch-shifted into each song's
  key with formants kept, so the voice doesn't chipmunk. Not time-stretched: phrases stay as sung.
- f-r-a-g-i-l-e "vocal chops": cut at each syllable, then re-sequenced on the beat as a chopped
  hook (pop lead; quiet backing in indie choruses).
- liquid_tribal "gibberish vocal loop" (1 bar at 118 BPM): stretched to tempo as a rhythmic
  backing in indie choruses.

Writes round4/listening/r3-with-loop-drums/<n>c_<style>_real_drums_real_vocals.mp3.
"""
import json, subprocess, sys, tempfile, wave, pathlib
import numpy as np
from scipy import signal
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from make_r3_loopdrums import limit, SR

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOOPS = ROOT / 'code' / 'assets' / 'loops'
MIX = ROOT / 'round4' / 'mixer'; OUT = ROOT / 'round4' / 'listening' / 'r3-with-loop-drums'
ROCKV = LOOPS / '378695__karolist__rock-vocal.wav'
CHOPS = LOOPS / '478625__f-r-a-g-i-l-e__vocal-chops-dry-female.m4a'
GIB = LOOPS / '649429__liquid_tribal__gibberish-vocal-loop-118.wav'

# Per song: lead source and semitone shift into the song's key (measured: rock vocal centres on Ab major,
# chops on Bb major / G minor, gibberish on B). Song keys from the round 3 plans.
PLAN = {
    'metal': {'lead': ('rock', +2), 'why': 'D phrygian shares Bb major notes; Ab major +2 = Bb major'},
    'punk':  {'lead': ('rock', -1), 'why': 'G major'},
    'rock':  {'lead': ('rock', +1), 'why': 'A mixolydian; Ab +1 = A'},
    'indie': {'lead': ('rock', -1), 'backing': [('chops', -3), ('gib', 0)], 'why': 'G major; chops Bb -3 = G; gibberish centres on B, the 3rd of G'},
    'pop':   {'lead': ('chops', +2), 'why': 'C major; chops Bb major +2 = C major'},
}
NUM = {'metal': 1, 'punk': 2, 'rock': 3, 'indie': 4, 'pop': 5}

def load(path, af=None):
    cmd = ['ffmpeg', '-v', 'error', '-i', str(path)] + (['-af', af] if af else []) + ['-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).T.copy()

def rb(semis=0, tempo=1.0):
    return f"rubberband=tempo={tempo:.6f}:pitch={2 ** (semis / 12):.6f}:formant=preserved:pitchq=quality,highpass=f=110,acompressor=threshold=-20dB:ratio=3:attack=5:release=90:makeup=2"

def segments(x, gap=0.08, minlen=0.12, rel=0.08):
    m = np.abs(x).mean(0); hop = int(SR * 0.005)
    e = np.sqrt(np.convolve(m ** 2, np.ones(hop * 4) / (hop * 4), 'same'))[::hop]; on = e > e.max() * rel
    out, i, g = [], 0, int(gap / 0.005)
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and on[j:j + g].any(): j += 1
            if (j - i) * 0.005 >= minlen: out.append((i * hop, min(x.shape[1], j * hop + int(0.06 * SR))))
            i = j
        else: i += 1
    return out

def phrases(x):
    """Rock vocal: join syllables closer than 0.35 s into sung phrases."""
    segs = segments(x); out = []
    for a, b in segs:
        if out and a - out[-1][1] < 0.35 * SR: out[-1] = (out[-1][0], b)
        else: out.append((a, b))
    return [fade(x[:, a:b]) for a, b in out]

def chops(x):
    """Cut the chop file at each syllable onset (spectral flux peaks)."""
    m = x.mean(0); hop = 256; n = 1024
    fr = np.lib.stride_tricks.sliding_window_view(m, n)[::hop] * np.hanning(n)
    S = np.log1p(30 * np.abs(np.fft.rfft(fr, axis=1))); fl = np.maximum(0, np.diff(S, axis=0)).sum(1)
    pk, _ = signal.find_peaks(fl, height=np.percentile(fl, 85), distance=int(0.12 * SR / hop))
    on = (pk + 1) * hop
    cuts = [fade(x[:, a:min(b, a + int(0.45 * SR))]) for a, b in zip(on, list(on[1:]) + [x.shape[1]]) if b - a > 0.08 * SR]
    # keep the strongest, most tonal-ish ones
    cuts.sort(key=lambda c: -np.sqrt(np.mean(c ** 2)))
    uniq = []   # the file repeats some chops: keep one of each
    for c in cuts:
        if not any(abs(c.shape[1] - u.shape[1]) < 0.01 * SR and np.corrcoef(c.mean(0)[:2000], u.mean(0)[:2000])[0, 1] > 0.9 for u in uniq if min(c.shape[1], u.shape[1]) >= 2000): uniq.append(c)
    return uniq[:8]

def fade(c, ms=8):
    c = c.copy(); n = min(int(ms / 1000 * SR), c.shape[1] // 3)
    if n > 0: r = np.linspace(0, 1, n); c[:, :n] *= r; c[:, -n:] *= r[::-1]
    return c

def first_onset(c):
    m = np.abs(c).mean(0); return int(np.argmax(m > 0.15 * m.max()))

def room(x, seconds=1.3, mix=0.18, pre=0.02):
    n = int(seconds * SR); rng = np.random.default_rng(7)
    ir = rng.standard_normal((2, n)) * np.exp(-np.arange(n) / (n / 5)); ir[:, :int(pre * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
    wet = np.stack([signal.fftconvolve(x[c], ir[c])[:x.shape[1]] for c in range(2)])
    return x + mix * wet * (np.sqrt(np.mean(x ** 2)) / max(np.sqrt(np.mean(wet ** 2)), 1e-9))

def place(track, clip, t):
    a = int(round(t * SR)) - first_onset(clip)
    if a < 0: clip, a = clip[:, -a:], 0
    k = min(clip.shape[1], track.shape[1] - a)
    if k > 0: track[:, a:a + k] += clip[:, :k]

def save(x, path):
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'
        with wave.open(str(w), 'wb') as h: h.setnchannels(2); h.setsampwidth(2); h.setframerate(SR); h.writeframes((np.clip(x.T, -1, 1) * 32767).astype('<i2').tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '160k', str(path)], check=True)

rms = lambda x: float(np.sqrt(np.mean(x ** 2)))
def active_rms(x):
    m = np.abs(x).mean(0); n = int(0.05 * SR); k = len(m) // n
    f = np.sqrt((m[:k * n].reshape(k, n) ** 2).mean(1)); f = f[f > f.max() * 0.1]
    return float(np.sqrt(np.mean(f ** 2))) if len(f) else 1e-9

levels = json.loads(sorted(MIX.glob('joe-levels-*.json'))[-1].read_text())
idx = {s['style']: s for s in json.loads((MIX / 'stems.json').read_text())}
report = {}
vox_stems = {}
for style, plan in PLAN.items():
    s = idx[style]; lv = levels[style]; bpm = s['bpm']; bar = 240 / bpm; beat = bar / 4
    tracks = {st['id']: load(MIX / st['file']) for st in s['stems']}
    n = min(t.shape[1] for t in tracks.values())
    band = sum(tracks[k][:, :n] * 10 ** (lv.get(k, 0) / 20) for k in ('loop', 'bass1', 'gtr1', 'keys1', 'gtr2') if k in tracks)
    synth = tracks['vox1'][:, :n]
    lead = np.zeros_like(band); back = np.zeros_like(band)
    src, semis = plan['lead']
    secs = s['sections']
    sung = [x for x in secs if x['type'] in ('verse', 'chorus')]
    if src == 'rock':
        ph = phrases(load(ROCKV, rb(semis)))
        hook = sorted(range(len(ph)), key=lambda i: -ph[i].shape[1])[:2]   # two longest phrases = chorus hook
        vi = 0
        for sec in sung:
            for blk in range(0, sec['bars'], 2):
                t = sec['start'] + blk * bar
                if sec['type'] == 'chorus': c = ph[hook[(blk // 2) % 2]]
                else: c = ph[vi % len(ph)]; vi += 1
                place(lead, c, t + (beat * 0.5 if sec['type'] == 'verse' else 0))   # verses come in on the "and" of 1
        lead = room(lead, mix=0.22)
    else:   # chopped hook: a one-bar rhythm of chops, varied every other bar
        cs = chops(load(CHOPS, rb(semis)))
        pat_a = [(0, 0), (1.5, 1), (2, 2), (3, 3), (3.5, 1)]
        pat_b = [(0, 4), (0.5, 4), (1.5, 5), (2.5, 2), (3, 6)]
        for sec in sung:
            for b in range(sec['bars']):
                if sec['type'] == 'verse' and b % 2: continue     # sparser in verses
                for pos, ci in (pat_a if b % 2 == 0 else pat_b):
                    place(lead, fade(cs[ci % len(cs)][:, :int(beat * 0.95 * SR)]), sec['start'] + b * bar + pos * beat)
        lead = room(lead, mix=0.25)
    for bsrc, bsemis in plan.get('backing', []):
        if bsrc == 'chops':
            cs = chops(load(CHOPS, rb(bsemis)))
            for sec in [x for x in secs if x['type'] == 'chorus']:
                for b in range(0, sec['bars'], 2):
                    for pos, ci in [(1, 0), (2.5, 1), (3, 2)]:
                        place(back, fade(cs[ci % len(cs)][:, :int(beat * 0.9 * SR)]), sec['start'] + b * bar + pos * beat)
        if bsrc == 'gib':
            g = load(GIB, rb(bsemis, tempo=bpm / 118)); g = fade(g[:, :int(bar * SR)], 5)
            for sec in [x for x in secs if x['type'] == 'chorus']:
                for b in range(1, sec['bars'], 2): place(back, g, sec['start'] + b * bar)
        back = room(back, mix=0.35)
    # levels: at fader 0 the real lead sits exactly where round 3's singer stem sits; backing 9 dB under it
    base = active_rms(synth)
    lead *= base / active_rms(lead)
    if np.abs(back).max() > 0: back *= base * 10 ** (-9 / 20) / active_rms(back)
    # stems for the mixer page (same timeline and scale as its other stems)
    full_len = tracks['vox1'].shape[1]
    for tid, y in (('rvox', lead), ('rback', back)):
        if np.abs(y).max() > 0:
            yy = np.zeros((2, full_len)); yy[:, :y.shape[1]] = y
            with tempfile.TemporaryDirectory() as td:
                w = pathlib.Path(td) / 'a.wav'
                with wave.open(str(w), 'wb') as h: h.setnchannels(2); h.setsampwidth(2); h.setframerate(SR); h.writeframes((np.clip(yy.T, -1, 1) * 32767).astype('<i2').tobytes())
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '96k', str(MIX / 'stems' / f'{style}-{tid}.mp3')], check=True)
            vox_stems.setdefault(style, []).append({'id': tid, 'name': 'Real vocal' if tid == 'rvox' else 'Real backing', 'file': f'stems/{style}-{tid}.mp3', 'peak': round(float(np.abs(yy).max()), 3)})
    # Joe's mix: the real vocal faders if he has set them, else round 3's singer fader
    g_lead = lv.get('rvox', lv.get('vox1', 0)); g_back = lv.get('rback', g_lead)
    lead = lead * 10 ** (g_lead / 20); back = back * 10 ** (g_back / 20)
    mix = band + lead + back
    b_file = sorted(OUT.glob(f'{NUM[style]}b_*.mp3'))[0]
    ref = load(b_file)[:, :n]
    mix *= 0.7 * 10 ** (3 / 20) / np.abs(mix).max(); mix = limit(mix, 0.7)
    mix *= rms(ref) / rms(mix)                      # same loudness as the "b" file
    mix = limit(mix, 0.7)
    out = OUT / f'{NUM[style]}c_{style}_real_drums_real_vocals.mp3'; save(mix, out)
    report[style] = {'lead': src, 'shiftSemitones': semis, 'backing': plan.get('backing', []), 'why': plan['why']}
    print(out.name, report[style], flush=True)
(OUT / 'vocals.json').write_text(json.dumps(report, indent=1))
# add the real vocal stems to the mixer's song list (fader starts at Joe's singer level)
st_all = json.loads((MIX / 'stems.json').read_text())
for song in st_all:
    song['stems'] = [x for x in song['stems'] if x['id'] not in ('rvox', 'rback')]
    for v in vox_stems.get(song['style'], []):
        song['stems'].append({'id': v['id'], 'name': v['name'], 'file': v['file'], 'defaultDb': levels[song['style']].get('vox1', 0)})
(MIX / 'stems.json').write_text(json.dumps(st_all))
print(json.dumps(vox_stems))
