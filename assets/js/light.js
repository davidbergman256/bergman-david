// The desk is path traced once per group of light sources (tools/render-desk/)
// and the homepage adds the renders up. Light is additive, so with every
// pass at full strength the sum is the scene as a single render would show
// it; turn a pass down and that light goes down, shadows, glow and haze
// with it.
//
//   lamp     the desk lamp
//   monitor  the monitor's screen
//   rest     the laptop's screen, the power strip's switch, the faint sky
//
// The passes are saved in linear light, before tone mapping, since only
// linear light adds. The scene runs from deep black to screens brighter than
// white, so each channel is stored as its logarithm: every one of the 255
// steps is the same 0.067 of a stop, about what a screen can show. Code 0
// means no light at all.
//
// After adding, the page applies the tone mapping the renders used to get
// from three.js (AgX at exposure 1), then the sRGB curve. The functions
// here and the shader source (GLSL) are written from the same constants.

export const PASSES = ["lamp", "monitor", "rest"];
const VERSION = 9; // bump after re-rendering the frames or the clips
// The picture and the clips are saved at three sizes, each 3:2 and this
// many pixels wide: for a phone, an ordinary screen and a sharp one. The
// page takes the one its screen can show (sizeFor).
export const SIZES = { s: 1440, m: 1920, l: 2880 };
export function passUrl(pass, n, size) {
  return `/assets/desk/${pass}-${String(n).padStart(4, "0")}-${size}.webp?v=${VERSION}`;
}
export const STILL_URL = `/assets/desk/still.webp?v=${VERSION}`;
// The clips (clips.js): where each sits in the picture, and a clip's
// pictures, one per pass.
export const CLIPS_URL = `/assets/desk/clips.json?v=${VERSION}`;
export const clipUrl = (name, pass, size) => `/assets/desk/clip-${name}-${pass}-${size}.webp?v=${VERSION}`;

// The size for a picture drawn `pixels` of the screen wide: the smallest
// that isn't stretched by more than a tenth, and never one wider than the
// GPU takes as one picture (`limit`, its largest texture; the clips' own
// pictures run a little wider than the picture itself, hence the margin).
export function sizeFor(pixels, limit = Infinity) {
  const fits = Object.keys(SIZES).filter((k) => SIZES[k] * 1.25 <= limit);
  return fits.find((k) => SIZES[k] * 1.1 >= pixels) ?? fits.at(-1) ?? "s";
}

// log2 of linear light at codes 0 and 255. AgX itself spans -12.47 to 4.03.
export const EV = { min: -13, max: 4.1 };
const RANGE = EV.max - EV.min;

export function encode(x) {
  if (!(x > 2 ** EV.min)) return 0;
  return Math.min(1, Math.max(1 / 255, (Math.log2(x) - EV.min) / RANGE));
}

export function decode(v) {
  return v < 0.5 / 255 ? 0 : 2 ** (EV.min + v * RANGE);
}

// --- AgX, as in three.js (tonemapping_pars_fragment). Matrices by column.

const SRGB_TO_REC2020 = [[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.088], [0.0433, 0.0113, 0.8956]];
const REC2020_TO_SRGB = [[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]];
const INSET = [
  [0.856627153315983, 0.137318972929847, 0.11189821299995],
  [0.0951212405381588, 0.761241990602591, 0.0767994186031903],
  [0.0482516061458583, 0.101439036467562, 0.811302368396859],
];
const OUTSET = [
  [1.1271005818144368, -0.1413297634984383, -0.14132976349843826],
  [-0.11060664309660323, 1.157823702216272, -0.11060664309660294],
  [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405],
];
const AGX_MIN_EV = -12.47393, AGX_MAX_EV = 4.026069;
const CONTRAST = [15.5, -40.14, 31.96, -6.868, 0.4298, 0.1191, -0.00232]; // x⁶ … x⁰

const mul = (m, [x, y, z]) => [0, 1, 2].map((i) => m[0][i] * x + m[1][i] * y + m[2][i] * z);
const contrast = (x) => CONTRAST.reduce((sum, c) => sum * x + c, 0);

// Linear sRGB in, linear display light out (still to be given the sRGB curve).
export function agx(color) {
  let c = mul(INSET, mul(SRGB_TO_REC2020, color));
  c = c.map((x) => {
    const t = (Math.log2(Math.max(x, 1e-10)) - AGX_MIN_EV) / (AGX_MAX_EV - AGX_MIN_EV);
    return contrast(Math.min(1, Math.max(0, t)));
  });
  c = mul(OUTSET, c).map((x) => Math.max(0, x) ** 2.2);
  return mul(REC2020_TO_SRGB, c).map((x) => Math.min(1, Math.max(0, x)));
}

export function srgb(x) {
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
}

// --- the same, for the homepage's fragment shader

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const mat3 = (m) => `mat3( ${m.map((col) => `vec3( ${col.map(f).join(", ")} )`).join(", ")} )`;

export const GLSL = `
vec3 decodeLight( vec3 v ) {
  return step( vec3( 0.5 / 255.0 ), v ) * exp2( ${EV.min.toFixed(4)} + v * ${RANGE.toFixed(4)} );
}
vec3 agxContrast( vec3 x ) {
  vec3 y = vec3( ${f(CONTRAST[0])} );
  ${CONTRAST.slice(1).map((c) => `y = y * x + ${f(c)};`).join("\n  ")}
  return y;
}
vec3 agx( vec3 color ) {
  color = ${mat3(INSET)} * ( ${mat3(SRGB_TO_REC2020)} * color );
  color = log2( max( color, 1e-10 ) );
  color = clamp( ( color - ( ${f(AGX_MIN_EV)} ) ) / ${f(AGX_MAX_EV - AGX_MIN_EV)}, 0.0, 1.0 );
  color = ${mat3(OUTSET)} * agxContrast( color );
  color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
  return clamp( ${mat3(REC2020_TO_SRGB)} * color, 0.0, 1.0 );
}
vec3 toSRGB( vec3 c ) {
  return mix( 12.92 * c, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), c ) );
}
`;
