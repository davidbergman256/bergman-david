# Interactive desk, stage 1 (the proof): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the current scene, the homepage sums three light passes on the page, a click on the lamp turns it off and on, and hovering the monitor brightens it.

**Architecture:** The render page path traces the scene once per light group and saves each checkpoint in linear light, log-encoded into 8 bits. The homepage's WebGL view decodes and sums the passes, tone maps (AgX, as three.js does), and keeps the depth parallax. An object map (flat colour per object) tells the page what the pointer is over.

**Tech Stack:** Plain ES modules, WebGL 1, three.js 0.187 + three-gpu-pathtracer (vendored bundle, tools only), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-11-interactive-desk-design.md` (stage 1 of its build order). Later stages get their own plans once this one has settled the encoding.

## Global Constraints

- Homepage loads no three.js. Only `tools/render-desk/` imports `/assets/vendor/three-pt.js`.
- Passes: `lamp`, `monitor`, `rest`, in that order everywhere. `rest` holds the laptop screen, the power strip's switch light and `scene.environment`. Fog is in every pass.
- Tone mapping: AgX, exposure 1.0, constants copied from the bundle; then the sRGB curve.
- Pass files: `/assets/desk/{pass}-{NNNN}.webp` (1920 × 1280). Object map: `/assets/desk/objects.png` (960 × 640, no antialiasing). Fallback still: `/assets/desk/still.webp`.
- This stage renders checkpoints 1 … 256 only (`?to=256`).
- Cache busting: bump every `?v=32` to `?v=33`; `VERSION` in `playback.js` to 2.
- Counter rule unchanged: never shows more samples than the picture holds.
- Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Nothing is pushed.

## Review Focus

1. **No WebGL, or the passes fail to load.** The page must still show the desk: the still image and the final count. Test: Task 4 browser check with WebGL disabled by flag.
2. **Pixel with no light in a pass.** Code 0 must decode to exactly 0, not to the bottom of the log range, or three "black" passes add up to grey. Test in Task 1.
3. **Pointer over an object's edge.** One pixel off a thin object (lamp arm) should still hit. Test in Task 3 (lookup with radius).
4. **Parallax-shifted picture.** With the cursor far to one side, the hit must follow the object as drawn, not its rest position. Test: Task 4 browser check at the window's edge.
5. **Lamp toggled mid-convergence and with reduced motion.** Both must work. Test: Task 4 browser checks.

---

### Task 1: Encoding and tone mapping (`assets/js/light.js`)

**Files:**
- Create: `assets/js/light.js`
- Test: `tools/test/light.test.mjs`

**Interfaces — Produces:**
- `PASSES = ["lamp", "monitor", "rest"]`
- `EV = { min: -13, max: 4.1 }` (log2 of linear light)
- `encode(x: number) -> number` in 0…1: 0 for x ≤ 2^EV.min, else `(log2(x) - EV.min) / (EV.max - EV.min)` clamped to 1, floored so the result is never below 1/255 for any x above the floor.
- `decode(v: number) -> number`: exactly 0 for v < 0.5/255, else `2^(EV.min + v·(EV.max - EV.min))`.
- `agx([r, g, b]) -> [r, g, b]`: linear sRGB in, display-linear out (the bundle's `AgXToneMapping` at exposure 1).
- `srgb(x) -> number`: the sRGB transfer curve.
- `passUrl(pass, n) -> string`
- `GLSL: string`: `vec3 decodeLight(vec3 v)`, `vec3 agx(vec3 c)`, `vec3 toSRGB(vec3 c)`, same constants.

- [ ] **Step 1: Write the failing tests**

```js
test("round trip stays within one code step", () => {
  for (const x of [2e-4, 1e-3, 0.01, 0.18, 1, 5, 16]) {
    const back = decode(Math.round(encode(x) * 255) / 255);
    assert.ok(Math.abs(Math.log2(back / x)) < 0.04, `${x} -> ${back}`);
  }
});
test("no light decodes to exactly none", () => {
  assert.equal(encode(0), 0);
  assert.equal(decode(0), 0);
  assert.ok(encode(1.3e-4) * 255 >= 1); // just above the floor is not lost
});
test("agx: black stays black, white stays below 1, grey is monotonic", () => {
  assert.ok(agx([0, 0, 0]).every((c) => c < 1e-3));
  let last = -1;
  for (const x of [0.001, 0.01, 0.1, 1, 10]) { const y = agx([x, x, x])[0]; assert.ok(y > last && y <= 1); last = y; }
});
test("agx: mid grey lands where three.js puts it", () => close(srgb(agx([0.18, 0.18, 0.18])[0]), 0.5, 0.02));
test("pass urls", () => assert.equal(passUrl("lamp", 16), "/assets/desk/lamp-0016.webp?v=2"));
```

- [ ] **Step 2:** Run `node --test tools/test/*.test.mjs`. Expected: FAIL, cannot find `light.js`.
- [ ] **Step 3:** Implement `light.js`. The GLSL string and the JS functions share one set of constants (matrices as arrays, joined into the GLSL).
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 2: Render the passes

**Files:**
- Create: `assets/js/scene/passes.js`
- Modify: `tools/render-desk/render.js`, `tools/render-desk/serve.mjs`, `assets/js/scene/cables.js` (nothing if the switch light can be found by its emissive colour), `assets/js/playback.js` (`VERSION = 2`; drop `frameUrl`), `tools/test/playback.test.mjs`

**Interfaces — Consumes:** `PASSES`, `encode`, `agx`, `srgb` from Task 1.
**Produces:**
- `only(scene, light, pass)`: leaves just that pass's sources on. Lamp = the `SpotLight` and materials named `*_light`; monitor = the mesh with `userData.screen === "monitor"`; rest = every other emissive material and `scene.environmentIntensity`. Remembers the original strengths so it can be called again with another pass.
- Saved files as in Global Constraints.

- [ ] **Step 1:** `passes.js`.
- [ ] **Step 2:** `render.js`: for each pass (or just `?pass=NAME`): `only(…)`, `pt.setScene`, wait for shaders, render to each checkpoint, read `pt.target` back as floats (`renderer.readRenderTargetPixels`), `encode` into a 2D canvas, save as WebP (quality 0.9; `toDataURL`, as `depth.js` does). Keep the last checkpoint's floats per pass; after the last pass, sum them, `agx` + `srgb`, save `still.webp`. `?preview` keeps working (all lights, tone-mapped canvas, as now). Log each pass's mean linear light.
- [ ] **Step 3:** `serve.mjs`: accept `^(lamp|monitor|rest)-\d{4}\.webp$`, `still.webp`, `depth.webp`, `objects.png`.
- [ ] **Step 4:** Run the server, open `http://127.0.0.1:4100/tools/render-desk/?to=256`. Expected: server log shows 27 pass frames and `still.webp` saved; `still.webp` looks like the old `0256.webp` (compare side by side; mean brightness within 5%).
- [ ] **Step 5:** Commit code (frames stay untracked until the full render).

### Task 3: The object map

**Files:**
- Create: `assets/js/objects.js`, `tools/render-desk/objects.html`, `tools/render-desk/objects.js`, `tools/render-desk/objects.sh`
- Modify: `assets/js/desk.js`, `assets/js/scene/lamp.js`, `assets/js/scene/violin.js` (tags)
- Test: `tools/test/objects.test.mjs`

**Interfaces — Produces:**
- `OBJECTS = ["monitor", "lamp", "speakers", "violin", "chips", "notebook"]`; object i is drawn as grey `(i + 1) × 32`.
- Scene tags: `userData.object = name` on the monitor group, the lamp model, both speaker groups, the violin and bow. (Chips and notebook are tagged in their own stages.)
- `lookup(data: Uint8ClampedArray, w, h, u, v, radius = 6) -> string | null`: the object at (u, v) (0…1, origin top left), or the nearest one within `radius` pixels.
- `loadObjects(url) -> Promise<(u, v) => string | null>`

- [ ] **Step 1: Tests** (a 20 × 10 synthetic map with one 4 × 4 block of grey 64):

```js
test("inside the block", () => assert.equal(lookup(map, 20, 10, 0.5, 0.5), "lamp"));
test("two pixels off the edge still hits", () => assert.equal(lookup(map, 20, 10, 0.375, 0.5, 3), "lamp"));
test("far away is nothing", () => assert.equal(lookup(map, 20, 10, 0.02, 0.05, 2), null));
test("outside the picture is nothing", () => assert.equal(lookup(map, 20, 10, 1.4, 0.5), null));
```

- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement `objects.js`. **Step 4:** Run, expect PASS.
- [ ] **Step 5:** `objects.html/.js/.sh` after `depth.*`: flat `MeshBasicMaterial` per tagged object (nearest tagged ancestor), everything else black but still drawn (so the desk hides what's behind it), fog hidden, no antialiasing, saved as PNG.
- [ ] **Step 6:** Run `tools/render-desk/objects.sh`. Expected: title `saved`; the PNG shows four grey shapes where the monitor, lamp, speakers and violin are.
- [ ] **Step 7:** Commit.

### Task 4: The page

**Files:**
- Create: `assets/js/view.js` (replaces `createParallax`)
- Modify: `assets/js/parallax.js` (keeps `DEPTH`, `disparity`; gains `sourceUV`), `assets/js/home.js`, `index.html`, `assets/css/site.css`, every `?v=32`
- Test: `tools/test/parallax.test.mjs`

**Interfaces — Consumes:** Tasks 1 and 3.
**Produces:**
- `sourceUV(depthAt: (u, v) => number, offset: [x, y], u, v) -> [u, v]`: the shader's four-round lookup, on the CPU.
- `createView(canvas) -> Promise<null | { show(lo, hi, w), light({ lamp, monitor }), at(clientX, clientY) -> [u, v] | null }>` where `lo`/`hi` are `{ n, lamp, monitor, rest }` (decoded `Image`s; `hi` may be null). Fires `drawn` on the canvas after its first real frame.
- Page behaviour: lamp click eases the lamp gain 1 ↔ 0 over 150 ms; monitor hover eases its gain 1 → 1.5 over 200 ms; cursor is `pointer` over lamp and monitor. Without WebGL: `still.webp` and the last count.

- [ ] **Step 1: Test** `sourceUV` with a flat depth equal to focus returns its input; with depth = focus + 0.1 everywhere and offset [0.06, 0] returns `[u - 0.006, v]`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement `sourceUV`; expect PASS.
- [ ] **Step 4:** `view.js`: one quad; six pass textures (lo and hi) plus depth; textures cached per checkpoint and freed when a checkpoint is no longer lo or hi; fragment shader `tone(mix(sum(lo), sum(hi), w))` with `highp` where available.
- [ ] **Step 5:** `home.js`: load each checkpoint's three images before counting it as loaded; feed `view.show`; wire pointer, lamp and monitor; reduced motion loads only the last checkpoint and switches the lamp without easing. `index.html`: one `<img data-still>` and the canvas; remove the "there is no last nine." line.
- [ ] **Step 6:** Browser checks on `http://localhost:4001/` (set `LAST` to 256 for this stage):
  - picture at rest matches `still.webp`; counter climbs to 99.37%
  - click lamp: desk goes dark, screens stay; click again: back
  - hover monitor: screen and nearby desk brighten
  - cursor at the far left edge of the window: lamp still clickable where it is drawn
  - lamp toggled during the first second (noisy frames) works
  - phone size (375 × 812): same
  - no console errors
- [ ] **Step 7:** Run all tests. Commit.
