import { test } from "node:test";
import assert from "node:assert/strict";
import { START, step, name, moving, label, usable } from "../../assets/js/speakers.js";

const after = (...events) => events.reduce(step, START);
const DECEMBER = new Date(2026, 11, 11), JANUARY = new Date(2027, 0, 1);

test("with no song the speakers are unavailable: no label, and a press does nothing", () => {
  assert.equal(name(START), "unavailable");
  assert.equal(label(START, DECEMBER), null);
  assert.deepEqual(after("press"), START);
});

test("unavailable speakers still move when pointed at", () => {
  assert.equal(moving(after("enter")), true);
  assert.equal(moving(after("enter", "leave")), false);
});

test("idle: a song, nobody pointing; the label offers this month's song", () => {
  const s = after("song");
  assert.equal(name(s), "idle");
  assert.equal(moving(s), false);
  assert.equal(label(s, DECEMBER), "play my song of December");
});

test("the label names the visitor's current month", () => {
  assert.equal(label(after("song"), JANUARY), "play my song of January");
  assert.equal(label(after("song"), new Date(2027, 4, 31, 23, 59)), "play my song of May");
});

test("hovering: the cones move", () => {
  const s = after("song", "enter");
  assert.equal(name(s), "hovering");
  assert.equal(moving(s), true);
});

test("a press opens the player; the label turns to music off before sound comes", () => {
  const s = after("song", "enter", "press");
  assert.equal(s.open, true);
  assert.equal(label(s, DECEMBER), "music off");
  assert.equal(name(s), "hovering");
});

test("playing: the cones keep moving after the pointer leaves", () => {
  const s = after("song", "enter", "press", "sound", "leave");
  assert.equal(name(s), "playing");
  assert.equal(moving(s), true);
  assert.equal(label(s, DECEMBER), "music off");
});

test("a second press stops the song", () => {
  const s = after("song", "enter", "press", "sound", "press", "leave");
  assert.equal(name(s), "idle");
  assert.equal(moving(s), false);
  assert.equal(label(s, DECEMBER), "play my song of December");
});

test("ended: the speakers stop and offer the song again", () => {
  const s = after("song", "press", "sound", "ended");
  assert.equal(name(s), "idle");
  assert.equal(s.open, false);
  assert.equal(moving(s), false);
  assert.equal(label(s, DECEMBER), "play my song of December");
});

test("paused in the player: the cones stop, the player stays open", () => {
  const s = after("song", "press", "sound", "silence");
  assert.equal(moving(s), false);
  assert.equal(s.open, true);
  assert.equal(name(after("song", "press", "sound", "silence", "sound")), "playing");
});

test("sound from a player that was closed is ignored", () => {
  assert.equal(name(after("song", "press", "press", "sound")), "idle");
});

test("a player that can't be loaded leaves the speakers unavailable", () => {
  const s = after("song", "press", "broken");
  assert.equal(name(s), "unavailable");
  assert.equal(label(s, DECEMBER), null);
  assert.deepEqual(step(s, "press"), s);
});

test("a real song plays anywhere; the sample only on a developer's machine", () => {
  const id = "11dFghVXANMlKmJXsNCbNl";
  assert.equal(usable({ id, name: "x", artist: "y" }, "bergmandavid.com"), true);
  assert.equal(usable({ id, sample: true }, "bergmandavid.com"), false);
  assert.equal(usable({ id, sample: true }, "localhost"), true);
  assert.equal(usable({ id, sample: true }, "127.0.0.1"), true);
});

test("a file without a proper track id is no song", () => {
  assert.equal(usable(null, "localhost"), false);
  assert.equal(usable({}, "localhost"), false);
  assert.equal(usable({ id: "not an id" }, "localhost"), false);
  assert.equal(usable({ id: "11dFghVXANMlKmJXsNCbNl/../x" }, "localhost"), false);
});
