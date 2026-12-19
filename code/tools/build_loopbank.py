"""Build the round 4 loop bank from the human-curated loops in assets/loops/.

    python3 tools/build_loopbank.py            # validate, process, encode, hash
    python3 tools/build_loopbank.py --check    # validate the manifest only
    python3 tools/build_loopbank.py --drums    # build the per-genre drum banks (m2) instead

The drum banks (manifest "drumBanks") are cut from the Hardcore-SCM drum files at their own tempo,
with no stretching: the hybrid engine stretches drums at playback. Cut points are written in the
manifest, never detected here. Same wrap-pad, bit-exact encode and frozen hash as the loop bank.

Steps for every loop marked "include":
  1. Validate the manifest entry (roles, sections, limits, file present, length = bars at bpm).
  2. Stretch to the bank tempo and shift into the bank key with Rubber Band (pitch-preserving,
     crisp transients for drums), all at build time so the phone does no DSP.
  3. Cut to exactly N bars at the bank tempo and wrap-pad 20 ms each side (copied from the
     other end of the loop), so the renderer can crossfade across the loop seam without clicks.
  4. Normalise to a per-role level, then encode Opus (primary) and MP3 (fallback), bit-exact.
  5. Hash everything into bank/<id>-<version>/bank.json and write the generator's frozen index
     (src/gen/v4/bankIndex4.mts). A released bank is never rebuilt with a different hash: the
     golden test refuses it.

Needs ffmpeg with librubberband, libopus and libmp3lame. No network.
"""
import hashlib, json, pathlib, subprocess, sys, tempfile
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[1]
LOOPS = ROOT / 'assets' / 'loops'
SR = 44100
PAD = int(0.020 * SR)                      # wrap pad each side
ROLES = {'drums', 'bass', 'guitar', 'keys', 'vocal', 'full'}
SECTIONS = {'intro', 'verse', 'chorus', 'turnaround', 'outro'}
ROLE_RMS_DB = {'drums': -15.0, 'bass': -19.0, 'guitar': -19.0, 'keys': -21.0, 'vocal': -19.0, 'full': -15.0}
OPUS_KBPS, MP3_KBPS = 96, 160
DRUM_PARTS = {'groove', 'fill', 'intro', 'ending'}
DRUM_FEELS = {'verse', 'chorus', 'any'}
DRUM_GENRES = ('rock', 'metal', 'punk', 'pop', 'indie')
DRUM_MAX_DECODED = 15_000_000


def fail(msg):
    sys.exit('manifest: ' + msg)


SHIP_SAFE = {'CC0-1.0', 'CC-BY-4.0', 'looperman-royalty-free'}   # Joe approved Looperman's loop licence for shipping on 2026-12-07
LICENCES = SHIP_SAFE | {'looperman-royalty-free', 'unknown'}   # anything else is only allowed on an excluded entry


def validate_licences(m):
    """Every entry: source, licence and shipSafe agree. Included entries: a known licence, a check date, and attribution for CC-BY."""
    for L in m['loops']:
        where = L.get('id', '?')
        for k in ('id', 'file', 'role', 'include', 'source', 'shipSafe'):
            if k not in L: fail(f'{where}: missing "{k}" ({L.get("file", "?")})')
        src = L['source']
        if not src.get('url') or not src.get('licence'): fail(f'{where}: source needs url and licence ({L["file"]})')
        if L['shipSafe'] != (src['licence'] in SHIP_SAFE):
            fail(f'{where}: shipSafe must be true only for CC0-1.0 and CC-BY-4.0 ({L["file"]})')
        if not L['include']:
            if not L.get('excludeReason'): fail(f'{where}: excluded loops need an excludeReason')
            continue
        if src['licence'] == 'unknown' or src['licence'] not in LICENCES:
            fail(f'{where}: licence is "{src["licence"]}", so it cannot be included. Fill it in from the source page ({L["file"]})')
        if not L.get('licenceCheckedOn'):
            fail(f'{where}: missing licenceCheckedOn ({L["file"]})')
        if src['licence'] == 'CC-BY-4.0' and not L.get('attribution'): fail(f'{where}: CC-BY needs an attribution ({L["file"]})')


LICENCE_LABEL = {'CC0-1.0': 'Creative Commons 0', 'CC-BY-4.0': 'Creative Commons Attribution 4.0', 'looperman-royalty-free': 'Looperman royalty free'}


def credit_lines(m):
    """One line per shippable entry: "Title by Uploader -- URL -- License: Creative Commons 0"."""
    out = []
    for L in m['loops']:
        if not L['shipSafe']: continue
        if L['source']['licence'] == 'looperman-royalty-free' and not (L.get('title') and L['source'].get('uploader')): continue   # Looperman does not require credit; listed once we have the uploader's name
        if not L.get('title') or not L['source'].get('uploader'): fail(f'{L["id"]}: a shippable entry needs a title and an uploader for the credits ({L["file"]})')
        out.append({'id': L['id'], 'line': f"{L['title']} by {L['source']['uploader']} -- {L['source']['url']} -- License: {LICENCE_LABEL[L['source']['licence']]}"})
    return out


def attributions(m):
    """ATTRIBUTIONS.md text: the same lines the game's credits page shows."""
    out = ['# Audio credits', '', 'Made from assets/loops/manifest.json by tools/build_loopbank.py --attributions. Do not edit by hand.', '']
    return '\n'.join(out + ([f"- {c['line']}" for c in credit_lines(m)] or ['None yet.'])) + '\n'


def validate(m):
    for k in ('manifestSchema', 'bank', 'version', 'genre', 'target', 'limits', 'loops'):
        if k not in m: fail(f'missing "{k}"')
    t, lim = m['target'], m['limits']
    validate_licences(m)
    ids = set()
    for L in m['loops']:
        where = L.get('id', '?')
        if L['id'] in ids: fail(f'duplicate id {L["id"]}')
        ids.add(L['id'])
        if not (LOOPS / L['file']).exists(): fail(f'{where}: file missing: {L["file"]}')
        if L['role'] not in ROLES: fail(f'{where}: role {L["role"]} not in {sorted(ROLES)}')
        if not L['include']: continue
        for k in ('sections', 'bpm', 'bars'):
            if k not in L: fail(f'{where}: missing "{k}"')
        bad = set(L['sections']) - SECTIONS
        if bad or not L['sections']: fail(f'{where}: bad sections {bad or "(none)"}')
        ratio = t['bpm'] / L['bpm']
        cap = lim['maxStretchDrums'] if L['role'] == 'drums' else lim['maxStretchPitched']
        if abs(ratio - 1) > cap + 1e-9: fail(f'{where}: stretch {ratio - 1:+.1%} over the {cap:.0%} limit')
        if abs(L.get('transpose', 0)) > lim['maxSemitones']: fail(f'{where}: transpose over {lim["maxSemitones"]} semitones')
        dur = probe_seconds(LOOPS / L['file']); want = L['bars'] * t['beatsPerBar'] * 60 / L['bpm']
        if abs(dur - want) / want > 0.01: fail(f'{where}: {dur:.3f} s is not {L["bars"]} bars at {L["bpm"]} BPM ({want:.3f} s)')
    validate_drums(m)
    return m


def validate_drums(m):
    d = m.get('drumBanks')
    if d is None: return
    by_id = {L['id']: L for L in m['loops']}
    seen = set()
    for b in d['banks']:
        w = b.get('bank', '?')
        for k in ('bank', 'version', 'genre', 'source', 'bpm', 'beatsPerBar', 'sourceBars', 'parts'):
            if k not in b: fail(f'{w}: missing "{k}"')
        if b['genre'] not in DRUM_GENRES: fail(f'{w}: genre {b["genre"]} not in {DRUM_GENRES}')
        if b['genre'] in seen: fail(f'{w}: second bank for {b["genre"]}')
        seen.add(b['genre'])
        src = by_id.get(b['source'])
        if not src: fail(f'{w}: source {b["source"]} is not a manifest entry')
        if src['role'] != 'drums': fail(f'{w}: source {b["source"]} is not a drum loop')
        if not src.get('shipSafe') or src['source']['licence'] not in ('CC0-1.0', 'CC-BY-4.0'): fail(f'{w}: source {b["source"]} has no confirmed licence')
        if src['bpm'] != b['bpm']: fail(f'{w}: bpm {b["bpm"]} differs from the source loop ({src["bpm"]})')
        dur = probe_seconds(LOOPS / src['file']); want = b['sourceBars'] * b['beatsPerBar'] * 60 / b['bpm']
        if abs(dur - want) / want > 0.01: fail(f'{w}: {dur:.3f} s is not {b["sourceBars"]} bars at {b["bpm"]} BPM ({want:.3f} s)')
        ids = set(); kinds = set()
        for P in b['parts']:
            pw = f'{w}/{P.get("id", "?")}'
            for k in ('id', 'part', 'feel', 'startBar', 'bars'):
                if k not in P: fail(f'{pw}: missing "{k}"')
            if P['id'] in ids: fail(f'{pw}: duplicate id')
            ids.add(P['id']); kinds.add(P['part'])
            if P['part'] not in DRUM_PARTS: fail(f'{pw}: part {P["part"]} not in {sorted(DRUM_PARTS)}')
            if P['feel'] not in DRUM_FEELS: fail(f'{pw}: feel {P["feel"]} not in {sorted(DRUM_FEELS)}')
            if not (isinstance(P['startBar'], int) and isinstance(P['bars'], int) and P['startBar'] >= 0 and P['bars'] >= 1): fail(f'{pw}: startBar and bars must be whole bars')
            if P['part'] == 'fill' and P['bars'] != 1: fail(f'{pw}: fills are one bar')
            if P['startBar'] + P['bars'] > b['sourceBars']: fail(f'{pw}: runs past the end of the source ({b["sourceBars"]} bars)')
        for need in ('groove', 'fill', 'ending'):
            if need not in kinds: fail(f'{w}: needs at least one {need}')


def probe_seconds(p):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)], capture_output=True, text=True, check=True).stdout
    return float(out)


def read_f32(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy()


def process(L, t, td):
    ratio = t['bpm'] / L['bpm']; semis = L.get('transpose', 0)
    drums = L['role'] == 'drums'
    rb = f"rubberband=tempo={ratio:.6f}:pitch={2 ** (semis / 12):.6f}:transients={'crisp' if drums else 'mixed'}:detector={'percussive' if drums else 'compound'}:pitchq=quality:channels=together"
    out = pathlib.Path(td) / (L['id'] + '.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(LOOPS / L['file']), '-af', rb, '-ar', str(SR), '-c:a', 'pcm_f32le', str(out)], check=True)
    x = read_f32(out)
    n = round(L['bars'] * t['beatsPerBar'] * 60 / t['bpm'] * SR)
    if x.shape[1] < n: x = np.pad(x, ((0, 0), (0, n - x.shape[1])))
    x = x[:, :n]
    # level: per role, measured on the whole loop, then a peak ceiling
    rms = float(np.sqrt(np.mean(x ** 2))); gain = 10 ** (ROLE_RMS_DB[L['role']] / 20) / max(rms, 1e-9)
    x = x * gain; pk = float(np.abs(x).max())
    if pk > 0.89: x *= 0.89 / pk
    seam = float(np.abs(x[:, 0] - x[:, -1]).max())
    padded = np.concatenate([x[:, -PAD:], x, x[:, :PAD]], axis=1)
    return padded, n, seam, 20 * np.log10(float(np.sqrt(np.mean(x ** 2)))), 20 * np.log10(float(np.abs(x).max()))


def encode(x, base):
    wav = base.with_suffix('.wav'); pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2')
    import wave
    with wave.open(str(wav), 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
    files = {}
    for fmt, ext, args in (('opus', '.ogg', ['-c:a', 'libopus', '-b:a', f'{OPUS_KBPS}k', '-serial_offset', '1']),
                           ('mp3', '.mp3', ['-c:a', 'libmp3lame', '-b:a', f'{MP3_KBPS}k'])):
        out = base.parent / fmt / (base.name + ext); out.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), *args, '-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', str(out)], check=True)
        files[fmt] = {'path': f'{fmt}/{out.name}', 'bytes': out.stat().st_size, 'sha256': hashlib.sha256(out.read_bytes()).hexdigest()}
    wav.unlink()
    return files


def build_drum_banks(m):
    for b in m['drumBanks']['banks']:
        src = next(L for L in m['loops'] if L['id'] == b['source'])
        out = ROOT / 'bank' / f"{b['bank']}-{b['version']}"; out.mkdir(parents=True, exist_ok=True)
        x = read_f32(LOOPS / src['file'])
        bar = b['beatsPerBar'] * 60 / b['bpm'] * SR
        cuts = {P['id']: x[:, round(P['startBar'] * bar):round((P['startBar'] + P['bars']) * bar)] for P in b['parts']}
        # one level for the whole bank, so the parts keep their relative loudness
        allx = np.concatenate(list(cuts.values()), axis=1)
        gain = 10 ** (ROLE_RMS_DB['drums'] / 20) / max(float(np.sqrt(np.mean(allx ** 2))), 1e-9)
        pk = float(np.abs(allx).max()) * gain
        if pk > 0.89: gain *= 0.89 / pk
        parts = []
        for P in b['parts']:
            y = cuts[P['id']] * gain; n = y.shape[1]
            seam = float(np.abs(y[:, 0] - y[:, -1]).max())
            padded = np.concatenate([y[:, -PAD:], y, y[:, :PAD]], axis=1)
            files = encode(padded, out / P['id'])
            parts.append({'id': P['id'], 'role': 'drums', 'part': P['part'], 'feel': P['feel'], 'startBar': P['startBar'], 'bars': P['bars'], 'samples': n, 'pad': PAD,
                          'rmsDb': round(20 * np.log10(max(float(np.sqrt(np.mean(y ** 2))), 1e-9)), 2), 'peakDb': round(20 * np.log10(float(np.abs(y).max())), 2),
                          'seamJump': round(seam, 4), 'files': files})
            print(f"{b['bank']:<16} {P['id']:<9} {P['bars']} bar(s)  opus {files['opus']['bytes'] / 1024:.0f} KB  mp3 {files['mp3']['bytes'] / 1024:.0f} KB")
        core = {'bank': b['bank'], 'version': b['version'], 'genre': b['genre'], 'bpm': b['bpm'], 'beatsPerBar': b['beatsPerBar'], 'sampleRate': SR, 'source': b['source'], 'parts': parts}
        bank_hash = hashlib.sha256(json.dumps(core, sort_keys=True).encode()).hexdigest()
        ref = f"{b['bank']}@{b['version']}#{bank_hash[:12]}"
        bank = {**core, 'bankHash': bank_hash, 'ref': ref, 'licenceNote': 'CC0-1.0 loops by hardcore scm (Freesound).', 'sources': {b['source']: src['source']},
                'totals': {'opusBytes': sum(P['files']['opus']['bytes'] for P in parts), 'mp3Bytes': sum(P['files']['mp3']['bytes'] for P in parts),
                           'decodedBytesAll': sum((P['samples'] + 2 * PAD) * 2 * 4 for P in parts)}}
        (out / 'bank.json').write_text(json.dumps(bank, indent=1))
        print('bank', ref, f"opus {bank['totals']['opusBytes'] / 1024:.0f} KB, mp3 {bank['totals']['mp3Bytes'] / 1024:.0f} KB, decoded {bank['totals']['decodedBytesAll'] / 1e6:.1f} MB")
    write_index()


def write_index():
    """The generator's frozen view of every built bank (src/gen/v4/bankIndex4.mts)."""
    loop_banks, drum_banks = {}, {}
    for f in sorted((ROOT / 'bank').glob('rm-loops-*/bank.json')):
        b = json.loads(f.read_text())
        loop_banks[b['ref']] = {'ref': b['ref'], 'genre': b['genre'], 'bpm': b['bpm'], 'beatsPerBar': b['beatsPerBar'],
                                'loops': [{'id': L['id'], 'role': L['role'], 'sections': L['sections'], 'bars': L['bars']} for L in b['loops']]}
    for f in sorted((ROOT / 'bank').glob('rm-drums-*/bank.json')):
        b = json.loads(f.read_text())
        drum_banks[b['ref']] = {'ref': b['ref'], 'genre': b['genre'], 'bpm': b['bpm'], 'beatsPerBar': b['beatsPerBar'],
                                'parts': [{'id': P['id'], 'part': P['part'], 'feel': P['feel'], 'bars': P['bars']} for P in b['parts']]}
    default = json.loads((ROOT / 'bank' / 'rm-loops-indie-1' / 'bank.json').read_text())['ref']
    gen = ROOT / 'src' / 'gen' / 'v4' / 'bankIndex4.mts'; gen.parent.mkdir(parents=True, exist_ok=True)
    rows = lambda d: ''.join(f'  {json.dumps(k)}: {json.dumps(v)},\n' for k, v in d.items())
    gen.write_text('// GENERATED by tools/build_loopbank.py. Do not edit. Frozen with the bank it describes.\n'
                   "import type { LoopBankIndex } from './types4.mjs';\n\n"
                   f'export const LOOP_BANKS: Record<string, LoopBankIndex> = {{\n{rows(loop_banks)}}};\n'
                   f'export const DEFAULT_LOOP_BANK = {json.dumps(default)};\n\n'
                   '// Drum banks per genre, at the native tempo of their source loop. Used by the hybrid engine (v5).\n'
                   'export interface DrumBankIndex {\n  ref: string; genre: string; bpm: number; beatsPerBar: number;\n'
                   "  parts: { id: string; part: 'groove' | 'fill' | 'intro' | 'ending'; feel: 'verse' | 'chorus' | 'any'; bars: number }[];\n}\n"
                   f'export const DRUM_BANKS: Record<string, DrumBankIndex> = {{\n{rows(drum_banks)}}};\n')


def main():
    raw = json.loads((LOOPS / 'manifest.json').read_text())
    if '--attributions' in sys.argv:   # needs no ffmpeg: it only reads the manifest
        validate_licences(raw)
        (LOOPS / 'ATTRIBUTIONS.md').write_text(attributions(raw), newline='\n')
        (ROOT.parent / 'game' / 'src' / 'content' / 'credits.json').write_text(json.dumps([c['line'] for c in credit_lines(raw)], indent=2) + '\n', newline='\n')
        print('wrote ATTRIBUTIONS.md and game/src/content/credits.json'); return
    m = validate(raw)
    if '--check' in sys.argv: print('manifest ok'); return
    if '--drums' in sys.argv: build_drum_banks(m); return
    t = m['target']; out = ROOT / 'bank' / f"{m['bank']}-{m['version']}"; out.mkdir(parents=True, exist_ok=True)
    loops = []
    with tempfile.TemporaryDirectory() as td:
        for L in m['loops']:
            if not L['include']: print('skip', L['id'], '-', L['excludeReason']); continue
            x, n, seam, rms_db, pk_db = process(L, t, td)
            files = encode(x, out / L['id'])
            loops.append({'id': L['id'], 'role': L['role'], 'sections': L['sections'], 'bars': L['bars'], 'samples': n, 'pad': PAD,
                          'stretch': round(t['bpm'] / L['bpm'] - 1, 4), 'transpose': L.get('transpose', 0),
                          'rmsDb': round(rms_db, 2), 'peakDb': round(pk_db, 2), 'seamJump': round(seam, 4), 'files': files,
                          'source': L['source']})
            print(f"{L['id']:<14} {L['bars']:>2} bars  stretch {t['bpm'] / L['bpm'] - 1:+.1%}  shift {L.get('transpose', 0):+d}  opus {files['opus']['bytes'] / 1024:.0f} KB  mp3 {files['mp3']['bytes'] / 1024:.0f} KB")
    core = {'bank': m['bank'], 'version': m['version'], 'genre': m['genre'], 'bpm': t['bpm'], 'key': t['key'], 'beatsPerBar': t['beatsPerBar'], 'sampleRate': SR,
            'loops': [{k: v for k, v in L.items() if k != 'source'} for L in loops]}
    bank_hash = hashlib.sha256(json.dumps(core, sort_keys=True).encode()).hexdigest()
    ref = f"{m['bank']}@{m['version']}#{bank_hash[:12]}"
    bank = {**core, 'bankHash': bank_hash, 'ref': ref, 'licenceNote': m.get('licenceNote', ''), 'sources': {L['id']: L['source'] for L in loops},
            'totals': {'opusBytes': sum(L['files']['opus']['bytes'] for L in loops), 'mp3Bytes': sum(L['files']['mp3']['bytes'] for L in loops),
                       'decodedBytesAll': sum((L['samples'] + 2 * PAD) * 2 * 4 for L in loops)}}
    (out / 'bank.json').write_text(json.dumps(bank, indent=1))
    write_index()
    print('bank', ref, f"opus {bank['totals']['opusBytes'] / 1024:.0f} KB, mp3 {bank['totals']['mp3Bytes'] / 1024:.0f} KB, decoded (all loops) {bank['totals']['decodedBytesAll'] / 1e6:.1f} MB")


if __name__ == '__main__':
    main()
