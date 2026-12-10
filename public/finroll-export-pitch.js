// FINroll: export SynthV's pitch lines
// -----------------------------------
// A Synthesizer V Studio script (needs SynthV Studio 2.1.1 or newer).
//
// What it does: asks SynthV for the pitch line it actually sings
// (SV.getComputedPitchForGroup — the curve you see on the piano roll) for every
// track, and copies it to the clipboard. Then go to FINroll and press
// Cmd+V (Mac) / Ctrl+V (Windows) to use it.
//
// Install: put this file in SynthV's scripts folder
// (Scripts menu > Open Scripts Folder), then Scripts menu > Rescan.
// Run: Scripts menu > FINroll > Export pitch for FINroll.
//
// Written in plain older JavaScript on purpose, so it runs in SynthV's engine.
// No AI involved: this only reads data SynthV has already computed.

/* global SV */ // provided by SynthV when the script runs

var SAMPLES_PER_QUARTER = 128; // ~2-8 ms apart depending on tempo

// SynthV calls getClientInfo() and main() itself.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function getClientInfo() {
  return {
    name: 'Export pitch for FINroll',
    category: 'FINroll',
    author: 'FINroll',
    versionNumber: 1,
    minEditorVersion: 131329, // 2.1.1
  };
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function main() {
  var project = SV.getProject();
  var interval = SV.QUARTER / SAMPLES_PER_QUARTER;
  var tracks = [];
  var pending = 0;
  var voicedTracks = 0;

  for (var i = 0; i < project.getNumTracks(); i++) {
    var track = project.getTrack(i);
    var segments = [];
    for (var g = 0; g < track.getNumGroups(); g++) {
      var ref = track.getGroupReference(g);
      if (ref.isMuted && ref.isMuted()) continue;
      var onset = ref.getOnset();
      var end = ref.getEnd();
      if (!(end > onset)) continue;
      var count = Math.ceil((end - onset) / interval) + 1;
      var values = SV.getComputedPitchForGroup(ref, onset, interval, count);
      if (!values || values.length === 0) {
        // SynthV hasn't finished computing this group yet.
        var target = ref.getTarget();
        if (target && target.getNumNotes && target.getNumNotes() > 0) pending++;
        continue;
      }
      // Keep runs of real values; silence (null) between runs is left out.
      var run = null;
      for (var k = 0; k < values.length; k++) {
        var v = values[k];
        if (v === null || v === undefined || isNaN(v)) {
          if (run) segments.push(run);
          run = null;
        } else {
          if (!run) run = { blickStart: onset + k * interval, blickInterval: interval, values: [] };
          run.values.push(round2(v));
        }
      }
      if (run) segments.push(run);
    }
    if (segments.length > 0) voicedTracks++;
    tracks.push({ index: i, name: track.getName(), segments: segments });
  }

  var out = { format: 'finroll-pitch', version: 1, tracks: tracks, pending: pending };
  SV.setHostClipboard(JSON.stringify(out));

  var msg =
    'Copied the pitch lines of ' +
    voicedTracks +
    ' track(s).\n\n' +
    'Now go to FINroll (with this project open there) and press Cmd+V / Ctrl+V.';
  if (pending > 0) {
    msg +=
      '\n\nNote: SynthV was still computing ' +
      pending +
      ' group(s), so they are missing. ' +
      'Wait until the pitch lines appear in the piano roll, then run this again.';
  }
  SV.showMessageBox('FINroll', msg);
  SV.finish();
}
