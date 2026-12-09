// Path traces the desk once, at 1920 × 1280, and saves the frame at every
// checkpoint (1, 2, 4 … 4096 samples) through serve.mjs. The homepage plays
// these back. Re-run after changing the scene in assets/js/desk.js.
// ?to=N stops after checkpoint N (for a quick check).

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { CHECKPOINTS } from "/assets/js/playback.js";

const W = 1920, H = 1280;
const status = document.getElementById("status");
const stopAt = +(new URLSearchParams(location.search).get("to") ?? CHECKPOINTS.at(-1));
const todo = CHECKPOINTS.filter((n) => n <= stopAt);

// WebP quality: the noisy early frames barely compress, so they get less.
const quality = (n) => (n < 16 ? 0.6 : n < 256 ? 0.72 : 0.82);

const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = T.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const { scene } = buildDesk();
const camera = makeCamera(W / H);
const pt = new T.WebGLPathTracer(renderer);
pt.renderDelay = 0;
pt.minSamples = 0;
pt.fadeDuration = 0;
pt.bounces = 6;
pt.multipleImportanceSampling = true;
pt.tiles.set(4, 4); // small GPU jobs (1/16 of the frame each), so none runs long enough to reset the GPU
pt.setScene(scene, camera);

const gl = renderer.getContext();
// If the GPU drops the context, stop rather than save blank frames.
let lost = false;
renderer.domElement.addEventListener("webglcontextlost", () => (lost = true));
const save = (n) =>
  new Promise((resolve, reject) =>
    renderer.domElement.toBlob(async (blob) => {
      try {
        const name = `${String(n).padStart(4, "0")}.webp`;
        const r = await fetch(`/save/${name}`, { method: "PUT", body: blob });
        if (!r.ok) throw new Error(`save ${name}: ${r.status}`);
        resolve(blob.size);
      } catch (e) {
        reject(e);
      }
    }, "image/webp", quality(n)),
  );

// A MessageChannel tick keeps rendering when the tab is in the background
// (requestAnimationFrame stops there); gl.finish() after each tile keeps the
// GPU queue short so the machine stays usable.
const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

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
  bytes += await save(n);
}
status.textContent = `done: ${todo.length} frames, ${(bytes / 1024 / 1024).toFixed(2)} MB, ${((performance.now() - t0) / 1000).toFixed(0)} s`;
document.title = "done";
