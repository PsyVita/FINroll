// Frame timing for the video export — pure maths, so it can be unit-tested.
//
// Three clocks are involved:
//   video time  — seconds since the first frame of the exported file
//   audio time  — seconds into the user's audio file (what the transport shows)
//   song time   — seconds into the .svp project (what render() wants)
//
// The export covers a range of AUDIO time, so that a video starting at audio 0:00
// lines up with the audio file when both are dropped at the start of an editor.

export type ExportRange = {
  /** Audio time of the first frame, seconds. */
  start: number;
  /** Audio time where the video ends (exclusive), seconds. */
  end: number;
};

export type LengthChoice = 'song' | '30' | '60';

/** Whole song from 0:00, or a fixed-length clip starting at the playhead. */
export function exportRange(choice: LengthChoice, playhead: number, duration: number): ExportRange {
  if (choice === 'song') return { start: 0, end: duration };
  const start = Math.max(0, Math.min(playhead, duration));
  return { start, end: Math.min(duration, start + Number(choice)) };
}

/**
 * How many frames cover the range. A small epsilon stops float noise like
 * 30.000000000004 × fps from adding a whole extra frame.
 */
export function frameCount(range: ExportRange, fps: number): number {
  return Math.max(1, Math.ceil((range.end - range.start) * fps - 1e-6));
}

/**
 * Song time for frame `i`. Computed from the integer frame index (not by adding
 * 1/fps repeatedly) so rounding errors never accumulate over thousands of frames.
 */
export function frameSongTime(
  i: number,
  fps: number,
  range: ExportRange,
  syncOffsetMs: number,
): number {
  return range.start + i / fps - syncOffsetMs / 1000;
}
