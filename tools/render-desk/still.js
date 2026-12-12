// Makes still.webp, the finished picture with every light on, tone mapped,
// for browsers that can't add the passes up: from the passes' saved frames.
// The main render makes it too; this is for after passes rendered apart
// (render.js ?nostill). No tracing, so any machine will do:
// open http://127.0.0.1:4100/tools/render-desk/still.html (its title says "saved")

import { LAST } from "/assets/js/playback.js";
import { PASSES, SIZES, passUrl, decode, agx, srgb } from "/assets/js/light.js";

const fail = (e) => {
  document.getElementById("status").textContent = `failed: ${e?.message ?? e}`;
  document.title = "failed";
};
addEventListener("error", (e) => fail(e.message));
addEventListener("unhandledrejection", (e) => fail(e.reason));

const w = SIZES.m, h = (w * 2) / 3;
const c = document.createElement("canvas");
c.width = w;
c.height = h;
const g = c.getContext("2d", { willReadFrequently: true });
const total = new Float32Array(w * h * 3);
for (const pass of PASSES) {
  const img = new Image();
  img.src = passUrl(pass, LAST, "m").replace(/\?.*/, `?${Date.now()}`);
  await img.decode();
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) total[i * 3 + k] += decode(d[i * 4 + k] / 255);
}
const img = g.createImageData(w, h);
for (let i = 0; i < w * h; i++) {
  const rgb = agx([total[i * 3], total[i * 3 + 1], total[i * 3 + 2]]);
  for (let k = 0; k < 3; k++) img.data[i * 4 + k] = Math.round(srgb(rgb[k]) * 255);
  img.data[i * 4 + 3] = 255;
}
g.putImageData(img, 0, 0);
const blob = await (await fetch(c.toDataURL("image/webp", 0.9))).blob();
const r = await fetch("/save/still.webp", { method: "PUT", body: blob });
if (!r.ok) throw new Error(`save: ${r.status}`);
document.getElementById("status").textContent = "saved";
document.title = "saved";
