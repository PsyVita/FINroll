import { describe, expect, it } from 'vitest';
import { evalCurve } from '../src/core/curve';

const curve = (mode: string, pts: [number, number][]) => ({
  mode,
  t: Float64Array.from(pts, (p) => p[0]),
  values: Float64Array.from(pts, (p) => p[1]),
});

describe('evalCurve', () => {
  it('interpolates linearly and clamps at the ends', () => {
    const c = curve('linear', [
      [0, 0],
      [1, 10],
    ]);
    expect(evalCurve(c, 0.25)).toBeCloseTo(2.5);
    expect(evalCurve(c, -5)).toBe(0);
    expect(evalCurve(c, 5)).toBe(10);
  });

  it('cubic passes through every control point', () => {
    const c = curve('cubic', [
      [0, 0],
      [1, 5],
      [2, -3],
      [3, 1],
    ]);
    for (const [t, v] of [
      [0, 0],
      [1, 5],
      [2, -3],
      [3, 1],
    ] as const) {
      expect(evalCurve(c, t)).toBeCloseTo(v);
    }
  });

  it('returns the fallback for an empty curve', () => {
    expect(evalCurve(curve('cubic', []), 1, 42)).toBe(42);
  });
});
