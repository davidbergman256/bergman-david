// An open A5 notebook, handwritten, with a pen in front of it. What is written
// in it is the blog's latest post: its title and how it begins, read from
// the post's own file when the scene is built (so a re-render picks up a
// new post once POST points at it).
//
// Built lying flat with its spine along z: the left page toward -x, the
// right toward +x, the top of the pages toward -z (away from whoever sits at
// the desk), y up from the desk top. Then placed.

import { T, TOP, V, RoundedBoxGeometry, physical, canvasTexture, rng, mesh, rod } from "./util.js";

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
function pagesTexture({ title, paragraphs }) {
  const PW = 1024, PH = Math.round((PW * PAGE_D) / PAGE_W), LINE = 92, TOP_LINE = 250, MARGIN = 84;
  return canvasTexture(PW * 2, PH, (g) => {
    const r = rng(11);
    g.fillStyle = "#f2ecdd";
    g.fillRect(0, 0, PW * 2, PH);
    // ruled lines, and the shade of the pages curving into the spine
    g.strokeStyle = "rgba(120, 140, 170, 0.38)";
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

// A page partway through turning from the right side to the left: a (0…1)
// of the way over. Two sheets back to back, since each side shows its own
// writing: the top one what the right page shows, the under one what the
// left page shows, so the turn starts and ends on the book as it lies.
// The free edge trails behind the spine, as paper does.
function leaf(a, top) {
  const N = 24, turn = a * Math.PI;
  const sheet = new T.PlaneGeometry(PAGE_W, PAGE_D, N, 1);
  sheet.rotateX(-Math.PI / 2);
  const p = sheet.attributes.position, uv = sheet.attributes.uv;
  const c = Math.cos(turn);
  for (let i = 0; i < p.count; i++) {
    const d = p.getX(i) + PAGE_W / 2; // from the spine
    const at = turn - 0.5 * Math.sin(turn) * (d / PAGE_W) ** 2;
    // lies on the right block at the start, on the left block at the end
    const bed = rise(RIGHT, d) * Math.max(0, c) ** 2 + rise(LEFT, d) * Math.max(0, -c) ** 2;
    p.setX(i, (GUTTER + d) * Math.cos(at));
    p.setY(i, COVER + bed + d * Math.sin(at) + (top ? 0.0008 : 0.0005));
    uv.setX(i, top ? 0.5 + d / PAGE_W / 2 : (0.5 * (PAGE_W - d)) / PAGE_W);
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
// Returns its group and pose(a): a page a (0…1) of the way through turning;
// 0 is the book as it lies, with no page in the air.
export async function notebook(scene, at) {
  const g = new T.Group();
  const pages = pagesTexture(await post());
  const paper = physical(0xffffff, 0.92, { map: pages });
  const edge = physical(0xe6dfcf, 0.9);
  const cloth = physical(0x1b2434, 0.7);
  mesh(new RoundedBoxGeometry(2 * (PAGE_W + GUTTER) + 0.008, COVER, PAGE_D + 0.008, 2, 0.0015), cloth, g, V(0, COVER / 2, 0));
  half(g, -1, LEFT, paper, edge); // more pages already turned than still to come
  half(g, 1, RIGHT, paper, edge);
  pen(g);
  g.position.set(at[0], TOP, at[1]);
  g.rotation.y = at[2];
  g.userData.object = "notebook"; // for the homepage's object map
  scene.add(g);

  const sheets = [true, false].map((top) => new T.Mesh(new T.BufferGeometry(), physical(0xffffff, 0.92, { map: pages, side: T.DoubleSide })));
  const pose = (a) => {
    sheets.forEach((m, i) => {
      m.geometry.dispose();
      if (a > 0 && a < 1) {
        m.geometry = leaf(a, i === 0);
        g.add(m);
      } else g.remove(m);
    });
  };
  return { group: g, pose };
}
