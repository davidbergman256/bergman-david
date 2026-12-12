// The desk was path traced once, in advance, and saved twice: after its
// first sample per pixel, all grain, and finished, at LAST samples. The
// homepage shows the picture coming in as a render does, in REVEAL
// milliseconds: it mixes the two, less and less of the first.
//
// The two are (as good as) independent, so a mix with share `a` of the
// first frame has the noise of 1 / (a² + (1 - a)² / LAST) samples: one at
// a = 1, LAST as a nears 0. That is the count the counter shows, so it
// never claims more than the picture holds. (Exact in linear light, which
// is what the page mixes.)

export const FIRST = 1, LAST = 4096;
// The sample counts the render saves (tools/render-desk/render.js).
export const CHECKPOINTS = [FIRST, LAST];
export const REVEAL = 1000; // ms

// Monte Carlo noise falls as 1/√n, so the picture is 1 - 0.1/√n resolved:
// 90% at one sample, 99% at a hundred, 99.9% at ten thousand.
export function fidelity(n) {
  return 100 * (1 - 0.1 / Math.sqrt(Math.max(n, 1)));
}

// Truncated, never rounded up: the display must never say 100.
export function format(n) {
  const f = fidelity(n);
  const decimals = Math.min(8, 1 + Math.floor(Math.log10(Math.max(n, 1)) / 2));
  const k = 10 ** decimals;
  return (Math.floor(f * k) / k).toFixed(decimals);
}

// How many samples a mix with share `a` of the first frame holds.
export function effectiveSamples(a) {
  return 1 / (a * a + (1 - a) ** 2 / LAST);
}

// The share of the first frame in the mix that holds m samples, 1 ≤ m ≤ LAST.
export function shareFor(m) {
  const k = 1 / LAST, want = 1 / Math.min(LAST, Math.max(1, m));
  // a² (1 + k) - 2 a k + k - want = 0, the root on the noisy side
  return (k + Math.sqrt(Math.max(0, k * k - (1 + k) * (k - want)))) / (1 + k);
}

// The samples held `ms` into the reveal: each doubling takes as long as the
// last, as the eye counts them.
export function samplesAt(ms) {
  return LAST ** Math.min(1, Math.max(0, ms / REVEAL));
}
