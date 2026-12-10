import { mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';
import preact from '@preact/preset-vite';

/**
 * Dev-only helper: POST a PNG data URL to /__snapshot?name=x and it is saved to
 * .snapshots/x.png (gitignored). Lets us review full-resolution frames while
 * working on visuals. Not part of the built website.
 */
function snapshots(): Plugin {
  return {
    name: 'finroll-snapshots',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__snapshot', (req, res) => {
        const name = (
          new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? 'frame'
        ).replace(/[^a-z0-9_-]/gi, '_');
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const dataUrl = Buffer.concat(chunks).toString();
          mkdirSync('.snapshots', { recursive: true });
          writeFileSync(
            `.snapshots/${name}.png`,
            Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'),
          );
          res.end('ok');
        });
      });
    },
  };
}

export default defineConfig({
  // Relative asset paths, so the built site works from any folder —
  // e.g. https://<user>.github.io/finroll/ on GitHub Pages — without knowing the repo name.
  base: './',
  plugins: [preact(), snapshots()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node', // core/ and render/ math must not need a DOM
  },
});
