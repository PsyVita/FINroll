// ESLint flat config.
// Besides normal TypeScript linting, this enforces two architecture rules from PLAN.md §10,
// so they can't be broken by accident:
//   - src/core/   must not touch the DOM (it has to run in workers / Node / tests)
//   - src/render/ must be deterministic (no Math.random, no Date.now) so that
//                 preview and export produce identical pixels.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

const domGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLCanvasElement',
  'localStorage',
  'requestAnimationFrame',
];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', 'fixtures'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...domGlobals.map((name) => ({
          name,
          message: 'src/core/ must not access the DOM (PLAN.md §10).',
        })),
      ],
    },
  },
  {
    files: ['src/render/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use the seeded RNG in render/rng.ts — render must be deterministic.',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'Pass time in as `t` — render must be deterministic.',
        },
        {
          object: 'performance',
          property: 'now',
          message: 'Pass time in as `t` — render must be deterministic.',
        },
      ],
    },
  },
  {
    files: ['tools/**/*.js', '*.config.js', '*.config.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
