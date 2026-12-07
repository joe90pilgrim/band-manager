"""Build the stand-in sample bank "rm-proc" (procedural, original, no third-party audio).

Why: this session cannot download sample packs, so the bank is built offline from physical
models (plucked strings, struck piano, glottal-pulse voice, synthesised drums). It exercises
the same pipeline a real CC0/MIT pack would use: one-shot files, zones, round robins, a
manifest with hashes, Opus and MP3 encodes, and a version. Swap in real samples later by
writing a manifest of the same shape.

Usage: python3 tools/build_bank.py   (writes bank/rm-proc-1/: wav, opus, mp3, manifest.json)
Deterministic: fixed seeds; same machine, same bytes.
"""
import hashlib, json, pathlib, subprocess, sys, wave
import numpy as np
from scipy import signal

BANK_ID, BANK_VERSION, SR = 'rm-proc', 1, 44100
OUT = pathlib.Path(__file__).resolve().parents[1] / 'bank' / f'{BANK_ID}-{BANK_VERSION}'
rng = np.random.default_rng(20261206)
files, instruments = {}, {}

def mtof(m): return 440.0 * 2 ** ((m - 69) / 12)
def fade(x, a=0.002, r=0.02):
    n = len(x); ai, ri = int(a * SR), int(r * SR)
    env = np.ones(n); env[:ai] = np.linspace(0, 1, ai) if ai else 1; env[-ri:] *= np.linspace(1, 0, ri); return x * env
def norm(x, peak=0.89): return x / (np.abs(x).max() + 1e-12) * peak
def save(fid, x, kind):
    x = fade(norm(x)); files[fid] = {'pcm': x.astype(np.float32), 'kind': kind}; return fid

# ---- plucked strings (Karplus-Strong, fractional delay, vectorised per period) ----------
def ks(f0, dur, damp=0.996, bright=0.6, pick=0.18, seed=0, mute=False):
    r = np.random.default_rng(seed)
    n = int(dur * SR); D = SR / f0 - 0.5; Di = int(D); fr = D - Di
    exc = r.uniform(-1, 1, Di + 2)
    exc = signal.lfilter([bright], [1, -(1 - bright)], exc)                       # softer pick = darker
    sh = max(1, int(pick * Di)); exc[sh:] -= exc[:-sh] * 0.9                         # pick position comb
    y = np.zeros(n + Di + 2); y[:Di + 2] = exc
    loss = damp if not mute else 0.93
    start = Di + 2
    while start < len(y):
        end = min(len(y), start + Di - 1)
        idx = np.arange(start, end)
        a = y[idx - Di] * (1 - fr) + y[idx - Di - 1] * fr
        b = y[idx - Di - 1] * (1 - fr) + y[idx - Di - 2] * fr
        y[idx] = loss * 0.5 * (a + b)
        start = end
    y = y[Di + 2:][:n]
    if mute: y = signal.lfilter(*signal.butter(2, 1200 / (SR / 2)), y) * np.exp(-np.arange(n) / (0.09 * SR))
    return y

def guitar_body(x):   # small body/pickup colour
    b, a = signal.iirpeak(2400 / (SR / 2), 1.2); x = x + 0.35 * signal.lfilter(b, a, x)
    b, a = signal.iirpeak(180 / (SR / 2), 1.0); return x + 0.25 * signal.lfilter(b, a, x)

def zones(prefix, lo, hi, step, make, kind):
    zs = []
    for root in range(lo, hi + 1, step):
        fid = save(f'{prefix}_{root}', make(root), kind)
        zs.append({'root': root, 'lo': root - step // 2, 'hi': root + (step - step // 2) - 1, 'file': fid})
    zs[0]['lo'] = 0; zs[-1]['hi'] = 127
    return zs

# guitar DI (the renderer adds the per-style amp), sustained and palm-muted
instruments['gtr'] = {'type': 'zones', 'zones': zones('gtr', 38, 86, 4, lambda m: guitar_body(ks(mtof(m), 2.6, 0.9975, 0.55, seed=m)), 'tonal')}
instruments['gtr_pm'] = {'type': 'zones', 'zones': zones('gtrpm', 38, 62, 4, lambda m: guitar_body(ks(mtof(m), 0.35, 0.99, 0.5, seed=1000 + m, mute=True)), 'tonal')}
# bass DI: rounder, longer, with a little fundamental reinforcement
def bass(m):
    x = ks(mtof(m), 2.6, 0.9985, 0.35, pick=0.25, seed=2000 + m)
    t = np.arange(len(x)) / SR; x += 0.25 * np.sin(2 * np.pi * mtof(m) * t) * np.exp(-t / 1.2) * np.abs(x).max()
    return x
instruments['bass'] = {'type': 'zones', 'zones': zones('bass', 26, 54, 4, bass, 'tonal')}

# ---- keys ------------------------------------------------------------------------------
def piano(m, dur=3.6):
    f0 = mtof(m); t = np.arange(int(dur * SR)) / SR; B = 0.00035; x = np.zeros_like(t)
    for k in range(1, 14):
        fk = k * f0 * np.sqrt(1 + B * k * k)
        if fk > 12000: break
        amp = (1 / k ** 1.1) * (1 if k % 7 else 0.3)
        d1, d2 = 0.25 + 0.6 / k, 2.5 * (300 / max(f0, 80)) ** 0.4 / (1 + 0.15 * k)
        env = 0.6 * np.exp(-t / d1) + 0.4 * np.exp(-t / d2)
        for det in (-0.7, 0, 0.8):                                            # three strings, slight beating
            x += amp * env * np.sin(2 * np.pi * fk * 2 ** (det / 1200) * t + rng.uniform(0, 6.28))
    ham = signal.lfilter(*signal.butter(2, min(0.99, 3000 / (SR / 2))), rng.normal(0, 1, len(t))) * np.exp(-t / 0.01) * 0.6
    return x + ham * np.abs(x).max()
instruments['piano'] = {'type': 'zones', 'zones': zones('piano', 48, 84, 4, piano, 'tonal')}
def organ(m, dur=4.6):
    f0 = mtof(m); t = np.arange(int(dur * SR)) / SR; x = np.zeros_like(t)
    for h, a in ((1, 1), (2, 0.7), (3, 0.5), (4, 0.35), (6, 0.2), (8, 0.15)):
        if h * f0 < 12000: x += a * np.sin(2 * np.pi * h * f0 * t)
    x *= 1 + 0.08 * np.sin(2 * np.pi * 5.8 * t)                               # rotary-ish wobble
    click = rng.normal(0, 1, len(t)) * np.exp(-t / 0.004) * 0.3
    return x + click
instruments['organ'] = {'type': 'zones', 'zones': zones('organ', 48, 80, 6, organ, 'tonal')}
def pad(m, dur=4.6):
    f0 = mtof(m); t = np.arange(int(dur * SR)) / SR; x = np.zeros_like(t)
    for det in (-12, -5, 0, 6, 11):
        f = f0 * 2 ** (det / 1200)
        for k in range(1, 30):
            if k * f > 9000: break
            x += (1 / k) * np.sin(2 * np.pi * k * f * t + rng.uniform(0, 6.28))
    x = signal.lfilter(*signal.butter(2, 1800 / (SR / 2)), x)
    return x * np.minimum(1, t / 0.35)
instruments['pad'] = {'type': 'zones', 'zones': zones('pad', 48, 80, 6, pad, 'tonal')}

# ---- voice: glottal pulses through formant resonators, with jitter, shimmer and breath -----
TENOR = {  # vowel: (freqs, dB amps, bandwidths)   a e i o u
    'a': ([650, 1080, 2650, 2900, 3250], [0, -6, -7, -8, -22], [80, 90, 120, 130, 140]),
    'e': ([400, 1700, 2600, 3200, 3580], [0, -14, -12, -14, -20], [70, 80, 100, 120, 120]),
    'i': ([290, 1870, 2800, 3250, 3540], [0, -15, -18, -20, -30], [40, 90, 100, 120, 120]),
    'o': ([400, 800, 2600, 2800, 3000], [0, -10, -12, -12, -26], [40, 80, 100, 120, 120]),
    'u': ([350, 600, 2700, 2900, 3300], [0, -20, -17, -14, -26], [40, 60, 100, 120, 120]),
}
def glottal(f0, dur, seed):
    r = np.random.default_rng(seed); n = int(dur * SR); out = np.zeros(n); pos = 0.0
    while pos < n:
        T = SR / (f0 * (1 + r.normal(0, 0.004)))                                  # jitter
        Ti = int(T); amp = 1 + r.normal(0, 0.03)                                  # shimmer
        k = np.arange(Ti); op = int(0.6 * Ti)
        pulse = np.where(k < op, 0.5 * (1 - np.cos(np.pi * k / op)), np.cos(np.pi * (k - op) / (2 * (Ti - op))))
        seg = np.diff(np.concatenate([[0], pulse])) * amp                         # flow derivative
        i = int(pos); m = min(Ti, n - i)
        if m <= 0: break
        out[i:i + m] += seg[:m]; pos += T
    breath = signal.lfilter(*signal.butter(2, [1200 / (SR / 2), 6000 / (SR / 2)], 'band'), r.normal(0, 1, n)) * 0.04
    return out + breath
def voice(m, vowel, dur=2.4):
    f0 = mtof(m); src = glottal(f0, dur, seed=hash((m, vowel)) % 100000 if False else m * 7 + 'aeiou'.index(vowel))
    fs, amps, bws = TENOR[vowel]; x = np.zeros_like(src)
    for f, a, bw in zip(fs, amps, bws):
        r = np.exp(-np.pi * bw / SR); th = 2 * np.pi * f / SR
        x += 10 ** (a / 20) * signal.lfilter([1 - r], [1, -2 * r * np.cos(th), r * r], src)
    t = np.arange(len(x)) / SR
    x *= np.minimum(1, t / 0.05) * (1 + 0.02 * np.sin(2 * np.pi * 0.7 * t))      # soft onset, slow drift; vibrato is live
    return x
vow = {}
for v in 'aeiou':
    vow[v] = zones(f'vox_{v}', 50, 80, 3, lambda m, v=v: voice(m, v), 'voice')
instruments['voice'] = {'type': 'vowels', 'vowels': vow}
def consonant(kind):
    t = np.arange(int(0.08 * SR)) / SR
    if kind == 'h': return signal.lfilter(*signal.butter(2, [900 / (SR / 2), 5000 / (SR / 2)], 'band'), rng.normal(0, 1, len(t))) * np.exp(-t / 0.03)
    if kind == 'n':  # nasal murmur
        src = glottal(150, 0.08, 99); b, a = signal.iirpeak(250 / (SR / 2), 2); return signal.lfilter(b, a, src) * np.minimum(1, t / 0.01)
instruments['consonants'] = {'type': 'oneshots', 'map': {k: save(f'cons_{k}', consonant(k), 'voice') for k in 'hn'}}

# ---- drums -------------------------------------------------------------------------------
def env(t, d): return np.exp(-t / d)
def kick(f_hi, f_lo, decay, click, seed):
    r = np.random.default_rng(seed); t = np.arange(int(0.7 * SR)) / SR
    f = f_lo + (f_hi - f_lo) * np.exp(-t / 0.03); ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * env(t, decay) + 0.3 * np.sin(2 * ph) * env(t, decay * 0.3)
    cl = signal.lfilter(*signal.butter(2, [2500 / (SR / 2), 6000 / (SR / 2)], 'band'), r.normal(0, 1, len(t))) * env(t, 0.004) * click
    return body + cl
def snare(tone, wires, decay, seed, crack=0.5):
    r = np.random.default_rng(seed); t = np.arange(int(0.6 * SR)) / SR
    b = sum(a * np.sin(2 * np.pi * f * t) * env(t, d) for f, a, d in ((tone, 1, 0.06), (tone * 1.84, 0.5, 0.04)))
    w = signal.lfilter(*signal.butter(2, [1800 / (SR / 2), 9000 / (SR / 2)], 'band'), r.normal(0, 1, len(t))) * env(t, decay) * wires
    c = r.normal(0, 1, len(t)) * env(t, 0.003) * crack
    return b + w + c
def clap(seed):
    r = np.random.default_rng(seed); t = np.arange(int(0.5 * SR)) / SR; x = np.zeros_like(t)
    for k, d in enumerate((0, 0.011, 0.022)):
        i = int(d * SR); x[i:] += r.normal(0, 1, len(t) - i) * env(t[:len(t) - i], 0.008 if k < 2 else 0.12)
    return signal.lfilter(*signal.butter(2, [900 / (SR / 2), 7000 / (SR / 2)], 'band'), x)
def metallic(decay, hp, dur, seed, bell=0.0):
    r = np.random.default_rng(seed); t = np.arange(int(dur * SR)) / SR
    x = sum(signal.square(2 * np.pi * f * t + r.uniform(0, 6)) for f in (205.3, 304.4, 369.6, 522.7, 540, 800))
    x = x + 0.6 * r.normal(0, 1, len(t))
    x = signal.lfilter(*signal.butter(4, hp / (SR / 2), 'high'), x) * env(t, decay)
    if bell: x += bell * sum(np.sin(2 * np.pi * f * t) * env(t, decay * 0.8) for f in (3150, 4370, 5300))
    return x
def tom(f0, seed):
    r = np.random.default_rng(seed); t = np.arange(int(0.8 * SR)) / SR
    f = f0 * (1 + 0.4 * np.exp(-t / 0.04)); return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(t, 0.28) + r.normal(0, 1, len(t)) * env(t, 0.01) * 0.2
def rr(prefix, n, make): return [save(f'{prefix}_{i}', make(i), 'drum') for i in range(n)]
shared = {
    'h': rr('hat', 3, lambda i: metallic(0.045, 7000, 0.3, 300 + i)),
    'o': rr('hatopen', 2, lambda i: metallic(0.35, 6500, 1.0, 310 + i)),
    'r': rr('ride', 2, lambda i: metallic(1.2, 3000, 2.2, 320 + i, bell=0.4) * 0.6),
    'c': rr('crash', 2, lambda i: metallic(1.4, 2500, 2.6, 330 + i)),
    't1': rr('tomhi', 1, lambda i: tom(190, 340)), 't2': rr('tomlo', 1, lambda i: tom(120, 341)),
}
instruments['kit_rock'] = {'type': 'kit', 'map': {**shared, 'k': rr('kick_rock', 3, lambda i: kick(130, 52, 0.28, 0.5, 400 + i)), 's': rr('snare_rock', 3, lambda i: snare(190, 0.8, 0.16, 410 + i))}}
instruments['kit_metal'] = {'type': 'kit', 'map': {**shared, 'k': rr('kick_metal', 3, lambda i: kick(160, 58, 0.16, 1.6, 420 + i)), 's': rr('snare_metal', 3, lambda i: snare(230, 1.0, 0.12, 430 + i, crack=1.2))}}
instruments['kit_pop'] = {'type': 'kit', 'map': {**shared, 'k': rr('kick_pop', 2, lambda i: kick(110, 45, 0.5, 0.3, 440 + i)), 's': rr('clap_pop', 3, lambda i: clap(450 + i) + 0.4 * snare(200, 0.5, 0.1, 455 + i)[:int(0.5 * SR)])}}

# ---- which instrument and tone each style uses (the renderer reads this) ------------------
STYLE_MAP = {
    'metal': {'drums': 'kit_metal', 'bass': 'bass', 'rhythm': 'gtr', 'rhythmPm': 'gtr_pm', 'lead': 'gtr', 'keys': 'pad', 'amp': 'hiGain', 'bassAmp': 'grind'},
    'punk': {'drums': 'kit_rock', 'bass': 'bass', 'rhythm': 'gtr', 'rhythmPm': 'gtr_pm', 'lead': 'gtr', 'keys': 'organ', 'amp': 'fuzz', 'bassAmp': 'grind'},
    'rock': {'drums': 'kit_rock', 'bass': 'bass', 'rhythm': 'gtr', 'rhythmPm': 'gtr_pm', 'lead': 'gtr', 'keys': 'organ', 'amp': 'crunch', 'bassAmp': 'warm'},
    'pop': {'drums': 'kit_pop', 'bass': 'bass', 'rhythm': 'gtr', 'rhythmPm': 'gtr_pm', 'lead': 'gtr', 'keys': 'piano', 'amp': 'clean', 'bassAmp': 'warm'},
    'indie': {'drums': 'kit_rock', 'bass': 'bass', 'rhythm': 'gtr', 'rhythmPm': 'gtr_pm', 'lead': 'gtr', 'keys': 'piano', 'amp': 'jangle', 'bassAmp': 'warm'},
}

def main():
    for sub in ('wav', 'opus', 'mp3'): (OUT / sub).mkdir(parents=True, exist_ok=True)
    manifest = {'bankId': BANK_ID, 'version': BANK_VERSION, 'sampleRate': SR, 'license': 'Original, generated for this project (no third-party audio). Use freely.',
                'formats': ['opus', 'mp3'], 'files': {}, 'instruments': instruments, 'styles': STYLE_MAP}
    for fid, f in sorted(files.items()):
        pcm = (np.clip(f['pcm'], -1, 1) * 32767).astype('<i2'); w = OUT / 'wav' / f'{fid}.wav'
        with wave.open(str(w), 'wb') as h: h.setnchannels(1); h.setsampwidth(2); h.setframerate(SR); h.writeframes(pcm.tobytes())
        br = '40k' if f['kind'] == 'drum' else '48k'
        enc = {'opus': ['-c:a', 'libopus', '-b:a', br, '-ac', '1'], 'mp3': ['-c:a', 'libmp3lame', '-b:a', '96k', '-ac', '1']}
        x = np.abs(f['pcm'][:int(0.3 * SR)]); onset = int(np.argmax(x >= 0.25 * x.max())) / SR if x.max() > 0 else 0
        # onset: when the sound reaches 25% of its early peak. The renderer starts the sample this much early,
        # so soft attacks (plucked strings, voices) land on the beat like a drum hit does.
        entry = {'seconds': round(len(pcm) / SR, 3), 'wavBytes': w.stat().st_size, 'onset': round(onset, 4)}
        for fmt, args in enc.items():
            out = OUT / fmt / f'{fid}.{"ogg" if fmt == "opus" else "mp3"}'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), *args, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', str(out)], check=True)   # bitexact: no random Ogg serials, so builds are reproducible
            entry[fmt] = {'path': f'{fmt}/{out.name}', 'bytes': out.stat().st_size, 'sha256': hashlib.sha256(out.read_bytes()).hexdigest()}
        manifest['files'][fid] = entry
    core = json.dumps({'files': {k: {**{f: v[f]['sha256'] for f in ('opus', 'mp3')}, 'onset': v['onset']} for k, v in manifest['files'].items()}, 'instruments': instruments, 'styles': STYLE_MAP}, sort_keys=True)
    manifest['bankHash'] = hashlib.sha256(core.encode()).hexdigest()
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=1))
    tot = lambda k: sum(v[k]['bytes'] if isinstance(v[k], dict) else v[k] for v in manifest['files'].values())
    print(f"{len(files)} files, {sum(v['seconds'] for v in manifest['files'].values()):.0f} s of audio; wav {tot('wavBytes')/1e6:.1f} MB, opus {tot('opus')/1e6:.2f} MB, mp3 {tot('mp3')/1e6:.2f} MB; bankHash {manifest['bankHash'][:12]}")

if __name__ == '__main__':
    main()
