// Draws the homepage's picture: the light passes of two checkpoints, added
// up (light.js), crossfaded, tone mapped, and shifted by depth as the cursor
// or a finger moves (parallax.js). The picture is a sheet of small squares,
// each corner pushed sideways by its depth, so near things slide over far
// ones and what they uncover is filled by stretching the edge between them.
// Seven textures, redrawn only when something changes: no real load on most
// GPUs (and where a sharp screen's worth of pixels is, it draws fewer: see
// SLOW). Over it go the clips: the parts of the picture where something is
// moving (clips.js), each the same sheet again, faded out toward the edges
// of its place.

import { PASSES, SIZES, GLSL } from "./light.js?v=48";
import { DEPTH, BEAM_MAX, NOTHING, disparity, beamShift, offsetFor, sourceUV, swipeTo, EASE, GRIP } from "./parallax.js?v=48";
import { FRAME, FEATHER } from "./clips.js?v=48";

// The sheet: GRID squares across and down. A corner is `point`: where it is
// in the picture (0…1, y up) and the depth of the nearest thing in the four
// squares around it, so a thing's own edge moves with it and what stretches
// is the strip just outside. It is drawn `offset` times its depth above
// FOCUS's away from there, and nearer corners win. Where the map has
// nothing it stays put, behind everything.
const GRID = [480, 320]; // a square is two of the depth map's pixels each way
const VERTEX = `
attribute vec3 point;
uniform vec2 offset;
uniform float focus, nothing;
uniform vec2 beamShift;
varying vec2 uv, beamUV;
invariant gl_Position;
void main() {
  uv = point.xy;
  vec2 at = point.xy + offset * ((point.z > nothing ? point.z : focus) - focus);
  beamUV = at - offset * (beamShift.x + beamShift.y * (1.0 - at.y));
  gl_Position = vec4(at * 2.0 - 1.0, 0.99 - 1.98 * point.z, 1.0);
}`;

// lo and hi are two checkpoints; w is how much of hi is mixed in. The mix is
// made in linear light, where a crossfade of two renders is exactly a
// weighted mean of their samples.
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D loLamp, loMonitor, loRest, hiLamp, hiMonitor, hiRest;
uniform float w, lamp, monitor, rest;
uniform sampler2D haze;
varying vec2 uv, beamUV;
${GLSL}
vec3 passLight( sampler2D lo, sampler2D hi ) {
  return mix( decodeLight( texture2D( lo, uv ).rgb ), decodeLight( texture2D( hi, uv ).rgb ), w );
}
// The lamp pass already contains the haze. Replace just that light, in
// linear space, using the beam's own coordinates and the surface's mask.
// The haze is tinted by the spotlight (0xffb77a in linear RGB).
vec3 moveBeam(vec3 lit) {
  vec2 beam = texture2D(haze, uv).gb;
  if (beam.y == 0.0) return lit;
  float moved = texture2D(haze, beamUV).g;
  float before = beam.x * beam.x * ${BEAM_MAX};
  float after = moved * moved * ${BEAM_MAX};
  vec3 corrected = lit + (after - before) * vec3(1.0, 0.473, 0.194);
  // When the beam recedes into black, subtracting two independently
  // quantized images leaves a faint copy. Scale pure haze down instead,
  // keeping the additive correction on surfaces that reflect lamp light.
  if (moved < beam.x) {
    float ratio = moved / beam.x;
    corrected = mix(lit * ratio * ratio, corrected, smoothstep(0.0, 0.01, lit.r - before));
  }
  return mix(lit, max(corrected, vec3(0.0)), beam.y);
}
void main() {
  vec3 light = lamp * moveBeam(passLight(loLamp, hiLamp))
    + monitor * passLight(loMonitor, hiMonitor)
    + rest * passLight(loRest, hiRest);
  gl_FragColor = vec4( toSRGB( agx( light ) ), 1.0 );
}`;

// A clip's sheet. In a clip of something lifted (`own` is that thing's
// depth in the map) the thing is no longer where the depth map has it, and
// shifted by the map it would tear on whatever it has risen in front of. So
// where the clip's frame differs from the picture at rest (`lifted`, a
// small picture laid out like the clip's: see liftedMask), a corner is at
// least as near as the thing; elsewhere it follows the map, as do other
// clips (own 0) throughout. Without `lifted` (no such picture yet, or a GPU
// that can't read one here) the whole of the clip's place moves at the
// thing's depth, going over to the map's toward its edges. `spot`,
// `feather`, `fromA`, `fromB` and `mixed` are the fragment shader's `place`,
// `fade`, `cellA`, `cellB` and `blend`.
const CLIP_VERTEX = `
attribute vec3 point;
uniform vec2 offset, feather;
uniform vec4 spot, fromA, fromB;
uniform float focus, nothing, own, mixed, masked;
#ifdef LIFTED
uniform sampler2D lifted;
#endif
varying vec2 uv;
void main() {
  uv = point.xy;
  float d = point.z;
  if (own > 0.0) {
    vec2 q = (point.xy - spot.xy) / spot.zw;
    vec2 edge = min(q, 1.0 - q) / feather;
    float inside = min(edge.x, edge.y);
    float thing = smoothstep(1.0, 3.0, inside);
#ifdef LIFTED
    if (masked > 0.5) {
      vec2 at = clamp(q, 0.0, 1.0);
      thing = smoothstep(0.5, 1.5, inside)
        * mix(texture2D(lifted, fromA.xy + at * fromA.zw).r, texture2D(lifted, fromB.xy + at * fromB.zw).r, mixed);
    }
#endif
    d = mix(d, max(d, own), thing);
  }
  vec2 at = point.xy + offset * ((d > nothing ? d : focus) - focus);
  gl_Position = vec4(at * 2.0 - 1.0, 0.99 - 1.98 * d, 1.0);
}`;
// The pictures at rest must be this many samples in before a clip is
// compared with them: before that the difference is all grain.
const MASK_FROM = 256;
// The comparison is made at 1/MASK_SCALE of the size, where grain has
// mostly averaged out; MASK_OVER (of 255) is a real difference.
const MASK_SCALE = 4, MASK_OVER = 14;

// A clip over the picture: its sheet, showing its part of the picture from
// two of the clip's frames, mixed. `place`
// is the crop in the picture and `cellA`, `cellB` the two frames in the
// clip's own picture, each as x, y of the bottom left and the size; `fade`
// is how far in from the crop's edge it reaches full strength, as a share of
// the crop.
const CLIP_FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D cLamp, cMonitor, cRest;
uniform float lamp, monitor, rest, blend, alpha, round;
uniform vec2 fade;
uniform vec4 place, cellA, cellB;
varying vec2 uv;
${GLSL}
vec3 lit( vec2 p ) {
  return lamp * decodeLight( texture2D( cLamp, p ).rgb )
    + monitor * decodeLight( texture2D( cMonitor, p ).rgb )
    + rest * decodeLight( texture2D( cRest, p ).rgb );
}
void main() {
  vec2 q = (uv - place.xy) / place.zw;
  if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0) discard;
  vec2 edge = min(q, 1.0 - q) / fade;
  vec3 light = mix( lit( cellA.xy + q * cellA.zw ), lit( cellB.xy + q * cellB.zw ), blend );
  // a round crop fades out over the outer sixth of the oval that fits it
  float inside = round > 0.5 ? ( 1.0 - length( q * 2.0 - 1.0 ) ) * 6.0 : min( edge.x, edge.y );
  gl_FragColor = vec4( toSRGB( agx( light ) ), alpha * smoothstep( 0.0, 1.0, inside ) );
}`;
// The canvas is as many pixels wide as the screen shows of it, up to the
// largest picture there is; on a GPU that takes longer than SLOW ms a frame
// over SLOW_FRAMES frames in a row while the picture turns, up to WIDE.
// (SLOW is under 25 frames a second: a browser saving power draws 30.)
const WIDEST = SIZES.l, WIDE = SIZES.m, SLOW = 40, SLOW_FRAMES = 8;
const SAMPLERS = ["loLamp", "loMonitor", "loRest", "hiLamp", "hiMonitor", "hiRest"];
const HAZE_UNIT = SAMPLERS.length;
const SPARE_UNIT = HAZE_UNIT + 1; // for reading a picture in, so no bound one is disturbed

// Returns null if WebGL or the depth map isn't available (the page then
// shows a still image). A frame is { n, lamp, monitor, rest }: a checkpoint's
// sample count and its three decoded images.
export async function createView(canvas) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;

  const depthImage = new Image();
  depthImage.src = DEPTH.url;
  try {
    await depthImage.decode();
  } catch {
    return null;
  }
  // the map's numbers: for the sheet's corners and for finding what the
  // pointer is over
  const dc = document.createElement("canvas");
  dc.width = depthImage.naturalWidth;
  dc.height = depthImage.naturalHeight;
  const d2 = dc.getContext("2d", { willReadFrequently: true });
  d2.drawImage(depthImage, 0, 0);
  const depthData = d2.getImageData(0, 0, dc.width, dc.height).data;
  const depthAt = (u, v) => {
    const x = Math.min(dc.width - 1, Math.max(0, Math.floor(u * dc.width)));
    const y = Math.min(dc.height - 1, Math.max(0, Math.floor(v * dc.height)));
    return depthData[(y * dc.width + x) * 4] / 255;
  };

  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const link = (vertex, fragment) => {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vertex));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(p, 0, "point"); // the one sheet serves both programs
    gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  };
  // can a vertex shader read a picture here? (nearly everywhere)
  const canMask = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0;
  const program = link(VERTEX, FRAGMENT), clipProgram = link((canMask ? "#define LIFTED\n" : "") + CLIP_VERTEX, CLIP_FRAGMENT);
  if (!program) return null;

  // The sheet, as one strip per row of squares, bottom row first; a row's
  // last corner and the next row's first are doubled to join them.
  const [COLS, ROWS] = GRID, PER_ROW = 2 * (COLS + 1) + 2;
  // the nearest depth in each square (row 0 at the bottom)…
  const nearest = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < dc.height; y++) {
    const r = Math.min(ROWS - 1, Math.floor(((dc.height - 1 - y) / dc.height) * ROWS));
    for (let x = 0; x < dc.width; x++) {
      const i = r * COLS + Math.min(COLS - 1, Math.floor((x / dc.width) * COLS)), d = depthData[(y * dc.width + x) * 4];
      if (d > nearest[i]) nearest[i] = d;
    }
  }
  // …and so around each corner
  const around = (c, r) => {
    let d = 0;
    for (const rr of [r - 1, r]) for (const cc of [c - 1, c]) if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) d = Math.max(d, nearest[rr * COLS + cc]);
    return d / 255;
  };
  const points = new Float32Array(ROWS * PER_ROW * 3);
  let n = 0;
  const corner = (c, r) => {
    points.set([c / COLS, r / ROWS, around(c, r)], n);
    n += 3;
  };
  for (let r = 0; r < ROWS; r++) {
    corner(0, r);
    for (let c = 0; c <= COLS; c++) corner(c, r), corner(c, r + 1);
    corner(COLS, r + 1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.clearColor(0, 0, 0, 1);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  // the pictures are data, not colours: no colour-space conversion on upload
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const texture = (image) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + SPARE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    return t;
  };
  const u = Object.fromEntries(
    [...SAMPLERS, "haze", "beamShift", "w", "focus", "nothing", "lamp", "monitor", "rest", "offset"].map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  gl.useProgram(program);
  SAMPLERS.forEach((name, unit) => gl.uniform1i(u[name], unit));
  const haze = texture(depthImage);
  gl.activeTexture(gl.TEXTURE0 + HAZE_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, haze);
  gl.uniform1i(u.haze, HAZE_UNIT);
  gl.uniform1f(u.focus, disparity(DEPTH.focus));
  gl.uniform1f(u.nothing, NOTHING);

  // The clips' program: its three pictures go on units 0–2, where the main
  // picture's lower checkpoint otherwise sits (bind() puts that back).
  const cu = clipProgram
    ? Object.fromEntries(
        ["cLamp", "cMonitor", "cRest", "focus", "nothing", "own", "spot", "feather", "fromA", "fromB", "mixed", "masked", "lifted", "lamp", "monitor", "rest", "blend", "alpha", "offset", "fade", "round", "place", "cellA", "cellB"].map((name) => [name, gl.getUniformLocation(clipProgram, name)]),
      )
    : null;
  if (cu) {
    gl.useProgram(clipProgram);
    ["cLamp", "cMonitor", "cRest"].forEach((name, unit) => gl.uniform1i(cu[name], unit));
    gl.uniform1f(cu.focus, disparity(DEPTH.focus));
    gl.uniform1f(cu.nothing, NOTHING);
    if (canMask) gl.uniform1i(cu.lifted, 3);
    gl.useProgram(program);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  const clipTextures = new Map(); // clip name -> [lamp, monitor, rest]
  // Where each of a clip's frames differs from the picture at rest, which
  // is where the lifted thing (or its shadow) is: a picture laid out like
  // the clip's, MASK_SCALE times smaller, white there. `rest` is the
  // checkpoint to compare with.
  const masks = new Map(); // clip name -> { n: rest's samples, texture }
  function liftedMask(c, rest) {
    const mw = Math.ceil(c.w / MASK_SCALE), mh = Math.ceil(c.h / MASK_SCALE), W = c.cols * mw, H = c.rows * mh;
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    const differs = new Uint8Array(W * H);
    for (const pass of PASSES) {
      g.drawImage(c.images[pass], 0, 0, W, H);
      const a = g.getImageData(0, 0, W, H).data;
      const k = rest[pass].naturalWidth / FRAME.w;
      g.drawImage(rest[pass], c.x * k, c.y * k, c.w * k, c.h * k, 0, 0, mw, mh);
      const b = g.getImageData(0, 0, mw, mh).data;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4, j = ((y % mh) * mw + (x % mw)) * 4;
          const d = Math.max(Math.abs(a[i] - b[j]), Math.abs(a[i + 1] - b[j + 1]), Math.abs(a[i + 2] - b[j + 2]));
          if (d > MASK_OVER) differs[y * W + x] = 1;
        }
      }
    }
    // Within each frame: drop specks (what grain is left), then grow what
    // remains by two, so the thing's own edge is well inside.
    const spread = (from, reach, all) => {
      const to = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const x0 = x - (x % mw), y0 = y - (y % mh);
          let v = all ? 1 : 0;
          for (let dy = -reach; dy <= reach; dy++) {
            for (let dx = -reach; dx <= reach; dx++) {
              const xx = Math.min(x0 + mw - 1, Math.max(x0, x + dx)), yy = Math.min(y0 + mh - 1, Math.max(y0, y + dy));
              const on = from[yy * W + xx];
              v = all ? v & on : v | on;
            }
          }
          to[y * W + x] = v;
        }
      }
      return to;
    };
    const mask = spread(spread(differs, 1, true), 3, false);
    const out = g.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = mask[i] * 255;
      out.data[i * 4 + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    return texture(cv);
  }
  let overlays = [];
  // A frame's cell in a clip's picture, bottom left and size, y up.
  const cell = (c, i) => [(i % c.cols) / c.cols, 1 - (Math.floor(i / c.cols) + 1) / c.rows, 1 / c.cols, 1 / c.rows];
  function drawClips(ox, oy) {
    gl.useProgram(clipProgram);
    gl.enable(gl.BLEND);
    gl.uniform1f(cu.lamp, gains.lamp);
    gl.uniform1f(cu.monitor, gains.monitor);
    gl.uniform1f(cu.rest, gains.rest);
    gl.uniform2f(cu.offset, ox, -oy);
    for (const c of overlays) {
      if (!clipTextures.has(c.name)) clipTextures.set(c.name, PASSES.map((pass) => texture(c.images[pass])));
      clipTextures.get(c.name).forEach((t, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      const place = [c.x / FRAME.w, 1 - (c.y + c.h) / FRAME.h, c.w / FRAME.w, c.h / FRAME.h];
      gl.uniform4fv(cu.place, place);
      gl.uniform4fv(cu.spot, place);
      gl.uniform2f(cu.feather, FEATHER / c.w, FEATHER / c.h);
      gl.uniform1f(cu.own, c.own || 0);
      let masked = false;
      if (c.own && canMask) {
        const rest = hi || lo;
        if (rest.n >= MASK_FROM && masks.get(c.name)?.n !== rest.n) {
          if (masks.has(c.name)) gl.deleteTexture(masks.get(c.name).texture);
          masks.set(c.name, { n: rest.n, texture: liftedMask(c, rest) });
        }
        if (masks.has(c.name)) {
          gl.activeTexture(gl.TEXTURE0 + 3);
          gl.bindTexture(gl.TEXTURE_2D, masks.get(c.name).texture);
          masked = true;
        }
      }
      gl.uniform1f(cu.masked, masked ? 1 : 0);
      gl.uniform4fv(cu.fromA, cell(c, c.a));
      gl.uniform4fv(cu.fromB, cell(c, c.b));
      gl.uniform1f(cu.mixed, c.mix);
      // A lifted thing's sheet folds only over itself: nearer parts of it
      // win, and it goes over the picture. One that follows the map lies
      // on the picture as it is.
      if (c.own) {
        gl.enable(gl.DEPTH_TEST);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      } else gl.disable(gl.DEPTH_TEST);
      gl.uniform4fv(cu.cellA, cell(c, c.a));
      gl.uniform4fv(cu.cellB, cell(c, c.b));
      gl.uniform2f(cu.fade, FEATHER / c.w, FEATHER / c.h);
      gl.uniform1f(cu.round, c.round ? 1 : 0);
      gl.uniform1f(cu.blend, c.mix);
      gl.uniform1f(cu.alpha, c.alpha);
      // just the rows its place is in
      const from = Math.max(0, Math.floor((1 - (c.y + c.h) / FRAME.h) * ROWS)), to = Math.min(ROWS, Math.ceil((1 - c.y / FRAME.h) * ROWS));
      gl.drawArrays(gl.TRIANGLE_STRIP, from * PER_ROW, (to - from) * PER_ROW);
    }
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    bound = ""; // units 0–2 now hold a clip
  }

  // A checkpoint's three textures, made when it is first shown and dropped
  // once it is neither lo nor hi.
  const held = new Map(); // n -> [lamp, monitor, rest]
  const texturesFor = (frame) => {
    if (!held.has(frame.n)) held.set(frame.n, PASSES.map((pass) => texture(frame[pass])));
    return held.get(frame.n);
  };

  let lo = null, hi = null, w = 0, bound = "";
  const gains = { lamp: 1, monitor: 1, rest: 1 };
  const pointer = { x: 0, y: 0 }; // where the cursor is, -1…1 across the window (a finger: swipeTo)
  let finger = null; // the finger turning the picture, and where it came down
  const shown = { x: 0, y: 0 }; // where the picture is, easing toward it
  let pending = false, last = 0, drawn = false;

  function bind() {
    const key = `${lo.n}/${hi ? hi.n : ""}`;
    if (key === bound) return;
    bound = key;
    const a = texturesFor(lo), b = hi ? texturesFor(hi) : a;
    [...a, ...b].forEach((t, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    for (const [n, textures] of held) {
      if (n === lo.n || n === hi?.n) continue;
      textures.forEach((t) => gl.deleteTexture(t));
      held.delete(n);
    }
  }

  let widest = WIDEST, slowFrames = 0, moving = false;
  function draw(now) {
    pending = false;
    const gap = now - last;
    const k = 1 - Math.exp(-gap / 1000 / ((finger ? GRIP : EASE) / 3));
    last = now;
    shown.x += (pointer.x - shown.x) * Math.min(1, k);
    shown.y += (pointer.y - shown.y) * Math.min(1, k);
    if (!lo) return;

    // (a frame right after the last one: `gap` is how long this GPU takes)
    if (moving && gap < 250) slowFrames = gap > SLOW ? slowFrames + 1 : 0;
    if (slowFrames >= SLOW_FRAMES) widest = WIDE;
    const dpr = Math.min(devicePixelRatio, 2);
    const W = Math.min(widest, Math.round(canvas.clientWidth * dpr)), H = Math.round((W * 2) / 3);
    if (canvas.width !== W || canvas.height !== H) [canvas.width, canvas.height] = [W, H];
    gl.viewport(0, 0, W, H);

    bind();
    gl.uniform1f(u.w, hi ? w : 0);
    gl.uniform1f(u.lamp, gains.lamp);
    gl.uniform1f(u.monitor, gains.monitor);
    gl.uniform1f(u.rest, gains.rest);
    const [ox, oy] = offsetFor(shown);
    gl.uniform2fv(u.beamShift, beamShift(oy));
    gl.uniform2f(u.offset, ox, -oy); // the shader's v runs up, the picture's down
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, ROWS * PER_ROW);
    if (cu && overlays.length) drawClips(ox, oy);
    // the first time a real frame is on the canvas, it can take over
    if (!drawn) {
      drawn = true;
      canvas.dispatchEvent(new Event("drawn"));
    }

    moving = Math.abs(pointer.x - shown.x) + Math.abs(pointer.y - shown.y) > 0.001;
    if (moving) request();
  }
  function request() {
    if (pending) return;
    pending = true;
    requestAnimationFrame((now) => {
      if (!last) last = now;
      draw(now);
    });
  }

  addEventListener("resize", request);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // the cursor left the window, or the finger lifted: drift back to the middle
    const home = () => {
      finger = null;
      pointer.x = pointer.y = 0;
      request();
    };
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "touch") {
        pointer.x = (e.clientX / innerWidth) * 2 - 1;
        pointer.y = (e.clientY / innerHeight) * 2 - 1;
      } else if (finger?.id === e.pointerId) {
        // a swipe turns the picture, further than the cursor does
        Object.assign(pointer, swipeTo((e.clientX - finger.x) / innerWidth, (e.clientY - finger.y) / innerWidth));
      } else return;
      request();
    });
    // one finger turns it; a second is a pinch, which is the browser's
    addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      if (e.isPrimary) finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
      else home();
    }, true);
    for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (e) => e.pointerId === finger?.id && home(), true);
    document.addEventListener("pointerout", (e) => e.relatedTarget || home());
    addEventListener("blur", home);
  }

  return {
    // What is shown: frame `under`, with `over` (or null) mixed in at
    // `weight`.
    show(under, over, weight) {
      [lo, hi, w] = [under, over, weight];
      request();
    },
    // How strong each light is: 1 is as rendered, 0 is off. `rest` is the
    // laptop's screen (and the little else that pass holds: see light.js).
    light({ lamp, monitor, rest = 1 }) {
      gains.lamp = lamp;
      gains.monitor = monitor;
      gains.rest = rest;
      request();
    },
    // The clips to draw over the picture, each { name, images: { lamp,
    // monitor, rest }, x, y, w, h (its place, in FRAME's pixels), cols, rows,
    // a, b, mix, alpha (see frameOf in clips.js), round (cut to the oval
    // that fits its place), own (for a lifted thing, the depth it is at in
    // the map: see CLIP_VERTEX) }. A clip's pictures are
    // read the first time it is drawn and kept.
    clips(list) {
      if (!list.length && !overlays.length) return;
      overlays = list;
      request();
    },
    // The widest picture this GPU takes (its largest texture, in pixels).
    limit: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    // The depth map at a point of the picture (0…1 from its top left).
    depth: depthAt,
    // The point of the picture (0…1 from its top left) now drawn under a
    // point of the window, or null outside the picture.
    at(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      const x = (clientX - r.left) / r.width, y = (clientY - r.top) / r.height;
      if (!(x >= 0 && x < 1 && y >= 0 && y < 1)) return null;
      return sourceUV(depthAt, offsetFor(shown), x, y);
    },
  };
}
