// Lyrics, in four looks the user can pick from (Show → Lyrics):
//
//   below    — words set under their notes (two rows when crowded)
//   inside   — each word inside its note bar; as the playhead passes, the text
//              turns paper-white on the solid ink, like a karaoke wipe
//   pop…     — words stay hidden until sung, then appear above their note:
//              pop · bubble · stamp · type(writer) · wave · float (away)
//   caption  — one subtitle line for the current phrase at the bottom of the
//              roll; each word fills with ink as it's sung
//
// Everything is computed from `t`, so the export matches the preview exactly.

import type { Note } from '../core/song';
import type { Ctx2D } from './engine';
import type { Rect } from './layout';
import { FONT, INK_NAVY, PAPER } from './riso';
import type { Scene, SceneTrack } from './scene';

export type LyricStyle = 'below' | 'inside' | PopLook | 'caption' | 'off';

/** The roll's geometry for this frame, computed once by classicRoll. */
export type RollGeom = {
  u: number;
  roll: Rect;
  portrait: boolean;
  playX: number;
  laneH: number;
  /** Note bar height. */
  nh: number;
  xOf: (time: number) => number;
  yOf: (midi: number) => number;
  tLeft: number;
  tRight: number;
  firstVisible: (st: SceneTrack, from: number) => number;
};

/** Caption font size, and the band at the bottom of the roll it needs (the
 * roll keeps notes out of this band so the caption never covers them). */
export function captionFontPx(u: number, portrait: boolean): number {
  return u * (portrait ? 4.4 : 3.6);
}
export function captionBand(u: number, portrait: boolean): number {
  return captionFontPx(u, portrait) * 1.7 + u * 3.5;
}

/** A rest longer than this ends a phrase (same idea as the camera's phrases). */
const PHRASE_GAP = 0.5;

/**
 * When the word that starts at note `i` finishes: its own note plus any
 * melisma ("-") notes that directly follow it.
 */
function wordEnd(notes: Note[], i: number): number {
  let j = i;
  while (notes[j + 1]?.lyricKind === 'melisma' && notes[j + 1]!.t0 - notes[j]!.t1 < 0.06) j++;
  return notes[j]!.t1;
}

export function drawLyrics(ctx: Ctx2D, scene: Scene, g: RollGeom, style: LyricStyle, t: number) {
  if (style === 'off') return;
  ctx.textAlign = 'left';
  if (style === 'below') drawBelow(ctx, scene, g, t);
  else if (style === 'inside') drawInside(ctx, scene, g);
  else if (style === 'caption') drawCaption(ctx, scene, g, t);
  else drawPop(ctx, scene, g, t, style);
  ctx.globalAlpha = 1;
}

// --- below --------------------------------------------------------------------

function drawBelow(ctx: Ctx2D, scene: Scene, g: RollGeom, t: number) {
  const { u, laneH, nh, xOf, yOf, tLeft, tRight } = g;
  const fontPx = Math.max(12, Math.min(laneH * 0.95, u * (g.portrait ? 3.4 : 2.6)));
  ctx.font = `800 ${fontPx}px ${FONT}`;
  ctx.textBaseline = 'top';
  for (const st of scene.tracks) {
    const notes = st.track.notes;
    // Every word is shown. Words sit on one of two rows under their note: if
    // the first row is taken there, the word drops to the second row; only if
    // both are taken is it nudged right just enough to clear.
    const rowRight = [-Infinity, -Infinity];
    for (let i = g.firstVisible(st, tLeft); i < notes.length; i++) {
      const n = notes[i]!;
      if (n.t0 > tRight) break;
      if (n.lyricKind !== 'word' || n.t1 < tLeft) continue;
      const tw = ctx.measureText(n.lyric).width;
      const gap = fontPx * 0.3;
      const want = xOf(n.t0);
      let row = 0;
      if (want < rowRight[0]! + gap)
        row = want >= rowRight[1]! + gap ? 1 : rowRight[1]! < rowRight[0]! ? 1 : 0;
      const x = Math.max(want, rowRight[row]! + gap);
      rowRight[row] = x + tw;
      const ty = yOf(n.midi) + nh / 2 + u * 0.35 + row * fontPx * 1.1;
      // A paper patch behind the word keeps it readable when it sits over another note.
      paperPatch(ctx, x, ty, tw, fontPx);
      ctx.globalAlpha = n.t1 <= t ? 0.7 : 1;
      ctx.fillStyle = INK_NAVY;
      ctx.fillText(n.lyric, x, ty);
    }
  }
}

function paperPatch(ctx: Ctx2D, x: number, top: number, tw: number, fontPx: number) {
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.roundRect(
    x - fontPx * 0.15,
    top - fontPx * 0.05,
    tw + fontPx * 0.3,
    fontPx * 1.15,
    fontPx * 0.2,
  );
  ctx.fill();
}

// --- inside -------------------------------------------------------------------

function drawInside(ctx: Ctx2D, scene: Scene, g: RollGeom) {
  const { u, nh, xOf, yOf, tLeft, tRight, playX } = g;
  const baseFont = Math.max(10, nh * 0.7);
  const pad = nh * 0.3;
  ctx.textBaseline = 'middle';
  for (const st of scene.tracks) {
    const notes = st.track.notes;
    for (let i = g.firstVisible(st, tLeft); i < notes.length; i++) {
      const n = notes[i]!;
      if (n.t0 > tRight) break;
      if (n.lyricKind !== 'word' || n.t1 < tLeft) continue;
      const x0 = xOf(n.t0);
      const x1 = Math.max(x0 + u * 0.4, xOf(n.t1) - u * 0.12);
      const cy = yOf(n.midi);
      // Fit the word into its bar: shrink down to 65% if needed. If it still
      // doesn't fit (a very short note), it spills out to the right on a paper
      // tab, so every word stays readable.
      let fontPx = baseFont;
      ctx.font = `800 ${fontPx}px ${FONT}`;
      let tw = ctx.measureText(n.lyric).width;
      const room = x1 - x0 - pad * 2;
      if (tw > room) {
        fontPx = Math.max(baseFont * 0.65, (fontPx * room) / tw);
        ctx.font = `800 ${fontPx}px ${FONT}`;
        tw = ctx.measureText(n.lyric).width;
      }
      const tx = x0 + pad;
      const spill = tx + tw + pad * 0.5 > x1;
      if (spill) {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = PAPER;
        ctx.beginPath();
        ctx.roundRect(
          x1 - pad * 0.2,
          cy - fontPx * 0.6,
          tx + tw + pad - x1,
          fontPx * 1.2,
          fontPx * 0.25,
        );
        ctx.fill();
      }
      // The wipe point: left of it the bar is solid ink, right of it dots.
      const sungTo = Math.min(x1, Math.max(x0, playX));
      // Unsung side: navy text with a thin paper outline, crisp on the dots.
      ctx.save();
      ctx.beginPath();
      ctx.rect(sungTo, cy - nh, 1e5, nh * 2);
      ctx.clip();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = Math.max(1.5, fontPx * 0.14);
      ctx.strokeText(n.lyric, tx, cy);
      ctx.fillStyle = INK_NAVY;
      ctx.fillText(n.lyric, tx, cy);
      ctx.restore();
      // Sung side: paper-white text on the solid ink.
      if (sungTo > x0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0 - 1e5, cy - nh, sungTo - x0 + 1e5, nh * 2);
        ctx.clip();
        ctx.fillStyle = spill ? INK_NAVY : PAPER;
        ctx.fillText(n.lyric, tx, cy);
        if (spill) {
          // The part inside the bar is still white; only the spill-over is navy.
          ctx.beginPath();
          ctx.rect(x0, cy - nh / 2, Math.min(x1, sungTo) - x0, nh);
          ctx.clip();
          ctx.fillStyle = PAPER;
          ctx.fillText(n.lyric, tx, cy);
        }
        ctx.restore();
      }
    }
  }
}

// --- pop (several looks) ------------------------------------------------------
//
// Words stay hidden until they're sung, then appear above their note. Text is
// always solid ink (no faded copies or offset shadows — those read as blur);
// the singer's colour goes on a highlight/border instead, so even pale
// colours like yellow stay readable.

export type PopLook = 'pop' | 'bubble' | 'stamp' | 'type' | 'wave' | 'float';

/** Ease with a little overshoot, for the pop-in. */
function easeOutBack(x: number): number {
  const c = 1.9;
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
}
const easeOut = (x: number) => 1 - (1 - x) ** 3;

/** Path for a rounded rectangle (no roundRect: older Safari lacks it). */
function roundRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Float: how long a word stays before it has drifted away. */
const FLOAT_LIFE = 1.6;

function drawPop(ctx: Ctx2D, scene: Scene, g: RollGeom, t: number, look: PopLook) {
  const { u, nh, xOf, yOf, tLeft } = g;
  const fontPx = u * (g.portrait ? 3.8 : 3);
  const POP = look === 'stamp' ? 0.16 : 0.22; // s to appear
  ctx.font = `800 ${fontPx}px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  const padX = fontPx * 0.3;
  const boxed = look === 'bubble' || look === 'stamp';
  for (const st of scene.tracks) {
    const notes = st.track.notes;
    let lastRight = -Infinity;
    for (let i = g.firstVisible(st, tLeft); i < notes.length; i++) {
      const n = notes[i]!;
      if (n.t0 > t) break; // not sung yet: hidden
      const end = wordEnd(notes, i);
      if (n.lyricKind !== 'word' || end < tLeft) continue;
      if (look === 'float' && t > end + FLOAT_LIFE) continue;
      const tw = ctx.measureText(n.lyric).width;
      const gap = boxed ? padX * 2.4 : fontPx * 0.25;
      const x = Math.max(xOf(n.t0) + (boxed ? padX : 0), lastRight + gap);
      lastRight = x + tw;
      const p = Math.min(1, (t - n.t0) / POP);
      const singing = t < end;
      // Sit above the note with room for the fish (about 2u tall) to pass under.
      let baseY = yOf(n.midi) - nh / 2 - u * (boxed ? 3 : 2.4);

      ctx.save();
      if (look === 'pop') {
        const scale = 0.3 + 0.7 * easeOutBack(p);
        ctx.translate(x, baseY + (1 - p) * u * 1.5);
        ctx.scale(scale, scale);
        ctx.globalAlpha = Math.min(1, p * 2);
        if (singing) {
          // Marker highlight in the singer's colour, behind the word.
          // A light tint of the singer's colour, so the ink text stays readable.
          ctx.save();
          ctx.globalAlpha *= 0.4;
          ctx.fillStyle = st.color;
          ctx.fillRect(-fontPx * 0.15, -fontPx * 0.8, tw + fontPx * 0.3, fontPx * 1.0);
          ctx.restore();
        }
        ctx.fillStyle = INK_NAVY;
        ctx.fillText(n.lyric, 0, 0);
      } else if (look === 'bubble') {
        // A paper speech bubble with the singer's colour as its border.
        const scale = 0.5 + 0.5 * easeOutBack(p);
        const bw = tw + padX * 2;
        const bh = fontPx * 1.25;
        ctx.translate(x + tw / 2, baseY + fontPx * 0.3);
        ctx.scale(scale, scale);
        ctx.globalAlpha = Math.min(1, p * 2);
        roundRect(ctx, -bw / 2, -bh, bw, bh, bh * 0.45);
        ctx.moveTo(-bw / 2 + bh * 0.4, 0);
        ctx.lineTo(-bw / 2 + bh * 0.3, bh * 0.35); // little tail pointing at the note
        ctx.lineTo(-bw / 2 + bh * 0.85, 0);
        ctx.fillStyle = singing ? st.color : PAPER;
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, u * 0.22);
        ctx.strokeStyle = singing ? INK_NAVY : st.color;
        ctx.stroke();
        ctx.fillStyle = singing ? textOn(st.color) : INK_NAVY;
        ctx.fillText(n.lyric, -tw / 2, -bh * 0.3);
      } else if (look === 'stamp') {
        // Slams down from big to normal size with a slight tilt, like a rubber stamp.
        const k = easeOut(p);
        const scale = 2.2 - 1.2 * k;
        const tilt = ((hashWord(i) % 7) - 3) * 0.025;
        ctx.translate(x + tw / 2, baseY);
        ctx.rotate(tilt);
        ctx.scale(scale, scale);
        ctx.globalAlpha = Math.min(1, p * 3);
        const bw = tw + padX * 2;
        const bh = fontPx * 1.2;
        ctx.fillStyle = st.color;
        ctx.fillRect(-bw / 2, -bh * 0.82, bw, bh);
        ctx.lineWidth = Math.max(1.5, u * 0.22);
        ctx.strokeStyle = INK_NAVY;
        ctx.strokeRect(-bw / 2, -bh * 0.82, bw, bh);
        ctx.fillStyle = textOn(st.color);
        if (!singing) {
          // Finished stamps: ink block, paper text — still crisp, but calmer.
          ctx.fillStyle = INK_NAVY;
          ctx.fillRect(-bw / 2, -bh * 0.82, bw, bh);
          ctx.fillStyle = PAPER;
        }
        ctx.fillText(n.lyric, -tw / 2, 0);
      } else if (look === 'type' || look === 'wave') {
        // Letters appear one by one across the word's length.
        const chars = [...n.lyric];
        const dur = Math.max(0.08, Math.min(end - n.t0, 0.6));
        const shown = ((t - n.t0) / dur) * chars.length;
        let cx = x;
        for (let c = 0; c < chars.length; c++) {
          const ch = chars[c]!;
          const w = ctx.measureText(ch).width;
          const q = Math.max(0, Math.min(1, shown - c)); // this letter's progress
          if (q > 0) {
            let dy = 0;
            if (look === 'wave') dy = -Math.sin(Math.PI * q) * u * 1.4;
            ctx.globalAlpha = look === 'type' ? 1 : Math.min(1, q * 3);
            ctx.fillStyle = singing && q < 1 ? st.color : INK_NAVY;
            if (singing && q < 1 && look === 'type') ctx.fillStyle = INK_NAVY;
            ctx.fillText(ch, cx, baseY + dy);
          }
          cx += w;
        }
        // Typewriter caret while the word is being typed.
        if (look === 'type' && singing && shown < chars.length + 1) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = st.color;
          ctx.fillRect(cx + u * 0.15, baseY - fontPx * 0.8, u * 0.35, fontPx * 0.95);
        }
      } else {
        // float: pops in, then drifts up and away after it's sung.
        const after = Math.max(0, t - end) / FLOAT_LIFE;
        baseY -= easeOut(after) * u * 6;
        const scale = (0.6 + 0.4 * easeOutBack(p)) * (1 + 0.15 * after);
        ctx.translate(x, baseY);
        ctx.scale(scale, scale);
        ctx.globalAlpha = Math.min(1, p * 2) * (1 - after);
        if (singing) {
          // A light tint of the singer's colour, so the ink text stays readable.
          ctx.save();
          ctx.globalAlpha *= 0.4;
          ctx.fillStyle = st.color;
          ctx.fillRect(-fontPx * 0.15, -fontPx * 0.8, tw + fontPx * 0.3, fontPx * 1.0);
          ctx.restore();
        }
        ctx.fillStyle = INK_NAVY;
        ctx.fillText(n.lyric, 0, 0);
      }
      ctx.restore();
    }
  }
}

/** Navy text on light colours, paper-white text on dark ones. */
function textOn(hex: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return INK_NAVY;
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => parseInt(h, 16) / 255) as [
    number,
    number,
    number,
  ];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? INK_NAVY : PAPER;
}

/** Tiny fixed hash so each stamp has its own (repeatable) tilt. */
function hashWord(i: number): number {
  return Math.imul(i + 17, 2654435761) >>> 0;
}

// --- caption ------------------------------------------------------------------

type Word = { text: string; t0: number; t1: number; spaceBefore: boolean };

/** Words of the phrase around time t for one track, or null between phrases. */
function phraseAt(notes: Note[], t: number): Word[] | null {
  // Find the note at or just before t (binary search), then walk out to the
  // phrase edges (rests longer than PHRASE_GAP).
  let lo = 0;
  let hi = notes.length - 1;
  let k = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid]!.t0 <= t) {
      k = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  // Show the next phrase slightly early (0.6 s lead-in) and keep the last one
  // up briefly after it ends (0.4 s), so the line doesn't flicker.
  const next = notes[k + 1];
  if (next && next.t0 - t < 0.6 && (k < 0 || next.t0 - notes[k]!.t1 > PHRASE_GAP)) k = k + 1;
  else if (k < 0 || t > notes[k]!.t1 + 0.4) return null;
  let a = k;
  while (a > 0 && notes[a]!.t0 - notes[a - 1]!.t1 <= PHRASE_GAP) a--;
  let b = k;
  while (b < notes.length - 1 && notes[b + 1]!.t0 - notes[b]!.t1 <= PHRASE_GAP) b++;
  const words: Word[] = [];
  for (let i = a; i <= b; i++) {
    const n = notes[i]!;
    if (n.lyricKind !== 'word') continue;
    // Latin words get spaces between them; Japanese/Chinese lyrics don't.
    const latin = /^[\x20-\x7eÀ-ɏ'’]+$/.test(n.lyric);
    words.push({
      text: n.lyric,
      t0: n.t0,
      t1: wordEnd(notes, i),
      spaceBefore: latin && words.length > 0,
    });
  }
  return words.length ? words : null;
}

function drawCaption(ctx: Ctx2D, scene: Scene, g: RollGeom, t: number) {
  const { u, roll } = g;
  // The caption follows whoever is singing now; if several are, the one with
  // the most notes overall (usually the lead).
  let lead: SceneTrack | undefined;
  let words: Word[] | null = null;
  for (const st of [...scene.tracks].sort((a, b) => b.track.notes.length - a.track.notes.length)) {
    words = phraseAt(st.track.notes, t);
    if (words) {
      lead = st;
      break;
    }
  }
  if (!lead || !words) return;
  const all = words;

  // Long phrases are broken into lines that fit at full size; the caption shows
  // the line being sung (or about to be).
  let fontPx = captionFontPx(u, g.portrait);
  const space = () => fontPx * 0.3;
  const maxW = roll.w * 0.86;
  ctx.font = `800 ${fontPx}px ${FONT}`;
  const lines: Word[][] = [[]];
  let lineW = 0;
  for (const wd of all) {
    const w = ctx.measureText(wd.text).width + (wd.spaceBefore ? space() : 0);
    if (lineW + w > maxW && lines[lines.length - 1]!.length > 0) {
      lines.push([]);
      lineW = 0;
    }
    lines[lines.length - 1]!.push(wd);
    lineW += w;
  }
  let line = lines[0]!;
  for (const l of lines) if (l[0]!.t0 <= t + 0.15) line = l;
  // The first word of a line never needs a leading space.
  line = line.map((wd, i) => (i === 0 ? { ...wd, spaceBefore: false } : wd));
  const measure = () => {
    ctx.font = `800 ${fontPx}px ${FONT}`;
    return line.reduce(
      (w, wd) => w + (wd.spaceBefore ? space() : 0) + ctx.measureText(wd.text).width,
      0,
    );
  };
  let total = measure();
  if (total > maxW) {
    // Only possible with one very long word: shrink to fit.
    fontPx *= maxW / total;
    total = measure();
  }

  const padX = fontPx * 0.6;
  const boxH = fontPx * 1.7;
  const cx = roll.x + roll.w / 2;
  const boxY = roll.y + roll.h - boxH - u * 2.5;
  const boxX = cx - total / 2 - padX;
  const boxW = total + padX * 2;

  // Riso card: navy off-register layer, paper card, ink border.
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = INK_NAVY;
  ctx.beginPath();
  ctx.roundRect(boxX + u * 0.4, boxY + u * 0.4, boxW, boxH, boxH / 2);
  ctx.fill();
  ctx.globalAlpha = 0.96;
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, boxH / 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = lead.color;
  ctx.lineWidth = Math.max(2, u * 0.3);
  ctx.stroke();

  // Words: navy, then the sung part overprinted in the singer's ink (a wipe
  // that moves through each word over the time it's sung).
  ctx.textBaseline = 'middle';
  const ty = boxY + boxH / 2;
  let x = cx - total / 2;
  for (const wd of line) {
    if (wd.spaceBefore) x += space();
    const tw = ctx.measureText(wd.text).width;
    const p = Math.max(0, Math.min(1, (t - wd.t0) / Math.max(0.05, wd.t1 - wd.t0)));
    ctx.fillStyle = INK_NAVY;
    ctx.globalAlpha = 0.75;
    ctx.fillText(wd.text, x, ty);
    if (p > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 2, boxY, tw * p + 2, boxH);
      ctx.clip();
      ctx.globalAlpha = 1;
      ctx.fillStyle = lead.color;
      ctx.fillText(wd.text, x, ty);
      ctx.restore();
    }
    x += tw;
  }
}
