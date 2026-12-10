// Pitch source 3 of 3 (PLAN.md §5): an *approximate* pitch line built from the
// notes alone, for when we have neither a SynthV sidecar nor a vocal stem.
//
// Recipe, per track:
//   1. Each note holds its pitch (MIDI + detune).
//   2. Where two notes touch (legato), glide between them with a cosine ease
//      instead of jumping — singers slide, they don't teleport.
//   3. Long notes get a gentle vibrato that fades in, scaled by vibratoEnv.
//   4. The user's pitchDelta tuning (cents) is added on top.
// Gaps between notes stay NaN, so the line breaks where the singer breathes.

import { evalCurve } from '../curve';
import type { Note, Track } from '../song';
import { PITCH_RATE, type PitchCurve } from './curve';

export const RECONSTRUCT = {
  /** Notes closer than this (seconds) count as connected. */
  legatoGap: 0.12,
  /** Glide length in seconds (capped to half the shorter note). */
  glide: 0.09,
  vibratoMinNote: 0.4,
  vibratoDelay: 0.25, // after note start
  vibratoFadeIn: 0.2,
  vibratoDepth: 0.25, // semitones, peak
  vibratoRate: 5.5, // Hz
};

const notePitch = (n: Note) => n.midi + n.detune / 100;

export function reconstructPitch(track: Track, durationSec: number): PitchCurve {
  const rate = PITCH_RATE;
  const start = 0;
  const midi = new Float32Array(Math.ceil((durationSec + 1) * rate)).fill(NaN);
  const idx = (t: number) => Math.round((t - start) * rate);
  const C = RECONSTRUCT;
  const notes = track.notes;

  // 1 + 3: hold each note's pitch, with vibrato on long notes.
  for (const n of notes) {
    const base = notePitch(n);
    const len = n.t1 - n.t0;
    const hasVibrato = len >= C.vibratoMinNote;
    const from = Math.max(0, idx(n.t0));
    const to = Math.min(midi.length, idx(n.t1));
    for (let i = from; i < to; i++) {
      let v = base;
      if (hasVibrato) {
        const t = start + i / rate;
        const since = t - n.t0 - C.vibratoDelay;
        if (since > 0) {
          const fade = Math.min(1, since / C.vibratoFadeIn);
          // Fade out over the last 0.1 s too, so the note ends cleanly into the next glide.
          const tail = Math.min(1, Math.max(0, (n.t1 - t) / 0.1));
          const env = track.params.vibratoEnv ? evalCurve(track.params.vibratoEnv, t, 1) : 1;
          v += Math.sin(2 * Math.PI * C.vibratoRate * since) * C.vibratoDepth * fade * tail * env;
        }
      }
      midi[i] = v;
    }
  }

  // 2: cosine glides across legato boundaries.
  for (let k = 1; k < notes.length; k++) {
    const a = notes[k - 1]!;
    const b = notes[k]!;
    if (b.t0 - a.t1 > C.legatoGap || b.t0 < a.t0) continue;
    const half = Math.min(C.glide, a.t1 - a.t0, b.t1 - b.t0) / 2;
    const center = (a.t1 + b.t0) / 2;
    const p0 = notePitch(a);
    const p1 = notePitch(b);
    const from = Math.max(0, idx(center - half));
    const to = Math.min(midi.length, idx(center + half));
    for (let i = from; i < to; i++) {
      const u = (i - from) / Math.max(1, to - from); // 0 → 1
      midi[i] = p0 + (p1 - p0) * (0.5 - 0.5 * Math.cos(Math.PI * u));
    }
    // Fill a tiny gap between connected notes so the line doesn't break.
    for (let i = idx(a.t1); i < idx(b.t0); i++) {
      if (Number.isNaN(midi[i]!) && i >= 0 && i < midi.length) midi[i] = p1;
    }
  }

  // 4: the user's manual tuning offset.
  const delta = track.params.pitchDelta;
  if (delta) {
    for (let i = 0; i < midi.length; i++) {
      if (!Number.isNaN(midi[i]!)) midi[i] = midi[i]! + evalCurve(delta, start + i / rate) / 100;
    }
  }

  return { start, rate, midi };
}
