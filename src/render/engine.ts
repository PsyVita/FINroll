// The renderer entry point (PLAN.md §7.1).
//
// Contract: render() is PURE. Given the same scene, settings and time `t`, it
// must draw the same pixels. That's what lets the live preview and the MP4
// export match exactly. So: no Math.random, no Date.now (ESLint blocks both in
// this folder) — anything time-dependent is computed from `t`.

import { drawClassicRoll } from './classicRoll';
import type { Scene } from './scene';

export type RenderSettings = {
  width: number;
  height: number;
  /** Seconds of song visible across the roll. Default depends on orientation. */
  secondsVisible?: number;
  showLyrics?: boolean;
  /** Debug overlay: SynthV 2 pitch-tool handles as red dots. */
  showPitchHandles?: boolean;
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
  ctx.fillStyle = '#15171c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${8 * u}px system-ui, sans-serif`;
  ctx.fillText('finroll', w / 2, h / 2 - 4 * u);
  ctx.font = `${3 * u}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('Open a .svp to begin', w / 2, h / 2 + 4 * u);
}
