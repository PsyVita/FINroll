// The character stage: a space in the frame where each singer's artwork lives.
//
// Everyone dances to the beat of the song (from the project's tempo map):
// a bounce that lands on each beat and a sway that alternates left/right.
// Singers who are singing right now dance fully and are opaque; the others
// keep a small groove at reduced opacity. With no artwork loaded, a
// singer gets a riso badge with their initial instead (procedural, no assets).

import { BLICKS_PER_QUARTER } from '../core/svp/types';
import { secondsToBlicks } from '../core/timeline';
import type { Ctx2D } from './engine';
import type { Rect } from './layout';
import { FONT, halftone, INK_NAVY, PAPER } from './riso';
import type { Scene, SceneTrack } from './scene';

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

/**
 * Who appears on stage, at most `max`, in display order.
 * - Singers with artwork come first. In the normal layout, if anyone has art,
 *   only they appear (so you can show just one character).
 * - With `fill` (duet), empty places are filled with the singers that have the
 *   most notes, so neither side is ever blank.
 */
export function pickCast(scene: Scene, max: number, fill = false): SceneTrack[] {
  const byNotes = (a: SceneTrack, b: SceneTrack) => b.track.notes.length - a.track.notes.length;
  const withArt = scene.tracks.filter((st) => st.character).sort(byNotes);
  const others = scene.tracks.filter((st) => !st.character).sort(byNotes);
  const chosen =
    withArt.length > 0 && !fill ? withArt.slice(0, max) : [...withArt, ...others].slice(0, max);
  const keep = new Set(chosen);
  return scene.tracks.filter((st) => keep.has(st));
}

/**
 * Draws `cast` standing side by side in `r`. `rule` puts a dividing line on the
 * edge that touches the piano roll.
 */
export function drawCharacterStage(
  ctx: Ctx2D,
  scene: Scene,
  r: Rect,
  u: number,
  t: number,
  cast: SceneTrack[],
  rule: 'left' | 'right' | null,
) {
  if (cast.length === 0) return;

  // A floor line for everyone to stand on, and name tags below it.
  const tagH = u * 5;
  const floorY = r.y + r.h - tagH;
  ctx.fillStyle = INK_NAVY;
  ctx.fillRect(r.x + u * 2, floorY, r.w - u * 4, u * 0.18);
  if (rule === 'left') ctx.fillRect(r.x, r.y, u * 0.18, r.h);
  if (rule === 'right') ctx.fillRect(r.x + r.w - u * 0.18, r.y, u * 0.18, r.h);

  const slotW = (r.w - u * 4) / cast.length;
  const slotH = floorY - r.y - u * 3;

  // Position in quarter-note beats, following tempo changes. `phase` runs 0→1
  // between beats; 0 is the moment the beat lands.
  const beats = secondsToBlicks(scene.song.tempo, t) / BLICKS_PER_QUARTER;
  const phase = beats - Math.floor(beats);
  const landing = (1 - phase) ** 3; // 1 right on the beat, fading quickly

  cast.forEach((st, i) => {
    const cx = r.x + u * 2 + slotW * (i + 0.5);
    const singing = isSinging(st, t);
    const amp = singing ? 1 : 0.35;
    // Up between beats, down on the beat; squash a little on landing.
    const hop = Math.sin(Math.PI * phase) * u * 1.6 * amp;
    const squash = 0.07 * landing * amp;
    // Sway: one full left-right cycle every two beats, offset per singer so a
    // group doesn't move like a single block.
    const sway = Math.sin(Math.PI * (beats + i * 0.5)) * 0.06 * amp;

    ctx.globalAlpha = singing ? 1 : 0.5;
    if (st.character) {
      const img = st.character;
      const scale = Math.min((slotW * 0.95) / img.width, slotH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      // Transform around the feet, so squash and sway pivot on the floor.
      ctx.save();
      ctx.translate(cx, floorY - hop);
      ctx.rotate(sway);
      ctx.scale(1 + squash, 1 - squash);
      ctx.drawImage(img, -dw / 2, -dh, dw, dh);
      ctx.restore();
    } else {
      // Badge: as big as the slot allows; the singer who is singing is drawn a bit larger.
      const r0 = Math.min(slotW * 0.42, slotH * 0.32) * (singing ? 1 : 0.88);
      drawBadge(ctx, st, cx, floorY - r0 - u * 1.5 - hop, r0, u);
    }

    // Name tag: ink dot + lowercase name.
    // Shrink long names to fit the slot (down to a readable minimum), then
    // shorten with an ellipsis, rather than squashing the letters.
    let name = st.track.name.toLowerCase();
    let fontPx = u * (r.w > r.h ? 2.6 : 2.2);
    const room = () => slotW - fontPx * 1.6;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `800 ${fontPx}px ${FONT}`;
    while (fontPx > u * 1.6 && ctx.measureText(name).width > room()) {
      fontPx *= 0.92;
      ctx.font = `800 ${fontPx}px ${FONT}`;
    }
    if (ctx.measureText(name).width > room()) {
      while (name.length > 1 && ctx.measureText(name + '…').width > room())
        name = name.slice(0, -1);
      name = name.trimEnd() + '…';
    }
    const tw = ctx.measureText(name).width;
    const tagY = floorY + tagH / 2;
    const startX = cx - (tw + fontPx * 1.1) / 2;
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(startX + fontPx * 0.35, tagY, fontPx * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK_NAVY;
    ctx.fillText(name, startX + fontPx * 1.1, tagY);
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
