import test from "node:test";
import assert from "node:assert/strict";
import { CHECKPOINTS, FIRST, LAST, REVEAL, format, effectiveSamples, shareFor, samplesAt } from "../../assets/js/playback.js";

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("the render is saved at its first sample and finished", () => {
  assert.deepEqual(CHECKPOINTS, [1, 4096]);
  assert.equal(FIRST, 1);
  assert.equal(LAST, 4096);
});

test("the reveal takes a second", () => {
  assert.equal(REVEAL, 1000);
});

test("the first frame alone holds one sample, and next to none of it holds them all", () => {
  close(effectiveSamples(1), 1);
  close(effectiveSamples(0), LAST);
});

test("shareFor inverts effectiveSamples", () => {
  for (const m of [1, 2, 10, 64, 1000, 4000]) close(effectiveSamples(shareFor(m)), m, 1e-6);
  close(shareFor(1), 1);
  assert.ok(shareFor(LAST) < 0.001);
});

test("the share of the first frame only falls", () => {
  let last = 2;
  for (let m = 1; m <= LAST; m *= 1.5) {
    const a = shareFor(m);
    assert.ok(a < last, `${a} at ${m}`);
    last = a;
  }
});

test("the reveal runs from one sample to the last, each doubling as long as the one before", () => {
  close(samplesAt(0), 1);
  close(samplesAt(REVEAL), LAST);
  close(samplesAt(REVEAL / 2), 64);
  close(samplesAt(REVEAL / 12), 2);
});

test("before the reveal and after it the count holds", () => {
  close(samplesAt(-50), 1);
  close(samplesAt(60_000), LAST);
});

test("the counter stops at 99.84 and never says 100", () => {
  assert.equal(format(4096), "99.84");
  assert.equal(format(1), "90.0");
  assert.ok(!format(1e12).startsWith("100"));
});
