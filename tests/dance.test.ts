import { describe, expect, it } from 'vitest';
import { dancePose, MOVE_NAMES, styleForTempo, type Pose } from '../src/render/dance';

// Distance between two poses, treating angles modulo a full turn.
function jump(a: Pose, b: Pose): number {
  let dr = Math.abs(a.rot - b.rot) % (2 * Math.PI);
  dr = Math.min(dr, 2 * Math.PI - dr);
  return Math.max(
    Math.abs(a.dx - b.dx),
    Math.abs(a.dy - b.dy),
    dr,
    Math.abs(a.sx - b.sx),
    Math.abs(a.sy - b.sy),
  );
}

describe('dance', () => {
  it('picks a style from the tempo', () => {
    expect(styleForTempo(70)).toBe('chill');
    expect(styleForTempo(110)).toBe('groove');
    expect(styleForTempo(160)).toBe('hype');
  });

  it('is deterministic (same song dances the same way every time)', () => {
    expect(dancePose('auto', 37.3, 4, 128, 1)).toEqual(dancePose('auto', 37.3, 4, 128, 1));
  });

  it('never jumps: poses change smoothly, including when the move changes', () => {
    for (const bpm of [70, 110, 160, 190]) {
      for (const amp of [1, 0.35]) {
        let prev = dancePose('auto', 0, 4, bpm, amp);
        // 128 bars at 1/200 of a beat per step.
        for (let i = 1; i <= 128 * 4 * 200; i++) {
          const p = dancePose('auto', i / 200, 4, bpm, amp);
          expect(jump(prev, p)).toBeLessThan(0.12);
          prev = p;
        }
      }
    }
  });

  it('slow songs do not hop', () => {
    for (let i = 0; i < 64 * 4 * 20; i++) {
      expect(dancePose('auto', i / 20, 4, 72, 1).dy).toBeGreaterThan(-0.5);
    }
  });

  it('still means still, and duets mirror', () => {
    expect(dancePose('still', 10.3, 4, 120, 1)).toEqual({ dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 });
    const a = dancePose('chill', 10.3, 4, 80, 1);
    const b = dancePose('chill', 10.3, 4, 80, 1, true);
    expect(b.dx).toBeCloseTo(-a.dx);
    expect(b.rot).toBeCloseTo(-a.rot);
  });

  it('every single move is smooth and different from standing still', () => {
    for (const m of MOVE_NAMES) {
      let prev = dancePose(m, 0, 4, 120, 1.5);
      let moved = 0;
      for (let i = 1; i <= 16 * 200; i++) {
        const p = dancePose(m, i / 200, 4, 120, 1.5);
        expect(jump(prev, p), m).toBeLessThan(0.15);
        moved = Math.max(moved, jump(p, { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 }));
        prev = p;
      }
      expect(moved, m).toBeGreaterThan(0.05);
    }
  });
});
