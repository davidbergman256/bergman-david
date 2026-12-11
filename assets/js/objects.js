// What the pointer is over. The object map (tools/render-desk/objects.html)
// is the scene from the homepage's camera with each thing you can touch
// drawn in one flat grey and everything else black; object i of OBJECTS is
// grey (i + 1) × GREY_STEP.

export const OBJECTS = ["monitor", "lamp", "speakers", "violin", "chips", "notebook", "laptop"];
export const GREY_STEP = 32;
export const OBJECTS_URL = "/assets/desk/objects.png?v=5";

// The object at (u, v) of the picture (0…1, from the top left), or the
// nearest one within `radius` pixels of the map: the things on the desk are
// small, and a near miss should count. `data` is the map's RGBA bytes.
export function lookup(data, w, h, u, v, radius = 6) {
  if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return null;
  const x0 = Math.floor(u * w), y0 = Math.floor(v * h);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : Math.round(data[(y * w + x) * 4] / GREY_STEP));
  let id = at(x0, y0);
  if (!id) {
    let nearest = radius * radius + 1;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const d = dx * dx + dy * dy;
        if (d >= nearest) continue;
        const here = at(x0 + dx, y0 + dy);
        if (here) [id, nearest] = [here, d];
      }
    }
  }
  return OBJECTS[id - 1] ?? null;
}

// Loads the map; resolves to (u, v) => object name or null.
export async function loadObjects(url = OBJECTS_URL) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const { data, width, height } = g.getImageData(0, 0, canvas.width, canvas.height);
  return (u, v) => lookup(data, width, height, u, v);
}
