// The renderer entry point (PLAN.md §7.1).
//
// Contract: render() is PURE. Given the same scene, settings and time `t`, it
// must draw the same pixels. That's what lets the live preview and the MP4
// export match exactly. So: no Math.random, no Date.now (ESLint blocks both in
// this folder) — anything time-dependent is computed from `t`.

import type { CameraMode } from './camera';
import { drawClassicRoll, drawFish } from './classicRoll';
import type { DanceWho } from './characterStage';
import type { BeatParams, DanceStyle } from './dance';
import type { StageLayout, StageSize } from './layout';
import type { LyricStyle } from './lyrics';
import { FONT, INK_NAVY, PAPER, RISO_INKS } from './riso';
import type { Scene } from './scene';

export type RenderSettings = {
  width: number;
  height: number;
  /** Seconds of song visible across the roll. Default depends on orientation. */
  secondsVisible?: number;
  /** How lyrics are shown: 'below' (default), 'inside', 'pop', 'caption' or 'off'. */
  lyricStyle?: LyricStyle;
  /** Debug overlay: SynthV 2 pitch-tool handles as dots. */
  showPitchHandles?: boolean;
  /** 'hold' (default) stays still and moves between phrases; 'fixed' never moves. */
  cameraMode?: CameraMode;
  /** Space for the singers' artwork: 'side' (default), 'duet' (both sides) or 'off'. */
  stageLayout?: StageLayout;
  /** How the stage characters dance: 'auto' picks moves from the tempo. */
  danceStyle?: DanceStyle;
  /** Size of the dance moves (1 = normal). */
  danceAmount?: number;
  danceWho?: DanceWho;
  /** Knobs for the adjustable bounce/bob (danceStyle 'beat'). */
  beatParams?: BeatParams;
  /** Character panel width: fit the pictures (default), slim or wide. */
  stageSize?: StageSize;
};

// Accept both on-screen and offscreen contexts: the exporter (M4) and the
// headless CLI may render into an OffscreenCanvas.
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Draws one frame. `t` is song time in seconds. */
export function render(ctx: Ctx2D, scene: Scene | null, settings: RenderSettings, t: number) {
  if (scene) drawClassicRoll(ctx, scene, settings, t);
  else drawEmpty(ctx, settings);
}

function drawEmpty(ctx: Ctx2D, { width: w, height: h }: RenderSettings) {
  const u = Math.min(w, h) / 100;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = INK_NAVY;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${8 * u}px ${FONT}`;
  drawFish(ctx, w / 2, h / 2 - 15 * u, 6 * u, 0, RISO_INKS[0]!, 0);
  ctx.fillText('FINroll', w / 2, h / 2 - 4 * u);
  ctx.font = `500 ${3 * u}px ${FONT}`;
  ctx.globalAlpha = 0.6;
  ctx.fillText('Open a .svp to begin', w / 2, h / 2 + 4 * u);
  ctx.globalAlpha = 1;
}
