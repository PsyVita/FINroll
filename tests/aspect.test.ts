import { describe, expect, it } from 'vitest';
import { ASPECT_PRESETS, fitInside, getAspect } from '../src/core/aspect';

describe('aspect presets', () => {
  it('match the output sizes in PLAN.md §1', () => {
    expect(getAspect('9:16')).toMatchObject({ width: 1080, height: 1920 });
    expect(getAspect('16:9')).toMatchObject({ width: 1920, height: 1080 });
    expect(getAspect('1:1')).toMatchObject({ width: 1080, height: 1080 });
    expect(ASPECT_PRESETS).toHaveLength(3);
  });
});

describe('fitInside', () => {
  it('is limited by height for a tall frame in a wide box', () => {
    expect(fitInside(1080, 1920, 1000, 960)).toEqual({ width: 540, height: 960 });
  });
  it('is limited by width for a wide frame in a tall box', () => {
    expect(fitInside(1920, 1080, 960, 2000)).toEqual({ width: 960, height: 540 });
  });
  it('returns zero for an empty box instead of NaN', () => {
    expect(fitInside(1080, 1080, 0, 500)).toEqual({ width: 0, height: 0 });
  });
});
