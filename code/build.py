"""Compile the TypeScript generator, then bundle the page into one self-contained HTML file.

Steps: tsc -> dist/gen, copy the frozen v1 generator, then a tiny ES-module bundler that
wraps each module in its own scope (so v1 and v2 can both define composePlan) and inlines
everything into rock-manager-music-spike.html. No network, no npm packages.
"""
import os, re, shutil, subprocess, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent
TSC = shutil.which('tsc') or os.path.expanduser('~/.npm-global/bin/tsc')

def compile_ts():
    r = subprocess.run([TSC, '-p', str(ROOT)], capture_output=True, text=True)
    if r.returncode:
        print(r.stdout, r.stderr); sys.exit('tsc failed')
    (ROOT / 'dist/gen/v1').mkdir(parents=True, exist_ok=True)
    shutil.copy(ROOT / 'src/gen/v1/bandMusic.mjs', ROOT / 'dist/gen/v1/bandMusic.mjs')
    subprocess.run([sys.executable, str(ROOT / 'tools/embed_bank.py')], check=True)   # sample bank for the page
    subprocess.run([sys.executable, str(ROOT / 'tools/embed_loopbank.py')], check=True)   # round 4 loop bank for the page

IMPORT = re.compile(r"^import\s*\{([^}]*)\}\s*from\s*'([^']+)';\s*$", re.M)
IMPORT_NS = re.compile(r"^import\s*\*\s*as\s+(\w+)\s+from\s*'([^']+)';\s*$", re.M)
EXPORT_STAR = re.compile(r"^export\s*\*\s*from\s*'([^']+)';\s*$", re.M)
EXPORT_FROM = re.compile(r"^export\s*\{([^}]*)\}\s*from\s*'([^']+)';\s*$", re.M)
EXPORT_DECL = re.compile(r"^export\s+((?:async\s+)?function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)", re.M)

modules, order = {}, []

def names(spec):
    out = []
    for part in spec.split(','):
        part = part.strip()
        if not part or part.startswith('type '): continue
        if ' as ' in part: a, b = [x.strip() for x in part.split(' as ')]; out.append((a, b))
        else: out.append((part, part))
    return out

def var(path): return '__m' + str(list(modules).index(path))

def load(path):
    path = path.resolve()
    if path in modules: return
    modules[path] = None
    code = path.read_text()
    deps = [m.group(2) for m in IMPORT.finditer(code)] + [m.group(2) for m in IMPORT_NS.finditer(code)] + [m.group(1) for m in EXPORT_STAR.finditer(code)] + [m.group(2) for m in EXPORT_FROM.finditer(code)]
    for d in deps: load(path.parent / d)
    modules[path] = code; order.append(path)

def transform(path, code, wrap):
    exports, spreads = [], []
    def imp(m):
        dep = (path.parent / m.group(2)).resolve()
        return 'const { ' + ', '.join(a if a == b else f'{a}: {b}' for a, b in names(m.group(1))) + ' } = ' + var(dep) + ';'
    def star(m):
        spreads.append(var((path.parent / m.group(1)).resolve())); return ''
    def efrom(m):
        dep = (path.parent / m.group(2)).resolve(); ns = names(m.group(1))
        exports.extend(b for _, b in ns)
        return 'const { ' + ', '.join(a if a == b else f'{a}: {b}' for a, b in ns) + ' } = ' + var(dep) + ';'
    code = IMPORT.sub(imp, code); code = IMPORT_NS.sub(lambda m: f'const {m.group(1)} = ' + var((path.parent / m.group(2)).resolve()) + ';', code); code = EXPORT_STAR.sub(star, code); code = EXPORT_FROM.sub(efrom, code)
    code = re.sub(r'^export\s*\{\s*\};\s*$', '', code, flags=re.M)
    code = re.sub(r'^//# sourceMappingURL.*$', '', code, flags=re.M)
    def decl(m): exports.append(m.group(2)); return m.group(1) + ' ' + m.group(2)
    code = EXPORT_DECL.sub(decl, code)
    if not wrap: return code
    ret = ', '.join(['...' + s for s in spreads] + exports)
    return f'const {var(path)} = (() => {{\n{code}\nreturn {{ {ret} }};\n}})();\n'

def codec_clips():
    """A guitar note from the sample bank in Opus, MP3 and AAC, for the phone's format check."""
    import base64, json as _j, tempfile
    wav = ROOT / 'bank/rm-proc-1/wav/gtr_50.wav'; out = {}
    if not wav.exists(): wav = next((ROOT / 'bank/rm-proc-1/opus').glob('gtr_50.*'))   # WAV masters aren't kept in the repo
    with tempfile.TemporaryDirectory() as td:
        for fmt, ext, args in (('opus', 'ogg', ['-c:a', 'libopus', '-b:a', '48k']), ('mp3', 'mp3', ['-c:a', 'libmp3lame', '-b:a', '96k']), ('aac', 'm4a', ['-c:a', 'aac', '-b:a', '96k'])):
            f = pathlib.Path(td) / f'clip.{ext}'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-t', '1.0', '-i', str(wav), *args, '-fflags', '+bitexact', str(f)], check=True)
            out[fmt] = base64.b64encode(f.read_bytes()).decode()
    return _j.dumps(out)

def bundle_page(src_html, out_html):
    modules.clear(); order.clear()
    html = src_html.read_text()
    m = re.search(r'<script type="module">(.*?)</script>', html, re.S)
    entry = m.group(1)
    for imp in list(IMPORT.finditer(entry)) + list(IMPORT_NS.finditer(entry)): load(src_html.parent / imp.group(2))
    body = ''.join(transform(p, modules[p], True) for p in order)
    entry_code = transform(src_html, entry, False)
    out = html[:m.start(1)] + '\n' + body + entry_code + html[m.end(1):]
    out_html.write_text(out)
    print('wrote', out_html.name, len(out), 'bytes')

if __name__ == '__main__':
    compile_ts()
    bundle_page(ROOT / 'src/index.html', ROOT / 'rock-manager-music-spike.html')
    bundle_page(ROOT / 'src/index4.html', ROOT / 'rock-manager-loop-spike.html')   # round 4: real loops
    dev = ROOT.parent / 'device-test'
    bundle_page(dev / 'src/index.html', dev / 'index.html')
    goldens = '{' + ', '.join(f'"{v}": ' + (ROOT / f'test/golden/v{v}.json').read_text() for v in (2, 3) if (ROOT / f'test/golden/v{v}.json').exists()) + '}'
    page = (dev / 'index.html').read_text().replace('__GOLDENS__', goldens).replace('__CODEC_CLIPS__', codec_clips())
    (dev / 'index.html').write_text(page)
