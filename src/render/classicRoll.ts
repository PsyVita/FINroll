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
import { pitchAt } from '../core/pitch/curve';
import { beatBlicks, blicksToSeconds, secondsToBlicks } from '../core/timeline';
import { cameraRange } from './camera';
import { drawCharacterStage, pickCast } from './characterStage';
import type { Ctx2D, RenderSettings } from './engine';
import { FISH_EYE, FISH_GILL, fishPathData } from './fishShape';
import { computeLayout } from './layout';
import { captionBand, drawLyrics, type RollGeom } from './lyrics';
import { FONT, halftone, INK_NAVY, PAPER, paperGrain } from './riso';
import type { CharacterImage, Scene, SceneTrack } from './scene';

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

/**
 * Note bar height as a share of one pitch row: slim bars read as lines, not
 * blobs. Taller when the lyrics are written inside the bars, so the text fits.
 */
const NOTE_HEIGHT = { slim: 0.62, withText: 0.88 };

export function drawClassicRoll(ctx: Ctx2D, scene: Scene, s: RenderSettings, t: number) {
  const { width: w, height: h } = s;
  // Who stands on the stage decides how wide it is (wide art gets more room).
  const stageLayout = s.stageLayout ?? 'side';
  const cast = stageLayout === 'duet' ? pickCast(scene, 2, true) : pickCast(scene, 4);
  const aspectOf = (st: (typeof cast)[number]) =>
    st.character ? st.character.width / st.character.height : 0;
  const artAspect =
    stageLayout === 'duet'
      ? Math.max(0, ...cast.map(aspectOf))
      : cast.reduce((sum, st) => sum + (aspectOf(st) || 0.5), 0) *
        (cast.some((st) => st.character) ? 1 : 0);
  const L = computeLayout(
    w,
    h,
    stageLayout,
    artAspect,
    s.stageSize ?? 'medium',
    stageLayout === 'duet' ? 1 : cast.length,
  );
  const { u, roll, keys, playX } = L;
  const lyricStyle = s.lyricStyle ?? 'below';
  const noteHeight = lyricStyle === 'inside' ? NOTE_HEIGHT.withText : NOTE_HEIGHT.slim;

  // Zoom (how many px one second takes), chosen per song from two rules:
  //  - shape: a typical note should be a long bar, at least 4× as long as it is
  //    tall, so fast songs (short notes) get stretched out;
  //  - lyrics: a typical gap between words should leave ~10u for the word.
  // Whichever needs more stretch wins; then clamp to a sensible range.
  const typicalNoteH = noteHeight * (roll.h / (scene.shotSpan + 1));
  const pxShape = (4 * typicalNoteH) / scene.noteLen;
  const pxWords = (u * 10) / scene.wordGap;
  const autoSeconds = roll.w / Math.max(pxShape, pxWords);
  const secondsVisible =
    s.secondsVisible ?? Math.max(L.portrait ? 1.2 : 1.6, Math.min(L.portrait ? 5 : 8, autoSeconds));
  const pxPerSec = roll.w / secondsVisible;
  const xOf = (time: number) => playX + (time - t) * pxPerSec;
  const tLeft = t - (playX - roll.x) / pxPerSec;
  const tRight = t + (roll.x + roll.w - playX) / pxPerSec;

  const [camLo, camHi] =
    s.cameraMode === 'fixed'
      ? [scene.lo - 1.5, scene.hi + 1.5]
      : cameraRange(scene.shots, t, [scene.lo, scene.hi]);
  // With a caption line, notes live above its band so it never covers them.
  const noteAreaH = lyricStyle === 'caption' ? roll.h - captionBand(u, L.portrait) : roll.h;
  const laneH = noteAreaH / (camHi - camLo + 1);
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
  const nh = laneH * noteHeight;
  const geom: RollGeom = {
    u,
    roll,
    portrait: L.portrait,
    playX,
    laneH,
    nh,
    xOf,
    yOf,
    tLeft,
    tRight,
    firstVisible,
  };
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

  // --- Lyrics (style picked in the sidebar; see lyrics.ts) ---------------------
  // (The caption line is drawn last, over the playhead and fish.)
  if (lyricStyle !== 'caption') drawLyrics(ctx, scene, geom, lyricStyle, t);

  // --- Playhead: a navy rule with a small notch at the top ---------------------
  ctx.fillStyle = INK_NAVY;
  ctx.fillRect(playX - u * 0.09, roll.y, u * 0.18, roll.h);
  ctx.beginPath();
  ctx.moveTo(playX - u * 0.8, roll.y);
  ctx.lineTo(playX + u * 0.8, roll.y);
  ctx.lineTo(playX, roll.y + u * 1.1);
  ctx.closePath();
  ctx.fill();

  // --- Fish (or the user's picture) riding each pitch line at the playhead -------
  for (const st of scene.tracks) {
    // pitchAt interpolates between the 200 Hz samples, so the fish glides
    // instead of stepping from sample to sample.
    const v = pitchAt(st.pitch, t);
    if (Number.isNaN(v)) continue;
    // Tilt along the pitch slope, measured over ±90 ms so tiny wiggles
    // (vibrato) don't make it shake. Eased so it never flips abruptly.
    const before = pitchAt(st.pitch, t - 0.09);
    const after = pitchAt(st.pitch, t + 0.09);
    const dy = Number.isNaN(before) || Number.isNaN(after) ? 0 : yOf(after) - yOf(before);
    const angle = 0.6 * Math.tanh(Math.atan2(dy, 0.18 * pxPerSec) / 0.6);
    if (scene.headImage) drawHeadImage(ctx, scene.headImage, playX, yOf(v), u * 4.2, angle);
    else drawFish(ctx, playX, yOf(v), u * 2.4, angle, st.color, t);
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

  const dance = s.danceStyle ?? 'beat';
  const moves = {
    // The bounce/bob has its own sliders, so Move size only applies to other moves.
    amount: dance === 'beat' ? 1 : (s.danceAmount ?? 1),
    who: s.danceWho ?? 'singers-more',
    beat: s.beatParams,
  } as const;
  if (L.stages.length === 2) {
    // Duet: the two main singers, one in each bottom corner of the roll.
    const [a, b] = cast;
    if (a)
      drawCharacterStage(ctx, scene, L.stages[0]!, u, t, [a], {
        dance,
        mirror: false,
        ...moves,
      });
    if (b)
      drawCharacterStage(ctx, scene, L.stages[1]!, u, t, [b], {
        dance,
        mirror: true,
        ...moves,
      });
  } else if (L.stages[0]) {
    drawCharacterStage(ctx, scene, L.stages[0], u, t, cast, { dance, mirror: false, ...moves });
  }

  // The caption goes last, so a character standing on the roll never hides it.
  if (lyricStyle === 'caption') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(roll.x, roll.y, roll.w, roll.h);
    ctx.clip();
    drawLyrics(ctx, scene, geom, lyricStyle, t);
    ctx.restore();
  }
}

/**
 * The fish, nose pointing right (towards what is about to be sung). One
 * continuous outline (see fishShape.ts), so the tail never overlaps the body.
 * `size` is roughly half the fish's length.
 */
export function drawFish(
  ctx: Ctx2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  ink: string,
  t: number,
) {
  const k = (size * 2.3) / 100; // fish units → pixels
  const wag = Math.sin(t * Math.PI * 2 * 2.2) * 0.22; // tail swing, 2.2 times a second
  const outline = new Path2D(fishPathData(wag));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(k, k);
  ctx.translate(-14, 0); // put the middle of the body (not the nose) on the playhead
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const line = Math.max(2 / k, 5.5);

  // 1. Paper halo: separates the fish from a same-colour note underneath.
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = line * 3.4;
  ctx.stroke(outline);
  // 2. Off-register navy layer, then the ink fill.
  ctx.save();
  ctx.translate(4, 4);
  ctx.fillStyle = INK_NAVY;
  ctx.fill(outline);
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.fill(outline);
  // 3. Navy line art: outline, gill, eye.
  ctx.strokeStyle = INK_NAVY;
  ctx.lineWidth = line;
  ctx.stroke(outline);
  ctx.lineWidth = line * 0.8;
  ctx.stroke(new Path2D(FISH_GILL));
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.arc(FISH_EYE.x, FISH_EYE.y, FISH_EYE.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK_NAVY;
  ctx.beginPath();
  ctx.arc(FISH_EYE.x + 1.2, FISH_EYE.y, FISH_EYE.pupil, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The user's own picture in place of the fish, fitted into a size×size box. */
function drawHeadImage(
  ctx: Ctx2D,
  img: CharacterImage,
  x: number,
  y: number,
  size: number,
  angle: number,
) {
  const scale = Math.min(size / img.width, size / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle * 0.5); // a gentler tilt than the fish: pictures look odd when steep
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}
