import { describe, expect, it } from 'vitest';
import { loadSvp, SvpParseError } from '../src/core/svp';
import { lyricKindOf, parseDispColor } from '../src/core/svp/resolve';
import { BLICKS_PER_QUARTER as Q } from '../src/core/svp/types';

/** Builds a tiny project in the same shape as SynthV 2 files. */
function project(overrides: { groups?: object[]; library?: object[] } = {}) {
  return JSON.stringify({
    version: 204,
    time: {
      tempo: [{ position: 0, bpm: 120 }],
      meter: [{ index: 0, numerator: 4, denominator: 4 }],
    },
    library: overrides.library ?? [
      {
        uuid: 'g1',
        notes: [
          { onset: 0, duration: Q, lyrics: 'fal', pitch: 60, detune: 0 },
          { onset: Q, duration: Q, lyrics: '+', pitch: 62, detune: 0 },
          { onset: 2 * Q, duration: Q, lyrics: '-', pitch: 64, detune: 5 },
          { onset: 3 * Q, duration: Q, lyrics: 'muted', pitch: 64, attributes: { muted: true } },
        ],
        parameters: { pitchDelta: { mode: 'cubic', points: [0, 0, Q, 50] } },
        pitchControls: [{ type: 'point', pos: Q, pitch: 61.5 }],
      },
    ],
    tracks: [
      {
        name: 'lead',
        dispColor: 'ff7db235',
        dispOrder: 0,
        mixer: { mute: false, display: true },
        mainGroup: { notes: [] },
        mainRef: { blickOffset: 0 },
        groups: overrides.groups ?? [
          {
            groupID: 'g1',
            blickOffset: 4 * Q, // starts at bar 2 = 2 s
            pitchOffset: 12,
            blickAbsoluteBegin: 0,
            blickAbsoluteEnd: -1,
            database: {
              name: 'Kasane Teto AI 2',
              language: 'japanese',
              languageOverride: 'english',
            },
          },
        ],
      },
      { name: 'empty', mainGroup: { notes: [] }, groups: [] },
    ],
  });
}

describe('parse', () => {
  it('strips a trailing NUL byte', () => {
    expect(() => loadSvp(project() + '\0')).not.toThrow();
  });
  it('gives a readable error for non-SVP input', () => {
    expect(() => loadSvp('hello')).toThrow(SvpParseError);
    expect(() => loadSvp('{"a":1}')).toThrow(/tracks/);
  });
});

describe('resolve', () => {
  const { song, messages } = loadSvp(project());
  const lead = song.tracks[0]!;

  it('drops empty tracks with an info message', () => {
    expect(song.tracks.map((t) => t.name)).toEqual(['lead']);
    expect(messages.some((m) => m.level === 'info' && m.message.includes('empty'))).toBe(true);
  });

  it('applies blickOffset and pitchOffset and skips muted notes', () => {
    expect(lead.notes.map((n) => [n.t0, n.t1, n.midi])).toEqual([
      [2, 2.5, 72],
      [2.5, 3, 74],
      [3, 3.5, 76],
    ]);
  });

  it('classifies lyrics', () => {
    expect(lead.notes.map((n) => n.lyricKind)).toEqual(['word', 'syllable', 'melisma']);
    expect(lead.notes.map((n) => n.isContinuation)).toEqual([false, true, true]);
  });

  it('uses languageOverride and the voicebank name', () => {
    expect(lead.language).toBe('english');
    expect(lead.voiceName).toBe('Kasane Teto AI 2');
    expect(lead.color).toBe('#7db235');
  });

  it('moves params and pitch controls with the group', () => {
    expect(Array.from(lead.params.pitchDelta!.t)).toEqual([2, 2.5]);
    expect(lead.pitchControls[0]).toEqual({ type: 'point', t: 2.5, midi: 73.5 });
  });

  it('crops notes to the clip window', () => {
    const { song } = loadSvp(
      project({
        groups: [
          { groupID: 'g1', blickOffset: 0, blickAbsoluteBegin: Q, blickAbsoluteEnd: 2.5 * Q },
        ],
      }),
    );
    // Note at 0 starts before the window → gone. Note at Q is kept. Note at 2Q is kept but cut at 2.5Q.
    expect(song.tracks[0]!.notes.map((n) => [n.t0, n.t1])).toEqual([
      [0.5, 1],
      [1, 1.25],
    ]);
  });

  it('warns about a missing group instead of crashing', () => {
    const { song, messages } = loadSvp(project({ groups: [{ groupID: 'nope' }] }));
    expect(song.tracks).toHaveLength(0);
    expect(messages.some((m) => m.level === 'warn' && m.message.includes('nope'))).toBe(true);
  });
});

describe('helpers', () => {
  it('parses ARGB colors', () => {
    expect(parseDispColor('ff4794cb')).toBe('#4794cb');
    expect(parseDispColor('#abcdef')).toBe('#abcdef');
    expect(parseDispColor('nope')).toBeNull();
  });
  it('lyric kinds', () => {
    expect(lyricKindOf('-')).toBe('melisma');
    expect(lyricKindOf('+')).toBe('syllable');
    expect(lyricKindOf(' ')).toBe('empty');
    expect(lyricKindOf('だ')).toBe('word');
  });
});
