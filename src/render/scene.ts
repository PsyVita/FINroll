// A Scene = everything the renderer needs that does NOT change per frame,
// prepared once when the song, audio or settings change. Keeping this work
// out of render() is what makes 60 fps possible.

import { buildPitchBins, type PitchBins } from './camera';
import { reconstructPitch } from '../core/pitch/reconstruct';
import type { PitchCurve } from '../core/pitch/curve';
import type { PitchControl, Song, Track } from '../core/song';

export type SceneTrack = {
  track: Track;
  color: string;
  pitch: PitchCurve;
  pitchSource: 'sidecar' | 'tracked' | 'reconstructed';
  /** Longest note, used to find visible notes with a binary search. */
  maxNoteLen: number;
  pitchControls: PitchControl[];
};

export type Scene = {
  song: Song;
  tracks: SceneTrack[]; // visible tracks only, in display order
  /** Whole-song MIDI range of the visible tracks (fallback when nothing is nearby). */
  lo: number;
  hi: number;
  /** Per-time-slice note ranges for the following camera. */
  bins: PitchBins;
};

/** Bright, distinct colors that read well on a dark background. */
export const PALETTE = [
  '#4cc9f0', // sky
  '#f72585', // pink
  '#ffd166', // yellow
  '#06d6a0', // mint
  '#b388ff', // lavender
  '#ff8c42', // orange
  '#ef476f', // coral
  '#90e0ef', // pale cyan
  '#c9f27b', // lime
  '#ff99c8', // light pink
];

/**
 * SynthV gives most tracks the same default green, which is useless for telling
 * duet singers apart. Use SynthV's colors only when every visible track has its own.
 */
export function pickColors(tracks: Track[]): string[] {
  const unique = new Set(tracks.map((t) => t.color.toLowerCase()));
  if (unique.size === tracks.length && tracks.length > 0) return tracks.map((t) => t.color);
  return tracks.map((_, i) => PALETTE[i % PALETTE.length]!);
}

export function buildScene(song: Song, visibleIds: ReadonlySet<string>): Scene {
  const visible = song.tracks.filter((t) => visibleIds.has(t.id));
  const colors = pickColors(visible);
  const tracks = visible.map((track, i): SceneTrack => {
    const pitch = track.pitch ?? reconstructPitch(track, song.durationSec);
    return {
      track,
      color: colors[i]!,
      pitch,
      pitchSource: track.pitchSource ?? 'reconstructed',
      maxNoteLen: track.notes.reduce((m, n) => Math.max(m, n.t1 - n.t0), 0),
      pitchControls: track.pitchControls,
    };
  });

  // Vertical range: all visible notes plus a little headroom, at least 2 octaves.
  let lo = Infinity;
  let hi = -Infinity;
  for (const st of tracks)
    for (const n of st.track.notes) {
      lo = Math.min(lo, n.midi);
      hi = Math.max(hi, n.midi);
    }
  if (!Number.isFinite(lo)) [lo, hi] = [55, 79];
  lo -= 2;
  hi += 2;
  const minSpan = 24;
  if (hi - lo < minSpan) {
    const pad = (minSpan - (hi - lo)) / 2;
    lo = Math.floor(lo - pad);
    hi = Math.ceil(hi + pad);
  }
  const bins = buildPitchBins(
    tracks.flatMap((st) => st.track.notes),
    song.durationSec,
  );
  return { song, tracks, lo, hi, bins };
}
