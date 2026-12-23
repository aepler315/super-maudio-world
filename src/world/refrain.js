// THE REFRAIN: the sky-serpent whose body is the song. Part leafy sea-dragon, part ribbon, part French horn.
import { Px, canvas, rgb, mix, bayer, rng, hash, clamp, lerp } from '../art/px.js';

const TAU = Math.PI * 2, INK = '#130f2b', LX = 0.45, LY = -0.66, LZ = 0.6;
const frac = x => x - Math.floor(x), sm = u => { u = clamp(u); return u * u * (3 - 2 * u); };
const pk = new Map(), pack = h => { let v = pk.get(h); if (v === undefined) { const c = rgb(h); v = (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0; pk.set(h, v); } return v; };
const packs = a => a.map(pack), luma = h => { const c = rgb(h); return (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255; };

// Fixed colours of the creature itself. Everything else is borrowed from the places it has passed through.
const SKIN = packs(['#22264f', '#34517a', '#558590', '#8fbba6', '#cfe0b8', '#f8f4d4']);
const JAW = packs(['#2b2450', '#4a4a78', '#7f7a90', '#b3a596', '#dccba6', '#f6ebc6']);
const BRASS = packs(['#35142f', '#6e2c2c', '#a9582a', '#dd9433', '#ffcf5c', '#fff6c4']);
const MAW = packs(['#1c0b2c', '#3a1238', '#7a2246', '#c5484c', '#ff9a5a', '#ffe08a']);
const LEAF = packs(['#1b2350', '#1f4a6b', '#2b7d7c', '#5cb487', '#b5e08c', '#f1f7b4']);
export const THREADS = { pip: '#ff4a2e', moss: '#3f6cf0', wren: '#fff0d4' };
const RIBBONS = [['#5a1033', '#a81f35', '#ff4a2e', '#ff9560'], ['#1a1a5c', '#2b3fae', '#3f6cf0', '#86b4ff'], ['#6b2f63', '#c78ba0', '#fff0d4', '#fffdf2']].map(packs);

/** Colours for a stretch of body from either a kit palette or a section colour set. */
const colCache = new WeakMap();
function colours(P) {
  let c = colCache.get(P); if (c) return c;
  const main = P.main || P.accent || '#4b8f9c', own = !!P.main;
  let light = own ? P.light || mix(main, '#fff2c4', 0.55) : mix(main, P.light || '#fff2c4', 0.6), dark = own ? P.dark || mix(main, '#1a1446', 0.6) : mix(main, P.shadow || '#1a1446', 0.62);
  if (luma(dark) > luma(main) - 0.1) dark = mix(main, '#1a1446', 0.6); if (luma(light) < luma(main) + 0.1) light = mix(main, '#fff6d8', 0.6);
  let acc = (own ? P.accent : P.accent2) || '#ffcf5c'; const ra = rgb(acc), rm = rgb(main); if (Math.abs(ra[0] - rm[0]) + Math.abs(ra[1] - rm[1]) + Math.abs(ra[2] - rm[2]) < 90) acc = mix(acc, '#fff2b0', 0.6);
  const deep = mix(dark, INK, 0.45), bel = mix(light, '#fff1d2', 0.45);
  c = { main, light, dark, accent: acc, deep, back: packs([deep, dark, mix(dark, main, 0.55), main, mix(main, light, 0.5), light, mix(light, '#ffffff', 0.45)]),
    lit: packs([mix(acc, dark, 0.75), mix(acc, dark, 0.5), mix(acc, main, 0.3), acc, mix(acc, '#fff6d0', 0.35), mix(acc, '#fffbe6', 0.65), '#fffdf0']),
    belly: packs([mix(deep, bel, 0.12), mix(dark, bel, 0.25), mix(dark, bel, 0.5), mix(main, bel, 0.6), bel, mix(bel, '#ffffff', 0.45), '#fffdf2']) };
  colCache.set(P, c); return c;
}

/** Tiny software rasteriser: whole shapes are shaded as rounded solids lit from the upper right, then cut to hard tones. */
class Ras {
  constructor(w, h) { this.w = w = Math.ceil(w); this.h = h = Math.ceil(h); this.d = new Uint32Array(w * h); }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  dot(x, y, r, c) { if (r < 0.8) return this.set(x, y, c); for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if ((i - x) ** 2 + (j - y) ** 2 <= r * r + 0.3) this.set(i, j, c); }
  line(pts, c, t = 1) { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])))); for (let k = 0; k <= n; k++) { const x = lerp(a[0], b[0], k / n), y = lerp(a[1], b[1], k / n); if (t <= 1) this.set(x, y, c); else this.dot(x, y, t / 2, c); } } }
  outline(c) { const { w, h, d } = this, a = d.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!a[i] && ((x && a[i - 1]) || (x < w - 1 && a[i + 1]) || (y && a[i - w]) || (y < h - 1 && a[i + w]))) d[i] = c; } return this; }
  over(s, ox = 0, oy = 0) { for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const c = s.d[y * s.w + x]; if (c) this.set(x + ox, y + oy, c); } return this; }
  toPx(extra) { const p = new Px(canvas(this.w, this.h)), im = p.g.createImageData(this.w, this.h); new Uint32Array(im.data.buffer).set(this.d); p.g.putImageData(im, 0, 0); return Object.assign(p, extra); }
  /** Filled solid. pts in pixels. o: R bevel radius px, ramp, tex(x,y,lum)->lum | {c}, bias, edge */
  solid(pts, ramp, o = {}) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    x0 = Math.floor(x0) - 2; y0 = Math.floor(y0) - 2; const w = Math.ceil(x1) - x0 + 3, h = Math.ceil(y1) - y0 + 3, m = new Float32Array(w * h), N = pts.length;
    for (let y = 1; y < h - 1; y++) { const yy = y + y0 + 0.5, xs = []; for (let i = 0; i < N; i++) { const p = pts[i], q = pts[(i + 1) % N]; if (p[1] <= yy !== q[1] <= yy) xs.push(p[0] + ((yy - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); } xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) m[y * w + x - x0] = 99; }
    for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (m[i]) m[i] = Math.min(m[i], m[i - 1] + 1, m[i - w] + 1, m[i - w - 1] + 1.41, m[i - w + 1] + 1.41); }
    for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; if (m[i]) m[i] = Math.min(m[i], m[i + 1] + 1, m[i + w] + 1, m[i + w + 1] + 1.41, m[i + w - 1] + 1.41); }
    const R = Math.max(1.5, o.R || 6); let z = new Float32Array(w * h), b = new Float32Array(w * h); for (let i = 0; i < z.length; i++) { const u = Math.min(1, m[i] / R); z[i] = R * Math.sqrt(1 - (1 - u) ** 2); }
    const passes = R > 8 ? 4 : R > 3 ? 2 : 1; for (let k = 0; k < passes; k++) { for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; b[i] = (z[i] * 2 + z[i - 1] + z[i + 1] + z[i - w] + z[i + w]) / 6; } [z, b] = [b, z]; }
    const n = ramp.length, edge = o.edge;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (!m[i]) continue; const X = x + x0, Y = y + y0; if (X < 0 || Y < 0 || X >= this.w || Y >= this.h) continue;
      const nx = (z[i - 1] - z[i + 1]) / 2, ny = (z[i - w] - z[i + w]) / 2, q = 1 / Math.sqrt(nx * nx + ny * ny + 1); let l = (nx * LX + ny * LY + LZ) * q; l = 0.1 + 0.86 * Math.max(0, l) + (o.bias || 0);
      if (o.tex) { const r = o.tex(X, Y, l, m[i]); if (typeof r === 'object') { this.d[Y * this.w + X] = r.c; continue; } l = r; }
      if (edge !== undefined && m[i] <= 1.2 && l < 0.62) { this.d[Y * this.w + X] = edge; continue; }
      this.d[Y * this.w + X] = ramp[clamp(Math.floor(l * n + (R > 5 ? (bayer(X, Y) - 0.5) * 0.24 : 0)), 0, n - 1)];
    }
    return this;
  }
  /** Tube or ribbon along pts [{x,y,r}]: calls fn(i, u, v, lum, r, X, Y) with the true nearest point of the curve; later parts cover earlier ones. */
  sweep(pts, fn, reach = 3) {
    const { w, h } = this, S = new Float32Array(w * h).fill(-1e6), D = new Float32Array(w * h), I = new Int32Array(w * h).fill(-1), V = new Float32Array(w * h); let s = 0, bx0 = w, bx1 = 0, by0 = h, by1 = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-3, R = Math.max(a.r, b.r) + 0.5, X0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - R)), X1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x) + R)), Y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - R)), Y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y) + R));
      bx0 = Math.min(bx0, X0); bx1 = Math.max(bx1, X1); by0 = Math.min(by0, Y0); by1 = Math.max(by1, Y1);
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const ex = x - a.x, ey = y - a.y, t = clamp((ex * dx + ey * dy) / (L * L)), qx = ex - dx * t, qy = ey - dy * t, d = Math.sqrt(qx * qx + qy * qy), r = a.r + (b.r - a.r) * t; if (d > r + 0.3) continue; const k = y * w + x, far = S[k] < s - reach * r - 2; if (far || d < D[k]) { S[k] = s + t * L; D[k] = d; I[k] = i; V[k] = (qx * -dy + qy * dx >= 0 ? 1 : -1) * d / Math.max(0.6, r + 0.3); } }
      s += L;
    }
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { const k = y * w + x, i = I[k]; if (i < 0) continue; const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-3, v = V[k], l = 0.1 + 0.86 * Math.max(0, (-dy / L) * v * LX + (dx / L) * v * LY + Math.sqrt(Math.max(0, 1 - v * v)) * LZ), c = fn(i, S[k], v, l, a.r, x, y); if (c) this.d[k] = c; }
    return this;
  }
}

/** Catmull-Rom through points [[x,y,r?],...]. */
function spline(p, closed = false, n = 8) {
  const o = [], N = p.length, at = i => closed ? p[(i + N) % N] : p[clamp(i, 0, N - 1)];
  for (let i = 0; i < (closed ? N : N - 1); i++) for (let k = 0; k < n; k++) { const u = k / n, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), f = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u); o.push(b.length > 2 ? [f(0), f(1), f(2)] : [f(0), f(1)]); }
  if (!closed) o.push(p[N - 1].slice()); return o;
}
/** Pose: unit space (neck radius = 1, x forward, y toward the belly) to pixels. */
function pose(ox, oy, k, ang = 0, flip = 1) {
  const c = Math.cos(ang) * k, s = Math.sin(ang) * k, f = p => [ox + p[0] * c - p[1] * flip * s, oy + p[0] * s + p[1] * flip * c];
  return { k, f, F: a => a.map(f), T: a => a.map(p => { const q = f(p); return { x: q[0], y: q[1], r: Math.max(0.55, p[2] * k) }; }), inv: (x, y) => { const dx = x - ox, dy = y - oy; return [(dx * c + dy * s) / (k * k), (dy * c - dx * s) / (k * k) * flip]; } };
}
const tone = (ramp, l) => ramp[clamp(Math.floor(l * ramp.length), 0, ramp.length - 1)];
/** Polished brass: bright streak, dark band, warm bounce from below. */
const brass = (v, l) => tone(BRASS, l > 0.8 ? 0.99 : l > 0.62 ? 0.72 : l > 0.5 ? 0.6 : l > 0.36 ? 0.36 : l > 0.2 ? 0.18 : 0.3);
function tube(R, P, pts, n = 8) { const q = P.T(spline(pts, false, n)); R.sweep(q, (i, s, v, l, r) => Math.abs(v) * r > r - 0.75 && r > 2.2 && l < 0.6 ? BRASS[0] : brass(v, l), 2.2); }
function ribbon(R, P, pts, col, n = 10) { const q = P.T(spline(pts, false, n)); R.sweep(q, (i, s, v, l, r) => { const a = q[i], b = q[i + 1], t = Math.atan2(b.y - a.y, b.x - a.x), f = 0.5 + 0.5 * Math.sin(t * 2 + 0.7); return col[r > 1.6 && (1 - Math.abs(v)) * r < 1 ? (v < 0 ? 3 : 0) : f > 0.66 ? 3 : f > 0.28 ? 2 : 1]; }, 2); }
/** Flaring bell. end = where the rim sits, dir = opening direction (unit space), turn 0..1 = how far the mouth faces us. */
function bell(R, P, path, turn, rad, glow) {
  tube(R, P, path, 10); const e = path[path.length - 1], b = path[path.length - 2], L = Math.hypot(e[0] - b[0], e[1] - b[1]), dx = (e[0] - b[0]) / L, dy = (e[1] - b[1]) / L, el = (r, t, sh = 0) => P.F(Array.from({ length: 28 }, (_, i) => { const a = i / 28 * TAU, m = Math.cos(a) * r, q = Math.sin(a) * r * t; return [e[0] + dx * (q + sh) - dy * m, e[1] + dy * (q + sh) + dx * m]; }));
  R.solid(el(rad, turn), [BRASS[3], BRASS[4], BRASS[5]], { R: 2 }); if (P.k > 9) { R.solid(el(rad * 0.84, turn * 0.8), [BRASS[1], BRASS[2]], { R: 3 }); R.solid(el(rad * 0.62, turn * 0.7, -0.03), [MAW[0], MAW[1]], { R: 4 }); if (glow) R.solid(el(rad * 0.3, turn * 0.6, -0.06), [MAW[2], MAW[3]], { R: 3 }); } else R.solid(el(rad * 0.62, turn * 0.7), [MAW[1]], { R: 2 });
}
/** Leafy sea-dragon frond: a stalk that ends in soft lobes. */
function frond(R, P, x, y, a, len, ramp = LEAF) {
  const d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]], at = (u, v) => [x + d[0] * u * len + n[0] * v * len, y + d[1] * u * len + n[1] * v * len];
  R.solid(P.F(spline([at(-0.05, 0.05), at(0.3, 0.07), at(0.42, 0.3), at(0.62, 0.36), at(0.66, 0.14), at(0.84, 0.24), at(1.05, 0.04), at(0.84, -0.12), at(0.7, -0.1), at(0.6, -0.3), at(0.4, -0.26), at(0.3, -0.06), at(-0.05, -0.05)], true, 4)), ramp, { R: P.k * 0.09, edge: ramp[0] });
  if (P.k > 20) R.line(P.F([at(0, 0), at(0.75, 0.02)]), ramp[4]);
}

/** The face. g = age 0..1, open = jaw 0..1. Unit space origin is the neck joint. */
const EYE = g => [lerp(0.98, 1.08, g), lerp(-0.3, -0.42, g)];
function face(R, P, g, open = 0, blink = 0) {
  const k = P.k, big = k > 9, huge = k > 18, F = P.F, thin = Math.max(1, Math.round(k / 26)), mz = lerp(0.6, 1, g), M = a => a.map(p => [p[0] > 1.25 ? 1.25 + (p[0] - 1.25) * mz : p[0], p[1] < -1 ? p[1] * lerp(1.08, 1, g) : p[1], ...p.slice(2)]), hs = lerp(0.6, 1, g);
  // far horn and far ribbons sit behind the skull
  bell(R, P, [[0.55, -0.9, 0.1], [0.3, -1.45 * hs, 0.12], [-0.12, -1.95 * hs, 0.17], [-0.5, -2.25 * hs, 0.42 * hs]], 0.3, 0.52 * hs, false);
  if (huge) { const q = P.f([-0.1, -1.8]); for (let y = Math.max(0, q[1] - k * 1.4 | 0); y < Math.min(R.h, q[1] + k * 1.6); y++) for (let x = Math.max(0, q[0] - k * 1.4 | 0); x < Math.min(R.w, q[0] + k * 1.4); x++) { const i = y * R.w + x, j = BRASS.indexOf(R.d[i]); if (j > 1) R.d[i] = BRASS[j - 1]; } }
  ribbon(R, P, [[0.1, -0.8, 0.12], [-0.7, -0.62, 0.18], [-1.4, -0.86, 0.17], [-2.15, -0.52, 0.04]], RIBBONS[2]);
  // lower jaw swings from the hinge
  const ja = open * 0.52, H = [1.0, 0.42], J = a => M(a).map(p => { const x = p[0] - H[0], y = p[1] - H[1], w = sm((p[0] - 0.7) / 0.9) * ja; return [H[0] + x * Math.cos(w) - y * Math.sin(w), H[1] + x * Math.sin(w) + y * Math.cos(w)]; });
  if (open) {
    R.solid(F(spline([...M([[1.1, 0.1], [2, 0.1], [3.2, 0.2]]), ...J([[2.9, 0.5], [2.3, 0.62], [1.4, 0.6]])], true)), MAW, { R: k * 0.6, bias: -0.32, tex: (x, y, l) => { const u = P.inv(x, y); return l + 0.55 * clamp(1 - Math.hypot(u[0] - 1.35, (u[1] - 0.5) * 1.3) / 1.1) - 0.1; } });
    // baleen strung like a harp
    const n = huge ? 13 : big ? 7 : 0; for (let i = 0; i < n; i++) { const u = (i + 0.6) / n, x = 1.6 + u * 1.25, a = M([[x, 0.3]])[0], L = (0.2 + 0.3 * Math.sin(u * 2.6)) * open; R.line(F([a, [a[0] - 0.05, a[1] + 0.12 + L]]), i % 3 ? BRASS[4] : BRASS[5]); }
  }
  R.solid(F(spline(J([[-0.5, 0.35], [0.5, 0.2], [1.3, 0.38], [2.1, 0.42], [2.7, 0.4], [3.0, 0.5], [2.98, 0.76], [2.55, 0.94], [1.9, 1.06], [1.1, 1.2], [0.3, 1.16], [-0.5, 1.02]]), true)), JAW, { R: k * 0.42, edge: JAW[0], bias: 0.03, tex: (x, y, l) => { const u = P.inv(x, y); if (!open && u[0] > 0.9) l -= 0.22 * clamp((0.86 - u[1]) / 0.34); if (!big) return l; return u[0] < 1.6 && u[1] > 0.7 && frac(u[0] * 3.2 + u[1] * 0.9) * k / 3.2 < 1 ? l - 0.26 : l; } });
  // chin fronds: a beard of leaves
  if (big) { const a = J([[2.7, 0.88], [2.2, 1.0], [1.65, 1.1]]); if (huge) frond(R, P, a[2][0], a[2][1], 2.35, 0.55 + 0.2 * g); frond(R, P, a[1][0], a[1][1], 2.1 + ja * 0.4, 0.62 + 0.3 * g); frond(R, P, a[0][0], a[0][1], 1.85 + ja * 0.5, 0.55 + 0.25 * g); }
  // skull, soft brow, and the long muzzle that flares like a horn
  const E = EYE(g), er = lerp(0.48, 0.37, g);
  R.solid(F(spline(M([[0, -1.12], [0.55, -1.34], [1.05, -1.32], [1.5, -1.06], [2.0, -0.84], [2.55, -0.72], [3.05, -0.6], [3.45, -0.32], [3.62, 0.1], [3.5, 0.46], [3.18, 0.56], [2.8, 0.42], [2.3, 0.36], [1.8, 0.46], [1.42, 0.5], [1.15, 0.36], [0.95, 0.66], [0.45, 0.78], [0.1, 0.7], [-0.12, 0.86], [-0.34, 0.6], [-0.66, 0.62], [-0.56, 0.3], [-0.86, 0.12], [-0.62, -0.18], [-0.86, -0.42], [-0.58, -0.62], [-0.72, -0.9], [-0.42, -1.0]]), true)), SKIN, {
    R: k * 0.62, edge: SKIN[0], bias: 0.04, tex: (x, y, l) => {
      const u = P.inv(x, y), dx = u[0] - E[0], dy = u[1] - E[1], e = Math.hypot(dx, dy); if (e < er * 1.75) l -= 0.26 * (1 - e / (er * 1.75)) + (dy > 0 ? 0 : 0.03);
      if (big && u[0] < 0.62 - 0.35 * u[1] * u[1]) { const row = Math.floor((u[1] + 1.3) / 0.3), fy = frac((u[1] + 1.3) / 0.3) - 0.5, fx = frac(u[0] / 0.36 + (row & 1) * 0.5 - fy * fy * 1.4); l += fx * 0.36 * k < 1.1 ? -0.24 : fx < 0.45 ? 0.05 : -0.05; }
      return l - 0.05 * sm((-u[0] + 0.5) / 1.1);
    }
  });
  // the smile, the lip and age lines
  const lip = F(spline(M([[3.3, 0.55], [3.05, 0.53], [2.75, 0.42], [2.3, 0.37], [1.85, 0.46], [1.5, 0.5], [1.26, 0.38], [1.14, 0.14]]), false, 8)); R.line(lip, SKIN[0], thin);
  if (huge) { for (const [r, a0, a1] of [[1.42, 0.5, 2.0], [1.78, 0.75, 1.85]]) R.line(F(Array.from({ length: 12 }, (_, i) => { const a = lerp(a0, a1, i / 11); return [E[0] + Math.cos(a) * er * r, E[1] + Math.sin(a) * er * r]; })), SKIN[1]); for (const x of [2.1, 2.4]) R.line(F(spline([[x, -0.62 + (x - 2.1) * 0.3], [x + 0.07, -0.46 + (x - 2.1) * 0.3], [x + 0.02, -0.3 + (x - 2.1) * 0.3]])), SKIN[3]); }
  // tone holes down the muzzle, the last one is the nostril
  const holes = big ? [[1.92, 0.04, 0.05], [2.28, 0.0, 0.06], [2.66, 0.02, 0.07], [3.2, -0.06, 0.12]] : [[3.24, -0.05, 0.12]]; M(holes).forEach((p, i) => { const q = P.f(p), r = p[2] * k; if (huge && i < 3) R.dot(q[0], q[1], r + 1.2, BRASS[i ? 3 : 2]); R.dot(q[0], q[1], Math.max(0.5, r), i < 3 ? pack('#4a1c3a') : SKIN[0]); if (huge && i < 3) R.set(q[0] - r * 0.3, q[1] + r * 0.4, MAW[3]); });
  // eye: gold iris ringed like a record, wide level pupil, heavy kind lid
  const c = P.f(E), r = er * k;
  if (r < 4) { R.dot(c[0], c[1], r, pack('#ffd75e')); R.dot(c[0] + 0.3, c[1] + 0.3, r * 0.62, pack(INK)); R.set(c[0] + r * 0.4, c[1] - r * 0.35, pack('#ffffff')); }
  else {
    const el = (a, b, ox = 0, oy = 0) => F(Array.from({ length: 24 }, (_, i) => [E[0] + ox + Math.cos(i / 24 * TAU) * er * a, E[1] + oy + Math.sin(i / 24 * TAU) * er * b]));
    R.solid(el(1.16, 1.08), [SKIN[0]], { R: 1 }); const IR = packs(['#5b2438', '#a8472f', '#e58b2f', '#ffc64a', '#ffe98c']);
    R.solid(el(1, 0.92), IR, { R: 1, tex: (x, y) => { const u = P.inv(x, y), dx = (u[0] - E[0]) / er, dy = (u[1] - E[1]) / er, d = Math.hypot(dx, dy); return { c: IR[clamp(Math.floor(1.1 + 2.3 * (0.5 + dy * 0.75 - dx * 0.35) + (huge && Math.floor(d * r / 1.6) & 1 ? 0.5 : 0) + (d > 0.86 ? -1.6 : 0)), 0, 4)] }; } });
    R.solid(el(0.56, 0.4, 0.04, 0.03), [pack('#150b26')], { R: 1 }); R.dot(...P.f([E[0] + er * 0.36, E[1] - er * 0.28]), Math.max(0.6, r * 0.17), pack('#ffffff')); R.dot(...P.f([E[0] - er * 0.32, E[1] + er * 0.36]), Math.max(0.4, r * 0.08), pack('#ffe9b0'));
    const ly = lerp(-0.3, -0.12, g) + blink * 0.9; R.solid(F(spline([[E[0] - er * 1.36, E[1] + er * 0.42], [E[0] - er * 1.05, E[1] - er * 0.7], [E[0] - er * 0.1, E[1] - er * 1.36], [E[0] + er * 0.9, E[1] - er * 1.12], [E[0] + er * 1.25, E[1] - er * 0.3], [E[0] + er * 0.78, E[1] + er * (ly - 0.5)], [E[0], E[1] + er * (ly - 0.5)], [E[0] - er * 0.72, E[1] + er * (ly - 0.1)]], true, 6)), SKIN, { R: r * 0.36, bias: 0.05, edge: SKIN[1] });
    R.line(F(spline([[E[0] - er * 1.36, E[1] + er * 0.5], [E[0] - er * 0.75, E[1] + er * (ly - 0.06)], [E[0], E[1] + er * (ly - 0.46)], [E[0] + er * 0.75, E[1] + er * (ly - 0.46)], [E[0] + er * 1.1, E[1] - er * 0.1]])), pack(INK), thin);
  }
  // near side brass: a coil worn as an ear, opening into the great back-swept bell
  const cx = 0.02, cy = -0.12, cr = 0.44; if (big) { const co = []; for (let i = 0; i <= 26; i++) { const a = 0.6 + i / 26 * TAU * 1.35, q = cr * lerp(0.42, 1, i / 26); co.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q, lerp(0.05, 0.1, i / 26)]); } const e = co[26]; bell(R, P, [[-0.05, -0.55, 0.1], [-0.45, -0.98 * lerp(0.9, 1, g), 0.12], [-0.92, -1.42 * hs, 0.17], [-1.36, -1.72 * hs, 0.3 * hs], [-1.62, -1.86 * hs, 0.66 * hs]], 0.36, 0.76 * hs, true); tube(R, P, co, 2); R.dot(...P.f([cx, cy]), k * 0.09, BRASS[5]); if (huge) for (const [x, y] of [[-0.45, -0.98 * lerp(0.9, 1, g)], [-0.72, -1.22 * hs]]) { const n = [0.68, -0.73]; tube(R, P, [[x - n[0] * 0.17, y - n[1] * 0.17, 0.045], [x + n[0] * 0.17, y + n[1] * 0.17, 0.045]], 3); } }
  else bell(R, P, [[0, -0.7, 0.16], [-0.5, -1.05, 0.2], [-0.95, -1.35, 0.42]], 0.36, 0.55, false);
  // brow leaf and the staff of long moustache
  if (big) { frond(R, P, 0.98, -1.26, -2.05, 0.5 + 0.2 * g); if (huge) frond(R, P, 1.28, -1.16, -1.5, 0.38 + 0.12 * g); }
  // near ribbons: the three performers' paths, worn as a mane
  ribbon(R, P, [[-0.15, 0.62, 0.1], [-0.75, 0.78, 0.17], [-1.3, 0.46, 0.18], [-2.0, 0.72, 0.04]], RIBBONS[1]); ribbon(R, P, [[-0.1, 0.42, 0.1], [-0.8, 0.28, 0.18], [-1.45, -0.1, 0.16], [-2.12, 0.12, 0.04]], RIBBONS[0]);
}
const HEADK = [6, 13, 23, 36];
function headSprite(size, open) {
  const k = HEADK[size], g = size / 3, ox = Math.ceil(k * 2.32) + 2, oy = Math.ceil(k * 2.85) + 2, R = new Ras(ox + k * (1.4 + 2.42 * lerp(0.6, 1, g)) + 3, oy + k * 2.6 + 2); face(R, pose(ox, oy, k), g, open); R.outline(pack(INK));
  const e = EYE(g); return R.toPx({ neckX: ox, neckY: oy, eyeX: Math.round(ox + e[0] * k), eyeY: Math.round(oy + e[1] * k), neckR: k, mouthX: Math.round(ox + (1.25 + 2.1 * lerp(0.6, 1, g)) * k), mouthY: Math.round(oy + 0.3 * k) });
}
/** Seen from behind and above, flying away: we look down the throats of its two bells. */
function headBackSprite() {
  const k = 34, ox = 104, oy = 92, R = new Ras(208, 172), P = pose(ox, oy, k), F = P.F, both = f => { f(-1); f(1); };
  const hideBack = (x, y, l) => { const u = P.inv(x, y); if (u[1] < -0.62 - 0.35 * u[0] * u[0]) return l + 0.02; const row = Math.floor((u[1] + 1) / 0.3), fx = frac(u[0] / 0.42 + (row & 1) * 0.5) - 0.5, fy = frac((u[1] + 1) / 0.3 + fx * fx * 1.7); return l + (fy * 0.3 * k < 1.2 ? -0.26 : fy < 0.5 ? 0.05 : -0.06) - 0.05; };
  R.solid(F(spline([[0.72, -0.6], [0.8, 0.5], [0.96, 2.6], [-0.96, 2.6], [-0.8, 0.5], [-0.72, -0.6]], true)), SKIN, { R: k * 0.7, edge: SKIN[0], bias: -0.08, tex: hideBack });
  both(s => { frond(R, P, s * 0.5, -1.85, s > 0 ? -0.5 : Math.PI + 0.5, 0.75); frond(R, P, s * 0.6, -1.6, s > 0 ? 0.0 : Math.PI, 0.6); });
  R.solid(F(spline([[0, -2.18], [0.4, -2.12], [0.62, -1.9], [0.66, -1.62], [0.8, -1.35], [1.12, -0.95], [1.24, -0.45], [1.08, 0.0], [0.86, 0.12], [0.7, 0.42], [0.42, 0.2], [0.24, 0.58], [0, 0.32], [-0.24, 0.58], [-0.42, 0.2], [-0.7, 0.42], [-0.86, 0.12], [-1.08, 0.0], [-1.24, -0.45], [-1.12, -0.95], [-0.8, -1.35], [-0.66, -1.62], [-0.62, -1.9], [-0.4, -2.12]], true)), SKIN, { R: k * 0.75, edge: SKIN[0], tex: hideBack });
  both(s => { for (const [i, y] of [[0, -1.78], [1, -1.5]]) { const q = P.f([s * (0.5 + i * 0.05), y]); R.dot(...q, 2.6, BRASS[3]); R.dot(...q, 1.3, pack('#4a1c3a')); } });
  both(s => { R.dot(...P.f([s * 1.12, -0.98]), 8, pack(INK)); R.dot(...P.f([s * 1.14, -1.0]), 7, pack('#ffc64a')); R.dot(...P.f([s * 1.2, -1.08]), 3.4, pack('#150b26')); R.solid(F(spline([[s * 0.72, -1.3], [s * 1.06, -1.28], [s * 1.36, -0.98], [s * 1.24, -0.92], [s * 1.1, -0.74], [s * 1.24, -0.62], [s * 0.94, -0.56], [s * 0.7, -0.8]], true)), SKIN, { R: 7, edge: SKIN[0], bias: 0.06 }); frond(R, P, s * 0.5, -1.12, s > 0 ? -1.2 : Math.PI + 1.2, 0.5); });
  R.line(F(spline([[-0.34, -1.02], [0, -1.12], [0.34, -1.02]])), SKIN[2]); R.line(F(spline([[-0.26, -1.3], [0, -1.4], [0.26, -1.3]])), SKIN[2]);
  // spine of small fins down the neck, then the ribbons
  for (let i = 0; i < 4; i++) { const y = 2.35 - i * 0.55, q = 0.2 - i * 0.022; R.solid(F([[-q, y], [0, y - 0.62], [q, y], [0, y + 0.16]]), BRASS, { R: 5, edge: BRASS[0] }); }
  both(s => { ribbon(R, P, [[s * 0.72, -0.1, 0.09], [s * 0.98, 0.45, 0.16], [s * 0.72, 1.1, 0.17], [s * 1.2, 1.7, 0.14], [s * 1.08, 2.25, 0.04]], RIBBONS[s < 0 ? 0 : 1]); });
  ribbon(R, P, [[0, -0.5, 0.06], [-0.14, 0.05, 0.12], [0.18, 0.6, 0.14], [-0.14, 1.2, 0.13], [0.1, 1.9, 0.04]], RIBBONS[2]);
  both(s => { bell(R, P, [[s * 0.5, -0.3, 0.11], [s * 0.98, -0.42, 0.13], [s * 1.5, -0.2, 0.2], [s * 1.95, 0.32, 0.5]], 0.74, 0.86, true); });
  R.outline(pack(INK)); return R.toPx({ neckX: ox, neckY: oy + Math.round(2.2 * k), eyeX: ox + Math.round(1.2 * k), eyeY: oy - Math.round(0.72 * k), neckR: k, rideX: ox, rideY: oy - Math.round(0.4 * k) });
}

// ---- body ----
const ROWS = 6, SPLIT = 0.06, SCALE = 0.62; // scale length in body radii
/** Colour of one point of hide. a = angle round the body -1 back .. 1 belly, ph = scale phase, e(row, cell) harmony 0..1 */
function hide(C, v, ph, l, r, e) {
  const a = Math.asin(clamp(v, -1, 1)) * 2 / Math.PI, px = SCALE * r;
  if (a < SPLIT) {
    const q = (a + 1) / (1 + SPLIT) * ROWS, row = Math.min(ROWS - 1, Math.floor(q)), fy = q - row - 0.5, z = ph + (row & 1) * 0.5 - fy * fy * 1.5, cell = Math.floor(z), fx = z - cell, on = e(row, cell); let i = l * 5.6 + (on - 0.5) * 1.7;
    if (r > 4.5) i += fx * px < 1.05 ? -1.9 : fx < 0.42 ? 0.35 : fx > 0.82 ? -0.75 : 0;
    return (on > 0.93 ? C.lit : C.back)[clamp(Math.floor(i), 0, 6)];
  }
  const f = frac(ph * 1.0 + (a - SPLIT) * (a - SPLIT) * 0.5); let i = l * 5.4 + 1.5; if ((a - SPLIT) * r * 1.5 < 1.1) return C.back[0]; if (r > 4) i += f * px < 1.05 ? -2 : f > 0.8 ? -0.6 : f < 0.35 ? 0.3 : 0; return C.belly[clamp(Math.floor(i), 0, 6)];
}
const BEAD = [12, 26, 48, 80], beadCache = new Map();
/** One bead. Draw tail to head; only its rear sliver stays visible, so the scale tips live on the left edge. o.chroma lights the rows. */
function seg(P, i, size, o = {}) {
  const C = colours(P), n = ((i % 24) + 24) % 24, key = o.chroma ? null : [C.main, C.dark, C.light, C.accent, n, size].join(); if (key && beadCache.has(key)) return beadCache.get(key);
  const H = BEAD[size], r = H / 2, W = Math.round(SCALE * r / 0.3), R = new Ras(W, H), ring = n % 8 === 4, step = SCALE * r;
  for (let y = 0; y < H; y++) { const v = (y + 0.5 - r) / r, a = Math.asin(v) * 2 / Math.PI, q = (a + 1) / (1 + SPLIT) * ROWS, fy = a < SPLIT ? frac(q) - 0.5 : 0, row = Math.floor(q), l = 0.1 + 0.86 * Math.max(0, v * LY + Math.sqrt(1 - v * v) * LZ), odd = a < SPLIT ? (row & 1) * 0.5 : 0.25, in0 = Math.round((1 - Math.sqrt(1 - Math.abs(v) ** 5)) * r * 0.5), x0 = Math.round((fy * fy * 1.5 + odd * 0.7 + (a >= SPLIT ? (a - SPLIT) ** 2 * 0.3 : 0)) * step * 0.6);
    for (let x = Math.max(in0, x0); x < W - in0; x++) {
      const ew = size > 1 ? 2 : 1, edge = y < ew || y >= H - ew; let c; if (edge) c = pack(INK);
      else if (ring) { const u = (x - x0) / step; c = u < 0.08 || (u > 0.46 && u < 0.54) ? BRASS[1] : u < 1 ? tone(BRASS, l * 0.92 + (frac(u * 2) < 0.4 ? 0.08 : -0.1) + (v > 0.82 ? 0.14 : 0)) : BRASS[0]; }
      else { const u = (x - x0) / step, e = o.chroma ? rowEnergy(o.chroma, row) : hash(n, row, 7) > 0.86 ? 0.95 : 0.3 + 0.3 * hash(n, row, 3); let t = l * 5.6; if (a < SPLIT) { t += (e - 0.5) * 1.5 + (x === x0 && r > 8 ? -2 : u < 0.4 ? 0.4 : u > 1 ? -1.2 : 0); c = (e > 0.9 ? C.lit : C.back)[clamp(Math.floor(t), 0, 6)]; } else c = (a - SPLIT) * r * 1.5 < 1.1 ? C.back[0] : C.belly[clamp(Math.floor(l * 5.4 + 1.5 + (x === x0 ? -2 : u < 0.4 ? 0.3 : 0)), 0, 6)]; }
      R.d[y * W + x] = c;
    } }
  const p = R.toPx({ ax: Math.round(W / 2), ay: Math.round(H / 2), step }); if (key) beadCache.set(key, p); return p;
}
/** Six rows, each a neighbouring pair on the circle of fifths. */
const rowEnergy = (c, row) => { const a = (row * 2 * 7) % 12, b = ((row * 2 + 1) * 7) % 12; let m = 1e-6; for (let i = 0; i < 12; i++) m = Math.max(m, c[i]); return Math.max(c[a], c[b]) / m; };

/** A webbed fan with brass ribs, swept toward the tail. */
function finInto(R, P, C, len, plain) {
  const tip = [-len * 1.02, -len], back = [[-len * 0.7, -len * 0.62], [-len * 0.86, -len * 0.4], [-len * 0.56, -len * 0.2], [-0.5, 0.12]], front = spline([[0.42, 0.12], [len * 0.12, -len * 0.42], [-len * 0.3, -len * 0.8], tip], false, 5), web = spline([tip, ...back], false, 4);
  if (plain) { R.solid(P.F([...front, ...web]), C.back.slice(1, 6), { R: 2, bias: 0.05 }); R.line(P.F(front), BRASS[4]); return; }
  R.solid(P.F([...front, ...web]), C.back.slice(1), { R: P.k * 0.16, edge: pack(C.deep), tex: (x, y, l) => { const u = P.inv(x, y), d = Math.hypot(u[0], u[1]) / len; return l - 0.24 + 0.36 * clamp(d - 0.1) + (frac((Math.atan2(-u[1], u[0] - 0.4) - 1.5) * 4.2) < 0.5 / (d * 2 + 0.4) * 0.6 ? -0.13 : 0); } });
  for (const e of [back[0], back[1]]) R.line(P.F(spline([[-0.05, 0], [e[0] * 0.42, e[1] * 0.75], e])), C.back[6]); tube(R, P, front.map((q, i) => [q[0], q[1], lerp(0.1, 0.03, i / (front.length - 1))]), 1);
}
function fin(P0, size) { const k = BEAD[size] / 2, w = Math.ceil(k * 2.1) + 4, h = Math.ceil(k * 1.35) + 4, R = new Ras(w, h), ox = Math.round(w * 0.72), oy = h - Math.ceil(k * 0.14) - 2; finInto(R, pose(ox, oy, k), colours(P0), 1.15); R.outline(pack(INK)); return R.toPx({ ax: ox, ay: oy }); }
/** The tail is a lyre: two curling arms, strings between, ribbons streaming off. Unit origin is the last body point, x forward. */
function tailInto(R, P, C, base = 0.5) {
  const k = P.k, B = C ? C.back : SKIN; ribbon(R, P, [[-0.5, 0, 0.1], [-1.5, 0.15, 0.16], [-2.3, -0.2, 0.16], [-3.25, 0.1, 0.03]], RIBBONS[2]); ribbon(R, P, [[-0.5, 0.05, 0.1], [-1.4, 0.55, 0.15], [-2.3, 0.4, 0.15], [-3.05, 0.85, 0.03]], RIBBONS[1]); ribbon(R, P, [[-0.5, -0.05, 0.1], [-1.4, -0.35, 0.15], [-2.2, -0.72, 0.15], [-3.05, -0.5, 0.03]], RIBBONS[0]);
  for (const s of [-1, 1]) { const q = P.T(spline([[0.25, s * 0.1 * base, base], [-0.35, s * 0.42 * Math.min(1, base + 0.5), lerp(base, 0.34, 0.6)], [-1.0, s * 1.02, 0.26], [-1.7, s * 1.02, 0.2], [-2.02, s * 0.62, 0.15], [-1.78, s * 0.42, 0.1], [-1.62, s * 0.58, 0.04]], false, 8)); R.sweep(q, (i, d, v, l, r) => (1 - Math.abs(v)) * r < 0.8 && l < 0.55 ? B[0] : tone(B, l + 0.05), 2); }
  if (k > 8) { tube(R, P, [[-1.3, -1.0, 0.07], [-1.38, 0, 0.09], [-1.3, 1.0, 0.07]], 6); const n = k > 18 ? 5 : 3; for (let i = 0; i < n; i++) { const y = lerp(-0.42, 0.42, i / (n - 1)); R.line(P.F([[-0.5 + Math.abs(y) * 0.2, y * 0.6], [-1.36, y]]), BRASS[4]); } }
}
function tail(size) { const k = BEAD[size] / 2 * 0.72, w = Math.ceil(k * 4.2) + 4, h = Math.ceil(k * 2.7) + 4, R = new Ras(w, h), ox = w - Math.ceil(k * 0.8) - 2, oy = h >> 1; tailInto(R, pose(ox, oy, k), null); R.outline(pack(INK)); return R.toPx({ ax: ox, ay: oy }); }

/** Shared painter. path = [{x,y,r,C,chroma?,th?:[a,b,c]}] tail to head, dense. spines = [{i, s}]. */
function paintBody(R, path, o = {}) {
  const fl = o.flip ? -1 : 1, n = path.length, ph = new Float32Array(n), dir = i => { const a = path[clamp(i - 1, 0, n - 1)], b = path[clamp(i + 1, 0, n - 1)]; return Math.atan2(b.y - a.y, b.x - a.x); }; for (let i = 1; i < n; i++) ph[i] = ph[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) / (SCALE * Math.max(2.5, (path[i].r + path[i - 1].r) / 2));
  const cellAt = new Int32Array(Math.ceil(ph[n - 1]) + 4); for (let i = 0, c = 0; i < n; i++) while (c < ph[i] + 1 && c < cellAt.length) cellAt[c++] = i;
  const L = new Ras(R.w, R.h), ink = pack(INK), tk = o.tailK || Math.max(2.5, path[0].r) * 1.5; if (o.tail !== false) { tailInto(L, pose(path[0].x, path[0].y, tk, dir(0), fl), path[0].C, clamp(path[0].r / tk, 0.12, 0.6)); L.outline(ink); }
  for (const q of o.spines || []) { const p = path[q.i], a = dir(q.i), len = q.s, S = pose(p.x + Math.sin(a) * p.r * 0.82 * fl, p.y - Math.cos(a) * p.r * 0.82 * fl, Math.max(4, p.r), a, fl); finInto(L, S, p.C, len, p.r * len < 13); } if (o.spines) L.outline(ink);
  R.over(L); const T = packs([THREADS.pip, THREADS.moss, THREADS.wren]), TB = [-0.12, 0.16, 0.44], cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  R.sweep(path, (i, s, v, l, r) => {
    if ((1 - Math.abs(v)) * r < 0.9) return ink; v *= fl; const p = path[i], u = i + 1 < n ? clamp((s - cum[i]) / (cum[i + 1] - cum[i] || 1)) : 0, f = lerp(ph[i], ph[Math.min(n - 1, i + 1)], u);
    if (p.th) for (let k = 0; k < 3; k++) { const c = Math.sin((TB[k] + 0.24 * (p.th[k] - 0.5) * 2) * 1.45) * 0.86, d = (v - c) * r; if (Math.abs(d) < 0.62) return T[k]; if (d > 0 && d < 1.5) return v > 0.12 ? p.C.belly[1] : p.C.back[0]; }
    // palettes interlock scale by scale where two places meet
    const j = clamp(i + Math.round((hash(Math.floor(f), Math.floor((v + 1) * 4), 5) - 0.5) * (o.blend || 0)), 0, n - 1);
    return hide(path[j].C, v, f, l, r, (row, cell) => { const q = path[cellAt[clamp(cell + 1, 0, cellAt.length - 1)]]; return q.chroma ? rowEnergy(q.chroma, row) : hash(cell, row, 7) > 0.88 ? 0.95 : 0.3 + 0.3 * hash(cell, row, 3); });
  }, 1.9);
  return { dir };
}
/** Paint a whole creature along pts [{x,y,r,palette,power}] (tail to head) into p. o: {head, tail, open, headScale, age} */
export function drawBody(p, pts, o = {}) {
  if (pts.length < 2) return p; const path = [], spines = []; let next = 0, run = 0;
  for (let i = 0; i + 1 < pts.length; i++) { const at = j => pts[clamp(j, 0, pts.length - 1)], A = at(i - 1), a = at(i), b = at(i + 1), B = at(i + 2), L = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(L / 2)); for (let k = 0; k < m; k++) { const u = k / m, cr = f => 0.5 * (2 * a[f] + (b[f] - A[f]) * u + (2 * A[f] - 5 * a[f] + 4 * b[f] - B[f]) * u * u + (3 * a[f] - A[f] - 3 * b[f] + B[f]) * u * u * u), r = lerp(a.r, b.r, u); run += L / m; const pw = lerp(a.power || 0, b.power || 0, u); if (pw > 0.35 && run > next && i > 0) { spines.push({ i: path.length, s: 0.45 + pw * 0.75 }); next = run + r * lerp(2.6, 1.5, pw); } path.push({ x: cr('x'), y: cr('y'), r, C: colours(u < 0.5 ? a.palette : b.palette) }); } }
  const flip = o.flip ?? pts[pts.length - 1].x < pts[0].x, R = new Ras(p.w, p.h), { dir } = paintBody(R, path, { flip, spines, tail: o.tail, blend: 12 }), e = path[path.length - 1];
  if (o.head !== false) { const H = new Ras(p.w, p.h), k = e.r * (o.headScale || 1.08), a = dir(path.length - 1); face(H, pose(e.x, e.y, k, a, flip ? -1 : 1), o.age ?? clamp((k - 6) / 34), o.open || 0); H.outline(pack(INK)); R.over(H); }
  return p.draw(R.toPx(), 0, 0);
}
export function buildRefrain(o = {}) {
  beadCache.clear(); return { head: [0, 1, 2, 3].map(i => headSprite(i, 0)), headOpen: [0, 1, 2, 3].map(i => headSprite(i, 1)), headBack: headBackSprite(), seg, fin, tail, beadHeights: BEAD };
}

// ---- lettering: thick stems and hairline joins, after engraved music titles. Nine rows, any width. ----
const G = {}; const def = s => s.trim().split('\n').reduce((rows, l) => { const t = l.trim(); if (t.startsWith('=')) rows.keys = t.slice(1).trim().split(/\s+/); else rows.push(t.split(/\s+/)); if (rows.length === 9) { rows.keys.forEach((k, i) => { G[k] = rows.map(r => r[i]); }); rows.length = 0; } return rows; }, []);
def(`
= A B C D E F G H I
...##... #####.. ..####. #####.. ####### ####### ..####. ##...## ####
...##... ##..##. .##..## ##..##. ##....# ##....# .##..## ##...## .##.
..#.##.. ##..##. ##....# ##...## ##..... ##..... ##....# ##...## .##.
..#.##.. ##..#.. ##..... ##...## ##..#.. ##..#.. ##..... ##...## .##.
..#.##.. #####.. ##..... ##...## #####.. #####.. ##.#### ####### .##.
.#####.. ##...#. ##..... ##...## ##..#.. ##..#.. ##...## ##...## .##.
.#...##. ##...## ##....# ##...## ##..... ##..... ##...## ##...## .##.
.#...##. ##...## .##..## ##..##. ##....# ##..... .##..## ##...## .##.
##..#### ######. ..####. #####.. ####### ####... ..###.# ##...## ####
= J K L M N O P Q R
...#### ##..### ####... ##.....## ##...## ..###.. ######. ..###.. ######..
....##. ##...#. .##.... ###...### ###..#. .##.##. ##...## .##.##. ##...##.
....##. ##..#.. .##.... ###...### ####.#. ##...## ##...## ##...## ##...##.
....##. ##.#... .##.... #.##.#.## #.##.#. ##...## ##...## ##...## ##...##.
....##. ####... .##.... #.##.#.## #.##.#. ##...## ######. ##...## ######..
....##. ##.##.. .##.... #..##..## #..###. ##...## ##..... ##...##. ##.##...
#...##. ##..##. .##...# #..##..## #..###. ##...## ##..... ##.#.##. ##..##..
##..##. ##..##. .##...# #......## #...##. .##.##. ##..... .##.##.. ##..##..
.####.. ##...## ####### ##....### ##..##. ..###.. ####... ..##.### ##...###
= S T U V W X Y Z &
..###.# ######## ###..## ###..## ##..##..# ###..## ###..## ####### ..###...
.##..## #..##..# .##..#. .##..#. .#..##..# .##..#. .##..#. #...##. .##.#...
##....# ...##... .##..#. .##..#. .##.###.# ..##.#. .##..#. ....##. .##.#...
###.... ...##... .##..#. .##..#. .##.#.#.# ..###.. ..##.#. ...##.. ..##....
.#####. ...##... .##..#. ..##.#. .##.#.##. ...##.. ..###.. ...##.. .####.##
...#### ...##... .##..#. ..##.#. .####.##. ..###.. ...##.. ..##... ##..##.#
#....## ...##... .##..#. ..####. ..##..##. .#.##.. ...##.. .##.... ##...##.
##..##. ...##... .##..#. ...##.. ..##..##. .#..##. ...##.. .##...# .##..###
#.###.. ..####.. ..###.. ...##.. ..#...#.. ##..### ..####. ####### ..###..#
= 0 1 2 3 4 5 6 7 8 9
..###.. ..##. .#####. .#####. ....##. ######. ..####. ####### ..###.. ..###..
.##.##. .###. ##..##. #...##. ...###. ##..... .##..#. #....#. .##.##. .##.##.
##...## #.##. #...##. ....##. ..#.##. ##..... ##..... ....##. ##...## ##...##
##...## ..##. ....##. ...##.. ..#.##. #####.. ##.##.. ....#.. .##.##. ##...##
##...## ..##. ...##.. ..####. .#..##. #...##. ###.##. ...##.. ..###.. .##.###
##...## ..##. ..##... ....##. #...##. ....##. ##...## ...##.. .##.##. ..##.##
##...## ..##. .##.... #....## ####### #...##. ##...## ..##... ##...## .....##
.##.##. ..##. ##....# ##..##. ....##. ##..##. .##.##. ..##... .##.##. .#..##.
..###.. .#### ####### .####.. ...#### .####.. ..###.. ..##... ..###.. .####..
= . , ! ? ' " - : ; ( ) / + # * = _ @ % ~
.. ... .## .#####. ## ##.## ..... .. ... ..## ##.. .....# ....... ..#..#. ..... ...... ...... ..####. ##...# .......
.. ... .## ##...## ## ##.## ..... .. ... .##. .##. ....## ....... ..#..#. #.#.# ...... ...... .#....# ##..#. .......
.. ... .## #....## .# .#..# ..... ## .## .##. .##. ....#. ...#... .###### .###. ...... ...... #..##.# ...#.. .......
.. ... .## ....##. #. #..#. ..... ## .## ##.. ..## ...##. ...#... ..#..#. ##### ###### ...... #.#.#.# ...#.. .##...#
.. ... .#. ...##.. .. ..... ##### .. ... ##.. ..## ...#.. .#####. ..#..#. .###. ...... ...... #.#.#.# ..#... #..##..
.. ... .#. ...#... .. ..... ##### .. ... ##.. ..## ..##.. ...#... .#..#.. #.#.# ###### ...... #..###. ..#... .......
.. ... ... ....... .. ..... ..... .. .## .##. .##. ..#... ...#... ######. ..... ...... ...... .#..... .#..## .......
## .## .## ...##.. .. ..... ..... ## .## .##. .##. .##... ....... .#..#.. ..... ...... ...... .##..#. .#..## .......
## .#. .## ...##.. .. ..... ..... ## .#. ..## ##.. .#.... ....... .#..#.. ..... ...... ###### ..####. #..... .......
`); G[' '] = Array(9).fill('...'); G['['] = G['(']; G[']'] = G[')']; G['\u2019'] = G['\u2018'] = G["'"]; G['\u201c'] = G['\u201d'] = G['"']; G['\u2013'] = G['\u2014'] = G['-']; G['|'] = Array(9).fill('##');
const TINY = {}; for (const [k, v] of Object.entries({ A: '25755', B: 'wuwuw', C: '74447', D: 'wuuuw', E: '74647', F: '74644', G: '74557', H: '55755', I: '72227', J: '11157', K: '55655', L: '44447', M: '57755', N: '65555', O: '75557', P: '75744', Q: '75571', R: '75655', S: '74717', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247', 0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71111', 8: '75757', 9: '75717', ':': '02020', '.': '00002', ',': '00024', '-': '00700', '/': '11244', "'": '22000', '+': '02720', '%': '51245', '(': '12221', ')': '42224', '!': '22202', '?': '71302', '&': '25256', ' ': '00000', '\u00b7': '00200' })) TINY[k] = [...v].map(c => c === 'u' ? 5 : c === 'v' ? 7 : c === 'w' ? 6 : +c);
/** Tiny caption, 3x5 letters spaced wide. Returns width. */
function tiny(R, s, x, y, c, gap = 2) { for (const ch of s.toUpperCase()) { const g = TINY[ch] || TINY['.']; if (R) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j] >> (2 - i) & 1) R.set(x + i, y + j, c); x += 3 + gap; } return x - gap; }
/** Any character outside the hand-made set is taken from the system face, cut to one bit. */
function glyph(ch) {
  let g = G[ch] || G[ch.toUpperCase()] || G[ch.normalize('NFD')[0].toUpperCase()]; if (g) return g; const c = canvas(16, 14), q = c.getContext('2d', { willReadFrequently: true }); q.font = 'bold 11px sans-serif'; q.textBaseline = 'alphabetic'; q.fillText(ch, 1, 10); const w = clamp(Math.ceil(q.measureText(ch).width), 3, 14), d = q.getImageData(1, 1, w, 9).data;
  return (G[ch] = Array.from({ length: 9 }, (_, y) => Array.from({ length: w }, (_, x) => d[(y * w + x) * 4 + 3] > 110 ? '#' : '.').join('')));
}
/** One line of lettering as a bit mask, enlarged with corner-aware doubling so it keeps the native pixel size. */
function letter(s, scale) {
  const gs = [...s].map(glyph), w = gs.reduce((a, g) => a + g[0].length + 1, 1); let m = { w: w + 1, h: 11, d: new Uint8Array((w + 1) * 11) }, x = 1; for (const g of gs) { for (let j = 0; j < 9; j++) for (let i = 0; i < g[0].length; i++) if (g[j][i] === '#') m.d[(j + 1) * m.w + x + i] = 1; x += g[0].length + 1; }
  const up = (a, f) => { const o = { w: a.w * f, h: a.h * f, d: new Uint8Array(a.w * a.h * f * f) }, at = (i, j) => i >= 0 && j >= 0 && i < a.w && j < a.h ? a.d[j * a.w + i] : 0; for (let j = 0; j < a.h; j++) for (let i = 0; i < a.w; i++) { const e = at(i, j), b = at(i, j - 1), d = at(i - 1, j), q = at(i + 1, j), h = at(i, j + 1), c = b !== h && d !== q, t = [c && d === b ? d : e, c && b === q ? q : e, c && d === h ? d : e, c && h === q ? q : e]; for (let v = 0; v < f; v++) for (let u = 0; u < f; u++) { const X = u === 0 ? 0 : u === f - 1 ? 1 : -1, Y = v === 0 ? 0 : v === f - 1 ? 1 : -1; o.d[(j * f + v) * o.w + i * f + u] = X < 0 || Y < 0 ? e : t[Y * 2 + X]; } } return o; };
  if (scale === 2 || scale === 3) m = up(m, scale); else if (scale === 4) m = up(up(m, 2), 2); return m;
}
function drawLetters(R, m, x, y, cols, shade) {
  const at = (i, j) => i >= 0 && j >= 0 && i < m.w && j < m.h && m.d[j * m.w + i], dep = Math.max(1, Math.round(m.h / 11)); for (let j = -1; j < m.h + dep + 1; j++) for (let i = -dep - 1; i < m.w + 1; i++) { let s = false; for (let k = 1; k <= dep && !s; k++) s = at(i + k, j - k); if (s) R.set(x + i, y + j, shade); }
  for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (at(i, j)) { const u = (j / m.h - 0.1) / 0.8; R.set(x + i, y + j, !at(i, j - 1) ? cols[0] : u > 0.68 ? cols[2] : u > 0.62 && (i + j) & 1 ? cols[2] : cols[1]); }
}

// ---- place emblems, 9x9 ----
const EMB = {}; const emb = (k, s) => { EMB[k] = s.split('/').map(r => parseInt(r.padEnd(9, '.').replace(/[^.]/g, '1').replace(/\./g, '0'), 2)); };
emb('reed marsh organ pipe', '#..#..#../#..#..#../#.##..#.#/#.##.##.#/#.##.##.#/#.##.##.#/#########/.#######./...###...'); emb('gear clock machine works foundry', '...###.../.#.###.#./..#####../###...###/###...###/###...###/..#####../.#.###.#./...###...'); emb('moon night lunar', '..####.../.###...../###....../###....../###....../###.....#/.###...##/..######./...####..'); emb('wave sea tide harbour harbor reef ocean', '........./..##...../.#..#..../#....#..#/......##./..##...../.#..#..../#....#..#/......##.');
emb('mountain peak ridge cliff', '........./...#...../..###..../..###.#../.####.##./.#######./#########/#########/.........'); emb('tree forest grove wood orchard', '..#####../.#######./#########/#########/.#######./...#.#.../....#..../....#..../..#####..'); emb('bell tower temple chapel', '....#..../...###.../..#####../..#####../..#####../.#######./#########/........./....#....'); emb('flame ember fire volcano lava forge', '....#..../...##..../...###.../.#.####../.#######./###.#####/###..####/.##..###./..#####..');
emb('star sky space observatory', '....#..../....#..../...###.../..#####../#########/..#####../...###.../....#..../....#....'); emb('crystal glass ice frost cave', '....#..../...###.../..##.##../.##...##./##.....##/.##...##./..##.##../...###.../....#....'); emb('shell spiral coral', '..#####../.#.....#./#..###..#/#.#...#.#/#.#.#.#.#/#.#.##..#/#..#...#./.#..###../..#......'); emb('lantern lamp city neon street', '...###.../....#..../.#######./.#..#..#./.#..#..#./.#..#..#./.#######./....#..../....#....');
emb('leaf kelp garden bloom meadow flower', '......###/....#####/...####.#/..###.##./.###.###./.##.####./.#.####../.#...#.../#........'); emb('eye mirror dream ruin', '........./..#####../.#.....#./#..###..#/#..###..#/#..###..#/.#.....#./..#####../.........'); emb('cloud wind storm rain kite', '...###.../..#####../.#######./#########/.#######./........./.#..#..#./#..#..#../.........'); emb('hand carnival drum circus stage', '.#######./#.......#/#########/#.#...#.#/##.#.#.##/#...#...#/#########/#.......#/.#######.');
const EKEYS = Object.keys(EMB);
function emblems(sections) { const out = {}, used = new Set(), words = p => String(p).toLowerCase(); for (const { place } of sections) if (!(place in out)) { let k = EKEYS.findIndex((e, i) => !used.has(i) && e.split(' ').some(w => words(place).includes(w))); if (k < 0) { k = Math.floor(hash([...String(place)].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7), 3) * EKEYS.length); for (let n = 0; used.has(k) && n < EKEYS.length; n++) k = (k + 5) % EKEYS.length; } used.add(k); out[place] = EMB[EKEYS[k]]; } return out; }

// ---- poster ----
const geo = new WeakMap(), N = 1200;
function geometry(w, h, data) {
  let m = geo.get(data); if (!m) geo.set(data, m = new Map()); const key = w + 'x' + h; if (m.has(key)) return m.get(key);
  const W = Math.ceil(w / 3), H = Math.ceil(h / 3), wide = W / H > 1.25, tall = H / W > 1.25, S0 = wide ? H * 1.06 : Math.min(W, H), pad = Math.round(S0 * 0.045), text = String(data.title || 'Untitled').toUpperCase(), r0 = rng(data.seed | 0), L = data.loud; let mean = 0; for (let i = 0; i < L.length; i++) mean += L[i] / L.length;
  // the ring gives way to a long title instead of running under it
  const fitW = wide ? W - S0 * 0.56 - S0 * 0.325 - S0 * 0.1 - pad * 1.4 : W - pad * 2, words = wrap(text, fitW, wide ? [4, 3, 2, 1] : [3, 2, 1], z => z === 1 ? (wide ? 8 : 4) : Math.floor((wide ? H * 0.62 : H - pad - 11 - S0 * 0.79 - (tall ? H * 0.46 - S0 * 0.505 : 0)) / (11 * z + 2))), titleH = pad + 11 + words.out.length * (11 * words.s + 2), low = (tall ? H * 0.46 - S0 * 0.505 : 0) + S0 * 0.915, fit = wide ? 1 : clamp((H - titleH) / low, 0.6, 1), S = S0 * fit;
  const rate = clamp((data.hits || []).length / Math.max(1, data.dur) / 1.2), fire = clamp(mean * 0.7 + rate * 0.55), turns = 1.12 + 1.5 * clamp((data.dur - 80) / 330) * lerp(0.7, 1.1, fire) + r0() * 0.12, Rm = S * (wide ? 0.325 : 0.335), gap = Rm * 0.68 / turns, lobes = fire > 0.42 ? 4 + Math.floor(r0() * 4) : 2, amp = fire > 0.42 ? 0.03 + 0.05 * fire : 0.05, p0 = r0() * TAU, sq = 1 - 0.1 * r0();
  const cx = wide ? W - S * 0.56 : W / 2, cy = wide ? H * 0.565 : (tall ? H * 0.46 : H * 0.505) * fit, rMax = Math.min(S * 0.066, gap * 0.44), rMin = Math.max(3.2, rMax * 0.24), k = S * lerp(0.05, 0.058, mean), end = -Math.PI / 2 - 0.12 + (r0() - 0.6) * 0.3, dense = [], M = 6000; let len = 0;
  for (let i = 0; i <= M; i++) { const u = i / M, th = end - (1 - u) * turns * TAU, tuck = Math.exp(-u * 14), R = (Rm - gap * turns * (1 - u)) * (1 + amp * Math.sin(th * lobes + p0) * (1 - 0.75 * sm((u - 0.9) / 0.1))) - tuck * gap * 0.3, x = cx + Math.cos(th) * R, y = cy + Math.sin(th) * R * sq; if (i) len += Math.hypot(x - dense[i - 1].x, y - dense[i - 1].y); dense.push({ x, y, s: len }); }
  const path = []; for (let i = 0, j = 0; i < N; i++) { const s = i / (N - 1) * len; while (j < M - 1 && dense[j + 1].s < s) j++; const a = dense[j], b = dense[j + 1], u = clamp((s - a.s) / (b.s - a.s || 1)); let q = 0, c = 0; for (let d = -9; d <= 9; d++) { const z = clamp(Math.round(i / (N - 1) * (L.length - 1)) + d, 0, L.length - 1), g = 10 - Math.abs(d); q += L[z] * g; c += g; } const v = i / (N - 1); let r = lerp(rMin, rMax, Math.pow(q / c, 1.15)); r *= lerp(0.4, 1, sm(v / 0.05)); r = lerp(r, k * 0.96, sm((v - 0.955) / 0.04)); path.push({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), r }); }
  const flip = hash(data.seed | 0, 21) > 0.5; if (flip) for (const p of path) p.x = 2 * cx - p.x;
  const g = { flip, W, H, S, S0, pad, words, wide, tall, cx, cy, Rm, gap, turns, path, k, fire, mean, sq, len }; m.set(key, g); return g;
}
/** Canvas position of a moment. */
export function posterPoint(t, w, h, data) { const g = geometry(w, h, data), f = clamp(t / data.dur) * (N - 1), i = Math.min(N - 2, Math.floor(f)), u = f - i, a = g.path[i], b = g.path[i + 1]; return { x: lerp(a.x, b.x, u) * 3, y: lerp(a.y, b.y, u) * 3 }; }
/** The moment under a canvas position, or null when it is off the creature. */
export function posterTime(x, y, w, h, data) {
  const g = geometry(w, h, data); x /= 3; y /= 3; let best = 1e9, t = null; for (let i = 0; i < N; i++) { const p = g.path[i], d = Math.hypot(x - p.x, y - p.y) / Math.max(5, p.r + 3); if (d < best) { best = d; t = i / (N - 1); } } if (best <= 1) return t * data.dur;
  const e = g.path[N - 1], q = g.path[N - 4], a = Math.atan2(e.y - q.y, e.x - q.x), dx = x - e.x, dy = y - e.y, u = (dx * Math.cos(a) + dy * Math.sin(a)) / g.k, v = (dy * Math.cos(a) - dx * Math.sin(a)) / g.k * (g.flip ? -1 : 1); return u > -1 && u < 3.7 && v > -1.4 && v < 1.3 ? data.dur : null;
}
function backdrop(R, g, data, dom, sec) {
  const { W, H, cx, cy, Rm, fire } = g, seed = data.seed | 0, D = colours(dom), E = colours(sec), night = mix('#0b0a24', '#151034', 0.5), base = mix(D.dark, night, 0.62), calm = clamp(1.25 - fire * 1.5);
  const sky = packs([mix(night, E.dark, 0.12 + 0.5 * calm), mix(night, E.dark, 0.3 + 0.6 * calm), mix(mix(base, E.dark, 0.3 + 0.5 * calm), E.main, 0.22 * calm), mix(mix(base, E.dark, 0.5), E.main, 0.08 + 0.42 * calm), mix(mix(mix(D.dark, E.dark, 0.6), E.main, 0.22 + 0.5 * calm), '#ffd9b0', 0.5 * calm)]), moon = packs([mix(night, D.dark, 0.55), mix(D.dark, D.main, 0.18), mix(D.dark, D.main, 0.36), mix(D.dark, D.main, 0.56)].map((c, i) => mix(c, D.light, calm * (0.3 + i * 0.16))));
  const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j); return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v); }, tilt = (hash(seed, 1) - 0.5) * 1.6, ct = Math.cos(tilt), st = Math.sin(tilt), mr = Rm * lerp(0.62, 0.86, hash(seed, 2)), mx = cx + (hash(seed, 3) - 0.5) * Rm * 0.5, my = cy + (hash(seed, 4) - 0.5) * Rm * 0.4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = ((x - W / 2) * ct + (y - H / 2) * st) / g.S, b = ((y - H / 2) * ct - (x - W / 2) * st) / g.S, n = vn(a * 3.2, b * 7 + 9, seed) * 0.6 + vn(a * 8, b * 15 + 3, seed + 1) * 0.28 + vn(a * 18, b * 30, seed + 2) * 0.12; let l = (n - 0.3) * 2.4 + 1.5 * (y / H - 0.42) - Math.abs(b) * 0.5, c = sky[clamp(Math.floor(l * 2.6 + 1.3 + (bayer(x, y) - 0.5) * 0.7), 0, 4)];
    const dx = x - mx, dy = y - my, d = Math.sqrt(dx * dx + dy * dy); if (d < mr) { const q = (dx * LX + dy * LY) / mr, gr = Math.floor(d / 3.2), w = hash(gr, seed, 9), ang = Math.atan2(dy, dx) + w * 9; l = 1.25 + q * 1.75 + (w > 0.8 ? -0.7 : 0) + (frac(ang / TAU) < 0.22 + w * 0.3 ? 0.35 : 0); if (d < mr * 0.13) l = d < mr * 0.04 ? 0 : 3; c = moon[clamp(Math.floor(l + (bayer(x, y) - 0.5) * 0.8), 0, 3)]; }
    R.d[y * W + x] = c;
  }
  const r = rng(seed ^ 0x51a2), sc = packs([mix(sky.length ? D.main : D.main, '#ffffff', 0.15), mix(E.light, '#ffffff', 0.4), '#fffdf0']), n = Math.round(W * H / 2600); for (let i = 0; i < n; i++) { const x = r() * W, y = r() * H, m = r(), z = r(); if (Math.hypot(x - mx, y - my) < mr + 3) continue; R.set(x, y, sc[m < 0.6 ? 0 : 1]); if (z > 0.965) { for (const [i2, j2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) R.set(x + i2, y + j2, sc[1]); for (const [i2, j2] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) R.set(x + i2, y + j2, sc[0]); R.set(x, y, sc[2]); } }
}
function wrap(title, max, scales, lines) { const words = title.trim().split(/\s+/); for (const s of scales) { const out = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (cur && letter(t, 1).w * s > max) { out.push(cur); cur = w; } else cur = t; } out.push(cur); if (out.length <= lines(s) && out.every(l => letter(l, 1).w * s <= max)) return { s, out }; } let t = title; while (t.length > 1 && letter(t + '...', 1).w > max) t = t.slice(0, -1); return { s: 1, out: [t.length < title.length ? t.trim() + '...' : t] }; }

export function poster(ctx, w, h, data) {
  const g = geometry(w, h, data), { W, H, path, k } = g, R = new Ras(W, H), secs = (data.sections || []).length ? data.sections : [{ t0: 0, t1: data.dur, place: 'sky', visit: 0, colours: { main: '#4b8f9c', light: '#d8f0c8', dark: '#1d3560', accent: '#ffb84a' } }], tot = new Map(); for (const s of secs) { const q = tot.get(s.place) || { d: 0, c: s.colours }; q.d += s.t1 - s.t0; tot.set(s.place, q); } const rank = [...tot.values()].sort((a, b) => b.d - a.d), ink = pack(INK);
  backdrop(R, g, data, rank[0].c, (rank[1] || rank[0]).c);
  let si = 0; const th = data.threads || {}, val = (a, i) => a && a.length ? clamp(a[Math.min(a.length - 1, Math.round(i / (N - 1) * (a.length - 1)))]) : 0.5, soft = (a, i) => (val(a, Math.max(0, i - 5)) + val(a, Math.max(0, i - 2)) + val(a, i) + val(a, Math.min(N - 1, i + 2)) + val(a, Math.min(N - 1, i + 5))) / 5, ch = data.chroma || [];
  const body = path.map((p, i) => { const t = i / (N - 1) * data.dur; while (si < secs.length - 1 && t >= secs[si + 1].t0) si++; return { ...p, C: colours(secs[si].colours), chroma: ch.length ? ch[Math.min(ch.length - 1, Math.floor(i / N * ch.length))] : null, th: p.r > 2.4 ? [soft(th.pip, i), soft(th.moss, i), soft(th.wren, i)] : null }; });
  const spines = [], hs = (data.hits || []).slice().sort((a, b) => b.s - a.s), top = hs.length ? hs[0].s : 1, used = []; for (const q of hs) { if (spines.length > 90 || q.s < top * 0.3) break; const i = Math.round(clamp(q.t / data.dur) * (N - 1)), s = i / (N - 1) * g.len, need = Math.max(5, path[i].r * 0.85); if (i < 40 || i > N - 30 || used.some(u => Math.abs(u - s) < need)) continue; used.push(s); spines.push({ i, s: 0.4 + 1.0 * (q.s / top) ** 1.6 }); } spines.sort((a, b) => a.i - b.i);
  // a hard drop shadow lifts the body off the disc
  const B = new Ras(W, H), { dir } = paintBody(B, body, { spines, flip: g.flip, tailK: g.S * 0.026, blend: Math.round(N / g.len * 14) });
  // medallions: one coin per passage, pips on the rim count the visits
  const em = emblems(secs); let last = -99; for (const s of secs) { const i = Math.round(clamp((s.t0 + Math.min((s.t1 - s.t0) * 0.5, data.dur * 0.03)) / data.dur) * (N - 1)), at = i / (N - 1) * g.len; if (at - last < 24 || i > N - 50) continue; last = at; const j = Math.max(24, i), p = path[j], n = dir(j) + (g.flip ? -1 : 1) * Math.PI / 2, C = colours(s.colours), x = Math.round(p.x), y = Math.round(p.y), v = clamp((s.visit | 0) + (secs.some(z => z.visit === 0) ? 1 : 0), 1, 5); B.dot(x, y, 8.4, ink); B.dot(x, y, 7.4, BRASS[3]); for (let q = 0; q < 40; q++) { const z = q / 40 * TAU, l = Math.cos(z) * LX + Math.sin(z) * LY; B.set(x + Math.cos(z) * 7, y + Math.sin(z) * 7, l > 0.35 ? BRASS[5] : l < -0.3 ? BRASS[2] : BRASS[3]); } B.dot(x, y, 5.9, pack(C.deep)); em[s.place].forEach((b, r) => { for (let c = 0; c < 9; c++) if (b >> (8 - c) & 1) B.set(x - 4 + c, y - 4 + r, pack(C.light)); }); for (let q = 0; q < v; q++) { const z = n + (q - (v - 1) / 2) * 0.46, X = Math.round(x + Math.cos(z) * 11), Y = Math.round(y + Math.sin(z) * 11); for (let d = 0; d < 16; d++) B.set(X - 1 + (d & 3), Y - 1 + (d >> 2), d === 5 || d === 6 || d === 9 || d === 10 ? BRASS[d < 8 ? 5 : 4] : ink); } }
  const e = path[N - 1], a = dir(N - 1), F = new Ras(W, H); face(F, pose(e.x, e.y, k, a, g.flip ? -1 : 1), 1, 0); F.outline(ink); B.over(F);
  const sh = pack(mix(colours(rank[0].c).deep, '#07061a', 0.55)), off = Math.max(2, Math.round(g.S / 130)); for (let y = off; y < H; y++) for (let x = 0; x < W - off; x++) if (B.d[(y - off) * W + x + off]) R.d[y * W + x] = sh; R.over(B);
  // title block
  const { pad, words: { s, out } } = g, D = colours(rank[0].c), E = colours((rank[1] || rank[0]).c), cream = '#fff6da', tc = packs(['#ffffff', cream, mix(D.light, E.accent, 0.45)]), shade = pack(mix(D.deep, '#07061a', 0.5)), mm = Math.floor(data.dur / 60) + ':' + String(Math.floor(data.dur % 60)).padStart(2, '0'), cap = `THE REFRAIN \u00b7 ${mm} \u00b7 ${tot.size} PLACE${tot.size > 1 ? 'S' : ''}`, cc = pack(mix(D.light, cream, 0.5));
  const lh = 11 * s + (s > 1 ? 2 : 1), up = Math.round((data.lift || 0) / 3), ty = H - pad - 9 - up - out.length * lh; out.forEach((l, i) => { const m = letter(l, s); drawLetters(R, m, pad - s, ty + i * lh, tc, shade); });
  const y0 = H - pad - 4 - up; [THREADS.pip, THREADS.moss, THREADS.wren].forEach((c, i) => { for (let x = 0; x < 13; x++) R.set(pad + x, y0 + i * 2 + (Math.sin(x * 0.75 + i) > 0.3 ? -1 : 0) + 0, pack(c)); }); const cx0 = pad + 19; for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, 1]]) tiny(R, cap, cx0 + i, y0 + j, shade); tiny(R, cap, cx0, y0, cc);
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(R.toPx().c, 0, 0, W * 3, H * 3); ctx.restore();
}
