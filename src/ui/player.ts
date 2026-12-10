// Audio playback + the master clock for the preview.
//
// Why Web Audio and not an <audio> element? <audio>.currentTime only updates
// every ~15-250 ms depending on the browser, which makes notes visibly jitter.
// AudioContext.currentTime is the sound card's own clock: exact, but it only
// advances once per audio buffer (every ~10-20 ms in Chrome), so reading it
// directly each frame still makes motion step unevenly. See `time` below for
// how we turn it into a smooth clock.
//
// The clock also runs with no audio loaded (just silent), so the preview can
// play a .svp on its own.

export class Player {
  private ctx = new AudioContext();
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  /** ctx.currentTime at the moment playback (re)started. */
  private startedAt = 0;
  /** Audio position (s) at the moment playback (re)started, or the paused position. */
  private offset = 0;
  private playing = false;
  /** Last value handed out by `time`, and when (performance.now ms). */
  private smooth: { wall: number; t: number } | null = null;
  /** Length of the timeline when there is no audio (the song length). */
  fallbackDuration = 0;
  /** Called when playback stops by itself at the end. */
  onEnded: (() => void) | null = null;

  get isPlaying() {
    return this.playing;
  }
  get hasAudio() {
    return this.buffer !== null;
  }
  get duration() {
    return Math.max(this.buffer?.duration ?? 0, this.fallbackDuration);
  }

  /** Decodes any format the browser supports (wav, mp3, m4a, flac, ...). */
  async load(data: ArrayBuffer): Promise<AudioBuffer> {
    const buffer = await this.ctx.decodeAudioData(data);
    const wasPlaying = this.playing;
    const at = this.time;
    this.stopSource();
    this.buffer = buffer;
    this.offset = at;
    if (wasPlaying) this.play();
    return buffer;
  }

  /**
   * Where the audio clock is right now, in audio-file seconds.
   * getOutputTimestamp() pairs "the sample leaving the speakers" with the
   * performance.now() moment it was measured, so we can extrapolate to this
   * exact frame (and it already accounts for output latency, e.g. Bluetooth).
   */
  private rawTime(): number {
    const ts = this.ctx.state === 'running' ? this.ctx.getOutputTimestamp?.() : undefined;
    let ctxNow: number;
    if (ts?.contextTime !== undefined && ts.performanceTime) {
      const ahead = Math.min(0.1, Math.max(0, (performance.now() - ts.performanceTime) / 1000));
      ctxNow = ts.contextTime + ahead;
    } else {
      const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
      ctxNow = this.ctx.currentTime - latency;
    }
    return this.offset + (ctxNow - this.startedAt);
  }

  /** Current audio position in seconds — smooth enough to animate with. */
  get time(): number {
    if (!this.playing) return this.offset;
    const clamp = (t: number) => Math.max(this.offset, Math.min(t, this.duration));
    const raw = clamp(this.rawTime());
    const now = performance.now();
    let t = raw;
    const s = this.smooth;
    if (s) {
      // Predict from the last frame using the wall clock, then nudge 10% towards
      // the audio clock. Small differences are jitter and get smoothed away;
      // large ones (a stall, a seek) snap straight to the audio clock.
      const predicted = s.t + (now - s.wall) / 1000;
      const err = raw - predicted;
      t = Math.abs(err) < 0.05 ? Math.max(s.t, predicted + err * 0.1) : raw;
    }
    this.smooth = { wall: now, t };
    return clamp(t);
  }

  play() {
    if (this.playing) return;
    if (this.offset >= this.duration - 0.01) this.offset = 0; // replay from start at the end
    void this.ctx.resume(); // browsers start the context suspended until a click
    this.startedAt = this.ctx.currentTime;
    this.smooth = null;
    if (this.buffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffer;
      src.connect(this.ctx.destination);
      src.start(0, Math.min(this.offset, this.buffer.duration));
      this.source = src;
    }
    this.playing = true;
  }

  pause() {
    if (!this.playing) return;
    this.offset = this.time;
    this.stopSource();
    this.playing = false;
    this.smooth = null;
  }

  seek(t: number) {
    const wasPlaying = this.playing;
    if (wasPlaying) this.pause();
    this.offset = Math.max(0, Math.min(t, this.duration));
    if (wasPlaying) this.play();
  }

  /** Call once per frame: stops at the end of the timeline. */
  tick() {
    if (this.playing && this.time >= this.duration) {
      this.pause();
      this.offset = this.duration;
      this.onEnded?.();
    }
  }

  private stopSource() {
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {
        // already stopped
      }
      this.source.disconnect();
      this.source = null;
    }
  }
}
