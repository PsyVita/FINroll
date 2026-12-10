// Where things go in the frame, for each aspect ratio.
//
//  16:9 / 1:1                     9:16 (Shorts)
//  ┌──────────────────┬──────┐    ┌──────────┐
//  │k│ piano roll      │stage │    │k│ roll    │
//  │e│                 │(the  │    │e│         │
//  │y│                 │singer│    │y│         │
//  │s│                 │ art) │    ├──────────┤
//  └──────────────────┴──────┘    │  stage   │
//                                 ├──────────┤
//                                 │ Shorts UI│ ← kept clear (captions/buttons)
//                                 └──────────┘
//
//  Duet: a stage on BOTH sides of the roll, one singer each.
//  ┌──────┬─────────────┬──────┐
//  │singer│k│ piano roll │singer│
//  │  A   │e│            │  B   │
//  └──────┴─────────────┴──────┘

import { PICTURE_MARGIN } from './characterStage';

export type Rect = { x: number; y: number; w: number; h: number };

/** Where the singers' stage goes: beside/below the roll, both sides (duet), or nowhere. */
export type StageLayout = 'side' | 'duet' | 'off';

/** Stage column width: fit the pictures, always slim, or always wide. */
export type StageSize = 'fit' | 'slim' | 'wide';

export type Layout = {
  u: number; // 1% of the short side — the unit all sizes are based on
  portrait: boolean;
  keys: Rect;
  roll: Rect;
  /** One rect for 'side', two (left, right) for 'duet', none for 'off'. */
  stages: Rect[];
  playX: number;
};

/**
 * @param artAspect  total width ÷ height of the pictures standing on ONE stage
 *                   (0 = no pictures). The stage column widens to fit them at
 *                   full height, within limits, so wide art isn't shrunk tiny.
 */
export function computeLayout(
  w: number,
  h: number,
  stageLayout: StageLayout,
  artAspect = 0,
  size: StageSize = 'fit',
  /** How many pictures share one stage (for their side margins). */
  artCount = 1,
): Layout {
  const u = Math.min(w, h) / 100;
  const portrait = h > w * 1.2;
  const keysW = Math.round(u * 6);

  // Column width (share of w) the art needs to stand at full height:
  // art height ≈ stage height minus name tag and margins (~9u).
  // Height a picture gets: stage minus name tag (5u) and the top margin;
  // width adds the side margins of each picture plus the floor inset (4u).
  const artH = (stageH: number) => stageH - u * (5 + PICTURE_MARGIN.top);
  const sideRoom = u * (4 + 2 * PICTURE_MARGIN.side * Math.max(1, artCount));
  const fitArt = (stageH: number, min: number, max: number) =>
    size === 'slim'
      ? min
      : size === 'wide'
        ? max
        : artAspect > 0
          ? Math.min(max, Math.max(min, (artAspect * artH(stageH) + sideRoom) / w))
          : min;

  let rollArea: Rect;
  const stages: Rect[] = [];
  if (stageLayout === 'duet') {
    // Columns on both sides. In 9:16 they share the roll's height and stop
    // above the Shorts UI zone, like everything else.
    const top = portrait ? h * 0.07 : 0;
    const bottom = portrait ? h * 0.84 : h;
    const min = portrait ? 0.19 : w / h > 1.4 ? 0.14 : 0.16;
    const sideW = Math.round(w * fitArt(bottom - top, min, portrait ? 0.3 : 0.26));
    const pad = portrait ? 0 : u * 4;
    rollArea = { x: sideW, y: top + pad, w: w - 2 * sideW, h: bottom - top - 2 * pad };
    stages.push({ x: 0, y: top, w: sideW, h: bottom - top });
    stages.push({ x: w - sideW, y: top, w: sideW, h: bottom - top });
  } else if (portrait) {
    const withStage = stageLayout === 'side';
    const top = h * 0.07;
    const rollBottom = withStage ? h * 0.67 : h * 0.84;
    rollArea = { x: 0, y: top, w, h: rollBottom - top };
    if (withStage) stages.push({ x: 0, y: rollBottom, w, h: h * 0.84 - rollBottom });
  } else {
    const min = w / h > 1.4 ? 0.17 : 0.22;
    const stageW = stageLayout === 'side' ? Math.round(w * fitArt(h, min, 0.34)) : 0;
    rollArea = { x: 0, y: u * 4, w: w - stageW, h: h - u * 8 };
    if (stageW) stages.push({ x: w - stageW, y: 0, w: stageW, h });
  }

  const keys = { x: rollArea.x, y: rollArea.y, w: keysW, h: rollArea.h };
  const roll = { x: rollArea.x + keysW, y: rollArea.y, w: rollArea.w - keysW, h: rollArea.h };
  const playX = roll.x + roll.w * (portrait ? 0.35 : 0.3);
  return { u, portrait, keys, roll, stages, playX };
}
