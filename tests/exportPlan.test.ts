import { describe, expect, it } from 'vitest';
import { exportRange, frameCount, frameSongTime } from '../src/core/exportPlan';

describe('export frame timing', () => {
  it('whole song starts at audio 0:00', () => {
    expect(exportRange('song', 42, 154.2)).toEqual({ start: 0, end: 154.2 });
  });

  it('clips start at the playhead and stop at the end of the audio', () => {
    expect(exportRange('30', 10, 154)).toEqual({ start: 10, end: 40 });
    expect(exportRange('60', 140, 154)).toEqual({ start: 140, end: 154 });
  });

  it('counts frames without an extra one from float noise', () => {
    expect(frameCount({ start: 0.1, end: 30.1 }, 30)).toBe(900);
    expect(frameCount({ start: 0, end: 1.01 }, 60)).toBe(61);
    expect(frameCount({ start: 5, end: 5 }, 30)).toBe(1);
  });

  it('maps frames to song time with the sync offset', () => {
    const range = { start: 10, end: 40 };
    expect(frameSongTime(0, 30, range, 0)).toBe(10);
    expect(frameSongTime(30, 30, range, 0)).toBe(11);
    // +250 ms offset: vocals come later in the audio, so the song is 0.25 s behind.
    expect(frameSongTime(0, 30, range, 250)).toBeCloseTo(9.75, 9);
    // No drift after many frames.
    expect(frameSongTime(8999, 60, { start: 0, end: 150 }, 0)).toBeCloseTo(8999 / 60, 12);
  });
});
