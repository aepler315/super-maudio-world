// Pixel raster toolkit. Everything is integer pixels with hard edges: no anti-aliased canvas paths.
import { rng, hash, clamp, lerp } from '../core/math.js';
export { rng, hash, clamp, lerp };

export function canvas(w, h) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  let c; if (typeof document !== 'undefined') { c = document.createElement('canvas'); c.width = w; c.height = h; } else c = new OffscreenCanvas(w, h);
  return c;
}
/** Canvas plus toolkit: const p = px(320, 180); p.rect(...); p.c is the canvas. */
export function px(w, h) { return new Px(canvas(w, h)); }

const cache = new Map();
export function rgb(hex) { let v = cache.get(hex); if (!v) { const n = parseInt(hex.slice(1, 7), 16); v = [n >> 16, (n >> 8) & 255, n & 255]; cache.set(hex, v); } return v; }
export const hex = (r, g, b) => '#' + ((1 << 24) | (clamp(Math.round(r), 0, 255) << 16) | (clamp(Math.round(g), 0, 255) << 8) | clamp(Math.round(b), 0, 255)).toString(16).slice(1);
export function mix(a, b, u) { const p = rgb(a), q = rgb(b); return hex(lerp(p[0], q[0], u), lerp(p[1], q[1], u), lerp(p[2], q[2], u)); }
export function hsl(h, s, l) { h = ((h % 360) + 360) % 360; const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return hex(f(0) * 255, f(8) * 255, f(4) * 255); }
/** Hue-shifted ramp from dark to light. Shadows lean toward `cool`, lights toward `warm`. */
export function ramp(base, n = 5, cool = '#1a1446', warm = '#fff2c4', spread = 0.72) { return Array.from({ length: n }, (_, i) => { const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; return u < 0 ? mix(base, cool, -u * spread) : mix(base, warm, u * spread * 0.85); }); }

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Ordered dither threshold in 0..1 at a pixel. */
export const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

export class Px {
  constructor(c) { this.c = c; this.g = c.getContext('2d', { willReadFrequently: false }); this.g.imageSmoothingEnabled = false; this.w = c.width; this.h = c.height; }
  rect(x, y, w, h, col) { this.g.fillStyle = col; this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); return this; }
  dot(x, y, col) { this.g.fillStyle = col; this.g.fillRect(Math.round(x), Math.round(y), 1, 1); return this; }
  erase(x, y, w = 1, h = 1) { this.g.clearRect(Math.round(x), Math.round(y), w, h); return this; }
  /** Horizontal banded gradient with dithered joins. ramp[0] is the top. */
  bands(x, y, w, h, cols, dither = 1) {
    const n = cols.length - 1, x0 = Math.round(x), y0 = Math.round(y);
    for (let j = 0; j < h; j++) { const v = (j / Math.max(1, h - 1)) * n, i = Math.min(n - 1, Math.floor(v)), f = v - i; this.rect(x0, y0 + j, w, 1, cols[i]); if (dither) { const e = clamp((f - 0.5) * 2.2 + 0.5); this.g.fillStyle = cols[i + 1]; if (e >= 1) this.g.fillRect(x0, y0 + j, w, 1); else if (e > 0) for (let q = 0; q < 4; q++) if (bayer(q, y0 + j) < e) for (let k = q; k < w; k += 4) this.g.fillRect(x0 + k, y0 + j, 1, 1); } }
    return this;
  }
  line(x0, y0, x1, y1, col, t = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1); const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, o = t >> 1; let e = dx + dy; this.g.fillStyle = col;
    for (;;) { this.g.fillRect(x0 - o, y0 - o, t, t); if (x0 === x1 && y0 === y1) break; const q = 2 * e; if (q >= dy) { e += dy; x0 += sx; } if (q <= dx) { e += dx; y0 += sy; } } return this;
  }
  /** Tapered limb between two points, round ends. */
  limb(x0, y0, r0, x1, y1, r1, col) { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5)); for (let i = 0; i <= n; i++) { const u = i / n; this.disc(lerp(x0, x1, u), lerp(y0, y1, u), lerp(r0, r1, u), col); } return this; }
  curve(pts, col, t = 1) { for (let i = 1; i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], col, t); return this; }
  disc(x, y, r, col) { return this.oval(x, y, r, r, col); }
  oval(x, y, rx, ry, col) { this.g.fillStyle = col; const a = Math.ceil(y - ry), b = Math.floor(y + ry); for (let j = a; j <= b; j++) { const k = (j - y) / (ry + 0.35), w = rx * Math.sqrt(Math.max(0, 1 - k * k)), l = Math.round(x - w), r = Math.round(x + w); this.g.fillRect(l, j, Math.max(1, r - l + 1), 1); } return this; }
  ring(x, y, r, col, t = 1) { const n = Math.max(12, Math.ceil(r * 7)); this.g.fillStyle = col; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), t, t); } return this; }
  /** Filled polygon, scanline, hard edges. pts = [[x,y],...] */
  poly(pts, col) {
    let a = 1e9, b = -1e9; for (const p of pts) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); } this.g.fillStyle = col;
    for (let y = Math.max(0, Math.floor(a)); y <= Math.min(this.h - 1, Math.ceil(b)); y++) { const xs = [], yy = y + 0.5; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; if (p[1] <= yy !== q[1] <= yy) xs.push(p[0] + ((yy - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); } xs.sort((m, n) => m - n); for (let i = 0; i + 1 < xs.length; i += 2) { const l = Math.round(xs[i]), r = Math.round(xs[i + 1]); if (r > l) this.g.fillRect(l, y, r - l, 1); } } return this;
  }
  draw(src, x, y, flip = false) { const c = src.c || src; if (!flip) this.g.drawImage(c, Math.round(x), Math.round(y)); else { this.g.save(); this.g.translate(Math.round(x) + c.width, Math.round(y)); this.g.scale(-1, 1); this.g.drawImage(c, 0, 0); this.g.restore(); } return this; }
  /** Per-pixel pass: fn(x, y, r, g, b, a) returns null (keep) or [r,g,b,a]. */
  map(fn) { const im = this.g.getImageData(0, 0, this.w, this.h), d = im.data; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const i = (y * this.w + x) * 4, o = fn(x, y, d[i], d[i + 1], d[i + 2], d[i + 3]); if (o) { d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[3]; } } this.g.putImageData(im, 0, 0); return this; }
  /** One-pixel outline around everything drawn so far. */
  outline(col, diagonal = false) { const im = this.g.getImageData(0, 0, this.w, this.h), d = im.data, w = this.w, h = this.h, a = new Uint8Array(w * h), c = rgb(col); for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3] > 40 ? 1 : 0; const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && a[y * w + x]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!a[y * w + x] && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) || (diagonal && (at(x - 1, y - 1) || at(x + 1, y - 1) || at(x - 1, y + 1) || at(x + 1, y + 1))))) { const i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } this.g.putImageData(im, 0, 0); return this; }
}
/** Periodic value noise: seamless when x wraps at `period`. */
export function noise1(seed, period) { const n = Math.max(1, Math.round(period)); return x => { const i = Math.floor(x), f = x - i, a = hash(((i % n) + n) % n, seed), b = hash((((i + 1) % n) + n) % n, seed), u = f * f * (3 - 2 * f); return lerp(a, b, u) * 2 - 1; }; }
