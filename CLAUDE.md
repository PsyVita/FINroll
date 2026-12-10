# finroll — notes for Claude Code

**Read `PLAN.md` first.** It is the source of truth for goals, architecture and milestones.

## Conventions

- TypeScript strict mode. Prefer clear code over clever code; comment the _why_.
  The owner is a student who wants to understand and maintain this code.
- `src/core/` — pure logic, **no DOM access** (enforced by ESLint).
- `src/render/` — deterministic: **no `Math.random`, no `Date.now`** (enforced by ESLint). Use `render/rng.ts`.
- `src/ui/` — Preact components. `src/export/` — WebCodecs exporter.
- Tests live in `tests/` (Vitest). Focus on parser and timing math.
- **No generative AI** in the product or its bundled assets. Every bundled font/texture goes in `ASSETS.md`.
- When fixtures contradict PLAN.md §4, update §4 and tell the user.
- Small commits; each milestone summary explains what changed and how to try it.

## Commands

- `npm run dev` — dev server
- `npm test` — Vitest (watch: `npm run test:watch`)
- `npm run lint` / `npm run format`
- `npm run typecheck`
- `npm run build`
