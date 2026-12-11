// Poker: a few stacks of clay chips, a small loose pile, two hole cards and
// the deck's box, on the desk between the left speaker and the monitor stand.
//
// Path tracer rules this file keeps: one material per mesh (no material
// arrays, no geometry groups), MeshPhysical only, no blending. Every chip
// shares two meshes (faces, edges) that index texture atlases, and the
// cards and the box share a third, so the whole part is 3 meshes and 5
// textures.

import { T, TOP, V, mergeGeometries, physical, canvasTexture, rng, mesh } from "./util.js";

// ---------------------------------------------------------------- chips

// A 39 x 3.3 mm clay chip, edges rounded off, the printed inlay sitting a
// hair below the rim.
const R = 0.0195, H = 0.0033, EDGE = 0.00075, INLAY = 0.6 * R, SINK = 0.00008;
const SEGS = 64;

// Denominations: chip color, insert colors, ink, inserts round the edge.
const DENOMS = {
  1: { base: "#e6e0d2", spot: "#24489a", spot2: "#24489a", ink: "#24489a", n: 8, style: "solid" },
  5: { base: "#a2231c", spot: "#f0eadf", spot2: "#f0eadf", ink: "#a2231c", n: 6, style: "solid" },
  25: { base: "#1e6238", spot: "#f0eadf", spot2: "#e0b53f", ink: "#1e6238", n: 8, style: "stripe" },
  100: { base: "#18181b", spot: "#f0eadf", spot2: "#b8312a", ink: "#18181b", n: 6, style: "split" },
  500: { base: "#51306f", spot: "#f2d589", spot2: "#f0eadf", ink: "#51306f", n: 8, style: "stripe" },
};
const ORDER = [1, 5, 25, 100, 500];
const SANS = '"Futura", "Avenir Next", "Gill Sans", "Helvetica Neue", Arial, sans-serif';
const SERIF = '"Didot", "Bodoni 72", "Baskerville", Georgia, "Times New Roman", serif';

// Atlas layouts (canvas pixels): faces in a 3x2 grid, edges in 5 rows.
const AT = 2048, CELL = 680, ROW = Math.floor(AT / 5);
const faceCell = (i) => ({ x: (i % 3) * (CELL + 4) + 2, y: Math.floor(i / 3) * (CELL + 4) + 2 });
const edgeRow = (i) => i * ROW;

// Inserts are the same pieces of clay on the face and the edge, so both are
// drawn from one description: angle phi (lathe angle) of insert k, and what
// an insert looks like across its width w (tangential) and height h.
const INSERT_W = 0.3; // radians, at the rim
const insertPhi = (d, k) => (2 * Math.PI * (k + 0.5)) / d.n;

function drawInsert(g, d, w, y0, y1) {
  g.fillStyle = d.spot;
  g.fillRect(-w / 2, y0, w, y1 - y0);
  if (d.style === "stripe") {
    g.fillStyle = d.spot2;
    g.fillRect(-w * 0.12, y0, w * 0.24, y1 - y0);
  } else if (d.style === "split") {
    g.fillStyle = d.spot2;
    g.fillRect(-w / 2, y0, w / 3, y1 - y0);
    g.fillRect(w / 6, y0, w / 3, y1 - y0);
  }
}

// Curved text round a circle: on top reading clockwise, below reading the
// other way, both upright.
function arcText(g, text, cx, cy, r, mid, top, font, color, spacing = 1) {
  g.save();
  g.font = font;
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const widths = [...text].map((c) => g.measureText(c).width * spacing);
  const total = widths.reduce((a, b) => a + b, 0);
  let a = mid - ((top ? 1 : -1) * total) / 2 / r;
  [...text].forEach((c, i) => {
    const step = widths[i] / r;
    const at = a + ((top ? 1 : -1) * step) / 2;
    g.save();
    g.translate(cx + Math.cos(at) * r, cy + Math.sin(at) * r);
    g.rotate(top ? at + Math.PI / 2 : at - Math.PI / 2);
    g.fillText(c, 0, 0);
    g.restore();
    a += (top ? 1 : -1) * step;
  });
  g.restore();
}

// A spade, centered on (x, y), s tall; outlined with a line that wide if
// `line` is given, else filled.
function spade(g, x, y, s, line = 0) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.beginPath();
  g.moveTo(0, -0.5);
  g.bezierCurveTo(0.12, -0.3, 0.5, -0.14, 0.5, 0.1);
  g.bezierCurveTo(0.5, 0.3, 0.24, 0.36, 0.05, 0.2);
  g.quadraticCurveTo(0.07, 0.42, 0.21, 0.5);
  g.lineTo(-0.21, 0.5);
  g.quadraticCurveTo(-0.07, 0.42, -0.05, 0.2);
  g.bezierCurveTo(-0.24, 0.36, -0.5, 0.3, -0.5, 0.1);
  g.bezierCurveTo(-0.5, -0.14, -0.12, -0.3, 0, -0.5);
  g.closePath();
  g.restore();
  if (line) {
    g.strokeStyle = g.fillStyle;
    g.lineWidth = line;
    g.stroke();
  } else g.fill();
}

const SUITS = ["spade", "heart", "club", "diamond"];
function suitMark(g, kind, x, y, s) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.beginPath();
  if (kind === "spade") {
    g.restore();
    spade(g, x, y, s);
    return;
  }
  if (kind === "heart") {
    g.moveTo(0, 0.45);
    g.bezierCurveTo(-0.55, 0.05, -0.5, -0.45, 0, -0.2);
    g.bezierCurveTo(0.5, -0.45, 0.55, 0.05, 0, 0.45);
  } else if (kind === "diamond") {
    g.moveTo(0, -0.5);
    g.lineTo(0.36, 0);
    g.lineTo(0, 0.5);
    g.lineTo(-0.36, 0);
  } else {
    for (const [cx, cy] of [[0, -0.22], [-0.24, 0.08], [0.24, 0.08]]) g.moveTo(cx + 0.21, cy), g.arc(cx, cy, 0.21, 0, Math.PI * 2);
    g.moveTo(-0.05, 0.1);
    g.lineTo(-0.16, 0.5);
    g.lineTo(0.16, 0.5);
    g.lineTo(0.05, 0.1);
  }
  g.fill();
  g.restore();
}

// The faces of all five chips, and their roughness (clay satin, the printed
// inlay under a glossier film).
function chipFaceTextures() {
  const r = rng(71);
  const map = canvasTexture(AT, AT, (g) => {
    g.fillStyle = "#777";
    g.fillRect(0, 0, AT, AT);
    ORDER.forEach((v, i) => {
      const d = DENOMS[v], { x, y } = faceCell(i);
      const c = CELL / 2, rad = CELL / 2; // the chip's radius R
      g.save();
      g.translate(x + c, y + c);
      g.fillStyle = d.base;
      g.fillRect(-c, -c, CELL, CELL);
      // molded suits on the clay between the inserts: a shadow and a highlight
      for (let k = 0; k < d.n; k++) {
        const a = Math.PI / 2 - insertPhi(d, k + 0.5);
        const s = SUITS[k % 4];
        const px = Math.cos(a) * rad * 0.83, py = Math.sin(a) * rad * 0.83;
        g.globalAlpha = 0.22;
        g.fillStyle = "#000";
        suitMark(g, s, px + 1.5, py + 1.5, rad * 0.12);
        g.globalAlpha = 0.12;
        g.fillStyle = "#fff";
        suitMark(g, s, px - 1, py - 1, rad * 0.12);
        g.globalAlpha = 1;
      }
      // inserts, from the rim inward
      for (let k = 0; k < d.n; k++) {
        g.save();
        g.rotate(Math.PI / 2 - insertPhi(d, k)); // +x now points at the insert
        g.rotate(Math.PI / 2); // and +y outward along it
        drawInsert(g, d, INSERT_W * rad, rad * 0.72, rad * 1.02);
        g.restore();
      }
      // a thin ring round the inlay
      g.strokeStyle = d.spot;
      g.lineWidth = rad * 0.018;
      g.beginPath();
      g.arc(0, 0, rad * 0.665, 0, Math.PI * 2);
      g.stroke();
      // the inlay: printed card stock, ring, curved lettering, value
      const ir = (INLAY / R) * rad;
      g.fillStyle = "#f3eee3";
      g.beginPath();
      g.arc(0, 0, ir, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = d.ink;
      g.lineWidth = rad * 0.035;
      g.beginPath();
      g.arc(0, 0, ir * 0.93, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = rad * 0.008;
      g.beginPath();
      g.arc(0, 0, ir * 0.62, 0, Math.PI * 2);
      g.stroke();
      arcText(g, "BERGMAN", 0, 0, ir * 0.77, -Math.PI / 2, true, `600 ${rad * 0.1}px ${SANS}`, d.ink, 1.25);
      arcText(g, "HOME GAME", 0, 0, ir * 0.77, Math.PI / 2, false, `600 ${rad * 0.085}px ${SANS}`, d.ink, 1.25);
      for (const a of [Math.PI, 0]) {
        g.fillStyle = d.ink;
        spade(g, Math.cos(a) * ir * 0.77, Math.sin(a) * ir * 0.77, rad * 0.07);
      }
      g.fillStyle = d.ink;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const label = String(v);
      const size = rad * (label.length >= 3 ? 0.36 : label.length === 2 ? 0.46 : 0.56);
      g.font = `400 ${size}px ${SERIF}`;
      g.fillText(label, 0, rad * 0.03);
      // a little wear: faint scuffs over the whole face
      for (let k = 0; k < 140; k++) {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * rad;
        g.globalAlpha = 0.03 + r() * 0.05;
        g.strokeStyle = r() < 0.5 ? "#fff" : "#000";
        g.lineWidth = 0.6 + r() * 1.2;
        g.beginPath();
        const x0 = Math.cos(a) * rr, y0 = Math.sin(a) * rr, b = r() * Math.PI, l = 4 + r() * 18;
        g.moveTo(x0, y0);
        g.lineTo(x0 + Math.cos(b) * l, y0 + Math.sin(b) * l);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.restore();
    });
  });
  const r2 = rng(72);
  const rough = canvasTexture(AT, AT, (g) => {
    g.fillStyle = "rgb(120,120,120)";
    g.fillRect(0, 0, AT, AT);
    ORDER.forEach((v, i) => {
      const { x, y } = faceCell(i);
      const c = CELL / 2;
      g.save();
      g.translate(x + c, y + c);
      g.fillStyle = "rgb(118,118,118)"; // clay, ~0.46
      g.fillRect(-c, -c, CELL, CELL);
      g.fillStyle = "rgb(66,66,66)"; // the inlay's film, ~0.26
      g.beginPath();
      g.arc(0, 0, (INLAY / R) * c, 0, Math.PI * 2);
      g.fill();
      for (let k = 0; k < 900; k++) {
        g.fillStyle = `rgba(${r2() < 0.5 ? "255,255,255" : "0,0,0"},${0.04 + r2() * 0.06})`;
        const a = r2() * Math.PI * 2, rr = Math.sqrt(r2()) * c;
        g.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, 2 + r2() * 5, 2 + r2() * 5);
      }
      g.restore();
    });
  }, false);
  return { map, rough };
}

// The edges: one row per chip, the inserts running across, the rounded
// shoulders a touch worn.
function chipEdgeTextures() {
  const r = rng(91);
  const map = canvasTexture(AT, AT, (g) => {
    ORDER.forEach((v, i) => {
      const d = DENOMS[v], y = edgeRow(i);
      g.fillStyle = d.base;
      g.fillRect(0, y, AT, ROW);
      for (let k = 0; k < d.n; k++) {
        const u = insertPhi(d, k) / (2 * Math.PI);
        for (const shift of [-1, 0, 1]) {
          g.save();
          g.translate((u + shift) * AT, 0);
          drawInsert(g, d, (INSERT_W / (2 * Math.PI)) * AT, y, y + ROW);
          g.restore();
        }
      }
      // shoulders: rubbed lighter, with grime in the scratches
      for (const [a, b] of [[0, 0.3], [0.7, 1]]) {
        const grad = g.createLinearGradient(0, y + a * ROW, 0, y + b * ROW);
        const mid = a === 0 ? 0 : 1;
        grad.addColorStop(mid, "rgba(255,255,255,0.10)");
        grad.addColorStop(1 - mid, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, y + a * ROW, AT, (b - a) * ROW);
      }
      for (let k = 0; k < 500; k++) {
        const shoulder = r() < 0.7;
        const yy = shoulder ? (r() < 0.5 ? r() * 0.28 : 1 - r() * 0.28) : 0.3 + r() * 0.4;
        g.globalAlpha = 0.05 + r() * 0.1;
        g.fillStyle = r() < 0.55 ? "#fff" : "#000";
        g.fillRect(r() * AT, y + yy * ROW, 3 + r() * 26, 1 + r() * 3);
      }
      g.globalAlpha = 1;
    });
  });
  const rough = canvasTexture(AT, AT, (g) => {
    ORDER.forEach((v, i) => {
      const y = edgeRow(i);
      const grad = g.createLinearGradient(0, y, 0, y + ROW);
      grad.addColorStop(0, "rgb(84,84,84)"); // polished shoulder, ~0.33
      grad.addColorStop(0.28, "rgb(122,122,122)"); // satin side, ~0.48
      grad.addColorStop(0.72, "rgb(122,122,122)");
      grad.addColorStop(1, "rgb(84,84,84)");
      g.fillStyle = grad;
      g.fillRect(0, y, AT, ROW);
      for (let k = 0; k < 400; k++) {
        g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.05 + r() * 0.08})`;
        g.fillRect(r() * AT, y + r() * ROW, 4 + r() * 30, 1 + r() * 3);
      }
    });
  }, false);
  return { map, rough };
}

// The chip's lathe profiles: the bottom face, the rounded edge, the top face.
function profiles() {
  const P = (x, y) => new T.Vector2(x, y);
  const h = H / 2;
  const bottom = [P(0, -h + SINK), P(INLAY, -h + SINK), P(INLAY + 0.0002, -h), P(R - EDGE, -h)];
  const top = [P(R - EDGE, h), P(INLAY + 0.0002, h), P(INLAY, h - SINK), P(0, h - SINK)];
  const edge = [];
  for (let k = 0; k <= 6; k++) {
    const a = -Math.PI / 2 + (k / 6) * (Math.PI / 2);
    edge.push(P(R - EDGE + Math.cos(a) * EDGE, -h + EDGE + Math.sin(a) * EDGE));
  }
  for (let k = 0; k <= 6; k++) {
    const a = (k / 6) * (Math.PI / 2);
    edge.push(P(R - EDGE + Math.cos(a) * EDGE, h - EDGE + Math.sin(a) * EDGE));
  }
  return { bottom, top, edge };
}

// One chip's template geometry, already mapped into the atlases.
function chipTemplates() {
  const { bottom, top, edge } = profiles();
  const templates = {};
  ORDER.forEach((v, i) => {
    // faces: planar mapping into the face cell
    const faces = mergeGeometries([new T.LatheGeometry(bottom, SEGS), new T.LatheGeometry(top, SEGS)]);
    const { x: fx, y: fy } = faceCell(i);
    const fp = faces.attributes.position, fuv = faces.attributes.uv;
    for (let k = 0; k < fp.count; k++) {
      const px = fx + CELL * (0.5 + fp.getX(k) / (2 * R)), py = fy + CELL * (0.5 + fp.getZ(k) / (2 * R));
      fuv.setXY(k, px / AT, 1 - py / AT);
    }
    // edge: u round the chip, v by arc length up the profile
    const lens = [0];
    for (let k = 1; k < edge.length; k++) lens.push(lens[k - 1] + edge[k].distanceTo(edge[k - 1]));
    const sides = new T.LatheGeometry(edge, SEGS);
    const sp = sides.attributes.uv;
    const ey = edgeRow(i);
    for (let k = 0; k < sp.count; k++) {
      const j = k % edge.length, seg = Math.floor(k / edge.length);
      const t = lens[j] / lens[lens.length - 1];
      const py = ey + 2 + (1 - t) * (ROW - 4);
      sp.setXY(k, seg / SEGS, 1 - py / AT);
    }
    templates[v] = { faces, sides };
  });
  return templates;
}

// The chips' floating (Chips.pose). The chips don't all start at once: the
// last starts SPREAD of the way through, and each takes the rest of the time.
const SPREAD = 0.45;
// A rise that starts gently, goes a little past its end (by OVER, at PEAK)
// and comes back (0…1 in, 0…1 out).
const OVER = 0.06, PEAK = 0.72;
const spring = (u) => {
  if (u >= PEAK) return 1 + OVER * (0.5 + 0.5 * Math.cos((Math.PI * (u - PEAK)) / (1 - PEAK)));
  const w = u / PEAK;
  return (1 + OVER) * w * w * (3 - 2 * w);
};
// A chip tips once it has room: later than it rises, and gently.
const settle = (u) => {
  const v = Math.min(1, Math.max(0, (u - 0.2) / 0.8));
  return v * v * (3 - 2 * v);
};

// Collects every chip's geometry, then makes the two meshes.
class Chips {
  constructor(seed) {
    this.r = rng(seed);
    this.chance = rng(seed + 101); // for the floating, so the chips lie as they did before it was added
    this.templates = chipTemplates();
    this.faces = [];
    this.sides = [];
    this.centers = []; // per chip: where its middle is, as built
    this.loose = []; // the chips that float by themselves (see float)
    this.columns = []; // per stack: its chips that float, lowest first (see stack)
  }
  // A chip at (x, y, z) desk-local, y its center; tilt is a quaternion.
  // Returns its number.
  add(value, x, y, z, turn = this.r() * Math.PI * 2, tilt = null) {
    this.centers.push(V(x, y, z));
    const r = this.r;
    const q = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), turn);
    if (tilt) q.premultiply(tilt);
    // hardly any two chips are quite the same
    const s = 1 + (r() - 0.5) * 0.008;
    const m = new T.Matrix4().compose(V(x, y, z), q, V(s, 1 + (r() - 0.5) * 0.02, s));
    const tint = 0.92 + r() * 0.1, warm = (r() - 0.5) * 0.04;
    const col = [tint * (1 + warm), tint, tint * (1 - warm)];
    for (const [src, out, grime] of [[this.templates[value].faces, this.faces, 0.04], [this.templates[value].sides, this.sides, 0.12]]) {
      const geo = src.clone().applyMatrix4(m);
      const n = geo.attributes.position.count;
      // RGBA: the path tracer pads every mesh's colors to 4 and garbles a 3
      const c = new Float32Array(n * 4);
      // grime that comes and goes round the edge
      const ph = r() * 6.28, ph2 = r() * 6.28;
      for (let k = 0; k < n; k++) {
        const a = Math.atan2(src.attributes.position.getX(k), src.attributes.position.getZ(k));
        const dirt = 1 - grime * (0.5 + 0.5 * Math.sin(a * 3 + ph) * Math.sin(a * 7 + ph2));
        c.set([col[0] * dirt, col[1] * dirt, col[2] * dirt, 1], k * 4);
      }
      geo.setAttribute("color", new T.BufferAttribute(c, 4));
      out.push(geo);
    }
    return this.centers.length - 1;
  }
  // How chip `chip` (its number) floats when pointed at: up by `lift`,
  // tipped by `tilt` so its top face turns toward `dir`, moved `out` along
  // `dir`, starting `delay` (0…1) into the motion.
  float(chip, { lift, tilt, dir, delay, out = 0 }) {
    this.loose.push({ chip, lift, tilt, dir, delay, out });
    return chip;
  }
  // A stack standing on the desk. lean: how far each chip slips, and which way.
  stack(values, x, z, { lean = 0, dir = 0, jitter = 0.0005 } = {}) {
    const r = this.r;
    let ox = 0, oz = 0;
    // When pointed at, the lower chips stay; above them the stack opens like
    // a concertina from the top down, each chip tipped another way, the
    // gaps and the tips growing toward the top. A chip's gap is the room
    // under it: enough that it and the chip below never touch.
    const stay = Math.ceil(values.length * 0.45), m = values.length - stay;
    const most = 0.38 * Math.min(1, 0.4 + 0.6 * (m / 9)); // short stacks tip less
    const f = this.chance;
    const turnBy = Math.PI + 0.7, from = f() * Math.PI * 2;
    const column = [];
    let below = 0;
    values.forEach((v, i) => {
      if (i > 0) {
        ox += Math.cos(dir) * lean + (r() - 0.5) * jitter;
        oz += Math.sin(dir) * lean + (r() - 0.5) * jitter;
      }
      const tilt = new T.Quaternion().setFromEuler(new T.Euler((r() - 0.5) * 0.006, 0, (r() - 0.5) * 0.006));
      const chip = this.add(v, x + ox, TOP + H / 2 + i * H, z + oz, undefined, tilt);
      const j = i - stay + 1; // 1 for the lowest chip that floats
      if (j < 1) return;
      const tip = most * (j / m) ** 0.8 * (0.8 + 0.4 * f());
      column.push({
        chip,
        tilt: tip,
        dir: from + j * turnBy + (f() - 0.5) * 0.5,
        gap: 0.004 + 0.9 * R * (Math.sin(tip) + Math.sin(below)),
        out: 0.0012 * (j / m) * f(),
        delay: SPREAD * (1 - j / m), // the top chip first
      });
      below = tip;
    });
    this.columns.push(column);
  }
  // A chip flat on the desk.
  flat(v, x, z) {
    return this.add(v, x, TOP + H / 2, z);
  }
  // A chip with one side on the desk and the other up on the rim of a flat
  // chip at (bx, bz), its center d away in direction dir.
  onRim(v, bx, bz, d, dir) {
    const ang = Math.atan2(H, d);
    const ux = Math.cos(dir), uz = Math.sin(dir);
    // tip it so the side toward (bx, bz) rises
    const axis = V(-uz, 0, ux).normalize();
    const tilt = new T.Quaternion().setFromAxisAngle(axis, -ang);
    const y = TOP + Math.tan(ang) * R + (H / 2) / Math.cos(ang);
    return this.add(v, bx + ux * d, y, bz + uz * d, undefined, tilt);
  }
  // A chip standing on its edge, leaning (alpha from upright) against the
  // side of a stack at (sx, sz), on the stack's dir side.
  leaning(v, sx, sz, dir, alpha) {
    const ux = Math.cos(dir), uz = Math.sin(dir);
    // In the plane of u and up: the chip's back face touches the stack's
    // side (s = R) at the chip's top.
    // (its lowest point on the desk, the top of its back face on the stack)
    const c = { s: R + R * Math.sin(alpha) + (H / 2) * Math.cos(alpha), y: TOP + R * Math.cos(alpha) + (H / 2) * Math.sin(alpha) };
    // the chip's axis (face normal) points away from the stack, tipped up
    const normal = V(ux * Math.cos(alpha), Math.sin(alpha), uz * Math.cos(alpha));
    const tilt = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), normal);
    return this.add(v, sx + ux * c.s, c.y, sz + uz * c.s, undefined, tilt);
  }
  build(parent) {
    const f = chipFaceTextures(), e = chipEdgeTextures();
    const common = { vertexColors: true, clearcoat: 0.12, clearcoatRoughness: 0.4 };
    const faces = mergeGeometries(this.faces), sides = mergeGeometries(this.sides);
    faces.clearGroups();
    sides.clearGroups();
    this.rest = [faces, sides];
    this.meshes = [
      mesh(faces, physical(0xffffff, 1, { map: f.map, roughnessMap: f.rough, ...common }), parent),
      mesh(sides, physical(0xffffff, 1, { map: e.map, roughnessMap: e.rough, ...common }), parent),
    ];
  }
  // Where every chip is, t (0…1) of the way through floating: per chip a
  // matrix that moves it from where it was built, or null if it stays.
  moves(t) {
    const out = Array(this.centers.length).fill(null);
    const put = (chip, dy, tilt, dir, along) => {
      const c = this.centers[chip], ux = Math.cos(dir), uz = Math.sin(dir);
      // about its own middle: tip it, then carry it
      const q = new T.Quaternion().setFromAxisAngle(V(-uz, 0, ux), -tilt);
      out[chip] = new T.Matrix4()
        .makeTranslation(c.x + ux * along, c.y + dy, c.z + uz * along)
        .multiply(new T.Matrix4().makeRotationFromQuaternion(q))
        .multiply(new T.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    };
    // how far along a chip is, when it starts `delay` in
    const along = (delay) => Math.min(1, Math.max(0, (t - delay) / (1 - SPREAD)));
    for (const column of this.columns) {
      // each chip rides on the gaps under it, so no two can ever meet
      let y = 0;
      for (const c of column) {
        const u = along(c.delay);
        y += c.gap * spring(u);
        const tip = settle(u);
        put(c.chip, y, c.tilt * tip, c.dir, c.out * tip);
      }
    }
    for (const c of this.loose) {
      const u = along(c.delay);
      const rise = spring(u); // out as it rises, so the leaning chip comes away from its stack
      put(c.chip, c.lift * rise, c.tilt * settle(u), c.dir, c.out * rise);
    }
    return out;
  }
  // The chips float by t (0: as built, 1: all the way up).
  pose(t) {
    const moves = t ? this.moves(t) : null;
    [this.faces, this.sides].forEach((list, k) => {
      const m = this.meshes[k];
      if (m.geometry !== this.rest[k]) m.geometry.dispose();
      if (!t) return void (m.geometry = this.rest[k]);
      const g = mergeGeometries(list.map((geo, i) => (moves[i] ? geo.clone().applyMatrix4(moves[i]) : geo)));
      g.clearGroups();
      m.geometry = g;
    });
  }
}

// ---------------------------------------------------------------- cards

// Poker size, 63.5 x 88.9 mm, 0.3 mm stock, 3.2 mm corners.
const CW = 0.0635, CH = 0.0889, CT = 0.0003, CR = 0.0032;
// The card atlas (canvas pixels): two faces, a back, the box's top and sides,
// and a patch of plain white for the cards' edges.
const CARD = { w: 600, h: 840 };
const CELLS = {
  ace: { x: 0, y: 0, ...CARD },
  king: { x: 612, y: 0, ...CARD },
  back: { x: 1224, y: 0, ...CARD },
  boxTop: { x: 0, y: 860, ...CARD },
  boxSide: { x: 612, y: 860, w: 840, h: 180 },
  boxEnd: { x: 612, y: 1060, w: 600, h: 180 },
  white: { x: 1500, y: 1300, w: 120, h: 120 },
};
const RED = "#b3221c", INK = "#141417", NAVY = "#1b2440", CREAM = "#efe6cf", GOLD = "#c9a456";

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Corner indices, top left and (turned) bottom right.
function indices(g, rank, w, h, mm) {
  for (const turn of [0, Math.PI]) {
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(turn);
    g.translate(-w / 2, -h / 2);
    g.fillStyle = INK;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.font = `700 ${7.2 * mm}px ${'"Times New Roman", Times, Georgia, serif'}`;
    g.fillText(rank, 5.2 * mm, 10.4 * mm);
    spade(g, 5.2 * mm, 14.6 * mm, 5 * mm);
    g.restore();
  }
}

// A plain stylized king of spades: framed, mirrored top to bottom.
function king(g, w, h, mm) {
  const fx = 10.5 * mm, fy = 11 * mm, fw = w - 2 * fx, fh = h - 2 * fy;
  g.save();
  g.beginPath();
  g.rect(fx, fy, fw, fh);
  g.clip();
  g.fillStyle = "#fbf7ee";
  g.fillRect(fx, fy, fw, fh);
  for (const flip of [false, true]) {
    g.save();
    if (flip) {
      g.translate(w / 2, h / 2);
      g.rotate(Math.PI);
      g.translate(-w / 2, -h / 2);
    }
    g.beginPath();
    g.rect(fx, fy, fw, fh / 2);
    g.clip();
    const cx = w / 2 - 3 * mm, top = fy;
    // robe: wide bands of red, blue, gold
    const band = (color, y0, y1, x0, x1) => {
      g.fillStyle = color;
      g.fillRect(x0, top + y0 * mm, x1 - x0, (y1 - y0) * mm);
    };
    band("#24489a", 22, 34, fx, fx + fw);
    band(RED, 26, 34, fx + 4 * mm, fx + fw - 10 * mm);
    band("#e0b53f", 25, 26.5, fx, fx + fw);
    g.fillStyle = INK;
    for (let k = 0; k < 9; k++) g.fillRect(fx + (2 + k * 4.6) * mm, top + 28 * mm, 1.1 * mm, 6 * mm);
    // the collar and beard
    g.fillStyle = "#e0b53f";
    g.beginPath();
    g.moveTo(cx - 9 * mm, top + 22 * mm);
    g.lineTo(cx + 9 * mm, top + 22 * mm);
    g.lineTo(cx, top + 30 * mm);
    g.closePath();
    g.fill();
    // face and hair
    g.fillStyle = "#f2d2a9";
    g.beginPath();
    g.ellipse(cx, top + 15 * mm, 5.2 * mm, 6.4 * mm, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#c89a3a";
    g.beginPath();
    g.moveTo(cx - 5.5 * mm, top + 16 * mm);
    g.quadraticCurveTo(cx, top + 27 * mm, cx + 5.5 * mm, top + 16 * mm);
    g.lineTo(cx + 3 * mm, top + 18.5 * mm);
    g.quadraticCurveTo(cx, top + 20 * mm, cx - 3 * mm, top + 18.5 * mm);
    g.closePath();
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(cx - 1.9 * mm, top + 14 * mm, 0.75 * mm, 0.4 * mm, 0, 0, Math.PI * 2);
    g.ellipse(cx + 1.9 * mm, top + 14 * mm, 0.75 * mm, 0.4 * mm, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 0.3 * mm;
    g.strokeStyle = "#8a5a2b";
    g.beginPath();
    g.moveTo(cx, top + 14.5 * mm);
    g.lineTo(cx - 0.6 * mm, top + 16.6 * mm);
    g.lineTo(cx + 0.3 * mm, top + 16.8 * mm);
    g.stroke();
    // moustache
    g.fillStyle = "#b8862e";
    g.beginPath();
    g.moveTo(cx, top + 17.6 * mm);
    g.quadraticCurveTo(cx - 2.5 * mm, top + 16.8 * mm, cx - 3.6 * mm, top + 18.6 * mm);
    g.quadraticCurveTo(cx - 1.6 * mm, top + 18.3 * mm, cx, top + 18.4 * mm);
    g.quadraticCurveTo(cx + 1.6 * mm, top + 18.3 * mm, cx + 3.6 * mm, top + 18.6 * mm);
    g.quadraticCurveTo(cx + 2.5 * mm, top + 16.8 * mm, cx, top + 17.6 * mm);
    g.fill();
    // crown
    g.fillStyle = "#e0b53f";
    g.beginPath();
    g.moveTo(cx - 6 * mm, top + 10 * mm);
    for (let k = 0; k <= 4; k++) {
      g.lineTo(cx - 6 * mm + k * 3 * mm, top + (k % 2 ? 6 : 2.5) * mm);
    }
    g.lineTo(cx + 6 * mm, top + 10 * mm);
    g.closePath();
    g.fill();
    g.fillStyle = RED;
    for (const k of [-3, 0, 3]) g.fillRect(cx + (k - 0.6) * mm, top + 8 * mm, 1.2 * mm, 1.2 * mm);
    g.strokeStyle = INK;
    g.lineWidth = 0.25 * mm;
    g.stroke();
    // the sword, up behind his head
    g.fillStyle = "#9aa0a8";
    g.fillRect(cx + 9 * mm, top + 1 * mm, 1.3 * mm, 24 * mm);
    g.fillStyle = "#e0b53f";
    g.fillRect(cx + 7 * mm, top + 24 * mm, 5.3 * mm, 1.4 * mm);
    // the suit, beside him
    g.fillStyle = INK;
    spade(g, fx + 5.5 * mm, top + 6 * mm, 6 * mm);
    g.restore();
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 0.35 * mm;
  g.strokeRect(fx, fy, fw, fh);
  g.beginPath();
  g.moveTo(fx, h / 2);
  g.lineTo(fx + fw, h / 2);
  g.stroke();
}

// The deck's back and box: navy, a fine gold lattice, a medallion.
function lattice(g, x, y, w, h, step, color, lw) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = color;
  g.lineWidth = lw;
  for (let k = -h; k < w + h; k += step) {
    g.beginPath();
    g.moveTo(x + k, y);
    g.lineTo(x + k + h, y + h);
    g.moveTo(x + k, y + h);
    g.lineTo(x + k + h, y);
    g.stroke();
  }
  g.restore();
}

function cardAtlas() {
  return canvasTexture(AT, AT, (g) => {
    g.fillStyle = "#f5f1e8";
    g.fillRect(0, 0, AT, AT);
    const mm = CARD.w / (CW * 1000);
    // faces
    for (const [name, rank] of [["ace", "A"], ["king", "K"]]) {
      const c = CELLS[name];
      g.save();
      g.translate(c.x, c.y);
      g.fillStyle = "#f6f2e9";
      g.fillRect(0, 0, c.w, c.h);
      indices(g, rank, c.w, c.h, mm);
      if (name === "ace") {
        // the big spade, with a hairline echo round it
        g.fillStyle = INK;
        spade(g, c.w / 2, c.h / 2, 30 * mm);
        spade(g, c.w / 2, c.h / 2, 33.5 * mm, 0.3 * mm);
        g.font = `600 ${2 * mm}px ${SERIF}`;
        g.textAlign = "center";
        g.fillText("BERGMAN · No. 88", c.w / 2, c.h / 2 + 22 * mm);
      } else {
        king(g, c.w, c.h, mm);
      }
      g.restore();
    }
    // back
    {
      const c = CELLS.back;
      g.save();
      g.translate(c.x, c.y);
      g.fillStyle = "#f6f2e9";
      g.fillRect(0, 0, c.w, c.h);
      const b = 4 * mm;
      g.fillStyle = NAVY;
      roundRect(g, b, b, c.w - 2 * b, c.h - 2 * b, 2 * mm);
      g.fill();
      lattice(g, b, b, c.w - 2 * b, c.h - 2 * b, 2.4 * mm, GOLD, 0.35 * mm);
      g.strokeStyle = CREAM;
      g.lineWidth = 0.5 * mm;
      g.strokeRect(b + 2 * mm, b + 2 * mm, c.w - 2 * b - 4 * mm, c.h - 2 * b - 4 * mm);
      g.fillStyle = NAVY;
      g.beginPath();
      g.ellipse(c.w / 2, c.h / 2, 13 * mm, 18 * mm, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = CREAM;
      spade(g, c.w / 2, c.h / 2, 14 * mm);
      g.restore();
    }
    // box top
    {
      const c = CELLS.boxTop;
      g.save();
      g.translate(c.x, c.y);
      g.fillStyle = NAVY;
      g.fillRect(0, 0, c.w, c.h);
      lattice(g, 0, 0, c.w, c.h, 3 * mm, "rgba(201,164,86,0.45)", 0.3 * mm);
      g.strokeStyle = GOLD;
      g.lineWidth = 0.6 * mm;
      g.strokeRect(3 * mm, 3 * mm, c.w - 6 * mm, c.h - 6 * mm);
      g.lineWidth = 0.25 * mm;
      g.strokeRect(4.2 * mm, 4.2 * mm, c.w - 8.4 * mm, c.h - 8.4 * mm);
      g.fillStyle = NAVY;
      g.fillRect(9 * mm, 24 * mm, c.w - 18 * mm, 46 * mm);
      g.strokeStyle = GOLD;
      g.lineWidth = 0.4 * mm;
      g.strokeRect(9 * mm, 24 * mm, c.w - 18 * mm, 46 * mm);
      g.fillStyle = CREAM;
      spade(g, c.w / 2, 40 * mm, 18 * mm);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `600 ${4.6 * mm}px ${SERIF}`;
      g.fillText("BERGMAN", c.w / 2, 57 * mm);
      g.font = `500 ${2.2 * mm}px ${SANS}`;
      g.fillText("P L A Y I N G   C A R D S", c.w / 2, 63.5 * mm);
      g.font = `500 ${1.8 * mm}px ${SANS}`;
      g.fillStyle = GOLD;
      g.fillText("No. 88  ·  POKER SIZE", c.w / 2, 80 * mm);
      g.restore();
    }
    // box sides and ends
    for (const name of ["boxSide", "boxEnd"]) {
      const c = CELLS[name];
      g.save();
      g.translate(c.x, c.y);
      g.fillStyle = NAVY;
      g.fillRect(0, 0, c.w, c.h);
      g.strokeStyle = GOLD;
      g.lineWidth = 0.4 * mm;
      g.strokeRect(1.6 * mm, 1.6 * mm, c.w - 3.2 * mm, c.h - 3.2 * mm);
      g.fillStyle = CREAM;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `600 ${3.4 * mm}px ${SERIF}`;
      g.fillText(name === "boxSide" ? "BERGMAN  ·  PLAYING CARDS" : "No. 88", c.w / 2, c.h / 2 + 0.2 * mm);
      g.restore();
    }
  });
}

const atlasUV = (c, u, v) => [(c.x + u * c.w) / AT, 1 - (c.y + v * c.h) / AT];

// Indexed triangles, each wound to face `want` (a function of its center).
function build(positions, uvs, tris, want) {
  const idx = [];
  const p = (i) => V(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
  for (const [a, b, c] of tris) {
    const pa = p(a), n = new T.Vector3().crossVectors(p(b).sub(pa), p(c).sub(pa));
    const mid = pa.add(p(b)).add(p(c)).multiplyScalar(1 / 3);
    if (n.dot(want(mid)) >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// A card with rounded corners, bowed a little across its width (the middle
// up off the desk), face up, centered on the origin, resting on y = 0.
function cardGeometry(front, bow) {
  // the outline, counterclockwise from above
  const outline = [];
  const hw = CW / 2 - CR, hh = CH / 2 - CR;
  const corners = [[hw, hh, 0], [-hw, hh, Math.PI / 2], [-hw, -hh, Math.PI], [hw, -hh, (3 * Math.PI) / 2]];
  corners.forEach(([cx, cz, a0], i) => {
    for (let k = 0; k <= 6; k++) {
      const a = a0 + (k / 6) * (Math.PI / 2);
      outline.push([cx + Math.cos(a) * CR, cz + Math.sin(a) * CR]);
    }
    // the straight run to the next corner
    const [nx, nz] = corners[(i + 1) % 4];
    const ex = cx + Math.cos(a0 + Math.PI / 2) * CR, ez = cz + Math.sin(a0 + Math.PI / 2) * CR;
    const tx = nx + Math.cos(a0 + Math.PI / 2) * CR, tz = nz + Math.sin(a0 + Math.PI / 2) * CR;
    const steps = 8;
    for (let k = 1; k < steps; k++) outline.push([ex + ((tx - ex) * k) / steps, ez + ((tz - ez) * k) / steps]);
  });
  const lift = (x) => bow * (1 - (x / (CW / 2)) ** 2);
  const RINGS = 7, N = outline.length;
  const parts = [];
  for (const side of ["top", "bottom"]) {
    const pos = [], uv = [], tris = [];
    for (let k = 0; k < RINGS; k++) {
      const s = 1 - k / RINGS;
      for (const [x, z] of outline) {
        const px = x * s, pz = z * s;
        pos.push(px, lift(px) + (side === "top" ? CT : 0), pz);
        const u = side === "top" ? px / CW + 0.5 : 0.5 - px / CW;
        uv.push(...atlasUV(CELLS[side === "top" ? front : "back"], u, pz / CH + 0.5));
      }
    }
    const center = RINGS * N;
    pos.push(0, lift(0) + (side === "top" ? CT : 0), 0);
    uv.push(...atlasUV(CELLS[side === "top" ? front : "back"], 0.5, 0.5));
    for (let k = 0; k < RINGS; k++) {
      for (let j = 0; j < N; j++) {
        const a = k * N + j, b = k * N + ((j + 1) % N);
        if (k === RINGS - 1) tris.push([a, b, center]);
        else tris.push([a, b, b + N], [a, b + N, a + N]);
      }
    }
    parts.push(build(pos, uv, tris, () => V(0, side === "top" ? 1 : -1, 0)));
  }
  // the edge
  const pos = [], uv = [], tris = [];
  const [wu, wv] = atlasUV(CELLS.white, 0.5, 0.5);
  outline.forEach(([x, z]) => {
    pos.push(x, lift(x) + CT, z, x, lift(x), z);
    uv.push(wu, wv, wu, wv);
  });
  for (let j = 0; j < N; j++) {
    const a = j * 2, b = ((j + 1) % N) * 2;
    tris.push([a, b, b + 1], [a, b + 1, a + 1]);
  }
  parts.push(build(pos, uv, tris, (m) => V(m.x, 0, m.z)));
  const geo = mergeGeometries(parts);
  geo.clearGroups();
  return geo;
}

// The closed tuck box, lying on its back.
function boxGeometry() {
  const W = 0.0655, D = 0.0915, Hb = 0.0195;
  const geo = new T.BoxGeometry(W, Hb, D);
  const uv = geo.attributes.uv;
  // BoxGeometry's faces, 4 vertices each: +x, -x, +y, -y, +z, -z
  const cells = [CELLS.boxSide, CELLS.boxSide, CELLS.boxTop, CELLS.boxTop, CELLS.boxEnd, CELLS.boxEnd];
  for (let k = 0; k < uv.count; k++) {
    const c = cells[Math.floor(k / 4)];
    uv.setXY(k, ...atlasUV(c, uv.getX(k), 1 - uv.getY(k)));
  }
  geo.translate(0, Hb / 2, 0);
  geo.clearGroups();
  return geo;
}

function cards(parent) {
  const parts = [];
  const place = (geo, x, y, z, rot) => {
    geo.applyMatrix4(new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromAxisAngle(V(0, 1, 0), rot), V(1, 1, 1)));
    parts.push(geo);
  };
  // the king underneath, the ace across it
  const bow = 0.0005;
  place(cardGeometry("king", bow), 0.33, TOP, 0.285, 0.3);
  place(cardGeometry("ace", bow), 0.36, TOP + CT + bow * 0.9, 0.275, 0.06);
  place(boxGeometry(), 0.235, TOP, 0.29, 0.5);
  const geo = mergeGeometries(parts);
  geo.clearGroups();
  mesh(geo, physical(0xffffff, 0.36, { map: cardAtlas(), clearcoat: 0.25, clearcoatRoughness: 0.3 }), parent);
}

// ---------------------------------------------------------------- the lot

// The layout below was made around PIVOT; the whole lot is moved so PIVOT
// lands on SPOT, in the lamp's pool between the left speaker and the monitor
// stand, and turned by TURN so the chips are nearest the camera.
const PIVOT = V(0.305, 0, 0.208);
const SPOT = V(-0.31, 0, -0.115);
const TURN = Math.PI;

// Returns the chips' group and the function that floats them (0: as they
// lie, 1: all the way up).
export function poker(parent) {
  const scene = new T.Group();
  scene.rotation.y = TURN;
  scene.position.copy(SPOT).sub(PIVOT.clone().applyAxisAngle(V(0, 1, 0), TURN));
  parent.add(scene);
  const chips = new Chips(11);
  const many = (v, n) => Array(n).fill(v);
  // neat stacks
  chips.stack(many(5, 17), 0.262, 0.12);
  chips.stack(many(25, 12), 0.303, 0.108);
  chips.stack([...many(100, 7), 500], 0.343, 0.118);
  chips.stack(many(1, 14), 0.285, 0.158);
  chips.stack(many(500, 5), 0.326, 0.155);
  // a sloppy one, slipping toward the back
  chips.stack([...many(5, 6), ...many(25, 3), 5, 5], 0.374, 0.076, { lean: 0.0006, dir: -2.2, jitter: 0.0012 });
  // one chip leaning on the tall red stack
  const away = Math.atan2(0.6, -0.8);
  chips.float(chips.leaning(25, 0.262, 0.12, away, 0.32), { lift: 0.034, tilt: 0.5, dir: away, delay: 0.1, out: 0.016 });
  // a few loose ones right beside the stacks
  chips.float(chips.flat(500, 0.34, 0.196), { lift: 0.021, tilt: 0.34, dir: 2.2, delay: 0.3 });
  chips.float(chips.onRim(100, 0.34, 0.196, 0.022, Math.PI / 4), { lift: 0.036, tilt: 0.3, dir: Math.PI / 4, delay: 0.05, out: 0.004 });
  chips.float(chips.flat(25, 0.298, 0.2), { lift: 0.03, tilt: 0.42, dir: -0.6, delay: 0.18 });
  chips.float(chips.flat(1, 0.372, 0.172), { lift: 0.025, tilt: 0.36, dir: 4.1, delay: 0.4 });
  const pile = new T.Group();
  pile.userData.object = "chips"; // for the homepage's object map
  scene.add(pile);
  chips.build(pile);
  cards(scene);
  return { pile, pose: (t) => chips.pose(t) };
}
