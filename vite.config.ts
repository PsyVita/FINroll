// vitest/config's defineConfig = Vite's, plus the `test` block types.
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  // Relative asset paths, so the built site works from any folder —
  // e.g. https://<user>.github.io/finroll/ on GitHub Pages — without knowing the repo name.
  base: './',
  plugins: [preact()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node', // core/ and render/ math must not need a DOM
  },
});
