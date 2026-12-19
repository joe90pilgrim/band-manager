import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, relative, sep } from 'node:path';

/**
 * The audio banks live in code/bank. Serve the ones the game plays (drums, vocals, the round 3 sound) at /bank/
 * while developing, and copy them into dist/bank once the build is done. The copy comes after the offline shell
 * is listed, so the app shell stays small: banks are fetched when a song needs them.
 */
function musicBanks(): Plugin {
  const root = fileURLToPath(new URL('../code/bank', import.meta.url));
  const wanted = (name: string) => /^rm-(proc|vocals|drums-[a-z]+)-\d+$/.test(name);
  const TYPES: Record<string, string> = { '.json': 'application/json', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
  let outDir = 'dist', building = false;
  return {
    name: 'rm-music-banks',
    configResolved(c) { outDir = c.build.outDir; building = c.command === 'build'; },
    configureServer(server) {
      server.middlewares.use('/bank', (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? '').split('?')[0])).replace(/^[\\/]+/, '');
        const file = join(root, rel);
        if (rel.startsWith('..') || !wanted(rel.split(sep)[0]) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
    closeBundle() {
      if (!building) return;
      for (const name of readdirSync(root)) if (wanted(name)) cpSync(join(root, name), join(outDir, 'bank', name), { recursive: true });
    },
  };
}

/** After the build: list every shipped file in dist/sw.js so the app shell can be saved for offline use. */
function offlineShell(): Plugin {
  let outDir = 'dist';
  return {
    name: 'rm-offline-shell',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    writeBundle() {
      const files: string[] = [];
      const walk = (d: string) => {
        for (const n of readdirSync(d)) {
          const f = join(d, n);
          if (statSync(f).isDirectory()) walk(f); else files.push('/' + relative(outDir, f).split('\\').join('/'));
        }
      };
      walk(outDir);
      const list = files.filter((f) => f !== '/sw.js').sort();
      const hash = createHash('sha256');
      for (const f of list) hash.update(f).update(readFileSync(join(outDir, f)));
      const swPath = join(outDir, 'sw.js');
      const out = readFileSync(swPath, 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__PRECACHE__', JSON.stringify(['/', ...list]));
      writeFileSync(swPath, out);
    },
  };
}

export default defineConfig({
  plugins: [preact(), offlineShell(), musicBanks()],
  resolve: {
    alias: [
      { find: '@music', replacement: fileURLToPath(new URL('../code/src', import.meta.url)) },
      // The music renderers import the compiled generators from code/dist (gitignored). Point them at the
      // TypeScript sources instead, so the game builds from a fresh checkout without `python3 build.py`.
      { find: /^\.\.\/\.\.\/dist\/gen\/(.+)\.mjs$/, replacement: fileURLToPath(new URL('../code/src/gen/', import.meta.url)) + '$1.mts' },
    ],
  },
  server: { fs: { allow: ['..'] } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
  },
});
