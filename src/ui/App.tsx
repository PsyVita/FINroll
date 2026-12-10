import { useEffect, useRef, useState } from 'preact/hooks';
import { ASPECT_PRESETS, fitInside, getAspect, type AspectId } from '../core/aspect';
import { loadSvp, SvpParseError, type LoadResult } from '../core/svp';
import { render } from '../render/engine';
import { DebugView } from './DebugView';

type Loaded = { fileName: string; result: LoadResult };
type View = 'preview' | 'debug';

export function App() {
  const [view, setView] = useState<View>('preview');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openFile(file: File) {
    setError(null);
    try {
      const result = loadSvp(await file.text());
      setLoaded({ fileName: file.name, result });
      setView('debug');
    } catch (err) {
      // SvpParseError messages are written for the user; anything else is a bug.
      setError(err instanceof SvpParseError ? err.message : `Unexpected error: ${String(err)}`);
      console.error(err);
    }
  }

  // Drag-and-drop a .svp anywhere on the page.
  useEffect(() => {
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer?.files[0];
      if (file) void openFile(file);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <div class="app">
      <header class="toolbar">
        <strong class="brand">finroll</strong>
        <label class="button">
          Open .svp…
          <input
            type="file"
            accept=".svp"
            hidden
            onChange={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              const file = input.files?.[0];
              if (file) void openFile(file);
              input.value = ''; // allow re-opening the same file after editing it in SynthV
            }}
          />
        </label>
        <nav class="tabs">
          <button class={view === 'preview' ? 'active' : ''} onClick={() => setView('preview')}>
            Preview
          </button>
          <button
            class={view === 'debug' ? 'active' : ''}
            onClick={() => setView('debug')}
            disabled={!loaded}
            title={loaded ? '' : 'Open a .svp first'}
          >
            Debug
          </button>
        </nav>
        {loaded && <span class="muted">{loaded.fileName}</span>}
      </header>
      {error && <div class="error">⚠ {error}</div>}
      {view === 'debug' && loaded ? (
        <main class="page">
          <DebugView fileName={loaded.fileName} result={loaded.result} />
        </main>
      ) : (
        <Preview />
      )}
    </div>
  );
}

/** M0 test card. In M2 this becomes the real Classic Roll preview. */
function Preview() {
  const [aspectId, setAspectId] = useState<AspectId>('9:16');
  const [playing, setPlaying] = useState(true);
  const aspect = getAspect(aspectId);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 });

  // Scale the canvas (via CSS) to fit the stage whenever the window or aspect changes.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const update = () =>
      setDisplaySize(fitInside(aspect.width, aspect.height, stage.clientWidth, stage.clientHeight));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [aspect.width, aspect.height]);

  // Preview clock. The UI owns "what time is it"; render() just receives `t`.
  // In M2 this clock gets replaced by the audio element's currentTime.
  const timeRef = useRef(0);
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    let frameId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      if (playing) timeRef.current += (now - last) / 1000;
      last = now;
      render(ctx, { width: aspect.width, height: aspect.height }, timeRef.current);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [aspect.width, aspect.height, playing]);

  return (
    <>
      <div class="subbar">
        <label>
          Format{' '}
          <select
            value={aspectId}
            onChange={(e) => setAspectId((e.currentTarget as HTMLSelectElement).value as AspectId)}
          >
            {ASPECT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
      </div>
      <main class="stage" ref={stageRef}>
        {/* width/height attributes = real output resolution; style = on-screen size. */}
        <canvas
          ref={canvasRef}
          width={aspect.width}
          height={aspect.height}
          style={{ width: `${displaySize.width}px`, height: `${displaySize.height}px` }}
        />
      </main>
    </>
  );
}
