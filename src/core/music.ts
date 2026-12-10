// Small music-theory helpers.

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** MIDI number → name, using SynthV's convention: 60 = C4. */
export function midiName(midi: number): string {
  const n = Math.round(midi);
  return NAMES[((n % 12) + 12) % 12]! + (Math.floor(n / 12) - 1);
}

/** Seconds → "m:ss.mmm". */
export function formatTime(sec: number): string {
  const sign = sec < 0 ? '-' : '';
  const s = Math.abs(sec);
  const m = Math.floor(s / 60);
  return `${sign}${m}:${(s - m * 60).toFixed(3).padStart(6, '0')}`;
}
