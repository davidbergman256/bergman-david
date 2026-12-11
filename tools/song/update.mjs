// Asks Spotify for David's most played track of the last four weeks and
// writes it to assets/song.json, which the homepage's speakers play
// (assets/js/song.js). .github/workflows/song.yml runs this once a day.
//
// It also asks Deezer's public catalogue for the track's tempo, which the
// speakers' cones move at (bass in assets/js/speakers.js); Spotify no longer
// tells new apps. The file gets a bpm where Deezer knows one, and the song is
// written either way.
//
// Needs three values in the environment (repository secrets; see the
// README): SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN.
// Without them it does nothing, so the workflow is quiet until they exist.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const FILE = new URL("../../assets/song.json", import.meta.url);

// The song in Spotify's answer to "my top tracks", or null if it lists none.
export function songFrom(top) {
  const track = top?.items?.[0];
  if (!track || typeof track.id !== "string") return null;
  return { name: track.name, artist: (track.artists ?? []).map((a) => a.name).join(", "), id: track.id };
}

// The recording's own code (its ISRC) in Spotify's answer, by which other
// catalogues know the same track; null if there is none.
export function isrcFrom(top) {
  const code = top?.items?.[0]?.external_ids?.isrc;
  return typeof code === "string" && /^[A-Za-z0-9]{12}$/.test(code) ? code.toUpperCase() : null;
}

// The tempo in Deezer's answer about a track, in whole beats a minute; null
// where it has none (it says 0 for most small releases).
export function bpmFrom(answer) {
  const bpm = answer?.bpm;
  return typeof bpm === "number" && bpm > 0 && bpm < 400 ? Math.round(bpm) : null;
}

// The song with its tempo. `bpm` is what the catalogue said: a number, null
// (it has none), or undefined (it couldn't be asked). When it couldn't be
// asked, the tempo already in the file stays, if the file is the same
// song's: a bad day at Deezer shouldn't rewrite the file back and forth.
export function withTempo(song, bpm, before) {
  if (bpm) return { ...song, bpm };
  if (bpm === undefined && before?.id === song.id && before.bpm > 0) return { ...song, bpm: before.bpm };
  return song;
}

// Asks Deezer. Never throws: undefined if the question couldn't be put.
async function tempoOf(isrc) {
  try {
    const r = await fetch(`https://api.deezer.com/track/isrc:${isrc}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return undefined;
    return bpmFrom(await r.json());
  } catch {
    return undefined;
  }
}

// What goes in the file.
export const write = (song) => JSON.stringify(song, null, 2) + "\n";

async function accessToken({ id, secret, refresh }) {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }),
  });
  if (!r.ok) throw new Error(`Spotify refused the refresh token (${r.status}). Run tools/song/setup.mjs again.`);
  return (await r.json()).access_token;
}

async function main() {
  const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret, SPOTIFY_REFRESH_TOKEN: refresh } = process.env;
  if (!id || !secret || !refresh) {
    console.log("The Spotify secrets aren't set: nothing to do.");
    return;
  }
  const token = await accessToken({ id, secret, refresh });
  // short_term is Spotify's name for about the last four weeks
  const r = await fetch("https://api.spotify.com/v1/me/top/tracks?time_range=short_term&limit=1", { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Spotify didn't give the top tracks (${r.status}).`);
  const top = await r.json();
  const found = songFrom(top);
  if (!found) {
    console.log("Spotify lists no top track: the file stays as it is.");
    return;
  }
  const before = await readFile(FILE, "utf8").catch(() => "");
  let was = null;
  try {
    was = JSON.parse(before);
  } catch {}
  const isrc = isrcFrom(top);
  const song = withTempo(found, isrc ? await tempoOf(isrc) : null, was);
  const next = write(song);
  if (next === before) return console.log(`Still ${song.name}.`);
  await writeFile(FILE, next);
  console.log(`Now ${song.name} by ${song.artist}${song.bpm ? `, ${song.bpm} beats a minute` : ""}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
