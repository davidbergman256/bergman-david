// A small gaussian splat renderer: WebGL2, orthographic camera, no library.
//
// Every splat is a 3D gaussian (center, covariance, color, opacity). Seen
// through an orthographic camera, a 3D gaussian projects to a 2D gaussian
// whose covariance is the top-left 2x2 of R Σ Rᵀ, where R rotates world into
// view space. Each splat is drawn as a quad sized to three standard
// deviations, shaded with exp(-r²/2), and blended back to front.
//
// Splats carry a random rank in [0, 1). The `density` uniform hides every
// splat whose rank is above it and grows the rest by 1/√density, so the
// picture covers the same area at any density and only its detail changes.

export const KIND = { surface: 0, glow: 1, mote: 2, leaf: 3, beyond: 4, lamp: 5 };

const TEX_W = 2048;

const VERT = `#version 300 es
precision highp float;
precision highp int;
in vec2 aQuad;
in uint aIndex;
uniform highp sampler2D uPos;   // xyz center, w rank
uniform highp sampler2D uCovA;  // xx xy xz yy
uniform highp sampler2D uCovB;  // yz zz kind phase
uniform highp sampler2D uCol;   // base rgb (linear), opacity
uniform highp sampler2D uLit;   // lamp rgb (linear), reach
uniform mat3 uView;             // world -> view rotation (rows: right, up, back)
uniform vec3 uTarget;
uniform vec2 uScale;            // world units -> NDC
uniform vec2 uOffset;           // NDC shift of the target
uniform vec2 uPx;               // NDC size of one pixel
uniform float uDensity, uLamp, uTime, uReach, uMotes, uMaxMul;
out vec4 vColor;
out vec2 vUv;
flat out float vAdd;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  ivec2 tc = ivec2(int(aIndex) % ${TEX_W}, int(aIndex) / ${TEX_W});
  vec4 P = texelFetch(uPos, tc, 0);
  vec4 A = texelFetch(uCovA, tc, 0);
  vec4 B = texelFetch(uCovB, tc, 0);
  vec4 C = texelFetch(uCol, tc, 0);
  vec4 L = texelFetch(uLit, tc, 0);
  int kind = int(B.z + 0.5);
  float rank = P.w;
  float alpha = C.a;

  // Splats out beyond the room ignore density and wait for the reach.
  bool beyond = kind == ${KIND.beyond};
  if (beyond) {
    if (L.a > uReach) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    alpha *= smoothstep(uReach, uReach - 1.5, L.a);
  } else if (rank > uDensity) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float mul = beyond ? 1.0 : clamp(inversesqrt(max(uDensity, 1e-5)), 1.0, uMaxMul);
  if (!beyond) alpha *= smoothstep(uDensity, uDensity * 0.82, rank);

  vec3 pos = P.xyz;
  float phase = B.w;
  if (kind == ${KIND.mote}) {
    alpha *= uMotes * (0.55 + 0.45 * sin(uTime * 0.9 + phase * 7.0));
    pos += vec3(sin(uTime * 0.21 + phase * 6.3), fract(uTime * 0.035 + phase) * 1.6 - 0.8, cos(uTime * 0.17 + phase * 4.1)) * vec3(0.18, 1.0, 0.18);
  } else if (kind == ${KIND.leaf}) {
    pos += vec3(sin(uTime * 0.7 + phase * 6.28 + pos.y * 2.0), 0.0, cos(uTime * 0.55 + phase * 6.28)) * 0.012;
  }

  mat3 S = mat3(A.x, A.y, A.z, A.y, A.w, B.x, A.z, B.x, B.y) * (mul * mul);
  // Larger splats also round off, so sparse pictures read as soft blobs.
  float iso = 0.012 * (mul - 1.0);
  S += mat3(iso * iso);
  mat3 V = uView * S * transpose(uView);
  vec2 sx = uScale / uPx; // world -> pixels
  float a = V[0][0] * sx.x * sx.x + 0.3;
  float b = V[0][1] * sx.x * sx.y;
  float d = V[1][1] * sx.y * sx.y + 0.3;
  float mid = 0.5 * (a + d);
  float rad = length(vec2(0.5 * (a - d), b));
  float l1 = mid + rad;
  float l2 = max(mid - rad, 0.1);
  vec2 v1 = abs(b) < 1e-6 ? (a >= d ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) : normalize(vec2(b, l1 - a));
  vec2 v2 = vec2(-v1.y, v1.x);
  float r1 = min(3.0 * sqrt(l1), 1024.0);
  float r2 = min(3.0 * sqrt(l2), 1024.0);

  vec3 vp = uView * (pos - uTarget);
  vec2 center = vp.xy * uScale + uOffset;
  vec2 corner = (aQuad.x * v1 * r1 + aQuad.y * v2 * r2) * uPx;
  gl_Position = vec4(center + corner, 0.0, 1.0);
  vUv = aQuad * 3.0;

  float lamp = kind == ${KIND.lamp} ? uLamp : 1.0;
  vec3 lin = C.rgb + L.rgb * uLamp;
  if (kind == ${KIND.glow}) lin = C.rgb * uLamp;
  vec3 col = pow(aces(lin * 1.1), vec3(1.0 / 2.2));
  vAdd = (kind == ${KIND.glow} || kind == ${KIND.mote}) ? 1.0 : 0.0;
  vColor = vec4(col, alpha * lamp);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vUv;
flat in float vAdd;
out vec4 outColor;
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 9.0) discard;
  float a = vColor.a * exp(-0.5 * r2);
  if (a < 1.0 / 255.0) discard;
  // Premultiplied: glow and motes write no alpha, so they only add light.
  outColor = vec4(vColor.rgb * a, a * (1.0 - vAdd));
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function dataTexture(gl, data, rows) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEX_W, rows, 0, gl.RGBA, gl.FLOAT, data);
  return t;
}

// A growable list of splats. Covariance is built from a scale per axis and
// an orthonormal frame (u, v, n), so a surface splat is a disc lying in the
// surface: wide along u and v, thin along n.
export class SplatSet {
  constructor() {
    this.pos = [];
    this.cov = [];
    this.col = [];
    this.lit = [];
    this.meta = [];
    this.normal = [];
    this.count = 0;
  }

  // frame: [u, v, n] unit vectors; s: [su, sv, sn] standard deviations.
  add(p, frame, s, color, opacity, opts = {}) {
    const [u, v, n] = frame;
    const c = [0, 0, 0, 0, 0, 0];
    const axes = [u, v, n];
    for (let k = 0; k < 3; k++) {
      const a = axes[k];
      const s2 = s[k] * s[k];
      c[0] += a[0] * a[0] * s2;
      c[1] += a[0] * a[1] * s2;
      c[2] += a[0] * a[2] * s2;
      c[3] += a[1] * a[1] * s2;
      c[4] += a[1] * a[2] * s2;
      c[5] += a[2] * a[2] * s2;
    }
    this.pos.push(p[0], p[1], p[2], opts.rank ?? Math.random());
    this.cov.push(c[0], c[1], c[2], c[3], c[4], c[5], opts.kind ?? KIND.surface, opts.phase ?? Math.random());
    this.col.push(color[0], color[1], color[2], opacity);
    this.lit.push(0, 0, 0, opts.reach ?? 0);
    this.normal.push(n[0], n[1], n[2], opts.wrap ?? 0);
    this.count++;
    return this.count - 1;
  }

  setLit(i, rgb) {
    this.lit[i * 4] = rgb[0];
    this.lit[i * 4 + 1] = rgb[1];
    this.lit[i * 4 + 2] = rgb[2];
  }

  setColor(i, rgb) {
    this.col[i * 4] = rgb[0];
    this.col[i * 4 + 1] = rgb[1];
    this.col[i * 4 + 2] = rgb[2];
  }
}

export class SplatRenderer {
  constructor(canvas) {
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: true, alpha: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    this.canvas = canvas;
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(prog, 0, "aQuad");
    gl.bindAttribLocation(prog, 1, "aIndex");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this.prog = prog;
    this.u = {};
    for (const name of ["uPos", "uCovA", "uCovB", "uCol", "uLit", "uView", "uTarget", "uScale", "uOffset", "uPx", "uDensity", "uLamp", "uTime", "uReach", "uMotes", "uMaxMul"]) {
      this.u[name] = gl.getUniformLocation(prog, name);
    }
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.indexBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    this.count = 0;
    this.lastSortDir = null;
  }

  load(set) {
    const gl = this.gl;
    const n = set.count;
    const rows = Math.ceil(n / TEX_W);
    const size = rows * TEX_W * 4;
    const pack = (src) => {
      const a = new Float32Array(size);
      a.set(src);
      return a;
    };
    const covA = new Float32Array(size);
    const covB = new Float32Array(size);
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      covA.set(set.cov.slice(o, o + 4), i * 4);
      covB.set(set.cov.slice(o + 4, o + 8), i * 4);
    }
    this.positions = new Float32Array(set.pos);
    this.textures = [pack(set.pos), covA, covB, pack(set.col), pack(set.lit)].map((d) => dataTexture(gl, d, rows));
    this.count = n;
    this.order = new Uint32Array(n);
    this.keys = new Uint16Array(n);
    this.counts = new Uint32Array(65536);
    this.lastSortDir = null;
  }

  // Back to front along the view direction, with a 16-bit counting sort.
  sort(fwd) {
    const n = this.count;
    const p = this.positions;
    let lo = Infinity;
    let hi = -Infinity;
    const depth = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const d = p[i * 4] * fwd[0] + p[i * 4 + 1] * fwd[1] + p[i * 4 + 2] * fwd[2];
      depth[i] = d;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    const k = 65535 / Math.max(hi - lo, 1e-6);
    const counts = this.counts;
    counts.fill(0);
    const keys = this.keys;
    for (let i = 0; i < n; i++) {
      const key = 65535 - ((depth[i] - lo) * k) | 0; // far (large depth) first
      keys[i] = key;
      counts[key]++;
    }
    for (let i = 1; i < 65536; i++) counts[i] += counts[i - 1];
    const order = this.order;
    for (let i = n - 1; i >= 0; i--) order[--counts[keys[i]]] = i;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
    gl.bufferData(gl.ARRAY_BUFFER, order, gl.DYNAMIC_DRAW);
    this.lastSortDir = fwd.slice();
  }

  // cam: { yaw, pitch, target, halfHeight, offset:[x,y] } ; state: uniforms
  render(cam, state) {
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cy = Math.cos(cam.pitch);
    // Camera sits at target + back * distance; it looks along -back.
    const back = [Math.sin(cam.yaw) * cy, Math.sin(cam.pitch), Math.cos(cam.yaw) * cy];
    const right = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)];
    const up = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
    const fwd = [-back[0], -back[1], -back[2]];
    const last = this.lastSortDir;
    if (!last || fwd[0] * last[0] + fwd[1] * last[1] + fwd[2] * last[2] < 0.99995) this.sort(fwd);

    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.prog);
    this.textures.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    const u = this.u;
    gl.uniform1i(u.uPos, 0);
    gl.uniform1i(u.uCovA, 1);
    gl.uniform1i(u.uCovB, 2);
    gl.uniform1i(u.uCol, 3);
    gl.uniform1i(u.uLit, 4);
    // Column-major mat3 whose rows are right, up, back.
    gl.uniformMatrix3fv(u.uView, false, [right[0], up[0], back[0], right[1], up[1], back[1], right[2], up[2], back[2]]);
    gl.uniform3fv(u.uTarget, cam.target);
    const aspect = w / h;
    gl.uniform2f(u.uScale, 1 / (cam.halfHeight * aspect), 1 / cam.halfHeight);
    gl.uniform2fv(u.uOffset, cam.offset || [0, 0]);
    gl.uniform2f(u.uPx, 2 / w, 2 / h);
    gl.uniform1f(u.uDensity, state.density);
    gl.uniform1f(u.uLamp, state.lamp ?? 1);
    gl.uniform1f(u.uTime, state.time ?? 0);
    gl.uniform1f(u.uReach, state.reach ?? 0);
    gl.uniform1f(u.uMotes, state.motes ?? 0);
    gl.uniform1f(u.uMaxMul, state.maxMul ?? 22);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.bindVertexArray(null);
  }
}
