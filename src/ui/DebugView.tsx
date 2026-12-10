// M1 debug view: shows what the parser understood, so it can be checked
// against SynthV by eye (bar/beat positions match SynthV's ruler).
import { useState } from 'preact/hooks';
import type { LoadResult } from '../core/svp';
import { formatTime, midiName } from '../core/music';
import { blicksToBarBeat, secondsToBlicks } from '../core/timeline';
import { JsonTree } from './JsonTree';

export function DebugView({ fileName, result }: { fileName: string; result: LoadResult }) {
  const { song, messages, raw } = result;
  const [trackId, setTrackId] = useState(song.tracks[0]?.id);
  const track = song.tracks.find((t) => t.id === trackId) ?? song.tracks[0];

  const barBeat = (sec: number) => {
    const { bar, beat } = blicksToBarBeat(song.meter, secondsToBlicks(song.tempo, sec));
    return `${bar} : ${Number.isInteger(beat) ? beat : beat.toFixed(2)}`;
  };

  return (
    <div class="debug">
      <section>
        <h2>{fileName}</h2>
        <p class="muted">
          SVP version {String(raw.version ?? '?')} · length {formatTime(song.durationSec)} · tempo{' '}
          {song.tempo.segments.map((s) => `${s.bpm}`).join(' → ')} BPM · time signature{' '}
          {song.meter.segments
            .map((m) => `${m.numerator}/${m.denominator} @bar ${m.bar + 1}`)
            .join(', ')}
        </p>
        {messages.length > 0 && (
          <ul class="messages">
            {messages.map((m, i) => (
              <li key={i} class={m.level}>
                {m.level === 'warn' ? '⚠' : 'ℹ'} {m.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3>Tracks</h3>
        <div class="hscroll">
          <table class="grid">
            <thead>
              <tr>
                <th></th>
                <th>Track</th>
                <th>Voice</th>
                <th>Language</th>
                <th>Notes</th>
                <th>First → last</th>
                <th>Pitch handles</th>
                <th>Params</th>
                <th>Shown</th>
              </tr>
            </thead>
            <tbody>
              {song.tracks.map((t) => (
                <tr
                  key={t.id}
                  class={t.id === track?.id ? 'selected' : ''}
                  onClick={() => setTrackId(t.id)}
                >
                  <td>
                    <span class="swatch" style={{ background: t.color }} />
                  </td>
                  <td>{t.name}</td>
                  <td>{t.voiceNames.join(', ') || '—'}</td>
                  <td>{t.language || '—'}</td>
                  <td class="num">{t.notes.length}</td>
                  <td>
                    {formatTime(t.notes[0]!.t0)} → {formatTime(t.notes[t.notes.length - 1]!.t1)}
                  </td>
                  <td class="num">{t.pitchControls.length}</td>
                  <td>{Object.keys(t.params).join(', ') || '—'}</td>
                  <td>{t.visible ? 'yes' : t.muted ? 'muted' : 'hidden'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {track && (
        <section>
          <h3>Notes — {track.name}</h3>
          <div class="scroll">
            <table class="grid">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Bar : beat</th>
                  <th>Time</th>
                  <th>Length</th>
                  <th>Pitch</th>
                  <th>Lyric</th>
                  <th>Kind</th>
                </tr>
              </thead>
              <tbody>
                {track.notes.map((n, i) => (
                  <tr key={i} class={n.isContinuation ? 'cont' : ''}>
                    <td class="num">{i + 1}</td>
                    <td class="num">{barBeat(n.t0)}</td>
                    <td class="num">{formatTime(n.t0)}</td>
                    <td class="num">{(n.t1 - n.t0).toFixed(3)}s</td>
                    <td>
                      {midiName(n.midi)}
                      {n.detune ? ` ${n.detune > 0 ? '+' : ''}${n.detune}¢` : ''}
                    </td>
                    <td>{n.lyric}</td>
                    <td>
                      {n.lyricKind}
                      {n.isRap ? ' · rap' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h3>Raw JSON</h3>
        <div class="json">
          <JsonTree name="project" value={raw} open />
        </div>
      </section>
    </div>
  );
}
