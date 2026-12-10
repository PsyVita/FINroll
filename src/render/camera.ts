// Vertical camera: which pitch range is on screen at time t (PLAN.md §7.3).
//
// Two modes:
//  - 'fixed': the whole song's range, never moves.
//  - 'hold':  the camera stays perfectly still for as long as the music fits,
//             and only moves when the melody leaves the frame. Moves happen
//             right after a phrase ends, with a short ease.
//
// "Hold" works on *shots*, planned once per scene:
//   1. Split the notes into phrases at rests longer than PHRASE_GAP.
//   2. Walk through the phrases, growing one shot's pitch range while the
//      combined range still fits in MAX_SPAN semitones. When the next phrase
//      would not fit, start a new shot.
//   3. Between shots, glide during the rest after the last phrase.
// The result is a list of still frames with a few eased moves — deterministic,
// so the preview and export always match.

export type CameraMode = 'hold' | 'fixed';

export const CAMERA = {
  phraseGap: 0.5, // s of silence that ends a phrase
  maxSpan: 16, // semitones a shot may cover before we'd rather move
  minSpan: 10,
  margin: 1.5, // semitones above/below the notes
  moveMin: 0.35, // s, shortest move
  moveMax: 0.8, // s, longest move
};

export type Shot = {
  /** Camera is fully settled on this shot from `settled` until the next shot's `moveStart`. */
  moveStart: number;
  settled: number;
  lo: number;
  hi: number;
};

type Span = { t0: number; t1: number; midi: number };

function framed(lo: number, hi: number): [number, number] {
  let a = lo - CAMERA.margin;
  let b = hi + CAMERA.margin;
  if (b - a < CAMERA.minSpan) {
    const mid = (a + b) / 2;
    a = mid - CAMERA.minSpan / 2;
    b = mid + CAMERA.minSpan / 2;
  }
  return [a, b];
}

export function planShots(notes: Span[]): Shot[] {
  const sorted = [...notes].sort((a, b) => a.t0 - b.t0);
  if (sorted.length === 0) return [];

  // 1. phrases
  type Phrase = { t0: number; t1: number; lo: number; hi: number };
  const phrases: Phrase[] = [];
  for (const n of sorted) {
    const p = phrases[phrases.length - 1];
    if (p && n.t0 - p.t1 <= CAMERA.phraseGap) {
      p.t1 = Math.max(p.t1, n.t1);
      p.lo = Math.min(p.lo, n.midi);
      p.hi = Math.max(p.hi, n.midi);
    } else {
      phrases.push({ t0: n.t0, t1: n.t1, lo: n.midi, hi: n.midi });
    }
  }

  // 2. group phrases into shots
  const groups: Phrase[] = [];
  for (const p of phrases) {
    const g = groups[groups.length - 1];
    if (g && Math.max(g.hi, p.hi) - Math.min(g.lo, p.lo) + 2 * CAMERA.margin <= CAMERA.maxSpan) {
      g.t1 = Math.max(g.t1, p.t1);
      g.lo = Math.min(g.lo, p.lo);
      g.hi = Math.max(g.hi, p.hi);
    } else {
      groups.push({ ...p });
    }
  }

  // 3. moves: start when the previous shot's last note ends
  return groups.map((g, i) => {
    const [lo, hi] = framed(g.lo, g.hi);
    if (i === 0) return { moveStart: -Infinity, settled: -Infinity, lo, hi };
    const prevEnd = groups[i - 1]!.t1;
    const gap = g.t0 - prevEnd;
    const dur = Math.min(CAMERA.moveMax, Math.max(CAMERA.moveMin, gap));
    return { moveStart: prevEnd, settled: prevEnd + dur, lo, hi };
  });
}

/** Smooth start and stop (no sudden jolt at either end of a move). */
const smootherstep = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);

export function cameraRange(
  shots: Shot[],
  t: number,
  fallback: [number, number],
): [number, number] {
  if (shots.length === 0) return framed(fallback[0], fallback[1]);
  // Last shot whose move has started (binary search).
  let lo = 0;
  let hi = shots.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (shots[mid]!.moveStart <= t) lo = mid;
    else hi = mid - 1;
  }
  const cur = shots[lo]!;
  if (lo === 0 || t >= cur.settled) return [cur.lo, cur.hi];
  const prev = shots[lo - 1]!;
  const u = smootherstep((t - cur.moveStart) / (cur.settled - cur.moveStart));
  return [prev.lo + (cur.lo - prev.lo) * u, prev.hi + (cur.hi - prev.hi) * u];
}
