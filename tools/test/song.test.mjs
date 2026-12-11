import { test } from "node:test";
import assert from "node:assert/strict";
import { songFrom, write } from "../song/update.mjs";
import { usable } from "../../assets/js/speakers.js";

const TOP = {
  items: [
    {
      id: "11dFghVXANMlKmJXsNCbNl",
      name: "Cut To The Feeling",
      artists: [{ name: "Carly Rae Jepsen" }],
      album: { name: "Cut To The Feeling" },
    },
  ],
};

test("the song is the first of Spotify's top tracks", () => {
  assert.deepEqual(songFrom(TOP), { name: "Cut To The Feeling", artist: "Carly Rae Jepsen", id: "11dFghVXANMlKmJXsNCbNl" });
});

test("several artists are joined", () => {
  const top = { items: [{ id: "11dFghVXANMlKmJXsNCbNl", name: "x", artists: [{ name: "A" }, { name: "B" }] }] };
  assert.equal(songFrom(top).artist, "A, B");
});

test("no top tracks, or no answer, is no song", () => {
  assert.equal(songFrom({ items: [] }), null);
  assert.equal(songFrom({}), null);
  assert.equal(songFrom(null), null);
});

test("what the job writes is a song the homepage will play, and not a sample", () => {
  const song = JSON.parse(write(songFrom(TOP)));
  assert.equal(song.sample, undefined);
  assert.equal(usable(song, "bergmandavid.com"), true);
});
