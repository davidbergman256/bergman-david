// The picture is saved at three sizes (SIZES in assets/js/light.js). The
// renders trace it once, at the largest, and the others are that averaged
// down, in linear light: a small picture made from more samples, not a
// second render. Also here: taking the fireflies out of a traced picture.
// For render.js and clips.js. Pictures are the tracer's: RGBA floats.

import * as T from "/assets/vendor/three-pt.js";
import { SIZES } from "/assets/js/light.js";
import { FRAME } from "/assets/js/clips.js";

// The size traced, and how many of its pixels make one of FRAME's (which
// the clips' places and the haze map are measured in).
export const TRACED = "l";
export const PER_FRAME = SIZES[TRACED] / FRAME.w;
// How many traced pixels make one of a size's.
export const shrinks = (size) => SIZES[TRACED] / SIZES[size];

// A picture `by` times smaller each way: every pixel the mean of the
// pixels it covers, part pixels counting in part. w and h must divide.
export function shrink(data, w, h, by) {
  if (by === 1) return { data, w, h };
  const W = w / by, H = h / by;
  if (!Number.isInteger(W) || !Number.isInteger(H)) throw new Error(`${w}×${h} doesn't shrink by ${by}`);
  const across = new Float32Array(W * h * 4);
  for (let y = 0; y < h; y++) {
    for (let X = 0; X < W; X++) {
      const a = X * by, b = a + by, to = (y * W + X) * 4;
      for (let x = Math.floor(a); x < b; x++) {
        const part = (Math.min(b, x + 1) - Math.max(a, x)) / by, from = (y * w + x) * 4;
        across[to] += data[from] * part;
        across[to + 1] += data[from + 1] * part;
        across[to + 2] += data[from + 2] * part;
      }
    }
  }
  const out = new Float32Array(W * H * 4);
  for (let Y = 0; Y < H; Y++) {
    const a = Y * by, b = a + by;
    for (let y = Math.floor(a); y < b; y++) {
      const part = (Math.min(b, y + 1) - Math.max(a, y)) / by;
      for (let X = 0, from = y * W * 4, to = Y * W * 4; X < W; X++, from += 4, to += 4) {
        out[to] += across[from] * part;
        out[to + 1] += across[from + 1] * part;
        out[to + 2] += across[from + 2] * part;
      }
    }
  }
  return { data: out, w: W, h: H };
}

// Fireflies: single pixels far brighter than everything round them, left
// by the rare path that finds the lamp off polished metal. More samples
// don't clear them. A pixel more than OVER times as bright as its brightest
// neighbour becomes the mean of its neighbours. `skip` marks pixels to
// leave alone (the screens: a full stop in a terminal is such a pixel).
// Returns how many were changed.
const OVER = 4, FLOOR = 0.004; // FLOOR: r + g + b too dark to matter
export function despeckle(data, w, h, skip) {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2];
  const round = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (lum[i] < FLOOR || skip?.[i]) continue;
      let max = 0;
      for (const d of round) if (lum[i + d] > max) max = lum[i + d];
      if (lum[i] <= OVER * max + FLOOR) continue;
      for (let k = 0; k < 3; k++) {
        let sum = 0;
        for (const d of round) sum += data[(i + d) * 4 + k];
        data[i * 4 + k] = sum / 8;
      }
      n++;
    }
  }
  return n;
}

// Where the screens are in a traced picture w by h (the camera's whole
// view, or the part its view offset selects): 1 on a screen and a little
// past its edge, rows as the tracer has them, bottom first.
export function screens(scene, camera, w, h) {
  const mask = new Uint8Array(w * h), GROW = 3;
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh || !o.userData.screen) return;
    const { width, height } = o.geometry.parameters;
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const p = new T.Vector3((sx * width) / 2, (sy * height) / 2, 0).applyMatrix4(o.matrixWorld).project(camera);
      return [(p.x * 0.5 + 0.5) * w, (p.y * 0.5 + 0.5) * h];
    });
    const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - GROW), x1 = Math.min(w - 1, Math.ceil(Math.max(...xs)) + GROW);
    const y0 = Math.max(0, Math.floor(Math.min(...ys)) - GROW), y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)) + GROW);
    // which way round the corners go, so "inside" is one sign
    const turn = Math.sign((q[1][0] - q[0][0]) * (q[2][1] - q[1][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[1][0])) || 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let inside = true;
        for (let e = 0; e < 4 && inside; e++) {
          const [ax, ay] = q[e], [bx, by] = q[(e + 1) % 4], len = Math.hypot(bx - ax, by - ay) || 1;
          inside = (turn * ((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax))) / len > -GROW;
        }
        if (inside) mask[y * w + x] = 1;
      }
    }
  });
  return mask;
}
