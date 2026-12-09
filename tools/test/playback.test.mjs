import test from "node:test";
import assert from "node:assert/strict";
import {
  CHECKPOINTS, RATE, frameUrl, format, effectiveSamples, weightFor, frameAt, advance,
} from "../../assets/js/playback.js";

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("checkpoints are 1, 2, 4 … 4096", () => {
  assert.equal(CHECKPOINTS.length, 13);
  assert.equal(CHECKPOINTS[0], 1);
  assert.equal(CHECKPOINTS.at(-1), 4096);
  assert.equal(RATE, 30);
});

test("frame urls are zero padded", () => {
  assert.match(frameUrl(1), /^\/assets\/desk\/0001\.webp/);
  assert.match(frameUrl(4096), /^\/assets\/desk\/4096\.webp/);
});

test("a crossfade's effective samples run from n to 2n", () => {
  close(effectiveSamples(64, 0), 64);
  close(effectiveSamples(64, 1), 128);
  assert.ok(effectiveSamples(64, 0.5) > 64 && effectiveSamples(64, 0.5) < 128);
});

test("weightFor inverts effectiveSamples", () => {
  close(effectiveSamples(64, weightFor(64, 100)), 100);
  close(weightFor(64, 64), 0);
  close(weightFor(64, 128), 1);
});

test("frameAt picks the pair around the clock", () => {
  const f = frameAt(100);
  assert.equal(f.lo, 64);
  assert.equal(f.hi, 128);
  close(f.shown, 100);
});

test("frameAt before one sample shows the first frame", () => {
  const f = frameAt(0.2);
  assert.equal(f.lo, 1);
  assert.equal(f.shown, 1);
});

test("frameAt past the end holds the last frame", () => {
  const f = frameAt(9999);
  assert.equal(f.lo, 4096);
  assert.equal(f.hi, null);
  assert.equal(f.shown, 4096);
});

test("the counter stops at 99.84 and never says 100", () => {
  assert.equal(format(4096), "99.84");
  assert.equal(format(1), "90.0");
  assert.ok(!format(1e12).startsWith("100"));
});

test("a long pause advances at most 100 ms of samples", () => {
  close(advance(10, 60_000, 4096), 13);
});

test("the clock waits for frames that haven't loaded", () => {
  assert.equal(advance(63, 1000, 64), 64);
});
