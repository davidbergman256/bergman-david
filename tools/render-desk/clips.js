// Path traces the clips: for each thing on the desk that moves (assets/js/
// clips.js), the part of the picture around it, with the thing at each step
// of its motion, once per group of lights like the main render (render.js).
// Only that part is traced: the camera is the homepage's, offset to the crop.
// Saves, through serve.mjs, clip-NAME-PASS.webp (every frame of a clip side
// by side in a grid, in linear light) and clips.json (where each clip sits in
// the picture). Run after the main render, and again whenever the scene or
// the camera changes. Like the main render, the lamp's pass is traced
// without the haze and gets it from the haze map (hazemap.js).
// ?samples=N  samples per frame (default 1024)
// ?only=NAME,NAME  renders those clips alone and keeps the others' entries
// ?pass=NAME  renders that pass alone and leaves the other passes' files
// ?clearcoat=off  as in render.js; use it if the main render did
// ?dry  logs where each clip would sit in the picture and renders nothing

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { PASSES, encode } from "/assets/js/light.js";
import { only } from "/assets/js/scene/passes.js";
import { CLIPS, FRAME, MARGIN, grid } from "/assets/js/clips.js";
import { hazeFor, loadHaze } from "./hazemap.js";

const log = (msg) => fetch("/log", { method: "POST", body: `[clips] ${msg}` }).catch(() => {});
const fail = (e) => {
  log(`error: ${e?.message ?? e}`);
  document.title = "failed";
};
addEventListener("error", (e) => fail(e.message));
addEventListener("unhandledrejection", (e) => fail(e.reason));

const params = new URLSearchParams(location.search);
const SAMPLES = +(params.get("samples") ?? 1024);
const names = params.has("only") ? params.get("only").split(",") : Object.keys(CLIPS);
const passes = params.has("pass") ? [params.get("pass")] : PASSES;
if (!passes.every((p) => PASSES.includes(p))) throw new Error(`no such pass: ${passes}`);
const status = document.getElementById("status");

const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
document.body.appendChild(renderer.domElement);

const { scene, light, pose, parts, haze } = await buildDesk();
const addHaze = await loadHaze();
const camera = makeCamera(FRAME.w / FRAME.h);
if (params.get("clearcoat") === "off") scene.traverse((o) => o.isMesh && o.material.clearcoat && (o.material.clearcoat = 0));

const pt = new T.WebGLPathTracer(renderer);
pt.renderDelay = 0;
pt.minSamples = 0;
pt.fadeDuration = 0;
pt.bounces = 6;
pt.multipleImportanceSampling = true;
// a crop is small enough to trace whole: in tiles, each sample is four
// draws, and the waiting between draws is most of the time on a fast card
pt.tiles.set(1, 1);
pt.textureSize.set(2048, 2048);
const gl = renderer.getContext();
const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

const put = async (name, body) => {
  const r = await fetch(`/save/${name}`, { method: "PUT", body });
  if (!r.ok) throw new Error(`save ${name}: ${r.status}`);
};
const webp = async (canvas) => (await fetch(canvas.toDataURL("image/webp", 0.92))).blob();

// Where a thing is in the picture over its whole motion: the box round it at
// every step, seen from the camera, plus the margin. Whole pixels, even sizes.
function place(clip) {
  camera.clearViewOffset(); // the last clip's crop
  camera.updateMatrixWorld(true);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const corner = new T.Vector3();
  for (const value of [0, ...clip.values]) {
    pose[clip.pose](value);
    scene.updateMatrixWorld(true);
    // a part made of things far apart (userData.pieces) is boxed thing by
    // thing, and one that says where its edge is (userData.outline, its own
    // points) by those: both give a tighter crop than one box round it all
    for (const part of parts[clip.part].userData.pieces ?? [parts[clip.part]]) {
      const outline = part.userData.outline, box = outline ? null : new T.Box3().setFromObject(part);
      for (let i = 0; i < (outline ? outline.length : 8); i++) {
        if (outline) corner.copy(outline[i]).applyMatrix4(part.matrixWorld).project(camera);
        else corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
        const x = (corner.x * 0.5 + 0.5) * FRAME.w, y = (0.5 - corner.y * 0.5) * FRAME.h;
        x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y);
      }
    }
  }
  pose[clip.pose](0);
  const m = clip.margin ?? MARGIN;
  const x = Math.max(0, Math.floor(x0 - m)), y = Math.max(0, Math.floor(y0 - m));
  const even = (n) => n + (n & 1);
  const w = Math.min(FRAME.w - x, even(Math.ceil(x1 + m) - x)), h = Math.min(FRAME.h - y, even(Math.ceil(y1 + m) - y));
  return { x, y, w, h };
}

camera.updateMatrixWorld(true);
const t0 = performance.now();
const seconds = () => ((performance.now() - t0) / 1000).toFixed(0);
const index = params.has("only") ? ((await fetch("/assets/desk/clips.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null))?.clips ?? {}) : {};

// ?dry only says where each clip would sit, and stops
if (params.has("dry")) {
  for (const name of names) {
    const at = place(CLIPS[name]);
    log(`${name}: ${at.w}×${at.h} at ${at.x},${at.y}, ${CLIPS[name].values.length} frames`);
  }
  document.title = "done";
  await new Promise(() => {}); // render.sh closes the page
}

for (const name of names) {
  const clip = CLIPS[name];
  if (!clip) throw new Error(`no clip called ${name}`);
  const at = place(clip);
  const frames = clip.values.length, { cols, rows } = grid(frames);
  log(`${name}: ${at.w}×${at.h} at ${at.x},${at.y}, ${frames} frames, ${SAMPLES} samples`);

  renderer.setSize(at.w, at.h, false);
  camera.setViewOffset(FRAME.w, FRAME.h, at.x, at.y, at.w, at.h);
  const floats = new Float32Array(at.w * at.h * 4);
  const sheets = Object.fromEntries(
    passes.map((pass) => {
      const c = document.createElement("canvas");
      c.width = cols * at.w;
      c.height = rows * at.h;
      return [pass, c];
    }),
  );

  for (let f = 0; f < frames; f++) {
    pose[clip.pose](clip.values[f]);
    scene.updateMatrixWorld(true);
    for (const pass of passes) {
      only(scene, light, pass);
      hazeFor(scene, haze, pass);
      pt.setScene(scene, camera);
      pt.renderSample();
      while (pt.isCompiling) {
        await new Promise((r) => setTimeout(r, 50));
        pt.renderSample();
      }
      pt.reset();
      while (pt.samples < SAMPLES - 1e-6) {
        if (gl.isContextLost()) throw new Error("WebGL context lost");
        pt.renderSample();
        gl.finish();
        await tick();
      }
      status.textContent = `${name} frame ${f + 1}/${frames} ${pass} · ${seconds()} s`;
      if (pt.target.texture.type !== T.FloatType) throw new Error("the tracer's target isn't float");
      if (pt.target.width !== at.w || pt.target.height !== at.h) throw new Error(`the tracer drew ${pt.target.width}×${pt.target.height}, not the crop`);
      renderer.readRenderTargetPixels(pt.target, 0, 0, at.w, at.h, floats);
      if (pass === "lamp") addHaze(floats, at);
      // into its cell of the sheet, top row first, as log light
      const g = sheets[pass].getContext("2d");
      const img = g.createImageData(at.w, at.h), d = img.data;
      for (let y = 0; y < at.h; y++) {
        let from = (at.h - 1 - y) * at.w * 4, to = y * at.w * 4;
        for (let x = 0; x < at.w; x++, from += 4, to += 4) {
          d[to] = Math.round(encode(floats[from]) * 255);
          d[to + 1] = Math.round(encode(floats[from + 1]) * 255);
          d[to + 2] = Math.round(encode(floats[from + 2]) * 255);
          d[to + 3] = 255;
        }
      }
      g.putImageData(img, (f % cols) * at.w, Math.floor(f / cols) * at.h);
    }
    log(`${name} frame ${f + 1}/${frames} at ${seconds()} s`);
  }
  pose[clip.pose](0);
  for (const pass of passes) await put(`clip-${name}-${pass}.webp`, await webp(sheets[pass]));
  index[name] = { ...at, frames, cols, rows };
}

await put("clips.json", JSON.stringify({ samples: SAMPLES, clips: index }, null, 1));
status.textContent = `done: ${names.join(", ")} in ${seconds()} s`;
log(status.textContent);
document.title = "done";
