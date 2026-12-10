// Parses every real project in fixtures/. Fixtures are gitignored (they are the
// owner's songs), so on a fresh clone this suite is simply skipped.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadSvp } from '../src/core/svp';

const dir = join(__dirname, '..', 'fixtures');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.svp')) : [];

describe.skipIf(files.length === 0)('fixtures', () => {
  for (const file of files) {
    it(`${file} parses with no warnings`, () => {
      const { song, messages } = loadSvp(readFileSync(join(dir, file), 'utf8'));
      expect(messages.filter((m) => m.level === 'warn')).toEqual([]);
      expect(song.tracks.length).toBeGreaterThan(0);
      expect(song.durationSec).toBeGreaterThan(30);
      for (const t of song.tracks) {
        // Notes sorted, positive length, sane pitch.
        for (let i = 0; i < t.notes.length; i++) {
          const n = t.notes[i]!;
          expect(n.t1).toBeGreaterThan(n.t0);
          expect(n.midi).toBeGreaterThan(20);
          expect(n.midi).toBeLessThan(110);
          if (i > 0) expect(n.t0).toBeGreaterThanOrEqual(t.notes[i - 1]!.t0);
        }
      }
    });
  }
});
