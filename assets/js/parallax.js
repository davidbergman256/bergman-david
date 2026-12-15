// Depth parallax for the homepage: the picture is drawn (view.js) with each
// part shifted by its depth as the cursor or a finger moves, so the desk
// seems to turn a little under the viewer's hand. This file holds
// what the shader, the depth render (tools/render-desk/depth.html) and the
// pointer lookup share.
//
// The map's red channel stores inverse depth scaled between NEAR and FAR
// (meters from the camera): 1 is NEAR or closer, almost 0 is FAR.
// A pixel's shift is proportional to its inverse depth minus that of
// FOCUS, the point the motion pivots on (the camera's target, 4.5 m out; see
// makeCamera in desk.js). Zero (NOTHING or less) says nothing is
// there: the empty dark, which never moves and is behind everything.
export const DEPTH = { near: 3, far: 9, focus: 4.5, url: "/assets/desk/depth.webp?v=7" };

export const NOTHING = 0.004; // 1/255

// Inverse depth of a point `meters` from the camera, as stored in the map.
export function disparity(meters) {
  const { near, far } = DEPTH;
  return Math.min(1, Math.max(0, (1 / meters - 1 / far) / (1 / near - 1 / far)));
}

// How far the nearest part of the desk moves at the cursor's furthest
// reach, as a fraction of the picture's width.
export const REACH = 0.006;
// Seconds for the picture to catch up with the cursor (most of the way).
export const EASE = 0.5;

// Under a finger the picture turns further and keeps up closely: a swipe is
// the first thing a hand does to a phone's screen, so it has to plainly do
// something. A swipe of SWIPE_SPAN of the window's width turns the picture
// as far as it goes, SWIPE times the cursor's furthest reach.
export const SWIPE = 4;
export const SWIPE_SPAN = 0.4;
// Seconds for the picture to catch up with a finger (most of the way).
export const GRIP = 0.12;

// Where the picture should be (as `shown` below, here past -1…1) for a
// finger that has moved (dx, dy) since it came down, both in window widths:
// the near desk goes the way the finger does, as if held by its front edge.
export function swipeTo(dx, dy) {
  const reach = (d) => -Math.max(-1, Math.min(1, d / SWIPE_SPAN)) * SWIPE || 0;
  return { x: reach(dx), y: reach(dy) };
}

// The shift at full strength for a picture `shown` (x, y each -1…1) of the
// way to the cursor's furthest reach, in picture coordinates (0…1 from the
// top left). The nearest part of the desk sits ~0.1 above FOCUS in the map;
// scaled so it moves REACH at full tilt. Up and down move less than side to
// side.
export function offsetFor(shown) {
  const scale = REACH / 0.1;
  return [-shown.x * scale, -shown.y * scale * 0.75];
}

// Where in the picture the point drawn at (u, v) came from, given the shift
// `offset` and `depthAt(u, v)` reading the depth map. A point that is t
// above FOCUS in the map is drawn offset × t away, so what could have landed
// on (u, v) lies along a line, one place for each depth; going from the
// nearest depth back, the first place that really is that deep is the one in
// front, which is what view.js draws. `depthAt` gives NOTHING or less where
// the map is empty. For finding what the pointer is over.
export function sourceUV(depthAt, offset, u, v) {
  const focus = disparity(DEPTH.focus), near = 1 - focus, far = -focus, STEPS = 64;
  // how far the map is above the line (the empty dark never is)
  const above = (t) => {
    const d = depthAt(u - offset[0] * t, v - offset[1] * t);
    return d > NOTHING ? d - focus - t : -Infinity;
  };
  let found = false;
  let t = near;
  for (let i = 1; i <= STEPS; i++) {
    const next = near + ((far - near) * i) / STEPS;
    if (above(next) >= 0) {
      // it crosses between the two: halve the gap a few times
      let at = next;
      for (let j = 0; j < 30; j++) {
        const mid = (at + t) / 2;
        if (above(mid) >= 0) at = mid;
        else t = mid;
      }
      t = at;
      found = true;
      break;
    }
    t = next;
  }
  return found ? [u - offset[0] * t, v - offset[1] * t] : [u, v]; // nothing lands here: the dark, where it always is
}

// Green stores the square root of the haze's red intensity divided by
// BEAM_MAX. Blue masks out the speaker and shade (tools/render-desk/depth.js).
export const BEAM_MAX = 0.16;

// The visible rim of the shade and the pool on the desk, measured in the
// depth map (row from the top, inverse depth). In between, the beam moves
// along a straight line, independently of the surfaces behind the haze.
const RIM = { y: 100 / 640, depth: 157 / 255 };
const POOL = { y: 301 / 640, depth: 131 / 255 };

// For a row drawn at y, recover its original position along the beam.
// y = sourceY + oy * (depth(sourceY) - focus). The same fraction of the
// offset applies on both axes. Returns [constant, slope] for y from the top.
export function beamShift(oy) {
  const slope = (POOL.depth - RIM.depth) / (POOL.y - RIM.y);
  const scale = 1 / (1 + oy * slope);
  return [(RIM.depth - disparity(DEPTH.focus) - slope * RIM.y) * scale, slope * scale];
}
