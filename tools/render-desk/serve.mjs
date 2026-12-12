// Serves the repo for the render page and saves the frames it sends (and
// the depth map, the object map, the clips and the lamp's haze: depth.html,
// objects.html, clips.html, haze.html).
//   node tools/render-desk/serve.mjs
//   open http://127.0.0.1:4100/tools/render-desk/           the full render
//   open http://127.0.0.1:4100/tools/render-desk/?preview   quick path-traced previews
//   open http://127.0.0.1:4100/tools/render-desk/model.html an interactive model, cheap
// Previews land in tools/render-desk/previews/ (not committed): each one
// numbered, and latest.webp.

import { createServer } from "node:http";
import { readFile, writeFile, mkdir, stat, readdir } from "node:fs/promises";
import { join, normalize, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "assets", "desk");
const PREVIEWS = join(ROOT, "tools", "render-desk", "previews");
// The preview page reloads when any of these change.
const WATCHED = ["assets/js/desk.js", "tools/render-desk/render.js", "tools/render-desk/model.js"].map((f) => join(ROOT, f));
const WATCHED_DIRS = ["assets/js/scene", "assets/models"].map((d) => join(ROOT, d));
async function watchedFiles() {
  const extra = [];
  for (const d of WATCHED_DIRS) {
    try {
      for (const e of await readdir(d, { recursive: true, withFileTypes: true })) if (e.isFile()) extra.push(join(e.parentPath ?? e.path, e.name));
    } catch {}
  }
  return [...WATCHED, ...extra];
}
const PORT = 4100;
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".gltf": "model/gltf+json", ".glb": "model/gltf-binary", ".bin": "application/octet-stream", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg",
};

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/scene-version") {
      const times = await Promise.all((await watchedFiles()).map(async (f) => (await stat(f).catch(() => ({ mtimeMs: 0 }))).mtimeMs));
      res.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" }).end(String(Math.max(...times)));
      return;
    }
    if (req.method === "POST" && url.pathname === "/log") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      console.log(`[page] ${Buffer.concat(chunks).toString().slice(0, 2000)}`);
      res.writeHead(204).end();
      return;
    }
    if (req.method === "PUT" && url.pathname === "/save/view.png") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      await mkdir(PREVIEWS, { recursive: true });
      await writeFile(join(PREVIEWS, "view-latest.png"), Buffer.concat(chunks));
      res.writeHead(204).end();
      return;
    }
    if (req.method === "PUT" && url.pathname === "/save/preview.webp") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      await mkdir(PREVIEWS, { recursive: true });
      const n = (await readdir(PREVIEWS)).filter((f) => /^preview-\d+\.webp$/.test(f)).length + 1;
      const name = `preview-${String(n).padStart(3, "0")}.webp`;
      await writeFile(join(PREVIEWS, name), body);
      await writeFile(join(PREVIEWS, "latest.webp"), body);
      console.log(`saved previews/${name}`);
      res.writeHead(204).end();
      return;
    }
    // the lamp's haze, for the renders (hazemap.js): the map itself, kept
    // with the tools, and what it was blurred from, kept with the previews
    if (req.method === "PUT" && (url.pathname === "/save/haze.bin" || url.pathname === "/save/haze-raw.bin")) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const raw = url.pathname.endsWith("raw.bin");
      await mkdir(PREVIEWS, { recursive: true });
      await writeFile(raw ? join(PREVIEWS, "haze-raw.bin") : join(ROOT, "tools", "render-desk", "haze.bin"), body);
      console.log(`saved ${raw ? "previews/haze-raw.bin" : "haze.bin"} (${(body.length / 1024).toFixed(0)} KB)`);
      res.writeHead(204).end();
      return;
    }
    if (req.method === "PUT") {
      const name = url.pathname.replace(/^\/save\//, "");
      if (!/^((lamp|monitor|rest)-\d{4}-[sml]\.webp|still\.webp|depth\.webp|objects\.png|clip-[A-Za-z]+-(lamp|monitor|rest)-[sml]\.webp|clips\.json)$/.test(name)) throw Object.assign(new Error("bad name"), { code: 400 });
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      await mkdir(OUT, { recursive: true });
      await writeFile(join(OUT, name), body);
      console.log(`saved ${name} (${(body.length / 1024).toFixed(0)} KB)`);
      res.writeHead(204).end();
      return;
    }
    let path = normalize(decodeURIComponent(url.pathname));
    if (path.endsWith("/")) path += "index.html";
    const file = join(ROOT, path);
    if (!file.startsWith(ROOT)) throw Object.assign(new Error("outside root"), { code: 403 });
    const data = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(data);
  } catch (err) {
    res.writeHead(err.code === 400 || err.code === 403 ? err.code : 404).end(String(err.message));
  }
}).listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}/tools/render-desk/`));
