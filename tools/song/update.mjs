// Asks Spotify for David's most played track of the last four weeks and
// writes it to assets/song.json, which the homepage's speakers play
// (assets/js/song.js). .github/workflows/song.yml runs this once a day.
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
  if (!r.ok) throw new Error(`Spotify refused the refresh token (${r.status}). Run tools/song/token.mjs again and store the new one.`);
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
  const song = songFrom(await r.json());
  if (!song) {
    console.log("Spotify lists no top track: the file stays as it is.");
    return;
  }
  const next = write(song);
  const before = await readFile(FILE, "utf8").catch(() => "");
  if (next === before) return console.log(`Still ${song.name}.`);
  await writeFile(FILE, next);
  console.log(`Now ${song.name} by ${song.artist}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
