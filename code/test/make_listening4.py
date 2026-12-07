"""Round 4 A/B listening set (MP3, phone-friendly). One variable changes per pair. Run after build.py."""
import subprocess, sys, tempfile, wave, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib4 import *  # noqa: F403
from playwright.sync_api import sync_playwright
OUT = ROOT.parent / 'round4' / 'listening'; OUT.mkdir(parents=True, exist_ok=True)
def save(x, name):
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'; pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
        with wave.open(str(w), 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '160k', str(OUT / name)], check=True)
    print(name, round(x.shape[1] / SR, 1), 's', flush=True)
with sync_playwright() as pw:
    br, page, errs = open_page(pw)
    # 1. variation: two seeds, same loop pool, same tight band in the studio
    for tag, seed in (('a', 1), ('b', 4)): save(render4(page, band(90), seed, tail=1.5)[0], f'01{tag}_variation_seed{seed}.mp3')
    # 2. performance: the same song, skill 90 in the studio vs skill 40 under big-gig pressure in a pub
    save(render4(page, band(90), 42, tail=1.5)[0], '02a_skill90_studio.mp3')
    save(render4(page, band(40), 42, ctx=gig(0.9, 'pub'), tail=1.5)[0], '02b_skill40_big_gig_pub.mp3')
    # 3. room only: the same band (skill 70) and the same night, punk squat vs pop arena
    save(render4(page, band(70), 42, ctx=gig(0.4, 'punkSquat', 'gigX'), tail=1.5)[0], '03a_skill70_punk_squat.mp3')
    save(render4(page, band(70), 42, ctx=gig(0.4, 'popArena', 'gigX'), tail=1.5)[0], '03b_skill70_pop_arena.mp3')
    br.close()
