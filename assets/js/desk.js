// The desk, small in the dark: monitor, laptop, speakers, keyboard, a lamp,
// a violin, chips and two cards, all on the desk. Meters, y up. Built
// with the desk's front edge (where you'd sit) facing +z, then turned (TURN).

import * as T from "../vendor/three-pt.js";

const { RoundedBoxGeometry, mergeGeometries } = T;
const V = (x, y, z) => new T.Vector3(x, y, z);

function physical(color, roughness, extra = {}) {
  return new T.MeshPhysicalMaterial({ color, roughness, metalness: 0, ...extra });
}

function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function mesh(geo, mat, parent, pos, rot) {
  const m = new T.Mesh(geo, mat);
  if (pos) m.position.copy(pos);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  return m;
}

// A cylinder from a to b.
function rod(a, b, r, mat, parent, segs = 12) {
  const d = new T.Vector3().subVectors(b, a);
  const g = new T.CylinderGeometry(r, r, d.length(), segs);
  const m = new T.Mesh(g, mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- textures

function woodTexture(base, dark, seed, lines = 140) {
  return canvasTexture(1024, 512, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < lines; i++) {
      const y0 = r() * h;
      g.strokeStyle = dark;
      g.globalAlpha = 0.06 + r() * 0.16;
      g.lineWidth = 0.6 + r() * 2.2;
      g.beginPath();
      const amp = 2 + r() * 8, f = 0.002 + r() * 0.006, ph = r() * 6;
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1) * amp * 0.3);
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

const MONO = '500 22px "SF Mono", Menlo, ui-monospace, monospace';

// Lines of code as [indent, [text, color], …]. Muted colors: the screen
// should read as a screen in a dark room, not glare.
const C = { k: "#c792ea", f: "#82aaff", n: "#f78c6c", t: "#c3cbd8", c: "#4f5a6e", s: "#c3e88d" };
const CODE = [
  [0, ["// the picture is 1 − 0.1/√n resolved", C.c]],
  [0, ["export function ", C.k], ["fidelity", C.f], ["(n) {", C.t]],
  [1, ["return ", C.k], ["100", C.n], [" * (", C.t], ["1", C.n], [" - ", C.t], ["0.1", C.n], [" / Math.", C.t], ["sqrt", C.f], ["(n));", C.t]],
  [0, ["}", C.t]],
  [0],
  [0, ["// truncated, never rounded up", C.c]],
  [0, ["export function ", C.k], ["format", C.f], ["(n) {", C.t]],
  [1, ["const ", C.k], ["f = ", C.t], ["fidelity", C.f], ["(n);", C.t]],
  [1, ["const ", C.k], ["d = Math.", C.t], ["min", C.f], ["(", C.t], ["8", C.n], [", ", C.t], ["1", C.n], [" + Math.", C.t], ["floor", C.f], ["(Math.", C.t], ["log10", C.f], ["(n) / ", C.t], ["2", C.n], ["));", C.t]],
  [1, ["const ", C.k], ["k = ", C.t], ["10", C.n], [" ** d;", C.t]],
  [1, ["return ", C.k], ["(Math.", C.t], ["floor", C.f], ["(f * k) / k).", C.t], ["toFixed", C.f], ["(d);", C.t]],
  [0, ["}", C.t]],
  [0],
  [0, ["// there is no last nine", C.c]],
  [0, ["const ", C.k], ["line = ", C.t], ["\"there is no last nine.\"", C.s], [";", C.t]],
];

function editorTexture() {
  return canvasTexture(1920, 1080, (g, w, h) => {
    g.fillStyle = "#0b0d12";
    g.fillRect(0, 0, w, h);
    // title bar, file tree, tab
    g.fillStyle = "#10131a";
    g.fillRect(0, 0, w, 44);
    g.fillRect(0, 44, 300, h - 44);
    for (const [i, c] of ["#3b3f48", "#3b3f48", "#3b3f48"].entries()) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(26 + i * 22, 22, 7, 0, Math.PI * 2);
      g.fill();
    }
    g.font = MONO;
    g.textBaseline = "middle";
    const files = ["assets", "  css", "  js", "    desk.js", "    home.js", "    playback.js", "  vendor", "index.html", "README.md"];
    files.forEach((f, i) => {
      if (i === 5) {
        g.fillStyle = "#1a2030";
        g.fillRect(0, 70 + i * 34 - 16, 300, 32);
      }
      g.fillStyle = i === 5 ? "#c3cbd8" : "#5d6678";
      g.fillText(f, 28, 70 + i * 34);
    });
    g.fillStyle = "#0b0d12";
    g.fillRect(300, 44, 210, 44);
    g.fillStyle = "#c3cbd8";
    g.fillText("playback.js", 324, 66);
    // code
    g.font = '500 26px "SF Mono", Menlo, ui-monospace, monospace';
    CODE.forEach(([indent, ...parts], i) => {
      const y = 136 + i * 42;
      g.fillStyle = "#3a4152";
      g.textAlign = "right";
      g.fillText(String(i + 1), 380, y);
      g.textAlign = "left";
      let x = 420 + (indent ?? 0) * 64;
      for (const [text, color] of parts) {
        g.fillStyle = color;
        g.fillText(text, x, y);
        x += g.measureText(text).width;
      }
    });
    // cursor
    g.fillStyle = "#c3cbd8";
    g.fillRect(420, 136 + CODE.length * 42 - 16, 3, 32);
  });
}

function terminalTexture() {
  return canvasTexture(1200, 780, (g, w, h) => {
    g.fillStyle = "#0a0b0e";
    g.fillRect(0, 0, w, h);
    g.font = '500 24px "SF Mono", Menlo, ui-monospace, monospace';
    g.textBaseline = "middle";
    const lines = [
      ["$ ", "node tools/render-desk/serve.mjs"],
      ["", "http://127.0.0.1:4100/tools/render-desk/"],
      ["", "saved 0001.webp"],
      ["", "saved 0002.webp"],
      ["", "saved 0004.webp"],
      ["", "saved 0008.webp"],
      ["", "saved 0016.webp"],
      ["", "saved 0032.webp"],
      ["", "saved 0064.webp"],
      ["", "saved 0128.webp"],
      ["", "saved 0256.webp"],
      ["", "saved 0512.webp"],
      ["", "saved 1024.webp"],
    ];
    lines.forEach(([p, t], i) => {
      const y = 40 + i * 40;
      g.fillStyle = "#86c38a";
      g.fillText(p, 28, y);
      g.fillStyle = p ? "#c3cbd8" : "#6f7889";
      g.fillText(t, 28 + g.measureText(p).width, y);
    });
    g.fillStyle = "#c3cbd8";
    g.fillRect(28, 40 + lines.length * 40 - 14, 14, 28);
  });
}

// A chip's edge: the base color with six inlaid spots around it.
function chipEdgeTexture(color, spot) {
  return canvasTexture(512, 16, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.fillStyle = spot;
    for (let i = 0; i < 6; i++) g.fillRect((i + 0.3) * (w / 6), 0, w / 6 / 2.6, h);
  });
}

// A chip's face: spots at the rim, a thin ring, a lighter inlay.
function chipFaceTexture(color, spot) {
  return canvasTexture(256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = color;
    g.fillRect(0, 0, w, w);
    g.strokeStyle = spot;
    g.lineWidth = 20;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.beginPath();
      g.arc(c, c, c - 10, a, a + 0.42);
      g.stroke();
    }
    g.lineWidth = 3;
    g.beginPath();
    g.arc(c, c, c * 0.62, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "#ece6d8";
    g.beginPath();
    g.arc(c, c, c * 0.5, 0, Math.PI * 2);
    g.fill();
  });
}

function cardTexture(rank, suit, red) {
  return canvasTexture(256, 360, (g, w, h) => {
    g.fillStyle = "#f1ece1";
    g.fillRect(0, 0, w, h);
    g.fillStyle = red ? "#b3261e" : "#16171a";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = '600 46px Georgia, serif';
    g.fillText(rank, 34, 40);
    g.fillText(suit, 34, 86);
    g.font = '120px Georgia, serif';
    g.fillText(suit, w / 2, h / 2);
  });
}

// ---------------------------------------------------------------- the desk

const TOP = 0.775;

function desk(scene) {
  const walnut = physical(0xffffff, 0.42, { map: woodTexture("#6a4129", "#2a160b", 3), clearcoat: 0.35, clearcoatRoughness: 0.35 });
  const steel = physical(0x2a2c30, 0.5, { metalness: 0.5 });
  mesh(new RoundedBoxGeometry(1.6, 0.035, 0.75, 3, 0.008), walnut, scene, V(0, TOP - 0.0175, 0));
  for (const x of [-0.74, 0.74]) {
    for (const z of [-0.31, 0.31]) mesh(new T.BoxGeometry(0.035, TOP - 0.035, 0.035), steel, scene, V(x, (TOP - 0.035) / 2, z));
    mesh(new T.BoxGeometry(0.035, 0.035, 0.62), steel, scene, V(x, TOP - 0.06, 0));
  }
  mesh(new T.BoxGeometry(1.48, 0.035, 0.035), steel, scene, V(0, TOP - 0.06, -0.31));
}

function monitor(scene) {
  const g = new T.Group();
  const shell = physical(0x1b1c20, 0.5);
  const silver = physical(0x8e9298, 0.35, { metalness: 1 });
  mesh(new RoundedBoxGeometry(0.25, 0.012, 0.18, 2, 0.005), silver, g, V(0, TOP + 0.006, 0));
  mesh(new RoundedBoxGeometry(0.05, 0.3, 0.018, 2, 0.006), silver, g, V(0, TOP + 0.16, -0.03), [-0.08, 0, 0]);
  const panel = new T.Group();
  panel.position.set(0, TOP + 0.31, -0.01);
  panel.rotation.x = -0.06;
  g.add(panel);
  mesh(new RoundedBoxGeometry(0.62, 0.36, 0.022, 3, 0.006), shell, panel);
  const screen = new T.MeshStandardMaterial({ color: 0x000000, roughness: 0.15, emissive: 0xffffff, emissiveMap: editorTexture(), emissiveIntensity: 0.9 });
  mesh(new T.PlaneGeometry(0.604, 0.342), screen, panel, V(0, 0.004, 0.0115));
  g.position.set(-0.05, 0, -0.2);
  scene.add(g);
}

function laptop(scene) {
  const g = new T.Group();
  const alu = physical(0xb9bcc2, 0.32, { metalness: 1 });
  mesh(new RoundedBoxGeometry(0.31, 0.012, 0.215, 2, 0.004), alu, g, V(0, TOP + 0.006, 0));
  // the keyboard well, and its keys: six rows, the last with a wide space bar
  mesh(new T.PlaneGeometry(0.276, 0.106), physical(0x0c0d0f, 0.8), g, V(0, TOP + 0.01205, -0.034), [-Math.PI / 2, 0, 0]);
  const keys = [];
  const kp = 0.0193, kz0 = -0.0835, ky = TOP + 0.0128;
  const key = (x, z, w, d) => {
    const geo = new RoundedBoxGeometry(w, 0.0014, d, 1, 0.0006);
    geo.translate(x, ky, z);
    keys.push(geo);
  };
  for (let col = 0; col < 14; col++) key(-0.1255 + col * kp, kz0, 0.0165, 0.0085); // function row
  const rows = [[1, 13], [1.5, 12], [1.8, 11], [2.3, 10]]; // [wide first key, normal keys]
  rows.forEach(([first, n], r) => {
    const z = kz0 + 0.0135 + r * kp;
    const fw = first * 0.0165;
    key(-0.135 + fw / 2, z, fw, 0.0165);
    let x = -0.135 + fw + 0.0028;
    for (let i = 0; i < n; i++, x += kp) key(x + 0.00825, z, 0.0165, 0.0165);
    const last = 0.135 - x;
    if (last > 0.008) key(x + last / 2, z, last - 0.0028, 0.0165);
  });
  // bottom row, left to right: fn ctrl opt cmd space cmd opt ← ↑↓ →
  const bz = kz0 + 0.0135 + 4 * kp;
  let bx = -0.135;
  for (const w of [0.0165, 0.0165, 0.0165, 0.0237, 0.0819, 0.0237, 0.0165, 0.0165, "updown", 0.0165]) {
    if (w === "updown") {
      key(bx + 0.00825, bz - 0.0043, 0.0165, 0.0079);
      key(bx + 0.00825, bz + 0.0043, 0.0165, 0.0079);
      bx += 0.0165 + 0.0028;
      continue;
    }
    key(bx + w / 2, bz, w, 0.0165);
    bx += w + 0.0028;
  }
  mesh(mergeGeometries(keys), physical(0x141518, 0.55), g);
  // trackpad: the same aluminum, a little smoother, with a hairline edge
  mesh(new RoundedBoxGeometry(0.124, 0.0006, 0.078, 1, 0.0003), physical(0x8f9399, 0.6, { metalness: 1 }), g, V(0, TOP + 0.0121, 0.058));
  mesh(new RoundedBoxGeometry(0.12, 0.0008, 0.074, 1, 0.003), physical(0xb4b7bd, 0.22, { metalness: 1 }), g, V(0, TOP + 0.0123, 0.058));
  const lid = new T.Group();
  lid.position.set(0, TOP + 0.012, -0.1075);
  lid.rotation.x = -0.28;
  g.add(lid);
  mesh(new RoundedBoxGeometry(0.31, 0.205, 0.006, 2, 0.003), alu, lid, V(0, 0.1025, -0.003));
  const screen = new T.MeshStandardMaterial({ color: 0x000000, roughness: 0.15, emissive: 0xffffff, emissiveMap: terminalTexture(), emissiveIntensity: 0.7 });
  mesh(new T.PlaneGeometry(0.29, 0.185), screen, lid, V(0, 0.105, 0.0005));
  g.position.set(0.6, 0, 0.16);
  g.rotation.y = -0.55;
  scene.add(g);
}

function keyboard(scene) {
  const g = new T.Group();
  mesh(new RoundedBoxGeometry(0.36, 0.02, 0.125, 2, 0.006), physical(0x2a2c30, 0.45), g, V(0, TOP + 0.01, 0));
  const groups = { cream: [], grey: [], accent: [] };
  const cap = (x, z, w, kind) => {
    const geo = new RoundedBoxGeometry(w, 0.009, 0.0175, 1, 0.003);
    geo.translate(x, TOP + 0.024, z);
    groups[kind].push(geo);
  };
  const pitch = 0.022;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 14; col++) {
      const kind = row === 0 && col === 0 ? "accent" : col === 0 || col === 13 ? "grey" : "cream";
      cap(-0.143 + col * pitch, -0.045 + row * pitch, 0.0175, kind);
    }
  }
  cap(-0.143, -0.045 + 4 * pitch, 0.04, "grey");
  cap(0.0, -0.045 + 4 * pitch, 0.14, "cream");
  cap(0.143, -0.045 + 4 * pitch, 0.04, "grey");
  const mats = { cream: physical(0xe3ddd0, 0.5), grey: physical(0x6d7178, 0.5), accent: physical(0xd2633a, 0.45) };
  for (const k in groups) mesh(mergeGeometries(groups[k]), mats[k], g);
  g.position.set(0.0, 0, 0.17);
  g.rotation.y = 0.04;
  scene.add(g);
}

function speaker(scene, x, z, rotY) {
  const g = new T.Group();
  const oak = physical(0xffffff, 0.5, { map: woodTexture("#a8784a", "#5a3a1e", 9, 90) });
  const baffle = physical(0x141416, 0.7);
  const W = 0.14, H = 0.23, D = 0.17;
  mesh(new RoundedBoxGeometry(W, H, D, 2, 0.006), oak, g, V(0, TOP + H / 2, 0));
  mesh(new T.PlaneGeometry(W - 0.012, H - 0.012), baffle, g, V(0, TOP + H / 2, D / 2 + 0.0005));
  // woofer: surround, cone, dust cap
  const wy = TOP + 0.075, fz = D / 2 + 0.001;
  mesh(new T.TorusGeometry(0.047, 0.006, 10, 40), physical(0x1d1e21, 0.8), g, V(0, wy, fz));
  const cone = new T.LatheGeometry([new T.Vector2(0.044, 0), new T.Vector2(0.016, -0.018), new T.Vector2(0.0, -0.016)], 40);
  cone.rotateX(Math.PI / 2);
  mesh(cone, physical(0x2b2c2f, 0.6), g, V(0, wy, fz));
  mesh(new T.SphereGeometry(0.016, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), physical(0x3a3b3f, 0.4), g, V(0, wy, fz - 0.016), [Math.PI / 2, 0, 0]);
  // tweeter
  mesh(new T.TorusGeometry(0.02, 0.004, 8, 30), physical(0x101012, 0.5), g, V(0, TOP + 0.178, fz));
  mesh(new T.SphereGeometry(0.014, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), physical(0xb7b9bd, 0.25, { metalness: 1 }), g, V(0, TOP + 0.178, fz), [Math.PI / 2, 0, 0]);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  scene.add(g);
}

// An architect's lamp on the back left corner, its shade over the desk and
// aimed steeply down, so the desk itself shadows the floor in front of it.
export const LAMP = { head: V(-0.55, 1.13, 0.02), aim: V(-0.3, TOP, 0.1) };

function lamp(scene) {
  const black = physical(0x18191c, 0.4, { metalness: 0.6 });
  const base = V(-0.68, TOP, -0.24);
  mesh(new T.CylinderGeometry(0.075, 0.08, 0.02, 40), black, scene, V(base.x, TOP + 0.01, base.z));
  const p0 = V(base.x, TOP + 0.03, base.z);
  const elbow = V(-0.74, TOP + 0.44, -0.3);
  mesh(new T.SphereGeometry(0.012, 16, 12), black, scene, p0);
  mesh(new T.SphereGeometry(0.012, 16, 12), black, scene, elbow);
  rod(p0, elbow, 0.0065, black, scene);
  rod(V(p0.x + 0.02, p0.y, p0.z), V(elbow.x + 0.02, elbow.y, elbow.z), 0.004, black, scene);
  const head = LAMP.head;
  rod(elbow, head, 0.0065, black, scene);
  rod(V(elbow.x, elbow.y - 0.025, elbow.z), V(head.x, head.y - 0.025, head.z), 0.004, black, scene);

  // shade: a lathe opening toward the aim point
  const dir = new T.Vector3().subVectors(LAMP.aim, head).normalize();
  const shade = new T.Group();
  shade.position.copy(head);
  shade.quaternion.setFromUnitVectors(V(0, -1, 0), dir);
  scene.add(shade);
  const profile = [new T.Vector2(0.028, 0.03), new T.Vector2(0.034, 0.0), new T.Vector2(0.06, -0.06), new T.Vector2(0.085, -0.12)];
  mesh(new T.LatheGeometry(profile, 48), physical(0xd9d2c2, 0.45, { side: T.FrontSide }), shade);
  const inner = new T.LatheGeometry(profile.map((p) => new T.Vector2(p.x - 0.002, p.y)).reverse(), 48);
  mesh(inner, physical(0xe9e5dc, 0.7, { side: T.FrontSide }), shade);
  mesh(new T.CylinderGeometry(0.028, 0.028, 0.004, 32), physical(0xd9d2c2, 0.45), shade, V(0, 0.03, 0));
  // bulb
  const bulb = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc58a, emissiveIntensity: 5 });
  mesh(new T.SphereGeometry(0.022, 24, 16), bulb, shade, V(0, -0.04, 0));

  const light = new T.SpotLight(0xffb77a, 22, 0, 0.5, 0.9, 2);
  light.position.copy(head).addScaledVector(dir, 0.04);
  light.target.position.copy(LAMP.aim);
  light.radius = 0.025;
  scene.add(light, light.target);
  return light;
}

// ---------------------------------------------------------------- violin

// Half-width of the body at u meters from the tail end.
const BODY = [[0, 0.0], [0.006, 0.055], [0.03, 0.092], [0.08, 0.103], [0.125, 0.095], [0.15, 0.078], [0.165, 0.06], [0.19, 0.056], [0.21, 0.062], [0.225, 0.074], [0.26, 0.083], [0.3, 0.078], [0.335, 0.055], [0.352, 0.025], [0.356, 0.0]];

function bodyShape(inset = 0) {
  const pts = BODY.map(([u, w]) => new T.Vector2(u, Math.max(w - inset, 0)));
  const curve = new T.SplineCurve(pts);
  const top = curve.getPoints(80).filter((p) => p.x >= inset && p.x <= 0.356 - inset);
  const shape = new T.Shape();
  top.forEach((p, i) => (i ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y)));
  for (let i = top.length - 1; i >= 0; i--) shape.lineTo(top[i].x, -top[i].y);
  return shape;
}

function violin(scene) {
  const g = new T.Group();
  const spruce = woodTexture("#b4541a", "#4a1a05", 21, 220);
  spruce.wrapS = spruce.wrapT = T.RepeatWrapping;
  spruce.repeat.set(2.6, 2.6);
  const varnish = physical(0xffffff, 0.28, { map: spruce, clearcoat: 1, clearcoatRoughness: 0.06 });
  const ebony = physical(0x0c0b0a, 0.3, { clearcoat: 0.4 });
  const maple = physical(0xd8b98c, 0.55);

  const body = new T.ExtrudeGeometry(bodyShape(), { depth: 0.026, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.004, bevelSegments: 5, curveSegments: 80 });
  body.rotateX(-Math.PI / 2);
  mesh(body, varnish, g, V(0, 0.009, 0));
  const topY = 0.009 + 0.026 + 0.009;

  // purfling: a thin dark ring just inside the edge
  const ring = bodyShape(0.007);
  ring.holes.push(bodyShape(0.0085));
  const purf = new T.ShapeGeometry(ring, 80);
  purf.rotateX(-Math.PI / 2);
  mesh(purf, ebony, g, V(0, topY + 0.0004, 0));
  // f-holes
  for (const side of [-1, 1]) {
    const f = new T.Shape();
    f.absellipse(0, 0, 0.034, 0.0028, 0, Math.PI * 2);
    const fg = new T.ShapeGeometry(f, 24);
    fg.rotateX(-Math.PI / 2);
    const m = mesh(fg, ebony, g, V(0.19, topY + 0.0004, side * 0.037));
    m.rotation.y = side * 0.18;
    for (const e of [-1, 1]) mesh(new T.CylinderGeometry(0.004, 0.004, 0.001, 12), ebony, g, V(0.19 + e * 0.033, topY + 0.0004, side * (0.037 - e * 0.006)));
  }

  // fingerboard, tapering from the nut to over the body
  const fb = new T.BoxGeometry(1, 1, 1, 8, 1, 1);
  const pos = fb.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getX(i) + 0.5; // 0 at the body end, 1 at the nut
    pos.setX(i, 0.2 + t * 0.27);
    pos.setZ(i, pos.getZ(i) * (0.043 - t * 0.019));
    pos.setY(i, topY + 0.012 + pos.getY(i) * 0.008 + (1 - t) * 0.006);
  }
  fb.computeVertexNormals();
  mesh(fb, ebony, g);
  // neck, pegbox, scroll, pegs
  mesh(new T.BoxGeometry(0.13, 0.03, 0.024), varnish, g, V(0.415, topY - 0.005, 0));
  mesh(new T.BoxGeometry(0.075, 0.03, 0.024), varnish, g, V(0.507, topY - 0.002, 0));
  mesh(new T.TorusGeometry(0.014, 0.008, 12, 28, Math.PI * 1.6), varnish, g, V(0.555, topY + 0.003, 0));
  mesh(new T.SphereGeometry(0.008, 14, 10), varnish, g, V(0.556, topY + 0.004, 0));
  for (const [x, side] of [[0.49, 1], [0.51, -1], [0.525, 1], [0.54, -1]]) {
    mesh(new T.CylinderGeometry(0.0035, 0.0035, 0.05, 10), ebony, g, V(x, topY, side * 0.02), [Math.PI / 2, 0, 0]);
    mesh(new T.BoxGeometry(0.014, 0.018, 0.005), ebony, g, V(x, topY, side * 0.046));
  }
  // bridge, tailpiece, chinrest
  mesh(new T.BoxGeometry(0.004, 0.032, 0.042), maple, g, V(0.19, topY + 0.016, 0));
  const tp = new T.Shape();
  tp.moveTo(0, -0.02); tp.lineTo(0.11, -0.011); tp.lineTo(0.11, 0.011); tp.lineTo(0, 0.02); tp.lineTo(0, -0.02);
  const tpg = new T.ExtrudeGeometry(tp, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
  tpg.rotateX(-Math.PI / 2);
  mesh(tpg, ebony, g, V(0.012, topY + 0.008, 0));
  mesh(new T.SphereGeometry(0.035, 20, 12), ebony, g, V(0.04, topY - 0.012, 0.045)).scale.set(1, 0.4, 0.8);
  // strings
  const steelStr = physical(0xcfd2d6, 0.25, { metalness: 1 });
  for (const s of [-1.5, -0.5, 0.5, 1.5]) {
    const a = V(0.12, topY + 0.016, s * 0.0045), b = V(0.19, topY + 0.032, s * 0.0055), c = V(0.47, topY + 0.02, s * 0.0045);
    rod(a, b, 0.0005, steelStr, g, 5);
    rod(b, c, 0.0005, steelStr, g, 5);
  }
  // the bow, alongside
  const pern = physical(0x3b1d0e, 0.35, { clearcoat: 0.6 });
  rod(V(-0.08, 0.006, 0.16), V(0.66, 0.006, 0.12), 0.0038, pern, g, 8);
  mesh(new T.BoxGeometry(0.045, 0.02, 0.012), ebony, g, V(-0.05, 0.012, 0.158));
  mesh(new T.BoxGeometry(0.69, 0.001, 0.009), physical(0xeee8da, 0.8), g, V(0.285, 0.014, 0.146), [0, Math.atan2(0.04, 0.74), 0]);

  g.position.set(-0.72, TOP, 0.12);
  g.rotation.y = 0.25;
  scene.add(g);
}

// ---------------------------------------------------------------- poker

// Chips as real chips: an edge with inlaid spots, faces with a rim and an
// inlay. Sides and faces are separate meshes so each gets its own texture.
const CHIP_R = 0.0195, CHIP_H = 0.0033;
const CHIPS = { white: ["#e9e4d8", "#2a4f9a"], red: ["#9e2119", "#efe9dc"], blue: ["#203f87", "#efe9dc"], green: ["#1d5e35", "#efe9dc"], black: ["#141416", "#efe9dc"] };

function chipStack(parent, x, z, n, kind, seed) {
  const [c, s] = CHIPS[kind];
  const r = rng(seed);
  const sides = [], faces = [];
  for (let i = 0; i < n; i++) {
    const dx = (r() - 0.5) * 0.0016, dz = (r() - 0.5) * 0.0016, turn = r() * Math.PI * 2;
    const y = TOP + CHIP_H / 2 + i * CHIP_H;
    const side = new T.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H * 0.97, 48, 1, true);
    side.rotateY(turn);
    side.translate(x + dx, y, z + dz);
    sides.push(side);
    if (i === n - 1) {
      // only the top chip's face shows
      const face = new T.CircleGeometry(CHIP_R, 48);
      face.rotateX(-Math.PI / 2);
      face.rotateY(turn);
      face.translate(x + dx, y + CHIP_H / 2, z + dz);
      faces.push(face);
    }
  }
  mesh(mergeGeometries(sides), physical(0xffffff, 0.4, { map: chipEdgeTexture(c, s), clearcoat: 0.3 }), parent);
  mesh(mergeGeometries(faces), physical(0xffffff, 0.4, { map: chipFaceTexture(c, s), clearcoat: 0.3 }), parent);
}

// A few stacks and two cards on the desk, between the keyboard and laptop.
function poker(scene) {
  chipStack(scene, 0.24, 0.16, 14, "red", 1);
  chipStack(scene, 0.282, 0.142, 9, "blue", 2);
  chipStack(scene, 0.262, 0.2, 6, "black", 3);
  chipStack(scene, 0.3, 0.19, 11, "white", 4);
  chipStack(scene, 0.215, 0.215, 3, "green", 5);
  // one material per mesh: the path tracer mixes up per-face material lists
  const stock = physical(0xf1ece1, 0.45);
  const card = (rank, suit, red, x, z, rot) => {
    const g = new T.Group();
    mesh(new RoundedBoxGeometry(0.0635, 0.0006, 0.0889, 1, 0.0003), stock, g, V(0, 0.0003, 0));
    mesh(new T.PlaneGeometry(0.0635, 0.0889), physical(0xffffff, 0.45, { map: cardTexture(rank, suit, red) }), g, V(0, 0.00062, 0), [-Math.PI / 2, 0, 0]);
    g.position.set(x, TOP, z);
    g.rotation.y = rot;
    scene.add(g);
  };
  card("A", "♠", false, 0.16, 0.29, 0.35);
  card("A", "♥", true, 0.205, 0.3, 0.12);
}

// ---------------------------------------------------------------- scene

// Everything is built facing +z, then the whole setup turns a quarter left
// (counterclockwise seen from above) to face the camera side-on.
const TURN = Math.PI / 2;

export function buildDesk() {
  const scene = new T.Scene();
  scene.background = new T.Color(0x000000);
  // the faintest sky, so edges the lamp misses aren't entirely lost
  const sky = new T.GradientEquirectTexture(64);
  sky.topColor.set(0x1a2236);
  sky.bottomColor.set(0x000000);
  sky.update();
  scene.environment = sky;
  scene.environmentIntensity = 0.06;

  const setup = new T.Group();
  setup.rotation.y = TURN;
  scene.add(setup);
  desk(setup);
  monitor(setup);
  laptop(setup);
  keyboard(setup);
  speaker(setup, -0.48, -0.2, 0.22);
  speaker(setup, 0.36, -0.22, -0.22);
  const light = lamp(setup);
  violin(setup);
  poker(setup);

  // floor: nearly black and matte, so the lamp's spill fades instead of
  // drawing a bright pool
  mesh(new T.PlaneGeometry(40, 40), physical(0x050506, 0.95), scene, V(0, 0, 0), [-Math.PI / 2, 0, 0]);
  // a little haze, so the cone of light shows
  const fog = new T.FogVolumeMaterial({ color: 0xffffff });
  fog.density = 0.004;
  mesh(new T.BoxGeometry(6, 2.2, 6), fog, scene, V(0, 1.1, 0));
  return { scene, light };
}

// Keep the whole scene in frame on tall screens by widening the vertical
// field of view until the horizontal one matches a 1.5:1 screen's.
export function fitCamera(cam, aspect) {
  const base = 22, wide = 1.5;
  cam.aspect = aspect;
  cam.fov = aspect >= wide ? base : Math.min(62, (2 * Math.atan((Math.tan((base * Math.PI) / 360) * wide) / aspect) * 180) / Math.PI);
  cam.updateProjectionMatrix();
}

export function makeCamera(aspect) {
  const cam = new T.PerspectiveCamera(22, aspect, 0.1, 100);
  const target = V(0.0, 0.5, 0.2).applyAxisAngle(V(0, 1, 0), TURN);
  const az = 0.95, el = 0.42, dist = 6.7;
  cam.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
  cam.lookAt(target);
  cam.userData.target = target;
  fitCamera(cam, aspect);
  return cam;
}
