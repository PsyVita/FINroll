// The normalized song model every other part of finroll works with (PLAN.md §4).
// All times are in SECONDS from the start of the project, already passed
// through the tempo map — renderers never see blicks.

import type { PitchCurve } from './pitch/curve';
import type { TempoMap, MeterMap } from './timeline';

export type ParamName =
  | 'pitchDelta'
  | 'vibratoEnv'
  | 'loudness'
  | 'tension'
  | 'breathiness'
  | 'voicing'
  | 'gender'
  | 'toneShift'
  | 'mouthOpening';

export type Curve = {
  /** "linear" or "cubic" ("cubic" is the only mode seen in fixtures). */
  mode: string;
  /** Point times in seconds, sorted ascending. */
  t: Float64Array;
  values: Float64Array;
};

/**
 * How a note's lyric relates to its neighbours:
 * - 'word'     — normal lyric text, draw it.
 * - 'melisma'  — lyric "-": the previous syllable keeps going on a new pitch.
 * - 'syllable' — lyric "+": the next syllable of the previous multi-syllable word
 *                (e.g. "falter" "+" → fal-ter). The text is on the word's first note.
 * - 'empty'    — no lyric.
 */
export type LyricKind = 'word' | 'melisma' | 'syllable' | 'empty';

export type Note = {
  t0: number;
  t1: number;
  midi: number; // includes the group's pitchOffset
  detune: number; // cents
  lyric: string;
  phonemes: string;
  lyricKind: LyricKind;
  /** True for melisma and "+" notes — i.e. don't print the lyric as a new word. */
  isContinuation: boolean;
  isRap: boolean;
  language: string;
};

/** SynthV 2 pitch-tool handles, converted to seconds. Used by the pitch reconstruction (M3). */
export type PitchControl =
  | { type: 'point'; t: number; midi: number }
  | { type: 'curve'; t: number; midi: number; points: { t: number; midi: number }[] };

export type Marker = { t: number; label: string };

export type Track = {
  id: string;
  name: string;
  color: string; // CSS hex "#rrggbb"
  /** Most-used voicebank on this track (a track can switch voices per group). */
  voiceName: string;
  voiceNames: string[];
  language: string;
  visible: boolean;
  muted: boolean;
  order: number;
  notes: Note[]; // sorted by t0
  params: Partial<Record<ParamName, Curve>>;
  pitchControls: PitchControl[];
  pitch?: PitchCurve;
  pitchSource?: 'sidecar' | 'tracked' | 'reconstructed';
};

export type Song = {
  tempo: TempoMap;
  meter: MeterMap;
  durationSec: number;
  tracks: Track[];
  markers: Marker[];
};
