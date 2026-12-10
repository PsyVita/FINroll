// Where things go in the frame, for each aspect ratio.
//
//  16:9 / 1:1                         9:16 (Shorts)
//  ┌───────────────────────────┐      ┌──────────┐
//  │k│ piano roll               │      │k│ roll    │
//  │e│                     ┌──┐ │      │e│         │
//  │y│                     │🧍│ │      │y│    ┌──┐ │
//  │s│                     │  │ │      │s│    │🧍│ │
//  └─────────────────────┴──┴─┘      ├──────────┤
//   characters stand ON the roll,     │ Shorts UI│ ← kept clear
//   in its bottom corner (no box)     └──────────┘
//
//  Duet: one singer in each bottom corner of the roll.

import { PICTURE_MARGIN } from './characterStage';

export type Rect = { x: number; y: number; w: number; h: number };

/** Where the singers stand: bottom-right corner, both corners (duet), or nowhere. */
export type StageLayout = 'side' | 'duet' | 'off';

/** How tall the characters stand over the roll. */
export type StageSize = 'small' | 'medium' | 'large';

/** Character height as a share of the roll's height, per size. */
const STAGE_HEIGHT: Record<StageSize, number> = { small: 0.42, medium: 0.6, large: 0.82 };

/** Gap kept under the characters' feet, in u (see characterStage.ts). */
export const STAGE_FOOT = 1;

export type Layout = {
  u: number; // 1% of the short side — the unit all sizes are based on
  portrait: boolean;
  keys: Rect;
  roll: Rect;
  /** Where characters stand, ON the roll: one spot for 'side' (bottom right),
   *  two for 'duet' (bottom left and right), none for 'off'. */
  stages: Rect[];
  playX: number;
};

/**
 * @param artAspect  total width ÷ height of the pictures standing in ONE spot
 *                   (0 = no pictures, just badges).
 * @param size       how tall the characters stand, as a share of the roll
 * @param artCount   how many characters share one spot
 */
export function computeLayout(
  w: number,
  h: number,
  stageLayout: StageLayout,
  artAspect = 0,
  size: StageSize = 'medium',
  artCount = 1,
): Layout {
  const u = Math.min(w, h) / 100;
  const portrait = h > w * 1.2;
  const keysW = Math.round(u * 6);

  // The roll always gets the whole frame (minus the Shorts UI zones in 9:16).
  // Characters are not given a box of their own: they stand ON the roll,
  // in its bottom corner(s), drawn on top of the notes.
  const rollArea: Rect = portrait
    ? { x: 0, y: h * 0.07, w, h: h * 0.77 }
    : { x: 0, y: u * 4, w, h: h - u * 8 };

  const stages: Rect[] = [];
  if (stageLayout !== 'off') {
    const spotH = rollArea.h * STAGE_HEIGHT[size];
    // Width the pictures need at that height (+ their side margins); badges
    // (no picture) get a fixed small width each.
    const artH = spotH - u * (STAGE_FOOT + PICTURE_MARGIN.top);
    const sideRoom = u * 2 * PICTURE_MARGIN.side * Math.max(1, artCount);
    const want = artAspect > 0 ? artAspect * artH + sideRoom : u * 14 * Math.max(1, artCount);
    const maxW = (stageLayout === 'duet' ? 0.3 : 0.45) * rollArea.w;
    // Duet: the left singer must stay clear of the playhead and the fish.
    const beforePlayhead = (rollArea.w - keysW) * (portrait ? 0.35 : 0.3) - u * 4;
    const spotW = Math.min(maxW, want, stageLayout === 'duet' ? beforePlayhead : Infinity);
    const y = rollArea.y + rollArea.h - spotH;
    if (stageLayout === 'duet') stages.push({ x: rollArea.x + keysW, y, w: spotW, h: spotH });
    stages.push({ x: rollArea.x + rollArea.w - spotW, y, w: spotW, h: spotH });
  }
  const keys = { x: rollArea.x, y: rollArea.y, w: keysW, h: rollArea.h };
  const roll = { x: rollArea.x + keysW, y: rollArea.y, w: rollArea.w - keysW, h: rollArea.h };
  const playX = roll.x + roll.w * (portrait ? 0.35 : 0.3);
  return { u, portrait, keys, roll, stages, playX };
}
