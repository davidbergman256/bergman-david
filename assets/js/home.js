// The homepage: the desk, path traced live. The counter is the render's own
// convergence. Monte Carlo noise falls as 1/√n in the number of samples n,
// so the picture is 1 - 0.1/√n resolved: 90% at one sample, 99% at a
// hundred, 99.9% at ten thousand. Every further nine costs a hundred times
// the samples of the last, and the counter never reaches 100.

import * as T from "../vendor/three-pt.js";
import { buildDesk, makeCamera, fitCamera } from "./desk.js";

const canvasHost = document.querySelector("[data-scene]");
const counter = document.querySelector("[data-nines]");
const line = document.querySelector("[data-line]");
const LINE_AT = 1000; // samples per pixel before the line appears

function fidelity(n) {
  return 100 * (1 - 0.1 / Math.sqrt(Math.max(n, 1)));
}

// Truncated, never rounded up: the display must never say 100.
function format(n) {
  const f = fidelity(n);
  const decimals = Math.min(8, 1 + Math.floor(Math.log10(Math.max(n, 1)) / 2));
  const k = 10 ** decimals;
  return (Math.floor(f * k) / k).toFixed(decimals);
}

let shownLine = false;
function show(n) {
  counter.textContent = `${format(n)}%`;
  if (!shownLine && n >= LINE_AT) {
    shownLine = true;
    line.classList.add("is-shown");
  }
}

async function start() {
  const renderer = new T.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  // Every pixel costs a path per sample, so phones render at 1x.
  const coarse = matchMedia("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1 : 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = T.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  canvasHost.appendChild(renderer.domElement);

  const { scene } = buildDesk();
  const camera = makeCamera(innerWidth / innerHeight);
  const pt = new T.WebGLPathTracer(renderer);
  pt.renderDelay = 0;
  pt.minSamples = 0;
  pt.fadeDuration = 0;
  pt.bounces = 6;
  pt.multipleImportanceSampling = true;
  pt.tiles.set(2, 2);
  await pt.setSceneAsync(scene, camera);
  document.documentElement.classList.add("is-live");

  // Drag to turn the desk a little. Moving the camera throws the samples
  // away, so the counter falls back to 90% and has to climb again.
  const target = camera.userData.target;
  const base = new T.Spherical().setFromVector3(camera.position.clone().sub(target));
  let yaw = 0;
  let drag = null;
  canvasHost.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, yaw };
    canvasHost.setPointerCapture(e.pointerId);
  });
  canvasHost.addEventListener("pointerup", () => (drag = null));
  canvasHost.addEventListener("pointermove", (e) => {
    if (!drag) return;
    yaw = Math.max(-0.5, Math.min(0.5, drag.yaw - (e.clientX - drag.x) * 0.004));
    const s = base.clone();
    s.theta += yaw;
    camera.position.setFromSpherical(s).add(target);
    camera.lookAt(target);
    pt.updateCamera();
  });

  addEventListener("resize", () => {
    renderer.setSize(innerWidth, innerHeight);
    fitCamera(camera, innerWidth / innerHeight);
    pt.updateCamera();
  });

  const loop = () => {
    if (!document.hidden) {
      pt.renderSample();
      show(pt.samples);
    }
    requestAnimationFrame(loop);
  };
  loop();
}

// Without WebGL2: one frame rendered in advance, and its true count.
function fallback() {
  const still = document.querySelector("[data-still]");
  still.src = still.dataset.src;
  still.classList.add("is-shown");
  document.documentElement.classList.add("is-still");
  show(+still.dataset.samples);
}

show(1);
start().catch((err) => {
  console.warn("path tracer unavailable:", err);
  fallback();
});
