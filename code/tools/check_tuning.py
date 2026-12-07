"""Tuning check for the bank: measured harmonic frequency vs the zone root, in cents."""
import wave, json, sys, pathlib
import numpy as np
B = pathlib.Path(__file__).resolve().parents[1] / 'bank' / 'rm-proc-1'
m = json.load(open(B / 'manifest.json'))
def measure(x, want, sr=44100):
    """Find the strongest of the first 4 harmonics within +-80 cents of where it should be,
    refine the peak, divide by the harmonic number. Tests tuning, not pitch detection
    (blind detectors made octave errors on these formant-heavy and plucked sounds)."""
    n = 65536; x = x[:n]; x = np.pad(x, (0, n - len(x))) * np.hanning(n)
    S = np.abs(np.fft.rfft(x)); df = sr / n; best = None
    for k in (1, 2, 3, 4):
        f = want * k; lo, hi = int(f * 2 ** (-80 / 1200) / df), int(f * 2 ** (80 / 1200) / df) + 1
        if hi >= len(S) - 1: continue
        i = lo + int(np.argmax(S[lo:hi]))
        if best is None or S[i] > best[0]:
            a, b, g = np.log(S[i - 1] + 1e-9), np.log(S[i] + 1e-9), np.log(S[i + 1] + 1e-9)
            best = (S[i], (i + 0.5 * (a - g) / (a - 2 * b + g)) * df / k)
    return best[1]
def load(fid):
    w = wave.open(str(B / 'wav' / f'{fid}.wav')); return np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(float)
rows = []
for fam, zs in [('gtr', m['instruments']['gtr']['zones']), ('bass', m['instruments']['bass']['zones']), ('piano', m['instruments']['piano']['zones']),
                ('organ', m['instruments']['organ']['zones'])] + [(f'vox_{v}', m['instruments']['voice']['vowels'][v]) for v in 'aeiou']:
    for z in zs:
        x = load(z['file'])[int(0.2 * 44100):]
        want = 440 * 2 ** ((z['root'] - 69) / 12); f = measure(x, want); rows.append((fam, z['root'], round(1200 * np.log2(f / want), 1)))
worst = sorted(rows, key=lambda r: -abs(r[2]))
print(json.dumps({'zones': len(rows), 'worst_cents': worst[:5], 'over_20_cents': [r for r in rows if abs(r[2]) > 20]}))
