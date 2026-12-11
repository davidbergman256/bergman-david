// The desk, small in the dark. This file builds the desk and the camera and
// puts the scene together; each other part has its own file in ./scene/.
// Meters, y up. Built with the desk's front edge (where you'd sit) facing +z,
// then turned (TURN).

import { T, TOP, V, RoundedBoxGeometry, mergeGeometries, physical, canvasTexture, rng, mesh, rod, woodTexture } from "./scene/util.js";
import { monitorTexture, laptopTexture, GLOW } from "./scene/screens.js";
import { lamp } from "./scene/lamp.js";
import { violin } from "./scene/violin.js";
import { poker } from "./scene/poker.js";
import { notebook } from "./scene/notebook.js";
import { cables } from "./scene/cables.js";

// ---------------------------------------------------------------- the desk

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
  const screen = new T.MeshStandardMaterial({ color: 0x000000, roughness: 0.15, emissive: 0xffffff, emissiveMap: monitorTexture(), emissiveIntensity: GLOW.monitor });
  mesh(new T.PlaneGeometry(0.604, 0.342), screen, panel, V(0, 0.004, 0.0115)).userData.screen = "monitor";
  g.position.set(-0.05, 0, -0.2);
  g.userData.object = "monitor"; // for the homepage's object map (tools/render-desk/objects.js)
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
  const screen = new T.MeshStandardMaterial({ color: 0x000000, roughness: 0.15, emissive: 0xffffff, emissiveMap: laptopTexture(), emissiveIntensity: GLOW.laptop });
  mesh(new T.PlaneGeometry(0.29, 0.185), screen, lid, V(0, 0.105, 0.0005)).userData.screen = "laptop";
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
  // pushed back toward the monitor: the violin lies in front of it
  g.position.set(0.0, 0, 0.085);
  g.rotation.y = 0.04;
  scene.add(g);
}

// Returns its group; userData.drive lists the parts that move when it plays
// (the woofer's cone and dust cap), each with its z at rest.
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
  const drive = [
    mesh(cone, physical(0x2b2c2f, 0.6), g, V(0, wy, fz)),
    mesh(new T.SphereGeometry(0.016, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), physical(0x3a3b3f, 0.4), g, V(0, wy, fz - 0.016), [Math.PI / 2, 0, 0]),
  ];
  g.userData.drive = drive.map((m) => [m, m.position.z]);
  // tweeter
  mesh(new T.TorusGeometry(0.02, 0.004, 8, 30), physical(0x101012, 0.5), g, V(0, TOP + 0.178, fz));
  mesh(new T.SphereGeometry(0.014, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), physical(0xb7b9bd, 0.25, { metalness: 1 }), g, V(0, TOP + 0.178, fz), [Math.PI / 2, 0, 0]);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  g.userData.object = "speakers";
  scene.add(g);
  return g;
}

// ---------------------------------------------------------------- scene

// Everything is built facing +z, then the whole setup turns a quarter left
// (counterclockwise seen from above) to face the camera side-on.
const TURN = Math.PI / 2;

// Async because some parts load models from files.
export async function buildDesk() {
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
  const speakers = [speaker(setup, -0.48, -0.2, 0.22), speaker(setup, 0.36, -0.22, -0.22)];
  // the notebook lies open in the lamp's pool, in front of the left speaker
  const [light, fiddle, book] = await Promise.all([lamp(setup), violin(setup), notebook(setup, [-0.38, 0.15, 0.1])]);
  const chips = poker(setup);
  cables(setup);

  // What moves when the homepage's visitor points at it. Each takes how far
  // along its motion it is (0 is at rest, as the main picture shows it) and
  // moves the scene there; tools/render-desk/clips.js renders the steps.
  const pose = {
    // lifts off the desk, its scroll a little higher than its tail
    violin(t) {
      fiddle.position.y = TOP + 0.03 * t;
      fiddle.rotation.z = 0.03 * t;
    },
    // each stack splits: its lowest chips stay, the rest rise apart
    chips: chips.pose,
    // one page turning from the right side to the left (0…1)
    notebook: book.pose,
    // the woofers' cones, x meters out of their rest position
    cones(x) {
      for (const s of speakers) for (const [m, z] of s.userData.drive) m.position.z = z + x;
    },
  };
  // the things themselves, for finding where each is in the picture
  const parts = { violin: fiddle, chips: chips.pile, notebook: book.group, speakerLeft: speakers[0], speakerRight: speakers[1] };


  // floor: nearly black and matte, so the lamp's spill fades instead of
  // drawing a bright pool
  mesh(new T.PlaneGeometry(40, 40), physical(0x050506, 0.95), scene, V(0, 0, 0), [-Math.PI / 2, 0, 0]).userData.floor = true;
  // a little haze, so the cone of light shows. The renders take it out of
  // the scene for the lamp's pass and add it back smoothed: see
  // tools/render-desk/hazemap.js
  const fog = new T.FogVolumeMaterial({ color: 0xffffff });
  fog.density = 0.004;
  const haze = mesh(new T.BoxGeometry(6, 2.2, 6), fog, scene, V(0, 1.1, 0));
  return { scene, light, pose, parts, haze };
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
  // aimed so what the lamp and screens light (monitor, pool, laptop) sits
  // centered across the frame, a little above the middle (40% from the top)
  const target = V(0.0, 0.7, 0.12).applyAxisAngle(V(0, 1, 0), TURN);
  const az = 0.95, el = 0.42, dist = 4.5;
  cam.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
  cam.lookAt(target);
  cam.userData.target = target;
  fitCamera(cam, aspect);
  return cam;
}
