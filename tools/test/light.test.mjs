import test from "node:test";
import assert from "node:assert/strict";
import { PASSES, EV, encode, decode, agx, srgb, passUrl, GLSL } from "../../assets/js/light.js";

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("the passes, in order", () => assert.deepEqual(PASSES, ["lamp", "monitor", "rest"]));

test("round trip stays within one code step", () => {
  for (const x of [2e-4, 1e-3, 0.01, 0.18, 1, 5, 16]) {
    const back = decode(Math.round(encode(x) * 255) / 255);
    assert.ok(Math.abs(Math.log2(back / x)) < 0.04, `${x} -> ${back}`);
  }
});

test("no light decodes to exactly none", () => {
  assert.equal(encode(0), 0);
  assert.equal(encode(-1), 0);
  assert.equal(decode(0), 0);
  assert.ok(encode(1.3e-4) * 255 >= 1); // just above the floor is not lost
});

test("light above the range is clamped, not wrapped", () => {
  assert.equal(encode(1000), 1);
  close(decode(1), 2 ** EV.max, 1e-6);
});

test("agx: black stays black, white stays below 1, grey is monotonic", () => {
  assert.ok(agx([0, 0, 0]).every((c) => c < 1e-3));
  let last = -1;
  for (const x of [0.001, 0.01, 0.1, 1, 10]) {
    const y = agx([x, x, x])[0];
    assert.ok(y > last && y <= 1, `${x} -> ${y}`);
    last = y;
  }
});

// worked by hand from three.js's AgXToneMapping: 0.18 -> 0.4968 after the
// contrast curve -> 0.2146 linear -> 0.50 on screen
test("agx: mid grey lands where three.js puts it", () => close(srgb(agx([0.18, 0.18, 0.18])[0]), 0.5, 0.02));

test("agx keeps a grey grey", () => {
  const [r, g, b] = agx([0.3, 0.3, 0.3]);
  close(r, g, 2e-3);
  close(g, b, 2e-3);
});

test("srgb curve ends", () => {
  assert.equal(srgb(0), 0);
  close(srgb(1), 1, 1e-9);
});

// the version changes with every re-render, so only its form is checked
test("pass urls", () => assert.match(passUrl("lamp", 16), /^\/assets\/desk\/lamp-0016\.webp\?v=\d+$/));

test("the shader source carries the same range", () => {
  assert.match(GLSL, /vec3 decodeLight\( vec3 v \)/);
  assert.match(GLSL, /vec3 agx\( vec3 color \)/);
  assert.match(GLSL, /vec3 toSRGB\( vec3 c \)/);
  assert.ok(GLSL.includes(EV.min.toFixed(4)) && GLSL.includes((EV.max - EV.min).toFixed(4)));
});
