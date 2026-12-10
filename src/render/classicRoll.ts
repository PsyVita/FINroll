// "Classic Roll" (PLAN.md §7.4 #1): a SynthV-style piano roll scrolling right
// to left past a fixed playhead, with the pitch line and lyrics on the notes.
//
// Pure: everything is computed from (scene, settings, t). Time t is SONG time
// in seconds (the sync offset has already been applied by the caller).

import { midiName } from '../core/music';
import { blicksToSeconds, secondsToBlicks, beatBlicks } from '../core/timeline';
import { cameraRange } from './camera';
import type { Ctx2D, RenderSettings } from './engine';
import type { Scene, SceneTrack } from './scene';

const C = {
  bg: '#15171c',
  laneBlack: 'rgba(0,0,0,0.22)',
  octaveLine: 'rgba(255,255,255,0.10)',
  barLine: 'rgba(255,255,255,0.22)',
  beatLine: 'rgba(255,255,255,0.06)',
  keyWhite: '#d9dce1',
  keyBlack: '#2a2d33',
  keyLabel: '#55595f',
  playhead: 'rgba(255,255,255,0.85)',
  text: '#ffffff',
};

const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);

/** Find the first note that could still be visible at time `from` (binary search). */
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

/** Mix a hex color toward white by `amount` (0..1). */
function lighten(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

export function drawClassicRoll(ctx: Ctx2D, scene: Scene, s: RenderSettings, t: number) {
  const { width: w, height: h } = s;
  const u = Math.min(w, h) / 100; // 1% of the short side
  const portrait = h > w;

  // --- Layout --------------------------------------------------------------
  const keysW = Math.round(u * 6);
  const top = Math.round(portrait ? h * 0.12 : u * 8); // room for the legend
  const bottom = Math.round(portrait ? h * 0.12 : u * 4);
  const rollH = h - top - bottom;
  // The camera picks a (fractional) pitch range that follows the notes near t.
  const [camLo, camHi] = cameraRange(scene.bins, t, [scene.lo, scene.hi]);
  const laneH = rollH / (camHi - camLo + 1);
  const mLo = Math.floor(camLo - 1); // integer rows to draw (one extra each side)
  const mHi = Math.ceil(camHi + 1);
  const playX = keysW + (w - keysW) * (portrait ? 0.35 : 0.3);
  const secondsVisible = s.secondsVisible ?? (portrait ? 4 : 7);
  const pxPerSec = (w - keysW) / secondsVisible;
  const xOf = (time: number) => playX + (time - t) * pxPerSec;
  /** y of the CENTER of a pitch (fractional MIDI allowed). */
  const yOf = (midi: number) => top + (camHi - midi + 0.5) * laneH;
  const tLeft = t - (playX - keysW) / pxPerSec;
  const tRight = t + (w - playX) / pxPerSec;

  // --- Background + lanes --------------------------------------------------
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  // Everything in the roll is clipped to its area so partial rows at the
  // edges don't spill into the legend.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, w, rollH);
  ctx.clip();
  for (let m = mLo; m <= mHi; m++) {
    const y = yOf(m) - laneH / 2;
    if (isBlackKey(m)) {
      ctx.fillStyle = C.laneBlack;
      ctx.fillRect(keysW, y, w - keysW, laneH);
    }
    if (((m % 12) + 12) % 12 === 0) {
      ctx.fillStyle = C.octaveLine; // line under each C
      ctx.fillRect(keysW, y + laneH - 1, w - keysW, Math.max(1, u * 0.1));
    }
  }

  // --- Bar and beat lines (from the tempo + meter maps) --------------------
  const { tempo, meter } = scene.song;
  for (let si = 0; si < meter.segments.length; si++) {
    const seg = meter.segments[si]!;
    const segEnd = meter.segments[si + 1]?.blick ?? Infinity;
    const beat = beatBlicks(seg.denominator);
    const b0 = Math.max(seg.blick, secondsToBlicks(tempo, tLeft));
    const b1 = Math.min(segEnd, secondsToBlicks(tempo, tRight));
    let k = Math.ceil((b0 - seg.blick) / beat);
    for (let b = seg.blick + k * beat; b <= b1; b = seg.blick + ++k * beat) {
      const isBar = k % seg.numerator === 0;
      ctx.fillStyle = isBar ? C.barLine : C.beatLine;
      const x = xOf(blicksToSeconds(tempo, b));
      ctx.fillRect(x, top, Math.max(1, u * (isBar ? 0.15 : 0.1)), rollH);
    }
  }

  // --- Notes ---------------------------------------------------------------
  const radius = Math.min(laneH * 0.35, u * 0.8);
  const fontPx = Math.max(10, Math.min(laneH * 0.62, u * 3));
  ctx.font = `600 ${fontPx}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (const st of scene.tracks) {
    const notes = st.track.notes;
    for (let i = firstVisible(st, tLeft); i < notes.length; i++) {
      const n = notes[i]!;
      if (n.t0 > tRight) break;
      if (n.t1 < tLeft) continue;
      const x0 = xOf(n.t0);
      const x1 = xOf(n.t1);
      const y = yOf(n.midi) - laneH / 2 + laneH * 0.08;
      const nh = laneH * 0.84;
      const active = t >= n.t0 && t < n.t1;
      const past = n.t1 <= t;

      ctx.globalAlpha = active ? 1 : past ? 0.45 : 0.75;
      if (active) {
        // One focal point (PLAN.md §8): the note being sung glows.
        ctx.shadowColor = st.color;
        ctx.shadowBlur = u * 2.5;
      }
      ctx.fillStyle = active ? lighten(st.color, 0.25) : st.color;
      ctx.beginPath();
      ctx.roundRect(x0, y, Math.max(2, x1 - x0 - u * 0.15), nh, radius);
      ctx.fill();
      ctx.shadowBlur = 0;

      if (s.showLyrics !== false && n.lyricKind === 'word') {
        ctx.globalAlpha = past ? 0.6 : 1;
        ctx.fillStyle = C.text;
        ctx.fillText(n.lyric, x0 + u * 0.6, y + nh / 2);
      }
    }
  }
  ctx.globalAlpha = 1;

  // --- Pitch lines -----------------------------------------------------------
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const st of scene.tracks) {
    const { pitch } = st;
    const i0 = Math.max(0, Math.floor((tLeft - pitch.start) * pitch.rate));
    const i1 = Math.min(pitch.midi.length - 1, Math.ceil((tRight - pitch.start) * pitch.rate));
    ctx.strokeStyle = lighten(st.color, 0.55);
    ctx.lineWidth = Math.max(1.5, u * 0.35);
    ctx.beginPath();
    let penDown = false;
    for (let i = i0; i <= i1; i++) {
      const v = pitch.midi[i]!;
      if (Number.isNaN(v)) {
        penDown = false;
        continue;
      }
      const x = xOf(pitch.start + i / pitch.rate);
      const y = yOf(v);
      if (penDown) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      penDown = true;
    }
    ctx.stroke();

    if (s.showPitchHandles) {
      ctx.fillStyle = '#ff4d6d';
      for (const pc of st.pitchControls) {
        if (pc.t < tLeft || pc.t > tRight) continue;
        ctx.beginPath();
        ctx.arc(xOf(pc.t), yOf(pc.midi), u * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // --- Playhead + pitch heads -------------------------------------------------
  ctx.fillStyle = C.playhead;
  ctx.fillRect(playX - u * 0.1, top, u * 0.2, rollH);
  for (const st of scene.tracks) {
    const i = Math.round((t - st.pitch.start) * st.pitch.rate);
    const v = st.pitch.midi[i];
    if (v === undefined || Number.isNaN(v)) continue;
    ctx.shadowColor = st.color;
    ctx.shadowBlur = u * 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(playX, yOf(v), u * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // --- Piano keys (drawn last so notes slide under them) ----------------------
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, keysW, h);
  ctx.font = `${Math.max(8, Math.min(laneH * 0.55, u * 1.8))}px system-ui, sans-serif`;
  for (let m = mLo; m <= mHi; m++) {
    const y = yOf(m) - laneH / 2;
    const black = isBlackKey(m);
    ctx.fillStyle = black ? C.keyBlack : C.keyWhite;
    ctx.fillRect(0, y + 0.5, black ? keysW * 0.65 : keysW, laneH - 1);
    if (((m % 12) + 12) % 12 === 0) {
      ctx.fillStyle = C.keyLabel;
      ctx.textAlign = 'right';
      ctx.fillText(midiName(m), keysW - u * 0.4, y + laneH / 2);
    }
  }

  ctx.restore(); // end of roll clipping

  // --- Legend: who is singing (useful for duets) ------------------------------
  if (scene.tracks.length > 1 || portrait) {
    const legendFont = u * (portrait ? 3 : 2.2);
    ctx.font = `600 ${legendFont}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    let x = keysW + u * 2;
    let y = top / 2;
    for (const st of scene.tracks) {
      const label = st.track.name;
      const lw = ctx.measureText(label).width + legendFont * 2.2;
      if (x + lw > w - u * 2) {
        x = keysW + u * 2;
        y += legendFont * 1.5;
      }
      ctx.fillStyle = st.color;
      ctx.beginPath();
      ctx.arc(x + legendFont * 0.4, y, legendFont * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.text;
      ctx.fillText(label, x + legendFont * 1.1, y);
      x += lw;
    }
  }
}
