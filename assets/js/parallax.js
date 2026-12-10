// Depth parallax for the homepage: the pre-rendered frames are drawn through
// a small shader that shifts each pixel by its depth as the cursor moves, so
// the desk seems to turn a little under the viewer's hand. One textured
// quad, redrawn only when the frame or the cursor changes: no real load on
// any GPU. The depth map comes from tools/render-desk/depth.html.
//
// The map stores, per pixel of the frame, inverse depth scaled between NEAR
// and FAR (meters from the camera): white is NEAR or closer, black FAR or
// beyond. A pixel's shift is proportional to its inverse depth minus that
// of FOCUS, the point the motion pivots on (the camera's target, 6.7 m out;
// see makeCamera in desk.js). Empty background is stored at FOCUS too, so
// the black never moves and the desk's silhouette doesn't smear into it.
export const DEPTH = { near: 5, far: 12, focus: 6.7, url: "/assets/desk/depth.webp?v=1" };

// Inverse depth of a point `meters` from the camera, as stored in the map.
export function disparity(meters) {
  const { near, far } = DEPTH;
  return Math.min(1, Math.max(0, (1 / meters - 1 / far) / (1 / near - 1 / far)));
}

// How far the nearest part of the desk moves at the cursor's furthest
// reach, as a fraction of the picture's width.
const REACH = 0.006;
// Seconds for the picture to catch up with the cursor (most of the way).
const EASE = 0.5;

const VERTEX = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D lo, hi, depth;
uniform float w, focus;
uniform vec2 offset;
varying vec2 uv;
void main() {
  // Where did the pixel that lands here come from? Its own depth says how
  // far it moved; a few rounds of guessing settle it.
  vec2 from = uv;
  for (int i = 0; i < 4; i++) from = uv - offset * (texture2D(depth, from).r - focus);
  gl_FragColor = vec4(mix(texture2D(lo, from).rgb, texture2D(hi, from).rgb, w), 1.0);
}`;

// Draws the frames held by two <img> elements onto `canvas`. Returns null
// (and the page keeps showing the images themselves) if WebGL or the depth
// map isn't available.
export async function createParallax(canvas, images) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;

  const depthImage = new Image();
  depthImage.src = DEPTH.url;
  try {
    await depthImage.decode();
  } catch {
    return null;
  }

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
  const texture = (unit, image) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    return t;
  };
  const u = (name) => gl.getUniformLocation(program, name);
  texture(2, depthImage);
  gl.uniform1i(u("depth"), 2);
  gl.uniform1f(u("focus"), disparity(DEPTH.focus));

  // One texture per <img>, filled again whenever that image's frame changes.
  const held = new Map(images.map((img) => [img, { texture: texture(0, null), n: null }]));
  const upload = (img) => {
    const h = held.get(img);
    if (h.n === img.dataset.n || !img.complete || !img.naturalWidth) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, h.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    h.n = img.dataset.n;
  };

  let lo = images[0], hi = images[1], w = 0;
  const pointer = { x: 0, y: 0 }; // where the cursor is, -1…1 across the window
  const shown = { x: 0, y: 0 }; // where the picture is, easing toward it
  let pending = false, last = 0, drawn = false;

  function draw(now) {
    pending = false;
    const k = 1 - Math.exp(-(now - last) / 1000 / (EASE / 3));
    last = now;
    shown.x += (pointer.x - shown.x) * Math.min(1, k);
    shown.y += (pointer.y - shown.y) * Math.min(1, k);

    const dpr = Math.min(devicePixelRatio, 2);
    const W = Math.min(1920, Math.round(canvas.clientWidth * dpr)), H = Math.round((W * 2) / 3);
    if (canvas.width !== W || canvas.height !== H) [canvas.width, canvas.height] = [W, H];
    gl.viewport(0, 0, W, H);

    upload(lo);
    upload(hi);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, held.get(lo).texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, held.get(hi).texture);
    gl.uniform1i(u("lo"), 0);
    gl.uniform1i(u("hi"), 1);
    gl.uniform1f(u("w"), held.get(hi).n === hi.dataset.n ? w : 0);
    // The nearest part of the desk sits ~0.1 above FOCUS in the map; scale so
    // it moves REACH at full tilt. Up and down move less than side to side.
    const scale = REACH / 0.1;
    gl.uniform2f(u("offset"), -shown.x * scale, shown.y * scale * 1.5 * 0.5);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // the first time a real frame is on the canvas, it can take over
    if (!drawn && held.get(lo).n !== null) {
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

  for (const img of images) img.addEventListener("load", request);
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
    // The playback's state: frame `under` shown fully, `over` on top at `weight`.
    show(under, over, weight) {
      [lo, hi, w] = [under, over, weight];
      request();
    },
  };
}
