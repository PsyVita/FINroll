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

export type Rect = { x: number; y: number; w: number; h: number };

/** Where the singers' stage goes: beside/below the roll, both sides (duet), or nowhere. */
export type StageLayout = 'side' | 'duet' | 'off';

export type Layout = {
  u: number; // 1% of the short side — the unit all sizes are based on
  portrait: boolean;
  keys: Rect;
  roll: Rect;
  /** One rect for 'side', two (left, right) for 'duet', none for 'off'. */
  stages: Rect[];
  playX: number;
};

export function computeLayout(w: number, h: number, stageLayout: StageLayout): Layout {
  const u = Math.min(w, h) / 100;
  const portrait = h > w * 1.2;
  const keysW = Math.round(u * 6);

  let rollArea: Rect;
  const stages: Rect[] = [];
  if (stageLayout === 'duet') {
    // Columns on both sides. In 9:16 they share the roll's height and stop
    // above the Shorts UI zone, like everything else.
    const sideW = Math.round(w * (portrait ? 0.19 : w / h > 1.4 ? 0.14 : 0.16));
    const top = portrait ? h * 0.07 : 0;
    const bottom = portrait ? h * 0.84 : h;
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
    const stageW = stageLayout === 'side' ? Math.round(w * (w / h > 1.4 ? 0.17 : 0.22)) : 0;
    rollArea = { x: 0, y: u * 4, w: w - stageW, h: h - u * 8 };
    if (stageW) stages.push({ x: w - stageW, y: 0, w: stageW, h });
  }

  const keys = { x: rollArea.x, y: rollArea.y, w: keysW, h: rollArea.h };
  const roll = { x: rollArea.x + keysW, y: rollArea.y, w: rollArea.w - keysW, h: rollArea.h };
  const playX = roll.x + roll.w * (portrait ? 0.35 : 0.3);
  return { u, portrait, keys, roll, stages, playX };
}
