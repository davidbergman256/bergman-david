import { test } from "node:test";
import assert from "node:assert/strict";
import { START, step, name, moving, label, usable, bass, tempo, REACH } from "../../assets/js/speakers.js";
import { CONES } from "../../assets/js/clips.js";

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

test("the cone's reach is the outermost frames the woofers were rendered at", () => {
  assert.deepEqual(REACH, [CONES[0], CONES.at(-1)]);
});

test("a tempo is folded into 80…160; with none to go on it is 120", () => {
  assert.equal(tempo(120), 120);
  assert.equal(tempo(80), 80);
  assert.equal(tempo(60), 120);
  assert.equal(tempo(174), 87);
  assert.equal(tempo(160), 80);
  assert.equal(tempo(40), 80);
  assert.equal(tempo(300), 150);
  for (const none of [undefined, null, 0, -5, NaN, Infinity, "fast"]) assert.equal(tempo(none), 120);
  for (let bpm = 20; bpm < 700; bpm += 7) assert.ok(tempo(bpm) >= 80 && tempo(bpm) < 160, String(bpm));
});

test("the bass stays within the cone's reach, at any tempo", () => {
  for (const bpm of [undefined, 80, 97, 120, 150.3, 159]) {
    for (let ms = 0; ms < 8000; ms += 3) {
      const x = bass(ms, bpm);
      assert.ok(x >= REACH[0] && x <= REACH[1], `${bpm} ${ms}: ${x}`);
    }
  }
});

test("a kick throws the cone out about 11 mm, fast, and it swings back in past rest", () => {
  // the first kick of a bar at 120: out within 50 ms, in again by 130
  let peak = 0, peakAt = 0, trough = 0;
  for (let ms = 0; ms <= 130; ms++) {
    const x = bass(ms, 120);
    if (x > peak) [peak, peakAt] = [x, ms];
    trough = Math.min(trough, x);
  }
  assert.ok(peak > 0.0095 && peak <= 0.012, String(peak));
  assert.ok(peakAt > 10 && peakAt < 50, String(peakAt));
  assert.ok(trough < -0.003 && trough > -0.006, String(trough));
});

test("the bar is not a metronome: one and three hit hardest, with a ghost before three", () => {
  const beat = 500; // at 120
  const hit = (from) => {
    let top = -1;
    for (let ms = from; ms < from + 60; ms++) top = Math.max(top, bass(ms, 120));
    return top;
  };
  const [one, two, ghost, three, four] = [0, 1, 1.75, 2, 3].map((b) => hit(b * beat));
  assert.ok(one > two && three > four && two > ghost, [one, two, ghost, three, four].join(" "));
  assert.ok(ghost > 0.003, "the ghost kick is there");
  assert.ok(Math.abs(one - three) < 0.002);
});

test("the bar repeats, and its length follows the tempo", () => {
  for (const [bpm, bar] of [[120, 2000], [150, 1600], [60, 2000], [undefined, 2000]]) {
    for (const ms of [0, 37, 410, 1234]) assert.ok(Math.abs(bass(ms, bpm) - bass(ms + bar, bpm)) < 1e-9, `${bpm} ${ms}`);
  }
  assert.ok(Math.abs(bass(40, 120) - bass(40 + 1600, 120)) > 0.0005);
  assert.ok(Math.abs(bass(-1960, 120) - bass(40, 120)) < 1e-9, "time before the start counts too");
});

test("between kicks the cone has all but settled", () => {
  // late in the fourth beat at 80, the slowest: only the slow swell is left
  for (let ms = 2850; ms < 2990; ms += 5) assert.ok(Math.abs(bass(ms, 80)) < 0.002, String(ms));
});
