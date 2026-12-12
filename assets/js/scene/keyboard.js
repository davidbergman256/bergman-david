// A 65% mechanical keyboard: a milled aluminium case with a bevelled rim,
// its keys standing in a well, sculpted caps in cream with grey modifiers
// and one orange escape, each with its legend. Built with its front edge
// toward +z, on the desk.

import { T, TOP, V, mergeGeometries, physical, mesh, canvasTexture } from "./util.js";

const U = 0.01905; // one key's pitch
const COLS = 16, ROWS = 5; // the layout's size in keys
const WALL = 0.0105; // the case's rim round the keys
const CASE_H = 0.017; // the rim's height at the case's own level
const PLATE = 0.0085; // the floor of the well, up from the case's foot
const CAP_H = 0.0078, STEM = 0.0052; // a cap's height, and how far its foot stands off the plate
const TILT = 0.085; // the typing angle: the case's back edge is higher

// Rows from the back, each [width in keys, kind, legend]: c cream, g grey,
// a accent. A legend of one character is set large; a word small; < ^ v >
// are arrows.
const row = (text, kind = "c") => [...text].map((ch) => [1, kind, ch]);
const LAYOUT = [
  [[1, "a", "esc"], ...row("1234567890-="), [2, "g", "back"], [1, "g", "del"]],
  [[1.5, "g", "tab"], ...row("QWERTYUIOP[]"), [1.5, "c", "\\"], [1, "g", "pgup"]],
  [[1.75, "g", "caps"], ...row("ASDFGHJKL;'"), [2.25, "g", "enter"], [1, "g", "pgdn"]],
  [[2.25, "g", "shift"], ...row("ZXCVBNM,./"), [1.75, "g", "shift"], [1, "g", "^"], [1, "g", "end"]],
  [[1.25, "g", "ctrl"], [1.25, "g", "opt"], [1.25, "g", "cmd"], [6.25, "c", ""], [1, "g", "cmd"], [1, "g", "fn"], [1, "g", "ctrl"], [1, "g", "<"], [1, "g", "v"], [1, "g", ">"]],
];
const COLORS = { c: "#e6e0d2", g: "#70747b", a: "#d2633a" };
const INK = { c: "#2b2d31", g: "#e9e5da", a: "#f6efe4" };
// The caps' colors and legends, one picture for all of them: a cell a key,
// CELL pixels square, laid out as the keys are (ATLAS cells across and down).
const CELL = 128, ATLAS = [16, 5];
const TOP_W = (w) => w * U - 0.0011 - 0.0058, TOP_D = U - 0.0011 - 0.0062; // a cap's top
function legends() {
  return canvasTexture(ATLAS[0] * CELL, ATLAS[1] * CELL, (g) => {
    LAYOUT.forEach((keys, r) => {
      keys.forEach(([w, kind, text], c) => {
        g.save();
        g.translate(c * CELL, r * CELL);
        g.fillStyle = COLORS[kind];
        g.fillRect(0, 0, CELL, CELL);
        // the cell is the cap's top, stretched square: draw in the top's own shape
        g.translate(CELL / 2, CELL / 2);
        g.scale(TOP_D / TOP_W(w), 1);
        g.fillStyle = g.strokeStyle = INK[kind];
        const arrow = "^v<>".indexOf(text);
        if (text.length === 1 && arrow >= 0) {
          g.rotate([0, Math.PI, -Math.PI / 2, Math.PI / 2][arrow]);
          g.lineWidth = CELL * 0.1;
          g.lineCap = g.lineJoin = "round";
          g.beginPath();
          g.moveTo(0, CELL * 0.2);
          g.lineTo(0, -CELL * 0.2);
          g.moveTo(-CELL * 0.15, -CELL * 0.05);
          g.lineTo(0, -CELL * 0.2);
          g.lineTo(CELL * 0.15, -CELL * 0.05);
          g.stroke();
        } else if (text) {
          const big = text.length === 1;
          // heavy: from where the camera is a key is a dozen pixels, and a fine legend is lost
          g.font = `${big ? 800 : 700} ${CELL * (big ? 0.58 : 0.3)}px "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(text, 0, CELL * (big ? 0.03 : 0.01));
        }
        g.restore();
      });
    });
  });
}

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
// stay crisp. Its foot is at y = 0, centered on the origin. Its top shows
// cell (col, row) of the legends; its sides, that cell's plain edge.
function cap(w, col, row) {
  const bw = w * U - 0.0011, bd = U - 0.0011; // the gap between neighbours
  const tw = bw - 0.0058, td = bd - 0.0062;
  const rings = [
    ring(bw, bd, 0.0012, 0),
    ring(tw + 0.0008, td + 0.0008, 0.0016, CAP_H - 0.0006, -0.0006),
    ring(tw, td, 0.0013, CAP_H, -0.0006),
  ];
  const pos = [], uv = [];
  // a point of the top, to its place in the cell; anything else, to the cell's edge
  const cellU = (x) => (col + Math.min(0.96, Math.max(0.04, 0.5 + x / tw))) / ATLAS[0];
  const cellV = (z) => 1 - (row + Math.min(0.96, Math.max(0.04, 0.5 + (z + 0.0006) / td))) / ATLAS[1];
  const side = [(col + 0.04) / ATLAS[0], 1 - (row + 0.04) / ATLAS[1]];
  const tri = (a, b, c, top = false) => {
    pos.push(...a, ...b, ...c);
    for (const p of [a, b, c]) uv.push(...(top ? [cellU(p[0]), cellV(p[2])] : side));
  };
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
    tri(at(i, 1), at(i + 1, 1), at(i + 1, -1), true);
    tri(at(i, 1), at(i + 1, -1), at(i, -1), true);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  g.setAttribute("uv", new T.BufferAttribute(new Float32Array(uv), 2));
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

  // the caps: their colors and legends are one picture (legends)
  const caps = [];
  LAYOUT.forEach((keys, r) => {
    let x = -KW / 2;
    for (const [c, [w]] of keys.entries()) {
      const geo = cap(w, c, r);
      // each row's caps lean a little, as sculpted sets do: the far rows toward the typist
      geo.rotateX((r - 2) * -0.035);
      geo.translate(x + (w * U) / 2, PLATE + STEM + Math.abs(r - 2.4) * 0.0005, -KD / 2 + (r + 0.5) * U);
      caps.push(geo);
      x += w * U;
    }
  });
  mesh(mergeGeometries(caps), physical(0xffffff, 0.55, { map: legends() }), body);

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
