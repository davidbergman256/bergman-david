// Renders the depth map the homepage's parallax reads: the desk scene from
// the homepage camera, each pixel's inverse depth as grey (see
// assets/js/parallax.js), saved to assets/desk/depth.webp. Rasterized, so it
// takes a second, and it needs no GPU to speak of: re-run it whenever the
// scene or the camera changes, along with the frames.
//   node tools/render-desk/serve.mjs, then open tools/render-desk/depth.html
//   (or headless: tools/render-desk/depth.sh)
// document.title becomes "saved" or "failed: …".

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { DEPTH, disparity } from "/assets/js/parallax.js";

const W = 960, H = 640; // half the frames' size: plenty for a few pixels of shift

try {
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  renderer.toneMapping = T.NoToneMapping;
  renderer.outputColorSpace = T.LinearSRGBColorSpace; // the grey is data: write it as is
  // empty background sits at the focus depth, so the parallax never moves it
  const bg = Math.round(disparity(DEPTH.focus) * 255);
  renderer.setClearColor(new T.Color(bg / 255, bg / 255, bg / 255), 1);
  document.body.append(renderer.domElement);

  const { scene } = await buildDesk({ arrangement: new URLSearchParams(location.search).get("arrangement") });
  scene.background = null;
  scene.environment = null;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.isFogVolumeMaterial) o.visible = false; // haze isn't a surface
    if (o.userData.floor) o.visible = false; // renders black: background, like the empty dark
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
        gl_FragColor = vec4(vec3(d), 1.0);
      }`,
    side: T.DoubleSide,
    toneMapped: false,
  });

  const camera = makeCamera(W / H);
  renderer.render(scene, camera);

  // toDataURL, not toBlob: it's synchronous, and toBlob's callback never
  // fires under headless Chrome's virtual time
  const blob = await (await fetch(renderer.domElement.toDataURL("image/webp", 0.95))).blob();
  const res = await fetch("/save/depth.webp", { method: "PUT", body: blob });
  if (!res.ok) throw new Error(`save: ${res.status}`);
  document.title = "saved";
} catch (e) {
  document.title = `failed: ${e.message}`;
  document.body.insertAdjacentHTML("beforeend", `<pre style="color:#f66">${e.stack ?? e}</pre>`);
}
