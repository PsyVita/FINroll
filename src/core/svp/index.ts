// Public entry point for loading a .svp file.

import type { Song } from '../song';
import { parseSvpText, type LoadMessage } from './parse';
import { resolveSong } from './resolve';

export { SvpParseError, type LoadMessage } from './parse';
export type { RawProject } from './types';

export type LoadResult = {
  song: Song;
  /** The raw JSON, kept for the debug view. */
  raw: ReturnType<typeof parseSvpText>;
  messages: LoadMessage[];
};

/** Throws SvpParseError if the text isn't a usable project; otherwise never throws. */
export function loadSvp(text: string): LoadResult {
  const raw = parseSvpText(text);
  const messages: LoadMessage[] = [];
  const song = resolveSong(raw, messages);
  return { song, raw, messages };
}
