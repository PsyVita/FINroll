// Clean-up for a pitch curve tracked from a vocal stem (see yin.ts).
//
// Raw pitch tracking makes a few typical mistakes: octave jumps, tiny voiced
// blips from breaths or reverb tails, and single-frame jitter. We know where
// the notes are (from the .svp), so we use them as a guide:
//   - keep pitch only near notes (drops breaths, bleed and reverb tails)
//   - move octave errors back towards the note being sung
//   - median-filter jitter and drop voiced islands shorter than 25 ms
// The shape of the singing (glides, vibrato, scoops) is kept exactly.

import type { Note } from '../song';
import type { PitchCurve } from './curve';

/** Note windows: a little before (consonant scoops) and after (release) each note. */
const BEFORE = 0.08;
const AFTER = 0.12;

export function cleanTrackedPitch(raw: PitchCurve, notes: Note[]): PitchCurve {
  const { rate, start } = raw;
  const src = raw.midi;
  const out = new Float32Array(src.length).fill(NaN);

  // 1. Keep frames near a note; fix octaves towards that note's pitch.
  let k = 0;
  for (let i = 0; i < src.length; i++) {
    const v = src[i]!;
    if (Number.isNaN(v)) continue;
    const t = start + i / rate;
    while (k < notes.length && notes[k]!.t1 + AFTER < t) k++;
    // The note this frame belongs to: the one covering t, else the nearest window.
    let note: Note | undefined;
    for (let j = Math.max(0, k - 1); j < Math.min(notes.length, k + 3); j++) {
      const n = notes[j]!;
      if (t >= n.t0 - BEFORE && t <= n.t1 + AFTER) {
        note = n;
        if (t >= n.t0 && t <= n.t1) break;
      }
    }
    if (!note) continue;
    let fixed = v;
    while (fixed - note.midi > 7) fixed -= 12;
    while (note.midi - fixed > 7) fixed += 12;
    out[i] = fixed;
  }

  // 2. Median of 5 inside voiced runs (removes single-frame spikes).
  const med = new Float32Array(out);
  const win: number[] = [];
  for (let i = 0; i < out.length; i++) {
    if (Number.isNaN(out[i]!)) continue;
    win.length = 0;
    for (let j = i - 2; j <= i + 2; j++) {
      const v = out[j];
      if (v !== undefined && !Number.isNaN(v)) win.push(v);
    }
    win.sort((a, b) => a - b);
    med[i] = win[win.length >> 1]!;
  }

  // 3. Drop voiced islands shorter than 25 ms; bridge gaps of ≤ 15 ms inside a
  //    note (brief detection dropouts), so the line doesn't flicker.
  const minRun = Math.round(0.025 * rate);
  const maxGap = Math.round(0.015 * rate);
  let i = 0;
  while (i < med.length) {
    if (Number.isNaN(med[i]!)) {
      i++;
      continue;
    }
    let j = i;
    while (j < med.length && !Number.isNaN(med[j]!)) j++;
    if (j - i < minRun) med.fill(NaN, i, j);
    i = j;
  }
  for (let a = 0; a < med.length; a++) {
    if (!Number.isNaN(med[a]!) && Number.isNaN(med[a + 1] ?? 0)) {
      let b = a + 1;
      while (b < med.length && Number.isNaN(med[b]!)) b++;
      if (b < med.length && b - a - 1 <= maxGap) {
        const va = med[a]!;
        const vb = med[b]!;
        for (let x = a + 1; x < b; x++) med[x] = va + ((vb - va) * (x - a)) / (b - a);
      }
      a = b - 1;
    }
  }
  return { start, rate, midi: med };
}

/** Note time ranges (with margins) — only these need analysing. */
export function noteRanges(notes: Note[]): [number, number][] {
  const ranges: [number, number][] = [];
  for (const n of notes) {
    const a = n.t0 - BEFORE;
    const b = n.t1 + AFTER;
    const last = ranges[ranges.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else ranges.push([a, b]);
  }
  return ranges;
}
