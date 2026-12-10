import { useEffect, useRef, useState } from 'preact/hooks';
import { ASPECT_PRESETS, fitInside, getAspect, type AspectId } from '../core/aspect';
import { render } from '../render/engine';

export function App() {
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
    <div class="app">
      <header class="toolbar">
        <strong class="brand">finroll</strong>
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
      </header>
      <main class="stage" ref={stageRef}>
        {/* width/height attributes = real output resolution; style = on-screen size. */}
        <canvas
          ref={canvasRef}
          width={aspect.width}
          height={aspect.height}
          style={{ width: `${displaySize.width}px`, height: `${displaySize.height}px` }}
        />
      </main>
    </div>
  );
}
