// Poker: chip stacks and two cards on the desk.

import { T, TOP, V, RoundedBoxGeometry, mergeGeometries, physical, canvasTexture, rng, mesh, rod, woodTexture } from "./util.js";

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
export function poker(scene) {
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

