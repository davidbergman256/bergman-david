// The homepage: the desk, path traced once in advance (tools/render-desk/).
// The finished picture is three pictures, one per group of lights
// (light.js); the view (view.js) adds them up and shifts the picture by
// depth as the cursor moves. Nothing is path traced here.
// The picture comes in as a render does, in a second: the render's first
// sample is mixed with the finished one, less and less of it (playback.js).
// The counter is the convergence of the picture on screen.
// The things on the desk answer the pointer: see touch.js.

import { FIRST, LAST, REVEAL, samplesAt, shareFor, format } from "./playback.js?v=45";
import { PASSES, SIZES, sizeFor, passUrl, STILL_URL } from "./light.js?v=45";
import { createView } from "./view.js?v=45";
import { touch } from "./touch.js?v=45";

const scene = document.querySelector("[data-scene]");
const canvas = document.querySelector("[data-view]");
const counter = document.querySelector("[data-nines]");
const calm = !matchMedia("(prefers-reduced-motion: no-preference)").matches;
// index.html has already chosen which size of the picture this screen wants
// (light.js) and begun fetching it, with the render's first sample unless
// the connection is slow or metered or the visitor asked for no motion.
const slow = navigator.connection?.saveData || /(^|-)(2g|3g)$/.test(navigator.connection?.effectiveType ?? "");
const asked = document.documentElement.dataset;
// The finished picture waits this long for the first sample, so the two can
// start together; after that it is shown as it is.
const GRACE = 150;

const show = (n) => (counter.textContent = `${format(n)}%`);

// One frame at one size: its three pictures, decoded. Rejects if any is
// missing.
async function load(n, size, priority = "high") {
  const images = await Promise.all(
    PASSES.map(async (pass) => {
      const img = new Image();
      img.fetchPriority = priority; // as index.html asked for it
      img.src = passUrl(pass, n, size);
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
  // the size asked for, unless this GPU can't hold a picture that wide
  const pixels = SIZES[asked.size] ?? canvas.clientWidth * Math.min(devicePixelRatio, 2);
  const size = sizeFor(pixels, view.limit);
  const firstSize = "first" in asked ? asked.first : calm || slow ? "" : size === "s" ? "s" : "m";
  const finished = load(LAST, size);
  const first = firstSize ? load(FIRST, firstSize, "low").catch(() => null) : null;
  develop(view, first, finished).catch(() => {});
  // the things on the desk start answering once the finished picture is in
  touch(view, { calm, size, lazy: slow, settled: finished.then(() => {}, () => {}) });
}

// Shows the picture: the first sample as soon as it is here, the finished
// one over it as a render would get there, or the finished one alone.
async function develop(view, first, finished) {
  const after = (ms) => new Promise((r) => setTimeout(r, ms, null));
  const whole = (frame) => {
    view.show(frame, null, 0);
    show(LAST);
  };
  if (!first) return whole(await finished);

  let noisy = await Promise.race([first, finished.then(() => null)]);
  if (noisy) {
    // the first sample came first: show it while the rest arrives
    view.show(noisy, null, 0);
    show(FIRST);
  } else {
    noisy = await Promise.race([first, after(GRACE)]);
  }
  const done = await finished;
  if (!noisy) return whole(done);

  await new Promise((resolve) => {
    let t0 = null;
    const frame = (now) => {
      t0 ??= now;
      const ms = now - t0;
      if (ms >= REVEAL) {
        whole(done);
        return resolve();
      }
      const m = samplesAt(ms);
      view.show(noisy, done, 1 - shareFor(m));
      show(m);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
