// Path traces the desk once, at 1920 × 1280, and saves the frame at every
// checkpoint (1, 2, 4 … 4096 samples) through serve.mjs. The homepage plays
// these back. Re-run after changing the scene in assets/js/desk.js.
// ?to=N stops after checkpoint N (for a quick check).
// ?preview renders 64 samples at half size, saves it as a preview, and
// reloads by itself whenever the scene changes.

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { CHECKPOINTS } from "/assets/js/playback.js";

// Report to the server's console, so whoever runs it can follow along.
const log = (msg) => fetch("/log", { method: "POST", body: String(msg) }).catch(() => {});
addEventListener("error", (e) => log(`error: ${e.message}`));
addEventListener("unhandledrejection", (e) => log(`error: ${e.reason?.message ?? e.reason}`));
for (const level of ["error", "warn"]) {
  const orig = console[level].bind(console);
  console[level] = (...args) => {
    orig(...args);
    const text = args.map((x) => (x instanceof Error ? x.message : String(x))).join(" ");
    if (!/deprecated|has been replaced/.test(text)) log(`console.${level}: ${text}`);
  };
}

const params = new URLSearchParams(location.search);
const PREVIEW = params.has("preview");
const W = PREVIEW ? 960 : 1920, H = PREVIEW ? 640 : 1280;
const status = document.getElementById("status");
const stopAt = +(params.get("to") ?? (PREVIEW ? 64 : CHECKPOINTS.at(-1)));
const todo = PREVIEW ? [stopAt] : CHECKPOINTS.filter((n) => n <= stopAt);
const sceneVersion = () => fetch("/scene-version", { cache: "no-store" }).then((r) => r.text());
const startVersion = PREVIEW ? await sceneVersion() : null;

// WebP quality: the noisy early frames barely compress, so they get less.
const quality = (n) => (n < 16 ? 0.6 : n < 256 ? 0.72 : 0.82);

const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = T.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const { scene } = await buildDesk();
const camera = makeCamera(W / H);
const pt = new T.WebGLPathTracer(renderer);
pt.renderDelay = 0;
pt.minSamples = 0;
pt.fadeDuration = 0;
pt.bounces = 6;
pt.multipleImportanceSampling = true;
pt.tiles.set(4, 4);
pt.textureSize.set(2048, 2048); // every texture is resized to this; the screens need the detail // small GPU jobs (1/16 of the frame each), so none runs long enough to reset the GPU
pt.setScene(scene, camera);

const gl = renderer.getContext();
// If the GPU drops the context, stop rather than save blank frames.
let lost = false;
renderer.domElement.addEventListener("webglcontextlost", () => (lost = true));
const save = (n) =>
  new Promise((resolve, reject) =>
    renderer.domElement.toBlob(async (blob) => {
      try {
        const name = PREVIEW ? "preview.webp" : `${String(n).padStart(4, "0")}.webp`;
        const r = await fetch(`/save/${name}`, { method: "PUT", body: blob });
        if (!r.ok) throw new Error(`save ${name}: ${r.status}`);
        resolve(blob.size);
      } catch (e) {
        reject(e);
      }
    }, "image/webp", PREVIEW ? 0.9 : quality(n)),
  );

// A MessageChannel tick keeps rendering when the tab is in the background
// (requestAnimationFrame stops there); gl.finish() after each tile keeps the
// GPU queue short so the machine stays usable.
const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

// Mean of the canvas, 0–1, from a small copy: a blank frame reads ~0.
function meanBrightness() {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 64;
  const g = c.getContext("2d");
  g.drawImage(renderer.domElement, 0, 0, 96, 64);
  const d = g.getImageData(0, 0, 96, 64).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
  return sum / (d.length / 4) / 765;
}

log(`start ${PREVIEW ? "preview" : "full render"} ${W}×${H}, to ${stopAt} samples`);

// The shaders compile in parallel. Until they're ready the tracer counts
// samples without drawing any, so wait for them, then start from zero.
status.textContent = "compiling shaders…";
pt.renderSample();
while (pt.isCompiling) {
  await new Promise((r) => setTimeout(r, 50));
  pt.renderSample();
}
pt.reset();
const t0 = performance.now();
let bytes = 0;
for (const n of todo) {
  while (pt.samples < n - 1e-6) {
    if (lost || gl.isContextLost()) {
      status.textContent = `failed: the GPU dropped the WebGL context at ${pt.samples.toFixed(2)} samples. Close other GPU-heavy tabs and reload.`;
      document.title = "failed";
      throw new Error("WebGL context lost");
    }
    pt.renderSample();
    gl.finish();
    await tick();
    status.textContent = `${pt.samples.toFixed(2)} / ${stopAt} samples · ${((performance.now() - t0) / 1000).toFixed(0)} s`;
  }
  if (lost || gl.isContextLost()) throw new Error("WebGL context lost");
  const mean = meanBrightness();
  log(`rendered ${n} samples in ${((performance.now() - t0) / 1000).toFixed(1)} s, mean brightness ${mean.toFixed(4)}`);
  // A frame this dark means nothing was drawn: don't keep it.
  if (mean < 0.002) {
    log("blank frame, not saved");
    if (PREVIEW) location.reload();
    throw new Error("blank frame");
  }
  bytes += await save(n);
}
status.textContent = `done: ${todo.length} frames, ${(bytes / 1024 / 1024).toFixed(2)} MB, ${((performance.now() - t0) / 1000).toFixed(0)} s`;
document.title = "done";

// Previews: wait for the next change to the scene, then render it again.
if (PREVIEW) {
  status.textContent += " · waiting for changes";
  setInterval(async () => {
    if ((await sceneVersion()) !== startVersion) location.reload();
  }, 1000);
}
