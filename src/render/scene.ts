// A Scene = everything the renderer needs that does NOT change per frame,
// prepared once when the song, audio or settings change. Keeping this work
// out of render() is what makes 60 fps possible.

import type { PitchCurve } from '../core/pitch/curve';
import { reconstructPitch } from '../core/pitch/reconstruct';
import type { Note, Song, Track } from '../core/song';
import { planShots, type Shot } from './camera';
import { RISO_INKS } from './riso';

/** Any decoded image (ImageBitmap in the browser). */
export type CharacterImage = CanvasImageSource & { width: number; height: number };

export type SceneTrack = {
  track: Track;
  color: string;
  pitch: PitchCurve;
  pitchSource: 'sidecar' | 'tracked' | 'reconstructed';
  /** Longest note, used to find visible notes with a binary search. */
  maxNoteLen: number;
  /** Notes that start a new syllable (not melisma "-"), for the character's bounce. */
  syllableStarts: Float64Array;
  character?: CharacterImage;
};

export type Scene = {
  song: Song;
  tracks: SceneTrack[]; // visible tracks only, in display order
  /** Whole-song MIDI range of the visible tracks (used by the fixed camera). */
  lo: number;
  hi: number;
  /** Planned still shots for the "hold" camera. */
  shots: Shot[];
  /**
   * Typical time between two sung words (median, inside phrases). The roll's zoom
   * is based on it, so busy songs get stretched out and slow songs aren't sparse.
   */
  wordGap: number;
  /** Typical (median) note length in seconds — short in fast songs, long in slow ones. */
  noteLen: number;
  /** Typical (median) number of semitones the hold camera shows. */
  shotSpan: number;
  /** User picture that replaces the fish at the playhead. */
  headImage?: CharacterImage;
};

function median(xs: number[], fallback: number): number {
  if (xs.length === 0) return fallback;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[sorted.length >> 1]!;
}

/** Median gap between consecutive word onsets, ignoring rests between phrases. */
function medianWordGap(tracks: SceneTrack[]): number {
  const gaps: number[] = [];
  for (const st of tracks) {
    const words = st.track.notes.filter((n) => n.lyricKind === 'word');
    for (let i = 1; i < words.length; i++) {
      const g = words[i]!.t0 - words[i - 1]!.t0;
      if (g > 0.02 && g < 1.5) gaps.push(g);
    }
  }
  if (gaps.length === 0) return 0.4;
  gaps.sort((a, b) => a - b);
  return gaps[gaps.length >> 1]!;
}

/**
 * SynthV gives most tracks the same default green, which is useless for telling
 * duet singers apart — and the riso look wants real spot inks anyway. So singers
 * get riso inks in display order.
 */
export function pickColors(tracks: Track[]): string[] {
  return tracks.map((_, i) => RISO_INKS[i % RISO_INKS.length]!);
}

export function buildScene(
  song: Song,
  visibleIds: ReadonlySet<string>,
  characters: ReadonlyMap<string, CharacterImage> = new Map(),
  headImage?: CharacterImage,
  /** Better pitch lines per track id (from a vocal stem or SynthV itself). */
  pitches: ReadonlyMap<string, { curve: PitchCurve; source: 'sidecar' | 'tracked' }> = new Map(),
): Scene {
  const visible = song.tracks.filter((t) => visibleIds.has(t.id));
  const colors = pickColors(visible);
  const tracks = visible.map((track, i): SceneTrack => ({
    track,
    color: colors[i]!,
    pitch: pitches.get(track.id)?.curve ?? track.pitch ?? reconstructPitch(track, song.durationSec),
    pitchSource: pitches.get(track.id)?.source ?? track.pitchSource ?? 'reconstructed',
    maxNoteLen: track.notes.reduce((m, n) => Math.max(m, n.t1 - n.t0), 0),
    syllableStarts: Float64Array.from(
      track.notes.filter((n: Note) => n.lyricKind !== 'melisma'),
      (n) => n.t0,
    ),
    character: characters.get(track.id),
  }));

  let lo = Infinity;
  let hi = -Infinity;
  for (const st of tracks)
    for (const n of st.track.notes) {
      lo = Math.min(lo, n.midi);
      hi = Math.max(hi, n.midi);
    }
  if (!Number.isFinite(lo)) [lo, hi] = [57, 76];

  const shots = planShots(tracks.flatMap((st) => st.track.notes));
  return {
    song,
    tracks,
    lo,
    hi,
    shots,
    wordGap: medianWordGap(tracks),
    // Ignore tiny fragments (< 30 ms) that SynthV users add for consonants.
    noteLen: median(
      tracks.flatMap((st) => st.track.notes.map((n) => n.t1 - n.t0)).filter((d) => d > 0.03),
      0.4,
    ),
    shotSpan: median(
      shots.map((sh) => sh.hi - sh.lo),
      14,
    ),
    headImage,
  };
}
