// The violin and its bow, lying on the desk.

import { T, TOP, V, RoundedBoxGeometry, mergeGeometries, physical, canvasTexture, rng, mesh, rod, woodTexture } from "./util.js";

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

export async function violin(scene) {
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

