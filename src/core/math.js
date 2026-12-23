export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, u) => a + (b - a) * u;
export const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
export const mod = (a, n) => ((a % n) + n) % n;

/** Deterministic PRNG (mulberry32). */
export function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stateless hash of up to three integers to 0..1. */
export function hash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul((c | 0) + 0x165667b1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const mean = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; };
export function quantile(a, p) {
  if (!a.length) return 0;
  const b = Float32Array.from(a).sort();
  return b[Math.min(b.length - 1, Math.floor(p * b.length))];
}
/** Index of the last element whose key is <= t (or 0). */
export function locate(arr, t, key = 't') {
  let a = 0, b = arr.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (arr[m][key] <= t) a = m; else b = m - 1; }
  return a;
}
