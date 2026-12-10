// Raw shapes of a Synthesizer V Studio project (.svp) as found in the fixtures
// (SynthV Studio 2, file "version": 204). See PLAN.md §4.
//
// Everything is optional on purpose: the format is undocumented and changes
// between versions, so the parser must survive missing keys. Unknown keys are
// simply ignored. Only fields finroll actually uses are listed.

/** 1 quarter note = 705,600,000 blicks (SV.QUARTER in the scripting API). */
export const BLICKS_PER_QUARTER = 705_600_000;

export type RawProject = {
  version?: number;
  time?: {
    tempo?: RawTempo[];
    meter?: RawMeter[];
    /** Seen as 0 in all fixtures. Meaning unclear (verify) — stored, not applied. */
    startTimeSeconds?: number;
  };
  library?: RawGroup[];
  tracks?: RawTrack[];
};

export type RawTempo = { position?: number; bpm?: number };
/** `index` is the measure (bar) number where this time signature starts. */
export type RawMeter = { index?: number; numerator?: number; denominator?: number };

/** A note group: either in `library` (reusable) or a track's `mainGroup`. */
export type RawGroup = {
  name?: string;
  uuid?: string;
  notes?: RawNote[];
  parameters?: Record<string, RawParam>;
  /** SynthV 2 pitch-tool handles. Positions are group-local blicks; pitch is absolute MIDI. */
  pitchControls?: RawPitchControl[];
};

export type RawNote = {
  onset?: number; // blicks, relative to the group
  duration?: number; // blicks
  lyrics?: string;
  phonemes?: string;
  pitch?: number; // MIDI note number
  detune?: number; // cents
  /** "singing" or "rap" in the fixtures. */
  musicalType?: string;
  attributes?: { muted?: boolean; [k: string]: unknown };
};

/** Automation curve. `points` is flat: [blick0, value0, blick1, value1, ...]. */
export type RawParam = { mode?: string; points?: number[] };

export type RawPitchControl =
  | { type: 'point'; pos?: number; pitch?: number }
  | {
      type: 'curve';
      pos?: number;
      pitch?: number;
      /** Flat [dBlicks, dSemitones, ...] relative to pos/pitch. */
      points?: number[];
    };

export type RawDatabase = {
  name?: string;
  language?: string;
  /** If set (e.g. "english"), this is the language actually sung. */
  languageOverride?: string;
};

/** A placement of a group on a track's timeline. */
export type RawGroupRef = {
  groupID?: string;
  blickOffset?: number; // added to every note onset in the group (can be negative)
  pitchOffset?: number; // semitones added to every note
  /** Clip window in absolute project blicks. Notes outside it are not sung. End = -1 means "no end". */
  blickAbsoluteBegin?: number;
  blickAbsoluteEnd?: number;
  mute?: boolean;
  isInstrumental?: boolean;
  database?: RawDatabase;
};

export type RawTrack = {
  name?: string;
  /** ARGB hex without '#', e.g. "ff7db235". */
  dispColor?: string;
  dispOrder?: number;
  renderEnabled?: boolean;
  mixer?: { mute?: boolean; solo?: boolean; display?: boolean; gainDecibel?: number };
  mainGroup?: RawGroup;
  mainRef?: RawGroupRef;
  groups?: RawGroupRef[];
};
