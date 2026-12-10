// The homepage: the desk, path traced once in advance (tools/render-desk/)
// and played back as if rendering live. No WebGL here: two images and a
// crossfade. The counter is the convergence of the picture on screen; see
// playback.js for how a crossfade's sample count is worked out.

import { CHECKPOINTS, frameUrl, frameAt, advance, format } from "./playback.js?v=32";

const [first, second] = document.querySelectorAll("[data-frame]");
const counter = document.querySelector("[data-nines]");

// On a touch screen there's no hover: a tap on the counter shows its aside.
const asking = document.querySelector("[data-asking]");
asking.addEventListener("click", () => asking.classList.toggle("is-asking"));
const line = document.querySelector("[data-line]");
const LINE_AT = 1000; // samples per pixel before the line appears
const LAST = CHECKPOINTS.at(-1);

let shownLine = false;
function show(n) {
  counter.textContent = `${format(n)}%`;
  if (!shownLine && n >= LINE_AT) {
    shownLine = true;
    line.classList.add("is-shown");
  }
}

function place(img, n) {
  if (+img.dataset.n === n) return;
  img.dataset.n = n;
  img.src = frameUrl(n);
}

// Without motion: the last frame and its count, at once.
if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
  place(first, LAST);
  show(LAST);
} else {
  play();
}

function play() {
  // Fetch the frames in order. The clock never runs past the last one ready,
  // so the counter can't get ahead of the picture on a slow connection.
  let loadedUpTo = 0;
  (async () => {
    for (const n of CHECKPOINTS) {
      const img = new Image();
      img.src = frameUrl(n);
      try {
        await img.decode();
      } catch {
        return; // hold at the last good frame
      }
      loadedUpTo = n;
    }
  })();

  // `under` shows frame lo at full strength; `over` shows frame hi on top at
  // weight w. At each checkpoint they trade places, so no visible image ever
  // changes its source.
  let under = first, over = second;
  under.style.zIndex = 0;
  over.style.zIndex = 1;
  over.style.opacity = 0;

  function paint({ lo, hi, w }) {
    if (+under.dataset.n !== lo) {
      if (+over.dataset.n === lo) {
        [under, over] = [over, under];
        under.style.zIndex = 0;
        over.style.zIndex = 1;
        over.style.opacity = 0;
      }
      place(under, lo);
      under.style.opacity = 1;
    }
    if (hi === null) {
      over.style.opacity = 0;
      return;
    }
    if (+over.dataset.n !== hi) {
      over.style.opacity = 0;
      place(over, hi);
    }
    over.style.opacity = w;
  }

  let samples = 0;
  let last = performance.now();
  const loop = (now) => {
    samples = advance(samples, now - last, loadedUpTo);
    last = now;
    const f = frameAt(samples);
    paint(f);
    show(f.shown);
    if (f.hi !== null) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
