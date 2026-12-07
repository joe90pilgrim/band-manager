"""Round 3 A/B listening set (MP3 for phones). One variable changes per pair. Run after build.py."""
import subprocess, sys, tempfile, wave, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib3 import *
from playwright.sync_api import sync_playwright
OUT = ROOT.parent / 'round3' / 'listening'; OUT.mkdir(parents=True, exist_ok=True)
def save(x, name):
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'; pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
        with wave.open(str(w), 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '128k', str(OUT / name)], check=True)
    print(name, round(x.shape[1] / SR, 1), 's', flush=True)
def excerpt(page, style, seed, gen, engine, only=None):
    _, rr = render3(page, band(style, 85), seed, toBar=1, tail=0.1, gen=gen, engine=engine); c = section_bars(rr['plan'], 'chorus')[0]
    kw = dict(fromBar=max(0, c['start'] - 4), toBar=c['start'] + 8, tail=1.5, gen=gen, engine=engine)
    if only: kw['only'] = only
    return render3(page, band(style, 85), seed, **kw)[0]
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    page = br.new_page(); page.goto(PAGE); page.wait_for_function('window.__spike')
    # 1. sound only: the same round 3 song, synth vs sampled band
    for st, sd in (('metal', 3), ('pop', 5)):
        save(excerpt(page, st, sd, 3, 'synth'), f'01a_{st}_synth.mp3'); save(excerpt(page, st, sd, 3, 'samples'), f'01b_{st}_samples.mp3')
    # 2. writing only: the sampled band playing a round 2 song vs a round 3 song (metal)
    save(excerpt(page, 'metal', 3, 2, 'samples'), '02a_metal_round2_song_sampled.mp3'); save(excerpt(page, 'metal', 3, 3, 'samples'), '02b_metal_round3_song_sampled.mp3')
    # 3. full round 3 songs, one per style (all under 60 s)
    for i, (st, sd) in enumerate((('punk', 8), ('rock', 4), ('metal', 3), ('pop', 5), ('indie', 2))):
        x, _ = render3(page, band(st, 85), sd, tail=2.5); save(x, f'03{"abcde"[i]}_{st}_full_song.mp3')
    # 4. the singer: round 2 vocal vs round 3 vocal, with just drums and bass under it; then in the full mix
    save(excerpt(page, 'rock', 4, 2, 'synth', only=['drums1', 'bass1', 'vox1']), '04a_vocal_round2.mp3')
    save(excerpt(page, 'rock', 4, 3, 'samples', only=['drums1', 'bass1', 'vox1']), '04b_vocal_round3.mp3')
    br.close()
