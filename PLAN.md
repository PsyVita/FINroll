# FINroll — SynthV project → animated video

> Working title (fin + piano roll). Rename freely.
> A tool that takes a Synthesizer V project (`.svp`) plus the rendered audio and produces a synced, stylized animation — piano roll, pitch curves, lyrics, effects — for YouTube Shorts and regular videos.

---

## 0. How to use this file (for Claude Code)

- Read the whole plan before writing code. Work milestone by milestone (§9) and meet each milestone's "done when" before moving on.
- **Before M1, ask the user for 2–3 real `.svp` files** (ideally: one duet, one with heavy manual pitch tuning, one saved from the SynthV plugin inside Logic Pro) plus matching audio exports (full mix + solo vocal stems). Put them in `fixtures/` (gitignore them if the user prefers).
- The owner is a student who wants to **understand and maintain** this code. Prefer clear code over clever code, comment the _why_, and explain non-obvious decisions in each milestone summary.
- **Hard rule: no generative AI in the product or its bundled assets** (§10).
- Anything marked **(verify)** below is a best guess. Check it against the fixtures before relying on it. If a fixture contradicts this doc, update this file and tell the user.
- Owner's setup: Synthesizer V Studio 2 Pro, often used as a plugin inside Logic Pro. Makes covers and originals, often duets (e.g. two voicebanks trading lines). Lyrics are mostly English, sometimes Japanese or Thai.

---

## 1. Goals / non-goals

**Goals**

- Load `.svp` + audio → live preview in the browser → export MP4 (H.264 + AAC) at 1080×1920, 1920×1080 or 1080×1080, 30 or 60 fps.
- Many visual styles built from **mix-and-match layers + presets**, not one fixed look.
- Preview and export are **pixel-identical** (deterministic renderer).
- Feels great on a phone: readable, hooky, rhythmic.

**Non-goals (v1)**: editing the SVP, synthesizing vocals, live streaming, mobile app, any AI features.

---

## 2. Stack

- **TypeScript + Vite**, single app (no monorepo).
- **Canvas 2D** renderer for v1 (simple, fast enough for 1080p60 with caching). Keep it behind an interface so a PixiJS/WebGL backend can be added later for heavy effects.
- **UI**: **Preact** (decided in M0 — see "Decisions log" below). Tweakpane is a quick way to build parameter panels.
- **Export**: WebCodecs `VideoEncoder` / `AudioEncoder` + an MP4 muxer (Mediabunny, successor to mp4-muxer — verify current name/API). Fallback: PNG frame sequence + ffmpeg via a small Node CLI (Puppeteer drives the same renderer).
- **Tests**: Vitest, focused on parser and timing math.
- **Fonts**: bundle Noto Sans, Noto Sans JP, Noto Sans Thai, plus 2–3 OFL display/handwritten fonts.
- Alternative considered: **Remotion** (React-based video framework). Great developer experience but adds React and its own license terms. Revisit only if the custom exporter becomes painful.

---

## 3. Repo layout

```
finroll/
  CLAUDE.md            # short: conventions + "read PLAN.md first"
  PLAN.md
  ASSETS.md            # license of every bundled font/texture
  src/
    core/              # NO DOM access in here
      svp/             # types.ts, parse.ts, resolve.ts
      timeline.ts      # Song model, tempo map, blick <-> seconds
      pitch/           # sidecar.ts, tracked.ts (YIN/pYIN), reconstruct.ts
      audio/           # offline feature extraction (RMS, onsets, bands)
      sections.ts      # section detection + user markers
    render/
      engine.ts        # render(ctx, song, settings, t) — pure
      camera.ts
      director.ts      # schedules camera moves / scene changes
      rng.ts           # seeded RNG (Math.random is banned in render/)
      layers/          # background, grid, notes, pitchLine, lyrics,
                       # paramFx, particles, overlays, post
      themes/          # presets = layer stacks + params (JSON)
    ui/                # app shell, file loading, timeline, panels
    export/            # WebCodecs exporter, frame loop, progress
  tools/
    sv-export-pitch.js # SynthV Studio script: dumps computed pitch
    render-cli.ts      # headless fallback renderer (Puppeteer + ffmpeg)
  fixtures/
  tests/
```

---

## 4. Input: the `.svp` format

**Confirmed**

- `.svp` is a JSON text file.
- 1 quarter note = **705,600,000 blicks** (`SV.QUARTER` in the scripting API).

**Confirmed from fixtures** (M1 — 3 SynthV Studio 2 projects, file `"version": 204`). Parse permissively anyway: ignore unknown keys, never crash on a missing optional key, warn instead.

- Fixture files did **not** end with `\0`; the parser still strips a trailing NUL/BOM just in case.
- `time.tempo[]`: `{ position (blicks), bpm }` → piecewise tempo map (fishbrain has 5 tempo changes). `time.startTimeSeconds` exists (always 0 so far) — meaning unknown, ignored with a warning if non-zero **(verify)**.
- `time.meter[]`: `{ index (0-based measure), numerator, denominator }` (fishbrain has a 2/4 bar at bar 119).
- `library[]`: note groups `{ name, uuid, notes[], parameters{}, pitchControls[], vocalModes{}, musicalScale{} }`. Nearly all notes live here; `mainGroup` was empty in every fixture (still supported).
- `tracks[]`: `{ name, dispColor, dispOrder, renderEnabled, mixer{ gainDecibel, pan, mute, solo, display, fx... }, mainGroup, mainRef, groups[] }`. Array order ≠ display order → sort by `dispOrder`. Empty tracks ("Unnamed Track") are common → skipped with an info message.
- **Group refs** `groups[]` / `mainRef`: `{ groupID, blickOffset, pitchOffset, blickAbsoluteBegin, blickAbsoluteEnd, mute, isInstrumental, database{ name, language, languageOverride, backendType }, voice{}, takes{} }`.
  - note time += `blickOffset` (**can be negative**), pitch += `pitchOffset`.
  - **Clip window**: `blickAbsoluteBegin/End` are absolute project blicks; `End = -1` means open-ended. Notes whose (offset) onset is outside the window are not sung → dropped; a note running past the end is cut at the end. (10 of 3,777 fixture notes were outside.) **(verify edge case: SV may also drop notes that only partly overlap)**
  - **Voice is per group ref**, not per track (`database.name`; can be `""`). Track voice = the voice used by most notes.
  - Sung language = `database.languageOverride` if non-empty, else `database.language` (e.g. Japanese voicebank singing English).
- Note: `{ uuid, musicalType ("singing" | "rap"), lyrics, phonemes, accent, onset, duration, pitch, detune, attributes{ muted, evenSyllableDuration, expValueX/Y, ... }, takes{} }`. `attributes.muted` notes are skipped.
  - Lyric `"-"` = melisma (previous syllable continues on a new pitch).
  - Lyric `"+"` = **next syllable of the previous multi-syllable word** (e.g. `falter` `+` → fal·ter; the word text sits on the first note). Not text to draw.
  - Lyrics can be Japanese characters (`だ`).
- Parameters: `{ mode, points: [b0, v0, b1, v1, ...] }`, group-local blicks. Keys seen: `pitchDelta, vibratoEnv, loudness, tension, breathiness, voicing, gender, toneShift, mouthOpening`. Only mode seen: `"cubic"`. Most curves are empty or all-zero.
  - Cubic interpolation implemented as Catmull-Rom — **(verify)** shape against SV in M3.
- **`pitchControls[]` (new in SV2, matters for §5):** the manual pitch tuning lives here, not in `pitchDelta`. Items: `{ type: "point", pos, pitch, id }` or `{ type: "curve", pos, pitch, id, points: [dBlick, dSemitone, ...] }`. `pos` is group-local blicks, `pitch` is **absolute MIDI (fractional)**. ~19,700 points in the fixtures. Parsed into `Track.pitchControls` (seconds) for the M3 reconstruction.
- `vocalModes{}`: per-mode curves (e.g. `Power`, `Cute`) — not used yet.
- `dispColor`: ARGB hex, alpha first (`"ff7db235"` → `#7db235`). Most tracks share the default green, so themes will need their own palette.
- No markers/sections found in any fixture.
- Top-level also has `uuid, renderConfig, projectMixer, loopBegin, loopEnd, loopEnabled` — unused.
- Reference for edge cases: **LibreSVIP** (MIT, Python) has an SVP model. Read it to confirm field meanings; don't vendor it.

**Output of this stage: a normalized `Song`**

```ts
type Song = {
  tempo: TempoMap;
  meter: Meter[];
  durationSec: number;
  tracks: Track[];
  markers: Marker[]; // sections, §6
};
type Track = {
  id: string;
  name: string;
  color: string;
  voiceName: string;
  language: string;
  visible: boolean;
  notes: Note[]; // sorted by t0, times in SECONDS
  pitch?: PitchCurve; // cents sampled at e.g. 200 Hz, NaN = unvoiced
  pitchSource?: 'sidecar' | 'tracked' | 'reconstructed';
  params: Partial<Record<ParamName, Curve>>;
  audio?: AudioFeatures; // if a stem is provided
};
type Note = {
  t0: number;
  t1: number;
  midi: number;
  detune: number;
  lyric: string;
  phonemes: string;
  isContinuation: boolean;
};
```

---

## 5. The pitch curve (the hero visual)

The file stores only the user's pitch **deviation** (`pitchDelta`), not the final pitch SynthV sings — the automatic pitch is generated by the engine. Final curve on SV's piano roll ≈ note pitch + automatic pitch + pitchDelta. Support three sources, best first, and show a badge in the UI saying which one is active.

1. **Sidecar from SynthV (most accurate).** `tools/sv-export-pitch.js` is a SynthV Studio script that loops over tracks/groups and calls `SV.getComputedPitchForGroup(groupRef, blickStart, blickInterval, numFrames)` at ~5 ms steps, producing JSON `{ trackName, groupUuid, blickStart, blickInterval, values[] }`.
   - The script API may not have file I/O (verify). Fallback: put the JSON on the clipboard (`SV.setHostClipboard`, verify) or show it in a dialog text box; the app accepts paste or a `.json` drop.
   - Also check `SV.getComputedAttributesForGroup(group)` — may give per-note timing/phoneme data useful for karaoke timing (verify what it returns).
   - Verify the script works in SV2 Pro and when SV runs as a plugin.
2. **Tracked from audio (no SynthV needed).** User drops a solo vocal stem per track; run YIN/pYIN (classical DSP, not a neural network) in a Web Worker → cents curve + voicing + RMS. Snap octave errors toward the nearest note's pitch.
3. **Reconstructed fallback.** Notes + cosine glide (~60–120 ms) between adjacent notes + `pitchDelta` + light default vibrato on notes > 400 ms. Label as "approximate".

---

**M2 findings on `pitchControls` (for M3):** in fishbrain/endcredit the handles sit on the note pitches and trace transitions densely (often as duplicated pairs at the same time — probably segment boundaries). In ghosttrain they are frequently several semitones away from the current notes, apparently left over after notes were edited. So they can't be trusted blindly; M2's reconstructed line ignores them. The preview has a "SynthV pitch handles (debug)" overlay to compare them visually. The SynthV-script sidecar (source 1) remains the reliable way to get SV's real curve.

## 6. Timing, audio, sections

- Global **sync offset** slider (ms) + "align to first vocal onset" helper — exports from Logic/SV can include lead-in silence.
- Audio: full mix required for export; per-track vocal stems optional.
- **Offline feature extraction on load** (OfflineAudioContext + worker): per-frame RMS (mix + each stem), onset strength, ~8 spectrum bands. Store as Float32Arrays indexed by frame. Never read a live AnalyserNode inside `render()` — that would break determinism.
- Beat grid comes free from the tempo map.
- **Sections**: SV markers if present; else heuristic (vocal gaps > 1 bar, 8-bar blocks, energy jumps). User can add/move/delete markers on the timeline.

---

## 7. Rendering system

### 7.1 Engine contract

- `render(ctx, song, settings, t)` is **pure**: same inputs → same pixels. Seeded RNG only, no `Date.now`, no `Math.random`.
- Export loop: `t = frameIndex / fps`.
- Performance: per-track note index + binary search for the visible window; cache `Path2D` per pitch segment; offscreen canvas for static layers (grid, background); draw only what's on screen.

### 7.2 Layers (mix-and-match = diversity)

Each layer: `{ id, schema (params with defaults/ranges), draw(ctx, frame) }`. `frame` carries `t`, beat phase, current section, camera, song, audio features. A **theme** = ordered layer list + params + palette, saved as JSON.

- **Background**: solid · gradient (beat-pulsed) · user image/video (blur, parallax, Ken Burns) · animated noise · starfield · water caustics.
- **Grid**: piano keys + lanes · bar lines · beat ticks. Styles: classic, minimal dots, staff lines, none.
- **Notes**: rounded bars · outlines · glowing pills · bubbles · blocks. On-hit effects: flash, squash, ripple, sparkle. Fill-as-sung progress.
- **Pitch line**: crisp stroke · neon glow · calligraphy (width = loudness) · ribbon (thickness = breathiness, jitter = tension) · comet head with fading trail. Per-track colors. Vibrato segments highlighted.
- **Lyrics**: labels on notes · karaoke line with per-syllable wipe · kinetic big-word-per-note · subtitle bar. Melisma `"-"` renders as a stretched underline.
- **Parameter FX (tuning showcase)**: breathiness → mist particles near the line · tension → edge glow/jitter · gender/toneShift → hue shift · loudness → line width · vibrato → shimmer. Optional "show tuning" ghost curve for `pitchDelta`.
- **Particles**: onset bursts · high-note sparkle · ambient bubbles/dust.
- **Overlays**: title card · credits · progress bar · section labels · channel mascot/watermark · singer name tags for duets.
- **Post**: fake bloom (blurred copy, additive) · vignette · film grain · chromatic aberration · scanlines · color grade.

### 7.3 Camera & director

- Camera modes: fixed scroll (classic) · follow-pitch (smoothed vertical tracking with a deadzone) · zoom-punch on high notes/long holds · slow drift.
- Orientation: horizontal scroll (16:9) **and** vertical falling/rising notes (9:16, important for Shorts).
- **Director**: given sections + `settings.variety` (0–1) + seed, schedules camera changes and theme variants per section, with eased transitions (crossfade, wipe, zoom-through) landing on downbeats. Deterministic.

### 7.4 Starter themes (presets)

1. **Classic Roll** — SynthV-style piano roll, clean pitch line, lyrics on notes. Baseline.
2. **Neon Night** — dark, glowing pills + bloom, beat-pulsed grid.
3. **Karaoke Pop** — big per-syllable wipe lyrics, pitch ribbon beneath, bright palette.
4. **Ink & Paper** — paper texture, calligraphy pitch line, handwritten lyric font, grain.
5. **Duet Lanes** — two singers in split lanes, overlap glow on harmonies, name tags, call/response highlight. _(Owner makes a lot of duets — prioritize.)_
6. **Orbit** — chromatic circle: pitch = angle, time = spiral, notes as orbs. Abstract and loopable.
7. **Aquarium** — owner's channel brand (blue fish + fermata): notes as bubbles, pitch line as a swimming fish's trail, caustics background, final held note gets a fermata mark.
8. **Tuning X-Ray** — default vs tuned pitch (`pitchDelta` ghost), parameter lanes as mini graphs along the bottom. For tuning-showcase videos.

---

## 8. Viewer-enjoyment rules (bake into defaults)

- **Hook**: Shorts mode suggests a start point — the window with the best mix of pitch range × note density × energy. User can override. The first frame must already be moving.
- **Safe zones**: toggleable 9:16 overlay showing where YouTube Shorts UI sits (bottom caption/buttons, right rail). Keep lyrics and the pitch head out of them.
- **One focal point**: the current note / pitch head is always the brightest, most saturated thing on screen.
- **Motion follows music**: movements land on beats or notes; nothing drifts at random.
- **Variety on a schedule**: something changes at each section boundary (camera, palette, layer) — roughly every 8–16 bars.
- **Payoffs**: special effects for the highest note, long holds, and the final note.
- **Readability**: lyric size ≥ ~5% of frame height in 9:16; palette contrast check.
- **Loop-friendly ending**: optional outro that eases back toward the opening frame.
- **Credits** auto-filled from track voice names + user fields, matching the owner's channel style (lowercase `role ⟡ name`).
- Shorts can be up to 3 minutes, but default clip length to 30–60 s.

---

## 9. Milestones

Each one ends with something the user can run and try.

| #   | Milestone                                                                                                                   | Done when                                                                         |
| --- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| M0  | Scaffold: Vite + TS, lint/format, Vitest, CLAUDE.md, ASSETS.md, fixtures folder                                             | `npm run dev` shows a canvas with an aspect-ratio selector                        |
| M1  | SVP parser → `Song`: tempo map (incl. tempo changes), group offsets, melisma flags; debug view (JSON tree, notes per track) | All fixtures parse with zero errors; user spot-checks 3 note times against SynthV |
| M2  | Classic Roll + audio: load mix, play/pause/scrub, reconstructed pitch, sync offset                                          | Stays visibly in sync for a full song                                             |
| M3  | Pitch sources: SynthV script + sidecar import; audio-tracked pitch from stems (worker); source badge                        | Sidecar curve matches SV's piano roll shape (user compares a screenshot)          |
| M4  | Export: WebCodecs MP4 w/ audio at 1080×1920@60 and 1920×1080@30, progress + cancel; CLI fallback                            | A 60 s export plays in sync in VLC and uploads to YouTube fine                    |
| M5  | Layer system + Neon Night, Karaoke Pop, Duet Lanes; preset save/load; parameter panel                                       | User can build a custom look and reload it                                        |
| M6  | Camera, director, sections, transitions, Shorts hook finder, safe-zone overlay                                              | Auto-generated Short has scene changes on section boundaries                      |
| M7  | Parameter FX, Tuning X-Ray, Ink & Paper, Orbit, Aquarium                                                                    | All 8 presets render and export                                                   |
| M8  | Polish: 60 fps preview at 1080p on a laptop, title/credits cards, keyboard shortcuts, README with screenshots               | User makes a real video start-to-finish without help                              |

Later: WebGL backend, desktop packaging (Tauri), batch CLI, OpenUtau `.ustx` / MIDI import.

---

## 10. Rules for Claude Code

- **No generative AI in the product**: no AI image/video/voice/music generation features, and no AI-made bundled assets (backgrounds, icons, textures, fonts). Visuals are procedural or come from user-supplied/properly licensed assets (OFL fonts, CC0 textures), each listed in `ASSETS.md`.
- Pitch tracking uses classical DSP (YIN/pYIN), not neural models.
- `core/` has no DOM access; `render/` has no `Math.random` / `Date.now`.
- Small commits. Each milestone summary says what changed, how to try it, and anything the user should understand about the code.
- Don't silently guess format fields — update §4 when fixtures reveal the truth.

---

## 11. Open questions for the user

- The reference Short couldn't be viewed during planning. What did you like about it (scroll direction, lyric style, colors, pacing)? Use the answer to tune **Classic Roll**.
- Browser app OK for now, or do you want a desktop app eventually?
- ~~Public release or private tool?~~ **Answered: public release, zero budget.** → MIT license, public GitHub repo, free GitHub Pages hosting via `.github/workflows/deploy.yml`, README with an AI-assistance disclosure and a "not affiliated with Dreamtonics" note.

---

## Decisions log

- **M0 — UI framework: Preact.** Same JSX/hooks model as React (skills transfer, lots of learning material), ~4 KB, and plays well with TypeScript. Svelte was the other option; its compiler magic is nice but a little harder to reason about when debugging.
- **M0 — Lint/format: ESLint (flat config, typescript-eslint) + Prettier.** ESLint also enforces the §10 rules mechanically: `Math.random`/`Date.now` are errors in `src/render/`, and DOM globals are errors in `src/core/`.
- **M1 — Times stored in seconds, converted once at load.** Renderers never touch blicks. `src/core/timeline.ts` keeps the blick↔seconds/bar:beat math in one place.
- **M1 — Fixtures summary:** endcredit (6 tracks, 125 BPM, Japanese), fishbrain (5 tracks, 5 tempo changes + 2/4 bar, English, rap notes), ghosttrain (10 tracks, 160 BPM 2/4, English + Japanese "DARARI" tracks). Ghost Train's folder also has stems + full mix for M2/M3.
- **M2 — Clock = Web Audio.** `AudioContext.currentTime` (minus output latency) drives the preview; `<audio>.currentTime` updates too coarsely and makes notes jitter. Song time = audio time − sync offset. The offset is remembered per project file name (localStorage).
- **M2 — Ghost Train sync verified at 0 ms:** cross-correlating the SynthV stem against the Logic bounce (`Project 1.wav`) peaks at lag 0 (±10 ms). SynthV stems start at project time 0; consonants start ~45 ms before the note onset, as expected.
- **M2 — Follow-pitch camera pulled forward from M6.** Showing the whole song's pitch range made lanes unreadable (10 tracks spanned ~3.5 octaves). `render/camera.ts` zooms to notes near the playhead: raw min/max over [t−3 s, t+7 s] in 0.5 s bins, then an exact time-average over ±2.5 s, so it glides (tested: < 0.2 semitone per 60 fps frame) and stays a pure function of t.
- **M2 — Track colors:** SynthV gives most tracks the same default green, so Classic Roll uses SV colors only when every visible track has a distinct one; otherwise a 10-color palette in display order.
- **M2 — Known gaps:** lyrics on very short notes overlap (fix with the lyrics layer in M5); 9:16 still scrolls horizontally (vertical falling-notes layout is M6); no "align to first vocal onset" button yet (needs audio features, M3/M6).
- **Design pass (after M2, owner feedback "too swingy" / "looks AI"):**
  - Camera rewritten as _hold_: plans still shots by grouping phrases (split at rests > 0.5 s) while they fit in 16 semitones; moves only after the last note of a shot, eased over 0.35–0.8 s. `fixed` mode shows the whole song's range. Tests check stillness inside a shot and that every note stays in frame.
  - Classic Roll restyled as a **riso print**: cool paper (#e8ecf1) + grain, navy ink (#1d2b53), real riso spot inks per singer, halftone dots for unsung notes that fill with solid ink as sung, slightly off-register navy layer, pitch line overprinting with multiply, small fish (channel brand) riding the pitch at the playhead. Font: M PLUS Rounded 1c (OFL, Latin + Japanese).
  - **Character stage** (`render/characterStage.ts`, `render/layout.ts`): right column in 16:9/1:1, band under the roll in 9:16 (above the Shorts UI zone). Per-track artwork (user-supplied image); singers currently singing are opaque and hop on each new syllable, others wait at 50%. Without art: procedural riso badge with the singer's initial.
  - Dev-only `/__snapshot` endpoint in `vite.config.ts` saves full-res frames to `.snapshots/` (gitignored) for design review.
- **Export + second design pass (owner feedback):**
  - **Video-only MP4 export** (`src/export/exportMp4.ts`): renders each frame with the same pure `render()` into an OffscreenCanvas, encodes H.264 via WebCodecs through **Mediabunny** (MPL-2.0, pinned 1.66.5). Streams to disk with the File System Access "Save as" dialog when available (Chromium), otherwise builds in memory and downloads. Frame timing lives in `core/exportPlan.ts` (tested). Range is in _audio_ time so a whole-song export lines up with the audio file at 0:00. Audio muxing stays for later M4.
  - **Zoom from the song**: seconds visible = roll width ÷ 10u × median word gap (clamped), so busy songs are stretched out.
  - **Every lyric shown**: crowded words drop to a second row under their note instead of being skipped.
  - **Fish**: interpolated pitch + slope over ±90 ms (no stepping/shaking); paper halo + navy line art so it reads on a same-colour note. Optional user picture replaces it.
  - **Smooth clock**: `Player.time` uses `getOutputTimestamp()` extrapolated with `performance.now()` and a 10% slew, because `AudioContext.currentTime` advances in uneven ~10–20 ms chunks.
  - **Stage**: characters dance to the beat (from the tempo map: bounce landing on each beat, sway every two beats, squash on landing); singers singing dance fully. Stage layouts: `side`, `duet` (one singer each side of the roll), `off`. Cast = the singers with the most notes (max 4) so main voices are never left out.
- **Name + logo:** the product is called **FINroll** (repo, npm package and site URL stay `finroll`). Logo = the fish redrawn as one continuous outline (`render/fishShape.ts`), in riso layers (pink off-register, blue ink, navy line art); `scripts/make-logo.ts` generates `src/assets/logo-mark.svg` and `public/favicon.svg` from the same path the renderer uses.
- **Note shape:** zoom also guarantees a typical note is ≥ 4× longer than tall (median note length vs typical lane height from the planned shots); the stricter of that and the word-spacing rule wins. Note bars are 62% of a pitch row (was 78%).
- **Lyric styles** (`render/lyrics.ts`): `below` (default), `inside` (word in its bar, bars taller at 88%; text wipes to paper-white as the bar fills; spills onto a paper tab if the note is too short), `pop` (hidden until sung, pops in above the note with an overshoot ease), `caption` (one riso subtitle card for the current phrase of whoever is singing, broken into lines that fit; each word fills with the singer's ink; notes keep out of its band), `off`.
- **Logo = start over:** clicking the FINroll logo reloads the page, after a confirm if a project or audio is open.
- **Dance system** (`render/dance.ts`, tested): moves are pure pose functions of the beat (sway, breathe, step, bob, bounce, jump, wiggle, twist, spin). Auto picks a pool by tempo — chill < 90 BPM (no hopping), groove 90–130, hype 130–175, half-time above 175 — or the user forces Chill/Groove/Hype/Still. Move changes every 4 bars by a fixed hash (same every playback/export), blended over one beat; spin flourish on the 8th bar in groove/hype. Duet partners and neighbours mirror. Singing strength ramps over 0.3 s so nothing snaps.
- **Character size:** pictures are trimmed of transparent margins on load and sized by the stage height (width may use up to 1.5× the slot).
- **M3 pitch sources (started):** per-track badge shows `SynthV` / `vocal` / `notes`.
  - **Vocal stem → YIN** (`core/pitch/yin.ts`, worker `workers/pitch.worker.ts`): decoded at 11 025 Hz, analysed only near notes, octave-snapped to the note, median-5, islands < 25 ms dropped. Ghost Train Miku MAIN stem: 1.3 s for the whole song, 92 % voiced inside notes, median error 0.08 semitones.
  - **SynthV script** (`public/finroll-export-pitch.js`, served with the app): `SV.getComputedPitchForGroup` (2.1.1+, returns MIDI floats or null, empty array if SV hasn't computed yet) sampled at 128 per quarter; SynthV scripts can't write files, so it copies JSON (`format: "finroll-pitch"`) to the clipboard and the user pastes into FINroll (or drops a `.json`). Track `index` = storage order = our `t<index>`. **Not yet run inside real SynthV** — needs the user to try it.
- **Dance choices:** besides the tempo mixes, the user can pick one move for the whole song (bounce, bob, hop side to side, jump, pulse, nod, rock, sway, step, wiggle, twist, shake, breathe, float, spin), a move size (small/normal/big) and who dances (singers more / only singers / everyone). Character panels slimmed (duet columns 14–19 % wide, side stage 17–22 %, 9:16 stage 17 % of the height); characters no longer overlap.
- **Pop-up lyric looks:** pop, speech bubble, stamp, typewriter, wave, float-away. Readability rule: text is always solid (no offset shadow copies, finished words not faded below 70 %); the singer's colour goes on a tint or block, with navy/paper text chosen by the colour's brightness.
- **Character panel fits the art:** the stage column widens to what the pictures need to stand at full height (landscape side 17–34 %, duet 14–26 %, 9:16 duet 19–30 %); Panel size = Fit (default) / Slim / Wide. Pictures are no longer faded when their singer rests (only badges dim) — faded art looked washed out.
- **Calmer dancing + adjustable bounce/bob:** default is now a gentle bob; resting singers move at 20 %; the spin was removed (it swung art outside the frame). New `beat` move with knobs — bounce/bob, timing (every 2 beats / every beat / twice per beat / off-beat / swing), height, squash, tilt, side sway — and 16 presets. `keepInside()` (tested) clamps every pose so the picture never leaves its margins: tall pictures get proportionally less tilt. Bob is mostly a squash from the top, since a picture can't bend its knees.
- **No character box:** at the user's request the stage column is gone. The roll always gets the full frame; characters stand ON the roll in its bottom-right corner (duet: both bottom corners, the left one kept clear of the playhead/fish), drawn over the notes with no floor line or name tags. Character size = Small/Medium/Large (42/60/82 % of the roll height). The caption lyric line is drawn after them so it is never hidden.
