// Step 1 of loading: text → raw JSON object, with friendly errors.
// No interpretation happens here; see resolve.ts for that.

import type { RawProject } from './types';

export type LoadMessage = { level: 'warn' | 'info'; message: string };

export class SvpParseError extends Error {}

export function parseSvpText(text: string): RawProject {
  // SynthV may write a trailing NUL byte after the JSON, and some editors add a BOM.
  // JSON.parse rejects both, so strip them first.
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const cleaned = withoutBom.replace(/\0+\s*$/, '');

  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch (err) {
    throw new SvpParseError(
      `Not valid JSON — is this really a .svp file? (${(err as Error).message})`,
    );
  }
  if (typeof data !== 'object' || data === null || !Array.isArray((data as RawProject).tracks)) {
    throw new SvpParseError(
      'This JSON has no "tracks" list, so it does not look like a SynthV project.',
    );
  }
  return data as RawProject;
}
