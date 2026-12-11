import test from "node:test";
import assert from "node:assert/strict";
import { OBJECTS, GREY_STEP, lookup } from "../../assets/js/objects.js";

// 20 × 10, black, with the lamp's grey in a 4 × 4 block at x 8…11, y 3…6
const W = 20, H = 10;
const map = new Uint8ClampedArray(W * H * 4);
const lamp = (OBJECTS.indexOf("lamp") + 1) * GREY_STEP;
for (let y = 3; y <= 6; y++) for (let x = 8; x <= 11; x++) map.fill(lamp, (y * W + x) * 4, (y * W + x) * 4 + 3);

test("the objects, in the order the map numbers them", () => {
  assert.deepEqual(OBJECTS, ["monitor", "lamp", "speakers", "violin", "chips", "notebook", "laptop"]);
  assert.ok(OBJECTS.length * GREY_STEP <= 255, "every grey fits in a byte");
  assert.equal(lamp, 64);
});
test("inside the block", () => assert.equal(lookup(map, W, H, 0.5, 0.5), "lamp"));
test("two pixels off the edge still hits", () => assert.equal(lookup(map, W, H, 0.325, 0.5, 3), "lamp"));
test("but not with no reach", () => assert.equal(lookup(map, W, H, 0.325, 0.5, 0), null));
test("far away is nothing", () => assert.equal(lookup(map, W, H, 0.02, 0.05, 2), null));
test("outside the picture is nothing", () => {
  assert.equal(lookup(map, W, H, 1.4, 0.5), null);
  assert.equal(lookup(map, W, H, 0.5, -0.1), null);
});
test("the nearest of two wins", () => {
  const two = map.slice();
  const violin = (OBJECTS.indexOf("violin") + 1) * GREY_STEP;
  two.fill(violin, (5 * W + 2) * 4, (5 * W + 2) * 4 + 3); // x 2, y 5
  assert.equal(lookup(two, W, H, 0.225, 0.55, 6), "violin"); // x 4: 2 from the violin, 4 from the lamp
});
test("a grey that is no object is nothing", () => {
  const odd = new Uint8ClampedArray(4).fill(250);
  assert.equal(lookup(odd, 1, 1, 0.5, 0.5), null);
});
