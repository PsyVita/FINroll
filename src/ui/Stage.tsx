// The preview canvas + its animation loop.
//
// Each frame: ask the Player what time the AUDIO is at, convert to SONG time
// with the sync offset, and call render(). The canvas always has the full
// output resolution; CSS only scales it down to fit (see fitInside).

import { useEffect, useRef, useState } from 'preact/hooks';
import { fitInside, type AspectPreset } from '../core/aspect';
import { render, type RenderSettings } from '../render/engine';
import type { Scene } from '../render/scene';
import type { Player } from './player';

type Props = {
  player: Player;
  scene: Scene | null;
  aspect: AspectPreset;
  /** ms; positive = the vocals in the audio come later than in the project. */
  syncOffsetMs: number;
  settings: Omit<RenderSettings, 'width' | 'height'>;
  /** Called every frame with the audio time, so the transport bar can update. */
  onFrame: (audioTime: number) => void;
};

export function Stage({ player, scene, aspect, syncOffsetMs, settings, onFrame }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 });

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

  // Keep the latest props in a ref so the animation loop never needs restarting.
  const live = useRef({ scene, syncOffsetMs, settings, onFrame, aspect });
  live.current = { scene, syncOffsetMs, settings, onFrame, aspect };

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    let frameId = 0;
    const tick = () => {
      const { scene, syncOffsetMs, settings, onFrame, aspect } = live.current;
      player.tick();
      const audioTime = player.time;
      const songTime = audioTime - syncOffsetMs / 1000;
      render(ctx, scene, { ...settings, width: aspect.width, height: aspect.height }, songTime);
      onFrame(audioTime);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [player]);

  return (
    <div class="stage" ref={stageRef}>
      <canvas
        ref={canvasRef}
        width={aspect.width}
        height={aspect.height}
        style={{ width: `${displaySize.width}px`, height: `${displaySize.height}px` }}
      />
    </div>
  );
}
