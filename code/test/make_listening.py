"""Render the A/B listening set for Joe (MP3, phone-friendly). Run after build.py."""
import subprocess, sys, tempfile, wave, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from audio_lib import *
from playwright.sync_api import sync_playwright
OUT = ROOT.parent / 'listening'; OUT.mkdir(exist_ok=True)
R2 = {'kit': 'r2', 'vocal': 'formant', 'guitar': 'r1'}
def save(x, name):
    with tempfile.TemporaryDirectory() as td:
        w = pathlib.Path(td) / 'a.wav'; pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
        with wave.open(str(w), 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libmp3lame', '-b:a', '128k', str(OUT / name)], check=True)
    print(name, round(x.shape[1] / SR, 1), 's')
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    page = br.new_page(); page.goto(PAGE); page.wait_for_function('window.__spike')
    b = band('rock', 80)
    x, _ = render(page, b, 42, v1=True, voices={'kit': 'r1'}, intensity=0.8, loops=2, tail=1.5); save(x, '01a_round1_rock.mp3')
    x, _ = render(page, b, 42, voices=R2, fromBar=12, toBar=29, tail=1.5); save(x, '01b_round2_rock_verse_into_chorus.mp3')
    x, _ = render(page, b, 42, voices=R2); save(x, '02_round2_rock_full_song.mp3')
    for tag, v in [('A_formant', 'formant'), ('B_chip', 'chip')]:
        x, _ = render(page, band('rock', 90), 42, only=['drums1', 'bass1', 'vox1', 'vox2'], intensity=1, fromBar=16, toBar=28, voices={**R2, 'vocal': v}, tail=1.5); save(x, f'03{tag[0].lower()}_vocal_{tag}.mp3')
    for tag, g in [('a_round1_drive', 'r1'), ('b_crunch', 'crunch')]:
        x, _ = render(page, band('rock', 90), 42, only=['drums1', 'bass1', 'gtr1'], intensity=1, fromBar=16, toBar=28, voices={**R2, 'guitar': g}, tail=1.5); save(x, f'04{tag}_guitar.mp3')
    weak = band('rock', 45)
    for tag, d in [('a_pub_gig', 0.15), ('b_stadium_gig', 0.95)]:
        x, _ = render(page, weak, 42, ctx={'kind': 'live', 'id': 'gig1', 'demand': d}, voices=R2, fromBar=12, toBar=29, tail=1.5); save(x, f'05{tag}_same_band.mp3')
    for style, seed in [('metal', 3), ('pop', 5), ('punk', 8), ('indie', 2)]:
        _, rr = render(page, band(style, 80), seed, toBar=1, tail=0.1); c = section_bars(rr['plan'], 'chorus')[0]
        x, _ = render(page, band(style, 80), seed, voices=R2, fromBar=max(0, c['start'] - 4), toBar=c['start'] + 8, tail=1.5); save(x, f'06_{style}_excerpt.mp3')
    br.close()
