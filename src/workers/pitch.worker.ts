// Runs the YIN pitch tracker off the main thread, so the page stays
// responsive while a vocal stem is analysed (about a second per song).

import { cleanTrackedPitch, noteRanges } from '../core/pitch/tracked';
import { yinPitch } from '../core/pitch/yin';
import type { Note } from '../core/song';

export type PitchJob = { samples: Float32Array; sampleRate: number; notes: Note[] };
export type PitchResult = { midi: Float32Array; rate: number; start: number };

self.onmessage = (e: MessageEvent<PitchJob>) => {
  const { samples, sampleRate, notes } = e.data;
  const raw = yinPitch(samples, sampleRate, { ranges: noteRanges(notes) });
  const clean = cleanTrackedPitch(raw, notes);
  const result: PitchResult = { midi: clean.midi, rate: clean.rate, start: clean.start };
  // Transfer the buffer instead of copying it.
  (self as unknown as Worker).postMessage(result, [clean.midi.buffer]);
};
