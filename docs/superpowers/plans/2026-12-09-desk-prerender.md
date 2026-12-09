# Desk Pre-render Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the homepage's live path tracer with 13 frames rendered once offline and played back with an honest counter.

**Architecture:** An offline tool page renders the existing `desk.js` scene and saves checkpoint frames through a tiny local Node server. The homepage loads only images plus a small pure-math module (`playback.js`) that maps a 30 samples/s clock to a frame pair, a crossfade weight and the effective sample count shown.

**Tech Stack:** Static HTML/CSS/ES modules, Jekyll (Pages), Node 24 (`node --test`, `node:http`) for tests and the save server; the existing `assets/vendor/three-pt.js` only in the render tool.

**Spec:** `docs/superpowers/specs/2026-12-09-desk-prerender-design.md`

## Global Constraints

- Checkpoints n = 1, 2, 4, … 4096 (13 frames), files `assets/desk/0001.webp` … `assets/desk/4096.webp`.
- Render size 1920 × 1280 (3:2), current scene settings, fog kept.
- Clock: 30 samples/second. Fidelity 1 − 0.1/√n; display truncated, never 100.
- n_eff(n, w) = n / ((1 − w/2)² + (w/2)²).
- Line "there is no last nine." appears at 1,000 samples.
- Homepage loads no WebGL, no `three-pt.js`.
- Frames budget about 3 MB total.
- `tools/` and `docs/` excluded from Jekyll (done).
- Bump every `?v=N` in HTML files to the same new number when CSS/JS change (README rule).

## Review Focus

- Slow network: the next frame isn't loaded yet → the clock holds; the counter never runs ahead of the picture.
- Tab hidden for minutes, then shown → no jump; resumes from where it was (frame step capped at 100 ms).
- `prefers-reduced-motion` → last frame and 99.84% at once, no animation.
- Narrow portrait phone and ultra-wide desktop → whole desk visible, no seam where the image meets the page.
- End of playback → holds at 99.84%, never shows 100.

---

### Task 1: Playback math

**Files:**
- Create: `assets/js/playback.js`
- Test: `tools/test/playback.test.mjs`

**Interfaces:**
- Produces: `CHECKPOINTS: number[]`, `RATE = 30`, `frameUrl(n): string` (`/assets/desk/0001.webp?v=1` style), `fidelity(n): number`, `format(n): string` (moved from home.js), `effectiveSamples(n, w): number`, `weightFor(n, m): number` (inverse: w = 1 − √(2n/m − 1)), `frameAt(samples): {lo, hi, w, shown}` (`hi` null past the last checkpoint), `advance(samples, dtMs, loadedUpTo): number`.

- [ ] Write tests: `effectiveSamples(n,0)==n`, `effectiveSamples(n,1)==2n`; `weightFor` inverts it (n=64, m=100); `frameAt(100)` → lo 64, hi 128, shown ≈ 100; `frameAt(0.2).shown == 1`; `frameAt(9999)` → lo 4096, hi null, shown 4096; `format(4096) == "99.84"`; `format(1e12)` doesn't start with "100"; `advance(10, 60_000, 4096)` adds at most 3 (100 ms cap); `advance(60, 1000, 64)` returns 64 (holds at loaded frame).
- [ ] Run `node --test tools/test/*.test.mjs` → FAIL (module missing).
- [ ] Implement `assets/js/playback.js`.
- [ ] Run `node --test tools/test/*.test.mjs` → PASS. Commit.

### Task 2: Offline render tool

**Files:**
- Create: `tools/render-desk/serve.mjs` (serves the repo root statically on 127.0.0.1:4100; `PUT /save/<NNNN>.webp` writes `assets/desk/<NNNN>.webp`, names checked against `^\d{4}\.webp$`)
- Create: `tools/render-desk/index.html`, `tools/render-desk/render.js`

**Interfaces:**
- Consumes: `buildDesk()`, `makeCamera(aspect)` from `assets/js/desk.js`; `CHECKPOINTS` from `playback.js`.

- [ ] render.js: renderer 1920×1280, pixel ratio 1, `preserveDrawingBuffer: true`, AgX, the same path tracer settings as `home.js` today, `pt.setScene` (sync). Loop on a MessageChannel tick (not rAF, so a hidden pane keeps going); at each checkpoint where `pt.samples` reaches n (exact within 1e-6), `toBlob('image/webp', q)` and PUT. Status text on the page: samples, frames saved, done.
- [ ] Run `node tools/render-desk/serve.mjs`, open `http://127.0.0.1:4100/tools/render-desk/`, check 0001–0004 land in `assets/desk/`. Commit the tool.

### Task 3: Render the frames

- [ ] Full run to 4096. Check: 13 files, total ≤ ~3 MB (else lower q for the noisy frames and rerun), corners of 4096.webp near black (sets the page match in Task 4). Commit frames.

### Task 4: Homepage playback

**Files:**
- Modify: `index.html` (drop three-pt modulepreload and `desk.jpg` img; two `<img>` in `.scene`; `<noscript>` with the last frame and its 99.84%)
- Rewrite: `assets/js/home.js` (preload frames in order, track `loadedUpTo`, rAF loop: `advance` → `frameAt` → set the two images' src/opacity by swapping roles at each checkpoint, `show(shown)`; reduced motion → last frame)
- Modify: `assets/css/site.css` (`.scene` images `object-fit: contain`, no grab cursor, no opacity transition; scene background matched to the frame's edge)

- [ ] Implement; run `node --test tools/test/*.test.mjs` → PASS; bump `?v=`.
- [ ] Preview at localhost:4001: no WebGL context on the page, counter climbs from 90%, crossfades without flicker, line at 1,000, stops at 99.84%; phone (375×812) and wide (1920×800) show the whole desk with no seam; reduced motion. Commit.

### Task 5: README

- [ ] Replace the homepage bullet and the `desk.jpg` paragraph: what the counter means now, how to re-render (`node tools/render-desk/serve.mjs`, open the page, wait for done, commit `assets/desk/`), that the bundle is only for the tool. Commit.
