// A pitch curve sampled at a fixed rate. This is what the pitch-line layers draw.
//
// Values are MIDI note numbers as floats (60.5 = halfway between C4 and C#4),
// NaN where nothing is sung. Fixed-rate sampling makes lookups O(1): the sample
// for time t is simply index (t - start) * rate.

export type PitchCurve = {
  start: number; // seconds of sample 0
  rate: number; // samples per second
  midi: Float32Array;
};

export const PITCH_RATE = 200; // 5 ms steps — fine enough for vibrato

export function pitchAt(curve: PitchCurve, t: number): number {
  const x = (t - curve.start) * curve.rate;
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= curve.midi.length) return NaN;
  const a = curve.midi[i]!;
  const b = curve.midi[i + 1]!;
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) ? b : a;
  return a + (b - a) * (x - i); // linear between samples
}
