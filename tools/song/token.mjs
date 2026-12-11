// Signs you in to Spotify once and prints the refresh token that
// tools/song/update.mjs needs. Run it yourself, on your own machine:
//
//   SPOTIFY_CLIENT_ID=… SPOTIFY_CLIENT_SECRET=… node tools/song/token.mjs
//
// Before that, in the Spotify developer dashboard, add this redirect URI to
// your app exactly: http://127.0.0.1:8888/callback
// The script asks only to read your top tracks (scope user-top-read).

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

const PORT = 8888;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) {
  console.error("Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET first (see the top of this file).");
  process.exit(1);
}

const state = randomBytes(16).toString("hex");
const ask = `https://accounts.spotify.com/authorize?${new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: REDIRECT, scope: "user-top-read", state })}`;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  if (url.pathname !== "/callback") return res.writeHead(404).end();
  const say = (text) => res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }).end(text);
  try {
    if (url.searchParams.get("state") !== state) throw new Error("That answer didn't come from this sign-in. Start again.");
    const code = url.searchParams.get("code");
    if (!code) throw new Error(`Spotify said: ${url.searchParams.get("error") ?? "no code"}`);
    const r = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT }),
    });
    const body = await r.json();
    if (!r.ok || !body.refresh_token) throw new Error(`Spotify gave no token (${r.status}: ${body.error_description ?? body.error ?? "?"})`);
    say("Done. The refresh token is in the terminal; you can close this tab.");
    console.log(`\nStore this as the repository secret SPOTIFY_REFRESH_TOKEN:\n\n${body.refresh_token}\n`);
  } catch (e) {
    say(e.message);
    console.error(e.message);
    process.exitCode = 1;
  }
  server.close();
});
server.listen(PORT, "127.0.0.1", () => console.log(`Open this in your browser and allow it:\n\n${ask}\n`));
