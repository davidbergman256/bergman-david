// The homepage: the desk, path traced once in advance (tools/render-desk/)
// and played back as if rendering live. Each checkpoint is three pictures,
// one per group of lights (light.js); the view (view.js) adds them up,
// crossfades two checkpoints and shifts the picture by depth as the cursor
// moves. One textured quad, nothing path traced here.
// The counter is the convergence of the picture on screen; see playback.js
// for how a crossfade's sample count is worked out.
// Some things on the desk answer the pointer: the lamp switches off and on,
// the monitor brightens.

import { CHECKPOINTS, frameAt, advance, format } from "./playback.js?v=34";
import { PASSES, RENDERED_TO, passUrl, STILL_URL } from "./light.js?v=34";
import { createView } from "./view.js?v=34";
import { loadObjects } from "./objects.js?v=34";

const scene = document.querySelector("[data-scene]");
const canvas = document.querySelector("[data-view]");
const counter = document.querySelector("[data-nines]");
const calm = !matchMedia("(prefers-reduced-motion: no-preference)").matches;
const RENDERED = CHECKPOINTS.filter((n) => n <= RENDERED_TO);
const LAST = RENDERED.at(-1);

const show = (n) => (counter.textContent = `${format(n)}%`);

// One checkpoint: its three pictures, decoded. Rejects if any is missing.
async function load(n) {
  const images = await Promise.all(
    PASSES.map(async (pass) => {
      const img = new Image();
      img.src = passUrl(pass, n);
      await img.decode();
      return img;
    }),
  );
  return { n, ...Object.fromEntries(PASSES.map((pass, i) => [pass, images[i]])) };
}

// The canvas replaces the still picture once it has drawn a frame of its own.
canvas.addEventListener("drawn", () => scene.classList.add("has-view"), { once: true });
const view = await createView(canvas);

if (!view) {
  // No WebGL: the finished picture, every light on, and its count.
  document.querySelector("[data-still]").src = STILL_URL;
  show(LAST);
} else {
  touch(view);
  if (calm) {
    // Without motion: the last checkpoint and its count, at once.
    load(LAST).then((frame) => {
      view.show(frame, null, 0);
      show(LAST);
    });
  } else {
    play(view);
  }
}

function play(view) {
  // Fetch the checkpoints in order. The clock never runs past the last one
  // ready, so the counter can't get ahead of the picture on a slow connection.
  const frames = new Map();
  let loadedUpTo = 0, ended = false;
  (async () => {
    for (const n of RENDERED) {
      try {
        frames.set(n, await load(n));
      } catch {
        break; // hold at the last good checkpoint
      }
      loadedUpTo = n;
    }
    ended = true;
  })();

  let samples = 0;
  let last = performance.now();
  const loop = (now) => {
    samples = advance(samples, now - last, loadedUpTo);
    last = now;
    if (samples >= 1) {
      const f = frameAt(samples);
      // at the last checkpoint there is nothing to fade toward
      const over = f.hi !== null && f.w > 0 ? frames.get(f.hi) : null;
      if (frames.has(f.lo)) view.show(frames.get(f.lo), over ?? null, over ? f.w : 0);
      show(f.shown);
      for (const k of frames.keys()) if (k < f.lo) frames.delete(k); // behind the clock: not needed again
    }
    // stop at the last checkpoint there is, or the last that loaded
    if (!(ended && samples >= loadedUpTo)) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// How much brighter the monitor is while the pointer is on it.
const MONITOR_LIT = 1.8;

// The things on the desk that answer the pointer.
async function touch(view) {
  let objectAt;
  try {
    objectAt = await loadObjects();
  } catch {
    return; // no map: the desk is a picture, as before
  }
  const over = (e) => {
    if (e.target.closest?.("a, button")) return null;
    const p = view.at(e.clientX, e.clientY);
    return p && objectAt(p[0], p[1]);
  };

  // Each light eases to where it is wanted: the lamp over 150 ms, the
  // monitor over 200.
  const gain = { lamp: 1, monitor: 1 }, want = { lamp: 1, monitor: 1 };
  const TIME = { lamp: 150, monitor: 200 };
  let easing = false, last = 0;
  const ease = (now) => {
    const dt = now - last;
    last = now;
    let moving = false;
    for (const k in gain) {
      const step = calm ? 1 : 1 - Math.exp(-dt / (TIME[k] / 3));
      gain[k] += (want[k] - gain[k]) * step;
      if (Math.abs(want[k] - gain[k]) < 0.002) gain[k] = want[k];
      else moving = true;
    }
    view.light(gain);
    easing = moving;
    if (moving) requestAnimationFrame(ease);
  };
  const go = () => {
    if (easing) return;
    easing = true;
    last = performance.now();
    requestAnimationFrame(ease);
  };

  const hover = (name) => {
    document.documentElement.style.cursor = name === "lamp" || name === "monitor" ? "pointer" : "";
    const bright = name === "monitor" ? MONITOR_LIT : 1;
    if (want.monitor !== bright) {
      want.monitor = bright;
      go();
    }
  };
  addEventListener("pointermove", (e) => hover(over(e)));
  document.addEventListener("pointerout", (e) => e.relatedTarget || hover(null));
  addEventListener("click", (e) => {
    if (over(e) !== "lamp") return;
    want.lamp = want.lamp ? 0 : 1;
    go();
  });
}
