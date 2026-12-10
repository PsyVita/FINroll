// Main-thread side of stem pitch tracking: decode the audio file at a low
// sample rate (the browser resamples it for us, with proper filtering), mix it
// to mono, and hand it to the worker.

import type { PitchCurve } from '../core/pitch/curve';
import type { Note } from '../core/song';
import type { PitchJob, PitchResult } from '../workers/pitch.worker';

/** 11 025 Hz keeps every sung fundamental (< 1.1 kHz) and makes YIN ~4× faster than 44.1 kHz. */
const ANALYSIS_RATE = 11025;

export async function trackStemPitch(file: File, notes: Note[]): Promise<PitchCurve> {
  const data = await file.arrayBuffer();
  // decodeAudioData resamples to the context's rate.
  const ctx = new OfflineAudioContext(1, 1, ANALYSIS_RATE);
  const buffer = await ctx.decodeAudioData(data);
  const mono = new Float32Array(buffer.length);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < d.length; i++) mono[i]! += d[i]! / buffer.numberOfChannels;
  }
  const worker = new Worker(new URL('../workers/pitch.worker.ts', import.meta.url), {
    type: 'module',
  });
  try {
    return await new Promise<PitchCurve>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<PitchResult>) => resolve(e.data);
      worker.onerror = (e) => reject(new Error(e.message || 'Pitch tracking failed'));
      const job: PitchJob = { samples: mono, sampleRate: ANALYSIS_RATE, notes };
      worker.postMessage(job, [mono.buffer]);
    });
  } finally {
    worker.terminate();
  }
}
