// A 65% mechanical keyboard: a milled aluminium case with a bevelled rim,
// its keys standing in a well, sculpted caps in cream with grey modifiers
// and one orange escape. Built with its front edge toward +z, on the desk.

import { T, TOP, V, mergeGeometries, physical, mesh } from "./util.js";

const U = 0.01905; // one key's pitch
const COLS = 16, ROWS = 5; // the layout's size in keys
const WALL = 0.0105; // the case's rim round the keys
const CASE_H = 0.017; // the rim's height at the case's own level
const PLATE = 0.0085; // the floor of the well, up from the case's foot
const CAP_H = 0.0078, STEM = 0.0052; // a cap's height, and how far its foot stands off the plate
const TILT = 0.085; // the typing angle: the case's back edge is higher

// Rows from the back, each [width in keys, kind]: c cream, g grey, a accent.
const one = (n, kind = "c") => Array(n).fill([1, kind]);
const LAYOUT = [
  [[1, "a"], ...one(12), [2, "g"], [1, "g"]],
  [[1.5, "g"], ...one(12), [1.5, "c"], [1, "g"]],
  [[1.75, "g"], ...one(11), [2.25, "g"], [1, "g"]],
  [[2.25, "g"], ...one(10), [1.75, "g"], [1, "g"], [1, "g"]],
  [[1.25, "g"], [1.25, "g"], [1.25, "g"], [6.25, "c"], ...one(3, "g"), ...one(3, "g")],
];

// A rectangle with rounded corners, w by d round the origin, as points.
function ring(w, d, r, y, dz = 0) {
  const pts = [], Q = 3;
  for (const [cx, cz, a0] of [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 1], [-w / 2 + r, -d / 2 + r, 2], [w / 2 - r, -d / 2 + r, 3]]) {
    for (let k = 0; k <= Q; k++) {
      const a = ((a0 + k / Q) * Math.PI) / 2;
      pts.push([cx + r * Math.cos(a), y, cz + dz + r * Math.sin(a)]);
    }
  }
  return pts;
}

// One cap, w keys wide: straight sides leaning in to a smaller top, a narrow
// bevel, and a top dished a little from side to side. Faceted, so its edges
// stay crisp. Its foot is at y = 0, centered on the origin.
function cap(w) {
  const bw = w * U - 0.0011, bd = U - 0.0011; // the gap between neighbours
  const tw = bw - 0.0058, td = bd - 0.0062;
  const rings = [
    ring(bw, bd, 0.0012, 0),
    ring(tw + 0.0008, td + 0.0008, 0.0016, CAP_H - 0.0006, -0.0006),
    ring(tw, td, 0.0013, CAP_H, -0.0006),
  ];
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  const n = rings[0].length;
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(rings[k][i], rings[k + 1][i], rings[k + 1][j]);
      tri(rings[k][i], rings[k + 1][j], rings[k][j]);
    }
  }
  // the top: strips across the cap, lower in the middle
  const S = 6, dish = 0.00045;
  const at = (i, side) => {
    const x = -tw / 2 + 0.0004 + ((tw - 0.0008) * i) / S;
    return [x, CAP_H - dish * (1 - (2 * i / S - 1) ** 2) + 0.00002, -0.0006 + side * (td / 2 - 0.0004)];
  };
  for (let i = 0; i < S; i++) {
    tri(at(i, 1), at(i + 1, 1), at(i + 1, -1));
    tri(at(i, 1), at(i + 1, -1), at(i, -1));
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  // the path tracer wants every mesh to have uvs
  g.setAttribute("uv", new T.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

export function keyboard(scene, at) {
  const g = new T.Group();
  const KW = COLS * U, KD = ROWS * U; // the well
  const CW = KW + 2 * WALL, CD = KD + 2 * WALL;

  // the case: a frame round the well, bevelled, on a floor
  const alu = physical(0xc9ccd1, 0.24, { metalness: 1 });
  const rect = (w, d, r) => {
    const s = new T.Shape();
    s.moveTo(-w / 2 + r, -d / 2);
    s.lineTo(w / 2 - r, -d / 2);
    s.absarc(w / 2 - r, -d / 2 + r, r, -Math.PI / 2, 0);
    s.lineTo(w / 2, d / 2 - r);
    s.absarc(w / 2 - r, d / 2 - r, r, 0, Math.PI / 2);
    s.lineTo(-w / 2 + r, d / 2);
    s.absarc(-w / 2 + r, d / 2 - r, r, Math.PI / 2, Math.PI);
    s.lineTo(-w / 2, -d / 2 + r);
    s.absarc(-w / 2 + r, -d / 2 + r, r, Math.PI, Math.PI * 1.5);
    return s;
  };
  const outline = rect(CW, CD, 0.007);
  outline.holes.push(rect(KW + 0.0012, KD + 0.0012, 0.0016));
  const BEVEL = 0.002;
  const frame = new T.ExtrudeGeometry(outline, { depth: CASE_H - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 2, curveSegments: 10 });
  frame.rotateX(-Math.PI / 2);
  frame.translate(0, BEVEL, 0);
  frame.clearGroups();
  const body = new T.Group();
  mesh(frame, alu, body);
  mesh(new T.BoxGeometry(KW + 0.004, PLATE, KD + 0.004), physical(0x1a1b1e, 0.6), body, V(0, PLATE / 2, 0));

  // the caps, by color
  const caps = { c: [], g: [], a: [] };
  LAYOUT.forEach((row, r) => {
    let x = -KW / 2;
    for (const [w, kind] of row) {
      const geo = cap(w);
      // each row's caps lean a little, as sculpted sets do: the far rows toward the typist
      geo.rotateX((r - 2) * -0.035);
      geo.translate(x + (w * U) / 2, PLATE + STEM + Math.abs(r - 2.4) * 0.0005, -KD / 2 + (r + 0.5) * U);
      caps[kind].push(geo);
      x += w * U;
    }
  });
  const mats = { c: physical(0xe6e0d2, 0.55), g: physical(0x70747b, 0.55), a: physical(0xd2633a, 0.5) };
  for (const k in caps) mesh(mergeGeometries(caps[k]), mats[k], body);

  // tilted about its front edge
  body.position.set(0, TOP, CD / 2);
  body.rotation.x = TILT;
  const inner = new T.Group();
  inner.position.z = -CD / 2;
  body.add(inner);
  for (const child of [...body.children]) if (child !== inner) inner.add(child);
  g.add(body);

  g.position.set(at[0], 0, at[1]);
  g.rotation.y = at[2];
  scene.add(g);
  return g;
}
