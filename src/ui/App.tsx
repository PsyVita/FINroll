import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ASPECT_PRESETS, getAspect, type AspectId } from '../core/aspect';
import { formatTime } from '../core/music';
import type { PitchCurve } from '../core/pitch/curve';
import { isSidecar, sidecarCurves } from '../core/pitch/sidecar';
import { loadSvp, SvpParseError, type LoadResult } from '../core/svp';
import type { CameraMode } from '../render/camera';
import { FONT } from '../render/riso';
import type { DanceWho } from '../render/characterStage';
import { BEAT_PRESETS, DEFAULT_BEAT, type BeatParams, type DanceStyle } from '../render/dance';
import type { StageLayout, StageSize } from '../render/layout';
import type { LyricStyle } from '../render/lyrics';
import { buildScene, type CharacterImage } from '../render/scene';
import logoMark from '../assets/logo-mark.svg';
import { DebugView } from './DebugView';
import { trackStemPitch } from './stemPitch';
import { ExportPanel } from './ExportPanel';
import { Player } from './player';
import { Stage } from './Stage';
import { Transport } from './Transport';

type Loaded = { fileName: string; result: LoadResult };
type TrackPitch = { curve: PitchCurve; source: 'sidecar' | 'tracked' };

/** Where each track's pitch line comes from, as shown next to the track. */
const SOURCE_LABEL = { sidecar: 'SynthV', tracked: 'vocal', reconstructed: 'notes' } as const;
type View = 'preview' | 'debug';

const AUDIO_EXT = /\.(wav|mp3|m4a|aac|flac|ogg|opus|aif|aiff)$/i;

/** localStorage can throw (private mode, blocked storage) — never let that break the app. */
const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};

export function App() {
  const player = useMemo(() => new Player(), []);
  const [view, setView] = useState<View>('preview');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [audioName, setAudioName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [aspectId, setAspectId] = useState<AspectId>('16:9');
  const [visibleIds, setVisibleIds] = useState<Set<string>>(new Set());
  const [syncOffsetMs, setSyncOffsetMs] = useState(0);
  const [lyricStyle, setLyricStyle] = useState<LyricStyle>('below');
  const [showPitchHandles, setShowPitchHandles] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('hold');
  const [stageLayout, setStageLayout] = useState<StageLayout>('side');
  const [danceStyle, setDanceStyle] = useState<DanceStyle>('beat');
  const [danceAmount, setDanceAmount] = useState(0.6);
  // Adjustable bounce/bob: the knobs, and which preset filled them ('custom' once edited).
  const [beatParams, setBeatParams] = useState<BeatParams>(DEFAULT_BEAT);
  const [beatPreset, setBeatPreset] = useState('gentle-bob');
  const tweakBeat = (change: Partial<BeatParams>) => {
    setBeatParams((p) => ({ ...p, ...change }));
    setBeatPreset('custom');
  };
  const [danceWho, setDanceWho] = useState<DanceWho>('singers-more');
  const [stageSize, setStageSize] = useState<StageSize>('fit');
  const [characters, setCharacters] = useState<Map<string, CharacterImage>>(new Map());
  const [headImage, setHeadImage] = useState<CharacterImage | undefined>(undefined);
  // Detailed pitch lines per track id: tracked from a vocal stem, or pasted from SynthV.
  const [pitches, setPitches] = useState<Map<string, TrackPitch>>(new Map());
  const [info, setInfo] = useState<string | null>(null);

  const song = loaded?.result.song ?? null;
  const scene = useMemo(
    () => (song ? buildScene(song, visibleIds, characters, headImage, pitches) : null),
    [song, visibleIds, characters, headImage, pitches],
  );
  const aspect = getAspect(aspectId);

  // Remember the sync offset per project file name.
  const offsetKey = loaded ? `finroll:offset:${loaded.fileName}` : null;
  const changeOffset = (ms: number) => {
    const v = Math.round(Math.max(-5000, Math.min(5000, ms)));
    setSyncOffsetMs(v);
    if (offsetKey) storage.set(offsetKey, String(v));
  };

  useEffect(() => {
    player.fallbackDuration = (song?.durationSec ?? 0) + Math.max(0, syncOffsetMs / 1000) + 1;
  }, [player, song, syncOffsetMs]);
  useEffect(() => {
    player.onEnded = () => setPlaying(false);
  }, [player]);

  const togglePlay = useCallback(() => {
    if (player.isPlaying) player.pause();
    else player.play();
    setPlaying(player.isPlaying);
  }, [player]);

  async function openFile(file: File) {
    setError(null);
    try {
      if (file.name.toLowerCase().endsWith('.svp')) {
        const result = loadSvp(await file.text());
        // Canvas text only uses a web font once it's loaded, and Japanese glyphs load
        // on demand — so ask for exactly the characters this song's lyrics use.
        const chars = [
          ...new Set(result.song.tracks.flatMap((t) => t.notes.map((n) => n.lyric)).join('')),
        ].join('');
        await Promise.all([
          document.fonts.load(`500 16px ${FONT}`, chars + 'FINroll'),
          document.fonts.load(`800 16px ${FONT}`, chars + 'FINroll'),
        ]).catch(() => undefined);
        setLoaded({ fileName: file.name, result });
        setCharacters(new Map());
        setHeadImage(undefined);
        setPitches(new Map());
        setVisibleIds(new Set(result.song.tracks.filter((t) => t.visible).map((t) => t.id)));
        setSyncOffsetMs(Number(storage.get(`finroll:offset:${file.name}`) ?? 0) || 0);
        player.seek(0);
      } else if (file.name.toLowerCase().endsWith('.json')) {
        loadSidecarText(await file.text());
      } else if (AUDIO_EXT.test(file.name) || file.type.startsWith('audio/')) {
        setBusy(`Decoding ${file.name}…`);
        await player.load(await file.arrayBuffer());
        setAudioName(file.name);
      } else {
        setError(`Don't know what to do with "${file.name}". Drop a .svp or an audio file.`);
      }
    } catch (err) {
      setError(
        err instanceof SvpParseError
          ? err.message
          : `Could not open ${file.name}: ${(err as Error).message ?? String(err)}`,
      );
      console.error(err);
    } finally {
      setBusy(null);
    }
  }

  // Drag-and-drop files anywhere (a .svp and an audio file can be dropped together).
  useEffect(() => {
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      for (const file of Array.from(e.dataTransfer?.files ?? [])) void openFile(file);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // Keyboard shortcuts (ignored while typing in an input).
  const offsetRef = useRef(syncOffsetMs);
  offsetRef.current = syncOffsetMs;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') return;
      if (el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') player.seek(player.time - (e.shiftKey ? 1 : 5));
      else if (e.code === 'ArrowRight') player.seek(player.time + (e.shiftKey ? 1 : 5));
      else if (e.key === '[') changeOffset(offsetRef.current - 10);
      else if (e.key === ']') changeOffset(offsetRef.current + 10);
      else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Transport bar is updated from the animation loop, not via state.
  const timeRef = useRef<HTMLSpanElement>(null);
  const scrubRef = useRef<HTMLInputElement>(null);
  const onFrame = useCallback(
    (audioTime: number) => {
      const scrub = scrubRef.current;
      if (scrub) {
        const max = String(player.duration);
        if (scrub.max !== max) scrub.max = max;
        if (document.activeElement !== scrub || player.isPlaying) scrub.value = String(audioTime);
      }
      if (timeRef.current) {
        timeRef.current.textContent = `${formatTime(audioTime)} / ${formatTime(player.duration)}`;
      }
    },
    [player],
  );

  /** Apply SynthV's own pitch lines (from the export script's JSON). */
  function loadSidecarText(text: string): boolean {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return false;
    }
    if (!isSidecar(data)) return false;
    if (!song) {
      setError('Open the .svp first, then paste the pitch from SynthV.');
      return true;
    }
    const curves = sidecarCurves(data, song.tempo, song.durationSec);
    const next = new Map(pitches);
    for (const [id, curve] of curves) next.set(id, { curve, source: 'sidecar' });
    setPitches(next);
    setError(null);
    setInfo(
      `Loaded SynthV's pitch lines for ${curves.size} track(s).` +
        (data.pending
          ? ` ${data.pending} part(s) were still computing in SynthV: wait for the lines to appear there and export again.`
          : ''),
    );
    return true;
  }

  async function setVocalStem(trackId: string, file: File) {
    const track = song?.tracks.find((t) => t.id === trackId);
    if (!track) return;
    setBusy(`Finding the pitch in ${file.name}…`);
    try {
      const curve = await trackStemPitch(file, track.notes);
      setPitches((prev) => new Map(prev).set(trackId, { curve, source: 'tracked' }));
      setInfo(`Pitch line for ${track.name} now follows ${file.name}.`);
    } catch (err) {
      setError(`Could not analyse ${file.name}: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  // ⌘V / Ctrl+V anywhere: accept the JSON copied by the SynthV script.
  const sidecarRef = useRef(loadSidecarText);
  sidecarRef.current = loadSidecarText;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
      const text = e.clipboardData?.getData('text') ?? '';
      if (text.includes('finroll-pitch') && sidecarRef.current(text)) e.preventDefault();
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);
  useEffect(() => {
    if (!info) return;
    const id = setTimeout(() => setInfo(null), 8000);
    return () => clearTimeout(id);
  }, [info]);

  /** Decodes a picture once, so drawing it every frame is cheap. */
  async function readPicture(file: File): Promise<CharacterImage | null> {
    try {
      return await trimTransparentEdges(await createImageBitmap(file));
    } catch {
      setError(
        `Could not read "${file.name}" as an image. Use a PNG (transparent background works best), JPG or WebP.`,
      );
      return null;
    }
  }

  async function setCharacter(trackId: string, file: File | null) {
    const next = new Map(characters);
    if (file) {
      const img = await readPicture(file);
      if (!img) return;
      next.set(trackId, img);
    } else next.delete(trackId);
    setCharacters(next);
  }

  async function setHead(file: File | null) {
    setHeadImage(file ? ((await readPicture(file)) ?? headImage) : undefined);
  }

  /**
   * Clicking the logo starts fresh by reloading the page. Files only live in
   * this tab's memory, so ask first if anything would be lost.
   */
  function startOver() {
    const hasWork = loaded !== null || audioName !== null;
    if (
      hasWork &&
      !window.confirm(
        'Start over? This closes your project, audio and pictures. Your files on disk are not changed.',
      )
    )
      return;
    window.location.reload();
  }

  const toggleTrack = (id: string) =>
    setVisibleIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div class="app">
      <header class="toolbar">
        <button class="brand" onClick={startOver} title="Start over">
          <img src={logoMark} alt="" />
          FINroll
        </button>
        <FileButton label="Open .svp…" accept=".svp" onFile={openFile} />
        <FileButton label="Open audio…" accept="audio/*,.wav,.mp3,.m4a,.flac" onFile={openFile} />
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
        <span class="muted files">
          {loaded?.fileName ?? 'no project'} · {audioName ?? 'no audio'}
        </span>
      </header>
      {error && <div class="error">⚠ {error}</div>}
      {busy && <div class="notice">{busy}</div>}
      {info && !busy && <div class="notice">{info}</div>}

      {view === 'debug' && loaded ? (
        <main class="page">
          <DebugView fileName={loaded.fileName} result={loaded.result} />
        </main>
      ) : (
        <div class="workspace">
          <div class="center">
            <Stage
              player={player}
              scene={scene}
              aspect={aspect}
              syncOffsetMs={syncOffsetMs}
              settings={{
                lyricStyle,
                showPitchHandles,
                cameraMode,
                stageLayout,
                danceStyle,
                danceAmount,
                beatParams,
                danceWho,
                stageSize,
              }}
              onFrame={onFrame}
            />
            <Transport
              player={player}
              playing={playing}
              onToggle={togglePlay}
              refs={{ time: timeRef, scrub: scrubRef }}
              audio={
                audioName ? (
                  <span class="muted audio-name" title={audioName}>
                    ♪ {audioName}
                  </span>
                ) : (
                  <FileButton
                    label="Add audio to hear it"
                    accept="audio/*,.wav,.mp3,.m4a,.flac"
                    onFile={openFile}
                  />
                )
              }
            />
          </div>
          <aside class="sidebar">
            <section>
              <h4>Format</h4>
              <select
                value={aspectId}
                onChange={(e) =>
                  setAspectId((e.currentTarget as HTMLSelectElement).value as AspectId)
                }
              >
                {ASPECT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </section>

            <section>
              <h4>Camera</h4>
              <select
                value={cameraMode}
                onChange={(e) =>
                  setCameraMode((e.currentTarget as HTMLSelectElement).value as CameraMode)
                }
              >
                <option value="hold">Still, moves only when the melody leaves the frame</option>
                <option value="fixed">Fixed on the whole song</option>
              </select>
            </section>

            <section>
              <h4>Singers' stage</h4>
              <select
                value={stageLayout}
                onChange={(e) =>
                  setStageLayout((e.currentTarget as HTMLSelectElement).value as StageLayout)
                }
              >
                <option value="side">Beside the roll (below it in 9:16)</option>
                <option value="duet">Duet: one singer on each side of the roll</option>
                <option value="off">Off</option>
              </select>
              {stageLayout !== 'off' && (
                <label class="field">
                  Panel size
                  <select
                    value={stageSize}
                    onChange={(e) =>
                      setStageSize((e.currentTarget as HTMLSelectElement).value as StageSize)
                    }
                  >
                    <option value="fit">Fit the pictures</option>
                    <option value="slim">Slim</option>
                    <option value="wide">Wide</option>
                  </select>
                </label>
              )}
              <label class="field">
                Dance
                <select
                  value={danceStyle === 'beat' ? `beat:${beatPreset}` : danceStyle}
                  onChange={(e) => {
                    const v = (e.currentTarget as HTMLSelectElement).value;
                    if (v.startsWith('beat:')) {
                      const preset = BEAT_PRESETS.find((b) => `beat:${b.id}` === v);
                      if (preset) {
                        setBeatParams(preset.p);
                        setBeatPreset(preset.id);
                      }
                      setDanceStyle('beat');
                    } else setDanceStyle(v as DanceStyle);
                  }}
                >
                  <optgroup label="Bounce & bob (adjustable)">
                    {BEAT_PRESETS.map((b) => (
                      <option key={b.id} value={`beat:${b.id}`}>
                        {b.label}
                      </option>
                    ))}
                    {beatPreset === 'custom' && (
                      <option value="beat:custom">Your own bounce/bob</option>
                    )}
                  </optgroup>
                  <optgroup label="Mixes (change every 4 bars)">
                    <option value="auto">Auto: picked from the tempo</option>
                    <option value="chill">Chill: sway and breathe</option>
                    <option value="groove">Groove: bob, step, twist</option>
                    <option value="hype">Hype: bounce and jump</option>
                  </optgroup>
                  <optgroup label="One move, all song">
                    <option value="bounce">Bounce on every beat</option>
                    <option value="bob">Bob: dip on every beat</option>
                    <option value="hopside">Hop side to side</option>
                    <option value="jump">Big jump every other beat</option>
                    <option value="pulse">Pulse: grow on the beat</option>
                    <option value="nod">Nod on the beat</option>
                    <option value="rock">Rock left and right</option>
                    <option value="sway">Sway</option>
                    <option value="step">Step side to side</option>
                    <option value="wiggle">Wiggle</option>
                    <option value="twist">Twist</option>
                    <option value="shake">Shake</option>
                    <option value="breathe">Breathe (gentle)</option>
                    <option value="float">Float (slow drift)</option>
                  </optgroup>
                  <option value="still">Still</option>
                </select>
              </label>
              {danceStyle === 'beat' && <BeatKnobs p={beatParams} onChange={tweakBeat} />}
              {danceStyle !== 'still' && (
                <>
                  {danceStyle !== 'beat' && (
                    <label class="field">
                      Move size
                      <select
                        value={String(danceAmount)}
                        onChange={(e) =>
                          setDanceAmount(Number((e.currentTarget as HTMLSelectElement).value))
                        }
                      >
                        <option value="0.35">Tiny</option>
                        <option value="0.6">Small</option>
                        <option value="1">Normal</option>
                        <option value="1.5">Big</option>
                      </select>
                    </label>
                  )}
                  <label class="field">
                    Who dances
                    <select
                      value={danceWho}
                      onChange={(e) =>
                        setDanceWho((e.currentTarget as HTMLSelectElement).value as DanceWho)
                      }
                    >
                      <option value="singers-more">Everyone, singers dance more</option>
                      <option value="singers-only">Only whoever is singing</option>
                      <option value="everyone">Everyone the same</option>
                    </select>
                  </label>
                </>
              )}
            </section>

            <section>
              <h4>Sync offset</h4>
              <p class="hint">
                If the notes run ahead of the audio, increase this. Shortcut: <kbd>[</kbd>{' '}
                <kbd>]</kbd> = ±10 ms.
              </p>
              <div class="offset">
                <button onClick={() => changeOffset(syncOffsetMs - 10)}>−10</button>
                <input
                  type="number"
                  step={1}
                  value={syncOffsetMs}
                  onChange={(e) =>
                    changeOffset(Number((e.currentTarget as HTMLInputElement).value))
                  }
                />
                <span>ms</span>
                <button onClick={() => changeOffset(syncOffsetMs + 10)}>+10</button>
              </div>
              <input
                type="range"
                min={-2000}
                max={2000}
                step={5}
                value={syncOffsetMs}
                onInput={(e) => changeOffset(Number((e.currentTarget as HTMLInputElement).value))}
                aria-label="Sync offset"
              />
            </section>

            {song && (
              <section>
                <h4>Tracks</h4>
                <ul class="tracklist">
                  {song.tracks.map((t) => {
                    const st = scene?.tracks.find((s) => s.track.id === t.id);
                    return (
                      <li key={t.id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={visibleIds.has(t.id)}
                            onChange={() => toggleTrack(t.id)}
                          />
                          <span class="swatch" style={{ background: st?.color ?? 'transparent' }} />
                          <span class="tname">{t.name}</span>
                        </label>
                        <span class="row-end">
                          <span class={`badge src-${st?.pitchSource ?? 'reconstructed'}`}>
                            {SOURCE_LABEL[st?.pitchSource ?? 'reconstructed']}
                          </span>
                          <FileButton
                            label="Vocal…"
                            small
                            accept="audio/*,.wav,.mp3,.m4a,.flac"
                            onFile={(f) => void setVocalStem(t.id, f)}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <details class="hint vocal-help">
                  <summary>Make the pitch lines match SynthV</summary>
                  <p>
                    The <span class="badge src-reconstructed">notes</span> line is a guess from the
                    notes. For the real line, use one of these:
                  </p>
                  <p>
                    <strong>From SynthV (exact):</strong>{' '}
                    <a href="./finroll-export-pitch.js" download>
                      download the FINroll script
                    </a>
                    , put it in SynthV's scripts folder (Scripts → Open Scripts Folder, then
                    Rescan), run <em>FINroll → Export pitch for FINroll</em>, then press ⌘V / Ctrl+V
                    here.
                  </p>
                  <p>
                    <strong>From audio:</strong> export each singer's vocal on its own from SynthV
                    and click <em>Vocal…</em> next to that track.
                  </p>
                </details>
              </section>
            )}

            {song && (
              <section>
                <h4>Pictures</h4>
                <ul class="tracklist">
                  <li>
                    <span class="tname">
                      On the pitch line: {headImage ? 'your picture' : 'fish'}
                    </span>
                    {headImage ? (
                      <button class="small" onClick={() => void setHead(null)}>
                        Back to fish
                      </button>
                    ) : (
                      <FileButton
                        label="Use my picture"
                        small
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onFile={(f) => void setHead(f)}
                      />
                    )}
                  </li>
                  {scene?.tracks.map((st) => (
                    <li key={st.track.id}>
                      <span class="swatch" style={{ background: st.color }} />
                      <span class="tname">{st.track.name}</span>
                      {characters.has(st.track.id) ? (
                        <button class="small" onClick={() => void setCharacter(st.track.id, null)}>
                          Remove
                        </button>
                      ) : (
                        <FileButton
                          label="Add picture"
                          small
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onFile={(f) => void setCharacter(st.track.id, f)}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                <p class="hint">
                  Singer pictures stand on the stage and dance to the beat; whoever is singing
                  dances most. Transparent PNGs look best.
                </p>
              </section>
            )}

            <section>
              <h4>Lyrics</h4>
              <select
                value={lyricStyle}
                onChange={(e) =>
                  setLyricStyle((e.currentTarget as HTMLSelectElement).value as LyricStyle)
                }
              >
                <option value="below">Under the notes</option>
                <option value="inside">Inside the notes (fills as sung)</option>
                <optgroup label="Pop up as they're sung">
                  <option value="pop">Pop: bounce up with a highlight</option>
                  <option value="bubble">Speech bubbles</option>
                  <option value="stamp">Stamp: slam down in a block</option>
                  <option value="type">Typewriter: letter by letter</option>
                  <option value="wave">Wave: letters jump in</option>
                  <option value="float">Float away after singing</option>
                </optgroup>
                <option value="caption">Caption line at the bottom</option>
                <option value="off">Off</option>
              </select>
            </section>

            <section>
              <h4>Show</h4>
              <label class="check">
                <input
                  type="checkbox"
                  checked={showPitchHandles}
                  onChange={() => setShowPitchHandles(!showPitchHandles)}
                />{' '}
                SynthV pitch handles (debug)
              </label>
            </section>

            <section>
              <h4>Export video</h4>
              <ExportPanel
                scene={scene}
                settings={{
                  lyricStyle,
                  showPitchHandles,
                  cameraMode,
                  stageLayout,
                  danceStyle,
                  danceAmount,
                  beatParams,
                  danceWho,
                  stageSize,
                  width: aspect.width,
                  height: aspect.height,
                }}
                player={player}
                syncOffsetMs={syncOffsetMs}
                baseName={(loaded?.fileName ?? 'finroll').replace(/\.svp$/i, '')}
              />
            </section>

            <section class="hint">
              <kbd>Space</kbd> play/pause · <kbd>←</kbd> <kbd>→</kbd> ±5 s (<kbd>Shift</kbd> ±1 s)
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

/**
 * Crops away fully transparent margins, so a character drawn small in the
 * middle of a big transparent canvas still fills the stage.
 */
async function trimTransparentEdges(img: ImageBitmap): Promise<ImageBitmap> {
  const c = new OffscreenCanvas(img.width, img.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return img;
  g.drawImage(img, 0, 0);
  const { data, width, height } = g.getImageData(0, 0, img.width, img.height);
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return img; // fully transparent: leave it alone
  if (x0 === 0 && y0 === 0 && x1 === width - 1 && y1 === height - 1) return img;
  return createImageBitmap(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}

type Timing = 'half' | 'beat' | 'double' | 'off' | 'swing';
const timingOf = (p: BeatParams): Timing =>
  p.swing > 0
    ? 'swing'
    : p.offbeat
      ? 'off'
      : p.rate === 0.5
        ? 'half'
        : p.rate === 2
          ? 'double'
          : 'beat';
const TIMINGS: Record<Timing, Pick<BeatParams, 'rate' | 'offbeat' | 'swing'>> = {
  half: { rate: 0.5, offbeat: false, swing: 0 },
  beat: { rate: 1, offbeat: false, swing: 0 },
  double: { rate: 2, offbeat: false, swing: 0 },
  off: { rate: 1, offbeat: true, swing: 0 },
  swing: { rate: 2, offbeat: false, swing: 0.3 },
};

/** The knobs of the adjustable bounce/bob. */
function BeatKnobs(props: { p: BeatParams; onChange: (c: Partial<BeatParams>) => void }) {
  const { p, onChange } = props;
  const slider = (
    label: string,
    key: 'height' | 'squash' | 'tilt' | 'sway',
    max: number,
    step: number,
  ) => (
    <label class="field knob">
      <span>
        {label} <output>{Math.round((p[key] / max) * 100)}%</output>
      </span>
      <input
        type="range"
        min={0}
        max={max}
        step={step}
        value={p[key]}
        onInput={(e) => onChange({ [key]: Number((e.currentTarget as HTMLInputElement).value) })}
      />
    </label>
  );
  return (
    <div class="knobs">
      <label class="field">
        Type
        <select
          value={p.kind}
          onChange={(e) =>
            onChange({ kind: (e.currentTarget as HTMLSelectElement).value as BeatParams['kind'] })
          }
        >
          <option value="bob">Bob: dip down on the beat</option>
          <option value="bounce">Bounce: hop up on the beat</option>
        </select>
      </label>
      <label class="field">
        Timing
        <select
          value={timingOf(p)}
          onChange={(e) =>
            onChange(TIMINGS[(e.currentTarget as HTMLSelectElement).value as Timing])
          }
        >
          <option value="half">Every 2 beats (slow)</option>
          <option value="beat">Every beat</option>
          <option value="double">Twice per beat (fast)</option>
          <option value="off">Off-beat (between beats)</option>
          <option value="swing">Swing (long-short)</option>
        </select>
      </label>
      {slider('Height', 'height', 2, 0.05)}
      {slider('Squash', 'squash', 0.2, 0.005)}
      {slider('Tilt', 'tilt', 0.1, 0.0025)}
      {slider('Side sway', 'sway', 1.5, 0.05)}
    </div>
  );
}

function FileButton({
  label,
  accept,
  onFile,
  small = false,
}: {
  label: string;
  accept: string;
  onFile: (f: File) => void;
  small?: boolean;
}) {
  return (
    <label class={small ? 'button small' : 'button'}>
      {label}
      <input
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const input = e.currentTarget as HTMLInputElement;
          const file = input.files?.[0];
          if (file) onFile(file);
          input.value = ''; // allow re-opening the same file after editing it
        }}
      />
    </label>
  );
}
