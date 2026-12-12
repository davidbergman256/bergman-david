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
//   ms      hold: the time from rest to the last frame
//   step    hold: show one frame at a time instead of mixing neighbours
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
// A woofer's cone, meters out of rest, from pulled in to pushed out. Rest
// (0) is the main picture and isn't among them.
export const CONES = [-0.006, -0.003, 0.003, 0.006, 0.009, 0.012];

export const CLIPS = {
  // lifts off the desk and stays up while pointed at; the bow rises with it
  violin: { object: "violin", part: "violin", pose: "violin", values: steps(8, smooth), play: "hold", ms: 500 },
  // every chip floats up, the stacks opening from the top, and stays there.
  // The frames are steps in time, shown one at a time: mixing two would
  // show each chip twice
  chips: { object: "chips", part: "chips", pose: "chips", values: steps(12), play: "hold", ms: 800, step: true },
  // the book rises and its pages fan open, and stay open
  // (a wider margin: the standing pages throw long shadows)
  notebook: { object: "notebook", part: "notebook", pose: "notebook", values: steps(18), play: "hold", ms: 1300, step: true, margin: 72 },
  // the woofers: one frame per place the cone can be. What is drawn follows
  // the bass (speakers.js); only the woofer is in the crop
  // the woofer is in the crop, cut round (`round`): the things beside it
  // move too, and a square corner would show them at rest
  speakerLeft: { object: "speakers", part: "speakerLeft", pose: "cones", values: CONES, play: "drive", margin: 14, round: true },
  speakerRight: { object: "speakers", part: "speakerRight", pose: "cones", values: CONES, play: "drive", margin: 14, round: true },
};

// How the frames are laid out in a clip's picture: a grid, read left to
// right, top to bottom.
export function grid(frames) {
  const cols = Math.ceil(Math.sqrt(frames));
  return { cols, rows: Math.ceil(frames / cols) };
}

// Where a clip is `dt` milliseconds later. `p` is its position, 0 at rest;
// `on` is whether its object is pointed at (or, for the speakers, playing).
//   hold   p runs to the last frame while on, back to 0 when not
//   drive  p is how strongly the cone follows the bass, easing to 1 while on
//          and to 0 when not
export function advance(clip, p, on, dt) {
  if (clip.play === "hold") {
    const n = clip.values.length;
    return Math.min(n, Math.max(0, p + ((on ? 1 : -1) * n * dt) / clip.ms));
  }
  return Math.min(1, Math.max(0, p + ((on ? 1 : -1) * dt) / 200));
}

// What to draw for a woofer whose cone is x meters out of rest, given the
// places its frames were rendered at (`values`, ascending, rest not among
// them): the frame on each side of x, mixed. Rest is the main picture, so
// between rest and the nearest frame that frame is drawn over it, the more
// the nearer; past the outermost frames it stays on them. Null where the
// cone is as good as at rest.
export function coneFrame(values, x) {
  const n = values.length;
  x = Math.min(Math.max(values[n - 1], 0), Math.max(Math.min(values[0], 0), x));
  const out1 = values.findIndex((v) => v > 0); // the first frame pushed out
  const in1 = out1 < 0 ? n - 1 : out1 - 1; // the last one pulled in
  const near = x > 0 ? out1 : in1; // the frame next to rest on x's side
  if (near < 0) return null; // no frames on that side
  if (Math.abs(x) <= Math.abs(values[near])) {
    const alpha = x / values[near];
    return alpha < 0.02 ? null : { a: near, b: near, mix: 0, alpha };
  }
  // between two frames, a nearer rest than b
  let a = near;
  const out = x > 0 ? 1 : -1;
  while (Math.abs(values[a + out]) < Math.abs(x)) a += out;
  const b = a + out;
  return { a, b, mix: (x - values[a]) / (values[b] - values[a]), alpha: 1 };
}

// What to draw for a clip at position `p`: null for the main picture alone,
// or frames `a` and `b` (counted from 0 in the clip's picture) mixed by
// `mix`, over the main picture at `alpha`. For the speakers, `x` is where
// the bass has the cone (meters out of rest), followed as strongly as p.
export function frameOf(clip, p, x = 0) {
  if (clip.play === "drive") return p > 0 ? coneFrame(clip.values, p * x) : null;
  const n = clip.values.length;
  if (p <= 0) return null;
  if (clip.step) {
    // whole frames: each from halfway to it until halfway to the next
    const i = Math.min(n, Math.round(p));
    return i < 1 ? null : { a: i - 1, b: i - 1, mix: 0, alpha: 1 };
  }
  if (p <= 1) return { a: 0, b: 0, mix: 0, alpha: p }; // rest fading into the first frame
  const i = Math.min(n, Math.floor(p));
  return { a: i - 1, b: Math.min(n - 1, i), mix: p - i, alpha: 1 };
}

// Whether two crops ({ x, y, w, h }) share any of the picture.
export function overlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// One thing moves at a time where crops overlap: each crop shows its
// neighbours at rest. Whether a clip still at rest (`me`: { clip, place, p })
// has to wait: true while another thing's held clip whose crop touches its
// own is off its rest. The woofers neither wait nor are waited for.
export function waits(me, all) {
  if (me.p > 0 || me.clip.play !== "hold") return false;
  for (const o of all) if (o.clip.play === "hold" && o.clip.object !== me.clip.object && o.p > 0 && overlap(o.place, me.place)) return true;
  return false;
}
