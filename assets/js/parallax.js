// Depth parallax for the homepage: the picture is drawn (view.js) through a
// small shader that shifts each pixel by its depth as the cursor moves, so
// the desk seems to turn a little under the viewer's hand. This file holds
// what the shader, the depth render (tools/render-desk/depth.html) and the
// pointer lookup share.
//
// The map stores, per pixel of the frame, inverse depth scaled between NEAR
// and FAR (meters from the camera): white is NEAR or closer, black FAR or
// beyond. A pixel's shift is proportional to its inverse depth minus that
// of FOCUS, the point the motion pivots on (the camera's target, 6.7 m out;
// see makeCamera in desk.js). Empty background is stored at FOCUS too, so
// the black never moves and the desk's silhouette doesn't smear into it.
export const DEPTH = { near: 5, far: 12, focus: 6.7, url: "/assets/desk/depth.webp?v=1" };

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

// The shift at full strength for a picture `shown` (x, y each -1…1) of the
// way to the cursor's furthest reach, in picture coordinates (0…1 from the
// top left). The nearest part of the desk sits ~0.1 above FOCUS in the map;
// scaled so it moves REACH at full tilt. Up and down move less than side to
// side.
export function offsetFor(shown) {
  const scale = REACH / 0.1;
  return [-shown.x * scale, -shown.y * scale * 0.75];
}

// Where in the picture the pixel drawn at (u, v) came from, given the shift
// `offset` and `depthAt(u, v)` reading the depth map: its own depth says how
// far it moved, and a few rounds of guessing settle it. The shader in
// view.js does the same per pixel; this is for finding what the pointer is
// over.
export function sourceUV(depthAt, offset, u, v) {
  const focus = disparity(DEPTH.focus);
  let fu = u, fv = v;
  for (let i = 0; i < 4; i++) {
    const d = depthAt(fu, fv) - focus;
    fu = u - offset[0] * d;
    fv = v - offset[1] * d;
  }
  return [fu, fv];
}
