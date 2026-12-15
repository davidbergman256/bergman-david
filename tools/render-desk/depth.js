// Renders the depth map the homepage's parallax reads: the desk scene from
// the homepage camera, inverse depth in red, the lamp's haze
// in green and where it can move in blue (assets/js/parallax.js), saved exactly
// (lossless, no smoothed edges) to assets/desk/depth.webp. Rasterized, so it
// takes a second, and it needs no GPU to speak of: re-run it whenever the
// scene or the camera changes, along with the frames.
//   node tools/render-desk/serve.mjs, then open tools/render-desk/depth.html
//   (or headless: tools/render-desk/depth.sh)
// document.title becomes "saved" or "failed: …".

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { loadHaze } from "./hazemap.js";
import { FRAME } from "/assets/js/clips.js";
import { DEPTH, BEAM_MAX } from "/assets/js/parallax.js";

const BEAM = 1.5; // the beam's surface is this much wider than the light's cone, so its edge is in the dark
const GLOW = 0.05; // meters around a small light that its glow reaches
const W = 960, H = 640; // half the frames' size: plenty for a few pixels of shift

try {
  const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); // an edge is one depth or the other
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  renderer.toneMapping = T.NoToneMapping;
  renderer.outputColorSpace = T.LinearSRGBColorSpace; // the grey is data: write it as is
  // the empty dark is black: nothing there (the page keeps it still, behind everything)
  renderer.setClearColor(new T.Color(0, 0, 0), 1);
  document.body.append(renderer.domElement);

  const { scene, light } = await buildDesk();
  scene.background = null;
  scene.environment = null;
  const glows = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.isFogVolumeMaterial) o.visible = false; // haze isn't a surface
    // the floor is left out: it is black in the picture and far below, and
    // as a surface it would slide a long way under the desk, dragging the
    // lamp's beam drawn over it. Without it there is nothing there, which
    // the page keeps still.
    if (o.userData.floor) o.visible = false;
    if (o.userData.glows) glows.push(o);
  });
  const depthMaterial = (more) => new T.ShaderMaterial({
    uniforms: { near: { value: DEPTH.near }, far: { value: DEPTH.far } },
    vertexShader: /* glsl */ `
      varying vec3 vView;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vView = p.xyz; // a position interpolates correctly; its length wouldn't
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float near, far;
      varying vec3 vView;
      void main() {
        float vDist = length(vView);
        float d = clamp((1.0 / vDist - 1.0 / far) / (1.0 / near - 1.0 / far), 0.0, 1.0);
        gl_FragColor = vec4(vec3(max(d, 2.0 / 255.0)), 1.0); // never black: that says nothing is there
      }`,
    side: T.DoubleSide,
    toneMapped: false,
    ...more,
  });
  scene.overrideMaterial = depthMaterial();

  const camera = makeCamera(W / H);

  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  renderer.autoClear = false;
  renderer.clear();
  renderer.render(scene, camera);

  // A small light (the power strip's switch) and the glow around it are
  // one bright patch in the picture, and here they would be several depths:
  // the switch, the strip, the floor's nothing, the desk's leg passing in
  // front. Turned, the patch would be squashed and stretched between them.
  // So everything within GLOW of the light is written at one depth, that of
  // the nearest thing there (anything further would let that thing's edge
  // stretch across the light): the patch moves in one piece, and what
  // tears is at its rim, in the dark.
  const gl = renderer.getContext();
  const patches = new T.Scene();
  for (const o of glows) {
    const at = o.getWorldPosition(new T.Vector3());
    const mid = at.clone().project(camera);
    const rim = at.clone().add(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(GLOW)).project(camera);
    const x = Math.round((mid.x + 1) / 2 * W), y = Math.round((mid.y + 1) / 2 * H), r = Math.ceil(Math.abs(rim.x - mid.x) / 2 * W);
    const px = new Uint8Array((2 * r + 1) ** 2 * 4);
    gl.readPixels(x - r, y - r, 2 * r + 1, 2 * r + 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let nearest = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) nearest = Math.max(nearest, px[((dy + r) * (2 * r + 1) + dx + r) * 4]);
      }
    }
    const flat = new T.ShaderMaterial({
      uniforms: { grey: { value: nearest / 255 } },
      vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float grey; void main() { gl_FragColor = vec4(vec3(grey), 1.0); }",
      depthTest: false,
      toneMapped: false,
    });
    const patch = new T.Mesh(new T.SphereGeometry(GLOW, 32, 16), flat);
    patch.position.copy(at);
    patches.add(patch);
  }
  renderer.render(patches, camera);

  // The lamp's beam shows in the haze, which is no surface: against the
  // dark it would be nothing, and stay put while the shade above it and the
  // desk below it turn, stretched wide or pinched between them. So the
  // dark the beam crosses gets a depth. Which dark: a flat triangle along
  // the light's axis, a little wider than its cone and facing the camera,
  // drawn alone; of the empty pixels it covers, those that connect to the
  // lamp's opening (not the dark under the monitor, say, which the beam
  // only passes in front of). What depth: one that runs smoothly between
  // the things at its edges (the shade, the speaker's top, the monitor's
  // side), so the beam stays joined to each of them and nothing tears
  // where they meet; where its edge is open dark, the tear is in the dark.
  const read = () => {
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return Float32Array.from({ length: W * H }, (_, n) => px[n * 4]); // rows from the bottom
  };
  const depth = read();
  const head = light.getWorldPosition(new T.Vector3()), aim = light.target.getWorldPosition(new T.Vector3());
  const axis = aim.clone().sub(head);
  const side = axis.clone().cross(camera.position.clone().sub(head)).normalize().multiplyScalar(axis.length() * Math.tan(light.angle) * BEAM);
  const blade = new T.BufferGeometry().setFromPoints([head, aim.clone().add(side), aim.clone().sub(side)]);
  const beam = new T.Scene();
  beam.add(new T.Mesh(blade, depthMaterial({ depthTest: false })));
  renderer.clear();
  renderer.render(beam, camera);
  const covered = read();
  const open = (n) => covered[n] > 0 && depth[n] === 0;
  // the open pixel nearest the lamp's opening, and all that connect to it
  const from = head.clone().project(camera);
  const fx = (from.x + 1) / 2 * W, fy = (from.y + 1) / 2 * H;
  let seed = -1, best = Infinity;
  for (let n = 0; n < W * H; n++) {
    if (!open(n)) continue;
    const d = ((n % W) - fx) ** 2 + (Math.floor(n / W) - fy) ** 2;
    if (d < best) [seed, best] = [n, d];
  }
  if (seed < 0) throw new Error("the lamp's beam crosses no dark");
  const around = (n) => [n % W > 0 ? n - 1 : -1, n % W < W - 1 ? n + 1 : -1, n >= W ? n - W : -1, n < W * (H - 1) ? n + W : -1].filter((m) => m >= 0);
  const inBeam = new Uint8Array(W * H);
  const queue = [seed];
  inBeam[seed] = 1;
  for (let q = 0; q < queue.length; q++) {
    for (const m of around(queue[q])) {
      if (!inBeam[m] && open(m)) {
        inBeam[m] = 1;
        queue.push(m);
      }
    }
  }
  // smooth between the things at its edges: each pixel the mean of its
  // neighbours that are things or beam, over and over (over-relaxed, to
  // settle sooner), starting from the triangle's own depth
  const edges = queue.map((n) => around(n).filter((m) => inBeam[m] || depth[m] > 0));
  for (const n of queue) depth[n] = covered[n];
  for (let pass = 0; pass < 4000; pass++) {
    for (let q = 0; q < queue.length; q++) {
      const near = edges[q];
      if (!near.length) continue;
      let sum = 0;
      for (const m of near) sum += depth[m];
      depth[queue[q]] += 1.9 * (sum / near.length - depth[queue[q]]);
    }
  }

  // The haze crosses in front of the monitor but behind the shade and
  // speaker. Render without the monitor to get their exact silhouettes.
  scene.traverse((o) => {
    if (o.userData.object === "monitor") o.visible = false;
  });
  renderer.clear();
  renderer.render(scene, camera);
  const blocked = read();

  const haze = new Float32Array(W * H * 4);
  const add = await loadHaze();
  add(haze, { x: 0, y: 0, ...FRAME }, W / FRAME.w);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  const out = g.createImageData(W, H);
  for (let n = 0; n < W * H; n++) {
    const to = ((H - 1 - Math.floor(n / W)) * W + (n % W)) * 4; // rows from the top
    const v = depth[n] > 0 ? Math.max(2, Math.round(depth[n])) : 0;
    out.data[to] = v;
    out.data[to + 3] = 255;
  }

  // Only the upper cone needs to travel separately. Pack it with room for
  // a full swipe and fade the correction out over the screen and desk.
  // The traced haze already has a speaker-shaped cutout. Extend the last
  // clear row along rays from the lamp, so a swipe never moves that cutout
  // into open air. Instead the blue mask clips it at the speaker's own UV.
  const clearRow = 168, headY = H - fy;
  const fade = (v) => Math.max(0, Math.min(1, v));
  for (let y = 60; y < 216; y++) {
    const scale = y <= clearRow ? 1 : (clearRow - headY) / (y - headY);
    const row = (H - 1 - Math.min(clearRow, y)) * W;
    for (let x = 200; x < 480; x++) {
      const sx = fx + (x - fx) * scale, f = sx - Math.floor(sx);
      const i = (row + Math.floor(sx)) * 4;
      const red = scale * ((1 - f) * haze[i] + f * haze[i + 4]);
      const to = (y * W + x) * 4;
      out.data[to + 1] = 255 * Math.sqrt(red / BEAM_MAX);
      if (!blocked[(H - 1 - y) * W + x]) {
        out.data[to + 2] = 255 * fade((x - 216) / 18) * fade((410 - x) / 54) * fade((200 - y) / 12);
      }
    }
  }
  g.putImageData(out, 0, 0);

  // toDataURL, not toBlob: it's synchronous, and toBlob's callback never
  // fires under headless Chrome's virtual time
  // quality 1 is lossless in Chrome: the page reads these numbers as they are
  const blob = await (await fetch(canvas.toDataURL("image/webp", 1))).blob();
  const res = await fetch("/save/depth.webp", { method: "PUT", body: blob });
  if (!res.ok) throw new Error(`save: ${res.status}`);
  document.title = "saved";
} catch (e) {
  document.title = `failed: ${e.message}`;
  document.body.insertAdjacentHTML("beforeend", `<pre style="color:#f66">${e.stack ?? e}</pre>`);
}
