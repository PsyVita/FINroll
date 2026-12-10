// Video-only MP4 export (PLAN.md M4, without audio for now).
//
// How it works: for every frame we call the same pure render() the preview uses,
// into an OffscreenCanvas at full output resolution, then hand that canvas to the
// browser's hardware video encoder (WebCodecs) through Mediabunny, which also
// writes the MP4 container. Nothing is uploaded; it all happens in this tab.
//
// Because render() only depends on `t`, the export is frame-exact: it does not
// matter how slowly the frames are produced.

import {
  BufferTarget,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  StreamTarget,
  type StreamTargetChunk,
} from 'mediabunny';
import { frameCount, frameSongTime, type ExportRange } from '../core/exportPlan';
import { render, type RenderSettings } from '../render/engine';
import type { Scene } from '../render/scene';

export type ExportOptions = {
  scene: Scene;
  /** Must include the output width/height. */
  settings: RenderSettings;
  fps: number;
  range: ExportRange;
  syncOffsetMs: number;
  /**
   * Where to write. A WritableStream (from the "Save as" file picker) streams the
   * file to disk as it's made; without one, the video is kept in memory and
   * returned as a Blob for download.
   */
  writable?: WritableStream<StreamTargetChunk>;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
};

export class ExportCancelled extends Error {
  constructor() {
    super('Export cancelled');
  }
}

/** True if this browser can encode video at all (Chrome, Edge, Safari 17+, Firefox 130+). */
export function canExportVideo(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
}

/** Resolves to the finished file as a Blob (in-memory mode) or null (streamed to disk). */
export async function exportMp4(opts: ExportOptions): Promise<Blob | null> {
  const { scene, settings, fps, range, syncOffsetMs, writable, onProgress, signal } = opts;
  const { width, height } = settings;

  // H.264 ("avc") plays everywhere, including YouTube upload and every editor.
  // HEVC is a fallback for browsers that can't encode H.264 at this size.
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc'], { width, height });
  if (!codec) {
    throw new Error(
      `This browser can't encode ${width}×${height} MP4 video. Try a recent Chrome or Edge.`,
    );
  }

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create a drawing surface for the export.');

  const output = new Output({
    // Streamed files put the index at the end (fine for YouTube and editors);
    // in-memory files can put it at the start so they begin playing sooner.
    format: new Mp4OutputFormat({ fastStart: writable ? false : 'in-memory' }),
    target: writable ? new StreamTarget(writable) : new BufferTarget(),
  });
  const source = new CanvasSource(canvas, { codec, quality: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();

  const total = frameCount(range, fps);
  try {
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new ExportCancelled();
      render(ctx, scene, settings, frameSongTime(i, fps, range, syncOffsetMs));
      // Awaiting add() waits for the encoder when it's busy (backpressure),
      // so memory stays flat however long the song is.
      await source.add(i / fps, 1 / fps);
      if (i % 15 === 0 || i === total - 1) {
        onProgress?.(i + 1, total);
        // Let the page update the progress bar and notice a Cancel click.
        await yieldToPage();
      }
    }
    await output.finalize();
  } catch (err) {
    if (output.state !== 'finalized') await output.cancel().catch(() => undefined);
    throw signal?.aborted ? new ExportCancelled() : err;
  }

  if (writable) return null;
  const buffer = (output.target as BufferTarget).buffer;
  return buffer ? new Blob([buffer], { type: 'video/mp4' }) : null;
}

/**
 * Gives the browser a moment to handle clicks and repaint. A MessageChannel is
 * used instead of setTimeout because browsers slow timers in background tabs to
 * once per second (or less), which would make an export crawl if you switch tabs.
 */
function yieldToPage(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(null);
  });
}
