// Path traces the clips: for each thing on the desk that moves (assets/js/
// clips.js), the part of the picture around it, with the thing at each step
// of its motion, once per group of lights like the main render (render.js).
// Only that part is traced: the camera is the homepage's, offset to the crop.
// Saves, through serve.mjs, clip-NAME-PASS-SIZE.webp (every frame of a clip
// side by side in a grid, in linear light, at each size the page uses:
// sizes.js) and clips.json (where each clip sits in the picture). Run after
// the main render, and again whenever the scene or the camera changes. Like
// the main render, the lamp's pass is traced without the haze and gets it
// from the haze map (hazemap.js).
// ?samples=N  samples per frame (default 1024)
// ?only=NAME,NAME  renders those clips alone and keeps the others' entries
// ?pass=NAME  renders that pass alone and leaves the other passes' files
// ?clearcoat=off  as in render.js; use it if the main render did
// ?dry  logs where each clip would sit in the picture and renders nothing
// ?index  saves clips.json for every clip and renders nothing (after clips
//         rendered on several machines, each with its own clips.json)

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { PASSES, SIZES, encode } from "/assets/js/light.js";
import { only } from "/assets/js/scene/passes.js";
import { CLIPS, FRAME, MARGIN, grid } from "/assets/js/clips.js";
import { hazeFor, loadHaze } from "./hazemap.js";
import { PER_FRAME, shrinks, shrink, despeckle, screens } from "./sizes.js";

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
const webp = async (canvas) => (await fetch(canvas.toDataURL("image/webp", 0.9))).blob();

// Where a thing is in the picture over its whole motion: the box round it at
// every step, seen from the camera, plus the margin. Every number a multiple
// of 4, so the crop is whole pixels at each size the page uses.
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
  const down = (n) => Math.floor(n / 4) * 4, up = (n) => Math.ceil(n / 4) * 4;
  const x = Math.max(0, down(x0 - m)), y = Math.max(0, down(y0 - m));
  const w = Math.min(FRAME.w - x, up(x1 + m - x)), h = Math.min(FRAME.h - y, up(y1 + m - y));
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
if (params.has("index")) {
  const all = {};
  for (const [name, clip] of Object.entries(CLIPS)) all[name] = { ...place(clip), frames: clip.values.length, ...grid(clip.values.length) };
  await put("clips.json", JSON.stringify({ samples: SAMPLES, clips: all }, null, 1));
  log("saved clips.json for every clip");
  document.title = "done";
  await new Promise(() => {});
}

for (const name of names) {
  const clip = CLIPS[name];
  if (!clip) throw new Error(`no clip called ${name}`);
  const at = place(clip);
  const frames = clip.values.length, { cols, rows } = grid(frames);
  log(`${name}: ${at.w}×${at.h} at ${at.x},${at.y}, ${frames} frames, ${SAMPLES} samples`);

  // traced at the largest size: W by H pixels for the crop's w by h
  const W = at.w * PER_FRAME, H = at.h * PER_FRAME;
  renderer.setSize(W, H, false);
  camera.setViewOffset(FRAME.w * PER_FRAME, FRAME.h * PER_FRAME, at.x * PER_FRAME, at.y * PER_FRAME, W, H);
  const onScreen = screens(scene, camera, W, H);
  const floats = new Float32Array(W * H * 4);
  // a picture per pass and size: the frames side by side
  const sheets = {};
  for (const pass of passes) {
    for (const size of Object.keys(SIZES)) {
      const c = document.createElement("canvas");
      c.width = (cols * W) / shrinks(size);
      c.height = (rows * H) / shrinks(size);
      sheets[`${pass}-${size}`] = c;
    }
  }
  let specks = 0;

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
      if (pt.target.width !== W || pt.target.height !== H) throw new Error(`the tracer drew ${pt.target.width}×${pt.target.height}, not the crop`);
      renderer.readRenderTargetPixels(pt.target, 0, 0, W, H, floats);
      if (pass === "lamp") addHaze(floats, at, PER_FRAME);
      specks += despeckle(floats, W, H, onScreen);
      // into its cell of each size's sheet, top row first, as log light
      for (const size of Object.keys(SIZES)) {
        const { data, w, h } = shrink(floats, W, H, shrinks(size));
        const g = sheets[`${pass}-${size}`].getContext("2d");
        const img = g.createImageData(w, h), d = img.data;
        for (let y = 0; y < h; y++) {
          let from = (h - 1 - y) * w * 4, to = y * w * 4;
          for (let x = 0; x < w; x++, from += 4, to += 4) {
            d[to] = Math.round(encode(data[from]) * 255);
            d[to + 1] = Math.round(encode(data[from + 1]) * 255);
            d[to + 2] = Math.round(encode(data[from + 2]) * 255);
            d[to + 3] = 255;
          }
        }
        g.putImageData(img, (f % cols) * w, Math.floor(f / cols) * h);
      }
    }
    log(`${name} frame ${f + 1}/${frames} at ${seconds()} s`);
  }
  pose[clip.pose](0);
  log(`${name}: ${specks} fireflies taken out`);
  for (const key in sheets) await put(`clip-${name}-${key}.webp`, await webp(sheets[key]));
  index[name] = { ...at, frames, cols, rows };
}

await put("clips.json", JSON.stringify({ samples: SAMPLES, clips: index }, null, 1));
status.textContent = `done: ${names.join(", ")} in ${seconds()} s`;
log(status.textContent);
document.title = "done";
