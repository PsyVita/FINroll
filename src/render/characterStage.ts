// The character stage: a space in the frame where each singer's artwork lives.
//
// Everyone dances to the beat of the song (from the project's tempo map); the
// moves depend on the tempo — see dance.ts. Singers who are singing dance
// fully and are opaque; the others keep a small groove at reduced opacity. With no artwork loaded, a
// singer gets a riso badge with their initial instead (procedural, no assets).

import { BLICKS_PER_QUARTER } from '../core/svp/types';
import { bpmAt, secondsToBlicks } from '../core/timeline';
import { dancePose, type BeatParams, type DanceStyle, type Pose } from './dance';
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
export type StageOptions = {
  dance: DanceStyle;
  /** Flip the dance left/right (the right-hand singer in a duet mirrors the left). */
  mirror: boolean;
  /** Size of the moves: 1 = normal, 0.5 = small, 1.6 = big. */
  amount: number;
  /** Who dances: everyone (singers bigger), only whoever is singing, or all equally. */
  who: DanceWho;
  /** Knobs for the adjustable bounce/bob ('beat' style). */
  beat?: BeatParams;
};

/**
 * Limits a pose so a picture of size dw×dh (standing on its feet) stays within
 * `side` px of room left/right and `top` px above. Tilting a tall picture
 * swings its top sideways by dh·sin(rot), so tall art gets less tilt.
 */
export function keepInside(
  p: Pose,
  u: number,
  dw: number,
  dh: number,
  side: number,
  top: number,
): Pose {
  const room = side * 0.95;
  const dxPx = Math.max(-room, Math.min(room, p.dx * u));
  const left = room - Math.abs(dxPx); // what's left for tilt and widening
  const maxRot = Math.asin(Math.min(1, left / Math.max(1, dh)));
  const rot = Math.max(-maxRot, Math.min(maxRot, p.rot));
  const sideAfterTilt = Math.max(0, left - Math.abs(Math.sin(rot)) * dh);
  const sx = Math.min(p.sx, 1 + (2 * sideAfterTilt) / Math.max(1, dw));
  const sy = Math.min(p.sy, 1 + (top * 0.5) / Math.max(1, dh));
  const lift = Math.max(0, top * 0.95 - (sy - 1) * dh); // room left above
  const dyPx = Math.max(-lift, p.dy * u);
  return { dx: dxPx / u, dy: dyPx / u, rot, sx, sy };
}

/** Space kept around pictures, in layout units (u). layout.ts uses it too. */
export const PICTURE_MARGIN = { top: 7, side: 2.5 };

export type DanceWho = 'singers-more' | 'singers-only' | 'everyone';

/**
 * How much a singer is singing at time t, 0…1, ramping over 0.3 s instead of
 * switching on/off (so the dance and the fade never jump).
 */
function singingAmount(st: SceneTrack, t: number): number {
  let n = 0;
  for (let k = 0; k < 4; k++) if (isSinging(st, t - k * 0.1)) n++;
  return n / 4;
}

export function drawCharacterStage(
  ctx: Ctx2D,
  scene: Scene,
  r: Rect,
  u: number,
  t: number,
  cast: SceneTrack[],
  rule: 'left' | 'right' | null,
  opts: StageOptions,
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
  // Breathing room around each picture: space above for jumps and lifts,
  // and a gap at the sides so art never touches the panel edge or a neighbour.
  const ART_TOP = u * PICTURE_MARGIN.top;
  // If the bounce/bob is set to sway or tilt, leave room for it at the sides
  // (the picture gets a little smaller) so the slider visibly does something.
  const artHApprox = floorY - r.y - ART_TOP;
  const beatRoom =
    opts.dance === 'beat' && opts.beat
      ? opts.beat.sway * u + Math.sin(opts.beat.tilt) * artHApprox
      : 0;
  const ART_SIDE = Math.min(Math.max(u * PICTURE_MARGIN.side, beatRoom * 1.05), slotW * 0.22);

  // Where we are in the music: quarter-note beats (following tempo changes),
  // the tempo now, and the beats per bar from the time signature.
  const { tempo, meter } = scene.song;
  const blick = secondsToBlicks(tempo, t);
  const beats = blick / BLICKS_PER_QUARTER;
  const bpm = bpmAt(tempo, t);
  let seg = meter.segments[0];
  for (const m of meter.segments) if (m.blick <= blick) seg = m;
  const beatsPerBar = seg ? (seg.numerator * 4) / seg.denominator : 4;

  cast.forEach((st, i) => {
    const cx = r.x + u * 2 + slotW * (i + 0.5);
    const sing = singingAmount(st, t);
    // Neighbours mirror each other, which reads as choreography, not copies.
    // Singers dance fully; resting singers barely move.
    const base =
      opts.who === 'everyone' ? 1 : opts.who === 'singers-only' ? sing : 0.2 + 0.8 * sing;
    const amp = base * opts.amount;
    const mirror = opts.mirror !== (i % 2 === 1);
    const raw = dancePose(opts.dance, beats, beatsPerBar, bpm, amp, mirror, opts.beat);

    // Size first (as tall as the stage allows, inside the margins)…
    let dw: number;
    let dh: number;
    let r0 = 0;
    if (st.character) {
      const img = st.character;
      const scale = Math.min(
        (slotW - ART_SIDE * 2) / img.width,
        (floorY - r.y - ART_TOP) / img.height,
      );
      dw = img.width * scale;
      dh = img.height * scale;
    } else {
      // Badge: as big as the slot allows; grows a little while singing.
      r0 = Math.min(slotW * 0.42, slotH * 0.32) * (0.88 + 0.12 * sing);
      dw = dh = r0 * 2 + u * 1.5;
    }
    // …then keep the move inside the panel: no part of the picture may leave
    // its margin, whatever the dance does.
    const pose = keepInside(raw, u, dw, dh, ART_SIDE, ART_TOP);

    ctx.globalAlpha = st.character ? 1 : 0.6 + 0.4 * sing;
    // Transform around the feet, so tilt and squash pivot on the floor.
    ctx.save();
    ctx.translate(cx + pose.dx * u, floorY + pose.dy * u);
    ctx.rotate(pose.rot);
    ctx.scale(pose.sx, pose.sy);
    if (st.character) ctx.drawImage(st.character, -dw / 2, -dh, dw, dh);
    else drawBadge(ctx, st, 0, -r0 - u * 1.5, r0, u);
    ctx.restore();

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
