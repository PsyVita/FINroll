// Musical time ↔ real time.
//
// SynthV stores positions in "blicks" (705,600,000 per quarter note). To turn
// a blick position into seconds we can't just multiply, because the tempo can
// change mid-song. Instead we cut the song into segments of constant tempo and
// remember, for each segment, the second at which it starts. Converting a
// position is then: find its segment (binary search) + one multiplication.

import { BLICKS_PER_QUARTER } from './svp/types';

export type TempoSegment = {
  blick: number; // where this tempo starts
  sec: number; // the same moment in seconds
  bpm: number;
};

export type TempoMap = { segments: TempoSegment[] };

// Divide by BLICKS_PER_QUARTER first: positions are usually whole beats, so this
// step is exact and we avoid tiny floating-point errors like 0.49999999999999994.
const blicksToSec = (blicks: number, bpm: number) => (blicks / BLICKS_PER_QUARTER) * (60 / bpm);
const secToBlicks = (sec: number, bpm: number) => ((sec * bpm) / 60) * BLICKS_PER_QUARTER;

export function buildTempoMap(points: { position: number; bpm: number }[]): TempoMap {
  const sorted = [...points].sort((a, b) => a.position - b.position);
  if (sorted.length === 0) sorted.push({ position: 0, bpm: 120 });

  const segments: TempoSegment[] = [];
  for (const p of sorted) {
    const prev = segments[segments.length - 1];
    if (prev && p.position === prev.blick) {
      prev.bpm = p.bpm; // duplicate position: the later entry wins
      continue;
    }
    const sec = prev ? prev.sec + blicksToSec(p.position - prev.blick, prev.bpm) : 0;
    // The first tempo point defines second 0 only if it is at blick 0. If it starts later,
    // we still treat blick 0 as second 0 by extending the first tempo backwards.
    segments.push({
      blick: p.position,
      sec: prev ? sec : blicksToSec(p.position, p.bpm),
      bpm: p.bpm,
    });
  }
  return { segments };
}

/** Index of the last segment whose `key` is <= value (or 0 if value is before all). */
function findSegment<T>(items: T[], value: number, key: (item: T) => number): number {
  let lo = 0;
  let hi = items.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (key(items[mid]!) <= value) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function blicksToSeconds(map: TempoMap, blick: number): number {
  const seg = map.segments[findSegment(map.segments, blick, (s) => s.blick)]!;
  // Positions before the first segment (e.g. negative group offsets) extrapolate
  // with the first tempo, which is what this formula does automatically.
  return seg.sec + blicksToSec(blick - seg.blick, seg.bpm);
}

export function secondsToBlicks(map: TempoMap, sec: number): number {
  const seg = map.segments[findSegment(map.segments, sec, (s) => s.sec)]!;
  return seg.blick + secToBlicks(sec - seg.sec, seg.bpm);
}

export function bpmAt(map: TempoMap, sec: number): number {
  return map.segments[findSegment(map.segments, sec, (s) => s.sec)]!.bpm;
}

// ---------------------------------------------------------------------------
// Meter (time signatures) → bars and beats

export type MeterSegment = {
  bar: number; // 0-based bar index where this signature starts
  blick: number; // blick position of that bar
  numerator: number;
  denominator: number;
};

export type MeterMap = { segments: MeterSegment[] };

/** Length of one beat in blicks (a beat = one 1/denominator note). */
export const beatBlicks = (denominator: number) => (BLICKS_PER_QUARTER * 4) / denominator;

export function buildMeterMap(
  points: { index: number; numerator: number; denominator: number }[],
): MeterMap {
  const sorted = [...points].sort((a, b) => a.index - b.index);
  if (sorted.length === 0 || sorted[0]!.index !== 0) {
    sorted.unshift({ index: 0, numerator: 4, denominator: 4 });
  }
  const segments: MeterSegment[] = [];
  for (const p of sorted) {
    const prev = segments[segments.length - 1];
    if (prev && p.index === prev.bar) {
      prev.numerator = p.numerator;
      prev.denominator = p.denominator;
      continue;
    }
    const blick = prev
      ? prev.blick + (p.index - prev.bar) * prev.numerator * beatBlicks(prev.denominator)
      : 0;
    segments.push({ bar: p.index, blick, ...p });
  }
  return { segments };
}

/**
 * Position as bar + beat, both 1-based like SynthV's ruler.
 * `beat` is fractional: 2.5 = halfway through beat 2.
 */
export function blicksToBarBeat(map: MeterMap, blick: number): { bar: number; beat: number } {
  const seg = map.segments[findSegment(map.segments, blick, (s) => s.blick)]!;
  const beatLen = beatBlicks(seg.denominator);
  // Round away floating-point dust so an exact downbeat never shows as "beat 5" of the previous bar.
  const beatsIn = Math.round(((blick - seg.blick) / beatLen) * 1e6) / 1e6;
  const barsIn = Math.floor(beatsIn / seg.numerator);
  return { bar: seg.bar + barsIn + 1, beat: beatsIn - barsIn * seg.numerator + 1 };
}
