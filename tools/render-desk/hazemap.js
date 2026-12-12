// The lamp's haze, smoothed.
// The haze is thin, so a ray seldom scatters in it, and when it does right
// under the lamp what it picks up is very bright. At 4096 samples the lamp's
// beam is still a spray of bright dots, and would be at a hundred times
// that. So the lamp's pass is traced with the haze taken out of the scene,
// and the haze is added to it from a map: what the haze adds to that pass,
// traced once at a quarter of the size with far more samples, then blurred
// (haze.js makes it; render.js and clips.js use it). The other passes keep
// the haze in the scene: their light is spread out and leaves no dots.

import { FRAME } from "/assets/js/clips.js";

// The map: linear light, three numbers a pixel, top row first, as 16-bit
// square roots (TOP is the light at 65535).
export const HAZE = { w: FRAME.w / 4, h: FRAME.h / 4, url: "/tools/render-desk/haze.bin" };
const TOP = 8;
export const pack = (x) => Math.round(Math.sqrt(Math.min(TOP, Math.max(0, x)) / TOP) * 65535);
const unpack = (v) => (v / 65535) ** 2 * TOP;

// Takes the haze out of the scene for the lamp's pass and puts it back for
// any other. Call before handing the scene to the tracer.
export function hazeFor(scene, haze, pass) {
  if (pass === "lamp") scene.remove(haze);
  else scene.add(haze);
}

// Loads the map. Returns add(floats, at, per): adds the haze to a part of
// the picture, where floats is that part as the tracer gives it (RGBA,
// bottom row first), at is where it sits in the picture ({ x, y, w, h } in
// FRAME's pixels) and per is how many of floats' pixels make one of those.
export async function loadHaze() {
  const r = await fetch(HAZE.url, { cache: "no-store" });
  if (!r.ok) throw new Error("no haze map: make it first with tools/render-desk/render.sh haze.html");
  const codes = new Uint16Array(await r.arrayBuffer());
  if (codes.length !== HAZE.w * HAZE.h * 3) throw new Error(`the haze map is ${codes.length} numbers, not ${HAZE.w}×${HAZE.h}×3`);
  const map = Float32Array.from(codes, unpack);
  const sx = HAZE.w / FRAME.w, sy = HAZE.h / FRAME.h;
  return function add(floats, at, per = 1) {
    const w = at.w * per, h = at.h * per;
    for (let py = 0; py < h; py++) {
      // between the map's pixel centers, held at its edges
      const v = Math.min(HAZE.h - 1, Math.max(0, (at.y + (py + 0.5) / per) * sy - 0.5));
      const y0 = Math.floor(v), y1 = Math.min(HAZE.h - 1, y0 + 1), fy = v - y0;
      let to = (h - 1 - py) * w * 4;
      for (let px = 0; px < w; px++, to += 4) {
        const u = Math.min(HAZE.w - 1, Math.max(0, (at.x + (px + 0.5) / per) * sx - 0.5));
        const x0 = Math.floor(u), x1 = Math.min(HAZE.w - 1, x0 + 1), fx = u - x0;
        const a = (y0 * HAZE.w + x0) * 3, b = (y0 * HAZE.w + x1) * 3, c = (y1 * HAZE.w + x0) * 3, d = (y1 * HAZE.w + x1) * 3;
        for (let k = 0; k < 3; k++) {
          const top = map[a + k] + (map[b + k] - map[a + k]) * fx, bottom = map[c + k] + (map[d + k] - map[c + k]) * fx;
          floats[to + k] += top + (bottom - top) * fy;
        }
      }
    }
  };
}
