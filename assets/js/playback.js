// The desk was path traced once, in advance, and saved at 1, 2, 4 … 4096
// samples per pixel. The homepage plays those frames back as if a render
// were running live at RATE samples a second.
//
// Between two saved frames the page crossfades: frame 2n is frame n plus n
// new, independent samples, so showing 2n at weight w over n is a weighted
// mix of n old and n new samples. Its noise equals that of a plain average of
// n / ((1 - w/2)² + (w/2)²) samples, which runs from n to 2n. That is the
// count the counter shows, so it never claims more than the picture holds.
// (Exact in linear light; the frames are tone mapped, so close, not exact.)

export const CHECKPOINTS = Array.from({ length: 13 }, (_, i) => 2 ** i);
export const RATE = 30; // samples per second
const LAST = CHECKPOINTS.at(-1);
const VERSION = 1; // bump after re-rendering the frames

export function frameUrl(n) {
  return `/assets/desk/${String(n).padStart(4, "0")}.webp?v=${VERSION}`;
}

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

export function effectiveSamples(n, w) {
  const a = w / 2;
  return n / ((1 - a) ** 2 + a ** 2);
}

// The weight at which the crossfade from n to 2n holds m samples, n ≤ m ≤ 2n.
export function weightFor(n, m) {
  const r = Math.min(1, Math.max(0.5, n / m));
  return 1 - Math.sqrt(2 * r - 1);
}

// What to show when the clock reads `samples`: frame `lo` under frame `hi`
// at weight `w`, holding `shown` samples.
export function frameAt(samples) {
  if (samples >= LAST) return { lo: LAST, hi: null, w: 0, shown: LAST };
  const m = Math.max(1, samples);
  const lo = 2 ** Math.floor(Math.log2(m));
  return { lo, hi: lo * 2, w: weightFor(lo, m), shown: m };
}

// Move the clock on by dtMs, but never more than 100 ms at a time (a tab that
// was hidden resumes where it was) and never past the last frame loaded.
export function advance(samples, dtMs, loadedUpTo) {
  const next = samples + (RATE * Math.min(dtMs, 100)) / 1000;
  return Math.min(next, loadedUpTo, LAST);
}
