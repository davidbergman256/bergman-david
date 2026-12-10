// What's on the monitor and the laptop. Each returns a texture used as the
// screen's emissive map; GLOW sets how brightly each screen shines (and so how
// much light it throws on the desk in the path-traced render).

import { T, TOP, V, RoundedBoxGeometry, mergeGeometries, physical, canvasTexture, rng, mesh, rod, woodTexture } from "./util.js";

export const GLOW = { monitor: 0.9, laptop: 0.7 };

const MONO = '500 22px "SF Mono", Menlo, ui-monospace, monospace';

// Lines of code as [indent, [text, color], …]. Muted colors: the screen
// should read as a screen in a dark room, not glare.
const C = { k: "#c792ea", f: "#82aaff", n: "#f78c6c", t: "#c3cbd8", c: "#4f5a6e", s: "#c3e88d" };
const CODE = [
  [0, ["// the picture is 1 − 0.1/√n resolved", C.c]],
  [0, ["export function ", C.k], ["fidelity", C.f], ["(n) {", C.t]],
  [1, ["return ", C.k], ["100", C.n], [" * (", C.t], ["1", C.n], [" - ", C.t], ["0.1", C.n], [" / Math.", C.t], ["sqrt", C.f], ["(n));", C.t]],
  [0, ["}", C.t]],
  [0],
  [0, ["// truncated, never rounded up", C.c]],
  [0, ["export function ", C.k], ["format", C.f], ["(n) {", C.t]],
  [1, ["const ", C.k], ["f = ", C.t], ["fidelity", C.f], ["(n);", C.t]],
  [1, ["const ", C.k], ["d = Math.", C.t], ["min", C.f], ["(", C.t], ["8", C.n], [", ", C.t], ["1", C.n], [" + Math.", C.t], ["floor", C.f], ["(Math.", C.t], ["log10", C.f], ["(n) / ", C.t], ["2", C.n], ["));", C.t]],
  [1, ["const ", C.k], ["k = ", C.t], ["10", C.n], [" ** d;", C.t]],
  [1, ["return ", C.k], ["(Math.", C.t], ["floor", C.f], ["(f * k) / k).", C.t], ["toFixed", C.f], ["(d);", C.t]],
  [0, ["}", C.t]],
  [0],
  [0, ["// there is no last nine", C.c]],
  [0, ["const ", C.k], ["line = ", C.t], ["\"there is no last nine.\"", C.s], [";", C.t]],
];

export function monitorTexture() {
  return canvasTexture(1920, 1080, (g, w, h) => {
    g.fillStyle = "#0b0d12";
    g.fillRect(0, 0, w, h);
    // title bar, file tree, tab
    g.fillStyle = "#10131a";
    g.fillRect(0, 0, w, 44);
    g.fillRect(0, 44, 300, h - 44);
    for (const [i, c] of ["#3b3f48", "#3b3f48", "#3b3f48"].entries()) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(26 + i * 22, 22, 7, 0, Math.PI * 2);
      g.fill();
    }
    g.font = MONO;
    g.textBaseline = "middle";
    const files = ["assets", "  css", "  js", "    desk.js", "    home.js", "    playback.js", "  vendor", "index.html", "README.md"];
    files.forEach((f, i) => {
      if (i === 5) {
        g.fillStyle = "#1a2030";
        g.fillRect(0, 70 + i * 34 - 16, 300, 32);
      }
      g.fillStyle = i === 5 ? "#c3cbd8" : "#5d6678";
      g.fillText(f, 28, 70 + i * 34);
    });
    g.fillStyle = "#0b0d12";
    g.fillRect(300, 44, 210, 44);
    g.fillStyle = "#c3cbd8";
    g.fillText("playback.js", 324, 66);
    // code
    g.font = '500 26px "SF Mono", Menlo, ui-monospace, monospace';
    CODE.forEach(([indent, ...parts], i) => {
      const y = 136 + i * 42;
      g.fillStyle = "#3a4152";
      g.textAlign = "right";
      g.fillText(String(i + 1), 380, y);
      g.textAlign = "left";
      let x = 420 + (indent ?? 0) * 64;
      for (const [text, color] of parts) {
        g.fillStyle = color;
        g.fillText(text, x, y);
        x += g.measureText(text).width;
      }
    });
    // cursor
    g.fillStyle = "#c3cbd8";
    g.fillRect(420, 136 + CODE.length * 42 - 16, 3, 32);
  });
}

export function laptopTexture() {
  return canvasTexture(1200, 780, (g, w, h) => {
    g.fillStyle = "#0a0b0e";
    g.fillRect(0, 0, w, h);
    g.font = '500 24px "SF Mono", Menlo, ui-monospace, monospace';
    g.textBaseline = "middle";
    const lines = [
      ["$ ", "node tools/render-desk/serve.mjs"],
      ["", "http://127.0.0.1:4100/tools/render-desk/"],
      ["", "saved 0001.webp"],
      ["", "saved 0002.webp"],
      ["", "saved 0004.webp"],
      ["", "saved 0008.webp"],
      ["", "saved 0016.webp"],
      ["", "saved 0032.webp"],
      ["", "saved 0064.webp"],
      ["", "saved 0128.webp"],
      ["", "saved 0256.webp"],
      ["", "saved 0512.webp"],
      ["", "saved 1024.webp"],
    ];
    lines.forEach(([p, t], i) => {
      const y = 40 + i * 40;
      g.fillStyle = "#86c38a";
      g.fillText(p, 28, y);
      g.fillStyle = p ? "#c3cbd8" : "#6f7889";
      g.fillText(t, 28 + g.measureText(p).width, y);
    });
    g.fillStyle = "#c3cbd8";
    g.fillRect(28, 40 + lines.length * 40 - 14, 14, 28);
  });
}

