import { describe, expect, it } from 'vitest';
import {
  blicksToBarBeat,
  blicksToSeconds,
  bpmAt,
  buildMeterMap,
  buildTempoMap,
  secondsToBlicks,
} from '../src/core/timeline';
import { BLICKS_PER_QUARTER as Q } from '../src/core/svp/types';

describe('tempo map', () => {
  it('converts at a constant tempo', () => {
    const map = buildTempoMap([{ position: 0, bpm: 120 }]);
    expect(blicksToSeconds(map, Q)).toBeCloseTo(0.5); // one beat at 120 BPM
    expect(blicksToSeconds(map, 8 * Q)).toBeCloseTo(4);
  });

  it('integrates across tempo changes', () => {
    // 4 beats at 120 BPM (2 s), then 60 BPM (1 s per beat).
    const map = buildTempoMap([
      { position: 0, bpm: 120 },
      { position: 4 * Q, bpm: 60 },
    ]);
    expect(blicksToSeconds(map, 4 * Q)).toBeCloseTo(2);
    expect(blicksToSeconds(map, 6 * Q)).toBeCloseTo(4);
    expect(bpmAt(map, 1.9)).toBe(120);
    expect(bpmAt(map, 2.1)).toBe(60);
  });

  it('accepts unsorted input and extrapolates before 0 (negative group offsets)', () => {
    const map = buildTempoMap([
      { position: 4 * Q, bpm: 60 },
      { position: 0, bpm: 120 },
    ]);
    expect(blicksToSeconds(map, 6 * Q)).toBeCloseTo(4);
    expect(blicksToSeconds(map, -Q)).toBeCloseTo(-0.5);
  });

  it('round-trips seconds ↔ blicks', () => {
    const map = buildTempoMap([
      { position: 0, bpm: 160 },
      { position: 7 * Q, bpm: 137 },
      { position: 9 * Q, bpm: 122 },
    ]);
    for (const b of [0, 3 * Q, 7.5 * Q, 20 * Q]) {
      expect(secondsToBlicks(map, blicksToSeconds(map, b))).toBeCloseTo(b, 0);
    }
  });

  it('defaults to 120 BPM when empty', () => {
    expect(blicksToSeconds(buildTempoMap([]), Q)).toBeCloseTo(0.5);
  });
});

describe('meter map', () => {
  it('gives 1-based bar/beat in 4/4', () => {
    const m = buildMeterMap([{ index: 0, numerator: 4, denominator: 4 }]);
    expect(blicksToBarBeat(m, 0)).toEqual({ bar: 1, beat: 1 });
    expect(blicksToBarBeat(m, 5 * Q)).toEqual({ bar: 2, beat: 2 });
  });

  it('handles a 2/4 bar in the middle (like fishbrain bar 119)', () => {
    const m = buildMeterMap([
      { index: 0, numerator: 4, denominator: 4 },
      { index: 2, numerator: 2, denominator: 4 },
      { index: 3, numerator: 4, denominator: 4 },
    ]);
    // Bars 1-2 = 8 beats, bar 3 = 2 beats, so bar 4 starts at beat 10.
    expect(blicksToBarBeat(m, 8 * Q)).toEqual({ bar: 3, beat: 1 });
    expect(blicksToBarBeat(m, 10 * Q)).toEqual({ bar: 4, beat: 1 });
  });

  it('counts eighth-note beats in 6/8', () => {
    const m = buildMeterMap([{ index: 0, numerator: 6, denominator: 8 }]);
    expect(blicksToBarBeat(m, 3 * Q)).toEqual({ bar: 2, beat: 1 }); // 6 eighths = 3 quarters
  });
});

describe('meter map rounding', () => {
  it('puts a downbeat reached through seconds on beat 1, not beat 5', () => {
    const tempo = buildTempoMap([{ position: 0, bpm: 125 }]);
    const m = buildMeterMap([{ index: 0, numerator: 4, denominator: 4 }]);
    const sec = blicksToSeconds(tempo, 73 * 4 * Q);
    expect(blicksToBarBeat(m, secondsToBlicks(tempo, sec))).toEqual({ bar: 74, beat: 1 });
  });
});

import { formatTime, midiName } from '../src/core/music';
describe('music helpers', () => {
  it('names notes like SynthV (60 = C4)', () => {
    expect(midiName(60)).toBe('C4');
    expect(midiName(69)).toBe('A4');
    expect(midiName(61)).toBe('C#4');
  });
  it('formats time', () => {
    expect(formatTime(72)).toBe('1:12.000');
    expect(formatTime(3.4689)).toBe('0:03.469');
  });
});
