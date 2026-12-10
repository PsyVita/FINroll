// Audio playback + the master clock for the preview.
//
// Why Web Audio and not an <audio> element? <audio>.currentTime only updates
// every ~15-250 ms depending on the browser, which makes notes visibly jitter.
// AudioContext.currentTime is the sound card's own clock: smooth and exact.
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

  /** Current audio position in seconds. */
  get time(): number {
    if (!this.playing) return this.offset;
    // outputLatency = time between "scheduled" and "actually coming out of the speakers".
    // Subtracting it keeps the picture in sync with what you hear (matters on Bluetooth).
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    const t = this.offset + (this.ctx.currentTime - this.startedAt) - latency;
    return Math.max(this.offset, Math.min(t, this.duration));
  }

  play() {
    if (this.playing) return;
    if (this.offset >= this.duration - 0.01) this.offset = 0; // replay from start at the end
    void this.ctx.resume(); // browsers start the context suspended until a click
    this.startedAt = this.ctx.currentTime;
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
