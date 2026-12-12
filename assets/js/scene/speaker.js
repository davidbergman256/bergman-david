// A small studio monitor: an oak cabinet, a black baffle, a pale paper
// woofer in a rubber surround with a metal trim ring, and a dome tweeter in
// a shallow horn. Built facing +z, standing on the desk.
//
// The woofer moves: drive(x) puts its cone x meters out of rest (negative:
// pulled in). The cone and its dust cap move as one piece; the surround's
// inner edge goes with them and its outer edge stays on the baffle, so the
// roll flexes as rubber does.

import { T, TOP, V, RoundedBoxGeometry, physical, mesh, woodTexture } from "./util.js";

const W = 0.18, H = 0.29, D = 0.215, FEET = 0.004;
const CONE = 0.056; // the cone's radius at its rim
const ROLL = 0.014; // the surround's width
const WOOFER_Y = 0.103, TWEETER_Y = 0.231; // their centers, up from the cabinet's foot

// A shape turned about the speaker's axis: [radius, how far out of the baffle].
function turned(points, segments = 64) {
  const g = new T.LatheGeometry(points.map(([r, z]) => new T.Vector2(r, z)), segments);
  g.rotateX(Math.PI / 2);
  return g;
}

// The surround: half a roll of rubber from the baffle (its outer edge) to
// the cone's rim, x meters out.
function surround(x) {
  const N = 10, mid = CONE + ROLL / 2, points = [];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI;
    points.push([mid + (ROLL / 2) * Math.cos(a), 0.0008 + (k / N) * x + 0.005 * Math.sin(a)]);
  }
  return turned(points);
}

// Returns the speaker's group. Its userData has `woofer`, the group of the
// parts around the cone (to find where the motion is in the picture), and
// `drive`, the function that moves the cone.
export function speaker(scene, x, z, rotY) {
  const g = new T.Group();
  const oak = physical(0xffffff, 0.5, { map: woodTexture("#a8784a", "#5a3a1e", 9, 90) });
  const baffle = physical(0x121214, 0.55);
  const rubber = physical(0x0c0c0d, 0.42, { side: T.DoubleSide });
  const paper = physical(0xe4dfd3, 0.82);
  const trim = physical(0x55585e, 0.3, { metalness: 1, side: T.DoubleSide });
  const y0 = TOP + FEET, front = D / 2 + 0.006;

  mesh(new RoundedBoxGeometry(W, H, D, 3, 0.008), oak, g, V(0, y0 + H / 2, 0));
  mesh(new RoundedBoxGeometry(W - 0.012, H - 0.012, 0.012, 3, 0.005), baffle, g, V(0, y0 + H / 2, D / 2));
  for (const fx of [-1, 1]) for (const fz of [-1, 1]) mesh(new T.CylinderGeometry(0.009, 0.009, FEET, 16), rubber, g, V(fx * (W / 2 - 0.02), TOP + FEET / 2, fz * (D / 2 - 0.02)));

  // the woofer
  const woofer = new T.Group();
  woofer.position.set(0, y0 + WOOFER_Y, front);
  g.add(woofer);
  mesh(turned([[CONE + ROLL - 0.0005, 0], [CONE + ROLL + 0.0005, 0.0032], [CONE + ROLL + 0.0068, 0.0032], [CONE + ROLL + 0.0085, 0]]), trim, woofer);
  // six socket screws hold the trim ring down
  const screw = physical(0x1c1d20, 0.35, { metalness: 1 });
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2, r = CONE + ROLL + 0.0037;
    mesh(new T.CylinderGeometry(0.0021, 0.0021, 0.0012, 12), screw, woofer, V(r * Math.cos(a), r * Math.sin(a), 0.0036), [Math.PI / 2, 0, 0]);
  }
  const roll = mesh(surround(0), rubber, woofer);
  // the cone, a little hollow, and the dome over its middle
  const cone = mesh(turned([[CONE, 0.0008], [0.048, -0.0068], [0.04, -0.0142], [0.031, -0.021], [0.022, -0.027]]), paper, woofer);
  cone.material.side = T.DoubleSide;
  const capR = 0.035, capA = Math.asin(0.0225 / capR); // a shallow dome, 45 mm across
  const cap = mesh(new T.SphereGeometry(capR, 32, 12, 0, Math.PI * 2, 0, capA), physical(0xefeae0, 0.6), woofer, V(0, 0, -0.027 - capR * Math.cos(capA) + 0.0005), [Math.PI / 2, 0, 0]);
  const rest = [cone.position.z, cap.position.z];

  // the tweeter: a soft dome at the bottom of a shallow horn
  const tweeter = new T.Group();
  tweeter.position.set(0, y0 + TWEETER_Y, front);
  g.add(tweeter);
  mesh(turned([[0.042, 0], [0.04, 0.0014], [0.033, -0.0018], [0.025, -0.006], [0.0185, -0.0098], [0.016, -0.0105]]), physical(0x18181a, 0.38), tweeter).material.side = T.DoubleSide;
  mesh(new T.SphereGeometry(0.016, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.4), physical(0x2a2b2e, 0.35, { sheen: 0.6, sheenRoughness: 0.4 }), tweeter, V(0, 0, -0.0148), [Math.PI / 2, 0, 0]);
  // and four its horn's flange
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2;
    mesh(new T.CylinderGeometry(0.0019, 0.0019, 0.001, 12), screw, tweeter, V(0.0375 * Math.cos(a), 0.0375 * Math.sin(a), 0.0012), [Math.PI / 2, 0, 0]);
  }

  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  g.userData.object = "speakers"; // for the homepage's object map
  g.userData.woofer = woofer;
  // the woofer's rim, and its cone's at its furthest out: what a crop of the
  // moving part has to hold (tools/render-desk/clips.js)
  woofer.userData.outline = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 24) * Math.PI, far = i % 2;
    const r = far ? CONE + ROLL : CONE + ROLL + 0.0085;
    return V(r * Math.cos(a), r * Math.sin(a), far ? 0.016 : 0);
  });
  g.userData.drive = (out) => {
    cone.position.z = rest[0] + out;
    cap.position.z = rest[1] + out;
    roll.geometry.dispose();
    roll.geometry = surround(out);
  };
  scene.add(g);
  return g;
}
