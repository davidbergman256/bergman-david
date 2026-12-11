// Makes the lamp's haze map (see hazemap.js for why there is one): traces
// the lamp's pass at a quarter of the picture's size twice, with the haze
// and without, takes the difference, blurs it, and saves it through
// serve.mjs as tools/render-desk/haze.bin. Run before the main render and
// the clips, and again whenever the scene or the camera changes.
// The difference also holds the two renders' noise, most of it on brightly
// lit surfaces. The blur would spread that into the dark beside them, where
// it shows, so each pixel counts for less the noisier its surface is.
// ?samples=N  samples with the haze (default 65536: the dots need them)
// ?base=N     samples without it (default 16384)
// ?sigma=N    the blur, in the map's pixels (default 3: 12 of the picture's)
// ?reuse      skips the tracing and blurs the last run's difference again
//             (previews/haze-raw.bin), to try another sigma
// ?clearcoat=off  as in render.js; use it if the main render does

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { only } from "/assets/js/scene/passes.js";
import { HAZE, pack } from "./hazemap.js";

const log = (msg) => fetch("/log", { method: "POST", body: `[haze] ${msg}` }).catch(() => {});
const fail = (e) => {
  log(`error: ${e?.message ?? e}`);
  document.title = "failed";
};
addEventListener("error", (e) => fail(e.message));
addEventListener("unhandledrejection", (e) => fail(e.reason));

const params = new URLSearchParams(location.search);
const SAMPLES = +(params.get("samples") ?? 65536), BASE = +(params.get("base") ?? 16384);
const SIGMA = +(params.get("sigma") ?? 3);
// Samples are added up in the tracer a batch at a time and the batches
// averaged here, in more digits than the tracer keeps.
const BATCH = Math.min(1024, SAMPLES, BASE);
const { w: W, h: H } = HAZE;
const status = document.getElementById("status");
const t0 = performance.now();
const seconds = () => ((performance.now() - t0) / 1000).toFixed(0);

const put = async (name, body) => {
  const r = await fetch(`/save/${name}`, { method: "PUT", body });
  if (!r.ok) throw new Error(`save ${name}: ${r.status}`);
};

// What the haze adds to the lamp's pass, and how noisy each pixel is
// without it: R, G, B and the variance, bottom row first as the tracer has
// it.
async function traced() {
  const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  document.body.appendChild(renderer.domElement);
  const { scene, light, haze } = await buildDesk();
  const camera = makeCamera(W / H);
  if (params.get("clearcoat") === "off") scene.traverse((o) => o.isMesh && o.material.clearcoat && (o.material.clearcoat = 0));
  only(scene, light, "lamp");

  const pt = new T.WebGLPathTracer(renderer);
  pt.renderDelay = 0;
  pt.minSamples = 0;
  pt.fadeDuration = 0;
  pt.bounces = 6;
  pt.multipleImportanceSampling = true;
  pt.tiles.set(1, 1);
  pt.textureSize.set(2048, 2048);
  const gl = renderer.getContext();
  const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  const floats = new Float32Array(W * H * 4);

  async function trace(withHaze, samples) {
    const what = withHaze ? "with the haze" : "without the haze";
    if (withHaze) scene.add(haze);
    else scene.remove(haze);
    pt.setScene(scene, camera);
    pt.renderSample();
    while (pt.isCompiling) {
      await new Promise((r) => setTimeout(r, 50));
      pt.renderSample();
    }
    const sum = new Float64Array(W * H * 3), squares = new Float64Array(W * H);
    const batches = Math.ceil(samples / BATCH);
    let first = null;
    for (let b = 0; b < batches; b++) {
      pt.reset();
      while (pt.samples < BATCH - 1e-6) {
        if (gl.isContextLost()) throw new Error("WebGL context lost");
        pt.renderSample();
        gl.finish();
        if (pt.samples % 8 < 1) await tick();
      }
      if (pt.target.texture.type !== T.FloatType) throw new Error("the tracer's target isn't float");
      renderer.readRenderTargetPixels(pt.target, 0, 0, W, H, floats);
      // Averaging batches only helps if each is a different set of samples.
      if (b === 0) first = floats.slice();
      else if (b === 1 && floats.every((x, i) => x === first[i])) throw new Error("the second batch came out the same as the first");
      for (let i = 0, j = 0; i < floats.length; i += 4, j += 3) {
        sum[j] += floats[i];
        sum[j + 1] += floats[i + 1];
        sum[j + 2] += floats[i + 2];
        squares[j / 3] += floats[i] ** 2 + floats[i + 1] ** 2 + floats[i + 2] ** 2;
      }
      status.textContent = `${what}: ${(b + 1) * BATCH} / ${batches * BATCH} samples · ${seconds()} s`;
      if ((b + 1) % 8 === 0 || b + 1 === batches) log(`${what}: ${(b + 1) * BATCH} samples at ${seconds()} s`);
    }
    for (let i = 0; i < sum.length; i++) sum[i] /= batches;
    // the variance of the mean, from how the batches differ
    const variance = squares.map((sq, p) => Math.max(0, sq / batches - (sum[p * 3] ** 2 + sum[p * 3 + 1] ** 2 + sum[p * 3 + 2] ** 2)) / Math.max(1, batches - 1));
    return { mean: sum, variance };
  }

  const fogged = await trace(true, SAMPLES), clear = await trace(false, BASE);
  const raw = new Float32Array(W * H * 4);
  for (let p = 0; p < W * H; p++) {
    for (let k = 0; k < 3; k++) raw[p * 4 + k] = fogged.mean[p * 3 + k] - clear.mean[p * 3 + k];
    raw[p * 4 + 3] = clear.variance[p];
  }
  await put("haze-raw.bin", raw);
  return raw;
}

// A Gaussian blur of four numbers a pixel, across then down, holding the
// edges.
function blur(src, sigma) {
  if (!(sigma > 0)) return src;
  const r = Math.ceil(sigma * 3), kernel = [];
  let total = 0;
  for (let i = -r; i <= r; i++) total += kernel[i + r] = Math.exp((-i * i) / (2 * sigma * sigma));
  const pass = (from, dx, dy) => {
    const to = new Float32Array(from.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        for (let k = 0; k < 4; k++) {
          let sum = 0;
          for (let i = -r; i <= r; i++) {
            const xx = Math.min(W - 1, Math.max(0, x + i * dx)), yy = Math.min(H - 1, Math.max(0, y + i * dy));
            sum += from[(yy * W + xx) * 4 + k] * kernel[i + r];
          }
          to[(y * W + x) * 4 + k] = sum / total;
        }
    return to;
  };
  return pass(pass(src, 1, 0), 0, 1);
}

let raw;
if (params.has("reuse")) {
  const r = await fetch("/tools/render-desk/previews/haze-raw.bin", { cache: "no-store" });
  if (!r.ok) throw new Error("no previews/haze-raw.bin to reuse");
  raw = new Float32Array(await r.arrayBuffer());
  if (raw.length !== W * H * 4) throw new Error("previews/haze-raw.bin is the wrong size");
} else {
  log(`start: ${W}×${H}, ${SAMPLES} samples with the haze, ${BASE} without, blur ${SIGMA}`);
  raw = await traced();
}

// Blurred with each pixel weighted by how quiet its surface is (QUIET is
// the noise, squared, below which pixels count the same), then nothing
// below zero (the haze also dims what is behind it a touch, which the
// lamp's pass can do without), top row first. Where nearly every pixel
// around is noisy (the lit desk top: the blurred weight is under SURE)
// there is nothing to go on, and the haze is left out: against light that
// bright it wouldn't show.
const QUIET = 1e-6, SURE = [0.02, 0.2];
const weighted = new Float32Array(raw.length);
for (let p = 0; p < W * H; p++) {
  const weight = QUIET / (raw[p * 4 + 3] + QUIET);
  for (let k = 0; k < 3; k++) weighted[p * 4 + k] = raw[p * 4 + k] * weight;
  weighted[p * 4 + 3] = weight;
}
const smooth = blur(weighted, SIGMA);
for (let p = 0; p < W * H; p++) {
  const t = Math.min(1, Math.max(0, (smooth[p * 4 + 3] - SURE[0]) / (SURE[1] - SURE[0])));
  for (let k = 0; k < 3; k++) smooth[p * 4 + k] *= (t * t * (3 - 2 * t)) / Math.max(smooth[p * 4 + 3], 1e-12);
}
const codes = new Uint16Array(W * H * 3);
let sum = 0, peak = 0;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++)
    for (let k = 0; k < 3; k++) {
      const v = Math.max(0, smooth[((H - 1 - y) * W + x) * 4 + k]);
      codes[(y * W + x) * 3 + k] = pack(v);
      sum += v;
      peak = Math.max(peak, v);
    }
await put("haze.bin", codes);
status.textContent = `done: mean ${(sum / codes.length).toFixed(5)}, peak ${peak.toFixed(3)}, ${seconds()} s`;
log(status.textContent);
document.title = "done";
