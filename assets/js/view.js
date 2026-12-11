// Draws the homepage's picture: the light passes of two checkpoints, added
// up (light.js), crossfaded, tone mapped, and shifted by depth as the cursor
// moves (parallax.js). One quad and seven textures, redrawn only when
// something changes: no real load on any GPU.

import { PASSES, GLSL } from "./light.js?v=33";
import { DEPTH, disparity, offsetFor, sourceUV, EASE } from "./parallax.js?v=33";

const VERTEX = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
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
uniform sampler2D loLamp, loMonitor, loRest, hiLamp, hiMonitor, hiRest, depth;
uniform float w, focus, lamp, monitor;
uniform vec2 offset;
varying vec2 uv;
${GLSL}
vec3 lit( sampler2D l, sampler2D m, sampler2D r, vec2 p ) {
  return lamp * decodeLight( texture2D( l, p ).rgb )
    + monitor * decodeLight( texture2D( m, p ).rgb )
    + decodeLight( texture2D( r, p ).rgb );
}
void main() {
  // Where did the pixel that lands here come from? See sourceUV.
  vec2 from = uv;
  for (int i = 0; i < 4; i++) from = uv - offset * (texture2D(depth, from).r - focus);
  vec3 light = mix( lit( loLamp, loMonitor, loRest, from ), lit( hiLamp, hiMonitor, hiRest, from ), w );
  gl_FragColor = vec4( toSRGB( agx( light ) ), 1.0 );
}`;

const SAMPLERS = ["loLamp", "loMonitor", "loRest", "hiLamp", "hiMonitor", "hiRest", "depth"];
const DEPTH_UNIT = 6;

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
  // the same map on the CPU, for finding what the pointer is over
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
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  // the pictures are data, not colours: no colour-space conversion on upload
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const texture = (image) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + DEPTH_UNIT + 1); // a spare unit, so no bound picture is disturbed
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
    [...SAMPLERS, "w", "focus", "lamp", "monitor", "offset"].map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  SAMPLERS.forEach((name, unit) => gl.uniform1i(u[name], unit));
  const depthTexture = texture(depthImage);
  gl.activeTexture(gl.TEXTURE0 + DEPTH_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, depthTexture);
  gl.uniform1f(u.focus, disparity(DEPTH.focus));

  // A checkpoint's three textures, made when it is first shown and dropped
  // once it is neither lo nor hi.
  const held = new Map(); // n -> [lamp, monitor, rest]
  const texturesFor = (frame) => {
    if (!held.has(frame.n)) held.set(frame.n, PASSES.map((pass) => texture(frame[pass])));
    return held.get(frame.n);
  };

  let lo = null, hi = null, w = 0, bound = "";
  const gains = { lamp: 1, monitor: 1 };
  const pointer = { x: 0, y: 0 }; // where the cursor is, -1…1 across the window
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

  function draw(now) {
    pending = false;
    const k = 1 - Math.exp(-(now - last) / 1000 / (EASE / 3));
    last = now;
    shown.x += (pointer.x - shown.x) * Math.min(1, k);
    shown.y += (pointer.y - shown.y) * Math.min(1, k);
    if (!lo) return;

    const dpr = Math.min(devicePixelRatio, 2);
    const W = Math.min(1920, Math.round(canvas.clientWidth * dpr)), H = Math.round((W * 2) / 3);
    if (canvas.width !== W || canvas.height !== H) [canvas.width, canvas.height] = [W, H];
    gl.viewport(0, 0, W, H);

    bind();
    gl.uniform1f(u.w, hi ? w : 0);
    gl.uniform1f(u.lamp, gains.lamp);
    gl.uniform1f(u.monitor, gains.monitor);
    const [ox, oy] = offsetFor(shown);
    gl.uniform2f(u.offset, ox, -oy); // the shader's v runs up, the picture's down
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // the first time a real frame is on the canvas, it can take over
    if (!drawn) {
      drawn = true;
      canvas.dispatchEvent(new Event("drawn"));
    }

    if (Math.abs(pointer.x - shown.x) + Math.abs(pointer.y - shown.y) > 0.001) request();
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
    addEventListener("pointermove", (e) => {
      pointer.x = (e.clientX / innerWidth) * 2 - 1;
      pointer.y = (e.clientY / innerHeight) * 2 - 1;
      request();
    });
    // the cursor left the window: drift back to the middle
    const home = () => {
      pointer.x = pointer.y = 0;
      request();
    };
    document.addEventListener("pointerout", (e) => e.relatedTarget || home());
    addEventListener("blur", home);
  }

  return {
    // The playback's state: frame `under` shown fully, `over` (or null) on
    // top at `weight`.
    show(under, over, weight) {
      [lo, hi, w] = [under, over, weight];
      request();
    },
    // How strong each light is: 1 is as rendered, 0 is off.
    light({ lamp, monitor }) {
      gains.lamp = lamp;
      gains.monitor = monitor;
      request();
    },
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
