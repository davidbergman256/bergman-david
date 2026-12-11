// Sets up the song of the month, once. Run it yourself, in a terminal:
//
//   node tools/song/setup.mjs
//
// It asks for your Spotify app's client ID and client secret, opens Spotify
// so you can allow the app to read your top tracks (scope user-top-read),
// and stores the three secrets tools/song/update.mjs needs straight in the
// GitHub repository, through the gh command. Nothing secret is printed or
// written to disk.
//
// Before that, in the Spotify developer dashboard, the app needs this
// redirect URI exactly: http://127.0.0.1:8888/callback
//
// With NO_GITHUB=1 it prints the refresh token instead of storing anything.

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";

const PORT = 8888;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const WORKFLOW = "song.yml";
const STORE = !process.env.NO_GITHUB;

// one line from the terminal; a hidden one isn't shown as it is typed
function ask(question, hidden = false) {
  const { stdin, stdout } = process;
  stdout.write(question);
  if (hidden && stdin.isTTY) stdin.setRawMode(true);
  stdin.resume();
  return new Promise((resolve) => {
    let line = "";
    const done = () => {
      if (hidden && stdin.isTTY) { stdin.setRawMode(false); stdout.write("\n"); }
      stdin.pause();
      stdin.off("data", read);
      resolve(line.trim());
    };
    const read = (chunk) => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\u0003") { if (stdin.isTTY) stdin.setRawMode(false); process.exit(130); }
        else if (ch === "\r" || ch === "\n") return done();
        else if (ch === "\u007f" || ch === "\b") line = line.slice(0, -1);
        else line += ch;
      }
    };
    stdin.on("data", read);
  });
}

function gh(args, input) {
  const r = spawnSync("gh", args, { input, encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? r.error?.message ?? "").trim() };
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (STORE) {
  const repo = gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
  if (!repo.ok) fail(`The gh command can't see this repository (${repo.err || "is gh installed and signed in?"}).\nSign in with "gh auth login", or run this with NO_GITHUB=1 to get the token printed instead.`);
  console.log(`The secrets will go to ${repo.out}.\n`);
}

const id = process.env.SPOTIFY_CLIENT_ID || (await ask("Client ID: "));
const secret = process.env.SPOTIFY_CLIENT_SECRET || (await ask("Client secret (not shown as you paste): ", true));
if (!id || !secret) fail("Both are needed. They are on the app's page at https://developer.spotify.com/dashboard");

const state = randomBytes(16).toString("hex");
const allow = `https://accounts.spotify.com/authorize?${new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: REDIRECT, scope: "user-top-read", state })}`;

function store(refresh) {
  for (const [name, value] of [["SPOTIFY_CLIENT_ID", id], ["SPOTIFY_CLIENT_SECRET", secret], ["SPOTIFY_REFRESH_TOKEN", refresh]]) {
    const r = gh(["secret", "set", name], value);
    if (!r.ok) throw new Error(`Couldn't store ${name}: ${r.err}`);
    console.log(`Stored ${name}.`);
  }
  // the workflow can only be started once its file is on the main branch
  if (!gh(["workflow", "view", WORKFLOW]).ok) return `The secrets are in place. "Song of the month" isn't on GitHub's main branch yet; once it is, it runs every day by itself, or start it with: gh workflow run ${WORKFLOW}`;
  const run = gh(["workflow", "run", WORKFLOW]);
  return run.ok ? `The secrets are in place and "Song of the month" has been started. The song is on the site in a few minutes.` : `The secrets are in place, but the workflow didn't start (${run.err}). Start it with: gh workflow run ${WORKFLOW}`;
}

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
    if (STORE) {
      const result = store(body.refresh_token);
      say(`${result}\n\nYou can close this tab.`);
      console.log(`\n${result}`);
    } else {
      say("Done. The refresh token is in the terminal; you can close this tab.");
      console.log(`\nStore this as the repository secret SPOTIFY_REFRESH_TOKEN:\n\n${body.refresh_token}\n`);
    }
  } catch (e) {
    say(e.message);
    console.error(e.message);
    process.exitCode = 1;
  }
  server.close();
});
server.on("error", (e) => fail(e.code === "EADDRINUSE" ? `Port ${PORT} is in use. Close whatever is using it and run this again.` : e.message));
server.listen(PORT, "127.0.0.1", () => {
  console.log(`\nSpotify is opening in your browser. Allow the app there.\nIf nothing opens, open this yourself:\n\n${allow}\n`);
  if (!process.env.NO_OPEN) spawn(process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open", [allow], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
});
