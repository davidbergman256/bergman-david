// Path traces the desk at 2880 × 1920, once per group of light sources (the
// passes: see assets/js/light.js), and saves each pass at every checkpoint
// (its first sample, and 4096: playback.js) through serve.mjs, in linear
// light, at each size the page uses (sizes.js: the smaller ones are the
// traced picture averaged down). The homepage adds the passes up and brings
// the picture in from the first to the last. It also saves still.webp: the
// last checkpoint with every light on, tone mapped, for where the page
// can't do the adding. Re-run after changing the scene in assets/js/desk.js.
// The lamp's pass is traced without the haze, which is added from a map
// made beforehand (haze.html: see hazemap.js).
// ?to=N stops after checkpoint N (for a quick check).
// ?pass=NAME renders only that pass (the still then takes the other passes
// from the frames already saved).
// ?nostill leaves the still alone (a pass rendered on a machine that
// hasn't the others: make the still afterwards with still.html).
// ?preview renders 64 samples at half size with every light on, saves it as
// a preview, and reloads by itself whenever the scene changes. With
// ?crop=x,y,w,h it renders that part of the picture at full size instead
// (x, y, w, h in the 1920 × 1280 picture's pixels; ?zoom=1.5 for the size
// the full render traces), ?samples=N sets its samples, and
// ?pose=NAME:VALUE puts a thing at a step of its motion first.
// ?clearcoat=off renders without any material's clear coat. On this Mac's
// GPU (Chrome's Metal backend, Apple M5) materials with a clear coat (the
// desk top, the violin) have come out black; in software rendering
// (--use-angle=swiftshader) they are right, but that takes hours.

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { CHECKPOINTS, FIRST } from "/assets/js/playback.js";
import { PASSES, SIZES, encode, decode, agx, srgb } from "/assets/js/light.js";
import { FRAME } from "/assets/js/clips.js";
import { only } from "/assets/js/scene/passes.js";
import { hazeFor, loadHaze } from "./hazemap.js";
import { PER_FRAME, shrinks, shrink, despeckle, screens } from "./sizes.js";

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
// a preview of one part of the picture at full size: ?crop=x,y,w,h, in the
// picture's pixels, and ?pose=chips:1,cones:0.009 to look at a step of a motion
const crop = PREVIEW && params.has("crop") ? params.get("crop").split(",").map(Number) : null;
const ZOOM = +(params.get("zoom") ?? 1);
// how many traced pixels make one of the 1920 × 1280 picture's
const PER = crop ? ZOOM : PREVIEW ? 0.5 : PER_FRAME;
const W = (crop ? crop[2] : FRAME.w) * PER, H = (crop ? crop[3] : FRAME.h) * PER;
const status = document.getElementById("status");
const stopAt = +(params.get("to") ?? (PREVIEW ? (params.get("samples") ?? 64) : CHECKPOINTS.at(-1)));
const todo = PREVIEW ? [stopAt] : [...CHECKPOINTS.filter((n) => n < stopAt), stopAt];
const sceneVersion = () => fetch("/scene-version", { cache: "no-store" }).then((r) => r.text());
const startVersion = PREVIEW ? await sceneVersion() : null;
const passes = PREVIEW ? ["all"] : params.has("pass") ? [params.get("pass")] : PASSES;

// WebP quality: the noisy early frames barely compress, so they get less.
// Higher than a tone-mapped picture would need: a step here is a step in
// log light, about twice what it is on screen.
const quality = (n) => (n < 16 ? 0.7 : n < 256 ? 0.8 : 0.92);

const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = T.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const { scene, light, haze, pose } = await buildDesk();
if (PREVIEW) for (const kv of (params.get("pose") ?? "").split(",").filter(Boolean)) pose[kv.split(":")[0]]?.(+kv.split(":")[1]);
const addHaze = PREVIEW ? null : await loadHaze();
const camera = makeCamera(FRAME.w / FRAME.h);
if (crop) camera.setViewOffset(FRAME.w * PER, FRAME.h * PER, ...crop.map((v) => v * PER));
const onScreen = PREVIEW ? null : screens(scene, camera, W, H);
if (params.get("clearcoat") === "off") {
  let n = 0;
  scene.traverse((o) => {
    if (o.isMesh && o.material.clearcoat) n += !!(o.material.clearcoat = 0) + 1;
  });
  log(`clear coat removed from ${n} meshes`);
}
const pt = new T.WebGLPathTracer(renderer);
pt.renderDelay = 0;
pt.minSamples = 0;
pt.fadeDuration = 0;
pt.bounces = 6;
pt.multipleImportanceSampling = true;
pt.tiles.set(4, 4);
pt.textureSize.set(2048, 2048); // every texture is resized to this; the screens need the detail // small GPU jobs (1/16 of the frame each), so none runs long enough to reset the GPU

const gl = renderer.getContext();
// If the GPU drops the context, stop rather than save blank frames.
let lost = false;
renderer.domElement.addEventListener("webglcontextlost", () => (lost = true));
const put = async (name, canvas, q) => {
  // toDataURL, not toBlob: toBlob's callback never fires under headless Chrome's virtual time
  const blob = await (await fetch(canvas.toDataURL("image/webp", q))).blob();
  const r = await fetch(`/save/${name}`, { method: "PUT", body: blob });
  if (!r.ok) throw new Error(`save ${name}: ${r.status}`);
  return blob.size;
};

// The tracer's own picture, before tone mapping: linear light, as floats,
// bottom row first. The lamp's pass gets its haze here.
const floats = new Float32Array(W * H * 4);
function readLinear(pass) {
  if (pt.target.texture.type !== T.FloatType) throw new Error("the tracer's target isn't float");
  renderer.readRenderTargetPixels(pt.target, 0, 0, W, H, floats);
  if (pass === "lamp") addHaze(floats, { x: 0, y: 0, w: FRAME.w, h: FRAME.h }, PER);
  return floats;
}
// A canvas filled from a picture in linear floats ({ data, w, h }, bottom
// row first) through `toByte(r, g, b, bytes, at)`.
function paint({ data, w, h }, toByte) {
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const g = out.getContext("2d"), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) {
    let from = (h - 1 - y) * w * 4, to = y * w * 4;
    for (let x = 0; x < w; x++, from += 4, to += 4) {
      toByte(data[from], data[from + 1], data[from + 2], d, to);
      d[to + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return out;
}
const asLog = (r, g, b, d, i) => {
  d[i] = Math.round(encode(r) * 255);
  d[i + 1] = Math.round(encode(g) * 255);
  d[i + 2] = Math.round(encode(b) * 255);
};
const asScreen = (r, g, b, d, i) => {
  const c = agx([r, g, b]);
  d[i] = Math.round(srgb(c[0]) * 255);
  d[i + 1] = Math.round(srgb(c[1]) * 255);
  d[i + 2] = Math.round(srgb(c[2]) * 255);
};

// Saves what the tracer holds now: a preview from the canvas as it looks, a
// pass from its linear light, at each size. The first sample isn't saved
// at the largest (the page mixes it in for a second: playback.js) and
// keeps its fireflies, being all grain. Returns the bytes written.
let middle = null; // the pass just saved, at the size the still is made at
async function save(pass, n) {
  if (PREVIEW) return put("preview.webp", renderer.domElement, 0.9);
  const lin = readLinear(pass);
  let sum = 0;
  for (let i = 0; i < lin.length; i += 4) sum += lin[i] + lin[i + 1] + lin[i + 2];
  log(`${pass} ${n}: mean linear light ${(sum / (W * H * 3)).toFixed(5)}`);
  if (n !== FIRST) log(`${pass} ${n}: ${despeckle(lin, W, H, onScreen)} fireflies taken out`);
  let bytes = 0;
  for (const size of Object.keys(SIZES)) {
    if (n === FIRST && shrinks(size) === 1) continue;
    const sized = shrink(lin, W, H, shrinks(size));
    if (size === "m") middle = sized;
    bytes += await put(`${pass}-${String(n).padStart(4, "0")}-${size}.webp`, paint(sized, asLog), quality(n));
  }
  return bytes;
}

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

log(`start ${PREVIEW ? "preview" : `full render, passes ${passes.join(" ")}`} ${W}×${H}, to ${stopAt} samples`);

const t0 = performance.now();
let bytes = 0, frames = 0, said = t0;
const STILL = { w: SIZES.m, h: (SIZES.m * FRAME.h) / FRAME.w };
const total = new Float32Array(STILL.w * STILL.h * 4); // every pass's last checkpoint, added up
for (const pass of passes) {
  const lit = only(scene, light, pass);
  if (pass !== "all" && !lit) throw new Error(`pass ${pass} has no light sources`);
  hazeFor(scene, haze, pass);
  pt.setScene(scene, camera);
  // The shaders compile in parallel. Until they're ready the tracer counts
  // samples without drawing any, so wait for them, then start from zero.
  status.textContent = `${pass}: compiling shaders…`;
  pt.renderSample();
  while (pt.isCompiling) {
    await new Promise((r) => setTimeout(r, 50));
    pt.renderSample();
  }
  pt.reset();
  for (const n of todo) {
    while (pt.samples < n - 1e-6) {
      if (lost || gl.isContextLost()) {
        status.textContent = `failed: the GPU dropped the WebGL context at ${pass} ${pt.samples.toFixed(2)} samples. Close other GPU-heavy tabs and reload.`;
        document.title = "failed";
        throw new Error("WebGL context lost");
      }
      pt.renderSample();
      gl.finish();
      await tick();
      status.textContent = `${pass}: ${pt.samples.toFixed(2)} / ${stopAt} samples · ${((performance.now() - t0) / 1000).toFixed(0)} s`;
      if (!PREVIEW && performance.now() - said > 60_000) {
        said = performance.now();
        log(status.textContent);
      }
    }
    if (lost || gl.isContextLost()) throw new Error("WebGL context lost");
    const mean = meanBrightness();
    log(`rendered ${pass} ${n} samples at ${((performance.now() - t0) / 1000).toFixed(1)} s, mean brightness ${mean.toFixed(4)}`);
    // A frame this dark means nothing was drawn: don't keep it.
    if (mean < 0.001) {
      log("blank frame, not saved");
      if (PREVIEW) location.reload();
      throw new Error("blank frame");
    }
    bytes += await save(pass, n);
    frames++;
  }
  if (!PREVIEW) for (let i = 0; i < total.length; i++) total[i] += middle.data[i];
}
if (!PREVIEW && !params.has("nostill")) {
  status.textContent = "saving the still…";
  await tick();
  // the passes not rendered this time, from their saved frames
  const { w, h } = STILL, c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const c2d = c.getContext("2d", { willReadFrequently: true });
  for (const pass of PASSES.filter((p) => !passes.includes(p))) {
    const img = new Image();
    img.src = `/assets/desk/${pass}-${String(stopAt).padStart(4, "0")}-m.webp`;
    await img.decode();
    c2d.drawImage(img, 0, 0, w, h);
    const d = c2d.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) {
      let from = y * w * 4, to = (h - 1 - y) * w * 4;
      for (let x = 0; x < w; x++, from += 4, to += 4) for (let k = 0; k < 3; k++) total[to + k] += decode(d[from + k] / 255);
    }
  }
  bytes += await put("still.webp", paint({ data: total, ...STILL }, asScreen), 0.9);
}
status.textContent = `done: ${frames} frames, ${(bytes / 1024 / 1024).toFixed(2)} MB, ${((performance.now() - t0) / 1000).toFixed(0)} s`;
document.title = "done";

// Previews: wait for the next change to the scene, then render it again.
if (PREVIEW) {
  status.textContent += " · waiting for changes";
  setInterval(async () => {
    if ((await sceneVersion()) !== startVersion) location.reload();
  }, 1000);
}
