// Step 2 of loading: raw SVP JSON → normalized Song (PLAN.md §4).
//
// The main job is "resolving group references". In SynthV a track doesn't hold
// notes directly; it holds *references* to note groups, each placed at some
// offset (blickOffset), transposed (pitchOffset), and cropped to a clip window
// (blickAbsoluteBegin/End). The same group can even be placed several times.
// We flatten all of that into one plain, sorted list of notes per track,
// with every time converted to seconds.

import type { Curve, LyricKind, Note, ParamName, PitchControl, Song, Track } from '../song';
import { blicksToSeconds, buildMeterMap, buildTempoMap, type TempoMap } from '../timeline';
import type { LoadMessage } from './parse';
import type { RawGroup, RawGroupRef, RawProject, RawTrack } from './types';

const PARAM_NAMES: ParamName[] = [
  'pitchDelta',
  'vibratoEnv',
  'loudness',
  'tension',
  'breathiness',
  'voicing',
  'gender',
  'toneShift',
  'mouthOpening',
];

/** Used when a track has no usable dispColor. */
const FALLBACK_COLORS = ['#7db235', '#4794cb', '#d6bc43', '#d14f5b', '#a05ed6', '#e08a3c'];

const num = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);

/** "ff7db235" (ARGB, alpha first) → "#7db235". Alpha is ignored. */
export function parseDispColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const hex = raw.replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{8}$/.test(hex)) return '#' + hex.slice(2);
  if (/^[0-9a-f]{6}$/.test(hex)) return '#' + hex;
  return null;
}

export function lyricKindOf(lyric: string): LyricKind {
  const l = lyric.trim();
  if (l === '') return 'empty';
  if (l === '-') return 'melisma';
  if (l === '+') return 'syllable';
  return 'word';
}

/** A group placement plus the group it points to. */
type Placement = { ref: RawGroupRef; group: RawGroup };

export function resolveSong(raw: RawProject, messages: LoadMessage[]): Song {
  const warn = (message: string) => messages.push({ level: 'warn', message });
  const info = (message: string) => messages.push({ level: 'info', message });

  // --- Time ---------------------------------------------------------------
  const tempoPoints = (raw.time?.tempo ?? [])
    .filter((p) => typeof p.position === 'number' && typeof p.bpm === 'number' && p.bpm > 0)
    .map((p) => ({ position: p.position!, bpm: p.bpm! }));
  if (tempoPoints.length === 0) warn('No tempo found — assuming 120 BPM.');
  const tempo = buildTempoMap(tempoPoints);

  const meter = buildMeterMap(
    (raw.time?.meter ?? []).map((m) => ({
      index: num(m.index, 0),
      numerator: num(m.numerator, 4),
      denominator: num(m.denominator, 4),
    })),
  );

  if (num(raw.time?.startTimeSeconds, 0) !== 0) {
    warn(
      `time.startTimeSeconds is ${raw.time?.startTimeSeconds}; its meaning is unknown and it is ignored.`,
    );
  }

  // --- Tracks -------------------------------------------------------------
  const library = new Map<string, RawGroup>();
  for (const g of raw.library ?? []) if (g.uuid) library.set(g.uuid, g);

  const rawTracks = [...(raw.tracks ?? [])].sort(
    (a, b) => num(a.dispOrder, 0) - num(b.dispOrder, 0),
  );

  const tracks: Track[] = [];
  rawTracks.forEach((rt, index) => {
    const name = str(rt.name, `Track ${index + 1}`);
    const placements = collectPlacements(rt, library, (id) =>
      warn(`Track "${name}" references missing group ${id} — skipped.`),
    );
    const track = resolveTrack(rt, name, index, placements, tempo);
    if (track.notes.length === 0) {
      info(`Track "${name}" has no notes — skipped.`);
      return;
    }
    tracks.push(track);
  });

  const durationSec = tracks.reduce(
    (max, t) => Math.max(max, t.notes[t.notes.length - 1]?.t1 ?? 0),
    0,
  );

  return { tempo, meter, durationSec, tracks, markers: [] };
}

function collectPlacements(
  rt: RawTrack,
  library: Map<string, RawGroup>,
  onMissing: (id: string) => void,
): Placement[] {
  const out: Placement[] = [];
  // The track's own main group (rarely used in the fixtures, but supported).
  if (rt.mainGroup && rt.mainRef) out.push({ ref: rt.mainRef, group: rt.mainGroup });
  for (const ref of rt.groups ?? []) {
    const group = ref.groupID ? library.get(ref.groupID) : undefined;
    if (!group) onMissing(str(ref.groupID, '(no id)'));
    else out.push({ ref, group });
  }
  return out;
}

function resolveTrack(
  rt: RawTrack,
  name: string,
  index: number,
  placements: Placement[],
  tempo: TempoMap,
): Track {
  const notes: Note[] = [];
  const pitchControls: PitchControl[] = [];
  const paramPoints = new Map<ParamName, { t: number; v: number; mode: string }[]>();
  const voiceCounts = new Map<string, number>();
  const languageCounts = new Map<string, number>();

  for (const { ref, group } of placements) {
    if (ref.isInstrumental) continue; // audio clip, not a vocal
    if (ref.mute) continue; // muted group = not sung

    const offset = num(ref.blickOffset, 0);
    const pitchOffset = num(ref.pitchOffset, 0);
    // The clip window crops the group: notes starting outside it are not sung.
    const begin = num(ref.blickAbsoluteBegin, -Infinity);
    const endRaw = num(ref.blickAbsoluteEnd, -1);
    const end = endRaw < 0 ? Infinity : endRaw;
    const inWindow = (absBlick: number) => absBlick >= begin && absBlick < end;

    const voice = str(ref.database?.name);
    // languageOverride is what is actually sung (e.g. an English song on a Japanese voicebank).
    const language = str(ref.database?.languageOverride) || str(ref.database?.language);

    let placedNotes = 0;
    for (const n of group.notes ?? []) {
      if (n.attributes?.muted) continue;
      const on = num(n.onset, NaN) + offset;
      const dur = num(n.duration, 0);
      if (!Number.isFinite(on) || dur <= 0 || !inWindow(on)) continue;
      const lyric = str(n.lyrics);
      const kind = lyricKindOf(lyric);
      notes.push({
        t0: blicksToSeconds(tempo, on),
        t1: blicksToSeconds(tempo, Math.min(on + dur, end)),
        midi: num(n.pitch, 60) + pitchOffset,
        detune: num(n.detune, 0),
        lyric,
        phonemes: str(n.phonemes),
        lyricKind: kind,
        isContinuation: kind === 'melisma' || kind === 'syllable',
        isRap: n.musicalType === 'rap',
        language,
      });
      placedNotes++;
    }
    if (placedNotes > 0) {
      if (voice) voiceCounts.set(voice, (voiceCounts.get(voice) ?? 0) + placedNotes);
      if (language) languageCounts.set(language, (languageCounts.get(language) ?? 0) + placedNotes);
    }

    // Parameter curves: group-local blicks → absolute seconds.
    for (const pname of PARAM_NAMES) {
      const p = group.parameters?.[pname];
      const pts = p?.points;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      const list = paramPoints.get(pname) ?? [];
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const b = pts[i]! + offset;
        if (!inWindow(b)) continue;
        list.push({ t: blicksToSeconds(tempo, b), v: pts[i + 1]!, mode: str(p?.mode, 'linear') });
      }
      paramPoints.set(pname, list);
    }

    // SynthV 2 pitch handles: stored as absolute MIDI pitch, so only add pitchOffset.
    for (const c of group.pitchControls ?? []) {
      const b = num(c.pos, NaN) + offset;
      if (!Number.isFinite(b) || !inWindow(b)) continue;
      const midi = num(c.pitch, 60) + pitchOffset;
      if (c.type === 'point') {
        pitchControls.push({ type: 'point', t: blicksToSeconds(tempo, b), midi });
      } else if (c.type === 'curve') {
        const pts = Array.isArray(c.points) ? c.points : [];
        const points: { t: number; midi: number }[] = [];
        for (let i = 0; i + 1 < pts.length; i += 2) {
          points.push({ t: blicksToSeconds(tempo, b + pts[i]!), midi: midi + pts[i + 1]! });
        }
        pitchControls.push({ type: 'curve', t: blicksToSeconds(tempo, b), midi, points });
      }
    }
  }

  notes.sort((a, b) => a.t0 - b.t0 || a.midi - b.midi);
  pitchControls.sort((a, b) => a.t - b.t);

  const params: Track['params'] = {};
  for (const [pname, list] of paramPoints) {
    if (list.length === 0) continue;
    list.sort((a, b) => a.t - b.t);
    const curve: Curve = {
      mode: list[0]!.mode,
      t: Float64Array.from(list, (p) => p.t),
      values: Float64Array.from(list, (p) => p.v),
    };
    params[pname] = curve;
  }

  const byCount = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const voiceNames = byCount(voiceCounts);
  const muted = rt.mixer?.mute === true;

  return {
    id: `t${index}`,
    name,
    color: parseDispColor(rt.dispColor) ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length]!,
    voiceName: voiceNames[0] ?? '',
    voiceNames,
    language: byCount(languageCounts)[0] ?? '',
    visible: rt.mixer?.display !== false && !muted,
    muted,
    order: num(rt.dispOrder, index),
    notes,
    params,
    pitchControls,
  };
}
