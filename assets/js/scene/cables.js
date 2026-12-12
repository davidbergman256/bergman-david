// Cables: power, charger, speaker and keyboard cables, over the back edge of
// the desk and down to the floor.
//
// Every cable is a tube along a smooth curve through hand-placed points: it
// lies flat on the desk, wraps the rounded back edge, hangs nearly straight
// down, bends onto the floor and wanders to a power strip lying behind the
// desk. On the floor each cable keeps to its own lane, so none cross. The
// positions of what they plug into are copied from desk.js (monitor, laptop,
// keyboard, speakers) and lamp.js (the lamp's mount); move those and the
// points here need to follow.

import { T, TOP, V, RoundedBoxGeometry, physical, mesh } from "./util.js";

const Y = V(0, 1, 0);
const rubber = physical(0x111113, 0.55);
const plugPlastic = physical(0x161619, 0.5);

// A cable along a smooth curve through the points.
function cable(points, r, parent) {
  const curve = new T.CatmullRomCurve3(points, false, "centripetal");
  const n = Math.max(24, Math.ceil(curve.getLength() / 0.003));
  return mesh(new T.TubeGeometry(curve, n, r, 12, false), rubber, parent);
}

// A (tapered) cylinder from a, radius ra, to b, radius rb: strain reliefs and
// round connectors.
function boot(a, b, ra, rb, mat, parent) {
  const d = new T.Vector3().subVectors(b, a);
  const m = mesh(new T.CylinderGeometry(rb, ra, d.length(), 20), mat, parent);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(Y, d.normalize());
  return m;
}

// A point in the frame of something placed at (x, z), turned rot about y.
const frame = (x, z, rot) => (lx, y, lz) => V(lx, y, lz).applyAxisAngle(Y, rot).add(V(x, 0, z));

// Over the desk's back edge at x and down to the floor: around the rounded
// edge (radius 8 mm), down its back face, hanging, and a bend onto the floor
// that already turns toward where it's going (side: -1 toward -x, +1 to +x).
const EDGE_Z = -0.375, ER = 0.008;
function overEdge(x, r, side = 0) {
  const R = ER + r, yc = TOP - ER, zc = EDGE_Z + ER, zb = EDGE_Z - r;
  const pts = [0, 30, 60, 90].map((deg) => V(x, yc + R * Math.cos((deg * Math.PI) / 180), zc - R * Math.sin((deg * Math.PI) / 180)));
  pts.push(
    V(x, TOP - 0.03, zb),
    V(x, TOP - 0.1, zb - 0.002),
    V(x, 0.42, zb - 0.008),
    V(x, 0.17, zb - 0.018),
    V(x, 0.055, zb - 0.034),
    V(x, r + 0.006, zb - 0.055),
    V(x + side * 0.025, r, zb - 0.085),
  );
  return pts;
}

// The power strip: on the floor behind the desk, its sockets facing up.
const STRIP = frame(0, -0.66, 0.05);
const SOCKETS = [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15];
const STRIP_TOP = 0.035;

// The last stretch into a plug on the strip: from the floor in front of the
// strip, angling in from the side it comes from (dx), rising to the plug's
// strain relief, which ends at height y, z in front of the socket.
function intoPlug(sx, r, dx, y = 0.047, z = 0.038) {
  return [
    STRIP(sx + dx, r, 0.14),
    STRIP(sx + dx * 0.3, r, 0.11),
    STRIP(sx, r + 0.004, 0.09),
    STRIP(sx, y - 0.018, z + 0.022),
    STRIP(sx, y - 0.003, z + 0.008),
    STRIP(sx, y, z),
  ];
}

function powerStrip(scene) {
  const body = physical(0x1c1d20, 0.45);
  mesh(new RoundedBoxGeometry(0.46, STRIP_TOP, 0.06, 2, 0.006), body, scene, STRIP(0, STRIP_TOP / 2, 0), [0, 0.05, 0]);
  // sockets: a dark round face with two pin holes
  const face = physical(0x0c0c0e, 0.6), hole = physical(0x020202, 0.9);
  for (const sx of SOCKETS) {
    mesh(new T.CylinderGeometry(0.017, 0.017, 0.0012, 36), face, scene, STRIP(sx, STRIP_TOP + 0.0004, 0));
    for (const hx of [-0.0095, 0.0095]) mesh(new T.CylinderGeometry(0.0024, 0.0024, 0.0006, 16), hole, scene, STRIP(sx + hx, STRIP_TOP + 0.0012, 0));
  }
  // the switch, lit (`glows`: the depth map gives its glow one depth, see
  // tools/render-desk/depth.js)
  mesh(new RoundedBoxGeometry(0.018, 0.008, 0.03, 2, 0.003), physical(0x3a0c04, 0.35, { emissive: 0xff4a1a, emissiveIntensity: 1.5 }), scene, STRIP(0.2, STRIP_TOP + 0.003, 0), [0, 0.05, 0]).userData.glows = true;
}

// A plug in socket i: a block on the socket with its strain relief toward
// the desk; returns where the cable leaves it.
function plug(i, r, scene) {
  const sx = SOCKETS[i];
  mesh(new RoundedBoxGeometry(0.036, 0.024, 0.04, 2, 0.005), plugPlastic, scene, STRIP(sx, STRIP_TOP + 0.012, 0), [0, 0.05, 0]);
  boot(STRIP(sx, 0.047, 0.019), STRIP(sx, 0.047, 0.038), 0.0058, r * 1.25, plugPlastic, scene);
}

export function cables(scene) {
  powerStrip(scene);

  // ---- the lamp: from under its mount, back over the edge, to socket 0
  {
    const r = 0.0025;
    plug(0, r, scene);
    cable([
      V(-0.7, TOP + r, -0.185),
      V(-0.699, TOP + r, -0.215),
      V(-0.694, TOP + r, -0.26),
      V(-0.684, TOP + r, -0.31),
      V(-0.676, TOP + r, -0.345),
      ...overEdge(-0.672, r, 1),
      V(-0.6, r, -0.498),
      V(-0.53, r, -0.512),
      V(-0.44, r, -0.513),
      V(-0.34, r, -0.509),
      V(-0.25, r, -0.516),
      ...intoPlug(SOCKETS[0], r, -0.035),
    ], r, scene);
  }

  // ---- speakers: a cable from the back of each, low down
  const speakerCable = (cx, cz, rot, lx, xe, side, lane, socket, dx) => {
    const r = 0.0028, S = frame(cx, cz, rot);
    const a = S(lx, TOP + 0.04, -0.085), b = S(lx, TOP + 0.04, -0.097);
    boot(a.clone().addScaledVector(V(0, 0, 1).applyAxisAngle(Y, rot), 0.002), b, 0.0058, 0.0042, plugPlastic, scene);
    plug(socket, r, scene);
    cable([
      b,
      S(lx, TOP + 0.035, -0.108),
      S(lx * 1.1, TOP + 0.021, -0.124),
      S(lx * 1.2, TOP + 0.009, -0.14),
      ...overEdge(xe, r, side),
      ...lane,
      ...intoPlug(SOCKETS[socket], r, dx),
    ], r, scene);
  };
  const r = 0.0028;
  speakerCable(-0.48, -0.2, 0.22, 0.03, -0.488, 1, [
    V(-0.41, r, -0.461),
    V(-0.33, r, -0.457),
    V(-0.24, r, -0.456),
    V(-0.17, r, -0.47),
  ], 1, -0.03);
  speakerCable(0.36, -0.22, -0.22, -0.03, 0.362, -1, [
    V(0.28, r, -0.462),
    V(0.21, r, -0.459),
    V(0.15, r, -0.478),
  ], 4, 0.03);

  // ---- the monitor: out of the back of the panel, low, right of the stand's
  // arm; it hangs in an arc down behind the stand's foot
  {
    const r = 0.0035;
    const panel = (px, py, pz) => V(px, py, pz).applyAxisAngle(V(1, 0, 0), -0.06).add(V(-0.05, TOP + 0.31, -0.21));
    const a = panel(0.08, -0.11, -0.008), b = panel(0.08, -0.11, -0.025);
    boot(a, b, 0.0062, 0.0045, plugPlastic, scene);
    plug(2, r, scene);
    cable([
      b,
      V(0.03, TOP + 0.19, -0.243),
      V(0.031, TOP + 0.15, -0.262),
      V(0.03, TOP + 0.09, -0.283),
      V(0.027, TOP + 0.035, -0.303),
      V(0.022, TOP + 0.009, -0.322),
      V(0.019, TOP + r, -0.344),
      ...overEdge(0.016, r),
      ...intoPlug(SOCKETS[2], r, 0.025),
    ], r, scene);
  }

  // ---- the laptop: MagSafe on its left side, near the hinge, back over the
  // edge to a charger brick in socket 5
  const L = frame(0.6, 0.16, -0.55);
  {
    const r = 0.0025;
    mesh(new RoundedBoxGeometry(0.017, 0.005, 0.011, 1, 0.002), physical(0x3c3d42, 0.35, { metalness: 0.7 }), scene, L(-0.1635, TOP + 0.006, -0.085), [0, -0.55, 0]);
    // the brick, on socket 5, with a USB-C plug in its front
    const sx = SOCKETS[5];
    mesh(new RoundedBoxGeometry(0.05, 0.03, 0.055, 2, 0.006), physical(0x2b2c30, 0.45), scene, STRIP(sx, STRIP_TOP + 0.015, 0), [0, 0.05, 0]);
    mesh(new RoundedBoxGeometry(0.012, 0.0065, 0.02, 1, 0.002), plugPlastic, scene, STRIP(sx, 0.05, 0.0375), [0, 0.05, 0]);
    cable([
      L(-0.172, TOP + 0.006, -0.085),
      L(-0.186, TOP + 0.004, -0.088),
      L(-0.2, TOP + r, -0.1),
      V(0.475, TOP + r, -0.07),
      V(0.487, TOP + r, -0.14),
      V(0.514, TOP + r, -0.22),
      V(0.537, TOP + r, -0.29),
      V(0.548, TOP + r, -0.34),
      ...overEdge(0.551, r, -1),
      V(0.48, r, -0.5),
      V(0.4, r, -0.512),
      V(0.32, r, -0.506),
      V(0.25, r, -0.513),
      ...intoPlug(sx, r, 0.035, 0.05, 0.0475),
    ], r, scene);
  }

  // ---- the keyboard: USB-C out of its back, under the board and out of its right
  // end, into the laptop's left side
  {
    const r = 0.0025;
    const K = frame(0, 0.085, 0.04);
    const usbc = (p, rot) => mesh(new RoundedBoxGeometry(0.0115, 0.0065, 0.02, 1, 0.002), plugPlastic, scene, p, [0, rot, 0]);
    usbc(K(0.05, TOP + 0.011, -0.0725), 0.04);
    usbc(L(-0.165, TOP + 0.006, -0.04), -0.55 + Math.PI / 2);
    cable([
      K(0.05, TOP + 0.011, -0.0825),
      K(0.051, TOP + 0.008, -0.094),
      V(0.062, TOP + r, -0.001),
      V(0.1, TOP + r, 0.005),
      V(0.17, TOP + r, 0.009),
      V(0.25, TOP + r, 0.024),
      V(0.33, TOP + r, 0.037),
      V(0.395, TOP + r, 0.038),
      V(0.435, TOP + r, 0.034),
      L(-0.19, TOP + r + 0.001, -0.04),
      L(-0.175, TOP + 0.006, -0.04),
    ], r, scene);
  }

  // ---- the strip's own cord: out of its far end and off into the dark
  {
    const r = 0.0038;
    boot(STRIP(-0.229, 0.016, 0), STRIP(-0.25, 0.016, 0), 0.0065, 0.0048, physical(0x1c1d20, 0.45), scene);
    const pts = [STRIP(-0.25, 0.016, 0), STRIP(-0.272, 0.009, -0.002), STRIP(-0.3, r, -0.009)];
    for (const [x, z] of [[-0.36, -0.67], [-0.45, -0.714], [-0.56, -0.748], [-0.7, -0.78], [-0.86, -0.842], [-1.02, -0.93], [-1.2, -0.99], [-1.42, -1.065], [-1.7, -1.2], [-2.0, -1.28], [-2.4, -1.45], [-2.9, -1.6]]) pts.push(V(x, r, z));
    cable(pts, r, scene);
  }
}
