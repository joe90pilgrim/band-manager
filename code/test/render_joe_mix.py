"""Re-render the 'b' listening files from the mixer stems at Joe's fader levels (round4/mixer/joe-levels-*.json)."""
import json, subprocess, sys, pathlib, tempfile, wave
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from make_r3_loopdrums import limit, SR
ROOT = pathlib.Path(__file__).resolve().parents[2]
MIX = ROOT / 'round4' / 'mixer'; OUT = ROOT / 'round4' / 'listening' / 'r3-with-loop-drums'
levels = json.loads(sorted(MIX.glob('joe-levels-*.json'))[-1].read_text())
idx = {s['style']: s for s in json.loads((MIX / 'stems.json').read_text())}
def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy()
num = {'metal': 1, 'punk': 2, 'rock': 3, 'indie': 4, 'pop': 5}
report = {}
for style, lv in levels.items():
    s = idx[style]; tracks = {st['id']: load(MIX / st['file']) for st in s['stems'] if st['id'] != 'drums1'}
    n = min(t.shape[1] for t in tracks.values())
    mix = sum(tracks[k][:, :n] * 10 ** (lv.get(k, 0) / 20) for k in tracks)
    a = load(sorted(OUT.glob(f'{num[style]}a_*.mp3'))[0])[:, :n]
    rms = lambda x: float(np.sqrt(np.mean(x ** 2)))
    pre_peak = 20 * np.log10(np.abs(mix).max())
    # gentle: at most 3 dB of limiting, so the drums keep their punch (round 3's own mix is far more squashed)
    mix *= 0.7 * 10 ** (3 / 20) / np.abs(mix).max()
    over = 3.0
    mix = limit(mix, 0.7)
    louder = 20 * np.log10(rms(mix) / rms(a))
    f = OUT / f'{num[style]}b_{style}_real_drum_loop.mp3'
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'
        with wave.open(str(w), 'wb') as h: h.setnchannels(2); h.setsampwidth(2); h.setframerate(SR); h.writeframes((np.clip(mix.T, -1, 1) * 32767).astype('<i2').tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '160k', str(f)], check=True)
    # fair A/B: bring the round 3 version down to the same loudness (louder always sounds better)
    fa = sorted(OUT.glob(f'{num[style]}a_*.mp3'))[0]
    a_full = load(fa) * (rms(mix) / rms(a))
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'
        with wave.open(str(w), 'wb') as h: h.setnchannels(2); h.setsampwidth(2); h.setframerate(SR); h.writeframes((np.clip(a_full.T, -1, 1) * 32767).astype('<i2').tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '160k', str(fa)], check=True)
    report[style] = {'limiterDb': over, 'vsRound3LoudnessDb': round(float(louder), 1)}
    print(f.name, report[style])
