import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIPS, grid, advance, frameOf, beat } from "../../assets/js/clips.js";
import { OBJECTS } from "../../assets/js/objects.js";

test("every clip belongs to an object on the map and has frames", () => {
  for (const [name, c] of Object.entries(CLIPS)) {
    assert.ok(OBJECTS.includes(c.object), name);
    assert.ok(c.values.length >= 2, name);
    assert.ok(["hold", "loop", "beat"].includes(c.play), name);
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

test("loop: a page turns again and again while pointed at", () => {
  const c = CLIPS.notebook, round = c.values.length + 1;
  let p = 0;
  const seen = new Set();
  for (let t = 0; t < c.ms * 3; t += 10) {
    p = advance(c, p, true, 10);
    assert.ok(p >= 0 && p < round);
    seen.add(Math.floor(p));
  }
  assert.equal(seen.size, round); // every step of the turn, and rest between turns
});

test("loop: let go mid turn, the page finishes its turn and lies still", () => {
  const c = CLIPS.notebook, round = c.values.length + 1;
  let p = advance(c, 0, true, c.ms * 0.4);
  assert.ok(p > 0);
  let before = p, steps = 0;
  while (p !== 0) {
    p = advance(c, p, false, 10);
    assert.ok(p === 0 || p > before, "never goes backward");
    before = p;
    assert.ok(++steps < 1000);
  }
  assert.ok(steps * 10 <= c.ms * 0.6 + 20, "takes the rest of the turn, no more");
  assert.equal(advance(c, 0, false, 500), 0);
  assert.ok(round > 0);
});

test("loop: draws whole frames, and nothing between turns", () => {
  const c = CLIPS.notebook, n = c.values.length;
  assert.equal(frameOf(c, 0.5), null);
  assert.deepEqual(frameOf(c, 1), { a: 0, b: 0, mix: 0, alpha: 1 });
  assert.deepEqual(frameOf(c, n + 0.9), { a: n - 1, b: n - 1, mix: 0, alpha: 1 });
});

test("beat: eases in while on and out when off", () => {
  const c = CLIPS.speakerLeft;
  assert.equal(advance(c, 0, true, 1000), 1);
  assert.equal(advance(c, 1, false, 1000), 0);
  const half = advance(c, 0, true, 100);
  assert.ok(half > 0 && half < 1);
});

test("beat: the cone kicks out first, then swings in, and is still when off", () => {
  const c = CLIPS.speakerRight;
  assert.equal(frameOf(c, 0, 123), null);
  const out = frameOf(c, 1, c.ms * 0.08), back = frameOf(c, 1, c.ms * 0.3);
  assert.equal(out.a, 0);
  assert.equal(back.a, 1);
  assert.ok(out.alpha > 0.5 && out.alpha <= 1);
  assert.ok(back.alpha > 0 && back.alpha <= 1);
  for (let t = 0; t <= 1; t += 0.01) assert.ok(Math.abs(beat(t)) <= 1.0001);
});
