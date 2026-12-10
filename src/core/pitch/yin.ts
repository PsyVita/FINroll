// YIN pitch detection (de Cheveigné & Kawahara, 2002) — classical DSP, no
// neural network. Turns a solo vocal recording into a pitch curve.
//
// For each analysis frame we ask "how similar is the signal to itself shifted
// by τ samples?" The shift where it repeats best is one period of the voice,
// so pitch = sampleRate / τ. YIN adds a normalisation step ("cumulative mean
// normalised difference") that makes the first good dip easy to pick and
// avoids octave-too-low mistakes.

import { PITCH_RATE, type PitchCurve } from './curve';

export type YinOptions = {
  /** Lowest/highest pitch to look for, Hz. Singing voice: ~65 Hz (C2) to ~1100 Hz (C#6). */
  minHz?: number;
  maxHz?: number;
  /** Window length in seconds (should hold 2+ periods of the lowest pitch). */
  window?: number;
  /** YIN threshold: lower = stricter. 0.1–0.2 is typical. */
  threshold?: number;
  /** Frames quieter than this (relative to the loudest frame, dB) count as silence. */
  silenceDb?: number;
  /** Only analyse frames inside these [start, end] second ranges (speeds things up). */
  ranges?: [number, number][];
};

const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

/**
 * Analyse mono `samples` at `sampleRate`. Returns one value per 1/200 s:
 * MIDI note number (fractional), or NaN where nothing is sung.
 */
export function yinPitch(
  samples: Float32Array,
  sampleRate: number,
  opts: YinOptions = {},
): PitchCurve {
  const minHz = opts.minHz ?? 65;
  const maxHz = opts.maxHz ?? 1100;
  const W = Math.round((opts.window ?? 0.032) * sampleRate);
  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauMax = Math.min(W - 1, Math.ceil(sampleRate / minHz));
  const threshold = opts.threshold ?? 0.15;

  const frames = Math.floor((samples.length / sampleRate) * PITCH_RATE) + 1;
  const midi = new Float32Array(frames).fill(NaN);

  // Loudness per frame (RMS) to skip silence; computed first so the silence
  // gate can be relative to the loudest part of this recording.
  const rms = new Float32Array(frames);
  let peak = 0;
  const inRange = (t: number) => !opts.ranges || opts.ranges.some(([a, b]) => t >= a && t <= b);
  for (let i = 0; i < frames; i++) {
    const t = i / PITCH_RATE;
    if (!inRange(t)) continue;
    const start = Math.round(t * sampleRate - W / 2);
    let sum = 0;
    for (let j = 0; j < W; j++) {
      const v = samples[start + j] ?? 0;
      sum += v * v;
    }
    rms[i] = Math.sqrt(sum / W);
    if (rms[i]! > peak) peak = rms[i]!;
  }
  const gate = peak * 10 ** ((opts.silenceDb ?? -40) / 20);

  const d = new Float64Array(tauMax + 2);
  for (let i = 0; i < frames; i++) {
    if (rms[i]! <= gate || rms[i] === 0) continue;
    const start = Math.round((i / PITCH_RATE) * sampleRate - W / 2);
    if (start < 0 || start + W + tauMax >= samples.length) continue;

    // 1. Difference function d(τ) = Σ (x[j] − x[j+τ])²
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let j = 0; j < W; j++) {
        const diff = samples[start + j]! - samples[start + j + tau]!;
        sum += diff * diff;
      }
      d[tau] = sum;
    }
    // 2. Cumulative mean normalised difference: d'(τ) = d(τ) · τ / Σ_{k≤τ} d(k)
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      running += d[tau]!;
      d[tau] = running > 0 ? (d[tau]! * tau) / running : 1;
    }
    // 3. First dip below the threshold, then walk down to its bottom.
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau]! < threshold) {
        while (tau + 1 <= tauMax && d[tau + 1]! < d[tau]!) tau++;
        best = tau;
        break;
      }
    }
    if (best < 0) continue; // no clear period: unvoiced (breath, consonant, noise)

    // 4. Parabolic interpolation around the dip for sub-sample accuracy.
    const a = d[best - 1] ?? d[best]!;
    const b = d[best]!;
    const c = d[best + 1] ?? d[best]!;
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
    const period = best + Math.max(-1, Math.min(1, shift));
    midi[i] = hzToMidi(sampleRate / period);
  }
  return { start: 0, rate: PITCH_RATE, midi };
}
