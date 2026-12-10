// What's on the monitor and the laptop. Each returns a texture used as the
// screen's emissive map; GLOW sets how brightly each screen shines (and so how
// much light it throws on the desk in the path-traced render).
//
// Both are drawn as lived-in desktops at 1:1 pixel scale: small text, many
// tabs, overlapping windows. The light-mode pages (the article, the PDFs) are
// what actually light the desk; the dark editor and terminal mostly don't.

import { canvasTexture, rng } from "./util.js";

// The white pages are about 1.0 in linear light; at these intensities they
// read as bright paper without clipping, and the screen as a whole (about a
// quarter white) throws a soft cool wash onto the desk and keyboard.
export const GLOW = { monitor: 2.0, laptop: 1.6 };

const UI = '-apple-system, system-ui, "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"SF Mono", Menlo, ui-monospace, monospace';
const SERIF = 'Georgia, "Times New Roman", Times, serif';
const font = (size, fam = UI, weight = 400, style = "") => `${style} ${weight} ${size}px ${fam}`.trim();

// ------------------------------------------------------------ drawing helpers

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function fill(g, color, x, y, w, h, r = 0) {
  g.fillStyle = color;
  if (r) {
    rr(g, x, y, w, h, r);
    g.fill();
  } else g.fillRect(x, y, w, h);
}

// Text cut to fit maxW, with an ellipsis, the way tab titles are.
function fit(g, s, maxW) {
  if (!maxW || g.measureText(s).width <= maxW) return s;
  while (s.length > 1 && g.measureText(s + "…").width > maxW) s = s.slice(0, -1);
  return s.length > 1 ? s + "…" : "";
}

function text(g, s, x, y, f, color, maxW, align = "left") {
  g.font = f;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(fit(g, s, maxW), x, y);
  g.textAlign = "left";
}

// Word-wrapped paragraph; returns the y after the last line.
function para(g, s, x, y, w, lh, f, color) {
  g.font = f;
  g.fillStyle = color;
  let line = "";
  for (const word of s.split(" ")) {
    const t = line ? line + " " + word : word;
    if (g.measureText(t).width > w && line) {
      g.fillText(line, x, y);
      y += lh;
      line = word;
    } else line = t;
  }
  if (line) g.fillText(line, x, y);
  return y + lh;
}

function dot(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function lights(g, x, y, r = 6, gap = 20, grey = false) {
  ["#ec6a5e", "#f4bf4f", "#61c554"].forEach((c, i) => dot(g, x + i * gap, y, r, grey ? "#4a4d55" : c));
}

// A window: drop shadow, body, clipped content. draw(g) runs clipped to it.
function win(g, x, y, w, h, bg, draw, r = 10) {
  g.save();
  g.shadowColor = "rgba(0,0,0,0.6)";
  g.shadowBlur = 42;
  g.shadowOffsetY = 14;
  fill(g, bg, x, y, w, h, r);
  g.restore();
  g.save();
  rr(g, x, y, w, h, r);
  g.clip();
  g.translate(x, y);
  draw(g, w, h);
  g.restore();
  g.save();
  g.strokeStyle = "rgba(255,255,255,0.10)";
  g.lineWidth = 1;
  rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r);
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------ code

const KW = {
  js: new Set("import export from const let var function return if else for of in new async await class extends this true false null undefined throw try catch while break continue default typeof".split(" ")),
  py: new Set("import from as def return if elif else for in while class not and or is None True False lambda with yield try except raise pass break continue global".split(" ")),
};
const SYN = { text: "#b4bccb", kw: "#c792ea", fn: "#7fb0ff", str: "#a8d47f", num: "#f2a66b", com: "#5c6678", type: "#e8c77a", prop: "#8fd4e6", self: "#ef7f8a" };

// Split a line into [text, color] runs.
function tokens(line, lang) {
  const out = [];
  const com = lang === "py" ? "#" : "//";
  const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\b\d[\d_]*(?:\.\d+)?(?:e-?\d+)?\b|0x[0-9a-f]+)|([A-Za-z_$][\w$]*)|(\s+)|(.)/gi;
  let i = line.indexOf(com);
  // a comment marker inside a string is rare enough here to ignore
  const code = i >= 0 ? line.slice(0, i) : line;
  let m, prev = "";
  while ((m = re.exec(code))) {
    const [t, s, n, id] = m;
    let c = SYN.text;
    if (s) c = SYN.str;
    else if (n) c = SYN.num;
    else if (id) {
      const after = code.slice(re.lastIndex).trimStart()[0];
      if (KW[lang].has(id)) c = SYN.kw;
      else if (lang === "py" && id === "self") c = SYN.self;
      else if (after === "(") c = SYN.fn;
      else if (/^[A-Z]/.test(id)) c = SYN.type;
      else if (prev === ".") c = SYN.prop;
    }
    if (t.trim()) prev = t;
    out.push([t, c]);
  }
  if (i >= 0) out.push([line.slice(i), SYN.com]);
  return out;
}

function codeLine(g, s, lang, x, y) {
  for (const [t, c] of tokens(s, lang)) {
    g.fillStyle = c;
    g.fillText(t, x, y);
    x += g.measureText(t).width;
  }
}

const DESK_JS = `import { T, TOP, V, physical, mesh, rod } from "./scene/util.js";
import { monitorTexture, laptopTexture, GLOW } from "./scene/screens.js";
import { lamp } from "./scene/lamp.js";

// The monitor: a foot, a neck, and a panel tipped back a little.
function monitor(scene) {
  const g = new T.Group();
  const shell = physical(0x1b1c20, 0.5);
  const silver = physical(0x8e9298, 0.35, { metalness: 1 });
  mesh(new T.BoxGeometry(0.25, 0.012, 0.18), silver, g, V(0, TOP + 0.006, 0));
  const panel = new T.Group();
  panel.position.set(0, TOP + 0.31, -0.01);
  panel.rotation.x = -0.06;
  g.add(panel);
  const screen = new T.MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.15,
    emissive: 0xffffff,
    emissiveMap: monitorTexture(),
    emissiveIntensity: GLOW.monitor,
  });
  mesh(new T.PlaneGeometry(0.604, 0.342), screen, panel, V(0, 0.004, 0.0115));
  g.position.set(-0.05, 0, -0.2);
  scene.add(g);
}

export async function buildDesk() {
  const scene = new T.Scene();
  const light = lamp(scene);
  monitor(scene);
  laptop(scene);
  // TODO: haze reads as fog at 64 spp, thin it out
  for (const [i, chip] of chips.entries()) {
    chip.position.y += i * 0.0034;
  }
  return { scene, light };
}`.split("\n");

const SOLVER_PY = `import numpy as np
from itertools import product

RANKS = "AKQJT98765432"


class Node:
    def __init__(self, n_actions):
        self.regret = np.zeros(n_actions)
        self.strategy_sum = np.zeros(n_actions)

    def strategy(self, reach):
        s = np.maximum(self.regret, 0)
        total = s.sum()
        s = s / total if total > 0 else np.full_like(s, 1 / len(s))
        self.strategy_sum += reach * s
        return s

    def average(self):
        total = self.strategy_sum.sum()
        return self.strategy_sum / total if total > 0 else None


def cfr(game, history, p0, p1, nodes):
    if game.is_terminal(history):
        return game.payoff(history)
    info = game.infoset(history)
    node = nodes.setdefault(info, Node(game.n_actions(history)))
    player = len(history) % 2
    sigma = node.strategy(p0 if player == 0 else p1)
    util = np.zeros(len(sigma))
    for a, prob in enumerate(sigma):
        nxt = history + (a,)
        if player == 0:
            util[a] = -cfr(game, nxt, p0 * prob, p1, nodes)
        else:
            util[a] = -cfr(game, nxt, p0, p1 * prob, nodes)
    ev = util @ sigma
    node.regret += (p1 if player == 0 else p0) * (util - ev)
    return ev`.split("\n");

// A pane of code: line numbers, git gutter, current line, cursor.
function codePane(g, x, y, w, h, lines, lang, opts) {
  const { first = 1, lh = 15, size = 12.5, cur, git = {}, sel, squiggle } = opts;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.font = font(size, MONO);
  g.textBaseline = "middle";
  const n = Math.floor(h / lh);
  const tx = x + 58;
  const cw = g.measureText("m").width;
  for (let i = 0; i < n && first - 1 + i < lines.length; i++) {
    const ln = first + i, ly = y + 8 + i * lh + lh / 2;
    if (ln === cur) fill(g, "#232836", x, ly - lh / 2, w, lh);
    if (sel && ln >= sel[0] && ln <= sel[1]) fill(g, "rgba(90,120,200,0.28)", tx + (ln === sel[0] ? sel[2] * cw : 0), ly - lh / 2, ln === sel[1] ? sel[3] * cw : w, lh);
    const mark = git[ln];
    if (mark) fill(g, mark === "a" ? "#4fa36a" : mark === "m" ? "#3f7fd0" : "#c9534f", x + 44, ly - lh / 2, 3, lh);
    g.font = font(size, MONO);
    g.textAlign = "right";
    g.fillStyle = ln === cur ? "#c6ccd8" : "#4a5162";
    g.fillText(String(ln), x + 36, ly);
    g.textAlign = "left";
    const s = lines[ln - 1];
    // indent guides
    const ind = s.match(/^ */)[0].length;
    for (let k = 2; k <= ind; k += lang === "py" ? 4 : 2) fill(g, "#2a2f3b", tx + (k - (lang === "py" ? 4 : 2)) * cw, ly - lh / 2, 1, lh);
    codeLine(g, s, lang, tx, ly);
    if (squiggle && squiggle[0] === ln) {
      g.strokeStyle = "#e5534b";
      g.lineWidth = 1.2;
      g.beginPath();
      for (let sx = tx + squiggle[1] * cw, k = 0; sx < tx + squiggle[2] * cw; sx += 3, k++) g.lineTo(sx, ly + 7 + (k % 2 ? -1.5 : 1.5));
      g.stroke();
    }
    if (ln === cur && opts.col != null) fill(g, "#e6e9ef", tx + opts.col * cw, ly - 7, 2, 14);
  }
  // minimap: a column of tiny colored dashes
  const mx = x + w - 62;
  fill(g, "rgba(0,0,0,0.12)", mx - 4, y, 66, h);
  lines.forEach((s, i) => {
    let px = mx;
    for (const [t, c] of tokens(s, lang)) {
      if (t.trim()) fill(g, c, px, y + 6 + i * 3, Math.max(1, t.length * 1.1), 2);
      px += t.length * 1.1;
    }
  });
  fill(g, "rgba(255,255,255,0.06)", mx - 4, y + 6 + (first - 1) * 3, 66, n * 3);
  g.restore();
}

// ------------------------------------------------------------ monitor

const TABS = [
  ["18.701 Problem Set 7", "#a31f34"],
  ["arXiv: math.GR new", "#b31b1b"],
  ["Path tracing - Wikipedia", "#e8e8e8"],
  ["WebGL2RenderingContext - MDN", "#1b1b1b"],
  ["three-gpu-pathtracer", "#2b3137"],
  ["Inbox (3)", "#d44638"],
  ["Bach - Partita No. 2 in D minor, BWV 1004", "#e62117"],
  ["localhost:4100/tools/render-desk/model.html", "#5a6270"],
  ["preflop ranges · BB vs BTN", "#2f8f5b"],
  ["MeshPhysicalMaterial – three.js docs", "#049ef4"],
  ["AgX tone mapping, explained", "#7a5cff"],
  ["Sylow theorems - Wikipedia", "#e8e8e8"],
  ["Mendelssohn Octet, Op. 20 (parts)", "#8b5a2b"],
  ["Stack Exchange: is every group of order 56…", "#f48024"],
  ["Hopsworth · ICM poker calculator", "#30a46c"],
  ["MIT Subject Listing · 18.702", "#8a8b8c"],
  ["Low-discrepancy sequence - Wikipedia", "#e8e8e8"],
  ["canvas measureText - MDN", "#1b1b1b"],
  ["Killian Hall booking", "#a31f34"],
];

function browser(g, w, h) {
  // chrome: tab strip, toolbar, bookmarks
  fill(g, "#dee1e6", 0, 0, w, 76);
  lights(g, 18, 17, 6, 19);
  const tw = (w - 120) / TABS.length;
  const active = 2;
  TABS.forEach(([title, fav], i) => {
    const x = 74 + i * tw;
    if (i === active) fill(g, "#ffffff", x - 2, 6, tw + 4, 30, 8);
    else if (i !== active - 1) fill(g, "#b5b9c0", x + tw - 1, 13, 1, 16);
    fill(g, fav, x + 8, 14, 13, 13, 3);
    text(g, title, x + 26, 25, font(11.5), i === active ? "#1f1f1f" : "#45484d", tw - 32);
  });
  text(g, "+", w - 36, 26, font(20, UI, 300), "#555");
  fill(g, "#ffffff", 0, 36, w, 40);
  text(g, "←   →   ↻", 14, 61, font(15), "#5f6368");
  fill(g, "#f1f3f4", 96, 41, w - 210, 30, 15);
  text(g, "🔒", 110, 61, font(11), "#5f6368");
  text(g, "en.wikipedia.org/wiki/Path_tracing#Bidirectional_path_tracing", 130, 61, font(13.5), "#202124");
  text(g, "☆", w - 140, 62, font(16), "#5f6368");
  ["#4285f4", "#e37400", "#188038", "#9334e6"].forEach((c, i) => dot(g, w - 94 + i * 22, 56, 8, c));
  fill(g, "#ffffff", 0, 76, w, 24);
  fill(g, "#e3e5e8", 0, 99, w, 1);
  ["18.701", "pset", "6.1220", "arXiv", "solver", "ranges", "imslp", "Kajiya 86", "PBRT", "shadertoy", "mail", "cal"].forEach((b, i) => {
    fill(g, ["#a31f34", "#5f6368", "#3b78e7", "#b31b1b", "#2f8f5b", "#2f8f5b", "#8b5a2b", "#5f6368", "#c2410c", "#333", "#d44638", "#1a73e8"][i], 12 + i * 92, 83, 10, 10, 2);
    text(g, b, 27 + i * 92, 92, font(11.5), "#3c4043", 64);
  });
  // the article
  const top = 100;
  fill(g, "#f8f9fb", 0, top, w, h - top);
  fill(g, "#ffffff", 0, top, w, 46);
  fill(g, "#e3e5e8", 0, top + 46, w, 1);
  text(g, "☰", 20, top + 29, font(16), "#202122");
  text(g, "WIKIPEDIA", 52, top + 30, font(17, SERIF, 400), "#202122");
  text(g, "The Free Encyclopedia", 52, top + 41, font(8.5, SERIF), "#54595d");
  fill(g, "#ffffff", 260, top + 10, 380, 28, 3);
  g.strokeStyle = "#a2a9b1";
  g.strokeRect(260.5, top + 10.5, 380, 28);
  text(g, "Search Wikipedia", 290, top + 29, font(13), "#72777d");
  text(g, "Donate   Create account   Log in   ···", w - 290, top + 29, font(12.5), "#36c");
  // contents sidebar
  const cx = 22, ay = top + 70;
  text(g, "Contents", cx, ay + 18, font(14, UI, 700), "#202122");
  ["(Top)", "History", "Description", "  Algorithm", "  Variance", "Bidirectional path tracing", "Performance", "Scattering distribution functions", "In real time", "See also", "Notes", "References"].forEach((s, i) => {
    if (i === 5) fill(g, "#eaecf0", cx - 6, ay + 34 + i * 24, 200, 22, 2);
    text(g, s, cx, ay + 50 + i * 24, font(12.5), i === 5 ? "#202122" : "#36c", 190);
  });
  // body
  const bx = 250, bw = w - bx - 300;
  text(g, "Path tracing", bx, ay + 30, font(30, SERIF), "#202122");
  text(g, "文A 23 languages ▾", bx + bw + 120, ay + 26, font(12.5), "#36c");
  fill(g, "#a2a9b1", bx, ay + 44, bw + 270, 1);
  text(g, "Article   Talk", bx, ay + 66, font(12.5), "#202122");
  text(g, "Read   Edit   View history   Tools ▾", bx + bw + 30, ay + 66, font(12.5), "#36c");
  text(g, "From Wikipedia, the free encyclopedia", bx, ay + 96, font(12.5), "#54595d");
  const P = font(14, UI), lh = 21;
  let y = ay + 124;
  y = para(g, "Path tracing is a Monte Carlo method of rendering images of three-dimensional scenes such that the global illumination is faithful to reality. For each pixel many random paths of light are followed back from the camera; at every surface a path meets, a new direction is drawn from the surface's scattering function and the light carried along it is added up.", bx, y, bw, lh, P, "#202122");
  y = para(g, "Averaging enough paths converges on the solution of the rendering equation. The error is noise rather than bias, and it falls off as one over the square root of the number of samples: four times the samples for half the grain.", bx, y + 8, bw, lh, P, "#202122");
  g.font = font(17, SERIF, 400, "italic");
  g.fillStyle = "#202122";
  g.fillText("L", bx + 40, y + 26);
  g.font = font(15, SERIF);
  g.fillText("ₒ(x, ωₒ) = Lₑ(x, ωₒ) + ∫", bx + 50, y + 26);
  g.font = font(11, SERIF);
  g.fillText("Ω", bx + 228, y + 38);
  g.font = font(15, SERIF);
  g.fillText("fᵣ(x, ωᵢ, ωₒ) Lᵢ(x, ωᵢ) (ωᵢ · n) dωᵢ", bx + 244, y + 26);
  y += 58;
  text(g, "Bidirectional path tracing", bx, y + 14, font(22, SERIF), "#202122");
  fill(g, "#a2a9b1", bx, y + 24, bw, 1);
  y = para(g, "Paths from the camera rarely find small light sources by chance, so the bidirectional variant also traces subpaths out from the lights and joins the two halves, weighting each way of building the same path with multiple importance sampling. A desk lit by one lamp, mostly in shadow, is the classic hard case.", bx, y + 50, bw, lh, P, "#202122");
  y = para(g, "Glossy and specular surfaces, caustics through glass, and light that arrives only after several bounces all fall out of the same estimator, at the cost of more samples per pixel.", bx, y + 8, bw, lh, P, "#202122");
  // infobox picture: a little cornell box
  const ix = bx + bw + 28, iy = ay + 84, iw = 240;
  fill(g, "#f8f9fa", ix, iy, iw, 250);
  g.strokeStyle = "#c8ccd1";
  g.strokeRect(ix + 0.5, iy + 0.5, iw, 250);
  const ox = ix + 12, oy = iy + 12, s = iw - 24;
  fill(g, "#d9d4c9", ox, oy, s, s * 0.8);
  g.fillStyle = "#b8352d";
  g.beginPath();
  g.moveTo(ox, oy); g.lineTo(ox + s * 0.2, oy + s * 0.16); g.lineTo(ox + s * 0.2, oy + s * 0.6); g.lineTo(ox, oy + s * 0.8);
  g.fill();
  g.fillStyle = "#3f8a3c";
  g.beginPath();
  g.moveTo(ox + s, oy); g.lineTo(ox + s * 0.8, oy + s * 0.16); g.lineTo(ox + s * 0.8, oy + s * 0.6); g.lineTo(ox + s, oy + s * 0.8);
  g.fill();
  fill(g, "#e9e4d8", ox + s * 0.2, oy + s * 0.16, s * 0.6, s * 0.44);
  fill(g, "#fffbe8", ox + s * 0.4, oy + s * 0.02, s * 0.2, s * 0.05);
  fill(g, "#cfc9bc", ox + s * 0.28, oy + s * 0.36, s * 0.18, s * 0.3);
  fill(g, "#bdb7aa", ox + s * 0.52, oy + s * 0.46, s * 0.16, s * 0.16);
  para(g, "A Cornell box path traced at 4096 samples per pixel. The color bleeding onto the white walls comes from indirect light.", ix + 10, iy + 214, iw - 20, 15, font(11.5), "#202122");
  // a "find in page" bar, top right of the page
  fill(g, "#ffffff", w - 330, top + 2, 320, 36, 6);
  g.strokeStyle = "#dadce0";
  g.strokeRect(w - 329.5, top + 2.5, 319, 35);
  text(g, "importance", w - 316, top + 26, font(13), "#202122");
  text(g, "3/11   ⌃  ⌄   ✕", w - 160, top + 26, font(13), "#5f6368");
}

function editor(g, w, h) {
  fill(g, "#1a1d24", 0, 0, w, h);
  // title bar
  fill(g, "#15171d", 0, 0, w, 30);
  lights(g, 16, 15, 6, 19);
  text(g, "desk.js — bergman-david — solver.py", w / 2, 20, font(12), "#9aa1ae", 0, "center");
  // activity bar and explorer
  fill(g, "#15171d", 0, 30, 44, h - 52);
  [0, 1, 2, 3, 4].forEach((i) => {
    g.strokeStyle = i === 0 ? "#d6dae2" : "#5b6170";
    g.lineWidth = 1.6;
    g.strokeRect(13, 46 + i * 44, 18, 18);
  });
  dot(g, 32, 160, 7, "#3f7fd0");
  text(g, "7", 32, 164, font(10, UI, 700), "#fff", 0, "center");
  fill(g, "#171a20", 44, 30, 190, h - 52);
  text(g, "EXPLORER", 58, 50, font(11), "#9aa1ae");
  text(g, "⌄ BERGMAN-DAVID", 52, 74, font(11, UI, 700), "#c6ccd8");
  const tree = [
    ["› .claude", 0], ["⌄ assets", 0], ["› css", 1], ["› desk", 1, "U"], ["⌄ js", 1], ["⌄ scene", 2], ["cables.js", 3, "M"], ["lamp.js", 3, "M"], ["poker.js", 3], ["screens.js", 3, "M"], ["util.js", 3], ["violin.js", 3, "M"], ["desk.js", 2, "M"], ["home.js", 2], ["playback.js", 2],
    ["› models", 1, "U"], ["› vendor", 1], ["⌄ tools", 0], ["› render-desk", 1], ["index.html", 0], ["README.md", 0], ["⌄ poker-solver", 0], ["solver.py", 1, "M"], ["test_cfr.py", 1], ["games.py", 1],
  ];
  tree.forEach(([name, d, st], i) => {
    const y = 96 + i * 20;
    if (name === "desk.js") fill(g, "#26324a", 44, y - 14, 190, 20);
    const color = st === "M" ? "#e2c08d" : st === "U" ? "#73c991" : "#b4bccb";
    text(g, name, 58 + d * 12, y, font(12), color, 150 - d * 12);
    if (st) text(g, st, 222, y, font(11), color, 0, "right");
  });
  // the two editor groups
  const ex = 234, tabsY = 30, codeY = 80, panelH = 232, codeH = h - codeY - panelH - 22;
  const half = Math.floor((w - ex) * 0.53);
  const group = (x, gw, tabs, activeTab, crumbs) => {
    fill(g, "#15171d", x, tabsY, gw, 30);
    let tx = x;
    tabs.forEach((t, i) => {
      g.font = font(12);
      const tw = g.measureText(t).width + 44;
      if (i === activeTab) {
        fill(g, "#1a1d24", tx, tabsY, tw, 30);
        fill(g, "#7f9cf5", tx, tabsY, tw, 1.5);
      }
      const color = t.endsWith("●") || t.includes(" M") ? "#e2c08d" : i === activeTab ? "#e6e9ef" : "#7b8292";
      fill(g, ["#e8c77a", "#e8c77a", "#4b8bd4", "#8a8f98"][t.endsWith(".py") || t.includes(".py") ? 2 : t.includes(".tex") ? 3 : 0], tx + 10, tabsY + 11, 9, 9, 2);
      text(g, t, tx + 24, tabsY + 20, font(12), color);
      if (i === activeTab) text(g, "×", tx + tw - 14, tabsY + 20, font(13), "#9aa1ae");
      fill(g, "#0f1115", tx + tw, tabsY, 1, 30);
      tx += tw + 1;
    });
    text(g, crumbs, x + 14, tabsY + 42, font(11.5), "#7b8292");
  };
  group(ex, half, ["desk.js M", "screens.js ●", "playback.js", "home.js", "lamp.js M"], 0, "assets › js › desk.js › ƒ monitor › [∅] screen");
  group(ex + half + 1, w - ex - half - 1, ["solver.py M", "pset7.tex", "test_cfr.py", "notes.md"], 0, "poker-solver › solver.py › ƒ cfr");
  fill(g, "#0f1115", ex + half, tabsY, 1, codeY - tabsY + codeH);
  codePane(g, ex, codeY, half, codeH, DESK_JS, "js", {
    first: 6, cur: 19, col: 25, git: { 15: "m", 16: "a", 17: "a", 18: "a", 19: "m", 20: "a", 32: "d", 34: "a", 35: "a" },
    squiggle: [33, 17, 22], sel: [11, 13, 2, 17],
  });
  codePane(g, ex + half + 1, codeY, w - ex - half - 1, codeH, SOLVER_PY, "py", {
    first: 9, cur: 37, col: 32, git: { 24: "m", 25: "m", 26: "a", 36: "m", 37: "m", 38: "d" },
  });
  // autocomplete under the cursor in desk.js
  {
    const ax = ex + 58 + 22 * 7.5, ay = codeY + 8 + (19 - 6 + 1) * 15 + 2;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 18;
    fill(g, "#21252e", ax, ay, 330, 118, 4);
    g.restore();
    g.strokeStyle = "#3a404d";
    g.strokeRect(ax + 0.5, ay + 0.5, 330, 118);
    ["emissiveIntensity", "emissiveMap", "emissive", "envMapIntensity", "emissiveMap.colorSpace", "aoMapIntensity"].forEach((s, i) => {
      if (i === 0) fill(g, "#2f3d5c", ax + 1, ay + 2 + i * 19, 328, 19);
      fill(g, "#7fb0ff", ax + 8, ay + 7 + i * 19, 10, 10, 2);
      g.font = font(12, MONO);
      g.fillStyle = "#e6e9ef";
      g.fillText(s, ax + 26, ay + 12 + i * 19);
      g.fillStyle = "#7fb0ff";
      g.fillText(s.slice(0, 8), ax + 26, ay + 12 + i * 19);
      text(g, ["number", "Texture | null", "Color", "number", "ColorSpace", "number"][i], ax + 322, ay + 12 + i * 19, font(11.5), "#7b8292", 0, "right");
    });
  }
  // problems hover on the squiggle
  {
    const hx = ex + 58 + 17 * 7.5 - 20, hy = codeY + 8 + (33 - 6) * 15 - 64;
    if (hy > codeY) {
      fill(g, "#252a33", hx, hy, 360, 58, 4);
      g.strokeStyle = "#454c5a";
      g.strokeRect(hx + 0.5, hy + 0.5, 360, 58);
      text(g, "'chips' is not defined.  eslint(no-undef)", hx + 10, hy + 22, font(12, MONO), "#e6e9ef");
      text(g, "View Problem (⌥F8)   Quick Fix... (⌘.)", hx + 10, hy + 44, font(12), "#7fb0ff");
    }
  }
  // the panel: terminals
  const py = h - panelH - 22;
  fill(g, "#2a2f3b", ex, py, w - ex, 1);
  fill(g, "#171a20", ex, py + 1, w - ex, panelH);
  ["PROBLEMS 7", "OUTPUT", "DEBUG CONSOLE", "TERMINAL", "PORTS 1"].forEach((s, i) => {
    text(g, s, ex + 16 + i * 108, py + 22, font(11), i === 3 ? "#e6e9ef" : "#7b8292");
    if (i === 3) fill(g, "#e6e9ef", ex + 16 + i * 108, py + 30, 66, 1.5);
  });
  text(g, "node — serve.mjs   zsh — poker-solver   +  ⌄  ⧉  🗑  ˄  ×", w - 20, py + 22, font(11), "#7b8292", 0, "right");
  const termW = Math.floor((w - ex) * 0.56);
  fill(g, "#2a2f3b", ex + termW, py + 36, 1, panelH - 40);
  g.font = font(11.5, MONO);
  const r = rng(41);
  const L = [];
  const files = ["/assets/js/desk.js", "/assets/js/scene/screens.js", "/assets/js/scene/lamp.js", "/assets/js/scene/violin.js", "/assets/js/scene/util.js", "/assets/vendor/three-pt.js", "/assets/js/scene/poker.js", "/assets/js/scene/cables.js"];
  let sec = 7;
  const ts = () => `[01:46:${String((sec += 1 + Math.floor(r() * 3)) % 60).padStart(2, "0")}]`;
  for (let i = 0; i < 4; i++) L.push([`${ts()} GET ${files[Math.floor(r() * files.length)]} 200 ${(r() * 4 + 0.3).toFixed(1)}ms`, "#9aa1ae"]);
  L.push(["[model] after reload: camera [1.42,1.31,0.88] target [-0.1,0.9,0.1] work light", "#b4bccb"]);
  L.push([`${ts()} PUT /save/view.png 201 18.4ms`, "#9aa1ae"]);
  L.push([`${ts()} GET /scene-version 200 0.3ms`, "#6b7282"]);
  L.push(["[model] error: Uncaught TypeError: Cannot read properties of undefined (reading 'clone')", "#f0605a"]);
  L.push(["    at laptop (http://127.0.0.1:4100/assets/js/desk.js:88:31)", "#f0605a"]);
  L.push(["    at buildDesk (http://127.0.0.1:4100/assets/js/desk.js:212:3)", "#c9534f"]);
  for (let i = 0; i < 3; i++) L.push([`${ts()} GET /scene-version 200 0.${2 + Math.floor(r() * 6)}ms`, "#6b7282"]);
  L.push([`${ts()} GET /assets/js/scene/screens.js 200 2.1ms`, "#9aa1ae"]);
  L.push(["[model] after reload: camera [0.75,1.09,-0.05] target [0,1.09,-0.05] work light", "#b4bccb"]);
  const tl = 15.5, ty0 = py + 52;
  const showL = L.slice(-12);
  showL.forEach(([s, c], i) => text(g, s, ex + 14, ty0 + i * tl, font(11.5, MONO), c, termW - 24));
  const R = [
    [["~/poker-solver ", "#7fb0ff"], ["main* ", "#c792ea"], ["❯ ", "#73c991"], ["pytest -q", "#e6e9ef"]],
    [["..........F...                                  [100%]", "#b4bccb"]],
    [["FAILED test_cfr.py::test_kuhn_converges - assert 0.0581 < 0.05", "#f0605a"]],
    [["1 failed", "#f0605a"], [", 13 passed in 4.82s", "#e8c77a"]],
    [["~/poker-solver ", "#7fb0ff"], ["main* ", "#c792ea"], ["❯ ", "#73c991"], ["python solver.py --game leduc --iters 2e5", "#e6e9ef"]],
    [["iter  50000   exploitability 0.1842", "#9aa1ae"]],
    [["iter 100000   exploitability 0.0911", "#9aa1ae"]],
    [["iter 150000   exploitability 0.0607", "#9aa1ae"]],
    [["iter 200000   exploitability 0.0433", "#b4bccb"]],
    [["saved strategy → out/leduc_200k.npz (2.3 MB)", "#73c991"]],
    [["~/poker-solver ", "#7fb0ff"], ["main* ", "#c792ea"], ["❯ ", "#73c991"], ["git add -p", "#e6e9ef"]],
  ];
  g.save();
  g.beginPath();
  g.rect(ex + termW + 1, py + 36, w - ex - termW - 1, panelH);
  g.clip();
  R.forEach((parts, i) => {
    let x = ex + termW + 14;
    for (const [s, c] of parts) {
      text(g, s, x, ty0 + i * tl, font(11.5, MONO), c);
      g.font = font(11.5, MONO);
      x += g.measureText(s).width;
    }
    if (i === R.length - 1) fill(g, "#e6e9ef", x + 2, ty0 + i * tl - 10, 7, 13);
  });
  g.restore();
  // status bar
  fill(g, "#3b3471", 0, h - 22, w, 22);
  text(g, "⎇ main*   ⟳ 0↓ 3↑   ⊗ 1  ⚠ 6", 12, h - 7, font(11.5), "#e9e6ff");
  text(g, "Ln 19, Col 26   Spaces: 2   UTF-8   LF   {} JavaScript   ✓ Prettier   🔔", w - 12, h - 7, font(11.5), "#e9e6ff", 0, "right");
}

function chat(g, w, h) {
  fill(g, "#1e1f24", 0, 0, w, h);
  fill(g, "#26272d", 0, 0, 210, h);
  lights(g, 18, 18, 6, 19);
  fill(g, "#34353c", 14, 40, 182, 26, 7);
  text(g, "⌕ Search", 24, 58, font(12.5), "#8b8d94");
  const convos = [
    ["18.701 pset group", "Jonah: poker after?", "1:46 AM", "#6b8afd"],
    ["quartet", "Lena: rehearsal moved to 7, bring the…", "1:12 AM", "#d4a84b"],
    ["Aidan", "you said that last week", "12:58 AM", "#4fa36a"],
    ["Mom", "did you eat dinner", "10:31 PM", "#c55a8a"],
    ["Priya", "Liked “n₇ = 8 forces 48 elements…”", "Yesterday", "#4aa3b5"],
    ["Simmons 4th floor", "Mateo: who left the pan in the sink", "Yesterday", "#8a6bd1"],
    ["Dr. Kessler (lessons)", "Let's do the Ciaccona from bar 89 on…", "Tuesday", "#b5774a"],
  ];
  convos.forEach(([name, last, when, c], i) => {
    const y = 80 + i * 62;
    if (i === 0) fill(g, "#3a63d8", 8, y, 194, 58, 8);
    dot(g, 34, y + 29, 18, c);
    text(g, name[0], 34, y + 35, font(15, UI, 600), "#fff", 0, "center");
    text(g, name, 60, y + 22, font(13, UI, 600), "#f1f1f4", 92);
    text(g, when, 196, y + 22, font(10.5), i === 0 ? "#dfe6ff" : "#8b8d94", 0, "right");
    para(g, last, 60, y + 39, 136, 14, font(11), i === 0 ? "#e5ebff" : "#9a9ca3");
  });
  // the thread
  fill(g, "#26272d", 210, 0, w - 210, 52);
  text(g, "18.701 pset group", 210 + (w - 210) / 2, 22, font(13, UI, 600), "#f1f1f4", 0, "center");
  text(g, "Jonah, Priya, you", 210 + (w - 210) / 2, 39, font(10.5), "#8b8d94", 0, "center");
  const msgs = [
    [0, "Jonah", "anyone get 4b? the sylow counting doesn't close"],
    [0, "Priya", "if n₇ = 8 that's 48 elements of order 7"],
    [0, "Priya", "so only 8 left, which has to be the sylow 2"],
    [1, "", "ohh so it's unique, hence normal"],
    [1, "", "ok that's actually clean"],
    [0, "Jonah", "yeah lol"],
    [0, "Jonah", "poker after?"],
    [1, "", "only if someone brings chips that aren't the $2 set"],
  ];
  let y = 70;
  let lastName = "";
  for (const [me, name, s] of msgs) {
    g.font = font(13);
    const lines = [];
    let line = "";
    for (const word of s.split(" ")) {
      const t = line ? line + " " + word : word;
      if (g.measureText(t).width > 250 && line) {
        lines.push(line);
        line = word;
      } else line = t;
    }
    lines.push(line);
    const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + 24;
    const bh = lines.length * 17 + 14;
    if (!me && name !== lastName) {
      text(g, name, 244, y + 10, font(10.5), "#8b8d94");
      y += 14;
    }
    lastName = name;
    const bx = me ? w - 16 - bw : 240;
    fill(g, me ? "#2f7cf6" : "#3a3b42", bx, y, bw, bh, 15);
    lines.forEach((l, i) => text(g, l, bx + 12, y + 21 + i * 17, font(13), "#f4f5f8"));
    y += bh + 5;
  }
  text(g, "Read 1:44 AM", w - 18, y + 8, font(10), "#8b8d94", 0, "right");
  // typing
  fill(g, "#3a3b42", 240, y + 16, 58, 32, 16);
  [0, 1, 2].forEach((i) => dot(g, 256 + i * 13, y + 32, 4, i === 1 ? "#a6a8ae" : "#6f7178"));
  // compose box
  fill(g, "#1e1f24", 210, h - 48, w - 210, 48);
  g.strokeStyle = "#45464d";
  rr(g, 254, h - 38, w - 274, 28, 14);
  g.stroke();
  text(g, "iMessage", 268, h - 19, font(12.5), "#6f7178");
}

function psetPdf(g, w, h) {
  fill(g, "#e6e6e9", 0, 0, w, h);
  fill(g, "#dcdce0", 0, 0, w, 36);
  lights(g, 16, 18, 6, 19, true);
  text(g, "18701_ps7.pdf — Page 1 of 2", w / 2, 23, font(12), "#3c3c43", 0, "center");
  fill(g, "#ffffff", 40, 52, w - 80, h);
  let y = 100;
  text(g, "18.701  Algebra I · Fall 2026", 80, y, font(13, SERIF), "#111");
  text(g, "Problem Set 7 · due Friday", w - 80, y, font(13, SERIF), "#111", 0, "right");
  y += 40;
  const P = font(14, SERIF);
  const items = [
    "1.  Let G be a group of order 56. Prove that G has a normal Sylow p-subgroup for p = 2 or p = 7.",
    "2.  Show that a group of order 2p, p an odd prime, is either cyclic or dihedral.",
    "3.  (a) Determine the Sylow 3-subgroups of S₄.  (b) Prove that A₅ has no subgroup of order 30.",
    "4.  Let H ⊂ G be a subgroup of index 3 with G simple. Show |G| ≤ 6 and conclude.",
    "5.  Classify the groups of order 12 up to isomorphism, using the action on Sylow 3-subgroups.",
  ];
  for (const s of items) y = para(g, s, 80, y, w - 160, 20, P, "#161616") + 14;
}

function menuBar(g, w, app, items, clock) {
  fill(g, "rgba(18,20,28,0.92)", 0, 0, w, 28);
  text(g, "●", 18, 19, font(13), "#e6e6ea");
  text(g, app, 44, 19, font(13, UI, 700), "#f2f2f5");
  g.font = font(13, UI, 700);
  let x = 56 + g.measureText(app).width;
  for (const it of items) {
    text(g, it, x, 19, font(13), "#e6e6ea");
    g.font = font(13);
    x += g.measureText(it).width + 22;
  }
  text(g, clock, w - 16, 19, font(13), "#f2f2f5", 0, "right");
  g.font = font(13);
  let rx = w - 28 - g.measureText(clock).width;
  // battery, wifi, a few status items
  g.strokeStyle = "#e6e6ea";
  g.lineWidth = 1.2;
  rr(g, rx - 28, 9, 24, 11, 3);
  g.stroke();
  fill(g, "#e6e6ea", rx - 26, 11, 15, 7, 1.5);
  rx -= 44;
  for (let k = 0; k < 3; k++) {
    g.beginPath();
    g.arc(rx, 20, 3 + k * 4, -Math.PI * 0.75, -Math.PI * 0.25);
    g.stroke();
  }
  text(g, "87%   ♪   ⌕   ◐", rx - 18, 19, font(12.5), "#e6e6ea", 0, "right");
}

function dock(g, w, h, apps, size = 46) {
  const n = apps.length, pad = 8;
  const dw = n * (size + pad) + pad + 14, dx = (w - dw) / 2, dy = h - size - 18;
  fill(g, "rgba(48,52,64,0.55)", dx, dy, dw, size + 14, 18);
  g.strokeStyle = "rgba(255,255,255,0.18)";
  rr(g, dx + 0.5, dy + 0.5, dw - 1, size + 13, 18);
  g.stroke();
  apps.forEach(([a, b, glyph, open], i) => {
    if (glyph === "|") {
      fill(g, "rgba(255,255,255,0.25)", dx + pad + i * (size + pad) + size / 2, dy + 10, 1, size - 6);
      return;
    }
    const x = dx + pad + 7 + i * (size + pad), y = dy + 7;
    const gr = g.createLinearGradient(0, y, 0, y + size);
    gr.addColorStop(0, a);
    gr.addColorStop(1, b);
    g.fillStyle = gr;
    rr(g, x, y, size, size, size * 0.23);
    g.fill();
    text(g, glyph, x + size / 2, y + size * 0.68, font(size * 0.46, UI, 600), "rgba(255,255,255,0.92)", 0, "center");
    if (open) dot(g, x + size / 2, y + size + 4, 2, "#e6e6ea");
  });
}

function toast(g, x, y, w, app, color, title, body, when) {
  g.save();
  g.shadowColor = "rgba(0,0,0,0.5)";
  g.shadowBlur = 24;
  g.shadowOffsetY = 6;
  fill(g, "rgba(58,60,70,0.94)", x, y, w, 70, 14);
  g.restore();
  fill(g, color, x + 12, y + 14, 38, 38, 9);
  text(g, app[0], x + 31, y + 40, font(19, UI, 600), "#fff", 0, "center");
  text(g, title, x + 62, y + 28, font(13, UI, 600), "#f4f5f8", w - 130);
  text(g, when, x + w - 14, y + 28, font(11), "#b4b6bd", 0, "right");
  text(g, body, x + 62, y + 48, font(12.5), "#d9dbe0", w - 76);
}

export function monitorTexture() {
  return canvasTexture(2048, 1152, (g, w, h) => {
    g.textBaseline = "alphabetic";
    // wallpaper: deep blue night, mostly covered
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#0d1d3a");
    bg.addColorStop(0.55, "#1b2350");
    bg.addColorStop(1, "#2b1a3e");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const r = rng(7);
    for (let i = 0; i < 6; i++) {
      const x = r() * w, y = r() * h, rad = 200 + r() * 400;
      const rg = g.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, `rgba(${90 + r() * 80},${80 + r() * 60},${180 + r() * 60},0.35)`);
      rg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
    }
    // back to front
    win(g, 70, 700, 820, 460, "#e6e6e9", psetPdf);
    win(g, 16, 40, 1262, 832, "#ffffff", browser);
    win(g, 1296, 96, 736, 600, "#1e1f24", chat);
    win(g, 680, 312, 1228, 772, "#1a1d24", editor);
    toast(g, 1660, 38, 372, "Calendar", "#e0453a", "Quartet rehearsal · 7:00 PM", "Killian Hall · moved from 6:30", "now");
    toast(g, 1660, 116, 372, "Mail", "#3d7ff5", "Gradescope", "18.701 Problem Set 7 is due in 22 hours", "2m ago");
    dock(g, w, h, [
      ["#5b9cf8", "#2d63d6", "F", 1], ["#f5f5f7", "#c9cbd1", "◷", 0], ["#4c8df6", "#1f5fd1", "◎", 1], ["#3fc85b", "#1e9b3a", "✉", 1], ["#38c9f0", "#1a8fd8", "✆", 1],
      ["#2b2f3a", "#151820", ">_", 1], ["#2d8fe5", "#1659b5", "{ }", 1], ["#f4f4f6", "#d5d6db", "✎", 1], ["#fc5c65", "#d13a49", "♫", 1], ["#ffd34e", "#f2a922", "✐", 0],
      ["#8e8e93", "#5e5e63", "⚙", 0], ["", "", "|", 0], ["#7b8bf0", "#4c5bd1", "↓", 0], ["#c6c8ce", "#8f9197", "🗑", 0],
    ]);
    menuBar(g, w, "Code", ["File", "Edit", "Selection", "View", "Go", "Run", "Terminal", "Window", "Help"], "Wed Dec 9  1:47 AM");
  });
}

// ------------------------------------------------------------ laptop

const RANK = "AKQJT98765432";

// BB facing a 2.5x button open: 3-bet / call / fold mix for each hand.
function bbDefense(i, j) {
  const hi = Math.min(i, j), lo = Math.max(i, j);
  const pair = i === j, suited = i < j;
  const gap = lo - hi;
  let v = (12 - hi) * 1.15 + (12 - lo) * 0.7 + (suited ? 4.6 : 0) + (gap === 1 ? 1.3 : gap === 2 ? 0.6 : 0);
  if (pair) v = 14 + (12 - hi) * 0.9;
  if (hi === 0) v += 3; // aces
  let raise = 0;
  if (pair) raise = hi <= 1 ? 1 : hi <= 3 ? 0.75 : hi <= 6 ? 0.3 : 0;
  else if (hi === 0 && lo <= 3) raise = suited ? 0.85 : 0.5;
  else if (hi === 0 && suited) raise = lo >= 9 ? 0.6 : 0.3; // wheel aces as bluffs
  else if (hi <= 2 && lo <= 3) raise = suited ? 0.5 : 0.3;
  else if (suited && gap === 1 && lo >= 4 && lo <= 10) raise = 0.35;
  else if (suited && hi === 1) raise = 0.25;
  const keep = Math.min(1, Math.max(0, (v - 11.2) / 2.2));
  const call = Math.max(0, keep - raise);
  return [raise, call, 1 - raise - call];
}

function rangeChart(g, w, h) {
  fill(g, "#15181e", 0, 0, w, h);
  // tabs
  fill(g, "#202329", 0, 0, w, 66);
  lights(g, 16, 16, 5.5, 18);
  const tabs = ["BB vs BTN · 100bb", "Inbox (3)", "18.701 pset 7", "localhost:4100", "Ciaccona — IMSLP", "MDN canvas", "Hopsworth ICM", "arXiv"];
  const tw = (w - 90) / tabs.length;
  tabs.forEach((t, i) => {
    const x = 66 + i * tw;
    if (i === 0) fill(g, "#15181e", x, 5, tw, 27, 7);
    fill(g, ["#2f8f5b", "#d44638", "#a31f34", "#5a6270", "#8b5a2b", "#1b1b1b", "#30a46c", "#b31b1b"][i], x + 8, 13, 11, 11, 2);
    text(g, t, x + 24, 23, font(11), i === 0 ? "#e6e9ef" : "#8b919d", tw - 30);
  });
  fill(g, "#15181e", 0, 32, w, 34);
  fill(g, "#262a32", 70, 37, w - 140, 24, 12);
  text(g, "localhost:5173/ranges?spot=BB_vs_BTN&open=2.5&stack=100", 86, 53, font(12), "#c3c8d2", w - 170);
  // header
  text(g, "BB vs BTN open 2.5x", 22, 102, font(20, UI, 700), "#eef0f4");
  text(g, "6-max · 100bb · rake 5% cap 3bb · solved 200k iters", 22, 124, font(12), "#8b919d");
  ["Ranges", "Reports", "Trainer", "Aggregate"].forEach((s, i) => {
    text(g, s, w - 300 + i * 74, 100, font(12.5, UI, i === 0 ? 700 : 400), i === 0 ? "#eef0f4" : "#8b919d");
    if (i === 0) fill(g, "#4fbf7a", w - 300, 108, 48, 2);
  });
  // grid
  const gx = 22, gy = 144, cs = 41;
  const COL = ["#d9534f", "#3fa463", "#36405a"];
  let combos = [0, 0, 0];
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 13; j++) {
      const x = gx + j * cs, y = gy + i * cs;
      const mix = bbDefense(i, j);
      const n = i === j ? 6 : i < j ? 4 : 12;
      mix.forEach((m, k) => (combos[k] += m * n));
      // solver-style stacked bars, raise on the left
      let ox = 0;
      mix.forEach((m, k) => {
        if (m > 0.01) fill(g, COL[k], x + ox, y, cs * m, cs);
        ox += cs * m;
      });
      const label = i === j ? RANK[i] + RANK[j] : i < j ? RANK[i] + RANK[j] + "s" : RANK[j] + RANK[i] + "o";
      text(g, label, x + 4, y + 15, font(11.5, UI, 600), mix[2] > 0.9 ? "#8e97ab" : "#ffffff");
      g.strokeStyle = "#101217";
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, cs, cs);
    }
  // highlight a hand
  g.strokeStyle = "#f6d365";
  g.lineWidth = 2.5;
  g.strokeRect(gx + 9 * cs + 1, gy + 0 * cs + 1, cs - 2, cs - 2);
  // legend + side panel
  const tot = combos[0] + combos[1] + combos[2];
  const sx = gx + 13 * cs + 20;
  [["3-bet 11bb", 0], ["Call", 1], ["Fold", 2]].forEach(([s, k], i) => {
    const y = gy + 6 + i * 50;
    fill(g, COL[k], sx, y, 16, 16, 3);
    text(g, s, sx + 26, y + 13, font(13, UI, 600), "#eef0f4");
    text(g, `${((combos[k] / tot) * 100).toFixed(1)}%   ${combos[k].toFixed(0)} combos`, sx + 26, y + 32, font(11.5), "#8b919d");
  });
  const py = gy + 168;
  fill(g, "#1d2027", sx - 8, py, w - sx - 6, 300, 8);
  text(g, "A5s", sx + 4, py + 28, font(18, UI, 700), "#f6d365");
  text(g, "EV  +0.42bb   eq 41.8%", sx + 4, py + 50, font(12), "#c3c8d2");
  ["A♠5♠  3b 72%", "A♥5♥  3b 64%", "A♦5♦  3b 51%", "A♣5♣  call 58%"].forEach((s, i) => text(g, s, sx + 4, py + 82 + i * 22, font(12.5, MONO), i === 3 ? "#7fd39b" : "#f08a86"));
  text(g, "Blockers: A, 5", sx + 4, py + 186, font(12), "#8b919d");
  text(g, "vs 4-bet: call 22%, fold 78%", sx + 4, py + 208, font(12), "#8b919d");
  fill(g, "#2a2e37", sx + 4, py + 232, w - sx - 30, 8, 4);
  fill(g, "#d9534f", sx + 4, py + 232, (w - sx - 30) * 0.62, 8, 4);
  text(g, "freq", sx + 4, py + 262, font(11), "#8b919d");
  // bottom notes
  text(g, "Ctrl-click a cell to lock · ⇧ for suits · Board: — (preflop)", 22, gy + 13 * cs + 26, font(11.5), "#6c7280");
}

// One page of violin music: staves, clefs, runs of sixteenths, chords.
function sheet(g, w, h) {
  fill(g, "#3b3c41", 0, 0, w, h);
  fill(g, "#2e2f33", 0, 0, w, 34);
  lights(g, 16, 17, 5.5, 18);
  text(g, "Bach_BWV1004_Ciaccona.pdf — Page 3 of 9", w / 2, 22, font(12), "#d6d7db", 0, "center");
  text(g, "⊖ ⊕   ⌕   ✎", w - 16, 22, font(12.5), "#b7b8bd", 0, "right");
  // thumbnails
  fill(g, "#323338", 0, 34, 90, h - 34);
  for (let i = 0; i < 6; i++) {
    fill(g, "#f4f4f2", 18, 50 + i * 76, 54, 68);
    if (i === 2) {
      g.strokeStyle = "#6b9bf5";
      g.lineWidth = 3;
      g.strokeRect(15, 47 + i * 76, 60, 74);
    }
    for (let k = 0; k < 6; k++) fill(g, "#9a9a9a", 22, 58 + i * 76 + k * 10, 46, 1);
  }
  // the page
  const px = 112, py = 46, pw = w - 134, ph = h - 40;
  fill(g, "#fbfaf6", px, py, pw, ph);
  const r = rng(1004);
  text(g, "Ciaccona", px + pw / 2, py + 42, font(22, SERIF, 400, "italic"), "#151515", 0, "center");
  text(g, "Partita II, BWV 1004", px + pw / 2, py + 62, font(12, SERIF), "#333", 0, "center");
  text(g, "J. S. Bach", px + pw - 30, py + 62, font(12, SERIF), "#222", 0, "right");
  const gap = 6.4, left = px + 30, right = px + pw - 26;
  const ink = "#141414";
  let measure = 89;
  for (let s = 0; s < 9; s++) {
    const top = py + 96 + s * 78, bottom = top + 4 * gap;
    g.fillStyle = ink;
    for (let k = 0; k < 5; k++) g.fillRect(left, top + k * gap, right - left, 0.9);
    g.fillRect(left, top, 1.2, 4 * gap);
    g.fillRect(right - 1, top, 1.2, 4 * gap);
    g.font = font(46, SERIF);
    g.fillText("𝄞", left + 2, bottom + 9);
    g.font = font(20, SERIF);
    g.fillText("♭", left + 34, top + 2 * gap + 4);
    let x = left + 50;
    if (s === 0) {
      g.font = font(17, SERIF, 700);
      g.fillText("3", x, top + gap * 1.8);
      g.fillText("4", x, top + gap * 3.9);
      x += 18;
    }
    text(g, String(measure), left, top - 12, font(10, SERIF, 400, "italic"), "#333");
    const bars = 4, bw = (right - x - 6) / bars;
    let step = 4 + Math.floor(r() * 4);
    for (let b = 0; b < bars; b++, measure++) {
      const bx = x + 6 + b * bw;
      for (let beat = 0; beat < 3; beat++) {
        const kx = bx + 6 + beat * (bw / 3);
        const yOf = (k) => bottom - k * (gap / 2);
        const head = (cx, k, filled = true) => {
          g.save();
          g.translate(cx, yOf(k));
          g.rotate(-0.38);
          g.beginPath();
          g.ellipse(0, 0, gap * 0.68, gap * 0.46, 0, 0, Math.PI * 2);
          g.fillStyle = ink;
          if (filled) g.fill();
          else {
            g.lineWidth = 1.2;
            g.strokeStyle = ink;
            g.stroke();
          }
          g.restore();
          for (let l = -2; l >= k; l -= 2) g.fillRect(cx - gap, yOf(l), gap * 2, 0.9);
          for (let l = 10; l <= k; l += 2) g.fillRect(cx - gap, yOf(l), gap * 2, 0.9);
        };
        const kind = beat === 0 && r() < 0.45 ? "chord" : r() < 0.78 ? "run" : "eighths";
        if (kind === "chord") {
          const base = -3 + Math.floor(r() * 4);
          const ks = [base, base + 3, base + 5 + Math.floor(r() * 2), base + 8];
          ks.forEach((k) => head(kx + 4, k, true));
          g.fillRect(kx + 4 + gap * 0.6, yOf(ks[3]) - 22, 1.1, yOf(ks[0]) - yOf(ks[3]) + 22);
          step = ks[3];
        } else {
          const n = kind === "run" ? 4 : 2;
          const ks = [];
          for (let q = 0; q < n; q++) {
            step += r() < 0.5 ? 1 : -1;
            if (r() < 0.2) step += r() < 0.5 ? 2 : -2;
            step = Math.max(-5, Math.min(12, step));
            ks.push(step);
          }
          const up = ks.reduce((a, b) => a + b, 0) / n < 4;
          const sp = (bw / 3 - 8) / n;
          const xs = ks.map((_, q) => kx + q * sp);
          ks.forEach((k, q) => head(xs[q], k));
          const ends = up ? Math.min(...ks.map(yOf)) - 20 : Math.max(...ks.map(yOf)) + 20;
          const sx = (q) => xs[q] + (up ? gap * 0.62 : -gap * 0.62);
          ks.forEach((k, q) => {
            const y0 = yOf(k);
            g.fillRect(sx(q), Math.min(y0, ends), 1.1, Math.abs(ends - y0));
          });
          const beams = n === 4 ? 2 : 1;
          for (let bm = 0; bm < beams; bm++) {
            const by = ends + (up ? bm * 4.5 : -bm * 4.5 - 3);
            g.fillRect(sx(0), by, sx(n - 1) - sx(0) + 1.1, 3);
          }
        }
      }
      if (b < bars - 1) g.fillRect(bx + bw, top, 1, 4 * gap);
      if (r() < 0.25) text(g, ["p", "f", "mf", "pp", "cresc."][Math.floor(r() * 5)], bx + 8, bottom + 30, font(12, SERIF, 700, "italic"), ink);
      if (r() < 0.3) {
        g.strokeStyle = ink;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(bx + 10, top - 8);
        g.quadraticCurveTo(bx + bw / 2, top - 20, bx + bw - 10, top - 8);
        g.stroke();
      }
    }
  }
  // a pencil marking David left on the page
  text(g, "4", left + 120, py + 86, font(12, UI, 400, "italic"), "#8a6d3b");
  text(g, "slower — let it ring", left + 200, py + 96 + 3 * 78 - 14, font(12, UI, 400, "italic"), "#8a6d3b");
}

function player(g, w, h) {
  fill(g, "#222327", 0, 0, w, h);
  const gr = g.createLinearGradient(0, 0, 64, 64);
  gr.addColorStop(0, "#c8a46a");
  gr.addColorStop(1, "#5b3a1e");
  g.fillStyle = gr;
  rr(g, 14, 14, 64, 64, 6);
  g.fill();
  text(g, "Partita No. 2 in D minor: V. Ciaccona", 92, 34, font(13, UI, 600), "#f2f2f4", w - 104);
  text(g, "J. S. Bach · Sonatas & Partitas", 92, 52, font(11.5), "#a3a5ab", w - 104);
  fill(g, "#46474d", 92, 66, w - 150, 4, 2);
  fill(g, "#e9e9ec", 92, 66, (w - 150) * 0.43, 4, 2);
  dot(g, 92 + (w - 150) * 0.43, 68, 5, "#ffffff");
  text(g, "6:12", w - 50, 72, font(10.5), "#a3a5ab");
  text(g, "⇆     ⏮     ⏸     ⏭     ↻", w / 2 + 10, 100, font(15), "#e9e9ec", 0, "center");
}

export function laptopTexture() {
  return canvasTexture(1600, 1020, (g, w, h) => {
    g.textBaseline = "alphabetic";
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#1f2b48");
    bg.addColorStop(1, "#3a2340");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    win(g, 10, 36, 900, 790, "#15181e", rangeChart);
    win(g, 760, 52, 830, 958, "#3b3c41", sheet);
    win(g, 26, 860, 420, 120, "#222327", player, 12);
    toast(g, 1206, 36, 380, "Messages", "#34c759", "Aidan", "you in for thursday? 6-max, $20 buy-in", "now");
    menuBar(g, w, "Preview", ["File", "Edit", "View", "Go", "Tools", "Window", "Help"], "Wed 1:47 AM");
  });
}
