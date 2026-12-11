import { test } from "node:test";
import assert from "node:assert/strict";
import { START, step } from "../../assets/js/pointing.js";

const run = (events, from = START) =>
  events.reduce(({ state, acts }, e) => {
    const r = step(state, e);
    return { state: r.state, acts: r.act ? [...acts, r.act] : acts };
  }, { state: from, acts: [] });

test("a mouse points at what it is over and clicks it", () => {
  let r = run([{ type: "move", object: "violin" }]);
  assert.equal(r.state.hover, "violin");
  assert.deepEqual(r.acts, []);
  r = run([{ type: "move", object: "lamp" }, { type: "click", object: "lamp" }]);
  assert.equal(r.state.hover, "lamp");
  assert.deepEqual(r.acts, ["lamp"]);
});

test("a mouse off every thing, or out of the window, points at nothing", () => {
  assert.equal(run([{ type: "move", object: "chips" }, { type: "move", object: null }]).state.hover, null);
  assert.equal(run([{ type: "move", object: "chips" }, { type: "leave" }]).state.hover, null);
  assert.deepEqual(run([{ type: "click", object: null }]).acts, []);
});

test("a finger's first tap points, its second tap on the same thing clicks", () => {
  const first = run([{ type: "tap", object: "notebook" }]);
  assert.equal(first.state.hover, "notebook");
  assert.deepEqual(first.acts, []);
  const second = run([{ type: "tap", object: "notebook" }], first.state);
  assert.deepEqual(second.acts, ["notebook"]);
  assert.equal(second.state.hover, "notebook");
});

test("a tap on another thing points at that one instead, without clicking", () => {
  const r = run([{ type: "tap", object: "notebook" }, { type: "tap", object: "lamp" }]);
  assert.equal(r.state.hover, "lamp");
  assert.deepEqual(r.acts, []);
});

test("a tap elsewhere clears it, and the next tap starts over", () => {
  const r = run([{ type: "tap", object: "monitor" }, { type: "tap", object: null }, { type: "tap", object: "monitor" }]);
  assert.equal(r.state.hover, "monitor");
  assert.deepEqual(r.acts, []);
});

test("the lamp can be tapped off and on again without tapping away", () => {
  const r = run([{ type: "tap", object: "lamp" }, { type: "tap", object: "lamp" }, { type: "tap", object: "lamp" }]);
  assert.deepEqual(r.acts, ["lamp", "lamp"]);
});

test("focus on a label points at its thing; leaving it stops", () => {
  const on = run([{ type: "focus", object: "speakers" }]);
  assert.equal(on.state.hover, "speakers");
  assert.equal(run([{ type: "blur" }], on.state).state.hover, null);
});

test("the mouse resting off the desk doesn't take a focused label's hover away", () => {
  const r = run([{ type: "focus", object: "monitor" }, { type: "move", object: null }]);
  assert.equal(r.state.hover, "monitor");
  const over = run([{ type: "focus", object: "monitor" }, { type: "move", object: "violin" }]);
  assert.equal(over.state.hover, "violin");
  // focus leaving doesn't clear what the mouse is on
  assert.equal(run([{ type: "blur" }], over.state).state.hover, "violin");
});
