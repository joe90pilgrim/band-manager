import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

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
  plugins: [preact(), offlineShell()],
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
