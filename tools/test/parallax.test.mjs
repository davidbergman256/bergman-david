import test from "node:test";
import assert from "node:assert/strict";
import { DEPTH, beamShift, disparity, offsetFor, sourceUV, swipeTo, REACH, SWIPE, SWIPE_SPAN } from "../../assets/js/parallax.js";

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const focus = disparity(DEPTH.focus);

test("disparity runs from 1 at near to 0 at far", () => {
  close(disparity(DEPTH.near), 1);
  close(disparity(DEPTH.far), 0);
  assert.equal(disparity(1), 1);
  assert.equal(disparity(100), 0);
});

test("what sits at the focus depth doesn't move", () => {
  const [u, v] = sourceUV(() => focus, [0.06, -0.03], 0.3, 0.7);
  close(u, 0.3);
  close(v, 0.7);
});

test("what sits nearer came from the other side of the shift", () => {
  const [u, v] = sourceUV(() => focus + 0.1, [0.06, 0], 0.3, 0.7);
  close(u, 0.3 - 0.006);
  close(v, 0.7);
});

test("the lookup settles on a depth edge", () => {
  // near (focus + 0.1) left of the middle, at focus right of it
  const depthAt = (u) => (u < 0.5 ? focus + 0.1 : focus);
  const [u] = sourceUV(depthAt, [0.06, 0], 0.52, 0.5);
  close(u, 0.52); // drawn from the far side, which doesn't move
});

test("where a near thing has slid over a far one, the near one is found", () => {
  const depthAt = (u) => (u < 0.5 ? focus + 0.1 : focus);
  // the near side has moved 0.024 to the right, over the edge
  const [u] = sourceUV(depthAt, [0.24, 0], 0.51, 0.5);
  close(u, 0.51 - 0.024);
  // and what it has left behind is filled from the edge
  const [gap] = sourceUV(depthAt, [-0.24, 0], 0.49, 0.5);
  assert.ok(Math.abs(gap - 0.5) < 0.005, String(gap));
});

test("a finger's swipe turns the picture further than the cursor, the near desk going with the finger", () => {
  assert.deepEqual(swipeTo(0, 0), { x: 0, y: 0 });
  assert.deepEqual(swipeTo(SWIPE_SPAN, 0), { x: -SWIPE, y: 0 });
  assert.deepEqual(swipeTo(-3, 3), { x: SWIPE, y: -SWIPE }); // no further than a whole swipe
  close(swipeTo(SWIPE_SPAN / 2, 0).x, -SWIPE / 2);
  // to the right: the near desk moves right
  assert.ok(offsetFor(swipeTo(0.1, 0))[0] > 0);
  assert.ok(SWIPE > 1);
});

test("the cursor at the right edge moves the near desk REACH to the left", () => {
  const [x, y] = offsetFor({ x: 1, y: 0 });
  close(x * 0.1, -REACH);
  assert.equal(Math.abs(y), 0);
  const [, down] = offsetFor({ x: 0, y: 1 });
  close(down * 0.1, -REACH * 0.75);
});

test("the lamp beam stays straight between the shade and the pool on diagonal swipes", () => {
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    const [ox, oy] = offsetFor(swipeTo(dx, dy));
    const [constant, slope] = beamShift(oy);
    // Move the two endpoints by their own depths. Every point on the
    // straight line between them must sample the same part of the beam.
    const rim = [254 / 960, 100 / 640, 157 / 255], pool = [388 / 960, 301 / 640, 131 / 255];
    const project = ([x, y, d]) => [x + ox * (d - focus), y + oy * (d - focus)];
    const [ax, ay] = project(rim), [bx, by] = project(pool);
    for (const t of [0, 0.1, 0.25, 0.5, 1]) {
      const x = ax + t * (bx - ax), y = ay + t * (by - ay);
      const shift = constant + slope * y;
      close(x - ox * shift, rim[0] + t * (pool[0] - rim[0]));
      close(y - oy * shift, rim[1] + t * (pool[1] - rim[1]));
    }
  }
});
