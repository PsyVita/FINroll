// vitest/config's defineConfig = Vite's, plus the `test` block types.
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node', // core/ and render/ math must not need a DOM
  },
});
