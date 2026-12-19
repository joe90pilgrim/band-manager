"""Build the vocal phrase bank (m3) from the Freesound vocal files in assets/loops/.

    python3 tools/build_vocalbank.py             # validate, render every shift, encode, hash, write the index
    python3 tools/build_vocalbank.py --out DIR   # build somewhere else (to prove a rebuild is bit-identical)
    python3 tools/build_vocalbank.py --check     # validate the manifest's "vocalBank" section only
    python3 tools/build_vocalbank.py --analyse   # measure key, tuning and pitch range of every source (prints, writes nothing)
    python3 tools/build_vocalbank.py --detect    # propose cut points for every source (prints, writes nothing)

Cut points are written in the manifest ("vocalBank"), never detected by the build. --detect only suggests them.

For every voice the build:
  1. Renders the whole source once per pitch shift (-3 to +3 semitones) with Rubber Band, formants kept,
     then high-pass 110 Hz and light compression (the same chain as test/render_real_vocals.py).
  2. Cuts each recorded item out of every shifted render, so all seven shifts of an item line up exactly.
  3. Sets one level per voice (the same gain for every item and shift, so they keep their relative loudness).
  4. Fades the ends (8 ms), or wrap-pads loops (20 ms each side) like the loop and drum banks.
  5. Encodes Opus (primary) and MP3 (fallback), bit-exact, and hashes everything into bank/<id>-<version>/bank.json.
  6. Writes the generator's frozen view of the bank (src/gen/v5/vocalIndex5.mts).

The phone does no pitch shifting: the hybrid engine (m4) picks the shift that puts a voice in the song's key.
Needs ffmpeg with librubberband, libopus and libmp3lame. No network.
"""
import hashlib, json, pathlib, re, subprocess, sys, tempfile, wave
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from vocal_lib import SR, NOTES, PITCH_CLASS, load, rb, fade, active_rms, rms_db, phrase_cuts, chop_cuts, breath_cuts, find_key, f0_midi  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[1]
LOOPS = ROOT / 'assets' / 'loops'
PAD = int(0.020 * SR)
KINDS = ('phrase', 'chop', 'shout', 'texture')
TONALITY = ('major', 'minor', 'open')       # open: no clear third, so it fits either
GENRES = ('rock', 'metal', 'punk', 'pop', 'indie')
SHIP_LICENCES = ('CC0-1.0', 'CC-BY-4.0')    # never Looperman acapellas; the vocal bank takes no Looperman files at all
SHIFT_CODE = lambda s: ('dn%d' % -s) if s < 0 else ('up%d' % s)
OPUS_KBPS = {1: 56, 2: 96}                  # per channel count
MP3_KBPS = {1: 96, 2: 128}
MAX_OPUS_BYTES = 6_000_000


def fail(msg):
    sys.exit('manifest: ' + msg)


def probe_seconds(p):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)], capture_output=True, text=True, check=True).stdout)


# ---- manifest ---------------------------------------------------------------------------------

def validate(m):
    v = m.get('vocalBank')
    if v is None: fail('missing "vocalBank"')
    for k in ('bank', 'version', 'shifts', 'targetActiveRmsDb', 'voices'):
        if k not in v: fail(f'vocalBank: missing "{k}"')
    if v['shifts'] != list(range(min(v['shifts']), max(v['shifts']) + 1)) or min(v['shifts']) > 0 or max(v['shifts']) < 0: fail('vocalBank: shifts must be a run of whole semitones that includes 0')
    by_id = {L['id']: L for L in m['loops']}
    names, used = set(), set()
    for V in v['voices']:
        w = V.get('voice', '?')
        for k in ('voice', 'source', 'kind', 'keyCentre', 'tonality', 'genres', 'bpm', 'channels', 'cuts'):
            if k not in V: fail(f'{w}: missing "{k}"')
        if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', V['voice']): fail(f'{w}: voice names are lower-case words joined by hyphens')
        if V['voice'] in names: fail(f'{w}: duplicate voice')
        names.add(V['voice'])
        src = by_id.get(V['source'])
        if not src: fail(f'{w}: source {V["source"]} is not a manifest entry')
        if src['role'] != 'vocal': fail(f'{w}: source {V["source"]} is not a vocal')
        if src['source']['licence'] not in SHIP_LICENCES or not src.get('shipSafe') or not src.get('licenceCheckedOn'): fail(f'{w}: source {V["source"]} has no confirmed CC0 or CC-BY licence')
        if src['source']['licence'] == 'CC-BY-4.0' and not src.get('attribution'): fail(f'{w}: CC-BY needs an attribution')
        if V['source'] in used: fail(f'{w}: source {V["source"]} is used by another voice')
        used.add(V['source'])
        if V['kind'] not in KINDS: fail(f'{w}: kind {V["kind"]} not in {KINDS}')
        if V['keyCentre'] not in PITCH_CLASS: fail(f'{w}: keyCentre {V["keyCentre"]} is not a note name')
        if V['tonality'] not in TONALITY: fail(f'{w}: tonality {V["tonality"]} not in {TONALITY}')
        if not V['genres'] or set(V['genres']) - set(GENRES): fail(f'{w}: genres must be a non-empty subset of {GENRES}')
        if V['channels'] not in (1, 2): fail(f'{w}: channels must be 1 or 2')
        if V['bpm'] is not None and not V['bpm'] > 0: fail(f'{w}: bpm must be a positive number or null')
        if abs(V.get('tuneCents', 0)) > 100: fail(f'{w}: tuneCents over 100')
        if not (LOOPS / src['file']).exists(): fail(f'{w}: file missing: {src["file"]}')
        dur = probe_seconds(LOOPS / src['file']); ids = set()
        if not V['cuts']: fail(f'{w}: no cuts')
        for C in V['cuts']:
            cw = f'{w}/{C.get("id", "?")}'
            for k in ('id', 'start', 'end'):
                if k not in C: fail(f'{cw}: missing "{k}"')
            if not re.fullmatch(r'[a-z]+[0-9]+', C['id']): fail(f'{cw}: cut ids look like ph1, ch12, bar2')
            if C['id'] in ids: fail(f'{cw}: duplicate id')
            ids.add(C['id'])
            if not (0 <= C['start'] < C['end'] <= dur + 0.01): fail(f'{cw}: {C["start"]}-{C["end"]} s is outside the source ({dur:.2f} s)')
            if C['end'] - C['start'] < 0.05: fail(f'{cw}: shorter than 50 ms')
            if C.get('kind', V['kind']) not in KINDS: fail(f'{cw}: kind not in {KINDS}')
            if set(C.get('shifts', v['shifts'])) - set(v['shifts']) or 0 not in C.get('shifts', v['shifts']): fail(f'{cw}: shifts must be inside the bank shifts and include 0')
    return v


def read_manifest():
    return json.loads((LOOPS / 'manifest.json').read_text(encoding='utf8'))


# ---- rendering and encoding -------------------------------------------------------------------

def to_channels(x, n):
    return x.mean(0, keepdims=True) if n == 1 else x


def encode(x, base):
    ch = x.shape[0]; wav = base.with_suffix('.wav'); pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
    with wave.open(str(wav), 'wb') as f: f.setnchannels(ch); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
    files = {}
    for fmt, ext, args in (('opus', '.ogg', ['-c:a', 'libopus', '-b:a', f'{OPUS_KBPS[ch]}k', '-serial_offset', '1']),
                           ('mp3', '.mp3', ['-c:a', 'libmp3lame', '-b:a', f'{MP3_KBPS[ch]}k'])):
        out = base.parent / fmt / (base.name + ext); out.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), *args, '-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', str(out)], check=True)
        files[fmt] = {'path': f'{fmt}/{out.name}', 'bytes': out.stat().st_size, 'sha256': hashlib.sha256(out.read_bytes()).hexdigest()}
    wav.unlink()
    return files


def render_voice(V, v, src):
    """All items of one voice at every shift, levelled together. Returns {(cutId, shift): (samples (ch, n), pad)}."""
    path = LOOPS / src['file']; tune = V.get('tuneCents', 0)
    raw = load(path)
    if V['channels'] == 1 and abs(np.corrcoef(raw[0], raw[1])[0, 1]) < 0.98: fail(f'{V["voice"]}: channels is 1 but the file is not near mono')
    shifts = sorted({s for C in V['cuts'] for s in C.get('shifts', v['shifts'])})
    full = {}
    for s in shifts:
        x = load(path, rb(s + tune / 100))
        if x.shape[1] < raw.shape[1]: x = np.pad(x, ((0, 0), (0, raw.shape[1] - x.shape[1])))
        full[s] = to_channels(x[:, :raw.shape[1]], V['channels'])
    cut = lambda s, C: full[s][:, round(C['start'] * SR):round(C['end'] * SR)]
    # one gain for the voice, set on the unshifted items, then held for every shift (peak ceiling over all shifts)
    base = np.concatenate([cut(0, C) for C in V['cuts']], axis=1)
    gain = 10 ** (v['targetActiveRmsDb'] / 20) / active_rms(base)
    pk = max(float(np.abs(cut(s, C)).max()) for C in V['cuts'] for s in C.get('shifts', v['shifts'])) * gain
    if pk > 0.89: gain *= 0.89 / pk
    out = {}
    for C in V['cuts']:
        loop = bool(C.get('loop'))
        for s in C.get('shifts', v['shifts']):
            y = cut(s, C) * gain
            if loop: y = np.concatenate([y[:, -PAD:], y, y[:, :PAD]], axis=1)   # wrap pad, so the engine can crossfade the seam
            else: y = fade(y)
            out[(C['id'], s)] = (y, PAD if loop else 0)
    return out, gain


def build(m, v, out_dir=None):
    """Build into bank/<id>-<version>, or into `out_dir` (then the generator index is left alone: used to prove the build repeats)."""
    to_bank = out_dir is None
    out_dir = out_dir or ROOT / 'bank' / f"{v['bank']}-{v['version']}"; out_dir.mkdir(parents=True, exist_ok=True)
    by_id = {L['id']: L for L in m['loops']}
    items, voices_meta, sources = [], [], {}
    for V in v['voices']:
        src = by_id[V['source']]; sources[V['voice']] = {**src['source'], 'title': src.get('title'), 'file': src['file']}
        rendered, gain = render_voice(V, v, src)
        voices_meta.append({'voice': V['voice'], 'kind': V['kind'], 'keyCentre': V['keyCentre'], 'tonality': V['tonality'], 'genres': V['genres'], 'bpm': V['bpm'],
                            'channels': V['channels'], 'tuneCents': V.get('tuneCents', 0), 'gainDb': round(20 * np.log10(gain), 2), 'source': V['source']})
        for C in V['cuts']:
            ish, files, stats = C.get('shifts', v['shifts']), {}, {}
            for s in ish:
                y, pad = rendered[(C['id'], s)]
                base = f"{V['voice']}-{C['id']}-{SHIFT_CODE(s)}"
                files[str(s)] = encode(y, out_dir / base)
                stats[s] = (y.shape[1] - 2 * pad, pad, rms_db(y), float(np.abs(y).max()))
            n, pad = stats[0][0], stats[0][1]
            if any(stats[s][0] != n for s in ish): sys.exit(f'{V["voice"]}-{C["id"]}: shifts differ in length')
            dur = n / SR
            items.append({'id': f"{V['voice']}-{C['id']}", 'voice': V['voice'], 'cut': C['id'], 'kind': C.get('kind', V['kind']), 'start': C['start'], 'end': C['end'],
                          'samples': n, 'pad': pad, 'channels': V['channels'], 'loop': bool(C.get('loop')),
                          'durationSeconds': round(dur, 4), 'durationBeats': round(dur * V['bpm'] / 60, 3) if V['bpm'] else None,
                          'shifts': ish, 'rmsDb': round(stats[0][2], 2), 'peakDb': round(20 * np.log10(stats[0][3]), 2), 'files': files})
            print(f"{V['voice']:<18} {C['id']:<5} {dur:5.2f} s  {len(ish)} shifts  opus {sum(files[k]['opus']['bytes'] for k in files) / 1024:6.0f} KB  mp3 {sum(files[k]['mp3']['bytes'] for k in files) / 1024:6.0f} KB", flush=True)
    core = {'bank': v['bank'], 'version': v['version'], 'sampleRate': SR, 'shifts': v['shifts'], 'voices': voices_meta,
            'items': [{k: val for k, val in it.items()} for it in items]}
    bank_hash = hashlib.sha256(json.dumps(core, sort_keys=True).encode()).hexdigest()
    ref = f"{v['bank']}@{v['version']}#{bank_hash[:12]}"
    opus = sum(f['opus']['bytes'] for it in items for f in it['files'].values()); mp3 = sum(f['mp3']['bytes'] for it in items for f in it['files'].values())
    # what one song holds in memory per voice: every item of that voice at one shift (float32 samples as Web Audio decodes them)
    per_voice = {}
    for V in v['voices']:
        its = [it for it in items if it['voice'] == V['voice']]
        per_voice[V['voice']] = {'items': len(its), 'decodedBytesOneShift': sum((it['samples'] + 2 * it['pad']) * it['channels'] * 4 for it in its),
                                 'opusBytes': sum(f['opus']['bytes'] for it in its for f in it['files'].values())}
    bank = {**core, 'bankHash': bank_hash, 'ref': ref, 'licenceNote': 'CC0-1.0 vocals from Freesound; see sources.', 'sources': sources,
            'totals': {'opusBytes': opus, 'mp3Bytes': mp3, 'items': len(items), 'files': sum(len(it['files']) for it in items) * 2, 'perVoice': per_voice,
                       'decodedBytesAllShifts': sum((it['samples'] + 2 * it['pad']) * it['channels'] * 4 * len(it['shifts']) for it in items)}}
    for old in list(out_dir.glob('opus/*')) + list(out_dir.glob('mp3/*')):   # drop files of items that no longer exist
        if old.stem not in {f"{it['voice']}-{it['cut']}-{SHIFT_CODE(s)}" for it in items for s in it['shifts']}: old.unlink()
    (out_dir / 'bank.json').write_text(json.dumps(bank, indent=1))
    if to_bank: write_index(bank)
    print('bank', ref, f"opus {opus / 1e6:.2f} MB, mp3 {mp3 / 1e6:.2f} MB, {len(items)} items")
    for name, pv in per_voice.items(): print(f"  {name:<18} {pv['items']:>2} items, one song holds {pv['decodedBytesOneShift'] / 1e6:.2f} MB decoded")
    if opus > MAX_OPUS_BYTES: sys.exit(f'opus total {opus} is over the {MAX_OPUS_BYTES} byte budget')


def write_index(bank):
    """The generator's frozen view of the bank (src/gen/v5/vocalIndex5.mts). Plain data: no maths."""
    voices = {V['voice']: {'voice': V['voice'], 'kind': V['kind'], 'keyCentre': V['keyCentre'], 'tonality': V['tonality'], 'genres': V['genres'], 'bpm': V['bpm'], 'channels': V['channels']} for V in bank['voices']}
    items = [{'id': it['id'], 'voice': it['voice'], 'kind': it['kind'], 'durationBeats': it['durationBeats'], 'durationSeconds': it['durationSeconds'], 'loop': it['loop'], 'shifts': it['shifts']} for it in bank['items']]
    body = {'ref': bank['ref'], 'shifts': bank['shifts'], 'voices': voices, 'items': items}
    gen = ROOT / 'src' / 'gen' / 'v5' / 'vocalIndex5.mts'; gen.parent.mkdir(parents=True, exist_ok=True)
    gen.write_text('// GENERATED by tools/build_vocalbank.py. Do not edit. Frozen with the bank it describes.\n'
                   '// Vocal items are pre-shifted to every key from -3 to +3 semitones, so nothing is pitch shifted on the phone.\n'
                   "// durationBeats is at the voice's own tempo (null for free-time phrases, which use durationSeconds).\n\n"
                   "export type VocalKind = 'phrase' | 'chop' | 'shout' | 'texture';\n"
                   "export interface VocalVoiceIndex {\n  voice: string; kind: VocalKind; keyCentre: string; tonality: 'major' | 'minor' | 'open';\n  genres: string[]; bpm: number | null; channels: 1 | 2;\n}\n"
                   "export interface VocalItemIndex {\n  id: string; voice: string; kind: VocalKind; durationBeats: number | null; durationSeconds: number;\n  loop: boolean; shifts: number[];\n}\n"
                   "export interface VocalBankIndex {\n  ref: string; shifts: number[]; voices: Record<string, VocalVoiceIndex>; items: VocalItemIndex[];\n}\n\n"
                   f"export const VOCAL_BANKS: Record<string, VocalBankIndex> = {{\n  {json.dumps(bank['ref'])}: {json.dumps(body)},\n}};\n"
                   f"export const DEFAULT_VOCAL_BANK = {json.dumps(bank['ref'])};\n", encoding='utf8', newline='\n')


# ---- helpers for writing the manifest ----------------------------------------------------------

def analyse(m, v):
    by_id = {L['id']: L for L in m['loops']}
    for V in v['voices']:
        x = load(LOOPS / by_id[V['source']]['file']); k = find_key(x); midi, _ = f0_midi(x)
        print(f"{V['voice']:<18} recorded {V['keyCentre']} {V['tonality']}, tuning {V.get('tuneCents', 0):+.0f} c applied")
        if k: print(f"{'':<18} measured {k['keyCentre']} {k['tonality']} (score {k['score']}, margin {k['margin']}), tuning {k['tuningCents']:+.1f} c, {len(midi)} pitched frames, runner-up {k['alternatives'][0]}, notes {k['histogram']}")
        else: print(f"{'':<18} too little pitched sound to measure a key")


def detect(m, v):
    by_id = {L['id']: L for L in m['loops']}; rows = {}
    for V in v['voices']:
        x = load(LOOPS / by_id[V['source']]['file']); how = V.get('detect', 'phrases')
        if how == 'chops': c = chop_cuts(x)[:V.get('maxCuts', 24)]
        elif how == 'breaths': c = breath_cuts(x, parts=V.get('parts', 4))
        elif how == 'bars':
            bar = 240 / V['bpm'] * SR; n = int(x.shape[1] // bar); per = V.get('barsPer', 4)
            c = [(round(i * per * bar), round(min(n, (i + 1) * per) * bar)) for i in range(-(-n // per))]
        elif how == 'whole': c = [(0, x.shape[1])]
        else: c = phrase_cuts(x)
        pre = {'chops': 'ch', 'bars': 'bar', 'whole': 'loop'}.get(how, 'ph')
        rows[V['voice']] = [{'id': f'{pre}{i + 1}', 'start': round(a / SR, 3), 'end': round(b / SR, 3)} for i, (a, b) in enumerate(c)]
        print(V['voice'], how, len(c), 'cuts'); print(json.dumps(rows[V['voice']]))


def main():
    m = read_manifest(); v = validate(m)
    if '--check' in sys.argv: print('vocal manifest ok'); return
    if '--analyse' in sys.argv: analyse(m, v); return
    if '--detect' in sys.argv: detect(m, v); return
    if '--out' in sys.argv: build(m, v, pathlib.Path(sys.argv[sys.argv.index('--out') + 1])); return
    build(m, v)


if __name__ == '__main__':
    main()
