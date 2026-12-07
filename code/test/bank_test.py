"""Sample-bank versioning checks (no browser needed).
  python3 test/bank_test.py            verify every frozen bank
  python3 test/bank_test.py --freeze   record a NEW bank version's hash (refuses to overwrite)
A bank is frozen like a generator: once a recording references rm-proc@1, those exact files stay available."""
import hashlib, json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]; GOLD = ROOT / 'test' / 'golden'
ok = True
def fail(m):
    global ok; ok = False; print('  FAIL', m)
for man_path in sorted((ROOT / 'bank').glob('*/manifest.json')):
    B = man_path.parent; m = json.loads(man_path.read_text()); tag = f"{m['bankId']}@{m['version']}"
    # 1. every file on disk matches its recorded hash
    bad = [f'{fid}.{fmt}' for fid, f in m['files'].items() for fmt in ('opus', 'mp3') if hashlib.sha256((B / f[fmt]['path']).read_bytes()).hexdigest() != f[fmt]['sha256']]
    if bad: fail(f'{tag}: {len(bad)} files differ from the manifest, e.g. {bad[:3]}')
    # 2. the bank hash covers files, onsets, instrument mapping and style map
    core = json.dumps({'files': {k: {**{f: v[f]['sha256'] for f in ('opus', 'mp3')}, 'onset': v['onset']} for k, v in m['files'].items()}, 'instruments': m['instruments'], 'styles': m['styles']}, sort_keys=True)
    h = hashlib.sha256(core.encode()).hexdigest()
    if h != m['bankHash']: fail(f'{tag}: bankHash does not match contents')
    # 3. every instrument zone points at a file that exists
    for name, I in m['instruments'].items():
        ids = [z['file'] for z in I.get('zones', [])] + [z['file'] for v in I.get('vowels', {}).values() for z in v] + [f for l in I.get('map', {}).values() for f in (l if isinstance(l, list) else [l])]
        missing = [i for i in ids if i not in m['files']]
        if missing: fail(f'{tag}: {name} refers to missing files {missing[:3]}')
    g = GOLD / f"bank-{m['bankId']}-{m['version']}.json"
    if '--freeze' in sys.argv:
        if g.exists(): print(f'  REFUSED: {g.name} exists. A released bank is never changed: build {m["bankId"]} version {m["version"] + 1} instead.')
        else: g.write_text(json.dumps({'bankId': m['bankId'], 'version': m['version'], 'bankHash': h}, indent=1)); print('  froze', g.name)
    elif g.exists():
        want = json.loads(g.read_text())['bankHash']
        if want != h: fail(f'{tag}: contents changed since it was frozen ({want[:12]} -> {h[:12]}). Make a new bank version.')
        else: print(f'  ok  {tag} unchanged since frozen ({h[:12]}), {len(m["files"])} files verified')
    else: fail(f'{tag}: not frozen yet (run --freeze)')
print('bank ok' if ok else 'BANK CHECKS FAILED'); sys.exit(0 if ok else 1)
