// An open A5 notebook, handwritten, with a pen in front of it. What is written
// in it is the blog's latest post: its title and how it begins, read from
// the post's own file when the scene is built (so a re-render picks up a
// new post once POST points at it).
//
// Built lying flat with its spine along z: the left page toward -x, the
// right toward +x, the top of the pages toward -z (away from whoever sits at
// the desk), y up from the desk top. Then placed.
//
// Pointed at, it rises a little off the desk and its pages fan open: a few
// leaves leave the right side one after another and come to rest standing
// between the two sides (FAN, fan() and leaf() below).

import { T, TOP, V, RoundedBoxGeometry, mergeGeometries, physical, canvasTexture, rng, mesh, rod } from "./util.js";

const POST = "/_posts/2026-11-23-blog-rules.md";
// Handwriting faces that ship with macOS, where the render is run.
const HAND = '"Bradley Hand", "Noteworthy", cursive';

const PAGE_W = 0.146, PAGE_D = 0.206; // one page, a little inside the cover
const COVER = 0.004; // the cover's thickness under the pages
const GUTTER = 0.002; // each page starts this far from the spine
const LEFT = 0.0085, RIGHT = 0.0055; // how thick the block of pages is on each side

// How high a block of pages stands `d` from the spine: flat at its
// thickness, dipping into the spine.
const rise = (thick, d) => thick * (1 - 0.8 * Math.exp(-d / 0.011));

// The post's title and paragraphs, as plain text.
async function post() {
  const res = await fetch(POST);
  if (!res.ok) throw new Error(`notebook: no post at ${POST}`);
  const text = (await res.text()).replace(/^---[\s\S]*?---\s*/, "");
  const plain = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>#]/g, "").replace(/\s+/g, " ").trim();
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const first = blocks.findIndex((b) => b.startsWith("#"));
  const title = first >= 0 ? plain(blocks[first]) : "";
  const paragraphs = blocks.filter((b, i) => i !== first && !b.startsWith("#")).map(plain).filter(Boolean);
  return { title, paragraphs };
}

// Both pages on one canvas, left then right: ruled paper and the writing.
const PW = 1024, PH = Math.round((PW * PAGE_D) / PAGE_W), LINE = 92, TOP_LINE = 250, MARGIN = 84;
const PAPER = "#f2ecdd", RULE = "rgba(120, 140, 170, 0.38)";

function pagesTexture({ title, paragraphs }) {
  return canvasTexture(PW * 2, PH, (g) => {
    const r = rng(11);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, PW * 2, PH);
    // ruled lines, and the shade of the pages curving into the spine
    g.strokeStyle = RULE;
    g.lineWidth = 2;
    for (let y = TOP_LINE; y < PH - 60; y += LINE) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(PW * 2, y);
      g.stroke();
    }
    const fold = g.createLinearGradient(PW - 90, 0, PW + 90, 0);
    fold.addColorStop(0, "rgba(60, 50, 40, 0)");
    fold.addColorStop(0.5, "rgba(60, 50, 40, 0.3)");
    fold.addColorStop(1, "rgba(60, 50, 40, 0)");
    g.fillStyle = fold;
    g.fillRect(PW - 90, 0, 180, PH);

    // the writing: word by word, each a little off the line, as a hand does
    g.fillStyle = "rgba(28, 34, 74, 0.9)";
    g.textBaseline = "alphabetic";
    let page = 0, y = TOP_LINE - 12, x = MARGIN;
    const left = () => page * PW + MARGIN, right = () => (page + 1) * PW - MARGIN;
    const newline = (gap = 1) => {
      y += LINE * gap;
      if (y > PH - 80) {
        page++;
        y = TOP_LINE - 12;
      }
      x = left();
    };
    const write = (text, size) => {
      g.font = `${size}px ${HAND}`;
      for (const word of text.split(" ")) {
        const w = g.measureText(word).width;
        if (x + w > right()) newline();
        if (page > 1) return;
        g.save();
        g.translate(x, y + (r() - 0.5) * 7);
        g.rotate((r() - 0.5) * 0.035 - 0.012);
        g.fillText(word, 0, 0);
        g.restore();
        x += w + size * 0.3;
      }
    };
    x = left();
    write(title, 108);
    // underlined by hand
    g.strokeStyle = "rgba(28, 34, 74, 0.8)";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(left(), y + 26);
    g.quadraticCurveTo(left() + 300, y + 40, Math.min(x, right()), y + 22);
    g.stroke();
    newline(2);
    for (const p of paragraphs) {
      if (page > 1) break;
      write(p, 66);
      newline(2);
    }
  });
}

// A page nobody has written on yet: the back of every leaf that stands up.
function blankTexture() {
  return canvasTexture(PW, PH, (g) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, PW, PH);
    g.strokeStyle = RULE;
    g.lineWidth = 2;
    for (let y = TOP_LINE; y < PH - 60; y += LINE) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(PW, y);
      g.stroke();
    }
  });
}

// One side of the open book: the block of pages and the written page on top.
// side is -1 (left) or 1 (right).
function half(g, side, thick, paper, edge) {
  // the block: its cross-section, pushed through the page's depth
  const shape = new T.Shape();
  const N = 24, x = (i) => side * (GUTTER + (PAGE_W * i) / N);
  shape.moveTo(x(0), 0);
  shape.lineTo(x(N), 0);
  for (let i = N; i >= 0; i--) shape.lineTo(x(i), rise(thick, (PAGE_W * i) / N));
  const block = new T.ExtrudeGeometry(shape, { depth: PAGE_D, bevelEnabled: false, curveSegments: 1 });
  block.translate(0, COVER, -PAGE_D / 2);
  mesh(block, edge, g);

  // the page: a sheet following the block's top, showing its half of the canvas
  const sheet = new T.PlaneGeometry(PAGE_W, PAGE_D, N, 1);
  sheet.rotateX(-Math.PI / 2);
  const p = sheet.attributes.position, uv = sheet.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const d = p.getX(i) + PAGE_W / 2; // 0 at the sheet's left edge
    const fromSpine = side > 0 ? d : PAGE_W - d;
    p.setX(i, side > 0 ? GUTTER + d : -GUTTER - PAGE_W + d);
    p.setY(i, COVER + rise(thick, fromSpine) + 0.0002);
    uv.setX(i, (side > 0 ? 0.5 : 0) + uv.getX(i) / 2);
  }
  sheet.computeVertexNormals();
  mesh(sheet, paper, g);
}

// ---------------------------------------------------------------- the fan

const LIFT = 0.011; // how far the book rises off the desk
// The leaves that stand up, the top one of the right side first. Each: where
// it ends, as a share of the half turn from lying on the right (0) to lying
// on the left (1); `curl`, how much more than its own weight bends it toward
// the right at its free edge, in radians; `wave`, an S along it.
const FAN = [
  { to: 0.83, curl: 0.04, wave: 0.03 },
  { to: 0.72, curl: -0.06, wave: -0.05 },
  { to: 0.61, curl: 0.08, wave: 0.07 },
  { to: 0.5, curl: 0.2, wave: -0.1 },
  { to: 0.39, curl: -0.05, wave: 0.06 },
  { to: 0.28, curl: 0.05, wave: -0.04 },
  { to: 0.17, curl: 0, wave: 0.03 },
];
const START = 0.05, STAGGER = 0.07, TRAVEL = 0.48; // when leaf i sets off, and how long it travels, in t
const DROOP = 0.45; // how far a leaf lying level would hang at its free edge, in radians
const EDGE = 0.1; // no nearer than this to lying flat at its free edge, while it stands

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => x * x * (3 - 2 * x);
// to 1: off gently, a little past (about 4%), then settling
const settle = (u) => {
  const v = 0.35 * u + 0.65 * smooth(u);
  return 1 + 2.1 * (v - 1) ** 3 + 1.1 * (v - 1) ** 2;
};

// Where every leaf is at t (0…1): its angle from lying on the right, and how
// its angle changes along it: at distance d from the spine (0…1 of the page)
// it stands at angle - bend d² + wave sin(pi d). Exported for checking.
export function fan(t) {
  let ahead = Infinity;
  return FAN.map((f, i) => {
    const u = clamp((t - START - STAGGER * i) / TRAVEL);
    // never past the leaf ahead of it
    const angle = Math.max(0, Math.min(f.to * Math.PI * settle(u) * (u > 0), ahead - 0.12));
    ahead = angle;
    // in flight the free edge trails behind the spine; at rest it hangs
    // outward, the way its weight pulls it, plus its own curl
    const flying = 0.5 * Math.sin(angle);
    const hanging = clamp(DROOP * Math.cos(angle) + f.curl, angle - (Math.PI - EDGE), angle - EDGE);
    const rest = smooth(clamp((u - 0.55) / 0.45));
    return { angle, bend: flying + (hanging - flying) * rest, wave: f.wave * rest };
  });
}

// One leaf of the fan as two sheets back to back, since its sides differ:
// `top` is the side that faces up while it lies on the right and shows what
// the right page shows, so a leaf leaving the block changes nothing in the
// picture until it has moved; its back is a blank page.
function leaf({ angle, bend, wave }, top) {
  const N = 28;
  const sheet = new T.PlaneGeometry(PAGE_W, PAGE_D, N, 1);
  sheet.rotateX(-Math.PI / 2);
  const p = sheet.attributes.position, uv = sheet.attributes.uv;
  const c = Math.cos(angle);
  for (let i = 0; i < p.count; i++) {
    const d = p.getX(i) + PAGE_W / 2, s = d / PAGE_W; // from the spine
    const at = angle - bend * s * s + wave * Math.sin(Math.PI * s);
    // lies on the right block at the start, would lie on the left at the end
    const bed = rise(RIGHT, d) * Math.max(0, c) ** 2 + rise(LEFT, d) * Math.max(0, -c) ** 2;
    // the two sheets a hair apart, each on its own side
    const off = top ? 0.00015 : -0.00015;
    p.setX(i, (GUTTER + d) * Math.cos(at) - off * Math.sin(at));
    p.setY(i, COVER + bed + 0.00065 + d * Math.sin(at) + off * Math.cos(at));
    uv.setX(i, top ? 0.5 + s / 2 : 1 - s);
  }
  sheet.computeVertexNormals();
  return sheet;
}

function pen(g) {
  const p = new T.Group();
  const barrel = physical(0x15171c, 0.35), steel = physical(0xb9bcc2, 0.3, { metalness: 1 });
  const R = 0.0048, y = R;
  rod(V(0, y, 0), V(0.118, y, 0), R, barrel, p, 20);
  rod(V(0.118, y, 0), V(0.124, y, 0), R * 0.92, steel, p, 20);
  const tip = new T.ConeGeometry(R * 0.9, 0.016, 20);
  tip.rotateZ(-Math.PI / 2);
  mesh(tip, steel, p, V(0.132, y, 0));
  mesh(new RoundedBoxGeometry(0.04, 0.0012, 0.0022, 1, 0.0005), steel, p, V(0.024, y + R + 0.0004, 0));
  // on the desk in front of the book, clear of the page that turns
  p.position.set(-0.05, 0, PAGE_D / 2 + 0.03);
  p.rotation.y = 0.07;
  g.add(p);
}

// at: where its spine's middle sits on the desk, [x, z, turn about y].
// Returns its group and pose(t): 0 is the book as it lies, with no page in
// the air; toward 1 it rises and its pages fan open; at 1 it has come to rest.
export async function notebook(scene, at) {
  const g = new T.Group();
  const pages = pagesTexture(await post());
  const paper = physical(0xffffff, 0.92, { map: pages });
  const edge = physical(0xe6dfcf, 0.9);
  const cloth = physical(0x1b2434, 0.7);
  // the book itself, which rises; the pen stays on the desk
  const book = new T.Group();
  g.add(book);
  mesh(new RoundedBoxGeometry(2 * (PAGE_W + GUTTER) + 0.008, COVER, PAGE_D + 0.008, 2, 0.0015), cloth, book, V(0, COVER / 2, 0));
  half(book, -1, LEFT, paper, edge); // more pages already turned than still to come
  half(book, 1, RIGHT, paper, edge);
  pen(g);
  g.position.set(at[0], TOP, at[1]);
  g.rotation.y = at[2];
  g.userData.object = "notebook"; // for the homepage's object map
  scene.add(g);

  // every leaf's top sides in one mesh, their backs in another
  const sheets = [pages, blankTexture()].map((map) => new T.Mesh(new T.BufferGeometry(), physical(0xffffff, 0.92, { map, side: T.DoubleSide })));
  const pose = (t) => {
    const up = smooth(clamp(t / 0.35));
    book.position.y = LIFT * up;
    book.rotation.z = 0.012 * up; // a hair: its right side a little higher
    const leaves = fan(t).filter((l) => l.angle > 0);
    sheets.forEach((m, i) => {
      m.geometry.dispose();
      if (!leaves.length) return void book.remove(m);
      m.geometry = mergeGeometries(leaves.map((l) => leaf(l, i === 0)));
      m.geometry.clearGroups();
      book.add(m);
    });
  };
  return { group: g, pose };
}
