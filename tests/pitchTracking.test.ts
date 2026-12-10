import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PITCH_RATE } from '../src/core/pitch/curve';
import { isSidecar, sidecarCurves } from '../src/core/pitch/sidecar';
import { cleanTrackedPitch, noteRanges } from '../src/core/pitch/tracked';
import { yinPitch } from '../src/core/pitch/yin';
import type { Note } from '../src/core/song';
import { loadSvp } from '../src/core/svp';
import { buildTempoMap } from '../src/core/timeline';

const SR = 11025;
const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** A voice-like tone (fundamental + harmonics) following a pitch function. */
function tone(seconds: number, midiAt: (t: number) => number): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    phase += (2 * Math.PI * midiToHz(midiAt(i / SR))) / SR;
    out[i] = 0.5 * Math.sin(phase) + 0.25 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase);
  }
  return out;
}

const note = (t0: number, t1: number, midi: number): Note => ({
  t0,
  t1,
  midi,
  detune: 0,
  lyric: 'la',
  phonemes: '',
  lyricKind: 'word',
  isContinuation: false,
  isRap: false,
  language: 'english',
});

describe('YIN pitch tracker', () => {
  it('finds a steady pitch', () => {
    const c = yinPitch(
      tone(1, () => 57),
      SR,
    );
    const mid = c.midi.slice(40, 160);
    for (const v of mid) expect(v).toBeCloseTo(57, 1);
  });

  it('follows vibrato and glides', () => {
    const f = (t: number) => 64 + 0.5 * Math.sin(2 * Math.PI * 5.5 * t) + (t > 0.6 ? 3 : 0);
    const c = yinPitch(tone(1.2, f), SR);
    let worst = 0;
    for (let i = 20; i < 220; i++) {
      const t = i / PITCH_RATE;
      if (Math.abs(t - 0.6) < 0.03) continue; // the instant jump itself
      worst = Math.max(worst, Math.abs(c.midi[i]! - f(t)));
    }
    expect(worst).toBeLessThan(0.15);
  });

  it('reports silence as unvoiced', () => {
    const s = new Float32Array(SR);
    s.set(
      tone(0.4, () => 60),
      0,
    );
    const c = yinPitch(s, SR);
    expect(Number.isNaN(c.midi[150]!)).toBe(true);
  });
});

describe('tracked pitch clean-up', () => {
  it('fixes octave errors towards the note and drops pitch away from notes', () => {
    const midi = new Float32Array(400).fill(NaN);
    midi.fill(72, 20, 120); // tracker said an octave too high
    midi.fill(50, 300, 380); // far from any note (breath/bleed)
    const out = cleanTrackedPitch({ start: 0, rate: PITCH_RATE, midi }, [note(0.1, 0.6, 60)]);
    expect(out.midi[60]).toBeCloseTo(60);
    expect(Number.isNaN(out.midi[340]!)).toBe(true);
  });

  it('merges overlapping note ranges', () => {
    expect(noteRanges([note(1, 2, 60), note(2.1, 3, 62), note(5, 6, 60)])).toEqual([
      [0.92, 3.12],
      [4.92, 6.12],
    ]);
  });
});

describe('SynthV sidecar import', () => {
  it('places blick-spaced samples on the 200 Hz grid using the tempo map', () => {
    const tempo = buildTempoMap([{ position: 0, bpm: 120 }]);
    const Q = 705600000;
    const sc = {
      format: 'finroll-pitch',
      version: 1,
      tracks: [
        {
          index: 2,
          name: 'lead',
          segments: [{ blickStart: Q, blickInterval: Q / 128, values: [60, 60.5, 61] }],
        },
      ],
    };
    expect(isSidecar(sc)).toBe(true);
    const curves = sidecarCurves(sc as never, tempo, 5);
    const c = curves.get('t2')!;
    // One quarter at 120 BPM = 0.5 s → frame 100.
    expect(c.midi[100]).toBeCloseTo(60);
    expect(Number.isNaN(c.midi[50]!)).toBe(true);
  });
});

// Real-world check on the user's Ghost Train stem (skipped when fixtures are absent).
const STEM = 'fixtures/ghosttrain-stem-1-miku-main.wav';
const SVP = 'fixtures/ghosttrain.svp';
describe.skipIf(!existsSync(STEM) || !existsSync(SVP))('Ghost Train stem', () => {
  it('tracks the sung line close to the notes', () => {
    const { samples, rate } = readWavMono(readFileSync(STEM));
    const down = downsample(samples, rate, SR);
    const song = loadSvp(readFileSync(SVP, 'utf8')).song;
    const track = song.tracks.find((t) => /miku main$/i.test(t.name))!;
    const began = performance.now();
    const raw = yinPitch(down, SR, { ranges: noteRanges(track.notes) });
    const ms = performance.now() - began;
    const c = cleanTrackedPitch(raw, track.notes);
    // In the middle of each longer note the tracked pitch should sit near the note.
    const errs: number[] = [];
    let voiced = 0;
    let total = 0;
    for (const n of track.notes) {
      if (n.t1 - n.t0 < 0.25) continue;
      for (let t = n.t0 + 0.08; t < n.t1 - 0.05; t += 0.01) {
        total++;
        const v = c.midi[Math.round(t * PITCH_RATE)]!;
        if (Number.isNaN(v)) continue;
        voiced++;
        errs.push(Math.abs(v - n.midi));
      }
    }
    errs.sort((a, b) => a - b);
    const median = errs[errs.length >> 1]!;
    console.log(
      `stem: ${(ms / 1000).toFixed(1)} s, voiced ${((100 * voiced) / total).toFixed(0)}%, median |err| ${median.toFixed(2)} st`,
    );
    expect(voiced / total).toBeGreaterThan(0.8);
    expect(median).toBeLessThan(0.5);
  }, 120_000);
});

/** Minimal WAV reader (PCM 16/24/32-bit int or 32-bit float), mixed to mono. */
function readWavMono(buf: Buffer): { samples: Float32Array; rate: number } {
  let p = 12;
  let fmt = { channels: 1, rate: 44100, bits: 16, format: 1 };
  while (p < buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(p + 8),
        channels: buf.readUInt16LE(p + 10),
        rate: buf.readUInt32LE(p + 12),
        bits: buf.readUInt16LE(p + 22),
      };
    } else if (id === 'data') {
      const bytes = fmt.bits / 8;
      const n = Math.floor(size / (bytes * fmt.channels));
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let ch = 0; ch < fmt.channels; ch++) {
          const o = p + 8 + (i * fmt.channels + ch) * bytes;
          if (fmt.format === 3) sum += buf.readFloatLE(o);
          else if (fmt.bits === 16) sum += buf.readInt16LE(o) / 32768;
          else if (fmt.bits === 24) sum += buf.readIntLE(o, 3) / 8388608;
          else sum += buf.readInt32LE(o) / 2147483648;
        }
        out[i] = sum / fmt.channels;
      }
      return { samples: out, rate: fmt.rate };
    }
    p += 8 + size + (size % 2);
  }
  throw new Error('no data chunk');
}

/** Simple downsampler with a box pre-filter (good enough for a test). */
function downsample(x: Float32Array, from: number, to: number): Float32Array {
  const ratio = from / to;
  const out = new Float32Array(Math.floor(x.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(x.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b; j++) s += x[j]!;
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}
