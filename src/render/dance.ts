// Dancing to the beat — pure maths, no drawing (so it can be unit-tested).
//
// A *move* is a function from the beat position to a *pose* (offset, tilt,
// squash). The *style* decides which moves are used, chosen from the tempo in
// Auto mode:
//
//   chill  (< 90 BPM)   sway · breathe · slow step         — no hopping
//   groove (90–130)     bob · sway · step-touch · twist
//   hype   (130–175)    bounce · big jump · step · wiggle
//   > 175 BPM           hype moves at half-time, so it doesn't look frantic
//
// The move changes every 4 bars (picked by a fixed hash of the bar number, so
// the same song always dances the same way, in the preview and the export),
// and the first beat of each new move blends from the old one — no jumps.
//
// The user can also pick ONE move (e.g. "bounce") to repeat the whole song.

/** A mix of moves ('auto' picks one from the tempo), a single move, or 'still'. */
export type DanceStyle = DanceMix | MoveName | 'beat' | 'still';
export type DanceMix = 'auto' | 'chill' | 'groove' | 'hype';

/** Offsets are in layout units (u); angles in radians; scales around the feet. */
export type Pose = { dx: number; dy: number; rot: number; sx: number; sy: number };

const REST: Pose = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };

/** `b` = beats since the song start (continuous). Up is negative dy. */
type Move = (b: number) => Pose;

const frac = (x: number) => x - Math.floor(x);
const smooth = (x: number) => x * x * (3 - 2 * x);

const MOVES = {
  /** Lean left and right across two beats, weight shifting with it. */
  sway: (b) => {
    const s = Math.sin(Math.PI * b);
    return { dx: 0.7 * s, dy: -0.25 * Math.abs(s), rot: 0.09 * s, sx: 1, sy: 1 };
  },
  /** Breathe: a soft swell on every beat. */
  breathe: (b) => {
    const k = (1 - frac(b)) ** 2;
    return {
      dx: 0,
      dy: 0,
      rot: 0.03 * Math.sin((Math.PI * b) / 2),
      sx: 1 + 0.03 * k,
      sy: 1 + 0.045 * k,
    };
  },
  /** Step to one side, then the other, one step per beat. */
  step: (b) => {
    const s = Math.sin(Math.PI * b);
    return {
      dx: 1.3 * s,
      dy: -0.6 * Math.abs(Math.sin(2 * Math.PI * b)) * 0.5,
      rot: -0.05 * s,
      sx: 1,
      sy: 1,
    };
  },
  /** Head-bob: dip on the beat, up in between, a little squash on landing. */
  bob: (b) => {
    const f = frac(b);
    const land = (1 - f) ** 3;
    return {
      dx: 0,
      dy: -1.1 * Math.sin(Math.PI * f),
      rot: 0.03 * Math.sin(Math.PI * b),
      sx: 1 + 0.05 * land,
      sy: 1 - 0.06 * land,
    };
  },
  /** Bounce: a real hop on every beat. */
  bounce: (b) => {
    const f = frac(b);
    const land = (1 - f) ** 4;
    return {
      dx: 0,
      dy: -1.9 * Math.sin(Math.PI * f),
      rot: 0.06 * Math.sin(Math.PI * b),
      sx: 1 + 0.08 * land,
      sy: 1 - 0.1 * land,
    };
  },
  /** Big jump on every other beat, with a crouch before take-off. */
  jump: (b) => {
    const g = frac(b / 2);
    const air = Math.max(0, Math.sin(Math.PI * Math.min(1, g / 0.75)));
    const crouch = g > 0.8 ? (g - 0.8) / 0.2 : 0;
    const land = (1 - Math.min(1, g / 0.12)) ** 2;
    const sq = 0.12 * Math.max(land, crouch);
    return { dx: 0, dy: -3 * air, rot: 0, sx: 1 + sq, sy: 1 - sq };
  },
  /** Quick side-to-side wiggle, two per beat. */
  wiggle: (b) => ({
    dx: 0,
    dy: -0.5 * Math.abs(Math.sin(2 * Math.PI * b)),
    rot: 0.11 * Math.sin(4 * Math.PI * b),
    sx: 1,
    sy: 1,
  }),
  /** Half-turn: the picture narrows as if turning to the side and back. */
  twist: (b) => {
    const c = Math.cos(Math.PI * b);
    return {
      dx: 0,
      dy: -0.4 * Math.abs(Math.sin(Math.PI * b)),
      rot: 0.04 * Math.sin(Math.PI * b),
      sx: 0.72 + 0.28 * Math.abs(c),
      sy: 1,
    };
  },
  /** Pulse: grows a little on every beat, like a speaker cone. */
  pulse: (b) => {
    const k = (1 - frac(b)) ** 3;
    return { dx: 0, dy: 0, rot: 0, sx: 1 + 0.09 * k, sy: 1 + 0.09 * k };
  },
  /** Nod: a quick forward tilt on every beat. */
  nod: (b) => {
    const k = Math.sin(Math.PI * frac(b)) ** 2;
    return { dx: 0.25 * k, dy: 0.3 * k, rot: 0.12 * k, sx: 1, sy: 1 };
  },
  /** Rock: lean left on one beat, right on the next, snapping onto the beat. */
  rock: (b) => {
    const s = Math.sin(Math.PI * b);
    const snap = Math.sign(s) * Math.abs(s) ** 0.5;
    return { dx: 0.3 * snap, dy: 0, rot: 0.14 * snap, sx: 1, sy: 1 };
  },
  /** Hop side to side: a little hop that lands left, then right. */
  hopside: (b) => {
    const f = frac(b);
    const land = (1 - f) ** 4;
    return {
      dx: -1.5 * Math.cos(Math.PI * b),
      dy: -1.4 * Math.sin(Math.PI * f),
      rot: 0.05 * Math.cos(Math.PI * b),
      sx: 1 + 0.06 * land,
      sy: 1 - 0.08 * land,
    };
  },
  /** Shake: fast shiver that bursts on the beat and settles. */
  shake: (b) => {
    const k = (1 - frac(b)) ** 2;
    return {
      dx: 0.45 * k * Math.sin(8 * Math.PI * b),
      dy: 0,
      rot: 0.05 * k * Math.sin(8 * Math.PI * b + 1),
      sx: 1,
      sy: 1,
    };
  },
  /** Float: drift up and down slowly over two bars, barely touching the beat. */
  float: (b) => ({
    dx: 0.4 * Math.sin((Math.PI * b) / 4),
    dy: -1 - Math.sin((Math.PI * b) / 4) * 0.8,
    rot: 0.04 * Math.sin((Math.PI * b) / 8),
    sx: 1,
    sy: 1,
  }),
} satisfies Record<string, Move>;

export type MoveName = keyof typeof MOVES;

/** Every single move, in the order the picker shows them. */
export const MOVE_NAMES = Object.keys(MOVES) as MoveName[];

export const isMove = (s: string): s is MoveName => s in MOVES;

const POOLS: Record<Exclude<DanceMix, 'auto'>, { moves: MoveName[] }> = {
  chill: { moves: ['sway', 'breathe', 'step', 'sway'] },
  groove: { moves: ['bob', 'sway', 'step', 'twist'] },
  hype: { moves: ['bounce', 'jump', 'step', 'wiggle'] },
};

/** Auto mode: the style for a tempo. */
export function styleForTempo(bpm: number): Exclude<DanceMix, 'auto'> {
  if (bpm < 90) return 'chill';
  if (bpm < 130) return 'groove';
  return 'hype';
}

/** Small deterministic hash (no Math.random allowed in the renderer). */
function hash(n: number): number {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

const BARS_PER_MOVE = 4;

/** Which move is danced in bar `bar` (0-based). */
function moveFor(pool: (typeof POOLS)[keyof typeof POOLS], bar: number): MoveName {
  const section = Math.floor(bar / BARS_PER_MOVE);
  return pool.moves[hash(section) % pool.moves.length]!;
}

function lerpPose(a: Pose, b: Pose, w: number): Pose {
  return {
    dx: a.dx + (b.dx - a.dx) * w,
    dy: a.dy + (b.dy - a.dy) * w,
    rot: a.rot + (b.rot - a.rot) * w,
    sx: a.sx + (b.sx - a.sx) * w,
    sy: a.sy + (b.sy - a.sy) * w,
  };
}

/** Scale a pose's size by `amp` (0 = standing still, 1 = full move). */
function scalePose(p: Pose, amp: number): Pose {
  return lerpPose(REST, p, amp);
}

// --- Adjustable bounce / bob ----------------------------------------------------
//
// One move with knobs, because bounces and bobs come in many flavours:
//   kind     bounce = hop up off the floor · bob = dip down into the knees
//   rate     hits per beat: 0.5 (half-time), 1, 2 (double-time)
//   offbeat  hit on the "and" between beats instead of on the beat
//   swing    0 = even; up to ~0.33 = long-short "gallop" feel
//   height   how far up (bounce) or down (bob), in u
//   squash   squash on landing / at the bottom (0–0.2)
//   tilt     lean left/right on alternate hits, radians (0–0.12)
//   sway     shift left/right on alternate hits, in u

export type BeatParams = {
  kind: 'bounce' | 'bob';
  rate: 0.5 | 1 | 2;
  offbeat: boolean;
  swing: number;
  height: number;
  squash: number;
  tilt: number;
  sway: number;
};

export const DEFAULT_BEAT: BeatParams = {
  kind: 'bob',
  rate: 1,
  offbeat: false,
  swing: 0,
  height: 0.6,
  squash: 0.03,
  tilt: 0.02,
  sway: 0,
};

/** Ready-made flavours for the picker (they just fill in the knobs). */
export const BEAT_PRESETS: { id: string; label: string; p: BeatParams }[] = [
  { id: 'gentle-bob', label: 'Gentle bob', p: DEFAULT_BEAT },
  { id: 'bob', label: 'Bob', p: { ...DEFAULT_BEAT, height: 1, squash: 0.05 } },
  { id: 'nod-bob', label: 'Head-tilt bob', p: { ...DEFAULT_BEAT, height: 0.7, tilt: 0.06 } },
  {
    id: 'sway-bob',
    label: 'Swaying bob',
    p: { ...DEFAULT_BEAT, height: 0.7, sway: 0.8, tilt: 0.03 },
  },
  { id: 'double-bob', label: 'Double-time bob', p: { ...DEFAULT_BEAT, rate: 2, height: 0.5 } },
  {
    id: 'half-bob',
    label: 'Slow bob (every 2 beats)',
    p: { ...DEFAULT_BEAT, rate: 0.5, height: 1 },
  },
  { id: 'off-bob', label: 'Off-beat bob', p: { ...DEFAULT_BEAT, offbeat: true, height: 0.8 } },
  { id: 'swing-bob', label: 'Swing bob', p: { ...DEFAULT_BEAT, rate: 2, swing: 0.3, height: 0.6 } },
  {
    id: 'soft-bounce',
    label: 'Soft bounce',
    p: { ...DEFAULT_BEAT, kind: 'bounce', height: 0.6, squash: 0.04 },
  },
  {
    id: 'bounce',
    label: 'Bounce',
    p: { ...DEFAULT_BEAT, kind: 'bounce', height: 1.2, squash: 0.06 },
  },
  {
    id: 'squishy',
    label: 'Squishy bounce',
    p: { ...DEFAULT_BEAT, kind: 'bounce', height: 0.8, squash: 0.14 },
  },
  {
    id: 'half-bounce',
    label: 'Slow bounce (every 2 beats)',
    p: { ...DEFAULT_BEAT, kind: 'bounce', rate: 0.5, height: 1.6, squash: 0.08 },
  },
  {
    id: 'double-bounce',
    label: 'Double-time bounce',
    p: { ...DEFAULT_BEAT, kind: 'bounce', rate: 2, height: 0.6, squash: 0.04 },
  },
  {
    id: 'off-bounce',
    label: 'Off-beat bounce',
    p: { ...DEFAULT_BEAT, kind: 'bounce', offbeat: true, height: 1, squash: 0.06 },
  },
  {
    id: 'gallop',
    label: 'Gallop bounce',
    p: { ...DEFAULT_BEAT, kind: 'bounce', rate: 2, swing: 0.3, height: 0.8, squash: 0.05 },
  },
  {
    id: 'side-hop',
    label: 'Side-to-side hop',
    p: { ...DEFAULT_BEAT, kind: 'bounce', height: 0.9, sway: 1, tilt: 0.03, squash: 0.05 },
  },
];

/**
 * Position inside the current hit: `hit` counts hits (continuous), so
 * frac(hit) runs 0→1 from one landing to the next. Swing stretches the first
 * hit of each pair and shortens the second.
 */
function hitPosition(beats: number, p: BeatParams): number {
  const x = beats * p.rate + (p.offbeat ? 0.5 : 0);
  const sw = Math.max(0, Math.min(0.4, p.swing));
  if (sw === 0) return x;
  const pair = Math.floor(x / 2);
  const c = x - pair * 2; // 0…2 inside a pair of hits
  const long = 1 + sw;
  return pair * 2 + (c < long ? c / long : 1 + (c - long) / (1 - sw));
}

export function beatPose(beats: number, p: BeatParams): Pose {
  const hit = hitPosition(beats, p);
  const f = frac(hit);
  // Alternate sides on each hit, smoothly: +1 on one, −1 on the next.
  const side = Math.sin(Math.PI * hit);
  const dx = p.sway * side;
  const rot = p.tilt * side;
  if (p.kind === 'bob') {
    // Lowest exactly on the hit, back up in between (a smooth cosine dip).
    // A picture can't bend its knees, so the dip is mostly a squash from the
    // top (feet stay on the floor) plus a slight sink.
    const dip = 0.5 + 0.5 * Math.cos(2 * Math.PI * f);
    const down = 0.035 * p.height + p.squash;
    return { dx, dy: 0.2 * p.height * dip, rot, sx: 1 + down * dip * 0.5, sy: 1 - down * dip };
  }
  // Bounce: in the air between hits; a short squash around each landing
  // (on both sides of it, so the shape never jumps).
  const air = Math.sin(Math.PI * f);
  const contact = Math.max(0, 1 - Math.min(f, 1 - f) / 0.15) ** 2;
  return {
    dx,
    dy: -p.height * air,
    rot,
    sx: 1 + p.squash * contact * 0.8,
    sy: 1 - p.squash * contact + p.squash * 0.4 * air,
  };
}

/**
 * The pose for this moment.
 * @param beats        quarter-note beats since the song start (follows tempo changes)
 * @param beatsPerBar  from the time signature (4 in 4/4)
 * @param bpm          tempo right now (for Auto)
 * @param amp          1 = full dance (singing), smaller = idle groove
 * @param mirror       flip left/right (the second singer in a duet mirrors the first)
 */
export function dancePose(
  style: DanceStyle,
  beats: number,
  beatsPerBar: number,
  bpm: number,
  amp: number,
  mirror = false,
  beat: BeatParams = DEFAULT_BEAT,
): Pose {
  if (style === 'still' || amp <= 0) return REST;
  if (style === 'beat' || isMove(style)) {
    // One move, all song long.
    const raw = style === 'beat' ? beatPose(beats, beat) : MOVES[style](beats);
    let pose = scalePose(raw, amp);
    if (mirror) pose = { ...pose, dx: -pose.dx, rot: -pose.rot };
    return pose;
  }
  // Very fast songs dance at half-time.
  const halfTime = style === 'auto' && bpm > 175;
  const b = halfTime ? beats / 2 : beats;
  const bpb = Math.max(1, beatsPerBar);
  const pool = POOLS[style === 'auto' ? styleForTempo(halfTime ? bpm / 2 : bpm) : style];

  const bar = Math.floor(b / bpb);
  const nowName = moveFor(pool, bar);
  const now = MOVES[nowName](b);
  // Blend from the previous bar's move over the first beat of a bar, if it changed.
  const prevName = moveFor(pool, bar - 1);
  let pose = now;
  const intoBar = b - bar * bpb;
  if (intoBar < 1 && prevName !== nowName) {
    const w = smooth(intoBar);
    pose = lerpPose(MOVES[prevName](b), now, w);
  }
  pose = scalePose(pose, amp);
  if (mirror) pose = { ...pose, dx: -pose.dx, rot: -pose.rot };
  return pose;
}
