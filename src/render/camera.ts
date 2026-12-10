// Vertical camera: which pitch range is on screen at time t (PLAN.md §7.3,
// "follow-pitch" mode in its simplest form).
//
// Showing the whole song's range makes lanes tiny, so we zoom to the notes
// near the playhead. To avoid jumps we:
//   1. pre-bin the song into 0.5 s slices with min/max pitch (once, in the Scene);
//   2. take the raw min/max over a window around t;
//   3. average that raw range over the surrounding seconds → smooth glides.
// It's a pure function of t, so preview and export frame N always match.

export type PitchBins = {
  binSize: number; // seconds
  lo: Float32Array; // NaN = no notes in this bin
  hi: Float32Array;
};

export const CAMERA = {
  binSize: 0.5,
  lookBehind: 3, // seconds of past included in the raw window
  lookAhead: 7, // seconds of future
  smoothRadius: 2.5, // seconds averaged on each side
  minSpan: 14, // semitones always visible
  margin: 2, // semitones above/below the notes
};

export function buildPitchBins(
  notes: { t0: number; t1: number; midi: number }[],
  durationSec: number,
): PitchBins {
  const n = Math.ceil(durationSec / CAMERA.binSize) + 1;
  const lo = new Float32Array(n).fill(NaN);
  const hi = new Float32Array(n).fill(NaN);
  for (const note of notes) {
    const a = Math.max(0, Math.floor(note.t0 / CAMERA.binSize));
    const b = Math.min(n - 1, Math.floor(note.t1 / CAMERA.binSize));
    for (let i = a; i <= b; i++) {
      lo[i] = Number.isNaN(lo[i]!) ? note.midi : Math.min(lo[i]!, note.midi);
      hi[i] = Number.isNaN(hi[i]!) ? note.midi : Math.max(hi[i]!, note.midi);
    }
  }
  return { binSize: CAMERA.binSize, lo, hi };
}

/** Raw (unsmoothed) note range around time t, or null if no notes nearby. */
function rawRange(bins: PitchBins, t: number): [number, number] | null {
  const a = Math.max(0, Math.floor((t - CAMERA.lookBehind) / bins.binSize));
  const b = Math.min(bins.lo.length - 1, Math.floor((t + CAMERA.lookAhead) / bins.binSize));
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = a; i <= b; i++) {
    const l = bins.lo[i]!;
    if (Number.isNaN(l)) continue;
    lo = Math.min(lo, l);
    hi = Math.max(hi, bins.hi[i]!);
  }
  return lo === Infinity ? null : [lo, hi];
}

/**
 * Visible pitch range [lo, hi] (fractional MIDI) at time t.
 *
 * The raw range only changes when the window edges cross a bin boundary, i.e.
 * it is a step function of time. Averaging it over [t - r, t + r] *exactly*
 * (sum of step value × step length) turns the steps into straight ramps, so
 * the camera glides instead of jumping. (lookBehind/lookAhead are multiples of
 * binSize, so the steps fall exactly on multiples of binSize.)
 */
export function cameraRange(
  bins: PitchBins,
  t: number,
  fallback: [number, number],
): [number, number] {
  const r = CAMERA.smoothRadius;
  const from = t - r;
  const to = t + r;
  let sumLo = 0;
  let sumHi = 0;
  let a = from;
  while (a < to) {
    const b = Math.min(to, (Math.floor(a / bins.binSize + 1e-9) + 1) * bins.binSize);
    const range = rawRange(bins, (a + b) / 2) ?? fallback;
    sumLo += range[0] * (b - a);
    sumHi += range[1] * (b - a);
    a = b;
  }
  let lo = sumLo / (2 * r) - CAMERA.margin;
  let hi = sumHi / (2 * r) + CAMERA.margin;
  if (hi - lo < CAMERA.minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - CAMERA.minSpan / 2;
    hi = mid + CAMERA.minSpan / 2;
  }
  return [lo, hi];
}
