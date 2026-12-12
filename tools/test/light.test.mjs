import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PASSES, SIZES, sizeFor, EV, encode, decode, agx, srgb, passUrl, GLSL } from "../../assets/js/light.js";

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
test("pass urls", () => {
  assert.match(passUrl("lamp", 1, "s"), /^\/assets\/desk\/lamp-0001-s\.webp\?v=\d+$/);
  assert.match(passUrl("rest", 4096, "l"), /^\/assets\/desk\/rest-4096-l\.webp\?v=\d+$/);
});

test("the shader source carries the same range", () => {
  assert.match(GLSL, /vec3 decodeLight\( vec3 v \)/);
  assert.match(GLSL, /vec3 agx\( vec3 color \)/);
  assert.match(GLSL, /vec3 toSRGB\( vec3 c \)/);
  assert.ok(GLSL.includes(EV.min.toFixed(4)) && GLSL.includes((EV.max - EV.min).toFixed(4)));
});

test("a screen gets the smallest size it wouldn't stretch by more than a tenth", () => {
  assert.equal(sizeFor(1218), "s"); // a phone
  assert.equal(sizeFor(1584), "s");
  assert.equal(sizeFor(1620), "m"); // 1920 × 1080
  assert.equal(sizeFor(2112), "m");
  assert.equal(sizeFor(2700), "l"); // a 13-inch laptop's sharp screen
  assert.equal(sizeFor(5000), "l");
});

test("a GPU with small textures gets a size it can hold, clips included", () => {
  assert.equal(sizeFor(2700, 4096), "l");
  assert.equal(sizeFor(2700, 2048), "s");
  assert.equal(sizeFor(SIZES.l, 16384), "l");
  assert.equal(sizeFor(SIZES.m, 16384), "m");
});

// index.html chooses the size before any module has loaded, in a script of
// its own: run that script as a browser would and compare.
test("index.html asks for the size and the files the modules would", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const script = html.match(/<script>\s*(\(\(\) => \{[\s\S]*?\}\)\(\);)\s*<\/script>/)[1];
  const run = ({ w, h, dpr, calm = false, connection }) => {
    const links = [], dataset = {};
    const document = { documentElement: { dataset }, createElement: () => ({}), head: { append: (l) => links.push(l) } };
    new Function("navigator", "innerWidth", "innerHeight", "devicePixelRatio", "matchMedia", "document", script)(
      { connection }, w, h, dpr, () => ({ matches: !calm }), document,
    );
    return { ...dataset, links: links.map((l) => `${l.href} ${l.fetchPriority}`) };
  };
  for (const screen of [{ w: 390, h: 844, dpr: 3 }, { w: 1920, h: 1080, dpr: 1 }, { w: 1440, h: 900, dpr: 2 }, { w: 820, h: 1180, dpr: 2 }, { w: 2560, h: 1440, dpr: 1 }]) {
    const pixels = Math.min(screen.w / 0.64, screen.h * 1.5) * Math.min(screen.dpr, 2);
    const got = run(screen), size = sizeFor(pixels), first = size === "s" ? "s" : "m";
    assert.equal(got.size, size, JSON.stringify(screen));
    assert.equal(got.first, first);
    assert.deepEqual(got.links, [...PASSES.map((p) => `${passUrl(p, 4096, size)} high`), ...PASSES.map((p) => `${passUrl(p, 1, first)} low`)]);
  }
  assert.equal(run({ w: 1440, h: 900, dpr: 2, calm: true }).first, "");
  assert.equal(run({ w: 1440, h: 900, dpr: 2, connection: { effectiveType: "3g" } }).size, "m");
  assert.equal(run({ w: 1440, h: 900, dpr: 2, connection: { effectiveType: "4g", downlink: 1.5 } }).size, "l");
  assert.equal(run({ w: 390, h: 844, dpr: 3, connection: { saveData: true } }).links.length, 3);
  assert.equal(run({ w: 390, h: 844, dpr: 3, connection: { effectiveType: "3g" } }).first, "");
});
