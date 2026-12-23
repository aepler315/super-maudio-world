// The Orrery: a void observatory where gravity is negotiable.
// Everything solid is first built as a small relief (material, height, normal per pixel) and lit afterwards from the upper right,
// so a terrace that has turned a quarter turn is still lit correctly.
import { px, mix, hsl, rgb, hash, clamp, lerp, bayer, noise1 } from '../../art/px.js';

const TAU = Math.PI * 2, { floor, ceil, round, abs, sin, cos, hypot, min, max, atan2 } = Math;
const u32 = h => { const c = rgb(h); return (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0; };
const ramp32 = r => Uint32Array.from(r, u32);
const haze = (r, c, k) => r.map(q => mix(q, c, k));
const MARBLE = 1, BRASS = 2, DARK = 3, PINK = 4, STONE = 5, GLOW = 6;

/** Colour buffer. x wraps when `wrap` is set, which makes tiles seamless by construction. */
class Buf {
  constructor(w, h, wrap = false) { this.w = w; this.h = h; this.wrap = wrap; this.d = new Uint32Array(w * h); }
  set(x, y, c) { x = round(x); y = round(y); if (y < 0 || y >= this.h) return; if (this.wrap) x = ((x % this.w) + this.w) % this.w; else if (x < 0 || x >= this.w) return; this.d[y * this.w + x] = c; }
  box(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  line(x0, y0, x1, y1, c, dash = 0) { const n = max(1, ceil(max(abs(x1 - x0), abs(y1 - y0)))); for (let i = 0; i <= n; i++) if (!dash || i % (dash * 2) < dash) this.set(lerp(x0, x1, i / n), lerp(y0, y1, i / n), c); }
  arc(cx, cy, r, a0, a1, c, dash = 0) { const n = ceil(abs(a1 - a0) * r * 1.2); for (let i = 0; i <= n; i++) if (!dash || i % (dash * 2) < dash) { const a = lerp(a0, a1, i / n); this.set(cx + cos(a) * r, cy + sin(a) * r, c); } }
  px() { const p = px(this.w, this.h); p.g.putImageData(new ImageData(new Uint8ClampedArray(this.d.buffer), this.w, this.h), 0, 0); return p; }
}

/** Relief buffer: material id, height z, normal (nx, ny), brightness bias. */
class Geo {
  constructor(w, h, { wrap = false, tx = 0, ty = 0 } = {}) { this.w = w; this.h = h; this.wrap = wrap; this.tx = tx; this.ty = ty; const n = w * h; this.id = new Uint8Array(n); this.z = new Uint8Array(n); this.nx = new Int8Array(n); this.ny = new Int8Array(n); this.b = new Int8Array(n); }
  at(x, y) { x = round(x + this.tx); y = round(y + this.ty); if (y < 0 || y >= this.h) return -1; if (this.wrap) x = ((x % this.w) + this.w) % this.w; else if (x < 0 || x >= this.w) return -1; return y * this.w + x; }
  put(x, y, id, z, nx = 0, ny = 0, b = 0) { const i = this.at(x, y); if (i < 0) return; this.id[i] = id; this.z[i] = z; this.nx[i] = nx * 120; this.ny[i] = ny * 120; this.b[i] = b * 100; }
  tint(x, y, b) { const i = this.at(x, y); if (i >= 0 && this.id[i]) this.b[i] = b * 100; }
  box(x, y, w, h, id, z, b = 0) { x = round(x); y = round(y); w = round(w); h = round(h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, id, z, 0, 0, b); }
  cyl(x, y, w, h, id, z, flute = 0) { x = round(x); w = round(w); y = round(y); h = round(h); for (let i = 0; i < w; i++) { const u = ((i + .5) / w) * 2 - 1, f = flute && i > 0 && i < w - 1 && i % flute === flute - 1 ? -.2 : 0; for (let j = 0; j < h; j++) this.put(x + i, y + j, id, z, u * .95, 0, f); } }
  ball(cx, cy, r, id, z, fn) { for (let y = ceil(cy - r); y <= cy + r; y++) for (let x = ceil(cx - r); x <= cx + r; x++) { const u = (x - cx) / (r + .3), v = (y - cy) / (r + .3); if (u * u + v * v < 1) { const f = fn ? fn(u, v) : 0; this.put(x, y, f && f.id || id, z, u, v, f ? f.b || 0 : 0); } } }
  poly(pts, id, z, b = 0) { let a = 1e9, e = -1e9; for (const p of pts) { a = min(a, p[1]); e = max(e, p[1]); } for (let y = floor(a); y <= e; y++) { const xs = [], yy = y + .5; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; if (p[1] <= yy !== q[1] <= yy) xs.push(p[0] + ((yy - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); } xs.sort((m, n) => m - n); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = round(xs[i]); x < round(xs[i + 1]); x++) this.put(x, y, id, z, 0, 0, b); } }
  rod(x0, y0, x1, y1, t, id, z) { const n = ceil(hypot(x1 - x0, y1 - y0) * 1.4), L = hypot(x1 - x0, y1 - y0) || 1, ux = -(y1 - y0) / L, uy = (x1 - x0) / L; for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n), y = lerp(y0, y1, i / n); for (let k = -t / 2 + .25; k < t / 2; k += .5) this.put(x + ux * k, y + uy * k, id, z, ux * k * 2 / t, uy * k * 2 / t); } }
  /** A square-section ring in space. tilt 0 is face on. half: 1 = far part, 2 = near part, 0 = both. */
  ring(cx, cy, R, w, b, tilt, rz, id, z, { half = 0, a0 = 0, a1 = TAU, div = 0 } = {}) {
    const c = cos(rz), s = sin(rz), ct = cos(tilt), st = sin(tilt), nx = s * st, ny = -c * st, n = ceil((a1 - a0) * R * 2.1), flat = abs(st) < .1;
    for (const part of half ? [half] : [1, 2]) for (const face of [0, 1]) for (let i = 0; i < n; i++) {
      const a = a0 + ((a1 - a0) * i) / n, ca = cos(a), sa = sin(a), near = sa * st >= 0; if (near !== (part === 2)) continue;
      const rx = ca * c - sa * s * ct, ry = ca * s + sa * c * ct, Z = z + (part === 2 && !flat ? 14 : 0);
      if (!face) { if (flat) continue; const r = near ? R : R - w, k = near ? 1 : -1; for (let q = -b; q <= b; q += .6) this.put(cx + rx * r + nx * q, cy + ry * r + ny * q, id, Z, rx * k, ry * k); }
      else { const t = div ? (a / TAU) * div % 1 : .5, tick = div && min(t, 1 - t) * TAU * R / div < 1; for (let q = 0; q <= w; q += .6) this.put(cx + rx * (R - q) + nx * b, cy + ry * (R - q) + ny * b, id, Z, nx * .4 + rx * .25 * (q < w / 2 ? 1 : -1), ny * .4 + ry * .25 * (q < w / 2 ? 1 : -1), tick ? -.4 : 0); }
    }
  }
  erase(x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = this.at(x + i, y + j); if (k >= 0) this.id[k] = this.z[k] = 0; } }
  /** Paste another relief, turned q quarter turns clockwise about its centre. */
  paste(g, cx, cy, q = 0, dz = 0) {
    q = ((q % 4) + 4) % 4; const C = [1, 0, -1, 0][q], S = [0, 1, 0, -1][q], hx = g.w / 2 - .5, hy = g.h / 2 - .5;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const i = y * g.w + x; if (!g.id[i]) continue; const u = x - hx, v = y - hy, k = this.at(floor(cx + u * C - v * S), floor(cy + u * S + v * C)); if (k < 0) continue; const nx = g.nx[i], ny = g.ny[i]; this.id[k] = g.id[i]; this.z[k] = g.z[i] + dz; this.nx[k] = nx * C - ny * S; this.ny[k] = nx * S + ny * C; this.b[k] = g.b[i]; }
  }
  /** Light the relief into buf. mats[id] = {r: Uint32Array dark to light, b: base value}. */
  shade(buf, mats, { ox = 0, oy = 0, veins = 0, wx = 0, wy = 0, contrast = 1 } = {}) {
    const { w, h, id, z, nx, ny, b } = this, W = this.wrap;
    const Z = (x, y) => { if (y < 0 || y >= h) return 255; if (x < 0 || x >= w) { if (!W) return 255; x = (x + w) % w; } return z[y * w + x]; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, m = id[i]; if (!m) continue; const M = mats[m], q = z[i], k = nx[i] || ny[i]; let v = M.b + b[i] / 100;
      if (m !== GLOW) {
        if (k) v += (nx[i] * .0036 - ny[i] * .0042) * contrast;
        const zu = Z(x, y - 1), zd = Z(x, y + 1), zr = Z(x + 1, y), zl = Z(x - 1, y);
        if (zu < q) v += (q - zu > 2 ? .34 : .13) * contrast; else if (zd < q) v -= (q - zd > 2 ? .26 : .12) * contrast;
        if (zr < q) v += (q - zr > 2 ? .17 : .07) * contrast; else if (zl < q) v -= (q - zl > 2 ? .18 : .09) * contrast;
        const s1 = Z(x + 2, y - 3); if (s1 !== 255 && s1 > q + 1 && zu >= q) v -= .17 * contrast; else { const s2 = Z(x + 4, y - 6); if (s2 !== 255 && s2 > q + 3) v -= .1 * contrast; }
        if (veins && m === MARBLE && !k) { const a = x + wx, c = y + wy, t = sin(a * .021 + c * .047 + 2.2 * sin(a * .013 - c * .019)); if (abs(t) < .035) v -= .1 * veins; }
      }
      const n = M.r.length - 1, e = v * n + (bayer(x + wx, y + wy) - .5) * (k ? .55 : 0); buf.set(x + ox, y + oy, M.r[clamp(round(e), 0, n)]);
    }
  }
}

// ---------------------------------------------------------------- materials
function mats(P, tint, k = 0, lift = 0) { const f = r => ramp32(k ? haze(r, tint, k) : r); return [null, { r: f(P.marble), b: (k ? .56 : .67) + lift }, { r: f(P.brass), b: .53 + lift }, { r: f(P.deep), b: .3 }, { r: f(P.pinks), b: .5 }, { r: f(P.stone), b: .54 + lift }, { r: f(P.glow), b: .7 }]; }
const cacheM = new WeakMap(); const playMats = P => { let m = cacheM.get(P); if (!m) cacheM.set(P, m = mats(P)); return m; };
/** Finished play-plane sprite: relief, light, ink outline. */
function make(w, h, P, fn, { line = true, m = playMats(P), veins = 1 } = {}) { const g = new Geo(w, h), b = new Buf(w, h); fn(g); g.shade(b, m, { veins }); const p = b.px(); if (line) p.outline(P.ink); return p; }

// ---------------------------------------------------------------- architecture, in relief
/** Slab whose ends are broken off in chunks. */
function slab(g, x, y, w, h, id, z, seed, rough = 6) { for (let j = 0; j < h; j++) { const r = floor(j / 4), a = round(hash(r, seed) * rough), b = round(hash(r, seed + 7) * rough); g.box(x + a, y + j, w - a - b, 1, id, z); } }
function column(g, x, y, H, w, z, { flute = 3, broken = 0, seed = 1 } = {}) { const y0 = broken ? round(H * broken) : 0; g.cyl(x - w / 2, y + y0, w, H - y0, MARBLE, z, flute); if (!broken) { g.box(x - w / 2 - 2, y, w + 4, 3, MARBLE, z + 3); g.box(x - w / 2 - 1, y + 3, w + 2, 2, BRASS, z + 2); } else for (let i = 0; i < w; i++) g.erase(x - w / 2 + i, y + y0, 1, round(hash(i >> 1, seed) * 5)); g.box(x - w / 2 - 2, y + H - 4, w + 4, 4, MARBLE, z + 3); }
function stairs(g, x, y, n, tread, rise, z, dir = 1, thick = 14) { for (let i = 0; i < n; i++) { const X = x + dir * i * tread - (dir < 0 ? tread : 0); g.box(X, y + i * rise, tread, thick, MARBLE, z + (i & 1)); g.box(X, y + i * rise, tread, 2, MARBLE, z + 4); } }
function arch(g, x, y, w, h, z) { const r = w / 2; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = i + .5 - r, v = r - j; if (j >= r || u * u + v * v < r * r) g.put(x + i, y + j, DARK, z, 0, 0, j / h * .5); } }
/**
 * A terrace: one deck with a building standing on it and another hanging beneath. o = {w, up:[columns, height, start, end], down:[...], root, st}
 * Returned as its own relief so that it can be turned.
 */
function terrace(o, seed) {
  const { w, up, down, root = 60 } = o, U = up ? up[1] + 38 : 20, D = max(down ? down[1] + 48 : 20, root + 24), g = new Geo(w + 90, 2 * max(U, D) + 20), y0 = g.h >> 1, x0 = 45;
  // hanging root: a stepped, inverted pyramid of blocks
  for (let j = 0, x = x0 + w * (o.rx ?? .3), ww = w * (o.rw ?? .42); j < root && ww > 14; j += 13) { slab(g, x, y0 + 12 + j, ww, 14, j > root * .45 ? STONE : MARBLE, 5 - (j / 26 & 1), seed + j, 5); x += 4 + hash(j, seed) * 9; ww -= 12 + hash(j, seed + 1) * 16; }
  for (const [spec, s] of [[up, -1], [down, 1]]) if (spec) {
    const [n, H, a, b] = spec, xa = x0 + w * a, xb = x0 + w * b, t = new Geo(g.w, H + 34), miss = floor(hash(seed, 3 + s) * (n - 2)) + 1, bot = t.h; // built standing, then mirrored for the lower one
    t.box(xa - 4, bot - 6, xb - xa + 8, 6, MARBLE, 7);
    if (o.wall) { t.box(xa + 6, 22, (xb - xa) * o.wall, H + 6, STONE, 2, -.06); for (let k = 0; k < 2; k++) arch(t, xa + 14 + k * 26, 40, 14, H - 12, 1); }
    for (let i = 0; i < n; i++) column(t, lerp(xa + 5, xb - 5, i / (n - 1)), 24, H + 5, o.cw || 9, 6, { broken: i === miss ? .55 : 0, seed: seed + i });
    const cut = lerp(xa, xb, (miss + .6) / (n - 1)), L = miss > n / 2, ea = L ? xa - 6 : cut, eb = L ? cut : xb + 6; // the entablature survives on the longer side
    slab(t, ea, 14, eb - ea, 10, MARBLE, 8, seed + 9, 5); t.box(ea + 5, 19, eb - ea - 10, 1, BRASS, 8); slab(t, ea + 3, 9, eb - ea - 6, 5, MARBLE, 10, seed + 4, 3);
    if (o.ped !== 0) t.poly([[ea + 8, 9], [(ea + eb) / 2, 0], [eb - 8, 9]], MARBLE, 6);
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const i = y * t.w + x; if (t.id[i]) { const k = g.at(x, s < 0 ? y0 - t.h + y : y0 + 11 + t.h - y); if (k >= 0) { g.id[k] = t.id[i]; g.z[k] = t.z[i]; g.nx[k] = t.nx[i]; g.ny[k] = t.ny[i] * -s; g.b[k] = t.b[i]; } } }
  }
  slab(g, x0, y0, w, 12, MARBLE, 9, seed + 2, 7); g.box(x0 - 3, y0, w + 2, 4, MARBLE, 12); g.box(x0 + 8, y0 + 7, w - 16, 1, BRASS, 9);
  if (o.st) stairs(g, o.st > 0 ? x0 + w - 4 : x0 + 4, y0, 7, 6, 5, 7, o.st, 11);
  return g;
}
/** A run of steps with rail posts, as its own relief so it can be turned on its side or upside down. */
function flight(n, tread, rise, seed, posts = true) { const g = new Geo(n * tread + 40, n * rise + 64); for (let i = 0; i < n; i++) { const x = 20 + i * tread, y = 34 + i * rise, d = 12 + round(hash(i >> 1, seed) * 9); g.box(x, y, tread, d, i % 5 === 4 ? STONE : MARBLE, 5 + (i & 1)); g.box(x, y, tread, 3, MARBLE, 9); if (posts && i % 3 === 1 && hash(i, seed + 3) > .2) { g.cyl(x + 2, y - 15, 3, 15, BRASS, 7); g.ball(x + 3, y - 17, 2.4, BRASS, 8); } } return g; }
function planet(g, x, y, r, z, seed, ringed = 0, tilt = 1.2) {
  const n = noise1(seed, 64), f = (u, v) => { const s = v * cos(.4) + u * sin(.4), k = n(s * 5 + 20 + .5 * sin(u * 3)); return { b: k > .25 ? .08 : k < -.3 ? -.12 : 0, id: abs(s + .15) < .07 ? BRASS : 0 }; };
  if (ringed) g.ring(x, y, r * 1.75, r * .3, 1, tilt, -.4, BRASS, z, { half: 1 }); g.ball(x, y, r, MARBLE, z + 6, f); if (ringed) g.ring(x, y, r * 1.75, r * .3, 1, tilt, -.4, BRASS, z, { half: 2 });
}
/** Star-chart lines and pin stars engraved on a dark plate. */
function chart(g, x, y, w, h, z, seed) { const pts = []; for (let i = 0; i < 6; i++) pts.push([x + 4 + (i + hash(i, seed)) * (w - 8) / 6, y + 4 + hash(i, seed + 1) * (h - 8)]); for (let i = 1; i < 6; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], n = ceil(max(abs(c - a), abs(d - b))); for (let k = 0; k <= n; k++) if (k % 4 < 3) g.tint(lerp(a, c, k / n), lerp(b, d, k / n), .5); } pts.forEach(([a, b], i) => g.box(a - .5, b - .5, 2, 2, i === 2 ? PINK : GLOW, z)); }

// ---------------------------------------------------------------- sky
const EX = 400, EY = 188, SUN = { x: .79, y: .27, r: 15 }; // the eye's centre never moves: a ringed world on the first visit, a pupil on the last
function sky(P, stage, seed) {
  const W = 960, H = 540, b = new Buf(W, H), S = ramp32(P.skyRamp), n = S.length - 1, sx = SUN.x * W, sy = SUN.y * H, nz = noise1(seed + 5, 40), nz2 = noise1(seed + 8, 90);
  // gradient with one broad diagonal river of haze, so the bands are shaped rather than flat
  for (let y = 0; y < H; y++) { const base = clamp(y / 395) ** 1.25 * .86; for (let x = 0; x < W; x++) {
    let v = base; const river = (y - 120 + (x - 480) * .36 + nz(x / 97) * 34 + nz2(x / 31) * 9) / 74; v += max(0, 1 - river * river) * .17; const ds = 1 - hypot(x - sx, (y - sy) * 1.15) / 190; if (ds > 0) v += .3 * ds * ds;
    v += stage === 2 ? .16 * max(0, 1 - hypot((x - EX) / 460, (y - EY) / 250)) : .05 * max(0, 1 - hypot(x - EX, y - EY) / 260);
    if (y > 395) v -= (y - 395) / 300; const q = clamp(v) * n, i = floor(q), f = clamp((q - i - .5) * 2.4 + .5); b.d[y * W + x] = S[min(n, i + (f > bayer(x, y) ? 1 : 0))];
  } }
  const cLine = u32(P.chart), cLine2 = u32(P.chart2), star = ramp32(P.starRamp);
  // the chart engraved on the vault: arcs about the eye, spokes in elevenths
  for (const [r, a0, a1, d] of [[172, 2.6, 5.9, 0], [178, 2.6, 5.9, 0], [262, 2.9, 6.6, 3], [356, 3.1, 6.35, 0], [362, 3.1, 6.35, 0], [470, 3.4, 6.2, 2]]) b.arc(EX, EY, r, a0, a1, d ? cLine2 : cLine, d);
  for (let i = 0; i < 77; i++) { const a = i / 77 * TAU, l = i % 7 ? 5 : 14; if (a > 3.1 && a < 6.35) b.line(EX + cos(a) * 362, EY + sin(a) * 362, EX + cos(a) * (362 + l), EY + sin(a) * (362 + l), i % 7 ? cLine2 : cLine); }
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + .1; if (a > 3) b.line(EX + cos(a) * 178, EY + sin(a) * 178, EX + cos(a) * 356, EY + sin(a) * 356, cLine2, 2); }
  // stars: a few constellations with room between them, and a dust lane that follows the haze river
  const glint = (x, y, s) => { b.set(x, y, star[3]); for (let k = 1; k <= s; k++) for (const [i, j] of [[k, 0], [-k, 0], [0, k], [0, -k]]) b.set(x + i, y + j, star[k === s ? 0 : max(0, 3 - k)]); };
  for (let i = 0; i < 260; i++) { const x = hash(i, seed + 11) * W, on = i < 150, y = on ? 120 - (x - 480) * .36 - nz(x / 97) * 34 + (hash(i, seed + 12) + hash(i, seed + 14) - 1) * 80 : hash(i, seed + 12) * 330, k = hash(i, seed + 13); if (y < 2 || y > 330) continue; b.set(x, y, star[k > .82 ? 2 : k > .4 ? 1 : 0]); }
  const cons = [[[54, 62], [96, 38], [150, 60], [138, 112], [84, 126], [54, 62]], [[620, 40], [668, 72], [712, 46], [760, 66], [800, 30]], [[880, 190], [906, 232], [872, 268], [930, 286]], [[60, 250], [104, 228], [128, 270]]];
  cons.forEach((c, k) => { for (let i = 1; i < c.length; i++) b.line(...c[i - 1], ...c[i], cLine2, 0); c.forEach((q, i) => glint(q[0], q[1], (i + k) % 3 ? 2 : 4)); });
  // the light: a small hard sun with a graduated halo
  for (const [r, d] of [[27, 0], [40, 2]]) b.arc(sx, sy, r, 0, TAU, u32(P.halo), d);
  const sunR = ramp32(P.sunRamp); for (let y = -16; y <= 16; y++) for (let x = -16; x <= 16; x++) { const d = hypot(x, y); if (d < 15.4) b.set(sx + x, sy + y, sunR[d > 13.6 ? 1 : x - y < -9 ? 2 : 3]); }
  for (let i = 0; i < 13; i++) { const a = i / 13 * TAU - 1.57, l = i % 2 ? 23 : 31; b.line(sx + cos(a) * 19, sy + sin(a) * 19, sx + cos(a) * l, sy + sin(a) * l, sunR[1]); }
  const m = mats(P, P.skyRamp[4], stage === 2 ? .3 : .5), g = new Geo(W, H);
  if (stage < 2) {
    const k = stage ? .5 : 0, R = [[150, 1.28, .34], [128, .95, -.75], [108, 1.1, 1.15]], rings = half => R.forEach(([r, t, z], i) => g.ring(EX, EY, r, 5, 2.5, lerp(t, .35, k), lerp(z, .15, k), BRASS, (half === 1 ? 20 : 50) + i, { half, div: [33, 22, 11][i] }));
    rings(1);
    g.ball(EX, EY, 74, MARBLE, 40, (u, v) => { const s = v * .93 + u * .36, q = nz2(s * 9 + 30 + .35 * sin(u * 4)), e = hypot(u * 1.1, v); return { b: (q > .2 ? .07 : q < -.25 ? -.09 : 0) - .1, id: stage && e < .34 ? (e < .2 ? DARK : PINK) : abs(s - .2) < .035 ? BRASS : 0 }; });
    rings(2); g.shade(b, m, { contrast: .8 });
    if (stage) for (let i = 0; i < 9; i++) { const a = i * .7 + 2.9; crack(b, EX + cos(a) * 172, EY + sin(a) * 172, a, 50 + hash(i, seed) * 120, seed + i, star[2], star[0]); }
  } else openEye(b, g, P, seed, m, star);
  return b.px();
}
function crack(b, x, y, a, len, seed, c0, c1) { for (let l = 0, i = 0; l < len; i++) { const s = 9 + hash(i, seed) * 16, A = a + (hash(i, seed + 40) - .5) * 1.5, X = x + cos(A) * s, Y = y + sin(A) * s; b.line(x, y, X, Y, l < len * .5 ? c0 : c1); x = X; y = Y; l += s; } }
function openEye(b, g, P, seed, m, star) {
  const lidW = 344, nodes = []; for (let x = -400; x < 420;) { nodes.push([x, (hash(x, seed + 3) - .5) * 24]); x += round(14 + hash(x, seed + 4) * 46); }
  const fac = x => { let i = 0; while (i < nodes.length - 2 && nodes[i + 1][0] < x) i++; const [a, p] = nodes[i], [c, q] = nodes[i + 1]; return lerp(p, q, clamp((x - a) / (c - a))); };
  const shape = u => max(0, 1 - u * u), up = x => EY - 6 - x * .05 - 128 * shape(x / lidW) ** .82 + fac(x) * min(1, shape(x / lidW) * 3), lo = x => EY + 6 - x * .05 + 92 * shape(x / lidW) ** .95 + fac(x + 13) * .6 * min(1, shape(x / lidW) * 3);
  // shards of the vault folded outward: they are the lashes
  const N = 11; for (let i = 0; i < N; i++) { const x = lerp(-300, 306, (i + .2 + hash(i, seed + 20) * .5) / N), a = -1.57 + x / 300 * .95, L = 30 + 62 * shape(x / 330) + hash(i, seed + 21) * 34, w = 17 + hash(i, seed + 22) * 11, tip = [EX + x + cos(a) * L, up(x) + 3 + sin(a) * L], r = [EX + x + w, up(x + w) + 2]; g.poly([[EX + x - w, up(x - w) + 2], r, tip], STONE, 6 + (i & 1), -.06); g.poly([[EX + x + w * .1, up(x) + 2], r, tip], MARBLE, 8 + (i & 1), -.16); }
  for (let i = 0; i < 7; i++) { const x = lerp(-230, 250, (i + hash(i, seed + 30) * .7) / 7), a = 1.57 - x / 300 * .8, L = 16 + hash(i, seed + 31) * 26, w = 9; g.poly([[EX + x - w, lo(x - w) - 2], [EX + x + w, lo(x + w) - 2], [EX + x + cos(a) * L, lo(x) + sin(a) * L]], STONE, 6, .02); }
  for (let i = 0; i < 13; i++) { const x = lerp(-320, 320, i / 12), dn = i % 3 === 2; crack(b, EX + x, dn ? lo(x) : up(x), dn ? 1.57 - x / 400 : -1.57 + x / 330, 70 + hash(i, seed + 9) * 110, seed + i * 5, star[2], star[0]); }
  // pinholes: light from behind the vault falls through each star
  for (let i = 0; i < 46; i++) { const x = hash(i, seed + 61) * 960, y = hash(i, seed + 62) * 300, dx = x - EX, dy = y - EY; if (abs(dx) < lidW + 20 && y > up(dx) - 40 && y < lo(dx) + 26) continue; const d = hypot(dx, dy), L = 9 + hash(i, seed + 63) * 26; for (let k = 2; k < L; k++) { const X = round(x + dx / d * k), Y = round(y + dy / d * k); if (bayer(X, Y) > k / L - .1) b.set(X, Y, star[k < L * .4 ? 1 : 0]); } b.box(round(x), round(y), 2, 2, star[3]); }
  g.shade(b, m);
  const sc = ramp32(P.sclera), br = ramp32(P.brass), pk = ramp32(P.pinks), dk = ramp32(P.deep), mb = ramp32(P.marble), nS = sc.length - 1, fib = noise1(seed + 70, 121), fib2 = noise1(seed + 71, 77);
  for (let x = -lidW; x <= lidW; x++) { const u = up(x), l = lo(x); for (let y = floor(u) - 5; y <= l + 13; y++) {
    const X = EX + x, d0 = y - u, d1 = l - y; let c; if (d0 < 0) c = d0 < -2 ? br[1] : br[2]; else if (d1 < 0) { const q = -d1, w = 7 + 6 * shape(x / lidW); c = q < 2 ? mb[6] : q > w ? 0 : q < 4 ? mb[5] : q > w - 2 ? br[1] : ((X * 7 + 900) % 61) < 2 ? br[1] : br[q < 6 ? 4 : 3]; } else {
      const Y = y - EY, d = hypot(x, Y), a = atan2(Y, x) / TAU + 1, t = bayer(X, y); let v;
      if (d < 35) { const cr = hypot(x + 5, Y - 5); c = d > 33.4 ? mb[6] : cr > 34 ? mb[5] : cr > 32 ? br[3] : dk[d < 24 ? 0 : 1]; if (hypot(x - 11, Y + 12) < 4.5) c = mb[6]; }
      else if (d < 38) c = dk[1];
      else if (d < 62) { v = .42 + .34 * fib(a * 121) + (d - 38) / 24 * .3 - (Y < 0 ? .12 : -.1); c = pk[clamp(round(v * 5 + (t - .5) * .5), 0, 5)]; }
      else if (d < 67) c = br[d < 63.4 ? 1 : d > 65.5 ? 2 : x > Y ? 5 : 4];
      else if (d < 97) { const q = a * 11 % 1; v = .48 + .24 * fib2(a * 77) + (x - Y) / 97 * .22 - (d > 90 ? .16 : 0); c = min(q, 1 - q) * TAU * d / 11 < 1.2 ? dk[1] : br[clamp(round(v * 5 + (t - .5) * .5), 0, 5)]; }
      else if (d < 103) c = dk[d > 101 ? 2 : 1];
      else { const q = a * 22 % 1; v = .86 - (d - 103) / 330 + (q < .5 ? .05 : -.05) - (d < 108 ? .2 : 0) - max(0, Y + 10) / 92 * .3; if (abs(d - 142) < .6 || abs(d - 200) < .6) v -= .22; c = sc[clamp(round(v * nS + (t - .5) * .8), 0, nS)]; }
      const sh = d0 + t * 6 - 24 * shape(x / lidW); if (sh < 0 && d >= 38) c = d >= 103 ? sc[sh < -13 ? 0 : 1] : d < 62 ? pk[1] : d < 97 ? br[sh < -13 ? 0 : 1] : c;
    }
    if (c) b.set(X, y, c); } }
}

// ---------------------------------------------------------------- parallax layers. World y of the canvas top is TOP; the stage turns the same pieces.
const TOP = -400, LH = 580;
function layer(P, W, depth, tint, k, lift, fill, build, o) {
  const b = new Buf(W, LH, true), g = new Geo(W, LH, { wrap: true, ty: -TOP }), m = mats(P, tint, k, lift); build(g); g.shade(b, m, { contrast: o.contrast ?? .75 });
  // mist floor: long flat tongues, opaque underneath
  const edge = u32(mix(fill[0], P.skyRamp[7], .3)), p1 = round(W / 118), p2 = round(W / 37), n1 = noise1(o.seed, p1), n2 = noise1(o.seed + 1, p2), C = ramp32(fill);
  for (let x = 0; x < W; x++) { const e = o.mist + round((n1(x * p1 / W) * 15 + n2(x * p2 / W) * 5) / 7) * 7 - TOP; for (let y = max(0, e - 46); y < LH; y++) { const d = y - e, i = y * W + x; if (d < 0) { if (b.d[i] && 1 + d / 46 > bayer(x, y)) b.d[i] = C[0]; } else if (d === 0) b.d[i] = edge; else b.d[i] = C[clamp(floor((y - o.mist + TOP) / 34 + bayer(x, y) * .8), 0, C.length - 1)]; } }
  return { c: b.px(), depth, y: TOP };
}
const align = (stage, t, r) => stage === 2 ? [.06, 0] : stage ? [lerp(t, .1, .35), lerp(r, 0, .35)] : [t, r];

function layers(P, stage, seed) {
  const s2 = stage === 2, q = s2 ? 1 : 0, F = P.far;
  return [
    // 1. a hoop the size of a city, half sunk in haze
    layer(P, 1400, .06, F[0], .84, 0, [F[0], F[0], F[1]], g => {
      const a = align(stage, 1.02, -.42), c = align(stage, 1.3, .5); g.ring(1060, -120, 262, 13, 8, a[0], a[1], BRASS, 10, { div: 33, a0: s2 ? 0 : .5, a1: s2 ? TAU : 5.9 }); g.ring(1060, -120, 214, 9, 6, c[0], c[1], BRASS, 12, { div: 21 });
      g.paste(terrace({ w: 250, up: [7, 64, .1, .72], root: 96, rx: .1, rw: .7, cw: 12, st: 1 }, seed), 250, -70, q); if (stage) g.paste(flight(17, 9, 7, seed + 2, false), 640, -262, 2 + q);
    }, { seed: seed + 1, mist: -8 }),
    // 2. the far terraces: one great double building, one small fragment, a long rest
    layer(P, 1500, .14, F[1], .68, .02, [F[1], F[1], F[2]], g => {
      g.paste(terrace({ w: 330, up: [7, 78, .06, .66], down: [5, 58, .46, .94], root: 92, rx: .06, rw: .44, wall: .5, cw: 11, st: -1 }, seed + 3), 240, s2 ? -150 : -138, q);
      g.paste(flight(13, 9, 7, seed + 4), 905, -268, s2 ? 2 : 1); if (stage) g.paste(terrace({ w: 130, up: [5, 40, .1, .9], root: 40 }, seed + 6), 1130, -76, 2 + q);
    }, { seed: seed + 2, mist: 6 }),
    // 3. planets on rods, from one buried hub
    layer(P, 1600, .26, F[2], .5, .02, [F[2], F[2], F[3]], g => {
      const hx = 1010, hy = 60, arms = [[-236, -150, 31, 1], [-92, -300, 17, 0], [150, -226, 27, 0], [262, -120, 14, 0]];
      arms.slice(0, stage ? 4 : 3).forEach(([x, y, r, R], i) => { const X = s2 ? hx + [-128, -40, 24, 78][i] : hx + x, Y = s2 ? [-206, -218, -222, -222][i] : y, kx = lerp(hx, X, .34), ky = Y * .45; g.rod(hx, hy, kx, ky, 5, BRASS, 6); g.rod(kx, ky, X, Y, 3, BRASS, 6); g.ball(kx, ky, 5, BRASS, 9); planet(g, X, Y, r, 12, seed + i, R, s2 ? .25 : 1.2); });
      g.ball(hx, hy, 74, STONE, 8); g.ring(hx, hy, 92, 8, 4, s2 ? .06 : 1.25, 0, BRASS, 9, { div: 21 });
      g.paste(terrace({ w: 240, down: [5, 62, .3, .92], up: [5, 46, .04, .5], root: 44, rx: .02, rw: .3, cw: 10, ped: 0 }, seed + 12), 330, s2 ? -190 : -236, q);
      if (stage) g.paste(flight(9, 9, 7, seed + 14), 560, -150, 3 + q);
    }, { seed: seed + 3, mist: 22 }),
    // 4. nearer ruins: low in the play band, one big turned stair high above it
    layer(P, 1700, .42, F[3], .5, -.1, [F[3], F[3], F[4]], g => {
      g.paste(terrace({ w: 300, up: [5, 34, .52, .96], root: 70, cw: 12, ped: 0, rx: 0, rw: .9 }, seed + 21), 420, 16, 0); g.paste(flight(19, 11, 9, seed + 22), 1560, -290, s2 ? 1 : 2);
      if (stage) g.paste(terrace({ w: 170, up: [5, 40, .08, .9], root: 40, cw: 11 }, seed + 23), 1010, -300, 2 + q); g.ring(1420, 40, 118, 10, 5, s2 ? .06 : 1.1, s2 ? 0 : -.3, BRASS, 6, { div: 33 });
    }, { seed: seed + 4, mist: 34, contrast: .6 }),
    // 5. close rubble and one hanging colonnade at the very top
    layer(P, 1900, .62, F[4], .55, -.32, [F[4], F[4], F[5]], g => {
      g.paste(terrace({ w: 260, up: [5, 56, .1, .9], root: 30, cw: 14 }, seed + 31), 700, -388, 2); g.paste(terrace({ w: 210, root: 60, rx: .05, rw: .9 }, seed + 32), 1360, 34, 0); if (stage) g.paste(flight(7, 13, 10, seed + 33, false), 210, 20, q);
    }, { seed: seed + 5, mist: 52, contrast: .45 }),
  ];
}

// ---------------------------------------------------------------- ground
function ground(p, { x0, w, top, h, bottom, P, stage, seed }) {
  const E = 48, W = w + E * 2, H = p.h, g = new Geo(W, H, { tx: E - x0, ty: top }), hs = new Int32Array(W), bs = new Int32Array(W), s2 = stage === 2;
  // the underside is broken into blocks: seen upside down it is a stair
  for (let i = 0; i < W; i++) { const x = x0 - E + i, c = floor(x / 19); hs[i] = round(h(x)); bs[i] = max(hs[i] + 24, min(H - top - 3, round((bottom(c * 19 + 9) - 8 - hash(c, seed + 1) * 22) / 6) * 6)); }
  const RH = 29;
  for (let i = 0; i < W; i++) { const x = x0 - E + i, t = hs[i]; for (let y = t; y < bs[i]; y++) {
    const d = y - t, X = x + 47e4; let id = MARBLE, z = 24, b = 0;
    if (d < 7) { z = 30; b = d === 0 ? .1 : d < 3 ? .12 : -.04; if (X % 73 === 0 && d > 0) b = -.3; }
    else if (d < 9) b = -.36; else if (d < 11) { id = BRASS; b = -.06; }
    else if (d < 33) { const c = floor(X / 58), u = X - c * 58, k = hash(c, seed + 9); z = 22 + floor(k * 3); b = -.14 + (k - .5) * .1; if (!u) { z = 18; b = -.4; } } // ivory ashlar
    else if (d < 36) { z = 26; b = -.06; }
    else if (d < 49) { const u = X % 168, five = u < 56, seven = u >= 76 && u < 156, v = (five ? u : u - 76) % 12; id = STONE; z = 16; b = -.32; if ((five || seven) && v < 7 && d > 37 && d < 46) { z = 19; b = -.02; if (stage) { const k = floor((five ? u : u - 76) / 12); if (s2 || k === 0) { id = k ? BRASS : s2 ? PINK : BRASS; b = -.05; } } } } // frieze counted in fives and sevens
    else if (d < 51) { id = BRASS; z = 24; b = -.14; }
    else {
      const r = floor((y + 600) / RH), bw = 52 + floor(hash(r, seed + 3) * 34), off = floor(hash(r, seed + 4) * 80), c = floor((x + off) / bw), u = x + off - c * bw, v = (y + 600) - r * RH, k = hash(c * 13 + r * 101, seed + 5), depth = clamp((d - 50) / 130);
      id = k > .9 ? MARBLE : STONE; z = 18 + floor(k * 4); b = (id === MARBLE ? -.34 : -.1) - depth * .16 + (k - .5) * .1; if (u === 0 || v === 0) { id = STONE; z = 15; b = s2 && k > .62 ? .3 : -.26; }
    }
    g.put(x, y, id, z, 0, 0, b); } }
  // buried works, one to a bay, with empty bays between
  const BAY = 236, carve = (x, y, id, z, b = 0, open = 0) => { const i = round(x - x0 + E); if (i >= 0 && i < W && y > hs[i] + 53 && (open || y < bs[i] - 6)) g.put(x, y, id, z, 0, 0, b); };
  for (let n = floor((x0 - E - BAY) / BAY); n <= floor((x0 + w + E) / BAY) + 1; n++) {
    const kind = ((n % 5) + 5) % 5, bx = n * BAY + 80 + floor(hash(n, seed + 6) * 70), cx = bx, cy = kind === 1 ? min(round(bottom(bx)) - 26, 330) : 98; if (cx < x0 - 170 || cx > x0 + w + 170) continue;
    if (kind === 2 || kind === 4 && !stage) { if (bottom(bx) < 150) continue; // a constellation let into the greenstone in brass
      const q = [0, 1, 2, 3, 4, 5, 6].map(i => [cx - 78 + i * 26 + round(hash(n * 9 + i, seed + 50) * 12), 76 + round(hash(n * 9 + i, seed + 51) * 52)]); for (let i = 1; i < 7; i++) { const [a, b] = q[i - 1], [c, d] = q[i], m = max(abs(c - a), abs(d - b)); for (let k = 0; k <= m; k++) carve(round(lerp(a, c, k / m)), round(lerp(b, d, k / m)), BRASS, 16, s2 ? .1 : -.1); }
      q.forEach(([a, b], i) => { const r = i % 3 === 1 ? 3 : 2; for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) if (abs(j) + abs(k) <= r) carve(a + k, b + j, stage && i % 3 === 1 ? PINK : BRASS, 26, .1); });
    } else if (kind === 0 || kind === 3) { if (bottom(bx) < 148) continue; // a hall hanging upside down: its arches point at the void
      const t = kind ? 3 : 5, A = 26; for (let a = 0; a < t; a++) { const ax = floor(cx + (a - t / 2) * A); for (let j = -26; j < 40; j++) for (let i = 0; i < 19; i++) { const u = i - 9, v = j - 26; if (v < 0 || hypot(u, v) < 9.6) carve(ax + i, cy + j, s2 ? BRASS : DARK, 12, s2 ? .34 - (j + 26) / 66 * .75 : .1 + (40 - j) / 66 * .35); } if (stage && a % 2) for (let j = 0; j < 9; j++) for (let i = 0; i < 5; i++) carve(ax + 7 + i, cy - 26 + j, s2 ? PINK : GLOW, 13, .1); }
      for (let i = floor(-t * A / 2) - 6; i < t * A / 2 + 2; i++) for (let j = 0; j < 5; j++) carve(floor(cx) + i, cy - 31 + j, MARBLE, 25, 0);
    } else if (kind === 1) { // a buried wheel, eleven teeth
      const R = 44; for (let j = -R - 8; j <= R + 8; j++) for (let i = -R - 8; i <= R + 8; i++) { const d = hypot(i, j), a = atan2(j, i) / TAU * 11 + 11 + (s2 ? .5 : 0), f = a % 1, X = cx + i, Y = cy + j; if (d < R - 1 && d > R - 10) carve(X, Y, BRASS, 34, d > R - 2.5 ? .05 : -.04, 1); else if (d <= R + 6 && d >= R - 1) { if (f > .3 && f < .7) carve(X, Y, BRASS, 34, 0, 1); } else if (d < R - 9 && d > 12) { if (min(f, 1 - f) * TAU * d / 11 < 2) carve(X, Y, BRASS, 32, -.12, 1); else carve(X, Y, DARK, 12, .1); } else if (d <= 12) carve(X, Y, s2 && d < 7 ? PINK : BRASS, 36, d < 4 ? .2 : 0, 1); }
    } else if (kind === 4 && stage) for (let s = 0; s < 9; s++) for (let i = 0; i < 9; i++) for (let j = 0; j < 40 - s * 3; j++) carve(cx - 40 + s * 9 + i, cy - 22 + s * 6 + j, DARK, 14, .1 + j / 60);
  }
  // a temple built on the ceiling of the void, two bays in five; it only shows below the island's own underside
  for (let n = floor((x0 - E - BAY) / BAY) - 1; n <= floor((x0 + w + E) / BAY) + 1; n++) { const kind = ((n % 5) + 5) % 5; if (kind !== 1 && kind !== 3) continue;
    const cx = n * BAY + 200 + floor(hash(n, seed + 6) * 60), N = kind === 1 ? 7 : 5, y1 = min(round(bottom(cx)) + 40, H - top - 24), L = cx - N * 9; if (L > x0 + w + E || L + N * 18 < x0 - E) continue;
    const t = new Geo(N * 18 + 10, 130, { tx: 4 - L, ty: 100 - y1 }); for (let k = 0; k < N; k++) { const X = L + k * 18 + 5, H1 = k === 1 ? 78 : 100; t.cyl(X, y1 - 100, 9, H1, STONE, 9, 3); if (k !== 1) { t.box(X - 2, y1 - 4, 13, 4, MARBLE, 13, -.3); if (s2 && k > 2) t.box(X + 12, y1 - 12, 3, 8, PINK, 5); } }
    t.box(L + 20, y1, N * 18 - 18, 8, MARBLE, 14, -.34); t.box(L + 24, y1 + 8, N * 18 - 26, 3, BRASS, 12, -.2); t.box(L + 34, y1 + 11, N * 18 - 46, 6, STONE, 10);
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const j = y * t.w + x, i = x + L - 4 - x0 + E, Y = y + y1 - 100, k = (Y + top) * W + i; if (!t.id[j] || i < 0 || i >= W || Y < bs[i] || k >= g.id.length || g.id[k]) continue; g.id[k] = t.id[j]; g.z[k] = t.z[j]; g.nx[k] = t.nx[j]; g.ny[k] = t.ny[j]; g.b[k] = t.b[j] - (Y - bs[i] < 7 ? 26 : 0); }
  }
  const b = new Buf(w, H), M = playMats(P), lit = M[MARBLE].r, ink = u32(P.ink); g.shade(b, M, { ox: -E, veins: 0, wx: x0 - E, wy: -top });
  // pure light on the lip, ink along the underside
  for (let i = 0; i < w; i++) { const k = i + E, e = bs[k]; b.set(i, hs[k] + top, lit[6]); b.set(i, hs[k] + 1 + top, lit[5]); const dark = y => { if (!g.id[(y + top) * W + k]) b.set(i, y + top, ink); }; dark(e); for (const s of [-1, 1]) for (let y = bs[k + s]; y > e; y--) dark(y); }
  p.g.drawImage(b.px().c, 0, 0);
}

// ---------------------------------------------------------------- things to stand on
function platform(w, { kind = 'ledge', stage = 0, seed = 1, P }) {
  const cx = 16 + w / 2;
  return make(w + 32, 96, P, g => {
    if (kind === 'bounce') { // a marble cap on a flat watch spring
      for (let i = 0; i < 4; i++) g.ring(cx, 29 + i * 8, w / 2 - 5 - i * 1.5, 3, 1.5, 1.28, i % 2 ? .1 : -.1, BRASS, 6); g.box(cx - 13, 60, 26, 5, MARBLE, 22); g.box(cx - 9, 65, 18, 6, STONE, 20); g.box(cx - 5, 71, 10, 4, STONE, 18);
      g.box(16, 16, w, 7, MARBLE, 40); g.box(20, 23, w - 8, 3, PINK, 36); return;
    }
    if (kind === 'perch') { g.rod(cx, 24, cx, 60, 3, BRASS, 8); g.ring(cx, 62, 13, 2, 1, 1.2, .4, BRASS, 9, { half: 1 }); g.ball(cx, 62, 7, stage === 2 ? PINK : MARBLE, 12); g.ring(cx, 62, 13, 2, 1, 1.2, .4, BRASS, 12, { half: 2 }); g.box(16, 16, w, 5, MARBLE, 40); g.box(19, 21, w - 6, 4, MARBLE, 36); g.box(23, 25, w - 14, 3, BRASS, 34); return; }
    if (kind === 'slab') { // both faces are floors
      g.box(16, 16, w, 25, MARBLE, 14, -.14); g.box(16, 16, w, 5, MARBLE, 20, .08); g.box(16, 36, w, 5, MARBLE, 20, .2); g.box(16, 27, w, 3, DARK, 10); g.box(20, 28, w - 8, 1, PINK, 11, .1);
      const n = max(3, floor(w / 40) | 1); for (let i = 0; i < n; i++) { const x = 16 + (i + .5) * w / n; g.ball(x, 28, 5.5, BRASS, 18); g.ball(x, 28, 2.4, i % 2 ? DARK : PINK, 20); } for (const x of [16, 12 + w]) g.box(x, 21, 4, 15, BRASS, 18); return;
    }
    for (let j = 0, a = 24 + floor(hash(w, seed) * 5), ww = w - 22; j < 5 && ww > 12; j++) { slab(g, a, 27 + j * 9, ww, 10, j > 1 ? STONE : MARBLE, 8 - (j & 1), seed + j + w, 6); const c = 7 + hash(j, seed + w) * 16; a += c * .6; ww -= c * 1.7 + w * .08; } // ledge: a torn deck held by a half hoop
    if (w > 84) g.ring(cx + w * .16, 30, 17, 4, 1, .06, 0, BRASS, 12, { a0: .1, a1: 3.04, div: 21 });
    g.box(16, 16, w, 6, MARBLE, 24, .04); g.box(19, 22, w - 6, 5, MARBLE, 16, -.1); g.box(22, 24, w - 12, 1, BRASS, 16); if (stage === 2) for (let x = 30; x < w; x += 34) g.box(x, 23, 5, 3, PINK, 18);
  });
}
function growth(st, { P }) {
  return make(72, 176, P, g => {
    const b = 160; if (!st) { for (const [x, h, w] of [[14, 4, 8], [22, 7, 6], [45, 8, 7], [53, 4, 9]]) g.poly([[x, b], [x + w, b], [x + (x < 36 ? w - 5 : 4 + w * .4), b - h]], MARBLE, 6); g.box(28, b - 3, 17, 3, DARK, 2); g.ring(36, b + 1, 8, 2, 0, .02, 0, BRASS, 4, { a0: Math.PI, a1: TAU }); g.erase(0, b, 72, 16); return; }
    const top = b - st * 40; // drums of a column pushed up out of the ground, each clasped by a brass collar
    g.box(14, b - 5, 44, 5, MARBLE, 16); g.box(18, b - 9, 36, 4, MARBLE, 14);
    for (let k = 0; k < st; k++) { const y1 = b - 9 - k * 40, y0 = k === st - 1 ? top + 11 : y1 - 40, dx = k % 2 ? 2 : -1, w = 28 - k * 3; g.cyl(36 - w / 2 + dx, y0, w, y1 - y0, MARBLE, 8 + k % 2, 4); if (k) { g.box(36 - w / 2 - 3, y1 - 3, w + 6, 5, BRASS, 14); g.ball(36 + dx, y1 - 1, 3.4, PINK, 18); } }
    if (st > 1) g.ring(36, top + 40, 29, 4, 1.5, 1.2, -.22, BRASS, 5, { half: 2, div: 21 }); if (st > 2) { g.ring(36, top + 72, 26, 3, 1.5, 1.2, .3, BRASS, 5, { half: 2, div: 11 }); g.ball(61, top + 47, 5, MARBLE, 24); }
    g.box(16, top, 40, 5, MARBLE, 24, .06); g.box(19, top + 5, 34, 3, BRASS, 20); g.box(22, top + 8, 28, 4, MARBLE, 16);
  });
}
function tower({ P, stage = 0 }) {
  return make(56, 240, P, g => {
    g.cyl(8, 22, 34, 196, MARBLE, 10, 5); for (const y of [22, 88, 154]) { g.box(8, y, 35, 6, BRASS, 14); g.box(8, y + 2, 35, 1, DARK, 13); }
    g.ball(26, 125, 9, BRASS, 16); g.ball(26, 125, 5, stage === 2 ? PINK : DARK, 18);
    g.box(8, 0, 44, 7, MARBLE, 20, .05); g.box(8, 7, 41, 4, BRASS, 16); g.box(8, 11, 39, 11, MARBLE, 14); g.box(8, 218, 38, 6, MARBLE, 14); g.box(8, 224, 42, 7, MARBLE, 18); g.box(8, 231, 45, 9, MARBLE, 22);
  });
}

// ---------------------------------------------------------------- the great armillary clock. Eleven hours, thirteen rays, seven divisions within.
function landmark(state, { P, seed = 1 }) {
  const cx = 180, cy = 142, s2 = state === 2, wedge = TAU / 11;
  return make(360, 340, P, g => {
    // plinth: a stepped hill of marble with a stair cut in it
    for (let i = 0; i < 5; i++) { const w = 236 - i * 34, y = 308 - i * 12; g.box(cx - w / 2, y, w, 13, MARBLE, 12 + i * 2, -.08); g.box(cx - w / 2 - 3, y, w + 6, 4, MARBLE, 15 + i * 2, .04); }
    for (let i = 0; i < 10; i++) g.box(cx - 24 - i, 260 + i * 6, 48 + i * 2, 6, MARBLE, 28 + i, i % 2 ? -.02 : -.1); arch(g, cx - 11, 284, 22, 36, 4); if (state) g.box(cx - 3, 299, 6, 21, s2 ? PINK : GLOW, 5);
    g.cyl(cx - 13, 236, 26, 26, MARBLE, 26, 4); g.box(cx - 19, 256, 38, 5, BRASS, 30);
    if (!s2) { slab(g, 28, 292, 46, 12, MARBLE, 18, seed, 8); slab(g, 34, 304, 46, 16, STONE, 14, seed + 1, 6); }
    // the yoke
    g.ring(cx, cy, 134, 10, 2, .04, 0, BRASS, 30, { a0: .16, a1: Math.PI - .16, div: 33 }); for (const s of [-1, 1]) { g.ball(cx + s * 129, cy + 18, 9, BRASS, 40); g.ball(cx + s * 129, cy + 18, 4, state ? PINK : DARK, 42); }
    const R = s2 ? [] : state ? [[122, 8, .82, -.5, 33], [110, 7, 1.12, .42, 22], [96, 6, 1.0, 1.35, 11]] : [[122, 8, 1.2, .3, 33], [106, 7, 1.34, -.16, 22]];
    R.forEach(([r, w, t, z, d], i) => g.ring(cx, cy, r, w, 3.4, t, z, BRASS, 44 + i, { half: 1, div: d }));
    if (s2) { // the rings have all turned face on, and two marble lids stand open on their points
      [[128, 9, 33], [112, 6, 13]].forEach(([r, w, d], i) => g.ring(cx, cy, r, w, 2, .05, 0, BRASS, 36 + i, { div: d }));
      for (let i = 0; i < 13; i++) { const a = i / 13 * TAU - 1.571, c = cos(a), s = sin(a), l = 128 + (i % 2 ? 14 : 24), y = cy + s * l; if (y > 225 || !i) continue; g.poly([[cx + c * 122 - s * 5, cy + s * 122 + c * 5], [cx + c * 122 + s * 5, cy + s * 122 - c * 5], [cx + c * l, y]], BRASS, 34); g.ball(cx + c * l, y, i % 2 ? 2 : 4, i % 2 ? BRASS : MARBLE, 40); }
      const T = 138, lid = (y, d) => { const u = 1 - (y / T) ** 2; return u <= 0 ? 0 : u ** .86 * d; };
      for (let y = -T; y <= T; y++) { const o = lid(y, 104), n = lid(y, 80); for (let x = -o; x <= o; x++) { const X = round(x), e = abs(X) - n; if (e < 0) g.put(cx + X, cy + y, STONE, 40, 0, 0, -.16 + (hypot(X, y) < 84 ? .16 : 0)); else g.put(cx + X, cy + y, e < 3 ? BRASS : MARBLE, e < 3 ? 60 : 56, X > 0 ? .25 : -.35, 0, e < 3 ? 0 : (abs(y) % 23 === 11 ? -.3 : 0)); } }
      for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; for (let r = 68; r < (i % 2 ? 84 : 128); r++) { const x = cos(a) * r, y = sin(a) * r; if (abs(x) < lid(y, 80) - 3) g.put(cx + x, cy + y, BRASS, 42, 0, 0, .1 - (r - 68) / 200); } }
    }
    // the dial
    const D = 66; for (let y = -D; y <= D; y++) for (let x = -D; x <= D; x++) {
      const d = hypot(x, y); if (d > D) continue; const a = ((atan2(y, x) + 1.571) / wedge + 11) % 11, k = floor(a), f = min(a % 1, 1 - a % 1) * wedge * d, m = abs(a % 1 - .5) * wedge * d; let id, z = 62, b = 0;
      if (d > D - 6) { id = BRASS; z = 66; } else if (d > 25) {
        id = k % 2 && k !== 10 ? STONE : MARBLE; b = id === MARBLE ? -.02 : -.1; if (f < 1.1) { id = BRASS; z = 64; } if (d > D - 16 && d < D - 9 && m < 1 + k * .55 && (k < 2 || floor(m + .5) % 2 === 0)) { b = id === MARBLE ? -.45 : .35; }
        if (!state && (k === 4 || k === 7 && d > 44)) { id = DARK; z = 52; b = .1; } if (s2 && d < 43) { id = d > 40 ? BRASS : f < .8 ? DARK : PINK; if (d <= 40) b = .14 * sin(a * 37) + (d - 32) / 50; else z = 66; }
      } else if (d > 21) { id = BRASS; z = 68; } else { id = DARK; z = 56; b = s2 ? -.2 : .12; } if (s2 && hypot(x - 8, y + 9) < 4) { id = GLOW; b = .3; z = 70; } g.put(cx + x, cy + y, id, z, 0, 0, b); }
    if (!s2) {
      (state ? [-.62, 2.5] : [1.9, 1.32]).forEach((a, i) => { const l = i ? 34 : 54; g.rod(cx - cos(a) * 12, cy - sin(a) * 12, cx + cos(a) * l, cy + sin(a) * l, i ? 5 : 3, i || !state ? BRASS : PINK, 76); }); g.ball(cx, cy, 8, BRASS, 80); g.ball(cx, cy, 3.4, state ? PINK : DARK, 82);
      R.forEach(([r, w, t, z, d], i) => g.ring(cx, cy, r, w, 3.4, t, z, BRASS, 84 + i, { half: 2, div: d }));
      (state ? [[-1.1, 122, 10], [.35, 118, 7], [2.65, 126, 12]] : [[-.28, 122, 9]]).forEach(([a, l, r], i) => planet(g, cx + cos(a) * l, cy + sin(a) * l * (state ? .9 : .5), r, 104, seed + i, i === 2)); if (!state) g.ring(66, 300, 34, 6, 3, .5, .3, BRASS, 40, { a0: 3.3, a1: 5.7, div: 21 });
    } else for (const [x, y, q] of [[42, 262, 1], [318, 250, 3], [82, 288, 2]]) g.paste(flight(4, 8, 7, seed + x, false), x, y, q, 30);
    g.erase(0, 320, 360, 20);
  });
}

// ---------------------------------------------------------------- props
function props(o) {
  const { P, stage = 0, seed = 1 } = o, L = [], front = mats(P, P.abyss, .8, -.2), s2 = stage === 2, lamp = stage ? PINK : BRASS;
  const add = (w, h, fn, e = {}) => { const f = e.layer === 'front'; L.push({ c: make(w, h, P, fn, f ? { m: front, line: false } : {}), ax: w >> 1, ay: h - 2, weight: e.weight ?? 1, layer: e.layer || 'back', sway: e.sway || 0, ...(e.light ? { light: e.light } : {}) }); };
  // tabletop orrery on a tripod
  add(92, 96, g => { for (const x of [28, 46, 62]) g.rod(46, 62, x, 94, 3, BRASS, 6); g.rod(46, 66, 46, 34, 4, BRASS, 8); g.ring(46, 38, 40, 4, 1, 1.24, s2 ? 0 : -.12, BRASS, 10, { half: 1, div: 21 }); planet(g, 46, 34, 11, 14, seed); g.ring(46, 38, 40, 4, 1, 1.24, s2 ? 0 : -.12, BRASS, 20, { half: 2, div: 21 }); g.ball(82, 26, 5, MARBLE, 40); g.rod(82, 31, 80, 38, 2, BRASS, 38); g.ball(17, 48, 6, lamp, 40); g.ball(64, 51, 3.5, MARBLE, 40); }, { light: { x: 17, y: 48, r: 26, colour: P.accent } });
  // broken fluted column with its drum lying beside it
  add(84, 92, g => { column(g, 26, 14, 76, 22, 8, { flute: 4, broken: .12, seed }); g.box(9, 84, 34, 6, MARBLE, 18); g.ball(64, 77, 13, MARBLE, 10); g.ball(64, 77, 9, MARBLE, 12, () => ({ b: -.08 })); g.ball(64, 77, 3, DARK, 14); }, { weight: 1.2 });
  // telescope
  add(96, 84, g => { for (const x of [30, 50, 64]) g.rod(48, 46, x, 82, 3, BRASS, 6); g.rod(18, 60, 64, 28, 11, BRASS, 12); g.rod(56, 34, 84, 14, 16, MARBLE, 16); g.rod(82, 16, 86, 13, 19, BRASS, 20); g.rod(10, 65, 20, 58, 7, DARK, 14); g.ball(48, 44, 6, BRASS, 24); g.ball(48, 44, 2.4, lamp, 26); }, { weight: .8 });
  // leaning star-chart tablet
  add(70, 88, g => { g.poly([[12, 86], [6, 16], [22, 4], [58, 10], [62, 86]], MARBLE, 8, -.06); g.poly([[18, 78], [13, 22], [26, 12], [52, 16], [56, 78]], DARK, 5, .05); g.ring(36, 50, 17, 1, 0, .02, 0, BRASS, 5); chart(g, 16, 18, 38, 56, 5, seed + 2); g.box(4, 82, 62, 5, MARBLE, 14); });
  // a stair that has fallen on its side
  add(78, 96, g => { g.paste(flight(8, 7, 8, seed + 5), 34, 52, 3); g.box(8, 84, 54, 10, STONE, 26); g.box(5, 84, 60, 3, MARBLE, 28); }, { weight: .8 });
  // arch with a planet hung in it
  add(100, 112, g => { for (const x of [18, 82]) column(g, x, 40, 70, 13, 8, { seed }); g.ring(50, 40, 40, 13, 1, .03, 0, MARBLE, 14, { a0: Math.PI, a1: s2 ? TAU : 5.6, div: 21 }); g.rod(50, 12, 50, 46, 1.4, BRASS, 6); planet(g, 50, 54, 11, 12, seed + 4, 1, s2 ? .2 : 1.2); }, { weight: .7 });
  // upright astrolabe
  add(64, 82, g => { g.ring(32, 34, 29, 6, 1, .05, 0, BRASS, 10, { div: 13 }); g.ring(32, 38, 16, 3, 1, .05, 0, BRASS, 8, { div: 7 }); g.rod(12, 48, 52, 20, 3, s2 ? PINK : MARBLE, 14); g.ball(32, 34, 4, BRASS, 18); g.box(27, 62, 10, 12, BRASS, 8); g.box(16, 74, 32, 6, MARBLE, 14); });
  // hourglass lamp
  add(40, 60, g => { g.box(8, 4, 24, 5, BRASS, 12); g.box(6, 52, 28, 6, BRASS, 12); g.poly([[11, 9], [29, 9], [21, 30], [29, 52], [11, 52], [19, 30]], DARK, 6, .18); g.poly([[13, 16], [27, 16], [20, 30]], lamp, 7); g.poly([[20, 38], [29, 52], [11, 52]], lamp, 7); g.cyl(8, 9, 2, 43, BRASS, 10); g.cyl(30, 9, 2, 43, BRASS, 10); }, { weight: 1.1, light: { x: 20, y: 40, r: 30, colour: P.accent } });
  // needle: a marble gnomon ringed at a slant
  add(56, 130, g => { g.poly([[19, 120], [26, 6], [30, 6], [37, 120]], MARBLE, 8, -.04); g.poly([[28, 6], [30, 6], [37, 120], [28, 120]], MARBLE, 8, .1); g.ring(28, 58, 23, 4, 1.5, 1.2, s2 ? 0 : .35, BRASS, 6, { half: 2, div: 11 }); g.box(12, 118, 32, 10, MARBLE, 14); g.box(16, 114, 24, 4, BRASS, 12); g.ball(28, 6, 4, lamp, 16); }, { weight: .5 });
  // rubble
  add(56, 26, g => { g.poly([[4, 24], [8, 10], [22, 6], [27, 24]], MARBLE, 6, -.05); g.poly([[24, 24], [30, 14], [42, 12], [48, 24]], STONE, 9); g.poly([[42, 24], [46, 17], [53, 24]], MARBLE, 11); }, { weight: 1.4 });
  // foreground silhouettes
  add(120, 46, g => { g.ring(60, 52, 48, 7, 3, .5, .1, BRASS, 6, { a0: 3.2, a1: 6.2, div: 21 }); }, { layer: 'front', weight: .5 });
  add(100, 40, g => { g.paste(flight(6, 12, 5, seed + 9, false), 50, 6, 0); }, { layer: 'front', weight: .5 });
  return L;
}
function hook({ P }) { return make(40, 40, P, g => { g.box(12, 1, 16, 5, MARBLE, 12); g.rod(20, 6, 20, 14, 3, BRASS, 8); g.ring(20, 22, 13, 3, 1, .05, 0, BRASS, 8, { div: 7 }); g.ring(20, 22, 13, 2, 1, 1.25, -.3, BRASS, 6, { half: 2 }); g.ball(20, 30, 4.5, PINK, 30); }); }

// ---------------------------------------------------------------- inhabitants
function folk({ P }) {
  const M = P.marble, B = P.brass, K = P.pinks, S = P.stone, fr = (w, h, fn) => [0, 1, 2, 3].map(i => { const p = px(w, h); fn(p, i, i / 4 * TAU); p.outline(P.ink); return p; });
  return [
    // astronomers: ringed heads, long coats
    { kind: 'walk', fps: 6, count: 4, y: [0, 0], depth: .96, react: 'look', frames: fr(20, 30, (p, i) => { const b = i % 2, l = [0, 2, 0, -2][i]; p.rect(7 + l, 25, 2, 4, B[1]).rect(11 - l, 25, 2, 4, B[1]); p.poly([[8, 13 + b], [12, 13 + b], [15, 26], [5, 26]], S[3]); p.poly([[10, 13 + b], [12, 13 + b], [15, 26], [11, 26]], S[5]); p.rect(5, 25, 10, 1, B[4]); p.rect(9, 15 + b, 2, 9, M[5]); p.disc(10, 7 + b, 3, M[5]); p.rect(8, 9 + b, 4, 1, M[3]); p.dot(12, 7 + b, P.ink); p.ring(10, 7 + b, 6, B[4]); p.dot(10 + [6, 4, 0, -5][i], 7 + b + [0, -4, -6, -3][i], K[4]); p.rect(13, 17 + b, 4, 1, M[4]); p.rect(16, 14 + b, 1, 4, B[4]); }) },
    // dividers: drafting compasses that hop
    { kind: 'hop', fps: 8, count: 3, y: [0, 0], depth: .98, react: 'dance', frames: fr(24, 26, (p, i) => { const s = [4, 7, 9, 6][i], y = [0, 3, 6, 2][i]; p.line(12, 6 + y, 12 - s, 24, B[3], 2); p.line(12, 6 + y, 12 + s, 24, B[4], 2); p.dot(12 - s, 24, M[6]); p.dot(12 + s, 24, M[6]); p.rect(12 - s * .5, 14 + y * .4, s, 1, B[2]); p.disc(12, 5 + y, 3, B[4]); p.dot(13, 4 + y, B[5]); p.dot(12, 5 + y, K[4]); p.rect(11, 1 + y, 2, 2, M[5]); }) },
    // chart birds: folded star maps
    { kind: 'fly', fps: 9, count: 5, y: [-210, -110], depth: .8, react: 'scatter', frames: fr(34, 26, (p, i) => { const w = [-10, -3, 7, -1][i]; p.poly([[14, 13], [24, 12], [8, 12 + w * .8]], S[4]); p.poly([[4, 15], [16, 11], [26, 13], [15, 17]], M[4]); p.poly([[16, 11], [31, 11], [26, 14]], M[6]); p.poly([[12, 13], [22, 13], [15, 13 + w]], M[5]); p.line(13, 14, 24, 13, S[2]); p.dot(28, 12, P.ink); p.dot(17, 13 + round(w * .5), K[3]); }) },
    // a snail whose shell is an armillary sphere
    { kind: 'sit', fps: 4, count: 2, y: [0, 0], depth: .94, react: 'look', frames: fr(32, 26, (p, i, a) => { const e = i % 2; p.poly([[2, 25], [8, 20], [24, 20], [29, 14], [30, 25]], M[4]); p.rect(3, 24, 27, 1, M[2]); p.rect(27, 14 - e, 3, 8, M[5]); p.rect(28, 10 - e, 1, 5, M[4]); p.dot(28, 9 - e, K[3]); p.dot(28, 16, P.ink); p.disc(14, 13, 9, S[2]); p.disc(15, 12, 5, S[4]); p.ring(14, 13, 9, B[3]); for (let k = 0; k < 40; k++) { const t = k / 40 * TAU; p.dot(14 + cos(t) * 9 * cos(a / 2 + .4), 13 + sin(t) * 9, B[4]); } p.disc(14, 13, 2, K[3]); }) },
    // moon carp
    { kind: 'swim', fps: 6, count: 3, y: [-250, -160], depth: .7, react: 'scatter', frames: fr(44, 22, (p, i) => { const t = [0, 2, 0, -2][i]; p.poly([[14, 11], [2, 4 + t], [6, 11 + t], [1, 18 + t]], K[3]); p.oval(24, 11, 12, 6, S[4]); p.oval(26, 10, 10, 4, M[4]); p.poly([[20, 6], [28, 6], [22, 1]], K[2]); p.disc(33, 10, 2, M[6]); p.dot(34, 10, P.ink); p.line(18, 14, 30, 15, S[2]); for (let k = 0; k < 3; k++) p.line(18 + k * 4, 8, 17 + k * 4, 12, M[2]); }) },
  ];
}

export default {
  id: 'orrery', name: 'The Orrery', gravityWell: true, water: null, sun: SUN,
  weather: { kind: 'dust', density: .22, colour: '#e8d79a', wind: -4 },
  fit(f) { const m = f.meter || 4, odd = m === 2 || m % 4 === 0 ? 0 : m % 3 ? 1 : .55; return clamp(.12 + .34 * odd + .2 * f.range + .16 * f.density + .12 * f.mode + .1 * f.tonal * (1 - f.pulse) + .12 * (1 - f.pulse) - .08 * f.bright); },
  palette(v) {
    const H = 162 + ((v.key * 5) % 12 - 5.5) * 2.2 + (v.mode ? 5 : -5), e = (v.bright - .5) * .1, G = (s, l, d = 0) => hsl(H + d, s, clamp(l * (1 + e))), bh = 41 + (v.key % 5 - 2) * 1.6, Br = (s, l, d = 0) => hsl(bh + d, s, l), pk = 333 + (v.key % 3 - 1) * 5;
    const skyRamp = [G(.62, .045, 6), G(.58, .07, 5), G(.52, .105, 3), G(.46, .15), G(.4, .205, -3), G(.35, .27, -7), G(.3, .35, -13), G(.28, .44, -22)];
    const marble = [G(.42, .12, 8), G(.3, .22, 4), G(.2, .37, -6), hsl(96, .15, .56), hsl(56, .28, .73), hsl(47, .55, .87), hsl(48, .9, .96)];
    const brass = [Br(.5, .09, -14), Br(.55, .19, -12), Br(.58, .33, -8), Br(.6, .5, -2), Br(.75, .67, 3), Br(.92, .86, 9)];
    const stone = [G(.5, .07, 8), G(.42, .13, 5), G(.36, .2, 2), G(.3, .29, -2), G(.25, .4, -8), G(.24, .55, -18)];
    const pinks = [hsl(pk - 18, .7, .16), hsl(pk - 12, .75, .3), hsl(pk - 5, .85, .44), hsl(pk, .95, .58), hsl(pk + 6, 1, .72), hsl(pk + 20, 1, .89)];
    return {
      ink: G(.6, .035, 10), sky: [0, 1, 3, 4, 5, 6].map(i => skyRamp[i]), fog: skyRamp[6], rim: marble[5], light: marble[4], shadow: stone[1], abyss: G(.62, .045, 8), accent: pinks[3], accent2: brass[4],
      skyRamp, marble, brass, stone, pinks, deep: [G(.6, .035, 10), G(.55, .06, 8), G(.5, .1, 6), G(.45, .16, 3), G(.38, .24)], glow: [brass[3], brass[4], brass[5], '#fffbe6'],
      chart: mix(skyRamp[4], brass[3], .22), chart2: mix(skyRamp[3], brass[3], .13), halo: mix(skyRamp[6], brass[4], .35), starRamp: [mix(skyRamp[5], brass[4], .12), mix(skyRamp[6], brass[4], .4), brass[4], '#fff8de'], sunRamp: [brass[3], brass[4], brass[5], '#fffdf0'],
      sclera: [mix(stone[4], brass[2], .3), mix(stone[5], brass[3], .35), mix(stone[5], brass[4], .6), brass[4], mix(brass[4], brass[5], .5), brass[5], marble[6]],
      far: [G(.29, .335, -12), G(.32, .275, -8), G(.36, .215, -4), G(.42, .155, 0), G(.48, .1, 4), G(.55, .06, 8)],
    };
  },
  sky, layers, ground, platform, growth, tower, landmark, props, hook, folk,
};
