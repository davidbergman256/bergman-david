// The things on the desk that move when pointed at. Each is a clip: a small
// part of the picture, path traced in advance with the thing at each step of
// its motion (tools/render-desk/clips.js), drawn over the main picture
// (view.js). This file is what the renderer and the page share: the steps,
// and how they play.
//
// A clip's frames are numbered from 1; frame 0 is the thing at rest, which
// is the main picture itself and isn't stored.
//   object  whose hover area starts it (objects.js)
//   part    the thing in the scene, to find where it is in the picture
//   pose    which of the scene's motions it steps through (pose in desk.js)
//   values  that motion's value at each frame
//   play    how the frames run (see advance and frameOf)
//   ms      hold: the time from rest to the last frame; loop: one time
//           round; beat: the time between beats
//   margin  how far past the thing its crop reaches, in pixels of the
//           picture, where the default (MARGIN) is more than it needs

// The size of the picture the clips' places are measured in.
export const FRAME = { w: 1920, h: 1280 };
// How far past a thing its crop reaches: room for its shadow to move, and
// for the crop's edge to fade out over FEATHER.
export const MARGIN = 56;
export const FEATHER = 28;

const smooth = (t) => t * t * (3 - 2 * t);
const steps = (n, ease = (t) => t) => Array.from({ length: n }, (_, i) => ease((i + 1) / n));
const cones = [0.009, -0.006]; // meters out of rest: pushed out, pulled in

export const CLIPS = {
  // lifts off the desk and stays up while pointed at
  violin: { object: "violin", part: "violin", pose: "violin", values: steps(8, smooth), play: "hold", ms: 500 },
  // the stacks split and stay apart
  chips: { object: "chips", part: "chips", pose: "chips", values: steps(8, smooth), play: "hold", ms: 550 },
  // a page turns, again and again; the 16th step is the book at rest again
  notebook: { object: "notebook", part: "notebook", pose: "notebook", values: steps(16).slice(0, 15), play: "loop", ms: 850 },
  // the woofers pump. Only the cone changes, so the crop is tight: a wide
  // one would lie over the chips and show them at rest
  speakerLeft: { object: "speakers", part: "speakerLeft", pose: "cones", values: cones, play: "beat", ms: 500, margin: 32 },
  speakerRight: { object: "speakers", part: "speakerRight", pose: "cones", values: cones, play: "beat", ms: 500, margin: 32 },
};

// How the frames are laid out in a clip's picture: a grid, read left to
// right, top to bottom.
export function grid(frames) {
  const cols = Math.ceil(Math.sqrt(frames));
  return { cols, rows: Math.ceil(frames / cols) };
}

// Where a clip is `dt` milliseconds later. `p` is its position, 0 at rest;
// `on` is whether its object is pointed at (or, for the speakers, playing).
//   hold  p runs to the last frame while on, back to 0 when not
//   loop  p runs round and round while on; when not, it finishes the turn
//         it is in and stops at rest
//   beat  p is how hard the beat hits, easing to 1 while on and to 0 when not
export function advance(clip, p, on, dt) {
  const n = clip.values.length;
  if (clip.play === "hold") return Math.min(n, Math.max(0, p + ((on ? 1 : -1) * n * dt) / clip.ms));
  if (clip.play === "loop") {
    if (!on && p === 0) return 0;
    const round = n + 1;
    const next = p + (round * dt) / clip.ms;
    if (next < round) return next;
    return on ? next % round : 0;
  }
  return Math.min(1, Math.max(0, p + ((on ? 1 : -1) * dt) / 200));
}

// One beat of a woofer, t (0…1) through it: a kick out, then a few swings
// dying away. Between -1 and 1.
export function beat(t) {
  return Math.exp(-5 * t) * Math.sin(2 * Math.PI * 2.5 * t) * 1.45;
}

// What to draw for a clip at position `p` (and time `now`, for the beat):
// null for the main picture alone, or frames `a` and `b` (counted from 0 in
// the clip's picture) mixed by `mix`, over the main picture at `alpha`.
export function frameOf(clip, p, now = 0) {
  const n = clip.values.length;
  if (clip.play === "hold") {
    if (p <= 0) return null;
    if (p <= 1) return { a: 0, b: 0, mix: 0, alpha: p }; // rest fading into the first frame
    const i = Math.min(n, Math.floor(p));
    return { a: i - 1, b: Math.min(n - 1, i), mix: p - i, alpha: 1 };
  }
  if (clip.play === "loop") {
    const i = Math.floor(p);
    return i >= 1 && i <= n ? { a: i - 1, b: i - 1, mix: 0, alpha: 1 } : null;
  }
  const s = Math.max(-1, Math.min(1, p * beat((now % clip.ms) / clip.ms)));
  if (Math.abs(s) < 0.02) return null;
  return s > 0 ? { a: 0, b: 0, mix: 0, alpha: s } : { a: 1, b: 1, mix: 0, alpha: -s };
}
