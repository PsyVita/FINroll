import { describe, expect, it } from 'vitest';
import { pitchAt } from '../src/core/pitch/curve';
import { reconstructPitch } from '../src/core/pitch/reconstruct';
import type { Note, Track } from '../src/core/song';

const note = (t0: number, t1: number, midi: number): Note => ({
  t0,
  t1,
  midi,
  detune: 0,
  lyric: 'a',
  phonemes: '',
  lyricKind: 'word',
  isContinuation: false,
  isRap: false,
  language: 'english',
});
const track = (notes: Note[], params: Track['params'] = {}): Track => ({
  id: 't0',
  name: 't',
  color: '#fff',
  voiceName: '',
  voiceNames: [],
  language: '',
  visible: true,
  muted: false,
  order: 0,
  notes,
  params,
  pitchControls: [],
});

describe('reconstructPitch', () => {
  it('holds note pitch and is NaN in rests', () => {
    const c = reconstructPitch(track([note(1, 1.3, 60), note(2, 2.3, 64)]), 3);
    expect(pitchAt(c, 1.1)).toBeCloseTo(60);
    expect(pitchAt(c, 1.6)).toBeNaN();
    expect(pitchAt(c, 2.2)).toBeCloseTo(64);
  });

  it('glides smoothly between legato notes', () => {
    const c = reconstructPitch(track([note(1, 1.3, 60), note(1.3, 1.6, 64)]), 2);
    const mid = pitchAt(c, 1.3);
    expect(mid).toBeGreaterThan(61);
    expect(mid).toBeLessThan(63);
    // monotonic rise through the glide
    let prev = -Infinity;
    for (let t = 1.25; t <= 1.35; t += 0.005) {
      const v = pitchAt(c, t);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-6);
      prev = v;
    }
  });

  it('adds vibrato only to long notes, after a delay', () => {
    const c = reconstructPitch(track([note(0, 1.5, 60), note(2, 2.2, 62)]), 3);
    expect(pitchAt(c, 0.1)).toBeCloseTo(60);
    let maxDev = 0;
    for (let t = 0.6; t < 1.3; t += 0.005) maxDev = Math.max(maxDev, Math.abs(pitchAt(c, t) - 60));
    expect(maxDev).toBeGreaterThan(0.15);
    for (let t = 2.01; t < 2.19; t += 0.01) expect(pitchAt(c, t)).toBeCloseTo(62);
  });

  it('applies pitchDelta in cents', () => {
    const pitchDelta = {
      mode: 'linear',
      t: Float64Array.of(0, 3),
      values: Float64Array.of(50, 50),
    };
    const c = reconstructPitch(track([note(1, 1.3, 60)], { pitchDelta }), 2);
    expect(pitchAt(c, 1.1)).toBeCloseTo(60.5);
  });
});
