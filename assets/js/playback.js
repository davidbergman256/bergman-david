// The desk was path traced once, in advance, and saved twice: after its
// first sample per pixel, all grain, and finished, at LAST samples. The
// homepage shows the picture coming in as a render does, in REVEAL
// milliseconds: it mixes the two, less and less of the first.
//
// The two are (as good as) independent, so a mix with share `a` of the
// first frame has the noise of 1 / (a² + (1 - a)² / LAST) samples: one at
// a = 1, LAST as a nears 0. We use this count to mix the two frames in
// linear light and drive the counter during the reveal.

export const FIRST = 1, LAST = 4096;
// The sample counts the render saves (tools/render-desk/render.js).
export const CHECKPOINTS = [FIRST, LAST];
export const REVEAL = 1800; // ms

// Monte Carlo noise falls as 1/√n, so the picture is 1 - 0.1/√n resolved:
// 90% at one sample, 99% at a hundred, 99.9% at ten thousand.
export function fidelity(n) {
  return 100 * (1 - 0.1 / Math.sqrt(Math.max(n, 1)));
}

// Only the finished picture gets 100%. Keep the extra nines as it clears.
export function format(n) {
  if (n >= LAST) return "100";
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

// Ease into the doublings so the grain survives the initial fade from black.
export function samplesAt(ms) {
  const t = Math.min(1, Math.max(0, ms / REVEAL));
  return LAST ** (t ** 1.5);
}
