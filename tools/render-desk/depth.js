// Renders the depth map the homepage's parallax reads: the desk scene from
// the homepage camera, each pixel's inverse depth as grey (see
// assets/js/parallax.js) and black where there is nothing, saved exactly
// (lossless, no smoothed edges) to assets/desk/depth.webp. Rasterized, so it
// takes a second, and it needs no GPU to speak of: re-run it whenever the
// scene or the camera changes, along with the frames.
//   node tools/render-desk/serve.mjs, then open tools/render-desk/depth.html
//   (or headless: tools/render-desk/depth.sh)
// document.title becomes "saved" or "failed: …".

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { DEPTH } from "/assets/js/parallax.js";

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

  const { scene } = await buildDesk();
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
  scene.overrideMaterial = new T.ShaderMaterial({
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
  });

  const camera = makeCamera(W / H);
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
  renderer.autoClear = false;
  renderer.render(patches, camera);

  // toDataURL, not toBlob: it's synchronous, and toBlob's callback never
  // fires under headless Chrome's virtual time
  // quality 1 is lossless in Chrome: the page reads these numbers as they are
  const blob = await (await fetch(renderer.domElement.toDataURL("image/webp", 1))).blob();
  const res = await fetch("/save/depth.webp", { method: "PUT", body: blob });
  if (!res.ok) throw new Error(`save: ${res.status}`);
  document.title = "saved";
} catch (e) {
  document.title = `failed: ${e.message}`;
  document.body.insertAdjacentHTML("beforeend", `<pre style="color:#f66">${e.stack ?? e}</pre>`);
}
