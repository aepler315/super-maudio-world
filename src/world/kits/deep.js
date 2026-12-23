// THE LANTERN DEEP: a cathedral grown inside, and under, a sleeping whale.
// Stage 0: a dim vault of ribs under a strange folded ceiling. Stage 1: lamps lit, coral singing.
// Stage 2: the ceiling opens its eye. It was always a whale; its belly is full of stars, and the ribs inhale.
import { Px, canvas, rng, hash, clamp, lerp, mix, hsl, rgb, bayer } from '../../art/px.js';
const TAU = Math.PI * 2, sm = u => { u = clamp(u); return u * u * (3 - 2 * u); };

/* ---------- raster: a wrapped pixel buffer with ramp shading, everything lit from the upper right ---------- */
const u32 = new Map();
const U = h => { let v = u32.get(h); if (v === undefined) { const [r, g, b] = rgb(h); v = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0; u32.set(h, v); } return v; };
const mixR = (r, c, a) => r.map(q => mix(q, c, a));
const longR = (cols, n) => Array.from({ length: n }, (_, i) => { const v = (i / (n - 1)) * (cols.length - 1), k = Math.min(cols.length - 2, Math.floor(v)); return mix(cols[k], cols[k + 1], v - k); });
/** Choose a ramp colour for value v in 0..1 with a thin dithered join. */
const pick = (r, v, x, y, k = 0.55) => r[clamp(Math.floor(clamp(v) * (r.length - 1) + 0.5 + (bayer(x, y) - 0.5) * k), 0, r.length - 1)];
/** Smooth curve through [[x,y],...] sorted by x. */
function spline(k) { return x => { const n = k.length; if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (x > k[i + 1][0]) i++; const s = j => { const a = k[Math.max(0, j - 1)], b = k[Math.min(n - 1, j + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); }, d = k[i + 1][0] - k[i][0], u = (x - k[i][0]) / d, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * k[i][1] + (u3 - 2 * u2 + u) * d * s(i) + (3 * u2 - 2 * u3) * k[i + 1][1] + (u3 - u2) * d * s(i + 1); }; }
const bez = (a, b, c, d) => u => { const v = 1 - u; return [v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0], v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1]]; };

class Ras {
  constructor(w, h, wrap = false) { this.w = w; this.h = h; this.wrap = wrap; this.d = new Uint32Array(w * h); }
  put(x, y, c) { x = Math.round(x); y = Math.round(y); if (y < 0 || y >= this.h) return; if (this.wrap) x = ((x % this.w) + this.w) % this.w; else if (x < 0 || x >= this.w) return; this.d[y * this.w + x] = U(c); }
  has(x, y) { if (this.wrap) x = ((x % this.w) + this.w) % this.w; return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[y * this.w + x] !== 0; }
  rect(x, y, w, h, c) { x = Math.round(x); y = Math.round(y); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c); return this; }
  /** Shaded tube along f(u). r(u) radius. opt.seg = joint spacing in px, opt.glow = colour of a marrow line. */
  tube(f, r, ramp, { n = 0, seg = 0, amb = 0.12, flat = 0, glow = null, k = 0.5, u0 = 0, u1 = 1 } = {}) {
    if (!n) { let L = 0, p = f(u0); for (let i = 1; i <= 12; i++) { const q = f(lerp(u0, u1, i / 12)); L += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; } n = Math.max(2, Math.ceil(L * 1.5)); }
    let run = 0, pr = f(u0);
    for (let i = 0; i <= n; i++) {
      const u = lerp(u0, u1, i / n), p = f(u), a = f(Math.max(0, u - 0.004)), b = f(Math.min(1, u + 0.004)); let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; run += Math.hypot(p[0] - pr[0], p[1] - pr[1]); pr = p;
      let R = typeof r === 'function' ? r(u) : r; const j = seg ? (run % seg) / seg : 0.5; if (seg) R *= 1 + 0.13 * Math.cos(j * TAU);
      for (let s = -R; s <= R + 0.01; s += 0.62) { const q = R > 0.6 ? s / R : 0, nx = -ty * q, ny = tx * q; let v = amb + (1 - amb) * clamp(nx * 0.62 - ny * 0.62 + Math.sqrt(Math.max(0, 1 - q * q)) * 0.42 + flat); if (seg && j < 0.1) v -= 0.22; const X = Math.round(p[0] - ty * s), Y = Math.round(p[1] + tx * s); this.put(X, Y, glow && Math.abs(s) < Math.max(0.7, R * 0.16) ? glow : pick(ramp, v, X, Y, k)); }
    } return this;
  }
  line(x0, y0, x1, y1, c, t = 0.5) { return this.tube(u => [lerp(x0, x1, u), lerp(y0, y1, u)], t, [c, c]); }
  ball(x, y, rx, ry, ramp, { amb = 0.1, k = 0.5, y0 = -1e9, y1 = 1e9 } = {}) { for (let j = Math.floor(y - ry); j <= y + ry; j++) if (j >= y0 && j <= y1) for (let i = Math.floor(x - rx); i <= x + rx; i++) { const nx = (i - x) / (rx + 0.3), ny = (j - y) / (ry + 0.3), q = nx * nx + ny * ny; if (q <= 1) this.put(i, j, pick(ramp, amb + (1 - amb) * clamp(nx * 0.55 - ny * 0.62 + Math.sqrt(1 - q) * 0.45), i, j, k)); } return this; }
  poly(pts, col) { let a = 1e9, b = -1e9; for (const p of pts) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); } for (let y = Math.floor(a); y <= b; y++) { const xs = [], yy = y + 0.5; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; if (p[1] <= yy !== q[1] <= yy) xs.push(p[0] + ((yy - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); } xs.sort((m, n) => m - n); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) this.put(x, y, typeof col === 'function' ? col(x, y) : col); } return this; }
  each(fn) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const v = this.d[y * this.w + x], o = fn(x, y, v); if (o !== undefined) this.d[y * this.w + x] = o; } return this; }
  /** Dissolve into water: amt(x,y) 0..1 toward colour c in stepped, dithered levels. */
  haze(c, amt, steps = 14) { const [r, g, b] = rgb(c); return this.each((x, y, v) => { if (!v) return; const a = clamp(Math.floor(clamp(amt(x, y)) * steps + bayer(x, y)) / steps); return a <= 0 ? undefined : (0xff000000 | (Math.round(lerp((v >> 16) & 255, b, a)) << 16) | (Math.round(lerp((v >> 8) & 255, g, a)) << 8) | Math.round(lerp(v & 255, r, a))) >>> 0; }); }
  outline(col) { const s = this.d.slice(), w = this.w, h = this.h, c = U(col); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!s[i] && ((x && s[i - 1]) || (x < w - 1 && s[i + 1]) || (y && s[i - w]) || (y < h - 1 && s[i + w]))) this.d[i] = c; } return this; }
  px() { const c = canvas(this.w, this.h), p = new Px(c), im = p.g.createImageData(this.w, this.h); new Uint32Array(im.data.buffer).set(this.d); p.g.putImageData(im, 0, 0); return p; }
}

/* ---------- living parts, shared by layers, props and the landmark ---------- */
const kelp = (r, x, y, h, ramp, sd, wide = 1) => { // gas-bladder kelp: S-curved stalk with drooping blades
  const ph = hash(sd, 3) * 6, A = (5 + h * 0.045) * wide, f = u => [x + Math.sin(u * 3.4 + ph) * A * u + Math.sin(u * 8 + ph) * 2 * u, y - h * u], n = Math.floor(h / 11);
  for (let i = 1; i <= n; i++) { const u = i / (n + 0.4), p = f(u), s = i & 1 ? 1 : -1, L = (9 + 9 * hash(i, sd)) * (1.12 - u * 0.65) * wide; r.tube(v => [p[0] + s * L * v, p[1] - L * 0.55 * Math.sin(v * 2.6) + v * v * L * 0.35], v => 0.4 + 2.5 * wide * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1)), s > 0 ? ramp : ramp.slice(0, -1), { amb: 0.2, k: 0.2 }); }
  r.tube(f, u => (1.5 - u * 0.9) * wide, ramp, { amb: 0.1 });
};
const fan = (r, x, y, h, ramp, sd, spread = 1) => { // gorgonian sea fan, light tips
  const g = rng(sd * 77 + 5), go = (a, b, ang, len, w, lv) => { const c = a + Math.cos(ang) * len, d = b + Math.sin(ang) * len, R = ramp.slice(Math.min(ramp.length - 2, lv >> 1)); r.tube(u => [lerp(a, c, u), lerp(b, d, u)], u => lerp(w, w * 0.72, u), lv > 3 ? R : ramp, { amb: 0.15 }); if (lv >= 6 || len < 3) return; const q = 0.24 + g() * 0.2; go(c, d, ang - q * spread, len * (0.72 + g() * 0.14), w * 0.7, lv + 1); go(c, d, ang + q * spread, len * (0.72 + g() * 0.14), w * 0.7, lv + 1); if (lv < 3 && g() < 0.5) go(c, d, ang, len * 0.7, w * 0.6, lv + 2); };
  go(x, y, -Math.PI / 2 + 0.06, h * 0.29, Math.max(1, h * 0.036), 0);
};
const pipe = (r, x, y, h, R, ramp, dark, o = {}) => { // tube-coral organ pipe with an open mouth and a speaking lip
  const b = o.bend || 0; r.tube(u => [x + b * u * u, y - h * u], u => R * (0.82 + 0.2 * u) + (u > 0.95 ? 1 : 0), ramp, { seg: o.seg || 0, amb: 0.08 }); const tx = x + b; r.ball(tx, y - h, R + 1.4, Math.max(1.5, R * 0.42), [ramp[ramp.length - 2], ramp[ramp.length - 1]], { amb: 0.4 }); r.ball(tx, y - h, R - 0.8, Math.max(0.8, R * 0.24), [dark, o.glow || dark], {});
  if (R > 4 && h > 40) { const my = y - Math.min(h * 0.3, 34); r.poly([[x - R * 0.45, my], [x + b * 0.08, my - R * 1.3], [x + R * 0.45, my]], dark); r.rect(x - R * 0.45, my, R * 0.9, 1, ramp[ramp.length - 1]); }
};
const plume = (r, x, y, h, ramp, sd) => { for (let i = 0; i < 9; i++) { const a = (i - 4) / 4, q = 1 - Math.abs(a) * 0.35; r.tube(u => [x + a * h * 0.75 * Math.sin(u * 1.5), y - h * q * Math.sin(u * 1.9) + a * a * h * 0.2 * u], u => 1.5 * (1 - u) + 0.5, i % 2 ? ramp : ramp.slice(1), { amb: 0.3 }); } };
const jelly = (r, x, y, R, ramp, lamp, o = {}) => { // chandelier jellyfish: bell, crown of lamps, lace arms
  const ph = o.ph || 0, sq = o.sq ?? 1, L = R * (o.len || 2.1), lite = ramp[ramp.length - 1], W = R * (2 - sq), H = R * 0.86 * sq, n = Math.max(4, Math.round(R / 4));
  for (let i = 0; i < n; i++) { const a = (i / (n - 1)) * 2 - 1, l = L * (0.72 + 0.4 * hash(i, 8)) * (1 - 0.35 * Math.abs(a)); r.tube(u => [x + a * W * 0.8 * (1 - 0.25 * u) + Math.sin(u * 5 + ph + i * 0.8) * (1 + R * 0.09) * u, y + l * u], 0.4, [ramp[1], ramp[2]], { amb: 0.5 }); }
  for (let i = -1; i <= 1; i++) r.tube(u => [x + i * R * 0.26 + Math.sin(u * 7 + ph + i) * R * 0.11 * u, y + L * 0.62 * u], u => R * 0.13 * (1 - u * 0.75) + Math.sin(u * 26) * R * 0.025, ramp, { amb: 0.35 });
  for (let j = Math.floor(-H); j <= R * 0.2; j++) for (let i = Math.floor(-W); i <= W; i++) { const q = j < 0 ? (i * i) / (W * W) + (j * j) / (H * H) : (i * i) / (W * W), lip = R * 0.1 * (1 + Math.cos((i / W) * Math.PI * n)); if (q > 1 || j > lip) continue; const nx = i / W, ny = Math.min(0, j / H), rib = Math.abs(Math.sin(Math.asin(clamp(nx / Math.sqrt(Math.max(0.05, 1 - ny * ny)), -1, 1)) * 3.5)); let v = 0.2 + 0.5 * clamp(nx * 0.55 - ny * 0.7 + Math.sqrt(Math.max(0, 1 - q)) * 0.05) + (q > 0.82 ? 0.22 : 0) + (rib < 0.16 && R > 9 ? 0.2 : 0); r.put(x + i, y + j, pick(ramp, v, i + 400, j + 400, 0.5)); }
  if (R > 6) r.tube(u => [x + R * (0.3 + 0.35 * u), y - H * (0.78 - 0.4 * u * u)], u => Math.max(0.5, R * 0.05), [lite, lite]);
  if (lamp) for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 2 - 1, lx = x + a * W * 0.9, ly = y + R * 0.2 + (1 - a * a) * R * 0.14, q = Math.max(0.8, R * 0.075); r.ball(lx, ly, q, q * 1.35, [lamp, '#fff6d8'], { amb: 0.35 }); }
};
/** Whale rib: a long tapered bone with a knuckled foot. */
const rib = (r, a, b, c, d, w, ramp, o = {}) => { const f = bez(a, b, c, d); r.tube(f, u => w * (1.02 - 0.68 * u) * (1 + 0.45 * Math.exp(-u * 26)), ramp, { amb: 0.08, ...o }); return f; };
const vertebra = (r, x, y, s, ramp) => { for (const k of [-1, 1]) r.tube(u => [x + k * s * (0.3 + 0.95 * u), y - s * (0.1 + 0.42 * u * u)], u => s * 0.2 * (1 - u * 0.75), ramp); r.poly([[x - s * 0.34, y], [x - s * 0.1, y - s * 0.95], [x + s * 0.2, y - s * 1.05], [x + s * 0.3, y]], (X) => ramp[X > x + s * 0.04 ? 3 : 1]); r.ball(x, y, s * 0.52, s * 0.42, ramp); r.ball(x - s * 0.04, y + s * 0.04, s * 0.24, s * 0.17, [ramp[0], ramp[1]]); };

/* ---------- the whale overhead. One geometry, three degrees of revelation ---------- */
const BELLY = spline([[108, 226], [190, 268], [330, 296], [470, 274], [600, 200], [720, 104], [850, 36], [980, -12]]), CROWN = spline([[108, 222], [126, 170], [178, 110], [270, 56], [400, 8], [520, -30]]), JAW = spline([[108, 223], [180, 238], [270, 229], [352, 206], [460, 136], [590, 38], [700, -50], [850, -150], [980, -230]]);
const EYE = [326, 176];
const fins = bez([474, 262], [566, 268], [640, 292], [676, 350]);

function sky(P, stage, seed) {
  const W = 960, H = 540, r = new Ras(W, H), S = P.st[stage], air = longR(S.sky, 20), low = longR([S.sky[5], S.sky[4], P.abyss], 12), hide = longR(S.whale, 13), sx = P.sun[0] * W, sy = P.sun[1] * H, show = [0.16, 0.36, 1][stage], g = rng(seed + 9);
  const beam = a => { const q = a * 17; return clamp(Math.sin(q) * 0.6 + Math.sin(q * 2.3 + 1.7) * 0.5 - 0.1); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x - sx, dy = (y - sy) * 1.12, d = Math.hypot(dx, dy); let c;
    const light = Math.exp(-d / 105) * S.glow, shaft = dy > -20 && y < 420 ? beam(Math.atan2(dx + 30, dy + 190)) * clamp(1.15 - d / 640) * sm((dy + 20) / 90) * S.shaft : 0;
    let v = Math.pow(clamp(y / 389), 1.35) * 0.93 + light + shaft - 0.1 * clamp((250 - x) / 300);
    if (y > 389) c = pick(low, (y - 389) / 120, x, y, 0.9);
    else {
      c = pick(air, v, x, y, 0.9); const yb = BELLY(x), yc = x < 520 ? CROWN(x) : -50, yj = Math.min(JAW(x), yb);
      if (x >= 108 && y < yb && y > yc) { // inside the whale
        const under = Math.max(0, 1 - (yb - y) / 74), rim = Math.max(0, 1 - (yb - y) / 5) * clamp((x - 330) / 160 + 0.4), near = Math.exp(-d / 170); let w;
        if (y > yj) { const u = (y - yj) / Math.max(1, yb - yj), n = 13, q = Math.pow(u, 0.86) * n, i = Math.floor(q), f = q - i, wid = (yb - yj) / n, fold = wid < 3.2 ? 0.45 : f < 0.2 ? -0.1 : f > 0.68 ? 0.98 : 0.35 + f * 0.55; w = 0.2 + 0.3 * u * u + (fold - 0.4) * 0.27 * clamp(wid / 6, 0.4, 1) + near * 0.42 + under * 0.1; if (stage === 2 && f < 0.2 && wid > 3) w = 0.05 + near * 0.2; }
        else { w = 0.1 + 0.16 * sm((y - yc) / Math.max(20, yj - yc)) + near * 0.3 + (y > yj - 2 ? -0.08 : 0) + 0.2 * Math.max(0, 1 - (y - yc) / 7) * clamp(x / 400); const e = Math.hypot((x - EYE[0]) * 0.72, y - EYE[1]); if (stage === 2 && e < 32) w += e > 25 ? 0.1 : -0.03; }
        w += rim * 0.5; const wc = pick(hide, w, x, y, 0.7); c = stage === 2 ? wc : mix(c, wc, show);
      }
    }
    r.put(x, y, c);
  }
  // pectoral fin: a hanging buttress until you know better
  { const hazeC = S.sky[4], R = mixR(longR(S.whale, 9), hazeC, [0.86, 0.72, 0.34][stage]), n = 320; for (let i = 0; i <= n; i++) { const u = i / n, p = fins(u), w = 46 * Math.pow(Math.sin(Math.pow(u, 0.6) * 2.7 + 0.42), 1.2) + 1; for (let s = 0; s < w; s += 0.6) { const x = Math.round(p[0] - s * 0.62), y = Math.round(p[1] + s * 0.78); if (y < BELLY(x) - 1) continue; r.put(x, y, pick(R, 0.92 - (s / w) * 0.72 + (Math.abs((s / w) * 5 % 1 - 0.5) < 0.09 && u < 0.8 && s > 4 ? -0.12 : 0), x, y, 0.6)); } } }
  // the moon seen from under the sea
  const M = P.sun[2] * [0.62, 0.72, 0.9][stage]; for (let j = -M - 14; j <= M + 14; j++) for (let i = -M - 14; i <= M + 14; i++) { const x = Math.round(sx + i), y = Math.round(sy + j), rr = Math.hypot(i, j) + (stage < 2 ? Math.sin(j * 0.32 + 1) * 1.7 : 0); if (rr < M) { const cr = Math.hypot(i - M * 0.2, j + M * 0.2) / M; r.put(x, y, pick(S.moon, 1.06 - cr * 0.62 + (hash(Math.round(i / 7 + Math.sin(j * 0.2)), Math.round(j / 5), 4) < 0.14 ? -0.2 : 0), x, y, 0.6)); } else if (rr < M + 9 && bayer(x, y) > (rr - M) / 9) r.put(x, y, S.moon[0]); }
  if (stage < 2) { // asleep: one long closed lid that passes for a flaw in the vault
    const c = mix(S.sky[1], S.sky[3], stage ? 0.42 : 0.26), k = mix(S.sky[0], S.sky[1], 0.3); for (let i = -24; i <= 24; i++) { const q = i / 24, y = EYE[1] + 7 * Math.sqrt(1 - q * q) - i * 0.13; r.rect(EYE[0] + i, y, 1, 2, k); r.put(EYE[0] + i, y + 2, c); if (i % 8 === 3 && Math.abs(i) < 20) r.rect(EYE[0] + i + 1, y + 3, 1, 2, k); }
    return drift(r, S, seed).px(); }
  // stage 2: stars in the open water, in the pleats and written on the back
  for (let i = 0; i < 150; i++) { const x = g() * W, y = Math.pow(g(), 1.4) * 215, inside = x > 108 && y < BELLY(x) && (x > 520 || y > CROWN(x)); if (inside || Math.hypot(x - sx, y - sy) < 90) continue; star(r, x, y, g() < 0.1 ? 2 : g() < 0.35 ? 1 : 0, S.star); }
  for (let k = 1; k < 13; k++) { const u = Math.pow((k + 0.09) / 13, 1 / 0.86); let x = 160 + g() * 24; while (x < 720) { const yb = BELLY(x), yj = JAW(x), wid = (yb - yj) / 13; if (wid > 3.4) star(r, x, yj + u * (yb - yj), wid > 5 && g() < 0.2 ? 2 : g() < 0.5 ? 1 : 0, g() < 0.2 ? P.accent : S.star); x += 7 + g() * 30; } }
  const con = [[176, 178], [214, 122], [262, 148], [300, 92], [372, 78], [420, 118], [386, 146], [470, 62], [548, 30]]; [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [4, 7], [7, 8]].forEach(([a, b]) => { const A = con[a], B = con[b], n = Math.hypot(A[0] - B[0], A[1] - B[1]); for (let i = 6; i < n - 5; i += 3) r.put(lerp(A[0], B[0], i / n), lerp(A[1], B[1], i / n), S.whale[3]); }); con.forEach((q, i) => star(r, q[0], q[1], i % 3 ? 2 : 3, S.star));
  for (let i = 0; i < 60; i++) { const x = 130 + g() * 500, y = CROWN(x) + g() * 200; if (y > 0 && y < JAW(x) - 10 && Math.hypot(x - EYE[0], y - EYE[1]) > 34) star(r, x, y, 0, S.whale[4]); }
  const [ex, ey] = EYE, lid = [S.whale[1], S.whale[2], S.whale[3], S.whale[4]]; // the eye, a small rose window
  for (let j = -17; j <= 17; j++) for (let i = -25; i <= 25; i++) { const q = Math.abs(i) / 25, up = -15 * Math.pow(1 - q * q, 0.8), dn = 11 * Math.pow(1 - q * q, 0.9), X = ex + i, Y = ey + j + Math.round(i * -0.13); if (q > 1 || j < up - 2 || j > dn + 1.5) continue; if (j < up || j > dn) { r.put(X, Y, j < up ? lid[0] : lid[3]); continue; } const e = Math.hypot(i - 1, j + 2); r.put(X, Y, e < 5 ? '#170f38' : e < 6.4 ? P.gold[3] : e < 12.5 ? (Math.abs(Math.sin(Math.atan2(j + 2, i - 1) * 6)) < 0.3 ? P.coral[1] : pick(P.gold, 0.95 - (e - 6) / 9 + (j < -4 ? -0.35 : 0), X, Y, 0.6)) : e < 13.6 ? P.coral[0] : pick([S.whale[4], S.whale[5]], 0.4 + i / 50, X, Y)); }
  r.rect(ex + 3, ey - 6, 3, 3, '#fffbe6'); r.put(ex - 3, ey + 1, P.gold[4]); r.tube(u => [ex - 30 + 62 * u, ey - 13 - Math.sin(u * 2.9) * 11 - u * 7], u => 1.5 * Math.sin(u * 3.1) + 0.4, [S.whale[3], S.whale[4]]);
  return drift(r, S, seed).px();
}
const star = (r, x, y, s, c) => { x = Math.round(x); y = Math.round(y); if (s < 1) return r.put(x, y, mix(c, '#5a63a8', 0.45)); r.put(x, y, s > 1 ? '#ffffff' : c); if (s > 1) for (let i = 1; i < s; i++) { const q = i > 1 ? mix(c, '#5a63a8', 0.5) : c; r.put(x - i, y, q); r.put(x + i, y, q); r.put(x, y - i, q); r.put(x, y + i, q); } };
/** One far shoal, kept as a single shape: a comma of fish turning in the light. */
const drift = (r, S, seed) => { const g = rng(seed + 31), c = mix(S.sky[3], S.sky[1], 0.45), l = mix(S.sky[4], S.sky[5], 0.5); for (let i = 0; i < 46; i++) { const u = g(), w = (g() - 0.5) * 26 * Math.sin(u * 2.8), x = 812 + 74 * u + w * 0.3, y = 262 + 46 * Math.sin(u * 3.3) - 30 * u + w; r.rect(x, y, 3, 1, c); r.put(x + 1, y - 1, i % 4 ? c : l); r.put(x - 1, y + (i & 1), c); } return r; };

/* ---------- layers ---------- */
const farCathedral = (P, S, stage) => { // depth .06: the drowned city beyond, one great church then open sea floor
  const W = 1440, T = 300, H = T + 190, r = new Ras(W, H, true), f = S.sky[5], R = [mix(S.mid, f, 0.42), mix(S.mid, f, 0.56), mix(S.mid, f, 0.72)], [d, m, l] = R, win = stage ? mix(stage > 1 ? P.gold[3] : P.gold[2], f, stage > 1 ? 0.15 : 0.35) : d;
  const block = (x, y, w, h) => { r.rect(x, T - y - h, w, h + 40, m); r.rect(x + w - Math.max(2, w >> 3), T - y - h, Math.max(2, w >> 3), h + 40, l); r.rect(x, T - y - h, Math.max(1, w >> 2), h + 40, d); }, spire = (x, y, w, h, lean = 0) => { r.poly([[x, T - y], [x + w / 2 + lean, T - y - h], [x + w, T - y]], (X, Y) => X > x + w * 0.56 + ((T - y - Y) / h) * lean * 0.9 ? l : m); }, lancet = (x, y, w, h) => { r.rect(x, T - y, w, h, win); r.put(x + (w >> 1), T - y - 1, win); if (w > 3) r.rect(x + 1, T - y - 1, w - 2, 1, win); };
  // west tower, broken; nave; leaning crossing spire; buttresses
  block(300, 0, 46, 128); spire(300, 128, 15, 34); spire(331, 128, 15, 22); r.poly([[312, T - 128], [318, T - 143], [325, T - 135], [333, T - 128]], m); block(346, 0, 128, 66); r.poly([[346, T - 66], [360, T - 92], [474, T - 92], [474, T - 66]], (x, y) => (x + y) % 9 < 1 ? d : l); block(474, 0, 40, 104); spire(470, 104, 48, 124, 13); block(514, 0, 58, 54); r.ball(572, T - 26, 26, 28, [m, l], {}); r.rect(546, T - 24, 52, 40, m);
  for (let i = 0; i < 5; i++) { const x = 358 + i * 24; lancet(x, 50, 4, 17); r.rect(x + 9, T - 66, 3, 70, l); r.put(x + 10, T - 70, l); r.put(x + 10, T - 69, l); } lancet(318, 104, 7, 30); lancet(318, 58, 7, 26); lancet(489, 88, 9, 34); r.ball(494, T - 118, 6, 6, [win, win]); for (const x of [530, 545, 560]) lancet(x, 38, 4, 18);
  // far to the right: one lone standing arch and a tilted bell tower
  r.tube(bez([1010, T + 4], [1006, T - 82], [1040, T - 118], [1066, T - 122]), u => 7 - u * 2, [d, m, l]); r.tube(bez([1118, T + 4], [1122, T - 60], [1104, T - 104], [1074, T - 118]), u => 7 - u * 3.4, [d, m, l]); spire(1012, 60, 12, 0); block(1156, 0, 20, 30);
  const top = x => T - 12 - 9 * Math.sin((x / W) * TAU * 2 + 1) - 7 * Math.sin((x / W) * TAU * 3) - (x > 250 && x < 640 ? 5 : 0); for (let x = 0; x < W; x++) for (let y = Math.round(top(x)); y < H; y++) r.put(x, y, y < top(x) + 2 ? l : m);
  r.haze(f, (x, y) => clamp((y - T + 96) / 120) * 0.92); return { c: r.px(), depth: 0.06, y: -T };
};
const ribVault = (P, S, stage) => { // depth .14: the nave of ribs marching into the haze, then a rest, then one fallen rib
  const W = 1680, T = 400, H = T + 210, r = new Ras(W, H, true), fog = S.sky[4], open = stage === 2 ? 1 : 0, N = 6, at = i => { const s = Math.pow(0.76, i); return { s, x: 412 + (1 - s) * 520, y: T + 22 - (1 - s) * 40, W: 236 * s, H: 352 * s }; };
  for (let i = N - 1; i >= 0; i--) {
    const { s, x, y, W: w, H: h } = at(i), R = mixR(S.bone, fog, 0.3 + 0.62 * (1 - s)), ap = open * 0.42, lift = 1 + open * 0.07, gl = stage === 2 && i < 5 ? mix(P.glow[i % 2 ? 2 : 1], fog, 0.62 * (1 - s)) : null, wd = 17 * s + 1.2;
    const L = rib(r, [x - w, y], [x - w * (1.2 + ap * 0.4), y - h * 0.5], [x - w * (0.6 + ap * 1.25), y - h * (0.8 + 0.16 * open) * lift], [x - w * (0.02 + ap * 0.92), y - h * lift], wd, R, { glow: gl });
    const Q = rib(r, [x + w, y], [x + w * (1.16 + ap * 0.4), y - h * 0.5], [x + w * (0.58 + ap * 1.25), y - h * (0.8 + 0.16 * open) * lift], [x + w * (0.02 + ap * 0.92), y - h * lift], wd, R, { glow: gl });
    if (stage < 2) vertebra(r, x, y - h * lift - 1, 27 * s + 1, R); else { for (const f of [L, Q]) { const e = f(1); r.ball(e[0], e[1], 7 * s + 1, 7 * s + 1, mixR([P.coral[2], P.gold[2], P.gold[4]], fog, 0.5 * (1 - s))); } }
    // cartilage tracery between each rib and the next: thin mullions, only up high, clear of the play band
    if (i < 3) for (const [f, k] of [[L, -1], [Q, 1]]) { const a = f(0.52), b = f(0.8); r.tube(u => [lerp(a[0], b[0], u) - k * 30 * s * Math.sin(u * 3.14), lerp(a[1], b[1], u) + 12 * s * Math.sin(u * 3.14)], 1.6 * s, R); if (stage) { const m = f(0.72); jelly(r, m[0] - k * 26 * s, m[1] + 46 * s, 11 * s, mixR(S.jelly, fog, 0.4), P.gold[3], { ph: i, len: 1.5 }); r.line(m[0] - k * 26 * s, m[1] + 6, m[0] - k * 26 * s, m[1] + 36 * s, R[2], 0.4); } }
  }
  const R = mixR(S.bone, fog, 0.46); rib(r, [1130, T + 14], [1170, T - 96], [1330, T - 150], [1452, T - 88], 15, R, { glow: stage === 2 ? mix(P.glow[1], fog, 0.3) : null }); for (let i = 0; i < 4; i++) vertebra(r, 1500 + i * 33, T - 2 - (i === 1 ? 5 : 0), 24 - i * 3, R);
  const tp = x => T + 4 - 10 * Math.sin((x / W) * TAU + 0.6) - 9 * Math.sin((x / W) * TAU * 3 + 2) - 3 * Math.sin((x / W) * TAU * 8), G = mixR([S.mid, S.sky[4], S.sky[5]], fog, 0.45); for (let x = 0; x < W; x++) for (let y = Math.round(tp(x)); y < H; y++) r.put(x, y, pick(G, 1 - (y - tp(x)) / 60, x, y, 0.8));
  r.haze(S.sky[5], (x, y) => clamp((y - T + 128) / 150) * 0.74); return { c: r.px(), depth: 0.14, y: -T, breathe: stage === 2 ? 1 : 0.25 };
};
const organLoft = (P, S, stage) => { // depth .26: the coral organ. One big mass, one small answer, chandeliers above the rest
  const W = 1800, T = 400, H = T + 210, r = new Ras(W, H, true), fog = S.sky[4], A = mixR(S.coral, fog, 0.42), B = mixR(S.rock, fog, 0.34), dk = mix(S.rock[0], fog, 0.3), glow = stage ? mix(P.gold[stage > 1 ? 3 : 2], fog, 0.2) : dk, base = x => T - 6 - 14 * Math.sin((x / W) * TAU * 2 - 0.6) - 5 * Math.sin((x / W) * TAU * 7);
  const organ = (x0, y0, hs, R0) => { let x = x0; const q = hs.map((h, i) => { const R = R0 * (0.62 + 0.5 * Math.min(1, h / 190)), o = [x + R, h, R]; x += R * 1.9; return [...o, i]; }); q.sort((a, b) => b[1] - a[1]); for (const [cx, h, R, i] of q) { if (stage === 2) plume(r, cx, y0 - h - 1, R * 3.1, mixR(P.coral.slice(1), fog, 0.24), i); pipe(r, cx, y0, h, R, i % 5 === 2 ? mixR(S.bone, fog, 0.36) : A, dk, { glow, seg: 17, bend: (i % 3 - 1) * 2 }); } return x; };
  const y0 = T - 62, end = organ(560, y0, [226, 252, 214, 168, 128, 98, 84, 96, 122, 150, 128, 92], 13.5);
  // gallery under the pipes: arcade cut into the rock
  for (let x = 530; x < end + 34; x++) { const u = (x - 530) / (end - 496), e = Math.round(4 * Math.sin(u * 40) + 9 * Math.pow(Math.abs(u * 2 - 1), 6) * 3); for (let y = y0 - 4 + e; y < T + 60; y++) r.put(x, y, pick(B, (y < y0 + e ? 0.95 : y < y0 + 5 + e ? 0.62 : y < y0 + 8 + e ? 0.16 : 0.44 - (y - y0) / 260) + u * 0.12, x, y, 0.6)); }
  for (let i = 0; i < 5; i++) { const x = 566 + i * 46; r.poly([[x, T + 30], [x, y0 + 32], [x + 5, y0 + 21], [x + 13, y0 + 15], [x + 21, y0 + 21], [x + 26, y0 + 32], [x + 26, T + 30]], (X, Y) => X > x + 23 ? B[3] : stage && Y > y0 + 26 && Y < y0 + 34 && X > x + 9 && X < x + 15 ? glow : dk); }
  fan(r, 512, T - 14, 92, A, 4, 1.1); fan(r, end + 60, T - 8, 62, mixR(S.bone, fog, 0.5), 6, 1.2);
  organ(1420, T - 12, [62, 96, 74, 40], 9); for (let i = 0; i < 3; i++) kelp(r, 1490 + i * 15, T, 150 + i * 46 - (i === 2 ? 90 : 0), mixR(S.kelp, fog, 0.5), i + 2, 1.2);
  const J = mixR(S.jelly, fog, 0.2), lamp = stage ? mix(P.gold[3], fog, 0.1) : null; jelly(r, 1120, T - 214, stage === 2 ? 46 : 38, J, lamp, { len: 1.9 }); if (stage) { jelly(r, 1232, T - 262, 20, J, lamp, { ph: 2 }); jelly(r, 1030, T - 286, 14, J, lamp, { ph: 4 }); } if (stage === 2) { jelly(r, 290, T - 236, 30, J, lamp, { ph: 1 }); jelly(r, 356, T - 190, 13, J, lamp, { ph: 3 }); }
  for (let x = 0; x < W; x++) { const t = Math.round(base(x)); for (let y = t; y < H; y++) if (!(x > 536 && x < end + 26 && y < T + 6)) r.put(x, y, pick(B, 0.8 - (y - t) / 60 + (y < t + 2 ? 0.2 : 0), x, y, 0.8)); }
  r.haze(S.sky[4], (x, y) => clamp((y - T + 185) / 190) * 0.76); return { c: r.px(), depth: 0.26, y: -T, breathe: stage === 2 ? 0.5 : 0 };
};
const kelpCurtain = (P, S, stage) => { // depth .42: a parted curtain of kelp and long low dunes. Quiet inside the play band.
  const W = 1560, T = 380, H = T + 230, r = new Ras(W, H, true), fog = S.sky[4], K = mixR(S.kelp, fog, 0.36), G = mixR(S.rock, fog, 0.24), top = x => T + 2 - 15 * Math.sin((x / W) * TAU + 2.6) - 9 * Math.sin((x / W) * TAU * 3) - 3 * Math.sin((x / W) * TAU * 9 + 1);
  [[1130, 210, 1.5], [1152, 318, 1.7], [1181, 356, 1.9], [1216, 290, 1.6], [1238, 176, 1.4], [330, 120, 1.2], [348, 178, 1.4]].forEach(([x, h, w], i) => kelp(r, x, top(x) + 8, h, K, i + 11, w));
  fan(r, 700, top(700) + 4, 46, mixR(S.coral, fog, 0.5), 21, 1.2); r.ball(800, top(800) + 8, 46, 26, G); r.ball(846, top(840) + 8, 24, 15, G);
  for (let x = 0; x < W; x++) { const t = Math.round(top(x)); for (let y = t; y < H; y++) r.put(x, y, pick(G, (y < t + 2 ? 0.95 : 0.66) - (y - t) / 110, x, y, 0.8)); }
  r.haze(S.sky[4], (x, y) => 0.12 + clamp((T - 10 - y) / 60) * 0.2 * (y > T - 200 ? 1 : 0)); return { c: r.px(), depth: 0.42, y: -T };
};
const nearReef = (P, S, stage) => { // depth .62: dark reef saddle, tallest shape 44px, closes the abyss below the islands
  const W = 1400, T = 80, H = T + 330, r = new Ras(W, H, true), G = longR([P.abyss, S.rock[0], S.rock[1], mix(S.rock[2], S.sky[3], 0.35)], 9), top = x => T + 18 - 17 * Math.sin((x / W) * TAU - 0.5) - 8 * Math.sin((x / W) * TAU * 3 + 1) - 3 * Math.sin((x / W) * TAU * 11), C = mixR(S.coral.slice(0, 4), S.rock[1], 0.5);
  r.ball(420, top(420) + 2, 40, 17, G.slice(3)); r.ball(472, top(470) + 4, 22, 13, G.slice(3)); for (const [x, h, q] of [[330, 30, 6], [343, 42, 6.5], [357, 24, 5]]) pipe(r, x, top(x) + 6, h, q, C, S.rock[0], { glow: stage ? P.gold[1] : null }); fan(r, 980, top(980) + 5, 44, C, 9, 1.3);
  for (let x = 0; x < W; x++) { const t = Math.round(top(x)); for (let y = t; y < H; y++) { const r2 = t + 46 + 12 * Math.sin((x / W) * TAU * 2 + 2), r3 = t + 104 + 16 * Math.sin((x / W) * TAU * 3), d0 = y - t, d = d0 > r3 - t ? d0 - (r3 - t) + 62 : d0 > r2 - t ? d0 - (r2 - t) + 30 : d0, sc = Math.sin(x * TAU * 20 / W + Math.sin(y * 0.09) * 2) * 0.05; r.put(x, y, pick(G, (d < 2 ? 1 : 0.8 - d / 150) + sc, x, y, 0.8)); } }
  if (stage) for (let i = 0; i < 26; i++) { const x = hash(i, 51) * W, y = top(x) + 16 + hash(i, 52) * 120, c = P.glow[i % 3 ? 0 : 1]; for (let k = 0; k < 2 + stage * 2; k++) r.put(x + k * 5 + hash(i, k, 3) * 4, y + 6 * hash(i, k, 4), c); }
  return { c: r.px(), depth: 0.62, y: -T };
};

/* ---------- ground: a slab of drowned nave, sand on top, carved courses, coral and bone beneath ---------- */
function ground(p, o) {
  const { x0, w, top, h, bottom, P, stage, seed } = o, under = X => { const k = Math.floor(X / 23); return Math.round(bottom(X) - 26 * Math.pow(Math.abs(Math.sin(X * 0.031 + 2 * Math.sin(X * 0.011))), 1.6) - 13 * lerp(hash(k, 71, seed), hash(k + 1, 71, seed), sm(X / 23 - k))); }, S = P.st[stage], H = p.h, r = new Ras(w, H), hs = [], bs = []; for (let i = -2; i < w + 2; i++) { hs.push(Math.round(h(x0 + i))); bs.push(under(x0 + i)); }
  const st = longR([mix(P.abyss, S.stone[0], 0.4), ...S.stone], 11), sand = S.sand, RH = 17, cr = longR(mixR(S.coral.slice(0, 4), S.stone[1], 0.58), 8);
  for (let i = 0; i < w; i++) {
    const X = x0 + i, t = hs[i + 2], b = bs[i + 2], sandD = 7 + Math.round(2.4 * Math.sin(X * 0.09) + 2 * Math.sin(X * 0.037 + 1)), L = hs[i + 1], RR = hs[i + 3];
    for (let y = t; y <= b; y++) {
      const d = y - t, up = b - y, cy = y + top; if (cy < 0 || cy >= H) continue; let c;
      if (y < RR && d > 0) c = y < RR - 1 && d > 2 ? st[8] : S.sand[3]; else if (y < L && d > 2) c = P.ink; // step faces: lit to the right, ink to the left
      else if (d === 0) c = sand[4]; else if (d === 1) c = hash(X >> 2, 5, seed) < 0.35 ? sand[4] : sand[3]; else if (d < sandD - 2) c = pick([sand[1], sand[2], sand[3]], 1 - d / sandD + 0.12 * Math.sin(X * 0.21), X, y, 0.7); else if (d < sandD) c = sand[1]; else if (d === sandD) c = st[1];
      else {
        const row = Math.floor((y + 400) / RH), ry = (y + 400) - row * RH, off = hash(row, 3, seed) * 60, bw = 34 + Math.floor(hash(row, 4, seed) * 18), col = Math.floor((X + off) / bw), rx = Math.floor(X + off - col * bw), id = hash(col, row, seed), deep = clamp((y + 26) / 160), wear = hash(X >> 3, y >> 3, seed);
        const rough = Math.sin(X * 0.019 + seed) + 0.8 * Math.sin(X * 0.043 + y * 0.05) + (y - 34) / 34 + (hash(X >> 3, y >> 3, 12) - 0.5) * 0.08;
        if (rough > 0.55) { // living rock: rounded boulders, each lit from the upper right
          let b1 = 1e9, b2 = 1e9, bx = 0, by = 0, bi = 0; const gx = Math.floor(X / 26), gy = Math.floor(y / 19); for (let q = gy - 1; q <= gy + 1; q++) for (let k = gx - 1; k <= gx + 1; k++) { const ox = k * 26 + 26 * hash(k, q, 31), oy = q * 19 + 19 * hash(k, q, 32), e = Math.hypot((X - ox) * 0.75, y - oy); if (e < b1) { b2 = b1; b1 = e; bx = X - ox; by = y - oy; bi = hash(k, q, 33); } else if (e < b2) b2 = e; }
          const gap = b2 - b1, coral = bi < 0.1 && deep < 0.75; let v = 0.5 - deep * 0.46 + (bi - 0.5) * 0.12 + (bx * 0.7 - by) * 0.017; if (gap < 1.7) v = 0.07; else if (gap < 3.4 && bx - by > 3) v += 0.13; if (rough < 0.62) v = 0.06;
          if (up < 4) v = 0.3; c = coral && gap > 1.7 ? pick(cr, v * 1.15 - ((X * 3 + y * 5) % 11 < 1 ? 0.18 : 0), X, y, 0.4) : pick(st, v, X, y, 0.4); if (y === b) c = P.ink; r.put(i, cy, c); continue;
        }
        let v = 0.66 - deep * 0.56 + (id - 0.5) * 0.13; if (ry === 0 || rx === 0) v = 0.1 - deep * 0.1; else if (ry === 1 || rx === bw - 1) v += 0.2 * (1 - deep * 0.7); else if (ry === RH - 1 || rx === 1) v -= 0.13; if (wear < 0.07 && ry > 2 && ry < RH - 2) v -= 0.1;
        if (id < 0.2 && bw > 38 && d > 24) { const q = Math.hypot(rx - bw / 2, ry - 9); if (q < 6.6) { const a = Math.atan2(ry - 9, rx - bw / 2); v += q > 5.6 ? -0.26 : Math.abs(Math.sin(a * 3)) * 5.4 > q ? 0.12 : -0.22; } } // carved rosettes
        else if (id > 0.86 && d > 24 && ry > 3) { const a = Math.abs(rx - bw / 2) / (bw * 0.3); if (a < 1) v += ry > 4 + a * a * 7 ? -0.3 : 0; } // blind arches
        if (deep > 0.72) { const cl = Math.sin(X * 0.13 + 2 * Math.sin(y * 0.07)) + Math.sin(y * 0.17 + X * 0.05); v = lerp(v, 0.14 + cl * 0.05, clamp((deep - 0.72) * 5)); }
        if (up < 5) v = up < 2 ? 0.34 : v + 0.08; c = pick(st, v, X, y, 0.45);
      }
      if (y === b) c = P.ink; r.put(i, cy, c);
    }
    // sea-grass and shell on the lip, never above 5px
    const q = hash(X, 21, seed); if (Math.abs(L - t) < 2 && Math.abs(RR - t) < 2 && Math.sin(X * 0.045 + seed) > 0.35 && q < 0.5) { const n = 1 + Math.floor(q * 8); for (let y = 1; y <= Math.min(4, n); y++) r.put(i, t - y + top, y === n || y > 2 ? S.kelp[4] : S.kelp[2]); }
  }
  // cell features: read only world cells so every chunk agrees
  for (let k = Math.floor((x0 - 90) / 64); k <= Math.floor((x0 + w + 90) / 64); k++) {
    const q = hash(k, 91, seed), wx = k * 64 + 8 + hash(k, 92, seed) * 44, X = wx - x0, Y = Math.round(h(wx)) + top, B = bottom(wx) + top, inR = mixR(S.coral, S.stone[0], 0.36);
    const fos = mixR(S.bone.slice(0, 4), S.stone[1], 0.5);
    if (q < 0.13) { const y = Y + 46 + hash(k, 93, seed) * 30; for (let i = 0; i < 62; i++) { const a = i * 0.32, R = 1.5 + i * 0.22; r.ball(X + Math.cos(a) * R, y + Math.sin(a) * R, 1.8 + i * 0.035, 1.8 + i * 0.035, fos); } } // ammonite
    else if (q < 0.3) { const y = Y + 58 + hash(k, 93, seed) * 20; for (let i = 0; i < 6; i++) { r.tube(u => [X - 40 + i * 13 + 9 * Math.sin(u * 2.6), y + i * 1.5 + 24 * u], u => 2 - u, fos); r.ball(X - 40 + i * 13, y + i * 1.5, 5, 3.4, fos); } } // a smaller whale, long ago
    else if (q < 0.52) for (let i = 0; i < 3 + stage; i++) { const a = X + i * 8 - 12, y = Y + 22 + hash(k, i, 6) * 12; r.ball(a, y, 5, 4, inR); r.ball(a, y, 1.6, 1.3, [S.stone[0], stage ? P.gold[2 + (stage > 1)] : S.stone[0]]); } // polyps in the joints
    if (q > 0.5 && stage) { const y = Y + 56 + hash(k, 94, seed) * 16; r.poly([[X - 7, y + 16], [X - 7, y], [X, y - 10], [X + 7, y], [X + 7, y + 16]], P.ink); r.poly([[X - 5, y + 15], [X - 5, y], [X, y - 7], [X + 5, y], [X + 5, y + 15]], (a, b) => pick([P.gold[1], P.gold[2], P.gold[3]], 0.9 - Math.hypot(a - X, b - y - 6) / 13, a, b)); r.rect(X, y - 6, 1, 21, P.ink); r.rect(X - 5, y + 5, 11, 1, P.ink); } // someone lives in the crypt
    const n = 2 + Math.floor(q * 3); for (let i = 0; i < n; i++) { const a = X + i * 9, l = 12 + 30 * hash(k, i, 17); if (a < -12 || a > w + 12) continue; const by = under(Math.round(wx + i * 9)) + top; r.tube(u => [a + Math.sin(u * 3 + i + k) * 3 * u, by - 4 + (l + 6) * u], u => 3.6 * (1 - u) + 0.7, st.slice(0, 5), { amb: 0.05 }); if (stage === 2) r.ball(a + Math.sin(3 + i + k) * 3, by + l + 2, 1.8, 1.8, [P.glow[1], P.glow[3]]); }
  }
  p.g.drawImage(r.px().c, 0, 0);
}

/* ---------- things you stand on ---------- */
function platform(w, o) {
  const { P, stage, kind } = o, S = P.st[stage], r = new Ras(w + 32, 96), x0 = 16, x1 = 16 + w, cx = 16 + w / 2;
  if (kind === 'bounce') { // a sleeping jelly: flat springy bell
    const J = S.jelly; for (let i = 0; i < 5; i++) r.tube(u => [cx - 14 + i * 7 + Math.sin(u * 5 + i) * 3 * u, 32 + (18 + (i % 2) * 9) * u], 1, [P.coral[1], P.coral[2]], { amb: 0.4 });
    for (let y = 16; y < 38; y++) { const v = (y - 16) / 22, hw = (w / 2) * Math.pow(Math.sin(Math.min(1, 0.42 + v * 0.6) * 1.571), 0.7); for (let x = Math.ceil(cx - hw); x <= cx + hw; x++) { const n = (x - cx) / hw, lip = 34 + 2.5 * Math.cos(n * 14); if (y > lip) continue; r.put(x, y, pick(J, 0.5 + n * 0.28 - v * 0.25 + (Math.abs(Math.sin(n * 5.6)) < 0.16 ? 0.24 : 0) + (y > lip - 3 ? 0.25 : 0), x, y, 0.5)); } }
    for (let i = 0; i < 5; i++) r.ball(cx - 16 + i * 8, 37 - Math.abs(i - 2), 1.9, 2.4, [P.gold[1], P.gold[3], P.gold[4]]); r.rect(x0 + 1, 16, w - 2, 1, P.jet[4]); r.rect(x0 + 1, 17, w - 2, 1, P.jet[3]);
  } else if (kind === 'perch') { // bone capital with a hanging lamp
    r.tube(u => [cx, 20 + 19 * u], u => 10 - u * 7, S.bone); r.ball(cx - 9, 23, 4, 4, S.bone); r.ball(cx + 9, 23, 4, 4, S.bone); r.rect(x0, 16, w, 5, S.bone[3]); r.rect(x0, 16, w, 1, S.bone[4]); r.rect(x0, 20, w, 1, S.bone[1]); r.line(cx, 38, cx, 46, P.ink, 0.5); r.ball(cx, 51, 5, 6, stage ? [P.gold[1], P.gold[2], P.gold[4]] : [S.stone[1], S.stone[3], P.gold[2]]); r.rect(cx - 3, 45, 7, 2, S.bone[1]); r.rect(cx - 2, 57, 5, 2, S.bone[1]);
  } else if (kind === 'slab') { // a lintel fallen out of the nave: identical walkable faces above and below
    for (let y = 16; y <= 40; y++) for (let x = x0; x < x1; x++) { const e = y === 16 || y === 40, f = y === 17 || y === 39, m = ((x - x0) % 30) - 15, q = Math.hypot(m, y - 28); let v = e ? 1 : f ? 0.8 : y < 20 || y > 36 ? 0.62 : y === 20 || y === 36 ? 0.08 : 0.4; if (!e && !f && y > 20 && y < 36) { if (q < 6.8) v = q > 5.8 ? 0.8 : Math.abs(Math.sin(Math.atan2(y - 28, m) * 3)) * 5.6 > q ? 0.66 : 0.12; else if (Math.abs(m) > 13) v = 0.7; } if (x > x1 - 3) v += 0.2; if (x < x0 + 2) v -= 0.25; r.put(x, y, pick(e || f ? S.sand : S.stone, v, x, y, 0.4)); if (stage && q < 1.8) r.put(x, y, P.gold[3]); }
    if (stage) { r.ball(x0 + 8, 28, 5, 6, S.coral); r.ball(x1 - 12, 31, 4, 4, S.coral); r.ball(x1 - 6, 28, 5, 5, S.coral); }
  } else { // ledge: a split rib carrying a shelf of plate coral
    r.tube(u => [lerp(x0 + 5, x1 - 5, u), 25 + 7 * Math.sin(u * 3.14)], u => 4 + 3.4 * Math.sin(u * 3.14), S.bone.slice(0, 4), { seg: 26 });
    for (let i = 0; i * 17 < w - 16; i++) { const x = x0 + 9 + i * 17; r.ball(x, 23, 9, 5 + hash(i, w) * 4, S.coral.slice(0, 4), { y0: 21 }); }
    for (let x = x0; x < x1; x++) { r.put(x, 16, S.sand[4]); r.put(x, 17, S.sand[3]); r.put(x, 18, S.sand[2]); for (let y = 19; y < 22 + (hash(x >> 2, w) * 3 | 0); y++) r.put(x, y, S.sand[1]); }
    const f = (x, l, s) => r.tube(u => [x + Math.sin(u * 4 + s) * 3 * u, 30 + l * u], u => 2.2 * (1 - u) + 0.5, S.kelp, { amb: 0.2 }); f(x0 + 14, 26, 1); f(x0 + 21, 15, 2); f(x1 - 17, 20, 3); if (stage) { const x = x0 + w * 0.62; r.line(x, 34, x, 44, S.bone[1], 0.4); r.ball(x, 48, 4, 5, [P.gold[1], P.gold[2], P.gold[4]]); }
  }
  return r.outline(P.ink).px();
}
function growth(stage, o) { // a table coral that rises one storey at a time
  const { P } = o, S = P.st[o.stage || 0], r = new Ras(72, 176), C = S.coral, B = 160;
  if (!stage) { r.poly([[14, B], [20, B - 3], [27, B - 1], [31, B - 5], [36, B - 1], [43, B - 6], [47, B - 1], [55, B - 4], [60, B]], (x, y) => pick(S.sand, 0.35 + (x - 14) / 60, x, y)); r.poly([[24, B], [30, B - 2], [36, B + 1], [44, B - 3], [50, B], [40, B + 5], [30, B + 4]], P.ink); r.ball(37, B + 1, 6, 2, [P.coral[1], P.coral[3], P.gold[3]]); r.ball(30, B - 5, 2, 3, C); r.ball(45, B - 6, 2.4, 3, C); return r.outline(P.ink).px(); }
  const top = B - 40 * stage; r.tube(u => [36 + Math.sin(u * 3.1 * stage) * (stage - 1) * 2.4, B + 4 - (40 * stage + 1) * u], u => 7 + 3 * Math.exp(-u * 7) + 4 * Math.exp((u - 1) * 9), C, { seg: 13 });
  if (stage > 1) for (const [y, s] of stage > 2 ? [[B - 42, 1], [B - 78, -1]] : [[B - 38, -1]]) { r.tube(u => [36 + s * 15 * u, y - 9 * u * u], u => 4 - u, C); r.ball(36 + s * 18, y - 12, 10, 4, C); r.ball(36 + s * 18, y - 14, 8, 1.4, [C[3], C[4]]); r.ball(36 + s * 19, y - 5, 2, 2.4, [P.gold[1], P.gold[3]]); }
  pipe(r, 24, B + 2, 14, 3.4, S.bone, S.rock[0], {}); pipe(r, 49, B + 2, 20, 4, S.bone, S.rock[0], { glow: P.gold[2] });
  for (let y = top; y < top + 11; y++) { const hw = 21 - Math.pow((y - top) / 10, 2) * 11; for (let x = Math.ceil(36 - hw); x < 36 + hw; x++) r.put(x, y, y === top ? S.sand[4] : y === top + 1 ? C[4] : pick(C, 0.72 - (y - top) / 16 + (x - 36) / 90 + (x % 5 === 0 ? -0.2 : 0), x, y, 0.4)); }
  r.each((x, y) => y > B + 2 ? 0 : undefined); return r.outline(P.ink).px();
}
function tower(o) { // coral column: fluted shaft, straight left face at x = 8, polyps and brackets on the right
  const { P, stage } = o, S = P.st[stage], r = new Ras(56, 240), C = S.coral, B = S.bone;
  for (let y = 12; y < 240; y++) { const j = (y - 12) % 44, band = j < 7, hw = 27 + (band ? 3 : 0) + (y > 226 ? 5 : 0) + Math.round(5 * Math.max(0, 1 - (y - 12) / 16)); for (let x = 8; x < 8 + hw; x++) { const n = (x - 8) / hw, fl = Math.sin(n * 15.7 + 1.2); let v = 0.2 + n * 0.62 - (n > 0.92 ? 0.22 : 0) + (band ? 0 : fl * 0.16); if (band) v += j === 0 ? 0.3 : j === 6 ? -0.34 : 0.06; if (j === 7) v -= 0.26; if (x < 10) v = x === 8 ? 0.95 : 0.7; r.put(x, y, pick(band ? B : C, v, x, y, 0.45)); } }
  for (const [y, l, q] of [[48, 11, 5], [104, 8, 4], [150, 12, 5.5], [196, 7, 4]]) { r.tube(u => [34 + l * u, y - 10 * u * u], u => q * (1 - u * 0.35), C); r.ball(34 + l, y - 11, q * 0.9, 2, [C[3], C[4]]); r.ball(34 + l, y - 11, q * 0.45, 1, [S.rock[0], stage ? P.gold[3] : S.rock[0]]); }
  for (let i = 0; i < 6; i++) r.ball(13 + i * 5, 10 - (i % 2) * 2, 3.2, 4, i % 2 ? C : B); return r.each((x) => x < 8 ? 0 : undefined).outline(P.ink).px();
}

/* ---------- landmark: the rose window, held by ribs ---------- */
function landmark(state, o) {
  const { P } = o, S = P.st[state], r = new Ras(360, 340), cx = 180, cy = 160, B = 320, R = 82, bn = mixR(S.bone, S.sky[4], [0.22, 0.14, 0.04][state]), op = state === 2 ? 1 : 0, gl = state === 2 ? P.glow[2] : null, sn = longR(mixR(S.stone, S.sky[4], 0.12), 8);
  const pair = (w, h, wd, tipx, tipy, ramp) => { for (const s of [-1, 1]) { const f = rib(r, [cx + s * w * 0.62, B + 4], [cx + s * w * (1.3 + op * 0.12), B - h * 0.42], [cx + s * w * (0.66 + op * 0.72), B - h * (0.76 + op * 0.18)], [cx + s * tipx, B - tipy], wd, ramp, { glow: gl }); if (state === 2) { const e = f(1); r.ball(e[0], e[1], 4.5, 4.5, [P.coral[2], P.gold[2], P.gold[4]]); } } };
  pair(134, 300, 10, lerp(10, 122, op), lerp(304, 306, op), mixR(bn, S.sky[4], 0.34)); if (state === 2) { for (let i = 0; i < 24; i++) { const a = -Math.PI * (i + 0.5) / 24, l = i % 2 ? 150 : 126; for (let q = 104; q < l; q += 4) { const x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q; r.put(x, y, P.glow[q > 124 ? 1 : 2]); } if (i % 2) star(r, cx + Math.cos(a) * l, cy + Math.sin(a) * l, 2, S.star); } }
  if (state === 2) for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU, ca = Math.cos(a), sa = Math.sin(a), Lp = 33 + (i % 3 === 1 ? 5 : 0); for (let q = 0; q < Lp; q += 0.5) { const hw = 17 * Math.sin(Math.pow(1 - q / Lp, 0.62) * 1.75); for (let s = -hw; s <= hw; s += 0.55) { const x = cx + ca * (R - 4 + q) - sa * s, y = cy + sa * (R - 4 + q) + ca * s, X = Math.round(x), Y = Math.round(y); r.put(X, Y, pick(P.coral, 0.28 + q / Lp * 0.42 + (s / hw) * (sa * -0.2 + ca * -0.05) + ca * 0.12 - sa * 0.1 + (Math.abs(s) < 0.8 ? 0.2 : 0) + (Math.abs(s) > hw - 1.4 ? 0.22 : 0), X, Y, 0.5)); } } } // the frame flowers
  // plinth
  for (let y = 236; y < B + 8; y++) { const k = y < 262 ? 0 : y < 292 ? 1 : 2, hw = [y < 252 ? 50 : 66, 56, 84][k] + (k === 2 ? (y - 292) * 0.5 : 0); for (let x = Math.ceil(cx - hw); x < cx + hw; x++) { const e = y === 236 || y === 252 || y === 292, m = ((x - cx + 200) % 22) - 11, v = e ? 0.95 : k === 1 ? (Math.abs(m) < 7 && y > 268 + Math.abs(m) ? 0.12 : 0.5) : ((y - 252) % 13 === 0 || (x + (y > 306 ? 14 : 0)) % 28 === 0) ? 0.2 : 0.52; r.put(x, y, pick(sn, v + (x - cx) / 520 - (y - 252) / 340, x, y, 0.45)); } }
  // tracery, polar
  const wake = i => state === 2 ? 1 : state === 1 ? (hash(i, 77) < 0.55 ? 1 : 0) : 0, glass = [P.coral, P.glow, P.gold, P.glow];
  for (let j = -R - 1; j <= R + 1; j++) for (let i = -R - 1; i <= R + 1; i++) {
    const q = Math.hypot(i, j) / R, a = Math.atan2(j, i) + (state < 2 ? 0.09 : 0), x = cx + i, y = cy + j; if (q > 1) continue; let v = 0.5 + (i * 0.6 - j * 0.6) / R * 0.22, pane = null, lum = 0;
    const s12 = a / TAU * 12 + 12, k = Math.floor(s12), f = s12 - k - 0.5, arc = Math.abs(f) * TAU / 12 * q * R, s24 = a / TAU * 12 + 12.5, k2 = Math.floor(s24), f2 = (s24 - k2 - 0.5) * TAU / 12 * q * R;
    if (q > 0.88) { v += q > 0.975 || q < 0.9 ? 0.28 * (i - j > 0 ? 1 : -0.7) : 0; if (Math.abs((((a / TAU * 36) % 1) + 1) % 1 - 0.5) < 0.09) v -= 0.3; }
    else if (q > 0.34) { const c1 = Math.hypot((q - 0.7) * R, arc); if (c1 < 11.2) { const lobes = 9.2 + 1.7 * Math.cos(3 * Math.atan2(arc * Math.sign(f), (q - 0.7) * R)); if (c1 < lobes) { pane = k; lum = 1 - c1 / 13; } else v += 0.16; } else if (q < 0.62 && arc < 1 + (q - 0.34) * R * 0.3) { pane = k + 40; lum = 0.45 + (q - 0.36) * 1.2; } else if (q > 0.76 && Math.hypot((q - 0.82) * R, f2) < 3.3) { pane = k2 + 80; lum = 0.8; } else v -= 0.05; }
    else if (q > 0.3) v += 0.22; else if (state < 2) { const p6 = Math.abs(Math.sin(a * 3)); if (q < 0.07) v += 0.2; else if (q < 0.12 + p6 * 0.15) { pane = 120 + Math.floor(a / TAU * 6 + 6); lum = 0.8 - q; } }
    let c = pick(sn, v, x, y, 0.45);
    if (pane !== null) { const on = wake(pane), G = glass[(pane + (pane > 79 ? 2 : pane > 39 ? 1 : 0)) % 4]; c = on ? pick(G, 0.38 + lum * 0.56 + (state === 1 ? -0.14 : 0), x, y, 0.5) : pick([S.rock[0], S.rock[1], S.rock[2]], 0.3 + lum * 0.4 + (i - j) / R * 0.25, x, y, 0.5); }
    if (state === 2 && q <= 0.3) { const e = Math.hypot(i, j), ir = Math.sin(a * 24) * 0.12; c = e < 10 ? '#130d33' : e < 11.4 ? P.gold[4] : pick(P.gold, 1 - (e - 11) / 17 + ir, x, y, 0.5); if (e > 23) c = P.coral[1]; }
    r.put(x, y, c);
  }
  if (state === 2) { star(r, cx + 3, cy - 4, 3, '#ffffff'); star(r, cx - 4, cy + 3, 1, P.glow[3]); }
  if (state === 0) { r.tube(u => [cx - 60 + 46 * u, cy - 54 + 70 * u + Math.sin(u * 14) * 4], 0.5, [S.rock[0], S.rock[0]]); for (let i = -R; i <= R; i++) { const t = Math.round(52 + 2.5 * Math.sin(i * 0.07 + 1) - 0.13 * i); for (let j = t; j < R + 3; j++) if (Math.hypot(i, j) < R - 7) r.put(cx + i, cy + j, pick(mixR(S.sand.slice(0, 4), S.sky[3], 0.4), (j - t < 2 ? 0.95 : 0.62) - (j - t) / 60, cx + i, cy + j)); } }
  // near ribs clasp the wheel like hands
  pair(112, 262, 13, lerp(16, 128, op), lerp(262, 232, op), bn); if (state < 2) { vertebra(r, cx, B - lerp(262, 268, op), 21, bn); vertebra(r, cx, B - 304, 15, mixR(bn, S.sky[4], 0.34)); }
  for (const k of [-1, 1]) { const x = cx + k * 72, m = mixR(S.rock, S.sky[4], 0.16); r.ball(x - k * 16, B + 4, 19, 11, m); r.ball(x + k * 4, B + 5, 24, 15, m); r.ball(x + k * 24, B + 5, 14, 9, m); }
  if (state) { const C = mixR(S.coral, S.sky[4], 0.12); fan(r, 82, B + 2, 54 + state * 10, C, 3, 1.1); for (const [x, h, q] of [[258, 34, 6], [271, 50, 7], [286, 26, 5.5]]) { if (state === 2) plume(r, x, B - h, 17, P.coral.slice(1), x); pipe(r, x, B + 4, h, q, C, S.rock[0], { glow: P.gold[2] }); } }
  return r.px();
}

/* ---------- props, hook, folk ---------- */
function props(o) {
  const { P, stage, seed } = o, S = P.st[stage], bk = S.sky[4], C = mixR(S.coral, bk, 0.2), B = mixR(S.bone, bk, 0.24), K = mixR(S.kelp, bk, 0.18), N = mixR(S.stone, bk, 0.2), ln = mix(P.ink, bk, 0.24), on = stage > 0, list = [], lamp = on ? [P.gold[1], P.gold[2], P.gold[4]] : [N[1], N[3], P.gold[1]];
  const add = (w, h, fn, weight, sway = 0, light = null, layer = 'back') => { const r = new Ras(w, h + 6); fn(r, w >> 1, h); if (layer === 'back') r.outline(ln); list.push({ c: r.px(), ax: w >> 1, ay: h, weight, layer, sway, ...(light && on ? { light } : {}) }); };
  const lg = (x, y, r) => ({ x, y, r, colour: P.gold[2] });
  add(76, 98, (r, x, y) => { r.tube(bez([x - 6, y + 4], [x - 14, y - 50], [x - 8, y - 92], [x + 12, y - 84]), u => 3.6 - 2 * u, B, { seg: 12 }); r.ball(x - 6, y + 1, 11, 5, N); r.line(x + 12, y - 83, x + 12, y - 74, ln, 0.4); angler(r, x + 10, y - 62, 12, mixR(S.rock.slice(1), S.jelly[3], 0.25), lamp, P, 0); }, 1.1, 0.15, lg(64, 26, 46)); // anglerfish lamp post
  add(60, 62, (r, x, y) => { r.tube(u => [x, y + 3 - 28 * u], u => 4 - u, C); for (const s of [-1, 1]) { r.tube(u => [x + s * 20 * Math.sin(u * 1.57), y - 20 - 22 * u + 14 * Math.sin(u * 3.1) * 0.6], u => 3 - u, C); r.ball(x + s * 20, y - 43, 5, 2, B); r.ball(x + s * 20, y - 48, 2, 4, lamp); } r.tube(u => [x, y - 24 - 24 * u], 2.4, C); r.ball(x, y - 48, 6, 2.4, B); r.ball(x, y - 54, 2.4, 4.6, lamp); }, 0.9, 0.05, lg(30, 10, 34)); // candelabrum coral
  add(100, 92, (r, x, y) => fan(r, x, y + 4, 74, C, 12 + stage, 1), 0.9, 0.35);
  add(66, 82, (r, x, y) => { for (const [dx, h, q] of [[-15, 32, 6], [2, 54, 7.5], [17, 24, 5]]) { if (stage === 2) plume(r, x + dx, y - h, q * 1.7, C.slice(1), 1); pipe(r, x + dx, y + 4, h, q, dx === 2 ? B : C, N[0], { seg: 11, glow: on ? P.gold[2] : null }); } }, 1, 0.1);
  add(76, 46, (r, x, y) => { for (let i = -30; i < 30; i++) for (let j = 0; j < 24; j++) { const cap = i > 19, sh = cap ? 0 : 3; if (j < sh || j > 23 - sh || (i < -27 + ((j * 7) % 5))) continue; const n = (j - sh) / (23 - 2 * sh), fl = ((j - sh) % 4); r.put(x + i, y - 21 + j - Math.round(i * 0.06), pick(N, 0.92 - n * 0.75 + (cap ? (i === 20 ? -0.3 : 0.08) : fl === 3 ? -0.26 : fl === 0 ? 0.1 : 0), x + i, j, 0.4)); } r.ball(x - 12, y - 19, 7, 5, C); r.ball(x - 3, y - 18, 4, 3, C); r.tube(u => [x + 6 + 5 * u, y - 18 - 12 * u], u => 2.6 - u, C); }, 0.8); // fallen column
  add(62, 40, (r, x, y) => { r.ball(x, y - 6, 24, 12, B, { y0: y - 7 }); for (let i = -3; i <= 3; i++) r.tube(u => [x + i * 7 * u, y + 5 - 13 * u], u => 0.5 + u * 3.4, i > 0 ? B : B.slice(0, 4), { amb: 0.15 }); r.ball(x, y - 9, 20, 3, [C[1], C[2]]); for (let i = -3; i <= 3; i++) r.ball(x + i * 7, y - 11 - (3 - Math.abs(i)), 4, 3, B); r.ball(x + 2, y - 15, 4, 4, on ? lamp : [B[2], B[4]]); }, 0.8, 0, lg(33, 25, 26)); // clam font
  add(44, 128, (r, x, y) => { kelp(r, x - 6, y + 4, 122, K, 5, 1.1); kelp(r, x + 9, y + 4, 74, K, 8, 0.9); }, 0.8, 0.8);
  add(48, 72, (r, x, y) => { for (let j = 0; j < 66; j++) { const hw = j < 24 ? 17 * Math.sqrt(1 - Math.pow((24 - j) / 24, 2)) + 3 : 20; for (let i = -Math.round(hw); i <= hw; i++) { const in_ = Math.abs(i) < hw - 5 && j > 7, mull = Math.abs(i) < 1 || j === 32; r.put(x + i, y - 62 + j, in_ && !mull ? (on ? pick([P.glow[0], P.glow[1], P.glow[2]], 0.8 - Math.abs(i) / 26 - Math.abs(j - 28) / 60, i + 99, j, 0.5) : pick([N[0], N[1]], 0.5 + i / 30, i + 99, j)) : pick(N, 0.55 + i / 50 + (in_ ? 0.1 : 0) + (j < 3 ? 0.3 : 0), i + 99, j)); } } r.ball(x - 14, y, 9, 5, C); }, 0.7, 0, { x: 24, y: 36, r: 32, colour: P.glow[2] }); // window stone, still standing
  add(56, 34, (r, x, y) => { r.ball(x, y, 25, 24, C.slice(0, 4), { y1: y + 3 }); r.each((X, Y, v) => { if (!v) return; const q = Math.sin(X * 0.55 + 2.4 * Math.sin(Y * 0.4)) + Math.sin(Y * 0.7 + X * 0.13); if (Math.abs(q) < 0.26) return U(C[0]); }); }, 0.7); // brain coral
  add(92, 40, (r, x, y) => { vertebra(r, x - 14, y - 7, 24, B); vertebra(r, x + 18, y - 5, 17, B); }, 0.6);
  const dk = [P.abyss, P.ink, mix(P.ink, S.rock[1], 0.35)]; add(72, 58, (r, x, y) => { for (let i = 0; i < 9; i++) { const l = 26 + 30 * hash(i, 5), k = (i - 4) / 4; r.tube(u => [x + k * 13 + (k * 20 + 5 * Math.sin(u * 4 + i)) * u * u, y + 5 - l * u], u => 3 * Math.sin(0.5 + u * 2.5) + 0.3, dk, { amb: 0 }); } }, 0.5, 0.7, null, 'front'); add(84, 40, (r, x, y) => { r.ball(x - 10, y + 4, 28, 20, dk); r.ball(x + 18, y + 4, 20, 13, dk); pipe(r, x + 6, y + 2, 32, 5, dk, P.ink); }, 0.5, 0, null, 'front');
  return list;
}
function angler(r, x, y, R, body, lamp, P, f = 0) { // round, grumpy, kind. Faces right.
  r.tube(u => [x - R * 0.8 - R * 0.75 * u, y + Math.sin(f * 1.57) * R * 0.3 * u], u => 1 + u * R * 0.42, body); r.ball(x, y, R, R * 0.84, body); r.tube(u => [x - R * 0.1 - R * 0.4 * u, y + R * 0.1 + R * 0.35 * u], u => 1 + R * 0.16 * u, body.slice(1)); r.poly([[x + R * 0.1, y + R * 0.3], [x + R * 0.98, y + R * 0.02], [x + R * 0.72, y + R * 0.58], [x + R * 0.3, y + R * 0.62]], P.ink); for (let i = 0; i < 3; i++) { r.put(x + R * (0.4 + i * 0.2), y + R * (0.27 - i * 0.08), '#f4ffe9'); r.put(x + R * (0.42 + i * 0.14), y + R * (0.58 - i * 0.02), '#f4ffe9'); }
  r.ball(x + R * 0.42, y - R * 0.24, R * 0.24, R * 0.24, ['#f4ffe9', '#f4ffe9']); r.rect(x + R * 0.48, y - R * 0.3, Math.max(1, R * 0.16), Math.max(2, R * 0.24), P.ink); r.tube(u => [x + R * 0.1 + R * 1.3 * Math.sin(u * 1.4), y - R * 0.75 - R * 0.62 * Math.sin(u * 2.7)], 0.5, [body[2], body[3]]); r.ball(x + R * 1.38, y - R * 0.86, R * 0.24, R * 0.28, lamp);
}
function hook(o) { const { P, stage } = o, S = P.st[stage], r = new Ras(40, 40); r.tube(u => [20 + 7 * Math.sin(u * TAU), 24 - 7 * Math.cos(u * TAU)], 1.6, S.bone, { amb: 0.25 }); r.rect(17, 30, 7, 1, S.bone[4]); jelly(r, 20, 14, 11, S.jelly, P.gold[3], { len: 0.35 }); return r.outline(P.ink).px(); }
function folk(o) {
  const { P, stage } = o, S = P.st[stage], ink = P.ink, mk = (w, h, n, fn) => Array.from({ length: n }, (_, i) => { const r = new Ras(w, h); fn(r, i, (i / n) * TAU); return r.outline(ink).px(); }), lamp = [P.gold[1], P.gold[3], P.gold[4]], skin = mixR(S.jelly, S.bone[3], 0.25);
  return [
    { frames: mk(26, 34, 4, (r, i, a) => jelly(r, 13, 12 - Math.round(Math.sin(a)), 8, S.jelly, P.gold[3], { sq: 1 + 0.16 * Math.sin(a), ph: a, len: 1.8 })), fps: 5, kind: 'swim', count: 4 + stage * 2, y: [-270, -110], depth: 0.8, react: 'dance' }, // lantern jellies
    { frames: mk(26, 20, 4, (r, i, a) => { const b = Math.round(Math.abs(Math.sin(a))); for (let k = 0; k < 4; k++) r.line(8 + k * 4, 14, 7 + k * 4 + Math.round(Math.sin(a + k * 1.6) * 1.6), 18, P.coral[2], 0.5); r.ball(19, 12 - b, 4, 3.4, P.coral); r.put(21, 9 - b, '#ffffff'); r.put(21, 10 - b, ink); r.line(18, 9 - b, 17, 6 - b, P.coral[3], 0.4); r.ball(10, 9 - b, 7.4, 6.4, S.bone); r.tube(u => [10 + Math.cos(u * 8) * (5 - u * 4), 9 - b + Math.sin(u * 8) * (4.4 - u * 3.6)], 0.4, [S.bone[1], S.bone[1]]); r.ball(8, 2.5 - b * 0.5, 1.4, 2, lamp); }), fps: 7, kind: 'walk', count: 3 + stage, y: [0, 0], depth: 1, react: 'look' }, // candle hermits
    { frames: mk(20, 34, 4, (r, i, a) => { const w = Math.sin(a) * 0.9; r.tube(u => [9 + Math.sin(u * 4.2 + 0.4) * 3.6 * (0.4 + u * 0.6), 9 + 20 * u], u => 3.8 * Math.sin(0.7 + u * 2.1) + 0.5, P.gold, { seg: 4 }); r.tube(u => [8 + 3 * Math.cos(u * 5 + 1), 28 + 2 * Math.sin(u * 5 + 1)], 0.9, P.gold.slice(0, 3)); r.ball(10, 7, 4, 3.6, P.gold); r.tube(u => [13 + 5 * u, 8 + u], u => 1.4 - 0.4 * u, P.gold); r.put(11, 6, ink); r.poly([[6, 5], [5, 1], [8, 3], [10, 0], [11, 4]], P.coral[2]); r.ball(5, 15, 2.2, 3 + w, [P.coral[2], P.coral[3]]); }), fps: 8, kind: 'swim', count: 2 + stage, y: [-170, -60], depth: 0.9, react: 'dance' }, // seahorse vergers
    { frames: mk(62, 34, 6, (r, i, a) => { const f = Math.sin(a) * 9; for (const s of [-1, 1]) for (let q = 0; q <= 26; q += 0.5) { const u = q / 26, w = 9 * (1 - u) * (1 - u * 0.2) + 1; for (let k = -w; k <= w; k += 0.6) r.put(30 + k + u * -5 + (s < 0 ? -2 : 3), 17 + s * (s < 0 ? 13 : 5) * u + f * u * u * -s * (s < 0 ? 0.45 : 0.9) + (s > 0 ? 1 : 0), pick(s < 0 ? skin.slice(1) : skin, 0.35 + (k / w) * 0.3 + (s < 0 ? 0.15 : -0.1), q * 2 | 0, (k + 40) | 0, 0.4)); } r.ball(32, 17, 13, 4.6, skin); r.tube(u => [20 - 18 * u, 17 + Math.sin(a + u * 3) * 2 * u], u => 1.2 - u * 0.7, skin); r.put(42, 15, ink); r.put(41, 15, '#ffffff'); for (let k = 0; k < 3; k++) r.put(27 + k * 4, 14 + (k & 1), P.gold[4]); }), fps: 6, kind: 'swim', count: 1 + (stage > 0), y: [-330, -220], depth: 0.55, react: 'look' }, // lantern ray
    { frames: mk(24, 18, 4, (r, i, a) => angler(r, 10, 11, 6.4, S.rock.slice(1).concat(S.jelly[3]), lamp, P, Math.sin(a) * 1.5)), fps: 6, kind: 'swim', count: 2 + stage, y: [-140, -50], depth: 0.85, react: 'scatter' }, // apprentice lamps
  ];
}

/* ---------- colour ---------- */
function palette(v = {}) {
  const key = v.key ?? 3, j = hash(v.seed | 0, 41), dh = (((key * 5) % 12) / 11 - 0.5) * 20 + (j - 0.5) * 8, dl = ((v.bright ?? 0.5) - 0.5) * 0.05, minor = v.mode === 1, H = (h, s, l) => hsl(h + dh, s, clamp(l + dl)), cor = 350 + dh * 0.7, C = (h, s, l) => hsl(cor + h, s, l);
  const coral = [C(-38, 0.44, 0.24), C(-22, 0.5, 0.4), C(-4, 0.72, 0.6), C(8, 0.92, 0.74), C(26, 1, 0.87)], gold = ['#7a3f4e', '#cf7a4a', '#ffbe62', '#ffe49a', '#fffbe0'], glow = [H(214, 0.62, 0.4), H(190, 0.72, 0.52), H(176, 0.78, 0.68), H(164, 0.9, 0.88)];
  const bone = [H(250, 0.36, 0.25), H(232, 0.3, 0.42), H(210, 0.28, 0.6), H(180, 0.3, 0.77), H(110, 0.45, 0.91)], stone = [H(246, 0.5, 0.17), H(236, 0.44, 0.28), H(222, 0.38, 0.41), H(203, 0.36, 0.55), H(182, 0.4, 0.71)], kelpR = [H(222, 0.55, 0.19), H(203, 0.52, 0.25), H(184, 0.52, 0.32), H(168, 0.44, 0.45), H(140, 0.46, 0.64)], sand = [H(232, 0.4, 0.34), H(208, 0.38, 0.46), H(186, 0.38, 0.62), H(168, 0.52, 0.79), H(110, 0.8, 0.93)], rock = [H(244, 0.52, 0.18), H(234, 0.46, 0.28), H(218, 0.42, 0.4), H(200, 0.4, 0.53), H(182, 0.4, 0.68)], jet = [H(262, 0.42, 0.34), H(280, 0.38, 0.5), H(312, 0.45, 0.67), C(-10, 0.85, 0.82), C(20, 1, 0.93)];
  const m = minor ? -0.03 : 0, st = [
    { sky: [H(244, 0.56, 0.17 + m), H(234, 0.56, 0.25 + m), H(220, 0.54, 0.34 + m), H(205, 0.48, 0.44 + m), H(192, 0.42, 0.54 + m), H(180, 0.42, 0.66 + m)], mid: H(214, 0.42, 0.42), glow: 0.42, shaft: 0.36, bone: bone.map(c => mix(c, H(220, 0.4, 0.4), 0.16)), coral: coral.map(c => mix(c, H(226, 0.35, 0.42), 0.38)), jelly: [H(240, 0.42, 0.32), H(224, 0.42, 0.46), H(204, 0.42, 0.6), H(186, 0.5, 0.74), H(160, 0.7, 0.88)], moon: [H(188, 0.5, 0.68), H(176, 0.6, 0.8), H(150, 0.75, 0.91)] },
    { sky: [H(248, 0.58, 0.19 + m), H(236, 0.58, 0.29 + m), H(219, 0.58, 0.39 + m), H(202, 0.54, 0.49 + m), H(188, 0.5, 0.58 + m), H(172, 0.52, 0.71 + m)], mid: H(212, 0.48, 0.44), glow: 0.5, shaft: 0.42, bone, coral: coral.map(c => mix(c, H(226, 0.35, 0.42), 0.1)), jelly: jet, moon: [H(180, 0.6, 0.72), H(160, 0.7, 0.84), H(100, 0.9, 0.93)] },
    { sky: [H(258, 0.62, 0.12), H(256, 0.52, 0.22), H(262, 0.42, 0.36), H(284, 0.34, 0.54), H(224, 0.4, 0.66), H(178, 0.52, 0.74)], mid: H(238, 0.42, 0.48), glow: 0.42, shaft: 0.26, bone: [H(262, 0.42, 0.29), H(244, 0.38, 0.47), H(214, 0.42, 0.66), H(178, 0.5, 0.82), H(100, 0.7, 0.94)], coral, jelly: jet, moon: [C(8, 0.8, 0.78), C(28, 1, 0.87), '#fffbe6'] },
  ].map((s, i) => ({ rock, stone, sand, kelp: kelpR, star: H(170, 0.8, 0.88), whale: i < 2 ? [s.sky[0], s.sky[0], s.sky[1], s.sky[3], s.sky[4], s.sky[5]] : [H(252, 0.62, 0.13), H(246, 0.54, 0.23), H(234, 0.46, 0.37), H(216, 0.46, 0.54), H(190, 0.48, 0.72), H(160, 0.6, 0.89)], ...s }));
  const S = st[0]; return { ink: H(250, 0.6, 0.09), sky: S.sky, fog: S.sky[4], rim: sand[4], light: sand[3], shadow: rock[0], abyss: H(250, 0.6, 0.11), accent: coral[2], accent2: gold[2], coral, gold, glow, jet, st, sun: [0.765, 0.335, 46] };
}

export default {
  id: 'deep', name: 'The Lantern Deep',
  // dark, slow, sustained, bass-led passages belong down here
  fit(f) { const g = (k, d = 0.5) => clamp(f[k] ?? d); return clamp(0.24 * (1 - g('bright')) + 0.22 * (1 - g('density')) + 0.18 * (1 - g('drum')) + 0.14 * g('bass') + 0.12 * (1 - g('energy')) + 0.06 * g('tonal') + 0.04 * (f.mode ? 1 : 0.3)); },
  palette, gravityWell: false, water: null,
  weather: { kind: 'bubble', density: 0.35, colour: '#c4f2e6', wind: 4 }, sun: { x: 0.765, y: 0.335, r: 46 },
  sky, layers: (P, stage, seed) => { const S = P.st[stage]; return [farCathedral(P, S, stage), ribVault(P, S, stage), organLoft(P, S, stage), kelpCurtain(P, S, stage), nearReef(P, S, stage)]; },
  ground, platform, growth, tower, landmark, props, hook, folk,
};
