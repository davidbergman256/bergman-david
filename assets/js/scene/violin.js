// The violin and its bow, lying on the desk. Built here from a full-size
// violin's measurements (body 356 mm, about 595 overall; bouts 168 / 110 /
// 208 mm wide): arched top and back, ribs, purfling, f-holes, a carved scroll.
// No free model was good enough up close (the ones found had flat tops and
// faceted scrolls), so this is procedural.
//
// The violin is built along +x (tail at x = 0, scroll toward +x), z across,
// y up from its lowest point; the bow along +x with its hair at z = 0 and the
// stick toward +z, lying on its side. Both are then placed on the desk.

import { T, TOP, V, RoundedBoxGeometry, physical, canvasTexture, rng, mesh, rod } from "./util.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// A smooth function through [[x, y], ...] (x ascending).
function table(pts) {
  const s = new T.SplineCurve(pts.map(([x, y]) => new T.Vector2(x, y))).getPoints(pts.length * 40);
  return (x) => {
    if (x <= s[0].x) return s[0].y;
    if (x >= s[s.length - 1].x) return s[s.length - 1].y;
    let lo = 0, hi = s.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (s[m].x <= x) lo = m;
      else hi = m;
    }
    const a = s[lo], b = s[hi];
    return lerp(a.y, b.y, b.x > a.x ? (x - a.x) / (b.x - a.x) : 0);
  };
}

function geometry(pos, idx, uv) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A skin through closed loops of [x, y, z] points (same count in each).
// Repeat a point in a loop to get a sharp edge there.
function loft(sections, { caps = [true, true], uScale = 1 } = {}) {
  const m = sections[0].length, n = sections.length;
  const pos = [], uv = [], idx = [];
  let run = 0;
  sections.forEach((s, j) => {
    if (j) run += Math.hypot(s[0][0] - sections[j - 1][0][0], s[0][1] - sections[j - 1][0][1], s[0][2] - sections[j - 1][0][2]);
    s.forEach((p, i) => {
      pos.push(p[0], p[1], p[2]);
      uv.push(run * uScale, i / m);
    });
  });
  for (let j = 0; j + 1 < n; j++)
    for (let i = 0; i < m; i++) {
      const a = j * m + i, b = j * m + ((i + 1) % m);
      idx.push(a, b, a + m, b, b + m, a + m);
    }
  const cap = (s, flip) => {
    const base = pos.length / 3, c = [0, 0, 0];
    s.forEach((p) => p.forEach((v, k) => (c[k] += v / m)));
    pos.push(...c);
    uv.push(0, 0);
    s.forEach((p) => (pos.push(...p), uv.push(0, 0)));
    for (let i = 0; i < m; i++) {
      const a = base + 1 + i, b = base + 1 + ((i + 1) % m);
      flip ? idx.push(base, b, a) : idx.push(base, a, b);
    }
  };
  if (caps[0]) cap(sections[0], true);
  if (caps[1]) cap(sections[n - 1], false);
  return geometry(pos, idx, uv);
}

// ---------------------------------------------------------------- textures

function spruceTexture() {
  return canvasTexture(1024, 512, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = "#b0531b";
    g.fillRect(0, 0, w, h);
    // annual rings: straight lines along the length, tight at the centre
    // joint, wider toward the flanks
    for (let y = 0; y < h; ) {
      g.globalAlpha = 0.3 + r() * 0.35;
      g.strokeStyle = "#4e1d07";
      g.lineWidth = 0.5 + r() * 0.9;
      const ph = r() * 6, amp = 0.4 + r() * 1.1;
      g.beginPath();
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.005 + ph) * amp);
      g.stroke();
      y += 2 + Math.abs(y / h - 0.5) * 6 + r() * 1.4;
    }
    // varnish worn thinner in the middle of each bout, darker at the edges
    for (const [x, rad] of [[0.24, 0.3], [0.78, 0.24]]) {
      const gr = g.createRadialGradient(x * w, h / 2, 0, x * w, h / 2, rad * w);
      gr.addColorStop(0, "rgba(236,150,72,0.32)");
      gr.addColorStop(1, "rgba(236,150,72,0)");
      g.globalAlpha = 1;
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
    for (const [y0, y1] of [[0, 0.2], [1, 0.8]]) {
      const gr = g.createLinearGradient(0, y0 * h, 0, y1 * h);
      gr.addColorStop(0, "rgba(40,10,2,0.45)");
      gr.addColorStop(1, "rgba(40,10,2,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
  });
}

// Flamed maple: fine grain along the length, soft bands of figure across it.
function mapleTexture(base, light, dark, seed) {
  const t = canvasTexture(1024, 512, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) {
      const y = r() * h;
      g.globalAlpha = 0.06 + r() * 0.1;
      g.strokeStyle = dark;
      g.lineWidth = 0.5 + r();
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y + (r() - 0.5) * 8);
      g.stroke();
    }
    g.filter = "blur(3px)";
    for (let i = 0; i < 64; i++) {
      const x0 = ((i + r() * 0.5) * w) / 64, slant = 50 + r() * 50, wd = 4 + r() * 6, ph = r() * 6;
      for (const [col, a, dx] of [[light, 0.3 + r() * 0.2, 0], [dark, 0.2, w / 128]]) {
        g.globalAlpha = a;
        g.strokeStyle = col;
        g.lineWidth = wd;
        g.beginPath();
        for (let y = -16; y <= h + 16; y += 16) g.lineTo(x0 + dx + (y / h) * slant + Math.sin(y * 0.02 + ph) * 5, y);
        g.stroke();
      }
    }
    g.filter = "none";
    g.globalAlpha = 1;
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- the body

const L = 0.356; // body length
const E = 0.004; // plate thickness at the edge
const HT = 0.0155, HB = 0.0145; // arch heights, top and back
const YB = 0.0185; // ribs' lower edge (the back plate's arch dips to y = 0)
const YT = YB + 0.0305; // ribs' upper edge
const YTE = YT + E; // the top's edge surface

// Half the outline (z >= 0), tail to neck, in three pieces meeting at the
// sharp corners.
function halfOutline() {
  const parts = [
    [[0, 0], [0.0012, 0.018], [0.007, 0.048], [0.02, 0.075], [0.042, 0.0955], [0.075, 0.104], [0.105, 0.1005], [0.123, 0.0935], [0.134, 0.0912], [0.1418, 0.092]],
    [[0.1418, 0.092], [0.1397, 0.0838], [0.1422, 0.075], [0.1495, 0.0668], [0.162, 0.0598], [0.178, 0.0557], [0.196, 0.0575], [0.208, 0.0645], [0.2148, 0.0722], [0.2153, 0.0772], [0.2122, 0.0806]],
    [[0.2122, 0.0806], [0.2185, 0.0812], [0.235, 0.0815], [0.26, 0.0835], [0.285, 0.0838], [0.31, 0.079], [0.33, 0.0665], [0.345, 0.0475], [0.3525, 0.0265], [0.3555, 0.01], [0.356, 0]],
  ];
  const out = [];
  parts.forEach((p, k) => {
    const c = new T.CatmullRomCurve3(p.map(([u, z]) => V(u, 0, z)), false, "centripetal");
    const n = [90, 60, 90][k];
    c.getSpacedPoints(n).forEach((q, i) => (k && !i) || out.push([q.x, q.z]));
  });
  out[0] = [0, 0];
  out[out.length - 1] = [L, 0];
  return out;
}

// Offset directions for the closed outline, mitred so that insets stay
// parallel (and the corners come out as sharp "bee stings").
function mitres(ring) {
  const n = ring.length;
  const edge = (a, b) => {
    const du = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(du, dz) || 1;
    return [-dz / l, du / l]; // outward
  };
  return ring.map((p, i) => {
    const n1 = edge(ring[(i - 1 + n) % n], p), n2 = edge(p, ring[(i + 1) % n]);
    const s = [n1[0] + n2[0], n1[1] + n2[1]], l = Math.hypot(s[0], s[1]) || 1;
    const m = [s[0] / l, s[1] / l], k = 1 / Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]);
    return [m[0] * k, m[1] * k];
  });
}

// An inset outline crosses itself just inside each corner (a little
// swallowtail); cut the loop off by moving its points to the crossing.
function untangle(ring, win = 24) {
  const n = ring.length;
  const cross = (p, q, r, s) => {
    const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
    if (Math.abs(d) < 1e-12) return null;
    const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
    const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
    return t > 0 && t < 1 && u > 0 && u < 1 ? [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])] : null;
  };
  for (let i = 0; i < n; i++)
    for (let k = win; k >= 2; k--) {
      const j = (i + k) % n;
      const x = cross(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n]);
      if (x) {
        for (let m = 1; m <= k; m++) ring[(i + m) % n] = x.slice();
        break;
      }
    }
  return ring;
}

// The whole ring from a half: down the +z side, back along the -z side.
const ringOf = (half) => {
  const r = half.slice();
  for (let i = half.length - 2; i >= 1; i--) r.push([half[i][0], -half[i][1]]);
  return r;
};

function makeBody() {
  const half = halfOutline();
  const OUT = ringOf(half), NRM = mitres(OUT), N = OUT.length;
  const inset = (d) => untangle(OUT.map(([u, z], i) => [u - NRM[i][0] * d, z - NRM[i][1] * d]));

  // half-widths for the arching, without the corners
  const W = table([[0, 0.0001], [0.01, 0.06], [0.04, 0.094], [0.08, 0.103], [0.12, 0.094], [0.15, 0.072], [0.178, 0.0555], [0.205, 0.063], [0.235, 0.078], [0.27, 0.0835], [0.31, 0.078], [0.34, 0.055], [0.356, 0.0001]]);
  const dist = (u, z) => {
    let m = 1;
    for (const [a, b] of OUT) m = Math.min(m, (a - u) ** 2 + (b - z) ** 2);
    return Math.sqrt(m);
  };
  // arch shape, 0..1: a long arch along the body times a full cross arch,
  // held flat at the edge
  const shape = (u, z, d = dist(u, z)) => {
    const a = Math.pow(Math.sin((Math.PI * clamp(u, 0, L)) / L), 0.55);
    const x = clamp(Math.abs(z) / Math.max(W(u), 1e-4) / 0.97, 0, 1);
    return a * Math.pow(0.5 * (1 + Math.cos(Math.PI * x)), 0.8) * smooth(0.002, 0.013, d);
  };
  // the scoop just inside the purfling
  const groove = (d) => -0.0005 * Math.exp(-(((d - 0.0075) / 0.003) ** 2));
  const topY = (u, z) => {
    const d = dist(u, z);
    return YTE + groove(d) + HT * shape(u, z, d);
  };

  // interior rings: a ring 6 mm in, made single-valued in x so it can be
  // shrunk toward the centre line without folding at the corners
  const r6 = inset(0.006);
  const h6 = r6.slice(0, half.length);
  for (let i = 1; i < h6.length; i++) {
    const u = Math.max(h6[i][0], h6[i - 1][0]);
    h6[i] = [u, Math.max(0, Math.min(h6[i][1], W(u) - 0.007))];
  }
  const M = ringOf(h6);
  // rows from the rib joint, round the edge, over the top to the centre line;
  // y is a fixed offset or null for "on the arched surface"
  const rows = [
    [inset(0.0025), 0], [inset(0.0012), 0], [inset(0.0004), 0.0005], [OUT, 0.0015], [OUT, 0.0025], [inset(0.0004), 0.0035],
    [inset(0.0012), null], [inset(0.0025), null], [inset(0.0034), null], [inset(0.0046), null], [r6, null], [M, null],
  ];
  const PURF = 8; // the strip from row 8 to row 9 is the purfling
  const K = 24;
  for (let k = 1; k <= K; k++) {
    const s = Math.cos(((Math.PI / 2) * k) / K);
    rows.push([M.map(([u, z]) => [u, z * s]), null]);
  }
  // shape and groove per vertex, shared by top and back
  const verts = rows.map(([ring, y]) =>
    ring.map(([u, z]) => {
      if (y !== null) return [u, z, y, 0];
      const d = dist(u, z);
      return [u, z, E + groove(d), shape(u, z, d)];
    })
  );
  const plate = (sign, base, H, mat, purfMat, parent) => {
    const pos = [], uv = [], a = [], b = [];
    verts.forEach((row) =>
      row.forEach(([u, z, y, s]) => {
        pos.push(u, base + sign * (y + H * s), z);
        uv.push(u / L, (z + 0.11) / 0.22);
      })
    );
    for (let j = 0; j + 1 < rows.length; j++)
      for (let i = 0; i < N; i++) {
        const p = j * N + i, q = j * N + ((i + 1) % N);
        const tri = sign > 0 ? [p, q, p + N, q, q + N, p + N] : [p, p + N, q, q, p + N, q + N];
        (j === PURF ? b : a).push(...tri);
      }
    const m = mesh(geometry(pos, a, uv), mat, parent);
    mesh(geometry(pos, b, uv), purfMat, parent);
    return m;
  };
  const ribs = (mat, parent) => {
    const ring = inset(0.0025), pos = [], uv = [], idx = [];
    let run = 0;
    ring.forEach(([u, z], i) => {
      if (i) run += Math.hypot(u - ring[i - 1][0], z - ring[i - 1][1]);
      pos.push(u, YB, z, u, YT, z);
      uv.push(run / L, 0, run / L, 0.14);
    });
    for (let i = 0; i < N; i++) {
      const p = 2 * i, q = 2 * ((i + 1) % N);
      idx.push(p, q, p + 1, q, q + 1, p + 1);
    }
    return mesh(geometry(pos, idx, uv), mat, parent);
  };
  // where the outline crosses a given z on the lower bout (for the chinrest)
  const tailEdge = (z) => {
    for (const [u, zz] of half) if (zz >= z) return u;
    return 0;
  };
  return { plate, ribs, topY, tailEdge };
}

// An f-hole on the +z side (mirror for the other): an S-shaped stem with
// round eyes at both ends and the little pointed wings, laid on the arch.
function fhole(body, side, mat, parent) {
  const e1 = [0.196, 0.0205], e2 = [0.128, 0.0505];
  const c = new T.CubicBezierCurve(new T.Vector2(...e1), new T.Vector2(e1[0] - 0.024, e1[1]), new T.Vector2(e2[0] + 0.024, e2[1]), new T.Vector2(...e2));
  const n = 48, pos = [], uv = [], idx = [];
  const lift = 0.00015;
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = c.getPoint(t), d = c.getTangent(t);
    const nx = -d.y, nz = d.x; // toward the centre line
    const w = 0.0006 + 0.002 * Math.pow(Math.sin(Math.PI * t), 0.9);
    const notch = 0.0006 * Math.exp(-(((t - 0.5) / 0.025) ** 2));
    const inner = w - notch + 0.0024 * Math.exp(-(((t - 0.86) / 0.05) ** 2));
    const outer = w - notch + 0.0022 * Math.exp(-(((t - 0.14) / 0.05) ** 2));
    for (const [k, o] of [[1, inner], [-1, outer]]) {
      const u = p.x + nx * o * k, z = side * (p.y + nz * o * k);
      pos.push(u, body.topY(u, z) + lift, z);
      uv.push(t, k);
    }
    if (i < n) idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
  }
  const g = geometry(pos, idx, uv);
  g.computeVertexNormals();
  mesh(g, mat, parent);
  for (const [[u, z], r] of [[e1, 0.0031], [e2, 0.0036]]) {
    const eye = new T.CircleGeometry(r, 24);
    eye.rotateX(-Math.PI / 2);
    const p = eye.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + u, zz = side * (p.getZ(i) + z);
      p.setXYZ(i, x, body.topY(x, zz) + lift * 1.5, zz);
    }
    eye.computeVertexNormals();
    mesh(eye, mat, parent);
  }
}

// ---------------------------------------------------------------- the neck

const BR = 0.161; // bridge
const NUT = 0.486;
const FBEND = 0.216;
const fbTop = (u) => YTE + 0.0132 + 0.125 * (0.356 - u);
const camber = (z) => (z * z) / (2 * 0.042);
const fbHW = (u) => lerp(0.021, 0.012, (u - FBEND) / (NUT - FBEND));
const pegTop = (u) => fbTop(NUT) - 0.0065 - 0.06 * (u - NUT) + 0.0105 * smooth(0.54, 0.5785, u) ** 1.5;
const pegBot = (u) => fbTop(NUT) - 0.0185 - 0.162 * (u - NUT);
const pegHW = (u) => lerp(0.0122, 0.0102, (u - NUT) / 0.0925);
const UC = 0.5785, YC = 0.03; // scroll centre

function fingerboard() {
  const secs = [];
  for (let j = 0; j <= 30; j++) {
    const u = lerp(FBEND, NUT, j / 30), hw = fbHW(u), top = fbTop(u), bot = top - camber(hw) - 0.005;
    const s = [];
    for (let i = 0; i <= 12; i++) {
      const z = hw - (2 * hw * i) / 12;
      s.push([u, top - camber(z), z]);
    }
    s.push([u, top - camber(hw), -hw], [u, bot, -hw], [u, bot, -hw], [u, bot, hw], [u, bot, hw], [u, top - camber(hw), hw]);
    secs.push(s);
  }
  return loft(secs);
}

function neck() {
  const b395 = fbTop(0.395) - 0.02;
  const secs = [];
  for (let j = 0; j <= 40; j++) {
    const u = lerp(0.34, 0.488, j / 40);
    const hw = u > 0.356 ? fbHW(u) - 0.0003 : fbHW(0.356) - 0.0003;
    const top = fbTop(u) - camber(hw) - 0.0045;
    let bot, p = 2;
    if (u >= 0.395) bot = fbTop(u) - lerp(0.02, 0.0185, (u - 0.395) / (NUT - 0.395));
    else {
      const a = Math.asin(clamp((0.395 - u) / 0.039, 0, 1));
      bot = YB - E + (b395 - (YB - E)) * Math.cos(a);
      p = lerp(2, 3.2, Math.sin(a));
    }
    const s = [[u, top, hw], [u, top, -hw], [u, top, -hw]];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (Math.PI * i) / 16, c = Math.cos(a), sn = Math.sin(a);
      s.push([u, top + (top - bot) * -Math.pow(Math.abs(sn), 2 / p), hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / p)]);
    }
    s.push([u, top, hw]);
    secs.push(s);
  }
  return loft(secs);
}

function pegbox() {
  const secs = [], wall = 0.0042, floor = 0.0045;
  for (let j = 0; j <= 30; j++) {
    const u = lerp(0.484, UC, j / 30), hw = pegHW(u), top = pegTop(u), bot = pegBot(u);
    secs.push([
      [u, top, hw], [u, top, hw], [u, bot + 0.004, hw], [u, bot + 0.001, hw - 0.002], [u, bot, hw - 0.005],
      [u, bot, -hw + 0.005], [u, bot + 0.001, -hw + 0.002], [u, bot + 0.004, -hw], [u, top, -hw], [u, top, -hw],
      [u, top, -hw + wall], [u, top, -hw + wall], [u, bot + floor, -hw + wall], [u, bot + floor, hw - wall], [u, top, hw - wall], [u, top, hw - wall],
    ]);
  }
  return loft(secs, { caps: [true, false] });
}

// The scroll: a fluted ribbon wound two and a bit turns round a log spiral,
// each inner turn standing a little proud of the one outside it, ending in
// the eye.
function scroll() {
  const r0 = 0.02, k = 0.0863, th1 = 4.6 * Math.PI, steps = 300;
  const r = (t) => r0 * Math.exp(-k * t);
  const hw = (t) => 0.0105 + 0.0088 * (t / th1);
  // across the outer face: [fraction of half-width, drop from the surface]
  const prof = [[1, 0.0014], [0.94, 0.0004], [0.82, 0], [0.68, 0.0009], [0.55, 0.0013], [0.42, 0.0009], [0.25, 0.0001], [0, 0]];
  const face = [...prof, ...prof.slice(0, -1).reverse().map(([f, d]) => [-f, d])];
  const SIDE = [0.08, 0.25, 0.45, 0.65, 0.85, 1];
  const secs = [];
  for (let j = 0; j <= steps; j++) {
    const t = (th1 * j) / steps, ro = r(t), ri = r(t + 2 * Math.PI) + 0.0002, w = hw(t);
    const c = Math.cos(Math.PI / 2 - t), s = Math.sin(Math.PI / 2 - t);
    const at = (rho, z) => [UC + rho * c, YC + rho * s, z];
    const loop = face.map(([f, d]) => at(ro - d, f * w));
    // the side faces are hollowed, and lean out toward the centre, so each
    // turn reads as its own step of the spiral
    const side = (sg) => SIDE.map((f) => at(lerp(ro - 0.0014, ri, f), sg * (w + 0.0013 * f - 0.0019 * Math.sin(Math.PI * f))));
    loop.push(...side(-1), at(ri, -w - 0.0013), at(ri, w + 0.0013), ...side(1).reverse());
    secs.push(loop);
  }
  const g = loft(secs, { uScale: 3 });
  // the blackened chamfer along each side's outer edge
  const edges = [];
  for (const sg of [1, -1]) {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= steps; j++) {
      const t = (th1 * j) / steps, ro = r(t), w = hw(t), c = Math.cos(Math.PI / 2 - t), s = Math.sin(Math.PI / 2 - t);
      for (const [rho, z] of [[ro - 0.0002, 0.945 * w], [ro - 0.0015, w + 0.00012]]) pos.push(UC + rho * c, YC + rho * s, sg * z), uv.push(j / steps, 0);
      if (j < steps) idx.push(2 * j, 2 * j + 2, 2 * j + 1, 2 * j + 1, 2 * j + 2, 2 * j + 3);
    }
    edges.push(geometry(pos, idx, uv));
  }
  const L2 = hw(th1) + 0.0016, R = r(th1) + 0.0004;
  const eye = new T.LatheGeometry([[0.0001, -L2 - 0.0012], [0.003, -L2 - 0.0008], [R - 0.0008, -L2 + 0.0003], [R, -L2 + 0.0015], [R, L2 - 0.0015], [R - 0.0008, L2 - 0.0003], [0.003, L2 + 0.0008], [0.0001, L2 + 0.0012]].map(([a, b]) => new T.Vector2(a, b)), 28);
  eye.rotateX(Math.PI / 2);
  eye.translate(UC, YC, 0);
  return [g, eye, edges];
}

function bridge(body, mat, parent) {
  const y0 = body.topY(BR, 0);
  const foot = (z) => body.topY(BR, z) - y0;
  const top = (z) => 0.0295 - camber(z);
  const pts = [
    [-0.0205, foot(-0.0205)], [-0.0105, foot(-0.0105)], [-0.0095, 0.004], [-0.006, 0.0065], [0, 0.0072], [0.006, 0.0065], [0.0095, 0.004],
    [0.0105, foot(0.0105)], [0.0205, foot(0.0205)], [0.0205, 0.002], [0.0195, 0.007], [0.0175, 0.0105], [0.0128, 0.0132], [0.0122, 0.0148],
    [0.0145, 0.0156], [0.0172, 0.0166], [0.0186, 0.0198], [0.0172, top(0.0172)],
  ];
  const outline = [...pts];
  for (let i = 0; i <= 10; i++) {
    const z = 0.0172 - (0.0344 * i) / 10;
    if (i && i < 10) outline.push([z, top(z)]);
  }
  for (let i = 17; i >= 9; i--) outline.push([-pts[i][0], pts[i][1]]);
  const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
  const heart = new T.Path();
  heart.moveTo(0, 0.0138);
  heart.splineThru([[0.0028, 0.0158], [0.0044, 0.0186], [0.0036, 0.0212], [0.0016, 0.0214], [0, 0.0198]].map(([x, y]) => new T.Vector2(x, y)));
  heart.splineThru([[-0.0016, 0.0214], [-0.0036, 0.0212], [-0.0044, 0.0186], [-0.0028, 0.0158], [0, 0.0138]].map(([x, y]) => new T.Vector2(x, y)));
  shape.holes.push(heart);
  const g = new T.ExtrudeGeometry(shape, { depth: 0.0026, bevelEnabled: true, bevelThickness: 0.0003, bevelSize: 0.0003, bevelSegments: 2, curveSegments: 16 });
  g.rotateY(Math.PI / 2);
  mesh(g, mat, parent, V(BR - 0.0013, y0, 0));
  return y0 + 0.0295;
}

function tailpiece() {
  const bot = (u) => lerp(0.0595, 0.07, (u - 0.01) / 0.102);
  const top = (u) => bot(u) + lerp(0.005, 0.0065, (u - 0.01) / 0.1) + 0.0016 * Math.exp(-(((u - 0.1055) / 0.0025) ** 2));
  const hwT = (u) => (u <= 0.1 ? lerp(0.0085, 0.0195, (u - 0.01) / 0.09) : 0.0195 * Math.sqrt(Math.max(0, 1 - ((u - 0.1) / 0.012) ** 2)));
  const secs = [];
  for (let j = 0; j <= 50; j++) {
    const u = lerp(0.01, 0.112, j / 50), hw = Math.max(hwT(u), 0.0004), b = bot(u), t = top(u);
    const s = [];
    for (let i = 0; i <= 10; i++) {
      const z = hw - (2 * hw * i) / 10;
      s.push([u, t + 0.0015 * (1 - (z / hw) ** 2) - 0.0008, z]);
    }
    s.push([u, b + 0.001, -hw], [u, b, -hw * 0.85], [u, b, hw * 0.85], [u, b + 0.001, hw]);
    secs.push(s);
  }
  return { geo: loft(secs), top: (u) => top(u) + 0.0007 };
}

function peg(parent, ebony, u, side, spin) {
  const hw = pegHW(u), y = (pegTop(u) + pegBot(u)) / 2 + 0.001;
  const g = new T.Group();
  g.position.set(u, y, 0);
  g.rotation.set((side * Math.PI) / 2, spin, 0, "XYZ");
  parent.add(g);
  // along +y: the shaft through both cheeks, the collar, the head
  mesh(new T.CylinderGeometry(0.0034, 0.0027, 2 * hw + 0.004, 14), ebony, g, V(0, 0.0005, 0));
  mesh(new T.CylinderGeometry(0.0048, 0.0048, 0.0026, 20), ebony, g, V(0, hw + 0.0013, 0));
  const head = new T.LatheGeometry([[0.0001, 0], [0.0035, 0], [0.0038, 0.003], [0.0075, 0.008], [0.0105, 0.013], [0.0108, 0.017], [0.009, 0.021], [0.005, 0.0235], [0.0001, 0.024]].map(([a, b]) => new T.Vector2(a, b)), 28);
  head.scale(1, 1, 0.38);
  mesh(head, ebony, g, V(0, hw + 0.0026, 0));
}

function chinrest(body, ebony, nickel, parent) {
  const cup = new T.LatheGeometry([[0.0001, 0], [0.018, 0.0005], [0.026, 0.003], [0.0292, 0.0075], [0.0288, 0.0112], [0.0262, 0.0128], [0.0222, 0.0112], [0.012, 0.0088], [0.0001, 0.008]].map(([a, b]) => new T.Vector2(a, b)), 48);
  cup.scale(0.95, 1, 1.28);
  mesh(cup, ebony, parent, V(0.016, YTE + 0.0075, -0.044));
  for (const z of [-0.03, -0.058]) {
    const u = body.tailEdge(-z);
    mesh(new RoundedBoxGeometry(0.011, 0.009, 0.008, 2, 0.002), ebony, parent, V(u + 0.006, YTE + 0.0045, z));
    mesh(new T.CylinderGeometry(0.0026, 0.0026, 0.026, 16), nickel, parent, V(u - 0.0012, YB + 0.014, z));
  }
}

function makeViolin() {
  const inst = new T.Group();
  const spruce = spruceTexture();
  const flame = mapleTexture("#9a4416", "#d98a42", "#4a1606", 5);
  const neckWood = mapleTexture("#c4875a", "#e9b98a", "#7a4a26", 8);
  const top = physical(0xffffff, 0.3, { map: spruce, clearcoat: 1, clearcoatRoughness: 0.07, side: T.DoubleSide });
  const back = physical(0xffffff, 0.3, { map: flame, clearcoat: 1, clearcoatRoughness: 0.09, side: T.DoubleSide });
  const neckMat = physical(0xffffff, 0.42, { map: neckWood, clearcoat: 0.3, clearcoatRoughness: 0.3, side: T.DoubleSide });
  const ebony = physical(0x0e0c0b, 0.28, { clearcoat: 0.5, clearcoatRoughness: 0.2, side: T.DoubleSide });
  const purf = physical(0x150a05, 0.35, { clearcoat: 1, clearcoatRoughness: 0.07, side: T.DoubleSide });
  const hole = physical(0x000000, 1, { side: T.DoubleSide });
  const maple = physical(0xdcbc8e, 0.55, { side: T.DoubleSide });
  const steel = physical(0xd4d4d6, 0.22, { metalness: 1 });
  const nickel = physical(0xbdbdbf, 0.25, { metalness: 1 });
  const gut = physical(0x1c1916, 0.6);

  const body = makeBody();
  const topPlate = body.plate(1, YT, HT, top, purf, inst);
  const backPlate = body.plate(-1, YB, HB, back, purf, inst);
  body.ribs(back, inst);
  for (const side of [1, -1]) fhole(body, side, hole, inst);

  mesh(fingerboard(), ebony, inst);
  mesh(neck(), neckMat, inst);
  mesh(pegbox(), back, inst);
  const [scr, eye, edges] = scroll();
  const chamfer = physical(0x1a0c05, 0.45, { clearcoat: 1, clearcoatRoughness: 0.1, side: T.DoubleSide });
  for (const e of edges) mesh(e, chamfer, inst);
  const head = [mesh(scr, back, inst), mesh(eye, back, inst)];
  mesh(new RoundedBoxGeometry(0.005, 0.0085, 2 * fbHW(NUT) - 0.0004, 2, 0.0012), ebony, inst, V(NUT + 0.0028, fbTop(NUT) - 0.0035, 0));
  const pegs = [[0.497, -1, 0.3], [0.512, 1, 1.1], [0.528, -1, 2.2], [0.544, 1, 0.7]];
  for (const [u, side, spin] of pegs) peg(inst, ebony, u, side, spin);

  // bridge, tailpiece, saddle, end button, chinrest
  const bTop = bridge(body, maple, inst);
  const tp = tailpiece();
  mesh(tp.geo, ebony, inst);
  mesh(new RoundedBoxGeometry(0.007, 0.0075, 0.024, 2, 0.0015), ebony, inst, V(0.0025, 0.0532, 0));
  const button = new T.LatheGeometry([[0.0001, 0], [0.004, 0], [0.0042, 0.002], [0.0035, 0.004], [0.0048, 0.0065], [0.0045, 0.0095], [0.0025, 0.0115], [0.0001, 0.012]].map(([a, b]) => new T.Vector2(a, b)), 24);
  button.rotateZ(Math.PI / 2);
  mesh(button, ebony, inst, V(0.003, (YB + YT) / 2, 0));
  rod(V(0.012, 0.0605, 0), V(0.0035, 0.0581, 0), 0.0011, gut, inst, 8);
  rod(V(0.0035, 0.0581, 0), V(-0.006, (YB + YT) / 2 + 0.002, 0), 0.0011, gut, inst, 8);
  chinrest(body, ebony, nickel, inst);
  // a fine tuner on the E string
  const tE = tp.top(0.097);
  mesh(new RoundedBoxGeometry(0.014, 0.0035, 0.0055, 1, 0.001), nickel, inst, V(0.096, tE + 0.0017, 0.0105));
  mesh(new T.CylinderGeometry(0.0012, 0.0012, 0.007, 10), nickel, inst, V(0.091, tE + 0.004, 0.0105));
  mesh(new T.CylinderGeometry(0.003, 0.003, 0.002, 20), nickel, inst, V(0.091, tE + 0.0078, 0.0105));

  // strings: G D A E, from the tailpiece over the bridge and nut to the pegs
  // (seen from above with the scroll away from you, G is on the left: -z)
  const zB = [-0.017, -0.0057, 0.0057, 0.017], zN = [-0.0083, -0.0028, 0.0028, 0.0083], zT = [-0.0105, -0.0035, 0.0035, 0.0105];
  const rad = [0.00042, 0.00038, 0.00033, 0.00016];
  const pegOf = [0, 2, 3, 1];
  for (let i = 0; i < 4; i++) {
    const r = rad[i];
    const a = i === 3 ? V(0.1, tE + 0.003, zT[i]) : V(0.104, tp.top(0.104) + r, zT[i]);
    const b = V(BR, bTop - camber(zB[i]) + r, zB[i]);
    const c = V(NUT, fbTop(NUT) - camber(zN[i]) + 0.0008 + r, zN[i]);
    const [pu] = pegs[pegOf[i]];
    const d = V(pu, (pegTop(pu) + pegBot(pu)) / 2 + 0.004, zN[i] * 0.8);
    rod(a, b, r, steel, inst, 6);
    rod(b, c, r, steel, inst, 6);
    rod(c, d, r, steel, inst, 6);
  }
  return { inst, contact: { back: backPlate, head } };
}

// Tip the violin about z so it rests on both its back and its scroll, then
// set its lowest point on y = 0.
function rest(inst, contact) {
  const pts = (meshes) => {
    const out = [];
    for (const m of meshes) {
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) out.push([p.getX(i) + m.position.x, p.getY(i) + m.position.y]);
    }
    return out;
  };
  const backPts = pts([contact.back]), headPts = pts(contact.head);
  const low = (ps, a) => Math.min(...ps.map(([x, y]) => x * Math.sin(a) + y * Math.cos(a)));
  let best = 0, err = Infinity;
  for (let a = -0.08; a <= 0.02; a += 0.0005) {
    const e = Math.abs(low(backPts, a) - low(headPts, a));
    if (e < err) (err = e), (best = a);
  }
  const wrap = new T.Group();
  wrap.add(inst);
  inst.rotation.z = best;
  inst.position.y = -Math.min(low(backPts, best), low(headPts, best));
  return wrap;
}

// ---------------------------------------------------------------- the bow

function makeBow() {
  const g = new T.Group();
  const pern = physical(0x55220f, 0.32, { clearcoat: 0.7, clearcoatRoughness: 0.15 });
  const ebony = physical(0x0e0c0b, 0.28, { clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const silver = physical(0xdcdcdc, 0.2, { metalness: 1 });
  const leather = physical(0x2a1a12, 0.8);
  const hairTex = canvasTexture(1024, 64, (c, w, h) => {
    const r = rng(17);
    c.fillStyle = "#e6dfcf";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      c.globalAlpha = 0.1 + r() * 0.25;
      c.fillStyle = r() < 0.5 ? "#fffaf0" : "#a89f8c";
      c.fillRect(0, r() * h, w, 0.6 + r());
    }
  });
  const hairMat = physical(0xffffff, 0.6, { map: hairTex, sheen: 0.4, sheenRoughness: 0.4 });
  const ivory = physical(0xf0e8d8, 0.4);
  const pearl = physical(0xf2eee8, 0.15, { clearcoat: 1 });

  // s along the bow from the button end; the stick's distance from the hair,
  // its radius, and how high its centre sits (resting at frog, middle, head)
  const q = table([[0, 0.0195], [0.07, 0.0193], [0.2, 0.0156], [0.35, 0.0121], [0.45, 0.011], [0.55, 0.0119], [0.64, 0.0143], [0.7, 0.017], [0.728, 0.0185], [0.74, 0.019]]);
  const rad = (s) => (s < 0.13 ? 0.0043 : lerp(0.0043, 0.00275, Math.pow(clamp((s - 0.13) / 0.6, 0, 1), 0.9)));
  const yRaw = table([[0, 0.0065], [0.07, 0.0065], [0.25, 0.0045], [0.5, 0.0037], [0.7, 0.0035], [0.75, 0.0035]]);
  const yc = (s) => Math.max(yRaw(s), rad(s) + 0.0001);
  const axis = (s) => V(s, yc(s), q(s));

  // the stick: octagonal near the frog, round from about a third along
  const secs = [], segs = 24;
  for (let s = 0.012; s <= 0.7335; s += 0.004) {
    const p = axis(s), t = axis(s + 0.001).sub(axis(s - 0.001)).normalize();
    const n1 = new T.Vector3().crossVectors(t, V(0, 1, 0)).normalize(), n2 = new T.Vector3().crossVectors(n1, t);
    const f = 1 - smooth(0.28, 0.36, s), r = rad(s), loop = [];
    for (let i = 0; i < segs; i++) {
      const a = (2 * Math.PI * i) / segs + Math.PI / 8;
      const oct = (Math.cos(Math.PI / 8) / Math.cos(((a % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4) - Math.PI / 8)) * 1.03;
      const rr = r * lerp(1, oct, f);
      const v = p.clone().addScaledVector(n1, Math.cos(a) * rr).addScaledVector(n2, Math.sin(a) * rr);
      loop.push([v.x, v.y, v.z]);
    }
    secs.push(loop);
  }
  mesh(loft(secs), pern, g);

  // flat pieces drawn in the (s, q) plane and given thickness in y
  const slab = (pts, depth, bevel, mat, yMid) => {
    const shape = new T.Shape(new T.SplineCurve(pts.map(([a, b]) => new T.Vector2(a, b))).getPoints(pts.length * 8));
    const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, yMid + depth / 2, 0);
    return mesh(geo, mat, g);
  };
  // the head, with its ivory face
  const yH = yc(0.74);
  slab([[0.714, 0.0205], [0.73, 0.0218], [0.742, 0.0226], [0.7485, 0.0216], [0.7495, 0.0175], [0.748, 0.011], [0.7455, 0.004], [0.7435, -0.0012], [0.742, -0.0025], [0.737, -0.0025], [0.733, 0.002], [0.727, 0.009], [0.72, 0.0137], [0.714, 0.0158], [0.714, 0.0205]], 0.0056, 0.0006, ebony, yH);
  slab([[0.7485, 0.0216], [0.7508, 0.0221], [0.7522, 0.0175], [0.7506, 0.011], [0.748, 0.004], [0.7458, -0.0012], [0.7442, -0.0028], [0.7425, -0.0024], [0.7442, -0.0012], [0.7462, 0.004], [0.7487, 0.011], [0.7502, 0.0175], [0.7485, 0.0216]], 0.0058, 0.0006, ivory, yH);
  // the frog: ebony, a pearl eye on each side, a silver ferrule
  const yF = yc(0.04);
  slab([[0.0235, 0.0165], [0.045, 0.0165], [0.0685, 0.0165], [0.0685, 0.006], [0.0685, -0.0022], [0.055, -0.0022], [0.043, -0.0022], [0.034, 0.0002], [0.0275, 0.0055], [0.0238, 0.0115], [0.0235, 0.0165]], 0.0114, 0.0008, ebony, yF);
  mesh(new T.CylinderGeometry(0.0022, 0.0022, 0.0134, 20), pearl, g, V(0.047, yF, 0.0075));
  mesh(new RoundedBoxGeometry(0.0062, 0.0136, 0.0082, 2, 0.0015), silver, g, V(0.0657, yF, 0.0015));
  // the button: ebony between silver rings
  const btn = new T.LatheGeometry([[0.0001, 0.003], [0.0045, 0.003], [0.0045, 0.019], [0.0001, 0.019]].map(([a, b]) => new T.Vector2(a, b)), 24);
  btn.rotateZ(-Math.PI / 2);
  const b0 = axis(0);
  mesh(btn, ebony, g, b0);
  for (const s of [0.0015, 0.0205]) mesh(new T.CylinderGeometry(0.0047, 0.0047, 0.003, 24), silver, g, V(s, b0.y, b0.z), [0, 0, Math.PI / 2]);
  // thumb leather and silver winding on the stick
  rod(axis(0.069), axis(0.089), rad(0.08) + 0.0007, leather, g, 18);
  rod(axis(0.089), axis(0.15), rad(0.12) + 0.0004, silver, g, 18);
  // the hair: a flat ribbon on edge, from the ferrule to the head
  const h0 = 0.0062, h1 = 0.0041, len = 0.7385 - 0.068;
  const hair = mesh(new T.BoxGeometry(len, 0.0082, 0.0007), hairMat, g, V((0.0685 + 0.7385) / 2, (h0 + h1) / 2, 0.0004));
  hair.rotation.z = Math.atan2(h1 - h0, len);
  return g;
}

// ---------------------------------------------------------------- placing

export async function violin(scene) {
  const { inst, contact } = makeViolin();
  const v = rest(inst, contact);
  // along the desk's front edge, in front of the keyboard: its body in the
  // lamp's pool, its scroll toward the laptop
  v.position.set(-0.2, TOP, 0.27);
  v.rotation.y = 0.02;
  v.userData.object = "violin"; // for the homepage's object map
  scene.add(v);

  const b = makeBow();
  // in the gap between the keyboard and the monitor's foot, parallel to
  // the keyboard, its tip passing behind the laptop
  b.position.set(0.045, TOP, -0.078);
  b.rotation.y = 0.035;
  // its far half lies on the laptop's charging cable (cables.js), which
  // holds the tip a few millimeters off the desk
  b.rotation.z = 0.012;
  scene.add(b);
  return { fiddle: v, bow: b }; // the homepage lifts both (desk.js)
}
