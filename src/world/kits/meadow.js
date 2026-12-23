// The Billow Fields: round quilted hills, record-sailed windmills, grazing cloud herds. Late in the song the hills turn over.
import { px, rgb, hash, clamp, lerp, mix, hsl, noise1, bayer } from '../../art/px.js';

const TAU = Math.PI * 2, { sin, cos, abs, sqrt, floor, min, max, round, hypot, PI } = Math;
const mod = (a, n) => ((a % n) + n) % n, frac = x => x - floor(x);
/* ---------------------------------------------------------------- raster core: 32-bit buffer addressed in world coordinates */
const cc = new Map();
const u32 = h => { if (typeof h === 'number') return h; let v = cc.get(h); if (!v) { const c = rgb(h); v = ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0; cc.set(h, v); } return v; };
const U = R => R.map(u32);
const mix32 = (a, b, u) => { const r = a & 255, g = (a >> 8) & 255, l = (a >> 16) & 255; return ((255 << 24) | ((l + (((b >> 16) & 255) - l) * u) << 16) | ((g + (((b >> 8) & 255) - g) * u) << 8) | (r + ((b & 255) - r) * u)) >>> 0; };
class Buf {
  constructor(w, h, ox = 0, oy = 0, wrap = false) { this.w = w; this.h = h; this.ox = ox; this.oy = oy; this.wrap = wrap; this.d = new Uint32Array(w * h); this.over = false; }
  set(x, y, c) { x = round(x) + this.ox; y = round(y) + this.oy; if (y < 0 || y >= this.h) return; if (x < 0 || x >= this.w) { if (!this.wrap) return; x = mod(x, this.w); } const i = y * this.w + x; if (!this.over || this.d[i]) this.d[i] = c; }
  get(x, y) { x += this.ox; y += this.oy; if (y < 0 || y >= this.h) return 0; if (x < 0 || x >= this.w) { if (!this.wrap) return 0; x = mod(x, this.w); } return this.d[y * this.w + x]; }
  /** Per-pixel painter over a world rectangle; f returns a 32-bit colour or 0 for nothing. */
  each(x0, y0, x1, y1, f) {
    x0 = floor(x0); x1 = floor(x1) + 1; y0 = max(floor(y0), -this.oy); y1 = min(floor(y1) + 1, this.h - this.oy); if (!this.wrap) { x0 = max(x0, -this.ox); x1 = min(x1, this.w - this.ox); }
    const { d, w, ox, oy, over, wrap } = this;
    for (let y = y0; y < y1; y++) { const r = (y + oy) * w; for (let x = x0; x < x1; x++) { const i = r + (wrap ? mod(x + ox, w) : x + ox); if (over && !d[i]) continue; const c = f(x, y); if (c) d[i] = c; } } return this;
  }
  rect(x, y, w, h, c) { x = round(x); y = round(y); return this.each(x, y, x + round(w) - 1, y + round(h) - 1, () => c); }
  line(x0, y0, x1, y1, c, t = 1) { const n = max(1, Math.ceil(max(abs(x1 - x0), abs(y1 - y0)))), o = t >> 1; for (let i = 0; i <= n; i++) { const x = round(lerp(x0, x1, i / n)) - o, y = round(lerp(y0, y1, i / n)) - o; if (t === 1) this.set(x, y, c); else for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) this.set(x + a, y + b, c); } return this; }
  path(p, c, t = 1) { for (let i = 1; i < p.length; i++) this.line(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], c, t); return this; }
  poly(p, c) { const f = typeof c === 'function' ? c : () => c, xs = p.map(q => q[0]), ys = p.map(q => q[1]); return this.each(min(...xs), min(...ys), max(...xs), max(...ys), (x, y) => { let s = false; const Y = y + .5, X = x + .5; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if (a[1] > Y !== b[1] > Y && X < ((b[0] - a[0]) * (Y - a[1])) / (b[1] - a[1]) + a[0]) s = !s; } return s ? f(x, y) : 0; }); }
  oval(x, y, rx, ry, c) { return this.each(x - rx - 1, y - ry - 1, x + rx + 1, y + ry + 1, (i, j) => { const a = (i - x) / (rx + .3), b = (j - y) / (ry + .3); return a * a + b * b <= 1 ? c : 0; }); }
  outline(c) { const { d, w, h } = this, o = d.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!o[i] && ((x && o[i - 1]) || (x < w - 1 && o[i + 1]) || (y && o[i - w]) || (y < h - 1 && o[i + w]))) d[i] = c; } return this; }
  px() { const p = px(this.w, this.h); p.g.putImageData(new ImageData(new Uint8ClampedArray(this.d.buffer), this.w, this.h), 0, 0); return p; }
}
const tn = (R, t) => R[t <= 0 ? 0 : t >= 1 ? R.length - 1 : (t * R.length) | 0];
// Leaf-cluster texture: overlapping scallops, each lit at its upper right. 64x64, tileable, about -0.5..0.5.
const LEAF = (() => { const t = new Float32Array(4096); for (let r = 0; r < 17; r++) for (let k = 0; k < 8; k++) { const q = r % 16, cx = k * 8 + (q & 1) * 4 + floor(hash(k, q, 3) * 3), cy = r * 4 + floor(hash(k, q, 4) * 2), rx = 4 + hash(k, q, 5) * 2, v = (hash(k, q, 6) - .5) * .5; for (let y = -4; y <= 4; y++) for (let x = -7; x <= 7; x++) { const a = x / rx, b = y / 4; if (a * a + b * b < 1) t[mod(cy + y, 64) * 64 + mod(cx + x, 64)] = clamp(a * .3 - b * .5 + v, -.6, .6); } } return t; })();
const leaf = (x, y) => LEAF[(y & 63) * 64 + (x & 63)];
/** Solid ellipsoid lit from the upper right, flat tones with shaped clusters. */
function ball(b, x, y, rx, ry, R, o = {}) {
  const { bias = 0, tex = 0, k = .56, cut = 1e9 } = o;
  return b.each(x - rx, y - ry, x + rx, min(cut, y + ry), (i, j) => { const nx = (i - x) / (rx + .2), ny = (j - y) / (ry + .2), e = nx * nx + ny * ny; if (e > 1) return 0; const l = .52 * nx - .62 * ny + .5 * sqrt(1 - e); return tn(R, .38 + k * l + bias + (tex ? leaf(i, j) * tex : 0)); });
}
/** Swept round limb along f(u)->[x,y] with radius r(u). */
function tube(b, f, r, R, o = {}) {
  const { bias = 0, tex = 0, ribs = 0 } = o; let L = 0, p = f(0); for (let i = 1; i <= 20; i++) { const q = f(i / 20); L += hypot(q[0] - p[0], q[1] - p[1]); p = q; } const n = Math.ceil(L * 1.7);
  for (let i = 0; i <= n; i++) { const u = i / n, a = f(max(0, u - .01)), c = f(min(1, u + .01)), q = f(u), m = hypot(c[0] - a[0], c[1] - a[1]) || 1, tx = (c[0] - a[0]) / m, ty = (c[1] - a[1]) / m, rr = r(u); for (let s = -rr; s <= rr; s += .6) { const v = s / (rr + .01), nx = -ty * v, ny = tx * v, z = sqrt(max(0, 1 - v * v)), X = q[0] - ty * s, Y = q[1] + tx * s; b.set(X, Y, tn(R, .38 + .56 * (.52 * nx - .62 * ny + .5 * z) + bias + (ribs && frac(u * ribs) < .2 ? -.16 : 0) + (tex ? leaf(round(X), round(Y)) * tex : 0))); } }
}
const bez = (a, b, c, d) => u => { const v = 1 - u; return [v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0], v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1]]; };
/** Union of balls with depth: clouds, crowns, hair. g blends form light with the whole mass's height. */
function blobs(b, L, R, o = {}) {
  const { g = .5, cut = 1e9, tex = 0, bias = 0 } = o; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of L) { x0 = min(x0, q[0] - q[2]); x1 = max(x1, q[0] + q[2]); y0 = min(y0, q[1] - q[2]); y1 = max(y1, q[1] + q[2]); } x0 = floor(x0); y0 = floor(y0); y1 = min(y1, cut);
  const w = floor(x1 - x0) + 2, h = floor(y1 - y0) + 2, z = new Float32Array(w * h).fill(-1e9), t = new Float32Array(w * h);
  for (const [X, Y, r, dz = 0] of L) for (let y = max(0, floor(Y - r - y0)); y <= min(h - 1, Y + r - y0); y++) for (let x = max(0, floor(X - r - x0)); x <= min(w - 1, X + r - x0); x++) { const nx = (x + x0 - X) / r, ny = (y + y0 - Y) / r, e = nx * nx + ny * ny; if (e > 1) continue; const nz = sqrt(1 - e), Z = nz * r + dz, i = y * w + x; if (Z > z[i]) { z[i] = Z; t[i] = .52 * nx - .62 * ny + .5 * nz; } }
  return b.each(x0, y0, x0 + w - 1, y0 + h - 1, (x, y) => { const i = (y - y0) * w + x - x0; return z[i] < -1e8 || y > cut ? 0 : tn(R, .38 + .56 * lerp(t[i], 1.05 - 1.5 * (y - y0) / h + .35 * ((x - x0) / w - .5), g) + bias + (tex ? leaf(x, y) * tex : 0)); });
}
const norm = a => { const m = hypot(...a); return a.map(v => v / m); };
/** A billow: ellipsoid hill, planted in rows that wrap its form. A = row axis, k = rows per radian, alt = a second field. */
function hill(b, o) {
  const { x, top, rx, ry, R, k = 0, amp = .12, tex = .1, alt, bias = 0 } = o, A = norm(o.A || [.5, -.8, .4]), B = alt && norm(alt.A);
  return b.each(x - rx, top, x + rx, b.h - b.oy, (i, j) => {
    const nx = (i - x) / rx, ny = min(0, (j - top) / ry - 1), e = nx * nx + ny * ny; if (e > 1) return 0; const z = sqrt(1 - e), edge = 1 - e; let S = R, K = k, am = amp, l = .56 * nx - .6 * ny + .42 * z - max(0, (j - top) / ry - .8) * .28;
    if (alt) { const q = nx * B[0] + ny * B[1] + z * B[2] - alt.t; if (q > 0) { S = alt.R; K = alt.k; am = alt.amp ?? amp; } if (abs(q) < .014) l -= .3; }
    let s = 0; if (K) { const f = frac(Math.asin(clamp(nx * A[0] + ny * A[1] + z * A[2], -1, 1)) * K); s = f < .42 ? -am : f > .8 ? am * .7 : 0; }
    if (nx > -.35 && edge < 3 / ry + .012) s = .2;
    return tn(S, .3 + .58 * l + bias + s + leaf(i, j) * tex);
  });
}
/** Discrete dithered mist from y0 to y1 (world). */
const mist = (b, y0, y1, c, m = 1) => b.each(-b.ox, y0, b.w - b.ox - 1, b.h - b.oy, (x, y) => { const v = b.get(x, y); if (!v) return 0; const u = clamp((y - y0) / (y1 - y0)) * 6; return mix32(v, c, min(1, floor(u + bayer(x, y) * .9) / 6) * m); });
/* ---------------------------------------------------------------- palette */
const BASE = {
  grass: ['#124a5a', '#1b6b60', '#2c8f58', '#58b54a', '#97d44c', '#d6ef6c', '#fbffbe'], coral: ['#5f2152', '#a03355', '#db5351', '#ff8063', '#ffb38c', '#ffe2c2'], wheat: ['#7d4650', '#b87245', '#e2a243', '#f8cb5a', '#ffe795', '#fffbd6'],
  cream: ['#5e9fb8', '#8fc3c9', '#bfdfd4', '#e8eed8', '#fff9e6', '#ffffff'], soil: ['#33204f', '#58305c', '#86455f', '#b4625f', '#d98a68', '#f2b985'], skin: ['#7c3f66', '#b35d68', '#de876c', '#f6ae83', '#ffd3a5', '#fff1cf'],
  vinyl: ['#1a1838', '#26264e', '#363c6b', '#52628f', '#86a2bd', '#d3ecea'], wood: ['#4a2748', '#7a3f4d', '#ad6250', '#d98f5d', '#f5c17c', '#ffe9b0'],
};
const spin = (h, d, s = 1) => { const [r, g, b] = rgb(h).map(v => v / 255), M = max(r, g, b), m = min(r, g, b), l = (M + m) / 2, c = M - m; if (c < .02) return h; const S = c / (1 - abs(2 * l - 1) + 1e-6), H = M === r ? ((g - b) / c) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4; return hsl(H * 60 + d, clamp(S * s), l); };
const themes = new Map();
/** Stage theme: ramps with aerial perspective, and the colour of the day. */
function theme(P, s) {
  const key = P.sky.join() + s; let T = themes.get(key); if (T) return T; const fog = s === 2 ? mix(P.fog, '#ffd9b4', .86) : s === 1 ? mix(P.fog, '#fff0cc', .35) : P.fog, air = s === 2 ? '#a889b8' : '#79c9cf';
  const sky = s === 2 ? ['#1d5f9b', '#2f93b4', '#76c3bd', '#f0d9a4', '#ffb887', '#ff9a7d'].map((c, i) => mix(c, P.sky[i], .16)) : s === 1 ? P.sky.map((c, i) => mix(c, ['#1f86b8', '#4cbccb', '#93dccf', '#d8efcf', '#fff0c0', '#ffe0a8'][i], .6)) : P.sky;
  T = { fog, sky, S: s, ink: u32(P.ink), far: (R, w, u = w * (s === 2 ? 1 : .86)) => U(R.map((c, i) => mix(mix(c, air, u * .75), fog, u * (.35 + .5 * i / R.length)))) }; for (const k in BASE) T[k] = U(P.R[k]);
  T.cloudH = s === 2 ? ['#a58ac0', '#d3a3bd', '#f7c2b1', '#ffe0bf', '#fff5dc', '#ffffff'] : s === 1 ? ['#7fb3c9', '#a9d0d2', '#d2e6d6', '#f3f0d8', '#fffbea', '#ffffff'] : P.R.cream; T.cloud = U(T.cloudH); themes.set(key, T); return T;
}
/* ---------------------------------------------------------------- subjects */
function cumulus(b, x, y, w, h, R, sd, o = {}) {
  const L = [], n = max(4, round(w / (h * .24))), sk = o.skew ?? .15;
  for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, e = sqrt(max(0, 1 - ((u - sk) / (u > sk ? 1 - sk : 1 + sk)) ** 2)) ** 1.3 * (.62 + .38 * hash(i, sd, 1)), r = h * (.13 + .13 * hash(i, sd, 2)) * (.55 + .6 * e); L.push([x + u * w / 2, y - r * .5, r, r * .8]); for (let q = r; q < h * e - r; q += r * 1.05) L.push([x + u * w / 2 + (hash(i, q | 0, sd) - .5) * r, y - q - r * .4, r * (1.12 - .25 * q / h), -q * .25]); }
  blobs(b, L, R, { g: o.g ?? .52, cut: y + (o.sag ?? 2), bias: o.bias || 0 });
}
/** Cloud grazer. d = facing, s = scale, head down when graze. */
function beast(b, x, y, s, R, d, sd, stage, graze = 1, ink = R[0]) {
  if (stage) for (const q of [-.62, -.34, .3, .6]) { const lx = x + q * 30 * s, ll = (10 + 3 * hash(sd, q * 9 | 0)) * s; tube(b, u => [lx + sin(u * 2 + q * 5) * 2 * s, y - 5 * s + u * ll], u => (2.6 - 1.4 * u) * s, R, { bias: -.22 }); }
  const L = []; for (let i = 0; i < 9; i++) { const u = i / 8 * 2 - 1, e = sqrt(1 - u * u * .8); L.push([x + u * 25 * s, y - (9 + 5 * hash(i, sd)) * s, (9 + 4 * e) * s, 4], [x + u * 20 * s, y - (17 + 11 * e * (.7 + .4 * hash(i, sd, 2))) * s, (6 + 5 * e) * s, 0]); } blobs(b, L, R, { g: .45, cut: y + 3 * s });
  const hx = x + d * 37 * s, hy = y - (graze ? 6 : 25) * s; tube(b, bez([x + d * 22 * s, y - 20 * s], [x + d * 30 * s, y - (graze ? 24 : 26) * s], [x + d * 35 * s, y - (graze ? 18 : 26) * s], [hx, hy]), u => (7 - 1.5 * u) * s, R); ball(b, hx + d * 2 * s, hy, 8 * s, 6 * s, R, { bias: .06 }); ball(b, hx - d * 4 * s, hy - 5 * s, 3 * s, 4 * s, R, { bias: -.12 });
  if (stage > 1 && s > .5) { b.path([[hx, hy - 1], [hx + 2 * s, hy + s], [hx + 4 * s, hy - 1]], ink, s > 1 ? 2 : 1); b.oval(hx + d * s, hy + 4 * s, 2 * s, 1, R[1]); }
}
function record(b, x, y, r, V, lab, a = .6) {
  b.each(x - r, y - r, x + r, y + r, (i, j) => { const nx = i - x, ny = j - y, q = hypot(nx, ny); if (q > r + .3) return 0; if (q < r * .1) return V[5]; if (q < r * .34) return q > r * .27 ? lab[1] : lab[nx - ny > r * .12 ? 3 : 2]; const g = abs(cos(Math.atan2(ny, nx) - a)), sp = g > .965 ? 3 : g > .88 ? 2 : g > .72 ? 1 : 0, gr = r > 14 && (q | 0) % (r > 40 ? 6 : 4) === 0; return V[clamp(sp + (q > r - 1.2 ? (nx - ny > 0 ? 3 : 1) : gr ? 1 : 0), 0, 5)]; });
}
/** One lattice sail from radius r0 to r1 at angle a. */
function sail(b, x, y, r0, r1, wd, a, W, C) {
  const c = cos(a), s = sin(a), pt = (r, q) => [x + c * r - s * q, y + s * r + c * q];
  b.poly([pt(r0, 0), pt(r1, 0), pt(r1, wd), pt(r0 + wd * .4, wd)], (i, j) => { const X = i + .5 - x, Y = j + .5 - y, r = X * c + Y * s, q = -X * s + Y * c; return tn(C, (frac((r - r0) / max(8, wd)) < .5 ? .62 : .82) + (s < -.2 || c > .4 ? .1 : -.1) - (q < 1.5 ? .3 : 0)); });
  if (wd > 7) { b.path([pt(r0, wd), pt(r1, wd), pt(r1, 0)], W[1]); for (let r = r0 + wd; r < r1; r += max(5, wd * .7)) b.line(...pt(r, 0), ...pt(r, wd), W[2]); } b.line(...pt(r0 * .4, 0), ...pt(r1 + 1, 0), W[wd > 7 ? 3 : 1], wd > 11 ? 2 : 1);
}
function mill(b, x, y, s, c, a = .4) {
  const { body, roof, V, W } = c, h = 62 * s, w0 = 14 * s, w1 = 8 * s; b.each(x - w0, y - h, x + w0, y + 3, (i, j) => { const u = (y - j) / h, w = lerp(w0, w1, clamp(u) ** .8), q = (i - x) / w; if (abs(q) > 1) return 0; return tn(body, .52 + .34 * q - .2 * q * q - (frac(u * 5 + .1) < .1 ? .12 : 0) - (u > .93 ? .3 : 0)); });
  ball(b, x, y - h, w1 * 1.35, w1 * 1.35, roof, { cut: y - h + 1 }); if (s > .6) { b.rect(x - 2 * s, y - 12 * s, 5 * s, 12 * s, roof[0]); b.rect(x + s, y - 32 * s, 3 * s, 4 * s, c.lit || roof[1]); }
  const hx = x - s, hy = y - h - 1; for (let k = 0; k < 4; k++) sail(b, hx, hy, 14 * s, 38 * s, 8 * s, a + k * PI / 2, W, c.C || body); record(b, hx, hy, 15 * s, V, roof, a * .5 + .8);
}
function tree(b, x, y, r, R, W) { b.oval(x - r * .8, y + 1, r * 1.1, max(1, r * .22), R[1]); b.rect(x - max(0, r * .12), y - r, max(1, r * .25), r, W || R[0]); ball(b, x, y - r * 1.7, r, r * 1.08, R, { tex: r > 6 ? .34 : .12, bias: -.02 }); }
function house(b, x, y, s, wall, roof, lit) {
  b.each(x - 9 * s, y - 13 * s, x + 9 * s, y, (i, j) => tn(wall, .5 + (i > x + 3 * s ? .35 : 0) - (j < y - 11 * s ? .25 : 0))); b.rect(x - 6 * s, y - 28 * s, 3 * s, 7 * s, wall[2]);
  b.poly([[x - 12 * s, y - 11 * s], [x - 7 * s, y - 23 * s], [x + 8 * s, y - 23 * s], [x + 12 * s, y - 11 * s]], (i, j) => tn(roof, (i > x + 5 * s ? .82 : .55) - (frac((j - y) / 4) < .3 ? .16 : 0))); b.rect(x - 6 * s, y - 8 * s, 4 * s, 8 * s, roof[0]); b.rect(x + s, y - 8 * s, 3 * s, 4 * s, lit);
}
/** Dandelion clock: layered seed tufts over a hazy globe. lost = share already blown away toward the right. */
function clock(b, x, y, r, R, o = {}) {
  const { lost = 0, n = round(18 + r * 2.4), m = max(1.6, r * .17), solid = r > 8 } = o, gone = (a, q) => lost && hypot(a - 1, q + .75) < .38 + lost * 1.25 + .08 * sin(Math.atan2(q + .75, a - 1) * 9); b.each(x - r, y - r, x + r, y + r, (i, j) => { const a = (i - x) / r, q = (j - y) / r, e = a * a + q * q; if (e > (solid ? .74 : .9) || gone(a, q)) return 0; return solid || bayer(i, j) < 1.15 - e * .75 ? tn(R, (solid === 2 ? .5 : .3) + (solid === 2 ? .3 : .36) * (.5 * a - .6 * q + .5 * sqrt(1 - e))) : 0; });
  const T = []; for (let i = 0; i < n; i++) { const z = 1 - 2 * (i + .5) / n, q = sqrt(1 - z * z), t = i * 2.39996; T.push([cos(t) * q, sin(t) * q, z]); } T.sort((p, q) => p[2] - q[2]); const mm = m < 1 ? m * r : m;
  let i = 0; for (const [a, q, z] of T) { i++; if (z < (solid === 2 ? -.1 : -.35) || gone(a, q)) continue; const X = x + a * r * .9, Y = y + q * r * .9, c = R[z < .1 ? 3 : a - q > 0 ? 5 : 4]; if (solid === 2) { if (z < .12) b.line(x + a * r * .7, y + q * r * .7, X, Y, c); for (let k = 0; k < 8; k++) { const g = k * PI / 4 + i, w = mm * (k & 1 ? .6 : 1); b.line(X, Y, X + cos(g) * w, Y + sin(g) * w, a - q > .1 ? R[5] : R[k & 1 ? 3 : 4]); } b.rect(X - 1, Y - 1, 2, 2, R[1]); continue; } if (z < .75) b.line(x + a * r * .2, y + q * r * .2, X, Y, R[z < .15 ? 2 : 3]); const A = Math.atan2(q, a); for (let k = -2; k <= 2; k++) { const g = A + k * .62; b.line(X, Y, X + cos(g) * mm, Y + sin(g) * mm, c); } }
  ball(b, x, y, max(1.5, r * .2), max(1.5, r * .2), o.core || R, { bias: -.2 });
}
/** Floating seed; s = canopy radius. */
function seed(b, x, y, s, c, c2, len = 2.2) { b.line(x, y, x - s * .15, y + s * len, c2); const n = s < 5 ? 2 : s < 12 ? 4 : 8; for (let k = -n; k <= n; k++) { const a = -PI / 2 + k / n * 1.35, X = x + cos(a) * s, Y = y + sin(a) * s * .8; b.line(x, y, X, Y, k > 0 ? c : c2); if (s > 7) { b.line(X - 2, Y, X + 2, Y, c); b.set(X, Y - 1, c); } } b.rect(x - s * .15 - 1, y + s * len, 2, max(2, s * .3), c2); }
/** The face under the hill. Centre x,y; s = half width. */
function visage(b, x, y, s, K, G, o = {}) {
  const D = K[0], t = s > 60 ? 2 : 1, arc = (cx, cy, w, h, c, tt = t) => { const p = []; for (let i = 0; i <= 12; i++) { const u = i / 12 * 2 - 1; p.push([cx + u * w, cy + h * (1 - u * u)]); } b.path(p, c, tt); };
  for (const d of [-1, 1]) { ball(b, x + d * s * .97, y + s * .12, s * .17, s * .24, K, { bias: d < 0 ? -.15 : .02 }); ball(b, x + d * s * .97, y + s * .13, s * .08, s * .13, K, { bias: -.28 }); } ball(b, x, y, s, s * (o.tall || 1), K, { k: .5, bias: .04 });
  y -= s * (o.up || 0); // features
  for (const d of [-1, 1]) {
    const ex = x + d * s * .4, ey = y + s * .08; b.oval(ex + d * s * .12, ey + s * .36, s * .2, s * .13, K[2]); b.oval(ex + d * s * .14, ey + s * .33, s * .13, s * .07, K[3]); b.oval(ex, ey + 1, s * .215, s * .175, K[1]);
    if (o.open) { b.oval(ex, ey, s * .18, s * .15, o.white); b.oval(ex + s * .05, ey, s * .115, s * .135, G[1]); b.oval(ex + s * .05, ey + s * .03, s * .08, s * .08, G[3]); b.oval(ex + s * .055, ey, s * .06, s * .085, D); b.oval(ex + s * .09, ey - s * .03, max(1, s * .03), max(1, s * .035), o.white); ball(b, ex, ey - s * .02, s * .21, s * .19, K, { cut: ey - s * .1, bias: .06 }); arc(ex, ey - s * .08, s * .19, -s * .035, D); }
    else { ball(b, ex, ey - 1, s * .2, s * .16, K, { bias: .1 }); arc(ex, ey + s * .03, s * .2, s * .1, D); if (s > 40) for (const q of [-.8, 0, .8]) b.line(ex + q * s * .18, ey + s * (.13 - .07 * abs(q)), ex + q * s * .24, ey + s * (.19 - .05 * abs(q)), D); }
    const br = []; for (let i = -2; i <= 2; i++) br.push([ex + i * s * .085, ey - s * (.3 - .025 * i * i) - (o.open ? s * .05 : 0), s * .085]); blobs(b, br, G, { tex: .3, g: .2 });
  }
  if (o.blow) { b.oval(x + s * .16, y + s * .58, s * .12, s * .13, K[1]); b.oval(x + s * .17, y + s * .59, s * .065, s * .075, D); } else { arc(x + s * .03, y + s * .49, s * .3, s * .12, D); b.line(x + s * .33, y + s * .49, x + s * .38, y + s * .44, D, t); b.line(x - s * .27, y + s * .49, x - s * .31, y + s * .45, D, t); b.oval(x + s * .03, y + s * .7, s * .12, s * .035, K[3]); }
  b.oval(x - s * .05, y + s * .33, s * .17, s * .15, K[2]); ball(b, x, y + s * .24, s * .165, s * .2, K, { bias: .08, k: .6 }); b.oval(x + s * .06, y + s * .13, max(1, s * .035), max(1, s * .05), K[5]);
}
const fing = (b, x, y, l, r, K, a) => { tube(b, u => [x + sin(a) * l * u, y - cos(a) * l * u], u => r * (1 - .12 * u), K); ball(b, x + sin(a) * l, y - cos(a) * l, r * .92, r * .92, K, { bias: .05 }); ball(b, x + sin(a) * l * 1.06, y - cos(a) * l * 1.06, r * .5, r * .42, K, { bias: .22 }); };
/* ---------------------------------------------------------------- backdrop */
function sky(P, s, sd) {
  const T = theme(P, s), b = new Buf(960, 540), C = U(T.sky.flatMap((c, i) => i < 5 ? [c, mix(c, T.sky[i + 1], .5)] : [c])), GL = u32(s === 2 ? '#ffe2a6' : '#f4ffe6'), n = 10, X = s === 2 ? 700 : 742, Y = s === 2 ? 128 : 112;
  b.each(0, 0, 959, 539, (x, y) => { const v = clamp(y / 400, 0, .9999) * n, i = v | 0, f = v - i, d = hypot(x - X, (y - Y) * 1.1), g = clamp(1 - d / 330) * 1.6, q = floor(g * 5 + bayer(x, y) * .3) / 5, c = f > .5 + (bayer(x, y) - .5) * .34 ? C[i + 1] : C[i]; return q > 0 ? mix32(c, GL, q * .3) : c; });
  const H = U(T.sky.map(c => mix(c, '#fffdf0', .38))); // high mackerel ribbons, sparse
  for (const [cx, cy, L, a] of [[250, 58, 210, 7], [430, 96, 130, 5], [860, 40, 90, 4], [80, 118, 90, 4]]) b.each(cx - L, cy - 40, cx + L, cy + 40, (x, y) => { const u = (x - cx) / L, m = cy - u * 20 + sin(u * 4 + cy) * 5, w = a * (1 - u * u) * (.55 + .45 * sin(x * .16 + sin(x * .05) * 2)), q = (y - m) / (w + .01); return w > .8 && abs(q) < 1 ? H[clamp(((y / 400) * 5 | 0) + (q < 0 ? 1 : 0), 0, 5)] : 0; });
  const W = U(s === 2 ? ['#ffb08a', '#ffc79a', '#ffdcae', '#ffefc9', '#fffbe8', '#ffffff'] : ['#fff0b8', '#fff4c4', '#fff8d4', '#fffce6', '#fffff6', '#ffffff']);
  if (s === 2) { b.each(X - 150, Y - 150, X + 150, Y + 150, (x, y) => { const d = hypot(x - X, y - Y); return d < 142 ? mix32(b.get(x, y), W[3], d < 84 ? .75 : d < 108 ? .42 : .2) : 0; }); clock(b, X, Y, 80, W, { n: 150, lost: .2, m: .15, solid: 2, core: U(['#e0735f', '#f08a66', '#ffae72', '#ffcf86', '#ffe9ad', '#fffbe0']) }); }
  else b.each(X - 90, Y - 90, X + 90, Y + 90, (x, y) => { const d = hypot(x - X, y - Y), k = Math.atan2(y - Y, x - X) / TAU * 24 + 24, ray = abs(frac(k + .5) - .5) < .17 ? (round(k) % 2 ? 61 : 68) : 0; return d < 40 ? W[d < 33 || x - X > y - Y ? 5 : 3] : d > 50 && d < ray ? mix32(b.get(x, y), W[3], .75) : 0; });
  const F = U(P.R.cream.map((c, i) => mix(mix(c, T.sky[3], .55), s === 2 ? '#ffc7a4' : '#e9f6e6', .3 + .05 * i))); cumulus(b, 90, 372, 380, 170, F, sd % 97 + 5, { skew: -.35, sag: 8 }); cumulus(b, 560, 384, 260, 66, F, 8, { skew: .3, sag: 8 }); cumulus(b, 900, 380, 250, 120, F, 12, { skew: .4, sag: 8 });
  b.each(0, 330, 959, 539, (x, y) => { const u = floor(clamp((y - 330) / 62) * 5 + bayer(x, y) * .9) / 5; return u > 0 ? mix32(b.get(x, y), u32(T.fog), min(1, u) * .9) : 0; }); return b.px();
}
/** Grass hair around a head: mop of leafy balls over the crown. */
const mop = (b, x, y, r, R, sd, sz = 15) => { const L = []; for (let i = 0; i <= 22; i++) { const a = PI * (1.05 + .9 * i / 22), q = 1.02 + .07 * hash(i, sd), z = .55 + .6 * sin(PI * i / 22); L.push([x + cos(a) * r * q, y + sin(a) * r * q, sz * z * (1 + .5 * hash(i, sd, 1)), 0]); if (i % 2) L.push([x + cos(a) * r * .86, y - r * .08 + sin(a) * r * .9, sz * z * (.8 + .45 * hash(i, sd, 2)), -4]); if (i > 3 && i < 19 && hash(i, sd, 4) < .75) L.push([x + cos(a) * r * .8, y + sin(a) * r * (.72 + .08 * hash(i, sd, 5)), sz * z * .8, -9]); } blobs(b, L, R, { tex: .34, g: .35 }); };
function layers(P, s, sd) {
  const T = theme(P, s), fog = u32(T.fog), F = (k, u) => T.far(P.R[k], u), out = [], sh = (sd % 7) - 3, crew = u => ({ body: F('cream', u), roof: F('coral', u), V: F('vinyl', u), W: F('wood', u), C: s ? F('coral', u * .9) : F('cream', u) });
  const floaty = (b, i, j, r, u) => { seed(b, i, j, r, T.cloud[5], T.cloud[3], 1.4); const y = j + r * 1.4 + r * .85, x = i - r * .15; house(b, x, y, r / 30, F('cream', u), F('coral', u), T.wheat[5]); b.rect(x - r * .32, y, r * .64, 2, F('soil', u)[2]); };
  { // 1. the bell hill, a day's walk away. Later: someone sitting up behind the world.
    const W = 1280, b = new Buf(W, 560, 0, 370, true), u = .74, g = F('grass', u), w = F('wheat', u), x = 236 + sh * 4;
    cumulus(b, 900, 8, 520, 92, U(P.R.cream.map((c, i) => mix(c, T.fog, .72 - .06 * i))), 31, { skew: .4, sag: 60 });
    hill(b, { x: 1130, top: -118, rx: 170, ry: 190, R: g, k: 9, amp: .09 }); hill(b, { x: 760, top: -52, rx: 250, ry: 120, R: g, k: 7, amp: .08, A: [-.6, -.5, .6] });
    if (s < 2) { hill(b, { x: x + 12, top: -150, rx: 262, ry: 210, R: g, k: 8, amp: .09, A: [.7, -.5, .5] }); hill(b, { x, top: -304, rx: 116, ry: 232, R: g, k: 10, amp: .1, A: [.2, -.95, .25], alt: { A: [.8, -.2, .5], t: .72, R: w, k: 14 } }); for (const [i, j, r] of [[-22, -300, 8], [-6, -302, 11], [12, -301, 8], [150, -138, 7], [164, -132, 9], [-150, -124, 8]]) tree(b, x + i, j, r, F('grass', u - .08)); if (s) mill(b, x + 60, -276, .62, crew(.6), .3); }
    else {
      const K = F('skin', .42), g2 = F('grass', .5); hill(b, { x: x + 12, top: -150, rx: 262, ry: 210, R: g2, k: 8, amp: .1, A: [.7, -.5, .5] }); hill(b, { x: x + 40, top: -118, rx: 150, ry: 150, R: K, tex: 0 }); visage(b, x, -186, 114, K, g2, { open: 1, blow: 1, up: .04, white: T.cloud[4], tall: 1.03 });
      mop(b, x, -190, 114, g2, 3, 16); mill(b, x + 58, -290, .62, crew(.4), .3); for (const [i, j, r] of [[-22, -308, 8], [-6, -312, 11], [12, -310, 8]]) tree(b, x + i, j, r, g2);
      const hx = x + 158, hy = -128; tube(b, bez([hx + 6, hy + 40], [hx + 4, hy], [hx - 14, hy - 40], [hx - 6, hy - 92]), () => 3.2, F('grass', .35)); clock(b, hx - 6, hy - 122, 40, F('cream', .1), { lost: .42, core: F('wheat', .2) });
      tube(b, bez([x + 200, 40], [x + 240, -20], [x + 226, -70], [hx + 16, hy + 12]), v => 42 - 18 * v, K); ball(b, hx + 12, hy + 8, 25, 23, K); for (let k = 0; k < 4; k++) { const Y = hy - 10 + k * 12; tube(b, v => [hx + 26 - v * 40, Y + v * v * 5], v => 7 - v, K, { bias: .04 }); b.line(hx + 22, Y + 7, hx - 10, Y + 10, K[1]); }
      for (let i = 0; i < 26; i++) { const v = i / 25, q = hash(i, 71); seed(b, hx + 40 + v * 760 + q * 20, max(-350, hy - 140 - 120 * v ** .8 + (q - .5) * 90 * (.3 + v)), 4 + 9 * hash(i, 72) * (.4 + v), T.cloud[5], T.cloud[3]); }
    }
    mist(b, -90, 40, fog, .92); out.push({ c: b.px(), depth: .06, y: -370 }); }
  { // 2. the herd, grazing the ridge line on the wind
    const W = 1536, b = new Buf(W, 250, 0, 330, true), R = U(T.cloudH.map(c => mix(c, T.sky[2], s === 2 ? .1 : .16))), ink = F('coral', .2)[0], F2 = [F('coral', .3), F('coral', .3)];
    [[610, -196, 1.9, 1, 1], [730, -178, 1.1, 1, 1], [795, -190, .75, -1, 1], [545, -222, .8, 1, 0], [1220, -240, 1.4, -1, 0], [1130, -226, .7, -1, 1]].forEach((q, i) => { if (s || i < 5) beast(b, q[0], q[1], q[2], R, q[3], i + 3, s, q[4], ink); }); cumulus(b, 180, -236, 210, 54, R, 40, { skew: .3 }); cumulus(b, 960, -286, 110, 26, R, 44);
    if (s) for (const [x, y, r] of [[330, -288, 15], [392, -250, 10], [1050, -236, 13]]) { b.path([[x, y + r], [x - 8, y + r * 2], [x + 5, y + r * 3], [x - 5, y + r * 4]], F('coral', .4)[2]); b.poly([[x, y - r * 1.2], [x + r, y], [x, y + r * 1.4], [x - r, y]], (i, j) => F2[i > x ? 1 : 0][i > x === j < y ? 4 : 2]); }
    out.push({ c: b.px(), depth: .1, y: -330, drift: 3 }); }
  { // 3. the long hill: head, hip, knees
    const W = 1600, b = new Buf(W, 480, 0, 290, true), u = .52, g = F('grass', u), w = F('wheat', u), c = F('coral', u), g1 = F('grass', u - .1), x = 560;
    hill(b, { x: 60, top: -96, rx: 210, ry: 150, R: g, k: 8, alt: { A: [-.6, -.3, .7], t: .7, R: w, k: 12 } }); hill(b, { x: 1420, top: -62, rx: 220, ry: 130, R: g, k: 9, A: [-.5, -.7, .4] });
    const knees = { x: x + 450, top: -140, rx: 172, ry: 200, R: g, k: 9, A: [-.4, -.8, .4], alt: { A: [.7, -.4, .6], t: .7, R: c, k: 15 } }, hip = { x: x + 236, top: -214, rx: 196, ry: 260, R: g, k: 10, A: [.45, -.85, .3], alt: { A: [-.55, -.35, .75], t: .74, R: w, k: 16 } }, copse = [[180, -203, 8], [194, -207, 11], [214, -209, 9], [500, -128, 9]];
    if (s < 2) {
      hill(b, knees); hill(b, hip); for (const [i, j, r] of copse) tree(b, x + i, j, r, g1); hill(b, { x, top: -206, rx: 110, ry: 224, R: g, k: 11, A: [-.2, -.9, .35] }); for (const [i, j, r] of [[-34, -194, 9], [-18, -200, 12], [40, -190, 8]]) tree(b, x + i, j, r, g1); mill(b, x + 262, -208, .8, crew(.38), .55);
      if (s) { mill(b, x + 430, -136, .55, crew(.42), .1); house(b, x + 14, -200, .8, F('cream', .4), F('coral', .4), w[5]); house(b, x + 300, -194, .7, F('cream', .4), F('coral', .4), w[5]); for (const d of [-1, 1]) { blobs(b, [-2, -1, 0, 1, 2].map(i => [x + d * 41 + i * 9, -148 + i * i * 2.4, 8.5]), g1, { tex: .3, g: .2 }); b.path([-3, -2, -1, 0, 1, 2, 3].map(i => [x + d * 41 + i * 6, -112 - i * i * .9]), g1[1], 2); } blobs(b, [[x, -98, 17], [x - 9, -86, 12], [x + 9, -86, 12]], g, { tex: .15, g: .3 }); }
    } else {
      const K = F('skin', .26), g2 = F('grass', .34), w2 = F('wheat', .34), c2 = F('coral', .3);
      for (const [i, j, r] of [[604, -70, 1], [660, -52, .86]]) { ball(b, x + i, j, 30 * r, 44 * r, K); for (let k = 0; k < 5; k++) ball(b, x + i - 24 * r + k * 12 * r, j - (40 + (k === 4 ? 7 : k * 1.5)) * r, (k === 4 ? 9 : 6.5) * r, (k === 4 ? 10 : 7.5) * r, K, { bias: .08 }); b.oval(x + i - 3, j + 10, 14 * r, 16 * r, K[2]); }
      hill(b, { ...knees, rx: 180, R: c2, alt: { ...knees.alt, R: w2, t: .55 } }); hill(b, { ...hip, R: g2, k: 9, amp: .14, alt: { ...hip.alt, R: w2, t: .66 } });
      b.each(x + 40, -214, x + 432, 60, (i, j) => { const nx = (i - x - 236) / 196, ny = min(0, (j + 214) / 260 - 1), e = nx * nx + ny * ny; if (e > 1) return 0; const q = nx * .35 - ny * .3 + sqrt(1 - e) * .88, z = nx * .9 - ny * .1; return (abs(frac(z * 3.2) - .5) < .03 || abs(frac(q * 4) - .5) < .035) && ((i + j) >> 2) & 1 ? T.cloud[4] : 0; }); // quilt stitches
      mill(b, x + 262, -208, .8, crew(.2), .55); for (const [i, j, r] of copse) tree(b, x + i, j, r, g2);
      tube(b, bez([x + 190, 24], [x + 180, -70], [x + 120, -90], [x + 96, -10]), v => 40 - 8 * v, K); visage(b, x, -108, 104, K, g2, { tall: .98, up: .2 }); mop(b, x, -108, 104, g2, 14, 17); for (const [i, j, r] of [[-34, -210, 9], [-18, -216, 12], [40, -206, 8]]) tree(b, x + i, j, r, g2); house(b, x + 14, -218, .8, F('cream', .2), F('coral', .2), T.wheat[5]);
      tube(b, bez([x + 170, -20], [x + 90, 20], [x - 20, 12], [x - 96, 2]), v => 30 - 6 * v, K); for (let k = 0; k < 4; k++) fing(b, x - 84 + k * 4, -16 + k * 11, 34, 8, K, -1.35 + k * .06);
      for (const [i, j, r] of [[60, -236, 24], [360, -262, 15], [1330, -210, 30], [1480, -150, 16]]) floaty(b, i, j, r, .15);
    }
    mist(b, -46, 62, fog, .9); out.push({ c: b.px(), depth: .16, y: -290 }); }
  { // 4. working country: one heavy hill, a long rest, then a stepped pair
    const W = 1792, b = new Buf(W, 470, 0, 260, true), u = .4, g = F('grass', u), w = F('wheat', u), c = F('coral', u), g2 = F('grass', u - .08), st = F('wood', u)[0];
    hill(b, { x: 760, top: -72, rx: 330, ry: 120, R: w, k: 20, amp: .1, A: [.75, -.4, .5] }); hill(b, { x: 1250, top: -100, rx: 200, ry: 150, R: g, k: 11, A: [-.5, -.6, .6] });
    hill(b, { x: 1500, top: -168, rx: 190, ry: 236, R: g, k: 12, A: [.3, -.85, .4], alt: { A: [.75, -.15, .6], t: .7, R: c, k: 18, amp: .15 } }); hill(b, { x: 240, top: -138, rx: 215, ry: 215, R: g, k: 13, A: [.55, -.7, .45], alt: { A: [-.7, -.1, .7], t: .68, R: w, k: 20 } });
    for (const [x, y, r] of [[118, -106, 10], [134, -111, 14], [156, -117, 10], [1420, -150, 9], [1436, -155, 13], [1262, -97, 10], [700, -69, 8]]) tree(b, x, y, r, g2, st);
    mill(b, 268, -135, .95, crew(.26), s * .35 + .15); if (s) { mill(b, 1540, -161, .72, crew(.3), .7); house(b, 334, -117, .9, F('cream', .3), F('coral', .3), T.wheat[5]); house(b, 1236, -97, .9, F('cream', .3), F('coral', .3), T.wheat[5]); }
    for (const [x, y, r] of s ? [[1320, -88, 17], [1342, -82, 11], [420, -72, 13]] : [[1320, -88, 13]]) { tube(b, v => [x + sin(v * 2) * 3, y - v * r * 3.4], () => max(1, r * .1), g2); clock(b, x + 3, y - r * 4.2, r, F('cream', .22), { core: w }); }
    if (s === 2) { const K = F('skin', .24); visage(b, 1500, -88, 80, K, g2, { tall: 1.02, up: .14 }); mop(b, 1500, -88, 82, g2, 24, 14); mill(b, 1540, -161, .72, crew(.2), .7); for (const d of [-1, 1]) for (let k = 0; k < 4; k++) fing(b, 1500 + d * (92 - k * 13), 2, 20 + k * 2, 7.5, K, d * -.12); }
    mist(b, -34, 60, fog, .86); out.push({ c: b.px(), depth: .28, y: -260 }); }
  { // 5. the wheat, calm behind the players: broad ripples only
    const W = 1984, b = new Buf(W, 330, 0, 110, true), u = s === 2 ? .3 : .36, w = F('wheat', u), g = F('grass', u), n = noise1(sd & 255, 8), m = noise1(9, 31), top = x => -46 + 22 * n(x / W * 8) + 5 * m(x / W * 31), g3 = F('grass', u - .1);
    for (const [x, r] of [[330, 26], [372, 18], [1240, 22], [1700, 16]]) tree(b, x, top(x) + 6, r, g3, g3[0]);
    b.each(0, -110, W - 1, 219, (x, y) => { const tx = x & 3, t = top(x) - (tx === 1 ? 2 : tx === 3 ? 1 : 0), d = y - t; if (d < 0) return 0; const wv = sin(x / W * TAU * 14 + 140 / ((d + 6) * .12 + 2.4) + 2 * n(x / W * 8)), f = clamp(d / 120), gr = d > 26 + 12 * n(x / W * 8 + 3) + 3 * leaf(x, y); return tn(gr ? g : w, gr ? .62 - f * .2 + leaf(x, y) * .2 : d < 3 ? .9 : .66 - f * .42 + (wv > .55 ? .16 : wv < -.45 ? -.15 : 0) + leaf(x, y * 2) * .1); });
    mist(b, 14, 96, T.cloud[3], .85); out.push({ c: b.px(), depth: .44, y: -110 }); }
  { // 6. cloud sea under the island
    const W = 2176, b = new Buf(W, 330, 0, 0, true), R = T.cloud, L = [[180, 96, 440, 92], [640, 118, 360, 46], [1050, 104, 480, 100], [1500, 122, 380, 42], [1900, 98, 460, 78]]; const slab = (Y, c, p) => b.each(0, Y - 14, W - 1, 329, (x, y) => { const e = Y - 7 * abs(sin(x / W * TAU * 11 + p)) - 5 * abs(sin(x / W * TAU * 19 + p * 2)) + 5 * sin(x / W * TAU * 3 + p), d = y - e; return d < 0 ? 0 : R[clamp(c - floor(d / 30 + bayer(x, y) * .3) + (d < 2 ? 1 : 0), 0, 5)]; });
    L.forEach((q, i) => cumulus(b, q[0], q[1], q[2], q[3], R, 60 + i, { skew: hash(i, 7) * .8 - .4, sag: 5, bias: -.05, g: .6 })); slab(100, 3, 0); L.forEach((q, i) => cumulus(b, q[0] + 210, q[1] + 78, q[2] * .86, q[3] * .8, R, 80 + i, { skew: .3 - .5 * hash(i, 8), sag: 30, bias: -.14, g: .6 })); slab(186, 2, 2);
    if (s === 2) for (const [x, y] of [[190, 66], [1040, 66]]) { for (const d of [-22, 22]) { b.path([[x + d - 8, y], [x + d - 4, y + 5], [x + d + 4, y + 5], [x + d + 8, y]], R[0], 2); b.oval(x + d * 1.7, y + 13, 7, 4, R[2]); } b.path([[x - 6, y + 13], [x, y + 17], [x + 6, y + 13]], R[0], 2); }
    out.push({ c: b.px(), depth: .62, y: 0 }); }
  return out;
}
/* ---------------------------------------------------------------- the island */
const lobe = (x, p, lo, hi, k) => { const c = floor(x / p), u = (x / p - c) * 2 - 1; return [(lo + (hi - lo) * hash(c, k)) * sqrt(max(0, 1 - u * u)), u, c]; };
const daisy = (b, x, y, c, m) => { for (const [i, j] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) b.set(x + i, y + j, c); b.set(x, y, m); };
function ground(p, o) {
  const { x0, w, top, h, bottom, P, stage: s = 0, seed: sd = 1 } = o, T = theme(P, s), b = new Buf(w, p.h, -x0, top), CH = U([P.R.soil[0], P.R.soil[2], P.R.skin[2], P.R.skin[3], P.R.skin[3], P.R.skin[4]]), H = new Map(), y0 = x => { let v = H.get(x); if (v === undefined) H.set(x, v = round(h(x))); return v; }, S = T.soil, g = T.grass, ink = T.ink;
  const bot = x => bottom(x) - 10 + lobe(x, 58, 8, 26, 31)[0] + lobe(x + 21, 23, 0, 7, 32)[0];
  for (let x = x0; x < x0 + w; x++) {
    const t = y0(x), B = floor(bot(x)), [, u] = lobe(x, 58, 8, 26, 31), wv = 13 * sin(x * .017 + 1) + 6 * sin(x * .041);
    for (let y = t; y <= B; y++) {
      const d = y - t, e = B - y, q = (y + wv) / 21, k = floor(q), f = q - k; if (e < 1) { b.set(x, y, ink); continue; }
      const roll = e < 34 ? (1 - e / 34) * (.34 - .12 * u) : 0; b.set(x, y, tn(k % 5 === 2 ? CH : S, .84 - .52 * clamp((y + 30) / 165) + (hash(k, 77) - .5) * .16 + (f < .07 ? -.16 : f < .16 ? .1 : 0) - roll + leaf(x, y) * .07  + (e < 7 && u > .1 ? .1 : 0)));
    }
  }
  b.over = true; const inside = (x, y, m) => y > y0(x) + 26 + m && y < bot(x) - 10 - m && y > y0(floor(x - m)) + 22 && y > y0(floor(x + m)) + 22;
  for (let i = floor(x0 / 40) - 1; i <= (x0 + w) / 40 + 1; i++) for (let j = -1; j < 9; j++) { const r = hash(i, j, 41); if (r > .42) continue; const x = floor(i * 40 + hash(i, j, 42) * 30), y = floor(j * 28 + hash(i, j, 43) * 18), rx = 5 + hash(i, j, 44) * 9, ry = rx * (.55 + .2 * hash(i, j, 45)); if (!inside(x, y, rx)) continue; const dk = .1 - .26 * clamp((y - y0(x)) / 150); b.oval(x - 1, y + 2, rx + 1, ry + 1, S[0]); ball(b, x, y, rx, ry, S, { bias: dk, tex: .08 }); }
  for (let i = floor(x0 / 230) - 1; i <= (x0 + w) / 230 + 1; i++) { // pressings in the strata
    const r = 15 + floor(hash(i, 51) * 10), x = floor(i * 230 + 60 + hash(i, 52) * 110), y = y0(x) + 58 + floor(hash(i, 53) * 26); if (inside(x, y, r)) { b.oval(x - 1, y + 2, r + 2, r + 2, S[0]); record(b, x, y, r, T.vinyl, hash(i, 54) < .5 ? T.coral : T.wheat, .7); if (hash(i, 55) < .6) b.each(x - r - 2, y + r * .2, x + r + 2, y + r + 3, (X, Y) => Y > y + r * .3 + 3 * sin(X * .3) && hypot(X - x, Y - y) < r + 1.5 ? tn(S, .36 + leaf(X, Y) * .3) : 0); }
  }
  for (let i = floor(x0 / 37) - 1; i <= (x0 + w) / 37 + 1; i++) { if (hash(i, 61) > .5) continue; const x = floor(i * 37 + hash(i, 62) * 30), l = 14 + hash(i, 63) * 26, y = y0(x) + 10, q = hash(i, 64) - .5; tube(b, v => [x + sin(v * 3 + i) * 4 + q * 16 * v, y + v * l], v => 1.6 - 1.2 * v, U([P.R.soil[1], P.R.soil[3], P.R.soil[4], P.R.wheat[3]])); }
  if (s === 2) for (let i = floor(x0 / 620) - 1; i <= (x0 + w) / 620 + 1; i++) { // the giant holding all this up
    const x = floor(i * 620 + 160 + hash(i, 65) * 120), y = floor(bot(x + 30)), K = T.skin; for (let k = 0; k < 4; k++) { const X = x + k * 25, l = [56, 70, 66, 46][k]; b.each(X - 15, y - l - 14, X + 13, y + 30, (a, c) => { const m = (a - X + 1) / 14, n2 = c < y - l ? (c - y + l) / 14 : 0; return m * m + n2 * n2 < 1 ? S[0] : 0; }); tube(b, v => [X, y + 30 - v * (l + 30)], v => 12.5 - v * 1.5 + 1.5 * sin(v * 9), K); ball(b, X, y - l, 11, 11, K, { bias: .04 }); for (const f of [.4, .46]) b.path([[X - 7, y - l * f - 1], [X, y - l * f + 1], [X + 7, y - l * f - 1]], K[1]); b.oval(X + 1, y - l - 1, 7, 8, K[1]); b.oval(X + 1, y - l - 2, 6, 7, K[4]); b.oval(X + 2, y - l - 4, 4, 4, K[5]); blobs(b, [[X - 5, y - l * .2, 5], [X + 1, y - l * .24, 6], [X + 6, y - l * .18, 5]], g, { tex: .4, g: .2 }); }
  }
  b.over = false;
  for (let x = x0; x < x0 + w; x++) { // turf laps over every step
    const t = y0(x), [f0, u] = lobe(x, 21, 4, 12, 33), fr = 8 + f0; b.set(x, t - 1, ink);
    for (let y = t; y < t + 60; y++) {
      let d = y - t, side = 0; for (let i = 1; i <= 7; i++) { if (y < y0(x + i) && i < d) { d = i; side = 1; } if (y < y0(x - i) && i < d) { d = i; side = -1; } } if (side && d === 1) { b.set(x, y, ink); continue; } if (d > fr + 3 || (side && d > 6)) continue;
      if (d > fr) { b.set(x, y, d > fr + 1 ? S[1] : g[0]); continue; }
      b.set(x, y, !side && d === 0 ? g[6] : !side && d === 1 ? g[5] : !side && d === 2 ? g[4] : side && d === 2 ? g[side > 0 ? 5 : 2] : tn(g, .66 - .42 * d / fr + .09 * u + (side < 0 ? -.12 : side ? .06 : 0) + leaf(x, y) * .3));
    }
  }
  for (let i = floor(x0 / 9) - 1; i <= (x0 + w) / 9 + 1; i++) { const r = hash(i, 91, 2), x = floor(i * 9 + hash(i, 92) * 7), t = y0(x); if (abs(y0(x - 2) - y0(x + 2)) > 2) continue; if (r < .34) { const l = 2 + floor(hash(i, 93) * 3); b.line(x, t - 1, x + (r < .17 ? 1 : -1), t - l, g[4]); b.line(x + 2, t - 1, x + 3, t - l + 1, g[2]); } if (hash(i, 94) < .1 + .13 * s) { const c = hash(i, 95); daisy(b, x, t + 5 + floor(c * 5), c < .5 ? T.cream[5] : T.coral[3], T.wheat[3]); } }
  p.draw(b.px(), 0, 0);
}
/** Turf slab with a rounded clay belly, for ledges. */
function sod(b, T, x, y, w, th, sd) {
  const S = T.soil, g = T.grass; b.each(x, y, x + w - 1, y + th + 12, (i, j) => { const u = (i + .5 - x) / w * 2 - 1, d = j - y, e = th * sqrt(1 - u * u) ** .7 + lobe(i + sd, 19, 0, 7, 9)[0] - 2; if (d > e || (d < 3 && abs(u) > 1 - (3 - d) * 1.2 / w)) return 0; const f = 7 + lobe(i + sd, 16, 2, 7, 5)[0]; return d === 0 ? g[6] : d === 1 ? g[5] : d === 2 ? g[4] : d < f ? tn(g, .6 - .4 * d / f + .16 * u + leaf(i, j) * .3) : d < f + 1.5 ? S[0] : tn(S, .86 - .5 * d / e + .2 * u + leaf(i, j) * .14); });
}
/** Seen-from-the-side flower table: flat standing top at y, petals tucked beneath. */
function table(b, T, x, y, w, R, s, disc = T.wheat) {
  const n = max(5, round(w / 8) | 1); for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1, m = 1 - abs(u); ball(b, x + u * (w / 2 - 3), y + 7 + 5 * m, 6.5, 7 + 5 * m, R, { bias: .02 + .1 * u }); } for (let i = 1; i < n - 1; i++) { const u = i / (n - 1) * 2 - 1; b.line(x + u * (w / 2 - 4), y + 7, x + u * (w / 2 - 6), y + 13 + 4 * (1 - abs(u)), R[1]); }
  b.each(x - w / 2, y, x + w / 2 - 1, y + 6, (i, j) => { const u = (i + .5 - x) / (w / 2), d = j - y; if (d > 6 * sqrt(1 - u * u) + 1.5) return 0; return d === 0 ? disc[5] : d === 1 ? disc[4] : tn(disc, .62 - d * .06 + .12 * u + ((i + (j & 1) * 2) & 3 ? 0 : -.2)); });
}
function platform(w, o) {
  const { kind, stage: s = 0, seed: sd = 1, P } = o, T = theme(P, s), b = new Buf(w + 32, 96), x = 16, y = 16, m = x + w / 2, ink = T.ink, W = T.wood;
  if (kind === 'bounce') { const R = T.coral, q = []; for (let i = 0; i <= 60; i++) { const v = i / 60, r = (12 - 7 * v); q.push([m + sin(v * TAU * 2.6) * r, y + 16 + v * 38]); } for (let i = 1; i < q.length; i++) b.line(...q[i - 1], ...q[i], T.grass[cos(i / 60 * TAU * 2.6) > 0 ? 4 : 1], 3); tube(b, bez([m, y + 54], [m - 5, y + 62], [m + 7, y + 66], [m + 1, y + 74]), v => 2 - v, T.grass); for (const d of [-1, 1]) tube(b, bez([m, y + 50], [m + d * 8, y + 42], [m + d * 14, y + 44], [m + d * 18, y + 50]), v => .8 + 3 * sin(v * PI), T.grass); table(b, T, m, y, w, R, s); }
  else if (kind === 'perch') { // a box kite holding station
    const c = T.coral, k = T.cream; tube(b, bez([m, y + 26], [m + 12, y + 40], [m - 14, y + 52], [m + 4, y + 72]), () => .5, W); for (const [i, j] of [[4, 38], [-3, 50], [-2, 62]]) { b.poly([[m + i - 6, y + j - 3], [m + i - 6, y + j + 4], [m + i, y + j]], c[2]); b.poly([[m + i + 7, y + j - 3], [m + i + 7, y + j + 4], [m + i, y + j]], c[4]); }
    b.each(x, y, x + w - 1, y + 27, (i, j) => { const d = j - y, u = (i - x) / w; if (d > 8 && d < 18) return i < x + 2 ? W[2] : i > x + w - 3 ? W[4] : abs(i - x - w * .62) < 1 ? W[3] : 0; const R = d < 9 ? c : k; return d === 0 ? c[5] : d === 1 ? c[4] : tn(R, (u > .62 ? .82 : .5) - (frac(u * 4) < .2 ? .12 : 0)); }); }
  else if (kind === 'slab') { // a windmill vane: flat on both faces
    b.each(x, y, x + w - 1, y + 23, (i, j) => { const d = j - y, u = i - x, e = min(u, w - 1 - u); if (d === 0) return W[5]; if (d === 1) return W[4]; if (d < 4) return W[3]; if (d === 23) return W[2]; if (d > 19) return W[d === 20 ? 3 : 1]; if (e < 5) return tn(W, e === 0 ? .3 : .55); const c = floor(u / 24), f = u - c * 24, R = c % 2 ? T.cream : T.coral; if (f < 2 || w - 1 - u < 7) return W[f ? 3 : 1]; if (d === 4 || f === 2) return R[1]; const bel = sin((f - 2) / 22 * PI); return tn(R, .42 + .3 * bel + .12 * (f / 24) - (d - 5) * .012 - (abs(d - 12) < 1 ? .16 : 0)); });
    for (const i of [x + 3, x + w - 4]) { b.rect(i - 1, y + 11, 2, 2, T.wheat[4]); } if (s) for (let i = 0; i < w / 40; i++) { const X = x + 12 + floor(hash(i, sd, 7) * (w - 24)); tube(b, v => [X + sin(v * 4) * 2, y + 24 + v * (8 + 9 * hash(i, 6))], () => 1, T.grass); if (s === 2) daisy(b, X, y + 34, T.cream[5], T.wheat[3]); } }
  else { const L = [], n = floor(w / 13); for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1; L.push([m + u * (w / 2 - 6), y + 23 + 11 * (1 - u * u) + 3 * hash(i, sd), 7 + 4 * (1 - u * u) + 3 * hash(i, sd, 1)]); } blobs(b, L, T.cloud, { g: .45, bias: -.06 }); sod(b, T, x, y, w, 21, sd % 90);
    if (s === 2) { const Y = y + 34, K = u32(mix(T.cloudH[0], P.ink, .35)); for (const d of [-9, 9]) { b.path([[m + d - 3, Y], [m + d - 1, Y + 2], [m + d + 1, Y + 2], [m + d + 3, Y]], K); b.rect(m + d * 1.8 - 2, Y + 4, 4, 2, T.coral[4]); } b.path([[m - 2, Y + 4], [m, Y + 5], [m + 2, Y + 4]], K); } for (let i = 0; i < w / (22 - 5 * s); i++) daisy(b, x + 8 + floor(hash(i, sd, 8) * (w - 16)), y + 5 + floor(hash(i, sd, 9) * 3), i % 3 ? T.cream[5] : T.coral[3], T.wheat[3]); }
  b.outline(ink); if (kind === 'ledge') for (let i = 0; i < w / 18; i++) { const X = x + 5 + floor(hash(i, sd, 11) * (w - 10)); b.line(X, y - 1, X + 1, y - 3, T.grass[4]); } return b.px();
}
function growth(n, o) {
  const { P, stage: s = 0, seed: sd = 1 } = o, T = theme(P, s), b = new Buf(72, 176), g = T.grass, X = 36, Y = 160;
  const rim = () => { for (const [i, r] of [[-20, 5], [-11, 4], [12, 5], [21, 4]]) ball(b, X + i, Y - 1, r, r * .9, T.soil, { bias: .1 }); };
  if (n === 0) { b.oval(X, Y + 2, 24, 5, T.soil[0]); b.oval(X, Y + 3, 17, 3, T.soil[1]); rim(); for (const [i, j] of [[-28, 5], [26, 6], [-6, 9]]) b.path([[X + i * .6, Y + 3], [X + i * .8, Y + j], [X + i, Y + j + 3]], T.ink); tube(b, bez([X, Y + 3], [X - 1, Y - 3], [X + 2, Y - 6], [X + 5, Y - 4]), () => 1.2, g); ball(b, X + 6, Y - 4, 3, 2.4, g, { bias: .15 }); b.outline(T.ink); return b.px(); }
  const top = Y - 40 * n, R = [0, T.coral, T.wheat, T.coral][n], f = v => [X + sin(v * PI * (n > 1 ? 2 : 1)) * (n > 1 ? 4 : 2), Y + 4 - v * (Y - top)];
  const lf = (v, d, l) => { const [i, j] = f(v); tube(b, bez([i, j], [i + d * l * .4, j - l * .6], [i + d * l * .9, j - l * .5], [i + d * l, j + 2]), q => .8 + l * .2 * sin(q * PI), g, { bias: d > 0 ? .06 : -.08 }); b.path([[i, j], [i + d * l * .5, j - l * .36], [i + d * l * .85, j - l * .18]], g[1]); };
  if (n > 1) lf(.52, -1, 22); if (n > 2) { lf(.36, 1, 25); lf(.68, 1, 19); } tube(b, f, v => 5.5 - 1.8 * v, g, { ribs: n * 3 }); lf(.12, -1, 20); lf(.16, 1, 18); rim();
  if (n > 1) { const [i, j] = f(.6); ball(b, i + 11, j - 5, 4, 5, T.coral); b.line(i, j, i + 9, j - 3, g[2]); } table(b, T, X, top, 46, R, s, n === 2 ? T.coral : T.wheat); b.outline(T.ink); if (s === 2) for (const [i, j] of [[-22, 26], [25, 18]]) b.set(X + i, top + j, T.cream[5]); return b.px();
}
function tower(o) {
  const { P, stage: s = 0, seed: sd = 1 } = o, T = theme(P, s), b = new Buf(56, 240), g = T.grass, x0 = 8, x1 = 45, D = U([mix(P.ink, P.R.grass[0], .35), P.R.grass[0], P.R.grass[1], P.R.wheat[2], P.R.wheat[4]]), tp = 20;
  b.each(x0, tp, x1, 239, (x, y) => { const u = (x - x0) / (x1 - x0), v = u * 2 - 1, k = frac((y - 20) / 55), nd = k < .035 ? -.24 : k < .075 ? .16 : k > .95 ? .1 : 0, f = frac(u * 6.2); return x < x0 + 2 ? g[x === x0 ? 3 : 2] : tn(g, .36 + .32 * v + .1 * (1 - v * v) + (v > .82 ? -.22 : 0) + nd + (f < .16 ? -.13 : f > .84 ? .07 : 0) + leaf(x, y >> 1) * .07); });
  for (const [x, y, r] of [[27, 74, 9], [23, 132, 7], [29, 188, 10]]) { b.oval(x, y, r + 2, r * 1.25 + 2, g[5]); b.oval(x - 1, y - 1, r + 1, r * 1.25 + 1, g[1]); b.oval(x, y, r, r * 1.25, D[0]); b.each(x - r, y, x + r, y + r * 1.3, (i, j) => { const a = (i - x) / r, q = (j - y) / (r * 1.25); return a * a + q * q < 1 && q > .3 + .1 * sin(i) ? D[s ? 3 : 1] : 0; }); if (s) { b.rect(x - 1, y - 2, 3, 5, D[3]); b.rect(x, y - 1, 1, 3, D[4]); } if (s === 2) { b.oval(x, y, r * .5, r * .6, D[4]); seed(b, x, y + 2, 4, T.cream[5], T.wheat[4], 1); } }
  b.oval(26.5, tp + 1, 18, 5, g[5]); b.oval(26.5, tp + 1, 15, 3, D[0]); b.each(9, tp + 1, 44, tp + 6, (x, y) => (y - tp) < 4.5 * sqrt(max(0, 1 - ((x - 26.5) / 17) ** 2)) && y > tp + 2 ? 0 : 0); // hollow rim
  for (const [y, d, l] of [[108, 1, 9], [164, 1, 10]]) { tube(b, bez([44, y], [48, y - 6], [51, y - 8], [54, y - l]), v => 2.2 * sin(.4 + v * 2.6), g); }
  if (s) for (let i = 0; i < 5; i++) { const c = i % 2 ? T.coral : T.cream; tube(b, bez([14 + i * 6, tp + 2], [13 + i * 6.5, tp - 8], [12 + i * 7, tp - 12], [10 + i * 8, tp - 13 + abs(i - 2) * 3]), v => 1.5 + 2.6 * sin(v * 2.4), c); } else for (const i of [12, 19, 33, 41]) b.poly([[i - 3, tp], [i, tp - 6 - (i % 5)], [i + 3, tp]], g[i > 25 ? 4 : 3]);
  b.outline(T.ink); return b.px();
}
/* ---------------------------------------------------------------- the windmill gramophone */
function horn(b, x, y, rx, ry, n, R, T, s) { // flower mouth, seen from the front left
  b.each(x - rx * 1.2, y - ry * 1.2, x + rx * 1.2, y + ry * 1.2, (i, j) => {
    const a = (i - x) / rx, c = (j - y) / ry, q = hypot(a, c), th = Math.atan2(c, a), f = frac(th / TAU * n + .5), pr = .9 + .2 * sqrt(abs(sin(f * PI))), k = q / pr; if (k > 1) return 0;
    const dx = a + .16, dy = c - .2, z = hypot(dx, dy); if (z < .17) return s === 2 ? (z < .1 ? T.wheat[5] : T.wheat[3]) : R[0]; const lit = -.13 * a + .2 * c, m = abs(f - .5) * 2; let t = .04 + .82 * clamp((z - .1) / .95) ** .62 + lit; if (m > .93) t -= .17; else if (m < .2 && z > .3) t += .12; if (k > .955) t = a - c > -.5 ? .97 : .72; else if (k > .9) t -= .12; if (abs(z - .46) < .02) t -= .1; return tn(R, t);
  });
}
function landmark(st, o) {
  const { P, seed: sd = 1 } = o, T = theme(P, st), b = new Buf(360, 340, 180, 320), W = T.wood, C = T.cream, R = T.coral, g = T.grass, ink = T.ink, lit = st ? T.wheat[4] : W[0], post = [], hx = -26, hy = -146, a = [.5, .36, .3][st];
  const sep = () => { b.outline(ink); full.each(-180, -320, 179, 19, (x, y) => b.get(x, y)); b.d.fill(0); }, full = new Buf(360, 340, 180, 320), hr = [0, 56, 84][st];
  // horn, behind the tower
  if (st === 0) { tube(b, bez([4, -176], [10, -262], [66, -262], [74, -214]), v => 7 + 3 * v, W, { ribs: 9 }); for (const [q, k, bi] of [[-13, 9, -.12], [13, 9, .1], [0, 12, 0]]) tube(b, bez([74, -226], [74 + q, -210], [76 + q * 1.3, -186], [80 + q * .2, -166]), v => k * sin(.5 + v * 2.5), R, { bias: bi }); for (const q of [-10, 0, 11]) tube(b, bez([74, -230], [74 + q, -222], [75 + q * 1.4, -214], [76 + q * 1.3, -204]), v => 5 * (1 - v) + 1, g); }
  else { const mx = [0, 62, 74][st], my = [0, -224, -226][st]; tube(b, bez([2, -172], [-2, -205], [14, my + 26], [mx - 8, my + 8]), v => 9 + (hr * .72) * v ** 2.4, R, { bias: -.14, ribs: 7 }); horn(b, mx, my, hr, hr * .9, [0, 7, 9][st], R, T, st); if (st === 2) { sep(); for (const [X, Y, r, K, n] of [[128, -112, 34, T.wheat, 7], [92, -66, 22, R, 6]]) { tube(b, bez([20, -90], [60, -60], [X - 24, Y + 34], [X - 5, Y + 6]), v => 3.5 + r * .6 * v ** 3, K, { bias: -.16, ribs: 6 }); horn(b, X, Y, r, r * .9, n, K, T, 2); sep(); } } if (st === 2) for (let i = 0; i < 13; i++) { const v = i / 12; post.push(() => seed(full, mx + 6 + v * 92 + sin(i * 4) * 10 * v, my - 6 - v * 62 + cos(i * 5) * 34 * v, 3 + 7 * v * hash(i, 9), C[5], R[4])); } }
  sep();
  // tower: scalloped shingles
  b.each(-46, -192, 34, -58, (x, y) => { const u = (-58 - y) / 134, w = 36 - 13 * u ** .8, v = (x + 6) / w; if (abs(v) > 1) return 0; const r = floor(y / 9), X = x + (r & 1) * 5, f = mod(X, 10) - 4.5, e = mod(y, 9) - 3 - 4.5 * sqrt(max(0, 1 - f * f / 27)), sh = clamp(1 - hypot(x - hx + 6, y - hy - 8) / 74) > .1 ? -.12 : 0; return tn(C, .5 + .34 * v - .12 * v * v + (e > 0 ? -.2 : e > -1.6 ? .06 : 0) + sh - (y < -184 ? .2 : 0)); });
  b.each(-34, -206, 24, -190, (x, y) => { const v = (x + 5) / 29; return abs(v) < 1 - max(0, -199 - y) * .06 ? tn(R, .5 + .35 * v - (y > -193 ? .25 : 0)) : 0; });
  b.oval(18, -112, 6, 8, W[1]); b.oval(18, -112, 4, 6, lit); b.line(18, -118, 18, -106, W[1]); if (st) b.line(14, -112, 22, -112, W[1]); sep();
  // cabinet
  b.each(-92, -66, 76, 4, (x, y) => { const u = (x + 8) / 84, d = y + 66, fl = d < 9 ? 1 : d > 60 ? 1 : .955; if (abs(u) > fl) return 0; if (d === 0) return W[5]; if (d < 9) return tn(W, .72 - d * .05 + .15 * u - (d === 5 ? .2 : 0)); if (d > 60) return tn(W, .42 - (d - 60) * .03 + .18 * u + (d === 61 ? .3 : 0)); return tn(W, .4 + .22 * u + (frac(x / 28) < .05 ? -.2 : 0) + .1 * sin(x * .7 + sin(y * .13) * 3) - (d < 14 ? .2 : 0)); });
  for (const [x, w] of [[-68, 13], [-34, 13], [44, 14]]) { b.each(x - w - 2, -50, x + w + 2, -8, (i, j) => { const q = (i - x) / (w + 2), k = j < -36 ? (j + 36) / 14 : 0; return q * q + k * k <= 1 ? W[i > x ? 4 : 1] : 0; }); b.each(x - w, -48, x + w, -10, (i, j) => { const q = (i - x) / w, k = j < -36 ? (j + 36) / 12 : 0; if (q * q + k * k > 1) return 0; if (abs(i - x) % 7 < 2 || (abs(j + 24) < 1)) return W[2]; return st ? T.wheat[j > -28 ? 4 : 3] : R[q > .1 ? 1 : 0]; }); }
  b.each(-10, -52, 22, 3, (i, j) => { const q = (i - 6) / 15, k = j < -36 ? (j + 36) / 15 : 0; if (q * q + k * k > 1) return 0; if (q * q + k * k > .74) return C[i > 6 ? 4 : 2]; return frac((i + 1) / 6) < .17 ? R[0] : R[i > 9 ? 3 : 2]; }); b.rect(14, -20, 2, 3, T.wheat[5]);
  tube(b, bez([-88, -34], [-108, -34], [-106, -30], [-108, -14]), () => 2.4, T.wheat); ball(b, -108, -10, 5, 6, R); sep();
  // record wheel
  const L0 = [54, 54, 56][st], L1 = [92, 108, 118][st], wd = [9, 22, 27][st]; for (let k = 0; k < 4; k++) sail(b, hx, hy, L0, L1, wd, a + k * PI / 2, W, st === 2 ? (k % 2 ? T.cream : R) : C); for (let k = 0; k < 4; k++) { const q = a + k * PI / 2; b.line(hx + cos(q) * 50, hy + sin(q) * 50, hx + cos(q) * (L1 + 2), hy + sin(q) * (L1 + 2), W[4], 3); } sep();
  record(b, hx, hy, 57, T.vinyl, R, .72); if (st === 2) b.each(hx - 56, hy - 56, hx + 56, hy + 56, (x, y) => { const X = x - hx, Y = y - hy, q = hypot(X, Y); if (q < 22 || q > 54 || (q | 0) % 6 !== 3) return 0; const k = frac(Math.atan2(Y, X) / TAU + .2); return k < .3 ? T.wheat[3] : k < .5 ? R[3] : k > .8 ? g[4] : 0; });
  b.path([[hx - 5, hy + 1], [hx - 2, hy + 4], [hx + 2, hy + 4], [hx + 5, hy + 1]], C[5]); tube(b, bez([32, -84], [30, -104], [18, -118], [hx + 34, hy + 20]), v => 3 - v, T.wheat); ball(b, 32, -82, 6, 6, T.wheat); b.rect(hx + 28, hy + 17, 8, 6, W[1]); b.rect(hx + 28, hy + 17, 8, 1, W[5]);
  // planting
  const vine = (p, n, r) => { const L = []; for (let i = 0; i <= n * 2; i++) { const [x, y] = p(i / n / 2); L.push([x + (hash(i, 5) - .5) * r * 2.4, y + (hash(i, 7) - .5) * r, r * (.55 + .5 * hash(i, sd, n))]); } blobs(b, L, g, { tex: .45, g: .15, bias: -.04 }); for (let i = 0; i <= n; i++) { const [x, y] = p(i / n); if (st && hash(i, 6, n) < .28 + .1 * st) daisy(b, round(x + 2), round(y - 1), i % 2 ? R[3] : C[5], T.wheat[3]); } };
  if (st === 0) vine(v => [hx - 40 + v * 62, hy + 52 - sin(v * 3) * 20], 13, 7); vine(v => [-86 + v * 62, -66 + 9 * sin(v * 7)], 9, 6); vine(v => [34 + v * 40, -66 + v * 30], 7, 6);
  for (const [x, w, n] of [[-100, 42, 7], [58, 52, 8]]) { const L = []; for (let i = 0; i < n; i++) L.push([x + i / (n - 1) * w, -3 - 6 * hash(i, sd, x & 7), 8 + 5 * hash(i, sd, 3)]); blobs(b, L, g, { tex: .4, cut: 6, g: .3 }); for (let i = 0; i < 4 + st * 3; i++) daisy(b, round(x + hash(i, x & 9) * w), -4 - floor(hash(i, 8) * 9), i % 2 ? C[5] : R[3], T.wheat[3]); }
  if (st) for (const [x, l, r] of st === 2 ? [[-128, 92, 21], [-148, 54, 13], [126, 58, 15], [146, 34, 9]] : [[-128, 54, 13], [126, 38, 10]]) { tube(b, v => [x + sin(v * 2.4) * 5, 4 - v * l], v => 2.4 - v, g); clock(b, x + 4, -l - r * .7, r, C, { core: T.wheat }); }
  sep(); for (const f of post) f(); return full.px();
}
/* ---------------------------------------------------------------- props, anchor, inhabitants */
function props(o) {
  const { P, stage: s = 0, seed: sd = 1 } = o, T = theme(P, s), g = T.grass, C = T.cream, R = T.coral, Y = T.wheat, W = T.wood, out = [], crew = { body: C, roof: R, V: T.vinyl, W, C: s ? R : C, lit: s ? Y[4] : R[1] };
  const add = (w, h, ax, weight, sway, f, x = {}) => { const b = new Buf(w, h + 6, ax, h); f(b); if (x.layer !== 'front') b.outline(T.ink); out.push({ c: b.px(), ax, ay: h, weight, layer: 'back', sway, ...x }); };
  const blade = (b, x, y, l, q, c, r = 1.6) => tube(b, bez([x, y], [x + q * .2, y - l * .5], [x + q * .6, y - l * .85], [x + q, y - l]), v => r * (1 - v) + .4, c);
  const dand = (r, l, q) => b => { blade(b, -2, 3, l * .3, -14, g, 3); blade(b, 1, 3, l * .24, 15, g, 3); tube(b, v => [sin(v * 1.6) * q, 3 - v * l], v => 2.6 - 1.2 * v, g); clock(b, sin(1.6) * q, -l - r * .75, r, C, { core: Y, lost: s === 2 ? .3 : 0 }); if (s === 2) for (const [i, j] of [[r * .9, -l - r * 1.8], [r * 1.35, -l - r]]) seed(b, i, j, 6, C[5], C[3]); };
  add(96, 134, 44, 1, .8, dand(24, 86, 8)); add(56, 72, 26, .9, .9, dand(13, 42, -5)); add(110, 126, 54, .5, 0, b => mill(b, 0, 2, 1.32, crew, .3), s ? { light: { x: 3, y: -40, r: 22, colour: P.R.wheat[4] } } : {});
  add(64, 78, 30, .7, .25, b => { tube(b, bez([0, 4], [3, -10], [-3, -20], [0, -30]), v => 4.5 - v, W); ball(b, 0, -48, 25, 25, g, { tex: .4 }); if (s) for (let i = 0; i < 6 + 5 * s; i++) { const a = hash(i, 3) * TAU, q = 21 * sqrt(hash(i, 4)); b.oval(cos(a) * q, -48 + sin(a) * q, 1.5, 1.5, R[a > PI ? 4 : 2]); } });
  add(46, 38, 22, .8, 0, b => { ball(b, 0, -13, 19, 17, Y, { bias: -.08, tex: .15 }); for (let i = 0; i < 70; i++) { const v = i / 70, a = v * TAU * 3, q = 15 * v; b.set(cos(a) * q, -13 + sin(a) * q * .9, Y[v > .9 ? 1 : 1]); } b.each(-20, -13, 20, 4, (x, y) => y > 2 ? 0 : 0); b.oval(0, -13, 2, 2, R[2]); for (let i = -18; i < 19; i += 4) b.line(i, 3, i + 2, -hash(i, 2) * 5, Y[2]); });
  const wheat = (n, l, cs) => b => { for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1, L = l * (.72 + .28 * hash(i, sd)), x = u * n * 1.5, q = u * 9 + 5; tube(b, bez([x, 3], [x, -L * .5], [x + q * .5, -L * .8], [x + q, -L]), () => .6, cs.slice(0, 4)); for (let k = 0; k < 5; k++) { const e = k / 5; b.oval(x + q * (1 + e * .3) + (k % 2 ? 1.5 : -.5), -L - 7 + k * 3, 1.4, 1.8, cs[k % 2 ? 4 : 3]); } } };
  add(66, 50, 28, 1, 1, wheat(13, 36, Y)); add(40, 34, 16, 1, 1, wheat(7, 23, Y));
  add(58, 52, 28, .9, .7, b => { for (const [x, l, q, r] of [[-14, 24, -5, 6], [-3, 36, 2, 7.5], [10, 28, 7, 6.5], [18, 17, 6, 5]]) { blade(b, x * .6, 3, l * .55, q * 2 - 4, g, 2.2); tube(b, v => [x * .6 + (x * .4 + q) * v, 3 - v * l], () => 1, g); const X = x + q, Z = -l; ball(b, X - r * .5, Z, r * .72, r, R, { bias: -.1 }); ball(b, X + r * .5, Z, r * .72, r, R, { bias: .08 }); ball(b, X, Z + 1, r * .6, r * .95, R, { bias: .04 }); if (s === 2) b.oval(X, Z - 3, 2, 1, Y[4]); } });
  add(74, 34, 36, .5, 0, b => { for (let i = -2; i <= 2; i++) { const x = i * 15, t = -21 - hash(i, 7) * 4, w = 4; b.poly([[x - w, 4], [x - w, t + 4], [x, t], [x + w, t + 4], [x + w, 4]], (X, y) => tn(C, X > x + 1 ? .8 : .5)); } for (const y of [-15, -6]) b.each(-36, y, 36, y + 3, (x, j) => j === y ? C[4] : C[2]); if (s) for (let i = 0; i < 9; i++) ball(b, -32 + i * 8, -12 + 6 * sin(i * 1.7), 4, 3.4, i % 3 === 1 ? R : g, { tex: .3 }); });
  add(96, 150, 20, .45, .5, b => { const X = 46, Z = -112; b.path([[0, 0], [10, -26], [24, -62], [X, Z + 8]], C[3]); b.rect(-2, -9, 4, 12, W[2]); b.poly([[X, Z - 30], [X + 22, Z - 6], [X, Z + 30], [X - 20, Z - 6]], (x, y) => tn((x > X) === (y < Z - 6) ? R : C, x > X ? .72 : .45)); b.line(X, Z - 30, X, Z + 30, W[2]); b.line(X - 20, Z - 6, X + 22, Z - 6, W[2]); if (s === 2) { for (const d of [-7, 7]) { b.path([[X + d - 3, Z - 1], [X + d, Z + 1], [X + d + 3, Z - 1]], W[0]); } b.path([[X - 3, Z + 6], [X, Z + 8], [X + 3, Z + 6]], W[0]); } tube(b, bez([X, Z + 30], [X + 16, Z + 44], [X - 14, Z + 54], [X - 2, Z + 74]), () => .8, R); for (const [i, j] of [[5, 41], [-1, 54], [-4, 66]]) { b.poly([[X + i - 6, Z + j - 3], [X + i - 6, Z + j + 3], [X + i, Z + j]], Y[3]); b.poly([[X + i + 7, Z + j - 3], [X + i + 7, Z + j + 3], [X + i, Z + j]], Y[4]); } });
  if (s < 2) add(40, 26, 19, .7, 0, b => { ball(b, -5, -4, 13, 11, U(P.R.cream), { cut: 3, bias: -.1 }); ball(b, 9, -1, 9, 7, U(P.R.cream), { cut: 3 }); ball(b, -7, -11, 9, 4, g, { tex: .4, bias: .05 }); });
  if (s) add(60, 66, 28, .4, 0, b => { house(b, 0, 2, 1.7, C, R, Y[4]); b.each(-20, -4, 20, 3, (x, y) => leaf(x, y) > .05 ? g[3] : 0); }, { light: { x: 4, y: -10, r: 20, colour: P.R.wheat[4] } });
  if (s === 2) add(84, 128, 40, .5, .6, b => { seed(b, 4, -74, 34, C[5], C[3], 1.05); house(b, -1, -14, 1.5, C, R, Y[4]); b.each(-18, -14, 17, 0, (x, y) => abs(x + 1) < 17 - (y + 14) ? tn(T.soil, .7 - (y + 14) * .045 + x * .01) : 0); b.path([[0, -4], [-3, 0], [2, 4]], C[2]); });
  const dk = U(['#0b2234', '#0f2d3e', '#143a47', '#1b4a4f', '#24585a']); add(96, 54, 46, .6, .8, b => { for (let i = 0; i < 17; i++) { const u = i / 16 * 2 - 1; blade(b, u * 34, 5, 18 + 26 * hash(i, 31), u * 12 + 6, dk, 2.4); } for (const [x, l, r] of [[-12, 34, 7], [16, 26, 5]]) { b.line(x, 4, x + 3, -l, dk[1], 2); clock(b, x + 3, -l - r, r, dk); } }, { layer: 'front' });
  add(120, 46, 60, .5, .3, b => { const L = []; for (let i = 0; i < 9; i++) { const e = 1 - abs(i / 4 - 1); L.push([-42 + i * 10.5, 2 - 13 * e * (.5 + .5 * hash(i, 33)), 10 + 9 * e + 3 * hash(i, 34)]); } blobs(b, L, dk, { tex: .3, g: .2, bias: -.15 }); }, { layer: 'front' });
  return out;
}
function hook(o) { const T = theme(o.P, o.stage || 0), C = T.cream, b = new Buf(40, 40); for (let k = -6; k <= 6; k++) { const a = -PI / 2 + k / 6 * 1.42, x = 20 + cos(a) * 17, y = 21 + sin(a) * 16; b.line(20, 21, x, y, C[k > 0 ? 4 : 2]); b.line(x - 1, y, x + 1, y, C[5]); b.set(x, y - 1, C[5]); } b.rect(19, 20, 3, 5, T.coral[2]); b.rect(21, 20, 1, 5, T.coral[4]); for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; b.set(20 + cos(a) * 4, 29 + sin(a) * 4, T.wheat[a > 4 ? 5 : 3]); b.set(20 + cos(a) * 3, 29 + sin(a) * 3, T.wheat[2]); } b.outline(T.ink); return b.px(); }
function folk(o) {
  const { P, stage: s = 0 } = o, T = theme(P, s), ink = T.ink, C = T.cream, R = T.coral, Y = T.wheat, S = T.soil, W = T.wood, mk = (n, w, h, f) => Array.from({ length: n }, (_, i) => { const b = new Buf(w, h, w >> 1, h - 3); f(b, i / n * TAU, i); b.outline(ink); return b.px(); });
  const lamb = mk(4, 40, 32, (b, a) => { const y = -abs(sin(a)) * 1.5; for (const [x, q] of [[-8, 0], [-4, PI], [5, PI], [9, 0]]) { const l = sin(a + q) * 3; b.line(x, y - 7, x + l, min(1, -1 + max(0, cos(a + q)) * -2 + 1), S[1], 2); } blobs(b, [[-9, y - 12, 6], [-4, y - 17, 6], [3, y - 18, 6.5], [8, y - 13, 6], [0, y - 11, 7, 3]], T.cloud, { g: .5 }); ball(b, 13, y - 17, 4.5, 4, S, { bias: .12 }); b.oval(9, y - 19, 2, 1, S[2]); b.set(14, y - 18, C[5]); ball(b, 11, y - 21, 3, 2.4, T.cloud); });
  const seedling = mk(4, 30, 36, (b, a) => { const q = 1 + .12 * sin(a); for (let k = -4; k <= 4; k++) { const v = -PI / 2 + k / 4 * 1.25 * q, x = cos(v) * 11, y = -19 + sin(v) * 10; b.line(0, -18, x, y, C[k > 0 ? 4 : 2]); b.line(x - 1, y, x + 1, y, C[5]); } b.line(0, -18, 0, -11, T.grass[3]); ball(b, 0, -6, 4, 5, W, { bias: .12 }); b.set(0, -7, ink); b.set(2, -7, ink); b.line(-2, -2, -3 + sin(a), 1, W[1]); b.line(2, -2, 3 + sin(a), 1, W[2]); });
  const mouse = mk(4, 36, 26, (b, a) => { const y = -max(0, sin(a)) * 5, q = cos(a) * 2; tube(b, bez([-7, y - 5], [-12, y - 6], [-12, y - 13], [-15, y - 15]), () => .6, Y); for (let i = 0; i < 4; i++) b.oval(-14 - (i % 2 ? 1 : -1), y - 19 + i * 2, 1.2, 1.4, Y[i % 2 ? 4 : 3]); ball(b, -2, y - 5, 7, 5.4, W, { bias: .06 }); ball(b, 5, y - 8, 4.6, 4, W, { bias: .12 }); ball(b, 2, y - 12, 2.6, 3, R, { bias: .1 }); b.set(6, y - 9, ink); b.set(10, y - 8, R[2]); b.rect(-6 - q, y - 1, 3, 2, W[2]); b.rect(3 + q, y - 1, 3, 2, W[3]); });
  const bird = mk(4, 48, 34, (b, a) => { const w = sin(a) * 9, y = -12 - sin(a) * 1.5; tube(b, bez([-7, y], [-13, y + 3 * cos(a)], [-17, y - 3 * cos(a)], [-22, y + 2]), v => 1.6 - v, R); b.poly([[-3, y], [5, y], [-7, y - w - 2]], T.vinyl[3]); ball(b, 0, y, 8, 4, T.vinyl, { bias: .2 }); b.oval(2, y + 2, 5, 1.6, R[4]); b.poly([[-4, y - 1], [5, y - 1], [-3, y - w * 1.2 - (w > 0 ? 3 : -3)]], T.vinyl[4]); ball(b, 8, y - 2, 3.6, 3.2, T.vinyl, { bias: .28 }); b.rect(12, y - 2, 3, 1, Y[3]); b.set(9, y - 3, ink); });
  const out = [{ frames: lamb, fps: 7, kind: 'walk', count: 3 + s, y: [0, 0], depth: 1, react: 'scatter' }, { frames: seedling, fps: 5, kind: 'fly', count: 4 + 3 * s, y: [-170, -50], depth: .9, react: 'dance' }, { frames: mouse, fps: 9, kind: 'hop', count: 2 + s, y: [0, 0], depth: 1, react: 'look' }, { frames: bird, fps: 9, kind: 'fly', count: 3 + s, y: [-230, -120], depth: .7, react: 'scatter' }];
  if (s === 2) out.push({ frames: mk(4, 72, 100, (b, a) => { const q = sin(a) * 2; seed(b, 2, -56, 28, C[5], C[3], 1.05); house(b, -2 + q, -9, 1.15, C, R, Y[4]); b.each(-18, -9, 14, 0, (x, y) => abs(x + 2 - q) < 13 - (y + 9) * 1.2 ? tn(S, .72 - (y + 9) * .06) : 0); }), fps: 3, kind: 'fly', count: 2, y: [-240, -150], depth: .6, react: 'look' });
  return out;
}
export default {
  id: 'meadow', name: 'The Billow Fields',
  fit(f) { return clamp(.06 + .26 * (1 - f.mode) + .2 * f.bright + .18 * f.lead + .16 * f.energy + .1 * f.tonal + .08 * f.pulse - .14 * f.bass * (1 - f.lead) - (f.energy < .25 ? .12 : 0)); },
  palette(v) {
    const d = (((v.key * 7) % 12) - 5.5) * 1.7, m = v.mode ? 1 : 0, sat = 1 - .1 * m + .08 * (v.energy - .5), R = {}; for (const k in BASE) { const q = { grass: d * .8 + m * 9, coral: d * .9 - m * 8, wheat: d * .4 - m * 5, soil: d * .8, cream: d, vinyl: d, skin: d * .5, wood: d * .5 }[k]; R[k] = BASE[k].map(c => spin(c, q, sat)); }
    const sky = ['#1f8fbf', '#3db3cb', '#7dd0cf', '#b7e6d4', '#e2f3d8', '#fdf2d0'].map(c => spin(mix(c, m ? '#7d86c4' : '#ffffff', m ? .12 : .06 * v.bright), d, sat));
    return { ink: '#13233f', sky, fog: spin(m ? '#d6e2dc' : '#d3f0e0', d), rim: '#fffbd6', light: '#fff3c4', shadow: '#1f5f7c', abyss: '#8fc3c9', accent: R.coral[3], accent2: R.wheat[3], R };
  },
  gravityWell: false, water: null, weather: { kind: 'petal', density: .22, colour: '#fff9e6', wind: .7 }, sun: { x: .76, y: .21, r: 40 },
  sky, layers, ground, platform, growth, tower, landmark, props, hook, folk,
};
