// A cheap, interactive look at the desk scene for working out layout and
// details: ordinary rasterized rendering, drawn only when the view changes.
// Same scene code as the path-traced render (assets/js/desk.js), so every
// change here carries over; only the lighting is approximate.
// The frame is 3:2, like the homepage. Reloads itself when the scene changes
// and keeps the camera where it was.
//
// Snapshot mode, for headless screenshots (tools/render-desk/snap.sh):
//   ?snap&pos=x,y,z&target=x,y,z&light=work|lamp
// world coordinates (the desk is turned: its front faces +x); without pos
// and target, the homepage view. No sharing, no reloading; sets
// document.title to "ready" once drawn.
const params = new URLSearchParams(location.search);
const SNAP = params.has("snap");
const vec = (k) => (params.get(k) ? params.get(k).split(",").map(Number) : null);
if (SNAP) {
  // show errors in the screenshot itself
  const fail = (msg) => (document.body.innerHTML = `<pre style="color:#f66;font:16px Menlo;white-space:pre-wrap;padding:20px">${msg}</pre>`);
  addEventListener("error", (e) => fail(`error: ${e.message}\n${e.filename}:${e.lineno}`));
  addEventListener("unhandledrejection", (e) => fail(`error: ${e.reason?.stack ?? e.reason}`));
}

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";

const log = (msg) => fetch("/log", { method: "POST", body: `[model] ${msg}` }).catch(() => {});
addEventListener("error", (e) => log(`error: ${e.message}`));

const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = T.AgXToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const { scene, light } = await buildDesk();
scene.traverse((o) => {
  if (!o.isMesh) return;
  if (o.material.isFogVolumeMaterial) o.visible = false; // the haze only means something path traced
  o.castShadow = o.receiveShadow = true;
});
light.castShadow = true;
light.shadow.mapSize.set(2048, 2048);
light.shadow.bias = -0.0004;
light.shadow.camera.near = 0.05;

// A dim light from everywhere, so what the lamp misses can still be seen.
const work = new T.HemisphereLight(0xdfe6ff, 0x302a24, 0.9);
scene.add(work);

// ------------------------------------------------------------ camera

const hero = makeCamera(1.5);
const camera = hero.clone();
const target = hero.userData.target.clone();
const saved = SNAP
  ? { position: vec("pos") ?? hero.position.toArray(), target: vec("target") ?? hero.userData.target.toArray(), work: params.get("light") !== "lamp" }
  : JSON.parse(sessionStorage.getItem("deskView") ?? "null");
if (saved) {
  camera.position.fromArray(saved.position);
  target.fromArray(saved.target);
  work.visible = saved.work;
}
camera.lookAt(target);

function remember() {
  if (SNAP) return;
  sessionStorage.setItem("deskView", JSON.stringify({ position: camera.position.toArray(), target: target.toArray(), work: work.visible }));
}

// ------------------------------------------------------------ drawing

let queued = false;
function draw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    renderer.render(scene, camera);
  });
}

function fit() {
  const w = SNAP ? innerWidth : Math.min(innerWidth, (innerHeight - 30) * 1.5);
  renderer.setSize(w, w / 1.5);
  draw();
}
addEventListener("resize", fit);
fit();

// ------------------------------------------------------------ controls

const canvas = renderer.domElement;
let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointerup", () => {
  drag = null;
  remember();
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  const offset = camera.position.clone().sub(target);
  if (drag.pan) {
    const k = offset.length() * 0.0012;
    const right = new T.Vector3().setFromMatrixColumn(camera.matrix, 0);
    const up = new T.Vector3().setFromMatrixColumn(camera.matrix, 1);
    const move = right.multiplyScalar(-dx * k).add(up.multiplyScalar(dy * k));
    camera.position.add(move);
    target.add(move);
  } else {
    const s = new T.Spherical().setFromVector3(offset);
    s.theta -= dx * 0.006;
    s.phi = Math.min(Math.PI / 2 - 0.02, Math.max(0.05, s.phi - dy * 0.006));
    camera.position.copy(target).add(offset.setFromSpherical(s));
  }
  camera.lookAt(target);
  draw();
});
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const offset = camera.position.clone().sub(target);
    offset.multiplyScalar(Math.min(1.5, Math.max(0.5, 1 + e.deltaY * 0.001)));
    if (offset.length() > 0.15 && offset.length() < 40) camera.position.copy(target).add(offset);
    draw();
    remember();
  },
  { passive: false },
);

const flash = (msg) => {
  const el = document.getElementById("flash");
  el.textContent = msg;
  el.style.opacity = 1;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (el.style.opacity = 0), 1600);
};

addEventListener("keydown", async (e) => {
  const k = e.key.toLowerCase();
  if (k === "h") {
    camera.position.copy(hero.position);
    target.copy(hero.userData.target);
    camera.lookAt(target);
    flash("homepage view");
  } else if (k === "l") {
    work.visible = !work.visible;
    flash(work.visible ? "work light" : "lamp only");
  } else if (k === "s") {
    await share("shared by David");
    flash("sent to Claude");
  } else return;
  remember();
  draw();
});

// ------------------------------------------------------------ sharing

// Saves what's on screen for Claude to look at (previews/view-latest.png).
async function share(note) {
  renderer.render(scene, camera);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  await fetch("/save/view.png", { method: "PUT", body: blob });
  const p = camera.position.toArray().map((v) => +v.toFixed(3));
  const t = target.toArray().map((v) => +v.toFixed(3));
  log(`${note}: camera ${JSON.stringify(p)} target ${JSON.stringify(t)} ${work.visible ? "work light" : "lamp only"}`);
}

if (SNAP) {
  document.getElementById("help").remove();
  renderer.render(scene, camera);
  requestAnimationFrame(() => (document.title = "ready"));
  throw "snapshot mode: done"; // stop here: no sharing, no reloading
}

// After every scene change, send the current view, so Claude sees the result.
setTimeout(() => share("after reload"), 300);

// Reload when the scene changes.
const version = () => fetch("/scene-version", { cache: "no-store" }).then((r) => r.text());
const start = await version();
setInterval(async () => {
  if ((await version().catch(() => start)) !== start) location.reload();
}, 1000);
