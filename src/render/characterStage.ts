// The character stage: a space in the frame where each singer's artwork lives.
//
// Singers who are singing right now are drawn fully and hop on every new
// syllable; the others wait at reduced opacity. With no artwork loaded, a
// singer gets a riso badge with their initial instead (procedural, no assets).

import type { Ctx2D } from './engine';
import type { Rect } from './layout';
import { FONT, halftone, INK_NAVY, PAPER } from './riso';
import type { Scene, SceneTrack } from './scene';

const HOP_TIME = 0.28; // s, one hop per syllable

/** Index of the last value <= t in a sorted array, or -1. */
function lastAtOrBefore(arr: Float64Array, t: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid]! <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

function isSinging(st: SceneTrack, t: number): boolean {
  const notes = st.track.notes;
  // Binary search the last note starting before t, then check it (and its neighbour).
  let lo = 0;
  let hi = notes.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid]!.t0 <= t) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (idx < 0) return false;
  // Count short rests (< 0.4 s) inside a phrase as still singing, so it doesn't flicker.
  return t < notes[idx]!.t1 + 0.4;
}

export function drawCharacterStage(ctx: Ctx2D, scene: Scene, r: Rect, u: number, t: number) {
  // Who appears: singers with artwork; if nobody has artwork, every visible singer.
  const withArt = scene.tracks.filter((st) => st.character);
  const cast = (withArt.length > 0 ? withArt : scene.tracks).slice(0, 4);
  if (cast.length === 0) return;

  // A floor line for everyone to stand on, and name tags below it.
  const tagH = u * 5;
  const floorY = r.y + r.h - tagH;
  ctx.fillStyle = INK_NAVY;
  ctx.fillRect(r.x + u * 2, floorY, r.w - u * 4, u * 0.18);
  if (r.x > 0) ctx.fillRect(r.x, r.y, u * 0.18, r.h); // rule between roll and stage

  const slotW = (r.w - u * 4) / cast.length;
  const slotH = floorY - r.y - u * 3;

  cast.forEach((st, i) => {
    const cx = r.x + u * 2 + slotW * (i + 0.5);
    const singing = isSinging(st, t);
    const k = lastAtOrBefore(st.syllableStarts, t);
    const since = k >= 0 ? t - st.syllableStarts[k]! : Infinity;
    const hop = singing && since < HOP_TIME ? Math.sin((Math.PI * since) / HOP_TIME) * u * 1.2 : 0;

    ctx.globalAlpha = singing ? 1 : 0.5;
    if (st.character) {
      const img = st.character;
      const scale = Math.min((slotW * 0.95) / img.width, slotH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, cx - dw / 2, floorY - dh - hop, dw, dh);
    } else {
      // Badge: as big as the slot allows; the singer who is singing is drawn a bit larger.
      const r0 = Math.min(slotW * 0.42, slotH * 0.32) * (singing ? 1 : 0.88);
      drawBadge(ctx, st, cx, floorY - r0 - u * 1.5 - hop, r0, u);
    }

    // Name tag: ink dot + lowercase name.
    const name = st.track.name.toLowerCase();
    const fontPx = u * (r.w > r.h ? 2.6 : 2.2);
    ctx.font = `800 ${fontPx}px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const tw = Math.min(ctx.measureText(name).width, slotW - fontPx * 1.6);
    const tagY = floorY + tagH / 2;
    const startX = cx - (tw + fontPx * 1.1) / 2;
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(startX + fontPx * 0.35, tagY, fontPx * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK_NAVY;
    ctx.fillText(name, startX + fontPx * 1.1, tagY, slotW - fontPx * 1.6);
    ctx.globalAlpha = 1;
  });
}

function drawBadge(ctx: Ctx2D, st: SceneTrack, cx: number, cy: number, r: number, u: number) {
  const dots = halftone(ctx, st.color, u * 0.6);
  ctx.fillStyle = INK_NAVY;
  ctx.globalAlpha *= 0.85;
  ctx.beginPath();
  ctx.arc(cx + u * 0.4, cy + u * 0.4, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha /= 0.85;
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  if (dots) {
    dots.setTransform(new DOMMatrix());
    ctx.fillStyle = dots;
    ctx.fill();
  }
  ctx.strokeStyle = st.color;
  ctx.lineWidth = u * 0.4;
  ctx.stroke();
  ctx.fillStyle = INK_NAVY;
  ctx.font = `800 ${r * 1.05}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const initial = [...st.track.name.replace(/^[\d\s]+/, '')][0]?.toUpperCase() ?? '?';
  ctx.fillText(initial, cx, cy + r * 0.05);
}
