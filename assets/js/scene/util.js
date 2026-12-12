// Shared by every part of the scene. Meters, y up; the desk is built with
// its front edge (where you'd sit) facing +z, top at TOP.

import * as T from "../../vendor/three-pt.js";

export { T };
export const TOP = 0.775;
export const { RoundedBoxGeometry, mergeGeometries } = T;
export const V = (x, y, z) => new T.Vector3(x, y, z);

export function physical(color, roughness, extra = {}) {
  return new T.MeshPhysicalMaterial({ color, roughness, metalness: 0, ...extra });
}

export function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function mesh(geo, mat, parent, pos, rot) {
  const m = new T.Mesh(geo, mat);
  if (pos) m.position.copy(pos);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  return m;
}

// A cylinder from a to b.
export function rod(a, b, r, mat, parent, segs = 12) {
  const d = new T.Vector3().subVectors(b, a);
  const g = new T.CylinderGeometry(r, r, d.length(), segs);
  const m = new T.Mesh(g, mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  parent.add(m);
  return m;
}

export function woodTexture(base, dark, seed, lines = 140) {
  // drawn twice the size it was designed at, for a closer look
  return canvasTexture(2048, 1024, (g) => {
    const w = 1024, h = 512;
    g.scale(2, 2);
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

