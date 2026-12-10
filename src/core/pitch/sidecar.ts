// Import of SynthV's own computed pitch, exported by the script in
// public/finroll-export-pitch.js (run inside Synthesizer V Studio 2.1.1+).
//
// The script calls SV.getComputedPitchForGroup — the exact line SynthV draws
// on its piano roll — and copies it to the clipboard as JSON. The user pastes
// it into FINroll (⌘V / Ctrl+V). Samples are spaced evenly in *blicks*; we
// convert each one to seconds with the song's tempo map and place it on our
// 200 Hz grid.

import { blicksToSeconds, type TempoMap } from '../timeline';
import { PITCH_RATE, type PitchCurve } from './curve';

export const SIDECAR_FORMAT = 'finroll-pitch';

export type Sidecar = {
  format: typeof SIDECAR_FORMAT;
  version: 1;
  tracks: {
    /** Storage order in the project, same as our track id `t<index>`. */
    index: number;
    name: string;
    /** Runs of voiced samples; silence between runs is simply left out. */
    segments: { blickStart: number; blickInterval: number; values: number[] }[];
  }[];
  /** Groups SynthV hadn't finished computing when the script ran. */
  pending?: number;
};

export function isSidecar(x: unknown): x is Sidecar {
  return typeof x === 'object' && x !== null && (x as Sidecar).format === SIDECAR_FORMAT;
}

/** Converts a sidecar into one pitch curve per track id. */
export function sidecarCurves(
  sc: Sidecar,
  tempo: TempoMap,
  durationSec: number,
): Map<string, PitchCurve> {
  const out = new Map<string, PitchCurve>();
  const frames = Math.ceil((durationSec + 2) * PITCH_RATE);
  for (const tr of sc.tracks) {
    const midi = new Float32Array(frames).fill(NaN);
    let any = false;
    for (const seg of tr.segments) {
      let prevIdx = -1;
      let prevVal = NaN;
      seg.values.forEach((v, k) => {
        const sec = blicksToSeconds(tempo, seg.blickStart + k * seg.blickInterval);
        const idx = Math.round(sec * PITCH_RATE);
        if (idx < 0 || idx >= frames) return;
        // Samples can be a bit more than 5 ms apart at slow tempos: fill the
        // frames in between linearly so the line has no holes.
        if (prevIdx >= 0 && idx - prevIdx > 1 && idx - prevIdx <= 4) {
          for (let x = prevIdx + 1; x < idx; x++)
            midi[x] = prevVal + ((v - prevVal) * (x - prevIdx)) / (idx - prevIdx);
        }
        midi[idx] = v;
        prevIdx = idx;
        prevVal = v;
        any = true;
      });
    }
    if (any) out.set(`t${tr.index}`, { start: 0, rate: PITCH_RATE, midi });
  }
  return out;
}
