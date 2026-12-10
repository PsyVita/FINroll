// Output video formats supported by finroll (PLAN.md §1).
// This lives in core/ because both the preview UI and the exporter need it,
// and it is plain data — no DOM.

export type AspectId = '9:16' | '16:9' | '1:1';

export type AspectPreset = {
  id: AspectId;
  label: string;
  width: number; // output pixels
  height: number;
};

export const ASPECT_PRESETS: readonly AspectPreset[] = [
  { id: '9:16', label: 'Shorts 9:16 (1080×1920)', width: 1080, height: 1920 },
  { id: '16:9', label: 'Video 16:9 (1920×1080)', width: 1920, height: 1080 },
  { id: '1:1', label: 'Square 1:1 (1080×1080)', width: 1080, height: 1080 },
];

export function getAspect(id: AspectId): AspectPreset {
  const preset = ASPECT_PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`Unknown aspect: ${id}`);
  return preset;
}

/**
 * Largest size with the frame's aspect ratio that fits inside a box.
 * Used to scale the full-resolution canvas down for on-screen preview.
 * The canvas itself always renders at full output resolution, so preview
 * and export draw exactly the same pixels — only CSS scaling differs.
 */
export function fitInside(
  frameW: number,
  frameH: number,
  boxW: number,
  boxH: number,
): { width: number; height: number } {
  if (boxW <= 0 || boxH <= 0) return { width: 0, height: 0 };
  const scale = Math.min(boxW / frameW, boxH / frameH);
  return { width: Math.floor(frameW * scale), height: Math.floor(frameH * scale) };
}
