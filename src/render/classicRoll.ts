// "Classic Roll" (PLAN.md §7.4 #1), riso-print edition: a SynthV-style piano
// roll scrolling right to left past a fixed playhead.
//
// How a note reads over time:
//   upcoming → halftone dots in the singer's ink, with an ink outline
//   being sung → fills with solid ink from the left as the playhead crosses it
//   sung → solid ink with a slightly offset navy layer (riso misregistration)
// A small fish in the singer's ink rides the pitch line at the playhead.
//
// Pure: everything is computed from (scene, settings, t). t is SONG time.

import { midiName } from '../core/music';
import { beatBlicks, blicksToSeconds, secondsToBlicks } from '../core/timeline';
import { cameraRange } from './camera';
import { drawCharacterStage } from './characterStage';
import type { Ctx2D, RenderSettings } from './engine';
import { computeLayout } from './layout';
import { FONT, halftone, INK_NAVY, PAPER, paperGrain } from './riso';
import type { Scene, SceneTrack } from './scene';

const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);

/** First note that could still be visible at time `from` (binary search). */
function firstVisible(st: SceneTrack, from: number): number {
  const notes = st.track.notes;
  const target = from - st.maxNoteLen;
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid]!.t0 < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function drawClassicRoll(ctx: Ctx2D, scene: Scene, s: RenderSettings, t: number) {
  const { width: w, height: h } = s;
  const L = computeLayout(w, h, s.showStage !== false);
  const { u, roll, keys, playX } = L;

  const secondsVisible = s.secondsVisible ?? (L.portrait ? 3.6 : 5.5);
  const pxPerSec = roll.w / secondsVisible;
  const xOf = (time: number) => playX + (time - t) * pxPerSec;
  const tLeft = t - (playX - roll.x) / pxPerSec;
  const tRight = t + (roll.x + roll.w - playX) / pxPerSec;

  const [camLo, camHi] =
    s.cameraMode === 'fixed'
      ? [scene.lo - 1.5, scene.hi + 1.5]
      : cameraRange(scene.shots, t, [scene.lo, scene.hi]);
  const laneH = roll.h / (camHi - camLo + 1);
  const yOf = (midi: number) => roll.y + (camHi - midi + 0.5) * laneH; // center of a pitch row
  const mLo = Math.floor(camLo - 1);
  const mHi = Math.ceil(camHi + 1);

  // --- Paper -----------------------------------------------------------------
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  const grain = paperGrain(ctx);
  if (grain) {
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(roll.x, roll.y, roll.w, roll.h);
  ctx.clip();

  // --- Lanes: a faint navy wash on black-key rows, a hairline under each C ----
  for (let m = mLo; m <= mHi; m++) {
    const y = yOf(m) - laneH / 2;
    if (isBlackKey(m)) {
      ctx.fillStyle = 'rgba(29,43,83,0.045)';
      ctx.fillRect(roll.x, y, roll.w, laneH);
    }
    if (((m % 12) + 12) % 12 === 0) {
      ctx.fillStyle = 'rgba(29,43,83,0.14)';
      ctx.fillRect(roll.x, y + laneH - u * 0.06, roll.w, u * 0.12);
    }
  }

  // --- Bars (full lines) and beats (short ticks at top and bottom) ------------
  const { tempo, meter } = scene.song;
  for (let si = 0; si < meter.segments.length; si++) {
    const seg = meter.segments[si]!;
    const segEnd = meter.segments[si + 1]?.blick ?? Infinity;
    const beat = beatBlicks(seg.denominator);
    const b0 = Math.max(seg.blick, secondsToBlicks(tempo, tLeft));
    const b1 = Math.min(segEnd, secondsToBlicks(tempo, tRight));
    let k = Math.ceil((b0 - seg.blick) / beat);
    for (let b = seg.blick + k * beat; b <= b1; b = seg.blick + ++k * beat) {
      const x = xOf(blicksToSeconds(tempo, b));
      ctx.fillStyle = INK_NAVY;
      if (k % seg.numerator === 0) {
        ctx.globalAlpha = 0.16;
        ctx.fillRect(x, roll.y, u * 0.12, roll.h);
      } else {
        ctx.globalAlpha = 0.3;
        ctx.fillRect(x, roll.y, u * 0.12, u * 0.9);
        ctx.fillRect(x, roll.y + roll.h - u * 0.9, u * 0.12, u * 0.9);
      }
    }
  }
  ctx.globalAlpha = 1;

  // --- Notes -----------------------------------------------------------------
  const nh = laneH * 0.78;
  const radius = Math.min(nh / 2, u * 0.7);
  const misreg = u * 0.22; // how far the navy layer is "off register"
  // Halftone dots must scroll WITH the notes, so shift the pattern by the scroll amount.
  const dotSpacing = u * 0.6;
  const patShift = (((-t * pxPerSec) % dotSpacing) + dotSpacing) % dotSpacing;

  for (const st of scene.tracks) {
    const notes = st.track.notes;
    const dots = halftone(ctx, st.color, dotSpacing);
    dots?.setTransform(new DOMMatrix().translate(patShift, 0));
    for (let i = firstVisible(st, tLeft); i < notes.length; i++) {
      const n = notes[i]!;
      if (n.t0 > tRight) break;
      if (n.t1 < tLeft) continue;
      const x0 = xOf(n.t0);
      const x1 = Math.max(x0 + u * 0.4, xOf(n.t1) - u * 0.12);
      const y = yOf(n.midi) - nh / 2;
      const sungTo = Math.min(x1, Math.max(x0, playX)); // x up to which the note is filled

      const shape = () => {
        ctx.beginPath();
        ctx.roundRect(x0, y, x1 - x0, nh, radius);
      };

      // Unsung part: dots + outline.
      if (sungTo < x1) {
        if (dots) {
          ctx.fillStyle = dots;
          shape();
          ctx.fill();
        }
        ctx.strokeStyle = st.color;
        ctx.lineWidth = Math.max(2, u * 0.22);
        shape();
        ctx.stroke();
      }
      // Sung part: navy layer slightly off register, then solid ink.
      if (sungTo > x0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0 - misreg, y - misreg, sungTo - x0 + misreg * 2, nh + misreg * 3);
        ctx.clip();
        ctx.fillStyle = INK_NAVY;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.roundRect(x0 + misreg, y + misreg, x1 - x0, nh, radius);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = st.color;
        shape();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // --- Pitch lines: solid ink behind the playhead, faint ahead of it ----------
  // The line overprints like a real riso layer: multiply darkens the note under
  // it (navy over blue = deep blue) instead of covering it like a strikethrough.
  ctx.globalCompositeOperation = 'multiply';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const st of scene.tracks) {
    const { pitch } = st;
    const i0 = Math.max(0, Math.floor((tLeft - pitch.start) * pitch.rate));
    const iPlay = Math.floor((t - pitch.start) * pitch.rate);
    const i1 = Math.min(pitch.midi.length - 1, Math.ceil((tRight - pitch.start) * pitch.rate));
    const strokeRange = (a: number, b: number, width: number, alpha: number) => {
      ctx.strokeStyle = INK_NAVY;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.beginPath();
      let pen = false;
      for (let i = a; i <= b; i++) {
        const v = pitch.midi[i];
        if (v === undefined || Number.isNaN(v)) {
          pen = false;
          continue;
        }
        const x = xOf(pitch.start + i / pitch.rate);
        if (pen) ctx.lineTo(x, yOf(v));
        else ctx.moveTo(x, yOf(v));
        pen = true;
      }
      ctx.stroke();
    };
    strokeRange(i0, Math.min(iPlay + 1, i1), Math.max(2, u * 0.34), 0.9);
    strokeRange(Math.max(i0, iPlay), i1, Math.max(1, u * 0.16), 0.35);
    ctx.globalAlpha = 1;

    if (s.showPitchHandles) {
      ctx.fillStyle = '#ff48b0';
      for (const pc of st.track.pitchControls) {
        if (pc.t < tLeft || pc.t > tRight) continue;
        ctx.beginPath();
        ctx.arc(xOf(pc.t), yOf(pc.midi), u * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.globalCompositeOperation = 'source-over';

  // --- Lyrics, set under the notes in navy ------------------------------------
  if (s.showLyrics !== false) {
    const fontPx = Math.max(12, Math.min(laneH * 0.95, u * (L.portrait ? 3.4 : 2.6)));
    ctx.font = `800 ${fontPx}px ${FONT}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (const st of scene.tracks) {
      const notes = st.track.notes;
      let lastRight = -Infinity; // skip a lyric that would collide with the previous one
      for (let i = firstVisible(st, tLeft); i < notes.length; i++) {
        const n = notes[i]!;
        if (n.t0 > tRight) break;
        if (n.lyricKind !== 'word' || n.t1 < tLeft) continue;
        const x = xOf(n.t0);
        const tw = ctx.measureText(n.lyric).width;
        if (x < lastRight + fontPx * 0.3) continue;
        lastRight = x + tw;
        const active = t >= n.t0 && t < n.t1;
        const ty = yOf(n.midi) + nh / 2 + u * 0.35;
        // A paper patch behind the word keeps it readable when it sits over another note.
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = PAPER;
        ctx.beginPath();
        ctx.roundRect(
          x - fontPx * 0.15,
          ty - fontPx * 0.05,
          tw + fontPx * 0.3,
          fontPx * 1.15,
          fontPx * 0.2,
        );
        ctx.fill();
        ctx.globalAlpha = n.t1 <= t ? 0.45 : active ? 1 : 0.8;
        ctx.fillStyle = INK_NAVY;
        ctx.fillText(n.lyric, x, ty);
      }
    }
    ctx.globalAlpha = 1;
  }

  // --- Playhead: a navy rule with a small notch at the top ---------------------
  ctx.fillStyle = INK_NAVY;
  ctx.fillRect(playX - u * 0.09, roll.y, u * 0.18, roll.h);
  ctx.beginPath();
  ctx.moveTo(playX - u * 0.8, roll.y);
  ctx.lineTo(playX + u * 0.8, roll.y);
  ctx.lineTo(playX, roll.y + u * 1.1);
  ctx.closePath();
  ctx.fill();

  // --- Fish riding each pitch line at the playhead ------------------------------
  for (const st of scene.tracks) {
    const p = st.pitch;
    const at = (time: number) => p.midi[Math.round((time - p.start) * p.rate)];
    const v = at(t);
    if (v === undefined || Number.isNaN(v)) continue;
    // Tilt the fish along the pitch slope (looking 40 ms either side).
    const before = at(t - 0.04);
    const after = at(t + 0.04);
    const dy =
      before !== undefined && after !== undefined && !Number.isNaN(before) && !Number.isNaN(after)
        ? yOf(after) - yOf(before)
        : 0;
    const angle = Math.max(-0.6, Math.min(0.6, Math.atan2(dy, 0.08 * pxPerSec)));
    drawFish(ctx, playX, yOf(v), u * 2, angle, st.color, t);
  }
  ctx.restore(); // end roll clip

  // --- Piano keys ----------------------------------------------------------------
  ctx.save();
  ctx.beginPath();
  ctx.rect(keys.x, keys.y, keys.w, keys.h);
  ctx.clip();
  ctx.fillStyle = '#f6f7f9';
  ctx.fillRect(keys.x, keys.y, keys.w, keys.h);
  ctx.font = `800 ${Math.max(9, Math.min(laneH * 0.55, u * 1.5))}px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let m = mLo; m <= mHi; m++) {
    const y = yOf(m) - laneH / 2;
    if (isBlackKey(m)) {
      ctx.fillStyle = INK_NAVY;
      ctx.fillRect(keys.x, y + laneH * 0.1, keys.w * 0.62, laneH * 0.8);
    } else if (isBlackKey(m + 1) || ((m % 12) + 12) % 12 === 11 || ((m % 12) + 12) % 12 === 4) {
      ctx.fillStyle = 'rgba(29,43,83,0.18)';
      ctx.fillRect(keys.x, y, keys.w, u * 0.08);
    }
    if (((m % 12) + 12) % 12 === 0) {
      ctx.fillStyle = INK_NAVY;
      ctx.fillText(midiName(m), keys.x + keys.w - u * 0.4, y + laneH / 2);
    }
  }
  ctx.fillStyle = INK_NAVY;
  ctx.fillRect(keys.x + keys.w - u * 0.12, keys.y, u * 0.12, keys.h);
  ctx.restore();

  if (L.stage) drawCharacterStage(ctx, scene, L.stage, u, t);
}

/** A small round fish, nose pointing right (towards what is about to be sung). */
function drawFish(
  ctx: Ctx2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  ink: string,
  t: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const wag = Math.sin(t * Math.PI * 2 * 2.2) * 0.35; // tail wag, 2.2 times a second
  // Tail
  ctx.save();
  ctx.translate(-size * 0.75, 0);
  ctx.rotate(wag);
  ctx.beginPath();
  ctx.moveTo(size * 0.15, 0);
  ctx.lineTo(-size * 0.75, -size * 0.6);
  ctx.lineTo(-size * 0.75, size * 0.6);
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.restore();
  // Off-register navy body, then ink body
  ctx.fillStyle = INK_NAVY;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.ellipse(size * 0.18, size * 0.18, size, size * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(0, 0, size, size * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  // Eye
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.arc(size * 0.45, -size * 0.15, size * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK_NAVY;
  ctx.beginPath();
  ctx.arc(size * 0.52, -size * 0.15, size * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
