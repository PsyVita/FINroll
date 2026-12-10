// Play/pause + time display + scrub bar.
// The time and slider are updated straight from the animation loop through
// refs (not Preact state) so the UI doesn't re-render 60 times a second.

import type { ComponentChildren, Ref } from 'preact';
import type { Player } from './player';

export type TransportRefs = {
  time: Ref<HTMLSpanElement>;
  scrub: Ref<HTMLInputElement>;
};

export function Transport({
  player,
  playing,
  onToggle,
  refs,
  audio,
}: {
  player: Player;
  playing: boolean;
  onToggle: () => void;
  refs: TransportRefs;
  /** Shows the loaded audio file, or a button to add one. */
  audio: ComponentChildren;
}) {
  return (
    <div class="transport">
      <button class="play" onClick={onToggle} title="Play / pause (Space)">
        {playing ? '❚❚' : '▶'}
      </button>
      <span class="time" ref={refs.time}>
        0:00.000
      </span>
      <input
        ref={refs.scrub}
        class="scrub"
        type="range"
        min={0}
        max={1000}
        step={0.01}
        defaultValue="0"
        onInput={(e) => player.seek(Number((e.currentTarget as HTMLInputElement).value))}
        aria-label="Position"
      />
      {audio}
    </div>
  );
}
