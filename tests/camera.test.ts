import { describe, expect, it } from 'vitest';
import { cameraRange, planShots, CAMERA } from '../src/render/camera';

// Two low phrases, then a high phrase an octave up, then low again.
const phrase = (start: number, base: number) =>
  Array.from({ length: 6 }, (_, i) => ({
    t0: start + i * 0.4,
    t1: start + i * 0.4 + 0.35,
    midi: base + (i % 3),
  }));
const notes = [...phrase(0, 60), ...phrase(4, 61), ...phrase(8, 80), ...phrase(12, 60)];
const shots = planShots(notes);

describe('hold camera', () => {
  it('merges phrases that fit together into one shot', () => {
    expect(shots).toHaveLength(3); // [0-4 low], [8 high], [12 low]
  });

  it('keeps every note of a shot in frame', () => {
    for (const n of notes) {
      const [lo, hi] = cameraRange(shots, n.t0 + 0.01, [40, 90]);
      expect(n.midi).toBeGreaterThanOrEqual(lo);
      expect(n.midi).toBeLessThanOrEqual(hi);
    }
  });

  it('is perfectly still inside a shot', () => {
    const a = cameraRange(shots, 1, [40, 90]);
    for (let t = 1; t < 6; t += 0.1) expect(cameraRange(shots, t, [40, 90])).toEqual(a);
  });

  it('moves only after the phrase ends, within moveMax, without jumps', () => {
    const end = 4 + 5 * 0.4 + 0.35; // last note of shot 1
    expect(cameraRange(shots, end - 0.01, [40, 90])).toEqual(cameraRange(shots, 1, [40, 90]));
    const settled = cameraRange(shots, end + CAMERA.moveMax + 0.01, [40, 90]);
    expect(settled).toEqual(cameraRange(shots, 9, [40, 90]));
    let prev = cameraRange(shots, end, [40, 90]);
    for (let f = 1; f < 60; f++) {
      const cur = cameraRange(shots, end + f / 60, [40, 90]);
      expect(Math.abs(cur[0] - prev[0])).toBeLessThan(1.2);
      prev = cur;
    }
  });
});
