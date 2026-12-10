// Evaluating automation curves (loudness, pitchDelta, ...) at a given time.
//
// SynthV saves parameter curves as control points plus a `mode`. Between points
// we interpolate. "cubic" is implemented here as a Catmull-Rom spline — smooth
// and passes through every point. Whether that matches SynthV's exact cubic
// shape is not confirmed (verify against a sidecar curve in M3).

import type { Curve } from './song';

export function evalCurve(curve: Curve, t: number, fallback = 0): number {
  const { t: ts, values: vs } = curve;
  const n = ts.length;
  if (n === 0) return fallback;
  if (t <= ts[0]!) return vs[0]!;
  if (t >= ts[n - 1]!) return vs[n - 1]!;

  // Binary search for the segment [i, i+1] containing t.
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ts[mid]! <= t) lo = mid;
    else hi = mid;
  }
  const t0 = ts[lo]!;
  const t1 = ts[hi]!;
  const v0 = vs[lo]!;
  const v1 = vs[hi]!;
  const u = t1 === t0 ? 0 : (t - t0) / (t1 - t0);

  if (curve.mode !== 'cubic') return v0 + (v1 - v0) * u;

  // Catmull-Rom tangents (scaled for uneven spacing). Endpoints use a flat tangent.
  const m0 = lo > 0 ? ((v1 - vs[lo - 1]!) / (t1 - ts[lo - 1]!)) * (t1 - t0) : 0;
  const m1 = hi < n - 1 ? ((vs[hi + 1]! - v0) / (ts[hi + 1]! - t0)) * (t1 - t0) : 0;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1
  );
}
