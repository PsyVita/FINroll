import { describe, expect, it } from 'vitest';
import { buildPitchBins, cameraRange, CAMERA } from '../src/render/camera';

describe('camera', () => {
  // Low phrase, then a jump up an octave at 20 s.
  const notes = [
    ...Array.from({ length: 20 }, (_, i) => ({ t0: i, t1: i + 0.8, midi: 60 + (i % 3) })),
    ...Array.from({ length: 20 }, (_, i) => ({ t0: 20 + i, t1: 20.8 + i, midi: 74 + (i % 3) })),
  ];
  const bins = buildPitchBins(notes, 40);

  it('keeps the nearby notes on screen with at least minSpan', () => {
    const [lo, hi] = cameraRange(bins, 5, [40, 90]);
    expect(lo).toBeLessThanOrEqual(60);
    expect(hi).toBeGreaterThanOrEqual(62);
    expect(hi - lo).toBeGreaterThanOrEqual(CAMERA.minSpan - 1e-9);
  });

  it('moves smoothly: no jump bigger than 0.2 semitone between 60 fps frames', () => {
    let prev = cameraRange(bins, 0, [40, 90]);
    for (let f = 1; f < 40 * 60; f++) {
      const cur = cameraRange(bins, f / 60, [40, 90]);
      expect(Math.abs(cur[0] - prev[0])).toBeLessThan(0.2);
      expect(Math.abs(cur[1] - prev[1])).toBeLessThan(0.2);
      prev = cur;
    }
  });

  it('is deterministic', () => {
    expect(cameraRange(bins, 19.37, [40, 90])).toEqual(cameraRange(bins, 19.37, [40, 90]));
  });
});
