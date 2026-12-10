// The "riso print" look used by Classic Roll.
//
// Risograph printers lay down one flat ink at a time, so prints have a few
// recognisable traits we borrow: a small set of bright spot inks, halftone
// dots for lighter areas, slightly misaligned layers, and paper grain.
// Ink colours are the names/hex values riso studios publish for their drums.

import { mulberry32 } from './rng';

export const PAPER = '#e8ecf1';
export const INK_NAVY = '#1d2b53'; // the "black" ink: lines, text, keys

/** Spot inks, assigned to singers in display order. */
export const RISO_INKS = [
  '#0078bf', // Blue
  '#ff48b0', // Fluorescent Pink
  '#00838a', // Teal
  '#ff6c2f', // Orange
  '#765ba7', // Purple
  '#ffb511', // Sunflower
  '#00a95c', // Green
  '#ff665e', // Bright Red
  '#3255a4', // Medium Blue
  '#e45d50', // Brick
];

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const patternCache = new Map<string, CanvasPattern>();

/** A tile of halftone dots in one ink. Cached: the same inputs always give the same tile. */
export function halftone(ctx: Ctx, ink: string, spacing: number): CanvasPattern | null {
  const size = Math.max(4, Math.round(spacing));
  const key = `${ink}|${size}`;
  let pat = patternCache.get(key);
  if (!pat) {
    const tile = new OffscreenCanvas(size, size);
    const g = tile.getContext('2d')!;
    g.fillStyle = ink;
    // Two dots per tile on a diagonal = the classic 45° halftone screen.
    const r = size * 0.24;
    g.beginPath();
    g.arc(size * 0.25, size * 0.25, r, 0, Math.PI * 2);
    g.arc(size * 0.75, size * 0.75, r, 0, Math.PI * 2);
    g.fill();
    pat = ctx.createPattern(tile, 'repeat') ?? undefined;
    if (!pat) return null;
    patternCache.set(key, pat);
  }
  return pat;
}

let grainTile: OffscreenCanvas | null = null;

/** Paper grain: a fixed tile of faint specks from a seeded RNG (same every frame). */
export function paperGrain(ctx: Ctx): CanvasPattern | null {
  if (!grainTile) {
    grainTile = new OffscreenCanvas(256, 256);
    const g = grainTile.getContext('2d')!;
    const rand = mulberry32(1987);
    for (let i = 0; i < 2600; i++) {
      const dark = rand() < 0.7;
      g.fillStyle = dark ? 'rgba(29,43,83,0.06)' : 'rgba(255,255,255,0.35)';
      g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 1.5, 1 + rand() * 1.5);
    }
  }
  return ctx.createPattern(grainTile, 'repeat');
}

/** Lyric/label font. M PLUS Rounded 1c covers Latin + Japanese (SIL OFL, see ASSETS.md). */
export const FONT = '"M PLUS Rounded 1c", system-ui, sans-serif';
