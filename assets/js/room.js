// The room, built from splats: a study at night, cut away like a dollhouse,
// on the top floor of a building whose neighbors stay dark until the tail.
// World units are meters, y up; the room's floor spans x, z in [-2.5, 2.5].
// Light is baked per splat: night ambient and moonlight into the base color,
// the desk lamp into a separate term the renderer can switch on.

import { SplatSet, KIND } from "./splat.js";

// ---------------------------------------------------------------- math

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(7);
const R = (a = 0, b = 1) => a + (b - a) * rnd();

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hex = (h, k = 1) => {
  const n = parseInt(h.slice(1), 16);
  // sRGB hex to linear, so colors can be picked by eye.
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.pow(c / 255, 2.2) * k);
};

function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(p, f = 1) {
  const x = p[0] * f, y = p[1] * f, z = p[2] * f;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = x - xi, v = y - yi, w = z - zi;
  const s = (t) => t * t * (3 - 2 * t);
  const su = s(u), sv = s(v), sw = s(w);
  let acc = 0;
  for (let dz = 0; dz < 2; dz++)
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const wgt = (dx ? su : 1 - su) * (dy ? sv : 1 - sv) * (dz ? sw : 1 - sw);
        acc += wgt * hash3(xi + dx, yi + dy, zi + dz);
      }
  return acc;
}

const fbm = (p, f) => 0.55 * noise(p, f) + 0.3 * noise(p, f * 2.3) + 0.15 * noise(p, f * 5.1);

// A frame for a disc lying across normal n.
function frameFor(n) {
  const helper = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(helper, n));
  const v = cross(n, u);
  return [u, v, n];
}

// ---------------------------------------------------------------- builder

class Builder {
  constructor(density) {
    this.set = new SplatSet();
    this.d = density; // splats per square meter on ordinary surfaces
    this.occluders = []; // boxes that cast lamp shadows
  }

  splat(p, n, sigma, color, opacity = 1, opts = {}) {
    const frame = opts.frame || frameFor(n);
    const thin = opts.thin ?? 0.18;
    const s = opts.sigma3 || [sigma, sigma, sigma * thin];
    return this.set.add(p, frame, s, color, opacity, { ...opts, wrap: opts.wrap ?? 0 });
  }

  // Stratified samples over the parallelogram origin + s*U + t*V.
  quad(origin, U, V, color, opts = {}) {
    const lu = len(U), lv = len(V);
    const density = (opts.density ?? 1) * this.d;
    const nu = Math.max(1, Math.round(lu * Math.sqrt(density)));
    const nv = Math.max(1, Math.round(lv * Math.sqrt(density)));
    const n = opts.normal || norm(cross(U, V));
    const uh = mul(U, 1 / lu), vh = mul(V, 1 / lv);
    const su = (lu / nu) * 0.62, sv = (lv / nv) * 0.62;
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const s = (i + R(0.1, 0.9)) / nu, t = (j + R(0.1, 0.9)) / nv;
        const p = add(origin, add(mul(U, s), mul(V, t)));
        if (opts.keep && !opts.keep(s, t, p)) continue;
        const c = typeof color === "function" ? color(s, t, p) : color;
        if (!c) continue;
        this.set.add(p, [uh, vh, n], [su, sv, Math.min(su, sv) * 0.2], c, opts.opacity ?? 1, { kind: opts.kind, reach: opts.reach, rank: opts.rank?.(p) });
      }
  }

  box(min, max, color, opts = {}) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const skip = opts.skip || "";
    const c = (face) => (typeof color === "function" ? (s, t, p) => color(p, face) : color);
    if (!skip.includes("top")) this.quad([x0, y1, z0], [0, 0, dz], [dx, 0, 0], c("top"), { ...opts, normal: [0, 1, 0] });
    if (!skip.includes("bottom")) this.quad([x0, y0, z0], [dx, 0, 0], [0, 0, dz], c("bottom"), { ...opts, normal: [0, -1, 0] });
    if (!skip.includes("+x")) this.quad([x1, y0, z0], [0, dy, 0], [0, 0, dz], c("+x"), { ...opts, normal: [1, 0, 0] });
    if (!skip.includes("-x")) this.quad([x0, y0, z0], [0, 0, dz], [0, dy, 0], c("-x"), { ...opts, normal: [-1, 0, 0] });
    if (!skip.includes("+z")) this.quad([x0, y0, z1], [dx, 0, 0], [0, dy, 0], c("+z"), { ...opts, normal: [0, 0, 1] });
    if (!skip.includes("-z")) this.quad([x0, y0, z0], [0, dy, 0], [dx, 0, 0], c("-z"), { ...opts, normal: [0, 0, -1] });
    if (opts.shadow !== false) this.occluders.push({ min, max });
  }

  // Upright cylinder; base center c.
  cylinder(c, r, h, color, opts = {}) {
    const density = (opts.density ?? 1) * this.d;
    const side = Math.max(6, Math.round(2 * Math.PI * r * h * density));
    const sig = Math.sqrt((2 * Math.PI * r * h) / side) * 0.62;
    for (let i = 0; i < side; i++) {
      const a = R(0, Math.PI * 2), y = R(0, h);
      const n = [Math.cos(a), 0, Math.sin(a)];
      const p = [c[0] + n[0] * r, c[1] + y, c[2] + n[2] * r];
      const col = typeof color === "function" ? color(p, "side", y / h) : color;
      this.splat(p, n, sig, col, 1, { kind: opts.kind, frame: [[0, 1, 0], cross(n, [0, 1, 0]), n] });
    }
    if (opts.cap !== false) this.disc([c[0], c[1] + h, c[2]], r, [0, 1, 0], opts.capColor || color, opts);
    if (opts.shadow) this.occluders.push({ min: [c[0] - r, c[1], c[2] - r], max: [c[0] + r, c[1] + h, c[2] + r] });
  }

  disc(c, r, n, color, opts = {}) {
    const density = (opts.density ?? 1) * this.d;
    const count = Math.max(3, Math.round(Math.PI * r * r * density));
    const sig = Math.sqrt((Math.PI * r * r) / count) * 0.62;
    const [u, v] = frameFor(n);
    for (let i = 0; i < count; i++) {
      const rr = r * Math.sqrt(rnd()), a = R(0, Math.PI * 2);
      const p = add(c, add(mul(u, Math.cos(a) * rr), mul(v, Math.sin(a) * rr)));
      const col = typeof color === "function" ? color(p, "cap", rr / r) : color;
      this.splat(p, n, sig, col, 1, { kind: opts.kind });
    }
  }

  // A cloud of round splats inside an ellipsoid: leaves, blossoms, glow.
  blob(c, radii, count, color, opts = {}) {
    for (let i = 0; i < count; i++) {
      let q;
      do q = [R(-1, 1), R(-1, 1), R(-1, 1)];
      while (dot(q, q) > 1);
      const p = [c[0] + q[0] * radii[0], c[1] + q[1] * radii[1], c[2] + q[2] * radii[2]];
      const n = norm(q);
      const col = typeof color === "function" ? color(p, n) : color;
      const s = opts.size ?? 0.03;
      this.splat(p, n, s, col, opts.opacity ?? 0.95, { kind: opts.kind ?? KIND.leaf, thin: opts.thin ?? 0.35, wrap: 0.6, reach: opts.reach });
    }
  }

  // Thin line of splats from a to b, lying on a surface with normal n.
  stroke(a, b, n, width, color, opts = {}) {
    const d = sub(b, a);
    const l = len(d);
    const steps = Math.max(1, Math.ceil(l / (width * 1.2)));
    const t = norm(d);
    const frame = [t, cross(n, t), n];
    for (let i = 0; i <= steps; i++) {
      const p = add(a, mul(d, i / steps));
      this.set.add(p, frame, [width * 0.9, width * 0.5, width * 0.2], color, opts.opacity ?? 0.95, { kind: opts.kind ?? KIND.surface, rank: opts.rank });
    }
  }
}

// ---------------------------------------------------------------- lighting

const LAMP = [-0.62, 1.66, -1.98];
const LAMP_DIR = norm([0.25, -1, 0.35]);
const LAMP_COLOR = hex("#ffb36b", 5.2);
const SCREEN = [0.42, 1.22, -1.92];
const SCREEN_COLOR = hex("#8fb4ff", 0.55);
const MOON_DIR = norm([0.3, 0.42, -1]); // toward the moon, out the window
const MOON_COLOR = hex("#9fb6ff", 1.6);
const AMBIENT = hex("#3a4a70", 1.15);
const WIN = { x0: -0.7, x1: 1.1, y0: 1.3, y1: 2.55, z: -2.5 };

function rayBox(o, d, maxT, b) {
  let t0 = 1e-3, t1 = maxT;
  for (let k = 0; k < 3; k++) {
    const inv = 1 / d[k];
    let ta = (b.min[k] - o[k]) * inv, tb = (b.max[k] - o[k]) * inv;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t1 < t0) return false;
  }
  return true;
}

function occluded(o, d, maxT, occ) {
  for (const b of occ) if (rayBox(o, d, maxT, b)) return true;
  return false;
}

function bake(b) {
  const { set, occluders } = b;
  for (let i = 0; i < set.count; i++) {
    const kind = set.cov[i * 8 + 6];
    if (kind === KIND.glow || kind === KIND.mote || kind === KIND.beyond) continue;
    const p = set.pos.slice(i * 4, i * 4 + 3);
    const n = set.normal.slice(i * 4, i * 4 + 3);
    const wrap = set.normal[i * 4 + 3];
    const alb = set.col.slice(i * 4, i * 4 + 3);
    if (set.lit[i * 4 + 3] < 0) continue; // emissive: keep as is
    const o = add(p, mul(n, 0.012));

    // Ambient, darker in corners and under things.
    let ao = 1;
    if (Math.abs(n[0]) < 0.9) ao *= 0.55 + 0.45 * smooth(0, 0.7, p[0] + 2.5);
    if (Math.abs(n[2]) < 0.9) ao *= 0.55 + 0.45 * smooth(0, 0.7, p[2] + 2.5);
    if (Math.abs(n[1]) < 0.9 && p[1] < 3.2) ao *= 0.6 + 0.4 * smooth(0, 0.5, p[1]);
    if (occluded(o, [0, 1, 0], 4, occluders)) ao *= 0.45;
    const sky = 0.55 + 0.45 * (wrap ? 0.7 : n[1] * 0.5 + 0.5);
    let base = mul(AMBIENT, ao * sky);

    // Moonlight, only where the window lets it in.
    const ndm = wrap ? wrap + (1 - wrap) * Math.max(dot(n, MOON_DIR), 0) : Math.max(dot(n, MOON_DIR), 0);
    if (ndm > 0 && p[2] > WIN.z) {
      const t = (WIN.z - p[2]) / MOON_DIR[2];
      const h = add(p, mul(MOON_DIR, t));
      const soft = smooth(WIN.x0, WIN.x0 + 0.05, h[0]) * smooth(WIN.x1, WIN.x1 - 0.05, h[0]) * smooth(WIN.y0, WIN.y0 + 0.05, h[1]) * smooth(WIN.y1, WIN.y1 - 0.05, h[1]);
      // the cross of the window frame
      const bar = Math.abs(h[0] - (WIN.x0 + WIN.x1) / 2) < 0.03 || Math.abs(h[1] - 1.95) < 0.03 ? 0.15 : 1;
      if (soft > 0 && !occluded(o, MOON_DIR, t, occluders)) base = add(base, mul(MOON_COLOR, ndm * soft * bar));
    }

    // The laptop screen, a weak cool light.
    {
      const L = sub(SCREEN, p);
      const dist = len(L);
      const l = mul(L, 1 / dist);
      const nd = wrap ? 0.6 : Math.max(dot(n, l), 0);
      base = add(base, mul(SCREEN_COLOR, (nd * Math.max(dot(mul(l, -1), norm([0.05, 0.1, 1])), 0)) / (1 + dist * dist * 6)));
    }

    // The lamp.
    let lamp = [0, 0, 0];
    {
      const L = sub(LAMP, p);
      const dist = len(L);
      const l = mul(L, 1 / dist);
      const nd = wrap ? wrap + (1 - wrap) * Math.max(dot(n, l), 0) : Math.max(dot(n, l), 0);
      if (nd > 0) {
        const cone = 0.12 + 0.88 * smooth(0.35, 0.8, dot(mul(l, -1), LAMP_DIR));
        const vis = occluded(o, l, dist - 0.08, occluders) ? 0.06 : 1;
        lamp = mul(LAMP_COLOR, (nd * cone * vis) / (1 + dist * dist * 1.6));
      }
    }

    set.setColor(i, [alb[0] * base[0], alb[1] * base[1], alb[2] * base[2]]);
    set.setLit(i, [alb[0] * lamp[0], alb[1] * lamp[1], alb[2] * lamp[2]]);
  }
}

// ---------------------------------------------------------------- the room

const C = {
  plaster: hex("#b3a690"),
  plasterDark: hex("#8f8470"),
  skirting: hex("#5b4636"),
  floor: hex("#8a5a36"),
  floorDark: hex("#5e3a22"),
  wood: hex("#6b4128"),
  woodDark: hex("#3e2516"),
  slab: hex("#7c7f86"),
  rug: hex("#7d2a22"),
  rugPattern: hex("#c49a5a"),
  paper: hex("#efe7d6"),
  ink: hex("#2a2622"),
  varnish: hex("#b5521a"),
  varnishDark: hex("#5a2208"),
  ebony: hex("#151210"),
  velvet: hex("#6e1420"),
  caseShell: hex("#1c1d22"),
  terracotta: hex("#a4553a"),
  leaf: hex("#3f7a3a"),
  leafDark: hex("#1f4a24"),
  metal: hex("#2b2d31"),
  brass: hex("#b08a48"),
};

function floorAndWalls(b) {
  // Floor slab and planks.
  b.box([-2.5, -0.3, -2.5], [2.5, 0, 2.5], (p, face) => {
    if (face !== "top") return mix(C.slab, [0, 0, 0], 0.2 * noise(p, 6));
    const plank = Math.floor((p[0] + 2.5) / 0.32);
    const seam = (p[0] + 2.5) % 0.32 < 0.018 ? 0.55 : 1;
    const endSeam = (p[2] + 2.5 + hash3(plank, 1, 1) * 2) % 1.6 < 0.015 ? 0.6 : 1;
    const tone = hash3(plank, 3, 7);
    const grain = 0.85 + 0.3 * noise([p[0] * 8, 0, p[2] * 0.7], 4);
    return mul(mix(C.floorDark, C.floor, 0.4 + 0.6 * tone), seam * endSeam * grain);
  }, { shadow: false });

  const wallColor = (p) => {
    const y = p[1];
    if (y < 0.14) return C.skirting;
    const tone = mix(C.plasterDark, C.plaster, 0.75 + 0.25 * fbm(p, 2.5));
    return tone;
  };
  const H = 3.2;
  // Back wall (z = -2.5) with the window cut out.
  const keepWin = (s, t, p) => !(p[0] > WIN.x0 && p[0] < WIN.x1 && p[1] > WIN.y0 && p[1] < WIN.y1);
  b.quad([-2.5, 0, -2.5], [5, 0, 0], [0, H, 0], (s, t, p) => wallColor(p), { normal: [0, 0, 1], keep: keepWin });
  b.quad([-2.75, H, -2.75], [5.25, 0, 0], [0, 0, 0.25], hex("#8d8a84"), { normal: [0, 1, 0] });
  b.quad([2.5, -0.3, -2.75], [0, H + 0.3, 0], [0, 0, 0.25], hex("#8d8a84"), { normal: [1, 0, 0] });
  // Left wall (x = -2.5).
  b.quad([-2.5, 0, 2.5], [0, 0, -5], [0, H, 0], (s, t, p) => wallColor(p), { normal: [1, 0, 0] });
  b.quad([-2.75, H, -2.5], [0, 0, 5], [0.25, 0, 0], hex("#8d8a84"), { normal: [0, 1, 0] });
  b.quad([-2.75, -0.3, 2.5], [0.25, 0, 0], [0, H + 0.3, 0], hex("#8d8a84"), { normal: [0, 0, 1] });
  b.occluders.push({ min: [-2.75, 0, -2.75], max: [2.5, WIN.y0, -2.5] });
  b.occluders.push({ min: [-2.75, WIN.y1, -2.75], max: [2.5, H, -2.5] });
  b.occluders.push({ min: [-2.75, 0, -2.75], max: [WIN.x0, H, -2.5] });
  b.occluders.push({ min: [WIN.x1, 0, -2.75], max: [2.5, H, -2.5] });

  // Window reveals, sill, frame cross.
  const rev = hex("#b8b0a2");
  b.quad([WIN.x0, WIN.y0, -2.75], [0, WIN.y1 - WIN.y0, 0], [0, 0, 0.25], rev, { normal: [1, 0, 0] });
  b.quad([WIN.x1, WIN.y0, -2.5], [0, WIN.y1 - WIN.y0, 0], [0, 0, -0.25], rev, { normal: [-1, 0, 0] });
  b.quad([WIN.x0, WIN.y1, -2.75], [WIN.x1 - WIN.x0, 0, 0], [0, 0, 0.25], rev, { normal: [0, -1, 0] });
  b.box([WIN.x0 - 0.06, WIN.y0 - 0.05, -2.62], [WIN.x1 + 0.06, WIN.y0, -2.36], C.wood);
  const fr = hex("#e8e2d6");
  const midX = (WIN.x0 + WIN.x1) / 2;
  b.box([midX - 0.025, WIN.y0, -2.64], [midX + 0.025, WIN.y1, -2.6], fr, { shadow: false });
  b.box([WIN.x0, 1.93, -2.64], [WIN.x1, 1.97, -2.6], fr, { shadow: false });
  for (const x of [WIN.x0 + 0.02, WIN.x1 - 0.02]) b.box([x - 0.02, WIN.y0, -2.64], [x + 0.02, WIN.y1, -2.6], fr, { shadow: false });
}

// What the window shows: sky, a moon, a skyline with lit windows. Painted on
// a plane just behind the wall, so only the window reveals it.
function windowView(b) {
  const z = -2.9;
  const x0 = WIN.x0 - 0.9, x1 = WIN.x1 + 0.9, y0 = WIN.y0 - 0.6, y1 = WIN.y1 + 0.6;
  const skyline = (x) => 1.55 + 0.35 * Math.floor(hash3(Math.floor(x * 5), 2, 9) * 4) / 4 + (hash3(Math.floor(x * 1.7), 5, 1) > 0.75 ? 0.3 : 0);
  b.quad([x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0], (s, t, p) => {
    const [x, y] = p;
    const m = Math.hypot(x - 0.55, y - 2.3);
    if (m < 0.075) return mix(hex("#fff4dc", 2.4), hex("#ffe7b8", 2), m / 0.075);
    const top = skyline(x);
    if (y < top) {
      const col = Math.floor(x * 18), row = Math.floor(y * 14);
      const lit = hash3(col, row, 4) > 0.72 && (x * 18) % 1 > 0.35 && (y * 14) % 1 > 0.4;
      if (lit) return mix(hex("#ffc27a", 1.4), hex("#ffe1a8", 1.6), hash3(col, row, 8));
      return hex("#0d1220", 0.9);
    }
    const glow = Math.exp(-m * 3) * 0.25;
    return add(mix(hex("#1d2f5c", 0.65), hex("#0a1022", 0.5), smooth(1.5, 3.2, y)), mul(hex("#9ab"), glow));
  }, { normal: [0, 0, 1], density: 1.2 });
  // Mark as emissive so the bake leaves it alone.
  for (let i = b._viewStart; i < b.set.count; i++) b.set.lit[i * 4 + 3] = -1;
}

function desk(b) {
  const x0 = -1.15, x1 = 1.45, z0 = -2.45, z1 = -1.5, y = 0.98;
  const top = (p, face) => (face === "top" ? mul(C.wood, 0.85 + 0.3 * noise([p[0] * 6, 0, p[2] * 40], 1)) : C.woodDark);
  b.box([x0, y - 0.06, z0], [x1, y, z1], top);
  for (const [lx, lz] of [[x0 + 0.04, z0 + 0.04], [x1 - 0.1, z0 + 0.04], [x0 + 0.04, z1 - 0.1], [x1 - 0.1, z1 - 0.1]]) {
    b.box([lx, 0, lz], [lx + 0.06, y - 0.06, lz + 0.06], C.woodDark);
  }
  // A drawer block under the right side.
  b.box([0.75, 0.45, z0 + 0.05], [x1 - 0.12, y - 0.06, z1 - 0.05], C.wood);
  b.box([0.95, 0.68, z1 - 0.05], [1.2, 0.71, z1 - 0.02], C.brass, { shadow: false });
  return y;
}

function lamp(b, y) {
  const base = [-0.85, y, -2.2];
  b.cylinder(base, 0.11, 0.035, C.metal);
  // arm: base up and forward to the shade
  const elbow = [-0.88, y + 0.55, -2.32];
  const head = [LAMP[0] - 0.03, LAMP[1] + 0.07, LAMP[2] - 0.05];
  for (const [a, c] of [[add(base, [0, 0.03, 0]), elbow], [elbow, head]]) {
    const d = sub(c, a);
    const steps = Math.ceil(len(d) / 0.012);
    for (let i = 0; i <= steps; i++) b.splat(add(a, mul(d, i / steps)), [0, 0, 1], 0.012, C.metal, 1, { thin: 1 });
  }
  // shade: a cone opening along LAMP_DIR
  const [u, v] = frameFor(LAMP_DIR);
  for (let i = 0; i < 900; i++) {
    const t = rnd(), a = R(0, Math.PI * 2);
    const r = 0.03 + 0.1 * t;
    const radial = add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
    const p = add(add(head, mul(LAMP_DIR, t * 0.18 - 0.08)), mul(radial, r));
    const inner = rnd() < 0.5;
    const n = norm(add(radial, mul(LAMP_DIR, -0.5)));
    if (inner) {
      const idx = b.splat(add(p, mul(n, -0.005)), mul(n, -1), 0.012, hex("#ffd9a0", 2.2), 1, { kind: KIND.lamp });
      b.set.lit[idx * 4 + 3] = -1;
    } else b.splat(p, n, 0.012, hex("#1d3a30"), 1);
  }
  b.occluders.push({ min: [head[0] - 0.1, head[1] - 0.12, head[2] - 0.1], max: [head[0] + 0.1, head[1] + 0.05, head[2] + 0.1] });
  // bulb and its halo
  const bulb = add(LAMP, mul(LAMP_DIR, -0.04));
  const i0 = b.set.count;
  b.blob(bulb, [0.035, 0.035, 0.035], 60, hex("#fff1d6", 6), { kind: KIND.lamp, size: 0.012, thin: 1 });
  for (let i = i0; i < b.set.count; i++) b.set.lit[i * 4 + 3] = -1;
  for (let i = 0; i < 26; i++) {
    const s = 0.08 + 0.5 * Math.pow(rnd(), 2);
    b.set.add(add(bulb, mul(LAMP_DIR, s * 0.6)), [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [s, s, s], hex("#ff9d4d", 0.012 / (s * 3)), 1, { kind: KIND.glow });
  }
  // dust in the light
  for (let i = 0; i < 110; i++) {
    const t = R(0.1, 1);
    const p = add(add(LAMP, mul(LAMP_DIR, t * 0.8)), [R(-0.3, 0.3) * t, 0, R(-0.3, 0.3) * t]);
    b.set.add(p, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0.006, 0.006, 0.006], hex("#ffd19a", 0.6), 1, { kind: KIND.mote });
  }
}

function laptop(b, y) {
  const c = [0.42, y, -1.95];
  const w = 0.56, d = 0.38;
  b.box([c[0] - w / 2, y, c[2] - d / 2], [c[0] + w / 2, y + 0.025, c[2] + d / 2], hex("#9a9da3"), { shadow: false });
  // keyboard
  b.quad([c[0] - w / 2 + 0.04, y + 0.026, c[2] - 0.02], [0, 0, 0.14], [w - 0.08, 0, 0], (s, t, p) => (((p[0] * 40) | 0) % 2 && ((p[2] * 40) | 0) % 2 ? hex("#2a2b2e") : hex("#45474c")), { normal: [0, 1, 0], density: 2 });
  // screen, tilted back from the hinge
  const hinge = [c[0] - w / 2, y + 0.025, c[2] - d / 2];
  const up = norm([0, 1, -0.28]);
  const U = [w, 0, 0], V = mul(up, 0.36);
  const n = norm(cross(U, V));
  const i0 = b.set.count;
  b.quad(add(hinge, mul(n, 0.004)), U, V, (s, t) => {
    if (s < 0.04 || s > 0.96 || t < 0.05 || t > 0.95) return hex("#111214");
    // a code editor: lines of text on dark
    const line = Math.floor(t * 22);
    const indent = (hash3(line, 2, 3) * 4) | 0;
    const lenL = 0.2 + hash3(line, 5, 1) * 0.55;
    const x = (s - 0.06 - indent * 0.04) / 0.9;
    if (x > 0 && x < lenL && (t * 22) % 1 > 0.45) {
      const tone = hash3(line, (x * 6) | 0, 9);
      return tone > 0.66 ? hex("#e0a86a", 1.4) : tone > 0.33 ? hex("#86b7e8", 1.3) : hex("#c8ccd4", 1.1);
    }
    return hex("#1b2030", 1.2);
  }, { normal: n, density: 3.5 });
  for (let i = i0; i < b.set.count; i++) b.set.lit[i * 4 + 3] = -1;
  b.quad(hinge, V, U, hex("#9a9da3"), { normal: mul(n, -1) });
  b.occluders.push({ min: [hinge[0], y, hinge[2] - 0.1], max: [hinge[0] + w, y + 0.35, hinge[2] + 0.01] });
}

function sketch(b, origin, U, V, kind) {
  const n = norm(cross(U, V));
  b.quad(origin, U, V, C.paper, { normal: n, density: 1.6 });
  const at = (s, t) => add(add(origin, mul(U, s)), add(mul(V, t), mul(n, 0.003)));
  const w = 0.0045;
  if (kind === "face") {
    for (let i = 0; i < 40; i++) {
      const a0 = (i / 40) * Math.PI * 2, a1 = ((i + 1) / 40) * Math.PI * 2;
      const r = 0.22 + 0.02 * Math.sin(i);
      b.stroke(at(0.5 + r * Math.cos(a0), 0.5 + r * 1.25 * Math.sin(a0)), at(0.5 + r * Math.cos(a1), 0.5 + r * 1.25 * Math.sin(a1)), n, w, C.ink);
    }
    b.stroke(at(0.42, 0.56), at(0.46, 0.56), n, w, C.ink);
    b.stroke(at(0.56, 0.56), at(0.6, 0.56), n, w, C.ink);
    b.stroke(at(0.51, 0.52), at(0.49, 0.44), n, w, C.ink);
    b.stroke(at(0.44, 0.38), at(0.57, 0.37), n, w, C.ink);
    for (let i = 0; i < 12; i++) b.stroke(at(0.25 + i * 0.02, 0.6 - i * 0.03), at(0.3 + i * 0.02, 0.55 - i * 0.03), n, w * 0.6, C.ink, { opacity: 0.6 });
  } else if (kind === "lines") {
    for (let i = 0; i < 9; i++) {
      const t = 0.85 - i * 0.08;
      b.stroke(at(0.1, t), at(0.1 + 0.5 + hash3(i, 3, 3) * 0.3, t), n, w * 0.8, C.ink, { opacity: 0.7 });
    }
  } else {
    // a gesture: one long curve
    let prev = at(0.15, 0.2);
    for (let i = 1; i <= 50; i++) {
      const s = i / 50;
      const cur = at(0.15 + 0.7 * s, 0.2 + 0.5 * Math.sin(s * 3.2) * (1 - s * 0.4));
      b.stroke(prev, cur, n, w, C.ink);
      prev = cur;
    }
  }
}

function deskThings(b, y) {
  // papers
  const flat = (cx, cz, w, h, rot, kind) => {
    const U = [Math.cos(rot) * w, 0, Math.sin(rot) * w];
    const V = [-Math.sin(rot) * h, 0, Math.cos(rot) * h];
    const o = [cx - U[0] / 2 - V[0] / 2, y + 0.002, cz - U[2] / 2 - V[2] / 2];
    sketch(b, o, V, U, kind);
  };
  flat(-0.45, -1.75, 0.3, 0.4, 0.25, "face");
  flat(-0.15, -1.82, 0.3, 0.4, -0.15, "lines");
  // pencil
  b.stroke([-0.3, y + 0.01, -1.62], [-0.08, y + 0.01, -1.68], [0, 1, 0], 0.008, hex("#d8a536"));

  // chips: three stacks and a pair of cards
  const chip = [hex("#a8201c"), hex("#e6e1d6"), hex("#16181c"), hex("#1f4fa0")];
  const stacks = [[1.12, -2.25, 9, 0], [1.25, -2.08, 6, 1], [1.02, -2.05, 4, 2]];
  for (const [x, z, n, k] of stacks) {
    for (let i = 0; i < n; i++) {
      const col = i % 3 === 2 ? chip[(k + 1) % 4] : chip[k];
      b.cylinder([x + R(-0.004, 0.004), y + i * 0.016, z + R(-0.004, 0.004)], 0.055, 0.015, (p, part, t) => (part === "side" && ((Math.atan2(p[2] - z, p[0] - x) * 4) & 1) ? mul(col, 0.4).map((c, j) => c + chip[1][j] * 0.6) : col), { density: 2.2, shadow: i === n - 1 });
    }
    b.occluders.push({ min: [x - 0.055, y, z - 0.055], max: [x + 0.055, y + n * 0.016, z + 0.055] });
  }
  for (const [x, z, r] of [[0.95, -1.75, 0.3], [1.06, -1.72, 0.5]]) {
    const U = [Math.cos(r) * 0.12, 0, Math.sin(r) * 0.12], V = [-Math.sin(r) * 0.17, 0, Math.cos(r) * 0.17];
    b.quad([x, y + 0.003, z], U, V, (s, t) => (s > 0.15 && s < 0.4 && t > 0.1 && t < 0.3 ? hex("#b3221d") : hex("#f3efe6")), { normal: [0, 1, 0], density: 3 });
  }
  // a mug
  b.cylinder([-0.05, y, -2.25], 0.06, 0.12, hex("#d9d2c4"), { capColor: hex("#2a1a10"), shadow: true });
}

function chair(b) {
  const cx = 0.25, cz = -1.0, y = 0.55;
  b.box([cx - 0.28, y - 0.05, cz - 0.26], [cx + 0.28, y, cz + 0.26], C.wood);
  for (const [dx, dz] of [[-0.24, -0.22], [0.2, -0.22], [-0.24, 0.18], [0.2, 0.18]]) b.box([cx + dx, 0, cz + dz], [cx + dx + 0.045, y - 0.05, cz + dz + 0.045], C.woodDark);
  b.box([cx - 0.24, y, cz + 0.2], [cx - 0.2, y + 0.6, cz + 0.24], C.woodDark);
  b.box([cx + 0.2, y, cz + 0.2], [cx + 0.24, y + 0.6, cz + 0.24], C.woodDark);
  b.box([cx - 0.24, y + 0.45, cz + 0.2], [cx + 0.24, y + 0.6, cz + 0.24], C.wood);
  // a sweater over the back
  b.blob([cx, y + 0.5, cz + 0.27], [0.24, 0.1, 0.05], 500, (p) => mix(hex("#2e4a6b"), hex("#3c5f85"), noise(p, 30)), { size: 0.02, kind: KIND.surface });
}

function rug(b) {
  b.quad([-1.6, 0.004, -0.4], [0, 0, 2.6], [3.2, 0, 0], (s, t, p) => {
    const e = Math.min(s, 1 - s, t, 1 - t);
    if (e < 0.012) return hash3((p[0] * 60) | 0, 0, (p[2] * 60) | 0) > 0.5 ? C.rugPattern : null; // fringe
    const border = e < 0.07 && e > 0.04;
    const dia = Math.abs(((s - 0.5) * 1.3 + (t - 0.5)) % 0.2) < 0.012 || Math.abs(((s - 0.5) * 1.3 - (t - 0.5)) % 0.2) < 0.012;
    const medal = Math.abs(s - 0.5) * 1.3 + Math.abs(t - 0.5) < 0.18;
    let c = border || (dia && e > 0.1) ? C.rugPattern : C.rug;
    if (medal) c = Math.abs(s - 0.5) * 1.3 + Math.abs(t - 0.5) < 0.1 ? hex("#1d2a4a") : C.rugPattern;
    return mul(c, 0.8 + 0.3 * noise(p, 40));
  }, { normal: [0, 1, 0], density: 1.3 });
}

function violinCase(b) {
  // Open case on the rug; the violin lies in it.
  const o = [-1.05, 0, 0.55];
  const ang = -0.55;
  const ax = [Math.cos(ang), 0, Math.sin(ang)]; // along the violin
  const sd = [-Math.sin(ang), 0, Math.cos(ang)];
  const at = (u, v, h) => add(add(o, mul(ax, u)), add(mul(sd, v), [0, h, 0]));
  // half-width of a violin body at u (meters, scaled up a bit)
  const S = 1.75;
  const body = (u) => {
    const lower = 0.1 * S * Math.sqrt(clamp(1 - Math.pow((u - 0.1 * S) / (0.1 * S), 2)));
    const upper = 0.082 * S * Math.sqrt(clamp(1 - Math.pow((u - 0.265 * S) / (0.085 * S), 2)));
    const waist = u > 0.14 * S && u < 0.215 * S ? 0.055 * S : 0;
    return Math.max(lower, upper, waist);
  };
  const L = 0.355 * S;
  // case: dark shell, velvet lining a little larger than the violin
  const cw = (u) => Math.max(body(clamp(u, 0, L)) + 0.035, u > L - 0.02 && u < L + 0.36 ? 0.06 : 0);
  for (let i = 0; i < 5200; i++) {
    const u = R(-0.04, L + 0.36), v = R(-0.2, 0.2);
    const w = cw(u);
    if (Math.abs(v) > w + 0.03) continue;
    const rim = Math.abs(v) > w;
    const p = at(u, v, rim ? 0.09 : 0.03);
    b.splat(p, [0, 1, 0], 0.011, rim ? C.caseShell : mul(C.velvet, 0.75 + 0.4 * noise(p, 50)), 1);
  }
  for (let i = 0; i < 1600; i++) {
    const u = R(-0.04, L + 0.36), side = rnd() < 0.5 ? -1 : 1;
    const v = side * (cw(u) + 0.03), h = R(0, 0.09);
    const n = mul(sd, side);
    b.splat(at(u, v, h), n, 0.011, C.caseShell, 1);
  }
  // lid, open and leaning back against the floor
  for (let i = 0; i < 2600; i++) {
    const u = R(-0.04, L + 0.36), v = R(0, 0.24);
    if (v > cw(u) + 0.03) continue;
    const p = add(at(u, -(cw(u) + 0.03), 0.09), add(mul(sd, -v * 0.55), [0, v * 0.55, 0]));
    b.splat(p, norm(add(sd, [0, 1, 0])), 0.012, rnd() < 0.85 ? C.velvet : C.caseShell, 1);
  }
  // violin top plate
  for (let i = 0; i < 4200; i++) {
    const u = R(0, L), v = R(-0.16, 0.16);
    const w = body(u);
    if (Math.abs(v) > w) continue;
    const edge = 1 - Math.abs(v) / w;
    const arch = 0.012 * Math.sqrt(edge);
    let c = mix(C.varnishDark, C.varnish, smooth(0, 0.5, edge) * (0.8 + 0.3 * noise([u * 20, v * 3, 0], 3)));
    // f-holes
    const fu = (u - 0.19 * S) / (0.05 * S);
    if (Math.abs(fu) < 1 && Math.abs(Math.abs(v) - 0.03 * S - fu * 0.008) < 0.004) c = C.ebony;
    b.splat(at(u, v, 0.075 + arch), [0, 1, 0], 0.0085, c, 1);
  }
  // ribs
  for (let i = 0; i < 900; i++) {
    const u = R(0, L), side = rnd() < 0.5 ? -1 : 1;
    b.splat(at(u, side * body(u), R(0.05, 0.075)), mul(sd, side), 0.008, C.varnishDark, 1);
  }
  // fingerboard, neck, scroll, bridge, tailpiece, strings
  for (let i = 0; i < 700; i++) {
    const u = R(0.17 * S, L + 0.19), v = R(-1, 1) * (0.012 + 0.008 * (u - 0.17 * S) / (L + 0.19 - 0.17 * S));
    b.splat(at(u, v, 0.095), [0, 1, 0], 0.007, C.ebony, 1);
  }
  b.blob(at(L + 0.24, 0, 0.09), [0.028, 0.022, 0.02], 140, C.varnishDark, { size: 0.007, kind: KIND.surface });
  for (let i = 0; i < 120; i++) b.splat(at(R(L + 0.17, L + 0.21), R(-0.02, 0.02), 0.09), [0, 1, 0], 0.006, C.varnishDark, 1);
  for (let i = 0; i < 60; i++) b.splat(at(0.19 * S + R(-0.003, 0.003), R(-0.035, 0.035), 0.1), [0, 1, 0], 0.005, hex("#d8b98a"), 1);
  for (let i = 0; i < 120; i++) b.splat(at(R(0.01, 0.08), R(-0.02, 0.02), 0.092), [0, 1, 0], 0.006, C.ebony, 1);
  for (const v of [-0.012, -0.004, 0.004, 0.012]) b.stroke(at(0.06, v * 1.6, 0.102), at(L + 0.18, v, 0.1), [0, 1, 0], 0.0022, hex("#d9d3c6"), { opacity: 0.8 });
  // bow, alongside in the lid
  b.stroke(at(-0.02, -0.17, 0.2), at(L + 0.3, -0.14, 0.2), [0, 1, 0], 0.005, hex("#3a2414"));
  b.stroke(at(-0.0, -0.162, 0.195), at(L + 0.28, -0.135, 0.195), [0, 1, 0], 0.004, hex("#efe8d8"), { opacity: 0.8 });
}

function shelf(b) {
  const x0 = -2.48, x1 = -2.1, z0 = -2.05, z1 = 0.05, top = 2.25;
  b.box([x0, 0, z0], [x1, 0.06, z1], C.woodDark);
  b.box([x0, top - 0.04, z0], [x1, top, z1], C.woodDark);
  b.box([x0, 0, z0 - 0.04], [x1, top, z0], C.woodDark);
  b.box([x0, 0, z1], [x1, top, z1 + 0.04], C.woodDark);
  const levels = [0.06, 0.6, 1.14, 1.68];
  const bookCols = ["#7a2e26", "#2c4a6e", "#c9b48a", "#3e5c3a", "#8a6a2a", "#1d1d24", "#a64a2a", "#e1d8c4", "#5a3d5c", "#2f6f73"].map((h) => hex(h));
  levels.forEach((ly, li) => {
    if (li > 0) b.box([x0, ly - 0.03, z0], [x1, ly, z1], C.wood);
    let z = z0 + 0.02;
    while (z < z1 - 0.06) {
      if (li === 2 && z > -0.7 && z < -0.2) { z += 0.5; continue; } // a gap, with a camera
      const th = R(0.035, 0.07), h = R(0.32, 0.46), d = R(0.24, 0.3);
      const col = bookCols[(rnd() * bookCols.length) | 0];
      const lean = li === 1 && z > -0.4 && z < -0.2;
      if (!lean) b.box([x1 - d, ly, z], [x1 - 0.01, ly + h, z + th], (p, face) => (face === "+x" && Math.abs(p[1] - ly - h * 0.8) < 0.012 ? C.brass : col), { density: 1.4 });
      z += th + R(0, 0.008);
    }
  });
  // a camera on the shelf gap
  b.box([-2.38, 1.14, -0.62], [-2.24, 1.24, -0.42], hex("#1a1b1f"));
  b.cylinder([-2.2, 1.165, -0.52], 0.04, 0.0, hex("#1a1b1f"));
  b.disc([-2.235, 1.19, -0.52], 0.038, [1, 0, 0], (p, part, r) => (r < 0.5 ? hex("#0a0c14") : hex("#2b2d33")));
  // plant trailing from the top
  for (let i = 0; i < 7; i++) {
    let p = [-2.2 - R(0, 0.15), top + 0.04, R(-1.9, -0.1)];
    const n = R(18, 40);
    for (let k = 0; k < n; k++) {
      b.blob(p, [0.045, 0.03, 0.045], 14, (q) => mix(C.leafDark, C.leaf, noise(q, 25)), { size: 0.014 });
      p = add(p, [R(0.0, 0.03), -R(0.03, 0.06), R(-0.02, 0.02)]);
      if (p[0] > -2.05) p[0] = -2.05;
    }
  }
  b.cylinder([-2.29, top, -1.0], 0.1, 0.12, C.terracotta);
}

function plant(b) {
  const c = [1.95, 0, -1.95];
  b.cylinder(c, 0.26, 0.5, (p, part, t) => mul(C.terracotta, 0.8 + 0.2 * t + (t > 0.85 ? 0.15 : 0)), { capColor: hex("#2a1c12"), shadow: true });
  // stems and leaf clumps
  for (let i = 0; i < 16; i++) {
    const a = R(0, Math.PI * 2);
    const h = R(0.5, 1.9);
    const tip = add(c, [Math.cos(a) * R(0.15, 0.6), h, Math.sin(a) * R(0.15, 0.6)]);
    b.stroke(add(c, [0, 0.48, 0]), tip, norm([Math.cos(a), 0, Math.sin(a)]), 0.008, C.leafDark);
    b.blob(tip, [R(0.13, 0.22), R(0.05, 0.08), R(0.13, 0.22)], 480, (p, n) => mix(C.leafDark, C.leaf, clamp(0.3 + n[1] * 0.5 + 0.3 * noise(p, 18))), { size: 0.02 });
  }
  b.occluders.push({ min: [1.4, 0.6, -2.45], max: [2.45, 2.0, -1.4] });
}

function wallArt(b) {
  // Drawings pinned to the back wall, right of the window.
  const pins = [[1.45, 2.15, 0.3, 0.4, "face"], [1.85, 1.75, 0.34, 0.26, "curve"], [1.5, 1.45, 0.26, 0.2, "lines"], [2.0, 2.3, 0.26, 0.34, "curve"]];
  for (const [x, y, w, h, kind] of pins) sketch(b, [x, y, -2.495], [0, h, 0], [w, 0, 0], kind);
  // left wall: a large unframed sheet
  sketch(b, [-2.495, 1.25, 0.95], [0, 0, 0.7], [0, 0.9, 0], "face");
}

// The building below and its neighbors: invisible until the tail, then
// revealed outward from the room by distance (reach).
function beyond(b) {
  const at = (p) => Math.hypot(p[0] * 0.8, p[1] * 1.0, p[2] * 0.8);
  // A facade: a dim wall at low density, and one splat per window.
  const facade = (origin, U, V, n, _f, seed, perM2 = 4) => {
    const lu = len(U), lv = len(V);
    b.quad(origin, U, V, (s, t, p) => mul(mix(hex("#1a2133"), hex("#26324c"), noise(p, 1.5)), 0.8 + 0.2 * ((t * lv / 3.2) % 1 > 0.08)), { normal: n, density: perM2 / b.d, kind: KIND.beyond });
    const uh = mul(U, 1 / lu), vh = mul(V, 1 / lv);
    for (let cx = 0; cx < Math.floor(lu / 0.9); cx++)
      for (let cy = 0; cy < Math.floor(lv / 3.2); cy++) {
        const p = add(origin, add(mul(uh, (cx + 0.5) * 0.9), mul(vh, (cy + 0.55) * 3.2)));
        const lit = hash3(cx, cy, seed) > 0.6;
        const c = lit ? mix(hex("#ffb466", 0.9), hex("#ffd9a0", 1.2), hash3(cx, cy, seed + 1)) : hex("#0a0e18", 0.7);
        b.set.add(add(p, mul(n, 0.02)), [uh, vh, n], [0.11, 0.26, 0.02], c, 1, { kind: KIND.beyond });
      }
  };
  const i0 = b.set.count;
  // our building, below the room
  facade([2.5, -12.8, 2.5], [-5.25, 0, 0], [0, 12.5, 0], [0, 0, 1], 4, 11, 30);
  facade([2.5, -12.8, -2.75], [0, 0, 5.25], [0, 12.5, 0], [1, 0, 0], 4, 12, 30);
  // neighbors on a loose grid
  const lots = [];
  for (let gx = -3; gx <= 3; gx++)
    for (let gz = -3; gz <= 3; gz++) {
      if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue;
      if (hash3(gx, gz, 77) < 0.25) continue;
      lots.push([gx, gz]);
    }
  for (const [gx, gz] of lots) {
    const w = 3.2 + hash3(gx, gz, 1) * 2.4, d = 3.2 + hash3(gx, gz, 2) * 2.4;
    const x = gx * 7.2 + (hash3(gx, gz, 3) - 0.5) * 1.5, z = gz * 7.2 + (hash3(gx, gz, 4) - 0.5) * 1.5;
    const top = -0.5 - hash3(gx, gz, 5) * 9 + (hash3(gx, gz, 6) > 0.85 ? 6 : 0);
    const bottom = -16;
    const seed = gx * 31 + gz;
    facade([x - w / 2, bottom, z + d / 2], [w, 0, 0], [0, top - bottom, 0], [0, 0, 1], 0, seed);
    facade([x + w / 2, bottom, z + d / 2], [0, 0, -d], [0, top - bottom, 0], [1, 0, 0], 0, seed + 7);
    // roof with a little clutter
    b.quad([x - w / 2, top, z - d / 2], [0, 0, d], [w, 0, 0], (s, t, p) => mix(hex("#2b3346"), hex("#36405a"), noise(p, 3)), { normal: [0, 1, 0], density: 6 / b.d, kind: KIND.beyond });
    if (hash3(gx, gz, 9) > 0.5) b.box([x + R(-1, 0.4), top, z + R(-1, 0.4)].map((v, k) => v), [x + 0.9, top + 0.6, z + 0.9], hex("#3a4560"), { density: 6 / b.d, kind: KIND.beyond, shadow: false });
    if (hash3(gx, gz, 10) > 0.6) {
      // a rooftop garden, sometimes in bloom
      const pink = hash3(gx, gz, 11) > 0.5;
      b.blob([x + R(-1, 1), top + 0.9, z + R(-1, 1)], [1.0, 0.7, 1.0], 900, () => (pink ? mix(hex("#f2b8c8", 0.55), hex("#ffd6e0", 0.7), rnd()) : mix(hex("#1f3d2a", 0.6), hex("#2f5a3a", 0.7), rnd())), { kind: KIND.beyond, size: 0.07 });
    }
  }
  // stars, the farthest thing
  for (let i = 0; i < 1400; i++) {
    const a = Math.PI * 1.25 + R(-0.9, 0.9), r = R(30, 45);
    const p = [Math.cos(a) * r, R(-2, 30), Math.sin(a) * r];
    b.set.add(p, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0.03, 0.03, 0.03], hex("#cdd8ff", R(0.4, 1.6)), 1, { kind: KIND.beyond });
  }
  for (let i = i0; i < b.set.count; i++) {
    const p = b.set.pos.slice(i * 4, i * 4 + 3);
    b.set.lit[i * 4 + 3] = at(p);
    // bake a simple fog toward the night: far things sink into the dark
    const f = Math.exp(-at(p) * 0.035);
    const c = b.set.col.slice(i * 4, i * 4 + 3);
    b.set.setColor(i, mix(hex("#070a12"), c, f));
  }
}

export function buildRoom({ density = 1500, withBeyond = true } = {}) {
  const b = new Builder(density);
  floorAndWalls(b);
  b._viewStart = b.set.count;
  windowView(b);
  const y = desk(b);
  lamp(b, y);
  laptop(b, y);
  deskThings(b, y);
  chair(b);
  rug(b);
  violinCase(b);
  shelf(b);
  plant(b);
  wallArt(b);
  bake(b);
  b.set.roomCount = b.set.count;
  if (withBeyond) beyond(b);
  // The bake used lit.w < 0 to mark emissives; clear it for the renderer.
  for (let i = 0; i < b.set.count; i++) if (b.set.lit[i * 4 + 3] < 0) b.set.lit[i * 4 + 3] = 0;
  return b.set;
}
