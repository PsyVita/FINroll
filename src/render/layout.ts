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

export type Rect = { x: number; y: number; w: number; h: number };

export type Layout = {
  u: number; // 1% of the short side — the unit all sizes are based on
  portrait: boolean;
  keys: Rect;
  roll: Rect;
  stage: Rect | null;
  playX: number;
};

export function computeLayout(w: number, h: number, withStage: boolean): Layout {
  const u = Math.min(w, h) / 100;
  const portrait = h > w * 1.2;
  const keysW = Math.round(u * 6);

  let rollArea: Rect;
  let stage: Rect | null = null;
  if (portrait) {
    const top = h * 0.07;
    const rollBottom = withStage ? h * 0.6 : h * 0.84;
    rollArea = { x: 0, y: top, w, h: rollBottom - top };
    if (withStage) stage = { x: 0, y: rollBottom, w, h: h * 0.84 - rollBottom };
  } else {
    const stageW = withStage ? Math.round(w * (w / h > 1.4 ? 0.24 : 0.3)) : 0;
    rollArea = { x: 0, y: u * 4, w: w - stageW, h: h - u * 8 };
    if (withStage) stage = { x: w - stageW, y: 0, w: stageW, h };
  }

  const keys = { x: rollArea.x, y: rollArea.y, w: keysW, h: rollArea.h };
  const roll = { x: rollArea.x + keysW, y: rollArea.y, w: rollArea.w - keysW, h: rollArea.h };
  const playX = roll.x + roll.w * (portrait ? 0.35 : 0.3);
  return { u, portrait, keys, roll, stage, playX };
}
