// Sidebar section: export the animation as a video-only MP4.

import { useRef, useState } from 'preact/hooks';
import type { StreamTargetChunk } from 'mediabunny';
import { exportRange, type LengthChoice } from '../core/exportPlan';
import { formatTime } from '../core/music';
import type { RenderSettings } from '../render/engine';
import type { Scene } from '../render/scene';
import { canExportVideo, ExportCancelled, exportMp4 } from '../export/exportMp4';
import type { Player } from './player';

type Props = {
  scene: Scene | null;
  settings: RenderSettings;
  player: Player;
  syncOffsetMs: number;
  baseName: string;
};

// The File System Access API ("Save as…" dialog) only exists in Chromium browsers
// and isn't in TypeScript's DOM types yet, so describe the bit we use.
type SavePicker = (opts: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable(): Promise<WritableStream<StreamTargetChunk>> }>;

export function ExportPanel({ scene, settings, player, syncOffsetMs, baseName }: Props) {
  const [fps, setFps] = useState(settings.height > settings.width ? 60 : 30);
  const [length, setLength] = useState<LengthChoice>('song');
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!canExportVideo()) {
    return <p class="hint">Video export needs a recent Chrome, Edge, Safari or Firefox.</p>;
  }

  async function start() {
    if (!scene) return;
    // Clips start at the playhead; read it now, before anything awaits.
    const range = exportRange(length, player.time, player.duration);
    const shape = settings.height > settings.width ? 'short' : 'video';
    const name = `${baseName}-${shape}-${fps}fps.mp4`;

    // Ask where to save first (browsers only allow the dialog right after a click).
    // Streaming straight to disk keeps memory low, and lets you pick an external drive.
    let writable: WritableStream<StreamTargetChunk> | undefined;
    const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
    if (picker) {
      try {
        const handle = await picker({
          suggestedName: name,
          types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
        });
        writable = await handle.createWritable();
      } catch {
        return; // dialog closed
      }
    }

    const abort = new AbortController();
    abortRef.current = abort;
    setStatus(null);
    setProgress(0);
    const began = performance.now();
    try {
      const blob = await exportMp4({
        scene,
        settings,
        fps,
        range,
        syncOffsetMs,
        writable,
        signal: abort.signal,
        onProgress: (done, total) => setProgress(done / total),
      });
      if (blob) download(blob, name);
      const secs = ((performance.now() - began) / 1000).toFixed(0);
      setStatus(
        `Saved ${name} in ${secs} s. It starts at ${formatTime(range.start)} of your audio file.`,
      );
    } catch (err) {
      setStatus(
        err instanceof ExportCancelled
          ? 'Export cancelled.'
          : `Export failed: ${(err as Error).message}`,
      );
      if (!(err instanceof ExportCancelled)) console.error(err);
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  }

  const exporting = progress !== null;
  return (
    <>
      <div class="export-row">
        <label>
          Length
          <select
            value={length}
            disabled={exporting}
            onChange={(e) =>
              setLength((e.currentTarget as HTMLSelectElement).value as LengthChoice)
            }
          >
            <option value="song">Whole song</option>
            <option value="30">30 s from the playhead</option>
            <option value="60">60 s from the playhead</option>
          </select>
        </label>
        <label>
          Frame rate
          <select
            value={fps}
            disabled={exporting}
            onChange={(e) => setFps(Number((e.currentTarget as HTMLSelectElement).value))}
          >
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>
        </label>
      </div>
      {exporting ? (
        <div class="export-progress">
          <progress value={progress} max={1} />
          <span>{Math.round(progress * 100)}%</span>
          <button onClick={() => abortRef.current?.abort()}>Cancel</button>
        </div>
      ) : (
        <button class="primary" disabled={!scene} onClick={() => void start()}>
          Export MP4
        </button>
      )}
      <p class="hint">
        Video only, without sound. Put it at the start of your editor's timeline with your audio
        file and they line up.
      </p>
      {status && <p class="hint export-status">{status}</p>}
    </>
  );
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Give the browser a moment to start the download before freeing the memory.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
