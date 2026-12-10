<img src="src/assets/logo-mark.svg" alt="" width="96">

# FINroll

Turn a **Synthesizer V** project (`.svp`) plus its rendered audio into a synced, stylized
piano-roll animation — notes, pitch curves, lyrics — for YouTube Shorts and regular videos.

> **Status: early development.** FINroll can open a `.svp` file plus your audio and play a
> synced piano-roll preview. More visual styles and MP4 export are on the way — see the
> roadmap below.

**Try it:** https://psyvita.github.io/FINroll/

## Privacy

FINroll runs entirely in your browser. Your project and audio files are read locally and are
**never uploaded** anywhere.

## Using it

1. Open the site in a desktop browser (Chrome or Edge recommended — video export will use
   WebCodecs).
2. Click **Open .svp…** and **Open audio…** (or drag both onto the page). Use the full mix
   bounced from SynthV or your DAW, starting at the project start.
3. Press **Space** to play. Turn tracks on/off in the sidebar.
4. If the notes run ahead of or behind the audio, adjust **Sync offset** (`[` / `]` = ±10 ms).
5. **Lyrics**: under the notes, inside the notes, popping up as sung, or a caption line.
6. **Pictures**: add a picture for each singer — they stand on the piano roll and dance to the
   beat. You can also put your own picture on the pitch line instead of the fish.
7. **Singers' stage**: on the roll in the bottom-right corner, **Duet** (one singer in each bottom corner), or off. Pick the character size, the dance, and tune bounces/bobs with the sliders.
8. **Export video** saves a video-only MP4 (whole song, or 30/60 s from the playhead, at 30
   or 60 fps). Put it at the start of your editor's timeline with your audio file.
9. The **Debug** tab lists every track and note. Bar : beat numbers match SynthV's ruler.

Tested with projects saved by Synthesizer V Studio 2 (file version 204).

## Detailed pitch lines

The `.svp` file doesn't contain the curve SynthV draws (the engine makes it), so by default FINroll guesses it from the notes. For the real line:

- **From SynthV (exact):** download `finroll-export-pitch.js` from the app (sidebar → Tracks → "Make the pitch lines match SynthV"), put it in SynthV's scripts folder, run _FINroll → Export pitch for FINroll_, then press ⌘V / Ctrl+V in FINroll.
- **From audio:** export each singer's vocal on its own and click **Vocal…** next to that track. FINroll finds the pitch with the YIN algorithm (classic signal processing, no AI).

## Roadmap

| Milestone | What you get                                                              | Status                       |
| --------- | ------------------------------------------------------------------------- | ---------------------------- |
| M0        | App scaffold, canvas with 9:16 / 16:9 / 1:1 formats                       | ✅                           |
| M1        | `.svp` parser + debug view                                                | ✅                           |
| M2        | Classic piano-roll preview synced to your audio                           | ✅                           |
| M3        | Accurate pitch curves (SynthV script or pitch tracking from stems)        | next                         |
| M4        | MP4 export (1080×1920 @ 60 fps, 1920×1080 @ 30 fps)                       | video ✅, audio muxing later |
| M5–M7     | Visual styles: Neon Night, Karaoke Pop, Duet Lanes, Ink & Paper, Orbit, … |                              |
| M8        | Polish, title/credit cards, keyboard shortcuts                            |                              |

The full design is in [PLAN.md](PLAN.md).

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run lint
npm run build      # static site in dist/
```

Put your own `.svp` files in `fixtures/` to have the test suite parse them. That folder is
gitignored so your songs stay private.

Every push to `main` is built and deployed to GitHub Pages by
[.github/workflows/deploy.yml](.github/workflows/deploy.yml).

## No generative AI in the product

FINroll has no AI image, video, voice or music generation, and ships no AI-generated assets.
Visuals are drawn procedurally; fonts and textures are properly licensed and listed in
[ASSETS.md](ASSETS.md). Pitch tracking uses classical signal processing (YIN), not neural
networks.

The source code is written with help from an AI coding assistant (Claude Code) and
reviewed by the maintainer.

## License

[MIT](LICENSE). Synthesizer V is a trademark of Dreamtonics; FINroll is an independent
project and is not affiliated with or endorsed by Dreamtonics.
