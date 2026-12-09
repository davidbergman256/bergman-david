// The desk, floating in the dark: monitor, laptop, speakers, keyboard, a
// lamp, a violin on the floor, a poker case beside it. Meters, y up. The
// desk's front edge (where you'd sit) faces +z.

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

function editorTexture() {
  return canvasTexture(1280, 720, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = "#0d1016";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#11151d";
    g.fillRect(0, 0, 210, h);
    g.fillStyle = "#161b25";
    g.fillRect(0, 0, w, 34);
    for (let i = 0; i < 22; i++) {
      g.fillStyle = i === 6 ? "#2a3550" : "transparent";
      g.fillRect(0, 48 + i * 26, 210, 24);
      g.fillStyle = "#5b6478";
      g.fillRect(24 + (i % 4 === 0 ? 0 : 14), 56 + i * 26, 60 + r() * 90, 8);
    }
    const colors = ["#c8ccd6", "#7fb0f0", "#e2a566", "#9ccf8a", "#c792ea"];
    for (let line = 0; line < 30; line++) {
      const y = 56 + line * 22;
      let x = 250 + ((r() * 4) | 0) * 26;
      g.fillStyle = "#3a4254";
      g.fillRect(226, y, 14, 8);
      if (r() < 0.12) continue;
      const words = 1 + ((r() * 6) | 0);
      for (let k = 0; k < words; k++) {
        const len = 20 + r() * 90;
        g.fillStyle = colors[(r() * colors.length) | 0];
        g.fillRect(x, y, len, 9);
        x += len + 12;
      }
    }
    // a second pane: something drawn
    g.fillStyle = "#0a0c11";
    g.fillRect(860, 34, w - 860, h - 34);
    g.strokeStyle = "#e9dfc9";
    g.lineWidth = 2;
    g.globalAlpha = 0.85;
    for (let k = 0; k < 9; k++) {
      g.beginPath();
      const cx = 1070, cy = 360;
      for (let a = 0; a <= 6.3; a += 0.05) {
        const rr = 120 + 18 * Math.sin(a * 3 + k) + k * 6;
        g.lineTo(cx + Math.cos(a) * rr * 0.9, cy + Math.sin(a) * rr);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

function terminalTexture() {
  return canvasTexture(800, 520, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = "#0b0d10";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 20; i++) {
      const y = 24 + i * 24;
      g.fillStyle = i % 5 === 0 ? "#86c38a" : "#9aa3b2";
      g.fillRect(20, y, 12, 9);
      g.fillRect(44, y, 40 + r() * 420, 9);
    }
    g.fillStyle = "#e8e3d8";
    g.fillRect(44, 24 + 20 * 24, 14, 14);
  });
}

function chipTexture(color, spot) {
  return canvasTexture(256, 32, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.fillStyle = spot;
    for (let i = 0; i < 6; i++) g.fillRect((i + 0.25) * (w / 6), 0, w / 6 / 2.2, h);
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
  const screen = new T.MeshStandardMaterial({ color: 0x000000, roughness: 0.15, emissive: 0xffffff, emissiveMap: editorTexture(), emissiveIntensity: 1.6 });
  mesh(new T.PlaneGeometry(0.604, 0.342), screen, panel, V(0, 0.004, 0.0115));
  g.position.set(-0.05, 0, -0.2);
  scene.add(g);
}

function laptop(scene) {
  const g = new T.Group();
  const alu = physical(0xb9bcc2, 0.32, { metalness: 1 });
  const keysMat = physical(0x1c1d20, 0.6);
  mesh(new RoundedBoxGeometry(0.31, 0.012, 0.215, 2, 0.004), alu, g, V(0, TOP + 0.006, 0));
  mesh(new T.PlaneGeometry(0.27, 0.1), keysMat, g, V(0, TOP + 0.0122, -0.035), [-Math.PI / 2, 0, 0]);
  mesh(new T.PlaneGeometry(0.11, 0.07), physical(0xa9adb3, 0.25, { metalness: 1 }), g, V(0, TOP + 0.0122, 0.06), [-Math.PI / 2, 0, 0]);
  const lid = new T.Group();
  lid.position.set(0, TOP + 0.012, -0.1075);
  lid.rotation.x = -0.28;
  g.add(lid);
  mesh(new RoundedBoxGeometry(0.31, 0.205, 0.006, 2, 0.003), alu, lid, V(0, 0.1025, -0.003));
  const screen = new T.MeshStandardMaterial({ color: 0x000000, roughness: 0.15, emissive: 0xffffff, emissiveMap: terminalTexture(), emissiveIntensity: 1.0 });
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
  g.position.set(-0.08, 0, 0.17);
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

// An architect's lamp on the back left corner, its shade over the keyboard.
export const LAMP = { head: V(-0.42, 1.22, -0.02), aim: V(-0.1, TOP, 0.42) };

function lamp(scene) {
  const black = physical(0x18191c, 0.4, { metalness: 0.6 });
  const base = V(-0.68, TOP, -0.24);
  mesh(new T.CylinderGeometry(0.075, 0.08, 0.02, 40), black, scene, V(base.x, TOP + 0.01, base.z));
  const p0 = V(base.x, TOP + 0.03, base.z);
  const elbow = V(-0.62, TOP + 0.46, -0.3);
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
  mesh(new T.LatheGeometry(profile, 48), physical(0x203a31, 0.38, { metalness: 0.4, side: T.FrontSide }), shade);
  const inner = new T.LatheGeometry(profile.map((p) => new T.Vector2(p.x - 0.002, p.y)).reverse(), 48);
  mesh(inner, physical(0xe9e5dc, 0.7, { side: T.FrontSide }), shade);
  mesh(new T.CylinderGeometry(0.028, 0.028, 0.004, 32), physical(0x203a31, 0.38, { metalness: 0.4 }), shade, V(0, 0.03, 0));
  // bulb
  const bulb = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc58a, emissiveIntensity: 30 });
  mesh(new T.SphereGeometry(0.022, 24, 16), bulb, shade, V(0, -0.04, 0));

  const light = new T.SpotLight(0xffb77a, 16, 0, 0.9, 0.55, 2);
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

  g.position.set(-0.52, 0, 1.16);
  g.rotation.y = 0.3;
  scene.add(g);
}

// ---------------------------------------------------------------- poker

function pokerCase(scene) {
  const g = new T.Group();
  const alu = physical(0xc7cad0, 0.34, { metalness: 1 });
  const foam = physical(0x0c0c0e, 0.95);
  const W = 0.41, D = 0.23, H = 0.065, t = 0.004;
  mesh(new T.BoxGeometry(W, t, D), alu, g, V(0, t / 2, 0));
  mesh(new T.BoxGeometry(W, H, t), alu, g, V(0, H / 2, D / 2));
  mesh(new T.BoxGeometry(W, H, t), alu, g, V(0, H / 2, -D / 2));
  mesh(new T.BoxGeometry(t, H, D), alu, g, V(W / 2, H / 2, 0));
  mesh(new T.BoxGeometry(t, H, D), alu, g, V(-W / 2, H / 2, 0));
  mesh(new T.BoxGeometry(W - 2 * t, 0.002, D - 2 * t), foam, g, V(0, t + 0.001, 0));
  // lid, fallen open
  const lid = new T.Group();
  lid.position.set(0, H, -D / 2);
  lid.rotation.x = -2.4;
  g.add(lid);
  mesh(new T.BoxGeometry(W, t, D), alu, lid, V(0, 0.018, D / 2));
  mesh(new T.BoxGeometry(W, 0.02, t), alu, lid, V(0, 0.008, D));
  mesh(new T.BoxGeometry(W - 0.01, 0.003, D - 0.01), foam, lid, V(0, 0.0145, D / 2));
  // handle
  mesh(new T.TorusGeometry(0.04, 0.006, 8, 24, Math.PI), physical(0x111113, 0.6), g, V(0, H * 0.6, D / 2 + 0.012), [0, 0, 0]);

  // five rows of chips standing on edge, and a slot with two decks
  const colors = [["#e9e4d8", "#2a4f9a"], ["#b3261e", "#efe9dc"], ["#24489a", "#efe9dc"], ["#1f6b3a", "#efe9dc"], ["#141416", "#efe9dc"]];
  const chipGeo = new T.CylinderGeometry(0.0195, 0.0195, 0.0033, 22);
  chipGeo.rotateZ(Math.PI / 2);
  colors.forEach(([c, s], row) => {
    const geos = [];
    const z = -D / 2 + 0.03 + row * 0.04;
    for (let i = 0; i < 82; i++) {
      const cg = chipGeo.clone();
      cg.translate(-W / 2 + 0.012 + i * 0.00345, 0.024, z);
      geos.push(cg);
    }
    mesh(mergeGeometries(geos), physical(0xffffff, 0.45, { map: chipTexture(c, s) }), g);
  });
  mesh(new T.BoxGeometry(0.064, 0.02, 0.09), physical(0xb3261e, 0.5), g, V(0.158, 0.014, -0.05));
  mesh(new T.BoxGeometry(0.064, 0.02, 0.09), physical(0x24489a, 0.5), g, V(0.158, 0.014, 0.05));

  // a few stacks beside the case
  const stacks = [[0.3, 0.12, 11, 1], [0.34, 0.06, 7, 3], [0.27, 0.03, 5, 0]];
  for (const [x, z, n, ci] of stacks) {
    const [c, s] = colors[ci];
    const geos = [];
    for (let i = 0; i < n; i++) {
      const cg = new T.CylinderGeometry(0.0195, 0.0195, 0.0033, 22);
      cg.translate(x + (Math.sin(i * 7.1) * 0.0012), 0.00165 + i * 0.0034, z + Math.cos(i * 3.3) * 0.0012);
      geos.push(cg);
    }
    mesh(mergeGeometries(geos), physical(0xffffff, 0.45, { map: chipTexture(c, s) }), g);
  }
  g.position.set(0.42, 0, 1.38);
  g.rotation.y = -0.45;
  scene.add(g);
}

// ---------------------------------------------------------------- scene

export function buildDesk() {
  const scene = new T.Scene();
  scene.background = new T.Color(0x000000);
  // a faint night sky, so what the lamp misses still has an edge
  const sky = new T.GradientEquirectTexture(64);
  sky.topColor.set(0x1a2236);
  sky.bottomColor.set(0x000000);
  sky.update();
  scene.environment = sky;
  scene.environmentIntensity = 0.35;
  desk(scene);
  monitor(scene);
  laptop(scene);
  keyboard(scene);
  speaker(scene, -0.48, -0.2, 0.22);
  speaker(scene, 0.36, -0.22, -0.22);
  const light = lamp(scene);
  violin(scene);
  pokerCase(scene);

  // floor: dark, wide, lit only where the lamp reaches
  mesh(new T.PlaneGeometry(40, 40), physical(0x0e0f12, 0.85), scene, V(0, 0, 0), [-Math.PI / 2, 0, 0]);
  // haze, so the lamp's light shows in the air
  const fog = new T.FogVolumeMaterial({ color: 0xffffff });
  fog.density = 0.01;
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
  const target = V(0.0, 0.36, 0.68);
  const az = 0.95, el = 0.42, dist = 6.2;
  cam.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
  cam.lookAt(target);
  cam.userData.target = target;
  fitCamera(cam, aspect);
  return cam;
}
