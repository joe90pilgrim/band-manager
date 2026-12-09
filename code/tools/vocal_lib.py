"""Shared helpers for the vocal bank (m3): loading, cutting, the pitch tracker and the key finder.

Used by tools/build_vocalbank.py and test/vocalbank_test.py. Lifted from test/render_real_vocals.py
(rb, segments, phrases, chops, fade); that script stays as the listening-test history.
"""
import pathlib, subprocess
import numpy as np
from scipy import signal

SR = 44100
NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
PITCH_CLASS = {n: i for i, n in enumerate(NOTES)} | {'Db': 1, 'D#': 3, 'Gb': 6, 'G#': 8, 'A#': 10}


def load(path, af=None):
    """Decode any file to stereo float at 44.1 kHz, optionally through an ffmpeg filter chain."""
    cmd = ['ffmpeg', '-v', 'error', '-i', str(path)] + (['-af', af] if af else []) + ['-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).T.copy()


def rb(semis=0, tempo=1.0):
    """Pitch shift with formants kept (Rubber Band), then high-pass and light compression. Same chain as the prototype."""
    return f"rubberband=tempo={tempo:.6f}:pitch={2 ** (semis / 12):.6f}:formant=preserved:pitchq=quality,highpass=f=110,acompressor=threshold=-20dB:ratio=3:attack=5:release=90:makeup=2"


def fade(c, ms=8):
    c = c.copy(); n = min(int(ms / 1000 * SR), c.shape[1] // 3)
    if n > 0: r = np.linspace(0, 1, n); c[:, :n] *= r; c[:, -n:] *= r[::-1]
    return c


def rms_db(x):
    return 20 * np.log10(max(float(np.sqrt(np.mean(x ** 2))), 1e-9))


def active_rms(x):
    """RMS of the parts that are sounding (50 ms frames above 10% of the loudest). Same as the prototype's."""
    m = np.abs(x).mean(0); n = int(0.05 * SR); k = len(m) // n
    f = np.sqrt((m[:k * n].reshape(k, n) ** 2).mean(1)); f = f[f > f.max() * 0.1]
    return float(np.sqrt(np.mean(f ** 2))) if len(f) else 1e-9


# ---- finding cut points (used by --detect only; the build reads the recorded points) -----------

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


def phrase_cuts(x, join=0.35, gap=0.08, minlen=0.12, rel=0.08):
    """Syllables joined across gaps shorter than `join` seconds into sung phrases. Returns (start, end) in samples."""
    out = []
    for a, b in segments(x, gap, minlen, rel):
        if out and a - out[-1][1] < join * SR: out[-1] = (out[-1][0], b)
        else: out.append((a, b))
    return out


def chop_cuts(x, max_len=0.45, min_len=0.08, pct=85):
    """Cut at each syllable onset (spectral flux peaks). Strongest first; a chop that repeats an earlier one is dropped."""
    m = x.mean(0); hop = 256; n = 1024
    fr = np.lib.stride_tricks.sliding_window_view(m, n)[::hop] * np.hanning(n)
    S = np.log1p(30 * np.abs(np.fft.rfft(fr, axis=1))); fl = np.maximum(0, np.diff(S, axis=0)).sum(1)
    pk, _ = signal.find_peaks(fl, height=np.percentile(fl, pct), distance=int(0.12 * SR / hop))
    on = (pk + 1) * hop
    cuts = [(a, min(b, a + int(max_len * SR))) for a, b in zip(on, list(on[1:]) + [x.shape[1]]) if b - a > min_len * SR]
    clips = {c: fade(x[:, c[0]:c[1]]) for c in cuts}
    cuts.sort(key=lambda c: -np.sqrt(np.mean(clips[c] ** 2)))
    uniq = []
    for c in cuts:
        a = clips[c]
        if not any(abs(a.shape[1] - clips[u].shape[1]) < 0.01 * SR and np.corrcoef(a.mean(0)[:2000], clips[u].mean(0)[:2000])[0, 1] > 0.9
                   for u in uniq if min(a.shape[1], clips[u].shape[1]) >= 2000): uniq.append(c)
    return uniq


def dips(x, rel=0.02, min_gap=0.06):
    """Quiet gaps in a line with no silence: places below `rel` of the line's loudness, for cutting at breaths."""
    return phrase_cuts(x, join=0.0, gap=min_gap, minlen=0.3, rel=rel)


# ---- pitch tracking and key finding -------------------------------------------------------------

def f0_track(x, fmin=70.0, fmax=900.0, hop=441, win=2048, thresh=0.15):
    """Pitch of every 10 ms frame as a MIDI number (YIN), NaN where the frame is quiet or not clearly pitched. Returns (midi, weight)."""
    m = x.mean(0) if x.ndim == 2 else x
    tmin, tmax = int(SR / fmax), int(SR / fmin)
    n = (len(m) - win) // hop + 1
    if n <= 0: return np.zeros(0), np.zeros(0)
    fr = np.lib.stride_tricks.sliding_window_view(m, win)[::hop][:n].astype(np.float64)
    gate = np.sqrt((fr ** 2).mean(1))
    # difference function through the FFT: d(t) = e0 + e_t - 2 r(t)
    F = np.fft.rfft(fr, 2 * win, axis=1); r = np.fft.irfft(F * np.conj(F), axis=1)[:, :tmax + 1]
    cs = np.concatenate([np.zeros((n, 1)), np.cumsum(fr ** 2, axis=1)], axis=1)
    d = np.zeros((n, tmax + 1))
    for t in range(1, tmax + 1):
        d[:, t] = cs[:, win - t] + (cs[:, win] - cs[:, t]) - 2 * r[:, t]
    cm = d[:, 1:] * np.arange(1, tmax + 1) / np.maximum(np.cumsum(d[:, 1:], axis=1), 1e-12)   # index i = tau i+1
    midi, wt = np.full(n, np.nan), gate.copy()
    for i in range(n):
        if gate[i] < gate.max() * 0.05: continue
        c = cm[i, tmin - 1:tmax]
        below = np.where(c < thresh)[0]
        if len(below) == 0: continue
        k = below[0]
        while k + 1 < len(c) and c[k + 1] < c[k]: k += 1      # walk to the bottom of that dip
        t = k + tmin
        if 0 < k < len(c) - 1:                                  # parabolic refinement
            a, b, g = c[k - 1], c[k], c[k + 1]; den = a - 2 * b + g
            if den != 0: t = t + 0.5 * (a - g) / den
        midi[i] = 69 + 12 * np.log2(SR / t / 440.0)
    return midi, wt


def f0_midi(x, **kw):
    """Pitch of each voiced frame as a MIDI number. Returns (midi, weight) for the frames that are clearly pitched."""
    midi, wt = f0_track(x, **kw); ok = ~np.isnan(midi)
    return midi[ok], wt[ok]


def shift_between(x0, x1, min_frames=8):
    """How far x1's pitch sits from x0's, in semitones: the median of the frame-by-frame difference over frames pitched in both.
    The two must line up in time (a pitch-shifted copy does). None if too few frames are pitched in both."""
    a, _ = f0_track(x0); b, _ = f0_track(x1); n = min(len(a), len(b)); d = (b[:n] - a[:n]); d = d[~np.isnan(d)]
    return (float(np.median(d)), len(d)) if len(d) >= min_frames else (None, len(d))


def pitch_centre(x):
    """The middle of where the voice sings, in semitones (median of the pitched frames). None if nothing is pitched."""
    midi, _ = f0_midi(x)
    return float(np.median(midi)) if len(midi) >= 5 else None


_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def find_key(x):
    """Key centre by correlating the sung pitch classes with major and minor profiles (Krumhansl).
    Returns dict(keyCentre, tonality, margin, tuningCents, alternatives)."""
    midi, wt = f0_midi(x)
    if len(midi) < 20: return None
    # tuning: how far the voice sits from the piano grid, as an average angle so +49 and -49 cents do not cancel wrongly
    ang = 2 * np.pi * (midi - np.round(midi)); cents = float(np.degrees(np.arctan2((wt * np.sin(ang)).sum(), (wt * np.cos(ang)).sum())) / 360 * 100)
    pc = np.round(midi - cents / 100).astype(int) % 12
    hist = np.bincount(pc, weights=wt, minlength=12); hist = hist / hist.sum()
    scores = []
    for tonic in range(12):
        for name, prof in (('major', _MAJOR), ('minor', _MINOR)):
            p = np.roll(prof, tonic); scores.append((float(np.corrcoef(hist, p)[0, 1]), NOTES[tonic], name))
    scores.sort(reverse=True)
    return {'keyCentre': scores[0][1], 'tonality': scores[0][2], 'margin': round(scores[0][0] - scores[1][0], 3), 'score': round(scores[0][0], 3),
            'tuningCents': round(cents, 1), 'alternatives': [(n, t, round(s, 3)) for s, n, t in scores[1:4]],
            'histogram': {NOTES[i]: round(float(hist[i]), 3) for i in range(12) if hist[i] > 0.03}}


def breath_cuts(x, parts=4, min_phrase=3.0, edge=2.0, win=0.02):
    """For a line with no silences: cut at the deepest dips in loudness, at least `min_phrase` seconds from each other and
    `edge` seconds from the ends, until there are `parts` phrases. Returns (start, end) in samples."""
    m = np.abs(x).mean(0); n = int(win * SR); k = len(m) // n
    e = np.convolve(np.sqrt((m[:k * n].reshape(k, n) ** 2).mean(1)), np.ones(3) / 3, 'same'); db = 20 * np.log10(e / e.max() + 1e-9)
    cand = sorted((float(db[i]), i * win) for i in range(3, k - 3) if db[i] == db[i - 3:i + 4].min())
    total = x.shape[1] / SR; picked = []
    for _, t in cand:
        if len(picked) >= parts - 1: break
        if edge <= t <= total - edge and all(abs(t - p) >= min_phrase for p in picked): picked.append(t)
    cuts = [0.0] + sorted(picked) + [total]
    return [(round(a * SR), round(b * SR)) for a, b in zip(cuts, cuts[1:])]
