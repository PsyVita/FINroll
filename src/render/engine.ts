// The renderer entry point (PLAN.md §7.1).
//
// Contract: render() is PURE. Given the same settings and the same time `t`,
// it must draw the same pixels. That's what lets the live preview and the
// MP4 export match exactly. So: no Math.random, no Date.now (ESLint blocks
// both in this folder) — anything time-dependent is computed from `t`.
//
// M0 only draws a test card to prove the canvas, sizing and time flow work.
// The Song argument and real layers arrive in M1/M2.

export type RenderSettings = {
  width: number;
  height: number;
};

// Accept both on-screen and offscreen contexts: the exporter (M4) and the
// headless CLI may render into an OffscreenCanvas.
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function render(ctx: Ctx2D, settings: RenderSettings, t: number): void {
  const { width: w, height: h } = settings;
  const u = Math.min(w, h) / 100; // 1 "unit" = 1% of the short side, keeps sizes consistent across aspects

  // Background
  ctx.fillStyle = '#0d1b2a';
  ctx.fillRect(0, 0, w, h);

  // Grid lines every 10 units, scrolling left with time (stand-in for the piano roll).
  const spacing = 10 * u;
  const scroll = (t * 20 * u) % spacing;
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = Math.max(1, u * 0.15);
  ctx.beginPath();
  for (let x = -scroll; x < w; x += spacing) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 0; y < h; y += spacing) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  // A wavy "pitch line" so motion is obvious.
  ctx.strokeStyle = '#4cc9f0';
  ctx.lineWidth = u * 0.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = 0; x <= w; x += u) {
    const y = h / 2 + Math.sin(x / (12 * u) + t * 2) * 12 * u;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Playhead
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillRect(w * 0.3, 0, Math.max(1, u * 0.3), h);

  // Labels
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${8 * u}px system-ui, sans-serif`;
  ctx.fillText('finroll', w / 2, h * 0.2);
  ctx.font = `${3.5 * u}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(`${w}×${h}  ·  t = ${t.toFixed(2)} s`, w / 2, h * 0.2 + 8 * u);
}
