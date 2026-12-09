// Serves the repo for the render page and saves the frames it sends.
//   node tools/render-desk/serve.mjs
//   open http://127.0.0.1:4100/tools/render-desk/

import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, normalize, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "assets", "desk");
const PORT = 4100;
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg",
};

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (req.method === "PUT") {
      const name = url.pathname.replace(/^\/save\//, "");
      if (!/^\d{4}\.webp$/.test(name)) throw Object.assign(new Error("bad name"), { code: 400 });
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
