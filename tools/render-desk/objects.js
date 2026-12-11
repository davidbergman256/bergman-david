// Renders the object map the homepage reads to know what the pointer is
// over (assets/js/objects.js): the desk scene from the homepage camera, each
// thing tagged userData.object in one flat grey, everything else black, saved
// to assets/desk/objects.png. Rasterized, so it takes a second: re-run it
// whenever the scene or the camera changes, along with the frames.
//   node tools/render-desk/serve.mjs, then open tools/render-desk/objects.html
//   (or headless: tools/render-desk/objects.sh)
// document.title becomes "saved" or "failed: …".

import * as T from "/assets/vendor/three-pt.js";
import { buildDesk, makeCamera } from "/assets/js/desk.js";
import { OBJECTS, GREY_STEP } from "/assets/js/objects.js";

const W = 960, H = 640; // as the depth map

try {
  // no antialiasing: a blend of two greys would read as a third object
  const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H);
  renderer.toneMapping = T.NoToneMapping;
  renderer.outputColorSpace = T.LinearSRGBColorSpace; // the grey is data: write it as is
  renderer.setClearColor(0x000000, 1);
  document.body.append(renderer.domElement);

  const { scene } = await buildDesk({ arrangement: new URLSearchParams(location.search).get("arrangement") });
  scene.background = null;
  scene.environment = null;
  const flat = (grey) => new T.MeshBasicMaterial({ color: new T.Color(grey / 255, grey / 255, grey / 255), side: T.DoubleSide, toneMapped: false });
  const black = flat(0);
  const greys = Object.fromEntries(OBJECTS.map((name, i) => [name, flat((i + 1) * GREY_STEP)]));
  const found = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.isFogVolumeMaterial) return void (o.visible = false); // haze isn't a surface
    // the nearest tagged ancestor says what this is; untagged things stay,
    // in black, so they still hide what is behind them
    let name;
    for (let p = o; p && !name; p = p.parent) name = p.userData.object;
    if (name && !greys[name]) throw new Error(`unknown object: ${name}`);
    if (name) found.add(name);
    o.material = name ? greys[name] : black;
  });

  renderer.render(scene, makeCamera(W / H));

  const blob = await (await fetch(renderer.domElement.toDataURL("image/png"))).blob();
  const res = await fetch("/save/objects.png", { method: "PUT", body: blob });
  if (!res.ok) throw new Error(`save: ${res.status}`);
  document.title = `saved: ${[...found].join(" ")}`;
} catch (e) {
  document.title = `failed: ${e.message}`;
  document.body.insertAdjacentHTML("beforeend", `<pre style="color:#f66">${e.stack ?? e}</pre>`);
}
