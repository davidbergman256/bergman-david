import { test } from "node:test";
import assert from "node:assert/strict";
import { songFrom, write, isrcFrom, bpmFrom, withTempo } from "../song/update.mjs";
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

const SONG = { name: "x", artist: "y", id: "11dFghVXANMlKmJXsNCbNl" };

test("the recording's code is read from Spotify's answer, when it is one", () => {
  const top = (isrc) => ({ items: [{ ...TOP.items[0], external_ids: { isrc } }] });
  assert.equal(isrcFrom(top("USUM71703861")), "USUM71703861");
  assert.equal(isrcFrom(top("usum71703861")), "USUM71703861");
  assert.equal(isrcFrom(TOP), null);
  assert.equal(isrcFrom(top("")), null);
  assert.equal(isrcFrom(top("USUM71703861/../x")), null); // it goes into an address
  assert.equal(isrcFrom(top(12)), null);
  assert.equal(isrcFrom(null), null);
});

test("the tempo is Deezer's bpm, rounded; 0 and nonsense are none", () => {
  assert.equal(bpmFrom({ title: "Crazy Eyes", bpm: 150.3 }), 150);
  assert.equal(bpmFrom({ bpm: 0 }), null);
  assert.equal(bpmFrom({ error: { type: "DataException" } }), null);
  assert.equal(bpmFrom({ bpm: "120" }), null);
  assert.equal(bpmFrom({ bpm: -3 }), null);
  assert.equal(bpmFrom({ bpm: 9999 }), null);
  assert.equal(bpmFrom(null), null);
});

test("a tempo that was found goes in the file; none leaves the song as it is", () => {
  assert.deepEqual(withTempo(SONG, 150, null), { ...SONG, bpm: 150 });
  assert.deepEqual(withTempo(SONG, null, null), SONG);
  assert.deepEqual(withTempo(SONG, undefined, null), SONG);
  assert.deepEqual(withTempo(SONG, 150, { ...SONG, bpm: 90 }), { ...SONG, bpm: 150 });
});

test("when the catalogue can't be asked, the same song keeps the tempo it had", () => {
  assert.deepEqual(withTempo(SONG, undefined, { ...SONG, bpm: 96 }), { ...SONG, bpm: 96 });
  // but not another song's, and not when the catalogue answered that it has none
  assert.deepEqual(withTempo(SONG, undefined, { ...SONG, id: "7Cr5uoXgpfs5gi1vu1Apf8", bpm: 96 }), SONG);
  assert.deepEqual(withTempo(SONG, null, { ...SONG, bpm: 96 }), SONG);
  assert.deepEqual(withTempo(SONG, undefined, "not a song"), SONG);
});

test("a song with a tempo is still one the homepage will play", () => {
  const song = JSON.parse(write(withTempo(songFrom(TOP), 122, null)));
  assert.equal(song.bpm, 122);
  assert.equal(usable(song, "bergmandavid.com"), true);
});
