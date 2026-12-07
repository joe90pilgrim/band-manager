import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [preact()],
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
