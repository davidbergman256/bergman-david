import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIPS, CONES, grid, advance, frameOf, coneFrame, overlap, waits } from "../../assets/js/clips.js";
import { OBJECTS } from "../../assets/js/objects.js";

test("every clip belongs to an object on the map and has frames", () => {
  for (const [name, c] of Object.entries(CLIPS)) {
    assert.ok(OBJECTS.includes(c.object), name);
    assert.ok(c.values.length >= 2, name);
    assert.ok(["hold", "drive"].includes(c.play), name);
    if (c.play === "hold") assert.ok(c.ms > 0, name);
  }
});

test("the grid holds every frame", () => {
  for (const n of [1, 2, 8, 9, 15, 16, 17]) {
    const { cols, rows } = grid(n);
    assert.ok(cols * rows >= n && cols * (rows - 1) < n, `${n}: ${cols}×${rows}`);
  }
  assert.deepEqual(grid(8), { cols: 3, rows: 3 });
  assert.deepEqual(grid(2), { cols: 2, rows: 1 });
});

test("hold: rises to the last frame while pointed at, and stays", () => {
  const c = CLIPS.violin, n = c.values.length;
  assert.equal(advance(c, 0, true, c.ms), n);
  assert.equal(advance(c, 0, true, c.ms / 2), n / 2);
  assert.equal(advance(c, n, true, 1000), n);
});

test("hold: comes back down when let go, and rests at 0", () => {
  const c = CLIPS.chips, n = c.values.length;
  assert.equal(advance(c, n, false, c.ms / 4), n * 0.75);
  assert.equal(advance(c, 1, false, 10000), 0);
});

test("hold: at rest nothing is drawn; then the first frame fades in; then frames mix", () => {
  const c = CLIPS.violin, n = c.values.length;
  assert.equal(frameOf(c, 0), null);
  assert.deepEqual(frameOf(c, 0.25), { a: 0, b: 0, mix: 0, alpha: 0.25 });
  assert.deepEqual(frameOf(c, 1), { a: 0, b: 0, mix: 0, alpha: 1 });
  assert.deepEqual(frameOf(c, 2.5), { a: 1, b: 2, mix: 0.5, alpha: 1 });
  assert.deepEqual(frameOf(c, n), { a: n - 1, b: n - 1, mix: 0, alpha: 1 });
});

test("hold in steps: one whole frame at a time, never two mixed", () => {
  for (const c of [CLIPS.chips, CLIPS.notebook]) {
    const n = c.values.length;
    assert.equal(c.step, true);
    assert.equal(frameOf(c, 0), null);
    assert.equal(frameOf(c, 0.49), null); // still the main picture
    assert.deepEqual(frameOf(c, 0.5), { a: 0, b: 0, mix: 0, alpha: 1 });
    assert.deepEqual(frameOf(c, 1.49), { a: 0, b: 0, mix: 0, alpha: 1 });
    assert.deepEqual(frameOf(c, 1.5), { a: 1, b: 1, mix: 0, alpha: 1 });
    assert.deepEqual(frameOf(c, n), { a: n - 1, b: n - 1, mix: 0, alpha: 1 });
    // through the whole motion: every frame in turn, each drawn alone
    const seen = [];
    for (let p = 0; p <= n; p += 0.05) {
      const f = frameOf(c, p);
      if (!f) continue;
      assert.equal(f.a, f.b);
      assert.equal(f.alpha, 1);
      if (seen.at(-1) !== f.a) seen.push(f.a);
    }
    assert.deepEqual(seen, Array.from({ length: n }, (_, i) => i));
  }
});

test("crops overlap when they share any of the picture, not when they only touch", () => {
  const a = { x: 100, y: 100, w: 50, h: 40 };
  assert.equal(overlap(a, { x: 140, y: 130, w: 30, h: 30 }), true);
  assert.equal(overlap({ x: 140, y: 130, w: 30, h: 30 }, a), true);
  assert.equal(overlap(a, { x: 150, y: 100, w: 30, h: 30 }), false);
  assert.equal(overlap(a, { x: 100, y: 140, w: 30, h: 30 }), false);
  assert.equal(overlap(a, { x: 0, y: 0, w: 500, h: 500 }), true);
});

test("the woofers' crops are cut round, the other crops are not", () => {
  for (const [name, c] of Object.entries(CLIPS)) assert.equal(!!c.round, c.play === "drive", name);
});

test("the woofers' frames run from pulled in to pushed out, rest not among them", () => {
  assert.ok(CONES.length >= 2);
  for (let i = 1; i < CONES.length; i++) assert.ok(CONES[i] > CONES[i - 1]);
  assert.ok(CONES[0] < 0 && CONES.at(-1) > 0);
  assert.ok(!CONES.includes(0));
  assert.equal(CLIPS.speakerLeft.values, CONES);
  assert.equal(CLIPS.speakerRight.values, CONES);
});

test("drive: the strength eases in while on and out when off", () => {
  const c = CLIPS.speakerLeft;
  assert.equal(advance(c, 0, true, 1000), 1);
  assert.equal(advance(c, 1, false, 1000), 0);
  const half = advance(c, 0, true, 100);
  assert.ok(half > 0 && half < 1);
});

test("drive: at rest, and with no strength, nothing is drawn", () => {
  const c = CLIPS.speakerRight;
  assert.equal(frameOf(c, 1, 0), null);
  assert.equal(frameOf(c, 0, 0.009), null);
  assert.equal(coneFrame(CONES, 0), null);
  assert.equal(coneFrame(CONES, 0.00001), null);
  assert.equal(coneFrame(CONES, -0.00001), null);
});

test("drive: next to rest, the nearest frame comes in over the main picture", () => {
  const out = CONES.findIndex((v) => v > 0), inn = out - 1;
  assert.deepEqual(coneFrame(CONES, CONES[out] / 2), { a: out, b: out, mix: 0, alpha: 0.5 });
  assert.deepEqual(coneFrame(CONES, CONES[inn] / 4), { a: inn, b: inn, mix: 0, alpha: 0.25 });
  assert.deepEqual(coneFrame(CONES, CONES[out]), { a: out, b: out, mix: 0, alpha: 1 });
  assert.deepEqual(coneFrame(CONES, CONES[inn]), { a: inn, b: inn, mix: 0, alpha: 1 });
});

test("drive: between two frames, both, mixed by how near each is", () => {
  const near = (x, y) => Math.abs(x - y) < 1e-9;
  const out = CONES.findIndex((v) => v > 0);
  const f = coneFrame(CONES, CONES[out] * 0.75 + CONES[out + 1] * 0.25);
  assert.deepEqual([f.a, f.b, f.alpha], [out, out + 1, 1]);
  assert.ok(near(f.mix, 0.25));
  // pulled in: from the frame nearer rest toward the one further in
  const g = coneFrame(CONES, CONES[out - 1] * 0.5 + CONES[out - 2] * 0.5);
  assert.deepEqual([g.a, g.b, g.alpha], [out - 1, out - 2, 1]);
  assert.ok(near(g.mix, 0.5));
});

test("drive: every place of the cone is the weighted mean of what is drawn", () => {
  // the frames drawn, weighted as drawn (rest counts as 0), give x back
  for (let x = CONES[0]; x <= CONES.at(-1); x += 0.00037) {
    const f = coneFrame(CONES, x);
    const shown = f ? f.alpha * (CONES[f.a] * (1 - f.mix) + CONES[f.b] * f.mix) : 0;
    assert.ok(Math.abs(shown - x) < 0.0001, `${x}: ${shown}`);
  }
});

test("drive: past the outermost frames it stays on them", () => {
  const n = CONES.length;
  const far = coneFrame(CONES, 1), deep = coneFrame(CONES, -1);
  assert.equal(far.alpha, 1);
  assert.equal(far.mix === 1 ? far.b : far.a, n - 1);
  assert.equal(deep.alpha, 1);
  assert.equal(deep.mix === 1 ? deep.b : deep.a, 0);
});

test("drive: the strength scales how far the cone is drawn", () => {
  const c = CLIPS.speakerLeft;
  assert.deepEqual(frameOf(c, 0.5, 0.012), coneFrame(CONES, 0.006));
  assert.deepEqual(frameOf(c, 1, -0.003), coneFrame(CONES, -0.003));
});

test("frames with only one side still work", () => {
  assert.equal(coneFrame([0.003, 0.006], -0.002), null);
  assert.equal(coneFrame([-0.006, -0.003], 0.002), null);
  assert.deepEqual(coneFrame([-0.006, -0.003], -0.003), { a: 1, b: 1, mix: 0, alpha: 1 });
  assert.deepEqual(coneFrame([0.003, 0.006], 0.006), { a: 0, b: 1, mix: 1, alpha: 1 });
});

test("a thing waits at rest until the things its crop touches are back down", () => {
  const at = (x) => ({ x, y: 0, w: 100, h: 100 });
  const hold = (object) => ({ object, play: "hold", values: [1, 2], ms: 100 });
  const chips = { clip: hold("chips"), place: at(0), p: 2 };
  const book = { clip: hold("notebook"), place: at(50), p: 0 };
  const far = { clip: hold("violin"), place: at(500), p: 0 };
  const woofer = { clip: { object: "speakers", play: "drive", values: [1] }, place: at(20), p: 0 };
  const all = [chips, book, far, woofer];
  assert.equal(waits(book, all), true); // the chips are up, and their crops overlap
  assert.equal(waits(far, all), false); // nothing near it
  assert.equal(waits(woofer, all), false); // the woofers never wait
  assert.equal(waits(chips, all), false); // already moving: it goes on
  chips.p = 0;
  assert.equal(waits(book, all), false); // the chips are down
  woofer.p = 1;
  assert.equal(waits(book, all), false); // and nobody waits for a woofer
  const bow = { clip: hold("notebook"), place: at(60), p: 1 };
  assert.equal(waits(book, [book, bow]), false); // clips of one thing go together
});
