# The desk, rendered in advance

## Why

The homepage path traces the desk live on the visitor's GPU: the full window
at 1.5x pixel density, 6 bounces, a fog volume, every frame, with no end. It
nearly froze David's computer. He loves the idea and the nines; it has to cost
orders of magnitude less.

## Goals

- The same desk, the same look (fog included), the same climbing counter and
  "there is no last nine." line at 1,000 samples.
- The visitor's GPU does next to nothing: no WebGL on the homepage, no 1 MB
  three.js bundle.
- The counter stays honest: it never shows more samples than the picture on
  screen has earned.

Non-goals: dragging to turn the desk (dropped); rendering on the visitor's machine.

Anti-goals: fake convergence (noise drawn on top of a clean image); a number
the picture hasn't earned; anything beyond the browser compositing two images.

## Approaches

1. **Lighter live render** (smaller, fewer bounces, no fog, capped, stops when
   sharp). Maybe 20–50x cheaper. Keeps "your GPU, right now" and dragging, but
   fans still spin. Not chosen.
2. **Rendered in advance, played back.** Real frames rendered once offline,
   shown in order with their true counts. Chosen by David: the only option that
   is orders of magnitude cheaper, and the numbers stay true.

## Design

**Offline render (run once, on David's Mac, after any scene change).**
A page under `tools/render-desk/` builds the existing scene from `desk.js`
with the existing bundle (synchronous `setScene`), at a fixed 3:2 size
(1920 × 1280, my call: the live page fits the desk's width to a 3:2 frame on every screen, so a 3:2 frame shown whole reproduces its framing on phones and desktops alike), with the current settings and fog. It accumulates samples
and saves the frame at each checkpoint n = 1, 2, 4, … 4096 (13 frames) as WebP
(`canvas.toBlob`, so no image tools to install), posted to a small local save
script that writes `assets/desk/0001.webp` … `4096.webp`. Budget: about 3 MB for
all frames. To meet it the builder may lower the quality of the noisiest frames.

**Homepage playback.** Two stacked `<img>` elements in the scene, contained on
the black page (shown whole, never cropped), and
`home.js` crossfades between them. It plays as if rendered live at a steady
~30 samples/second: 1,000 samples (the line) at ~33 s, the last frame at ~2.3
min, where it stops at 99.84%.

**Honest counter during a crossfade.** Showing frame A(2n) faded over A(n) at
weight w is a mix of n old and n new independent samples, whose noise matches
an average of n_eff = n / ((1 − w/2)² + (w/2)²) samples, which runs from n to
2n. The counter shows n_eff, and w is chosen so n_eff tracks the 30/s clock.
(Exact in linear light, close after tone mapping.)

**Edges.** Frames load in order; if the next isn't ready, the clock waits.
Hidden tab: pauses. `prefers-reduced-motion` and no JS: the last frame with
its count. The old `desk.jpg` fallback goes; the last frame replaces it.

**Cleanup.** The homepage no longer loads `three-pt.js`; it and `desk.js` stay
only for the render tool. `tools/` and `docs/` are excluded from Jekyll.
README updated (how to re-render, what the counter means now).

## Left to the builder

The save script's language, the exact WebP quality per frame, and the easing
of the crossfade within the n_eff rule.
