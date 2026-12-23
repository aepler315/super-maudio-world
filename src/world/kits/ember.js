// The Overdrive: basalt columns, amplifier cliffs and lava strings. On the last visit the canyon turns out to be a mouth.
import { px, hash, clamp, lerp, rgb, mix, hsl, bayer } from '../../art/px.js';
const { sin, cos, abs, min, max, floor, round, sqrt, hypot, ceil, PI } = Math;
const sm = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const u32 = new Map(), U = c => { if (typeof c === 'number') return c; let v = u32.get(c); if (v === undefined) { const [r, g, b] = rgb(c); v = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0; u32.set(c, v); } return v; };

// dithered floor whose dither only lives near the join, so flat areas stay flat
const dq = (v, x, y, k = 2.1) => { const f = floor(v); return f + ((v - f - .5) * k + .5 > bayer(x & 3, y & 3) ? 1 : 0); };

// ---- fast pixel buffer; with wrap = true every primitive tiles in x --------------------------------------------------
class B {
  constructor(w, h, wrap = false) { this.w = w = max(1, ceil(w)); this.h = h = max(1, ceil(h)); this.wrap = wrap; this.d = new Uint32Array(w * h); }
  hl(x, y, n, c) { y = round(y); if (y < 0 || y >= this.h) return; x = round(x); n = round(n); c = U(c); const w = this.w, o = y * w; if (this.wrap) { for (let i = 0; i < n; i++) this.d[o + ((x + i) % w + w) % w] = c; } else { const a = max(0, x), b = min(w, x + n); if (b > a) this.d.fill(c, o + a, o + b); } }
  set(x, y, c) { x = round(x); y = round(y); if (y < 0 || y >= this.h) return; if (this.wrap) x = (x % this.w + this.w) % this.w; else if (x < 0 || x >= this.w) return; this.d[y * this.w + x] = U(c); }
  at(x, y) { if (y < 0 || y >= this.h) return 0; if (this.wrap) x = (x % this.w + this.w) % this.w; else if (x < 0 || x >= this.w) return 0; return this.d[y * this.w + x]; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) this.hl(x, y + j, w, c); }
  vl(x, y, n, c) { for (let j = 0; j < n; j++) this.set(x, y + j, c); }
  oval(x, y, rx, ry, c) { for (let j = ceil(y - ry); j <= floor(y + ry); j++) { const k = (j - y) / (ry + .35), w = rx * sqrt(max(0, 1 - k * k)), l = round(x - w); this.hl(l, j, max(1, round(x + w) - l + 1), c); } }
  poly(p, c) { let a = 1e9, b = -1e9; for (const q of p) { a = min(a, q[1]); b = max(b, q[1]); } for (let y = max(0, floor(a)); y <= min(this.h - 1, b); y++) { const xs = [], yy = y + .5; for (let i = 0; i < p.length; i++) { const m = p[i], q = p[(i + 1) % p.length]; if (m[1] <= yy !== q[1] <= yy) xs.push(m[0] + (yy - m[1]) / (q[1] - m[1]) * (q[0] - m[0])); } xs.sort((m, n) => m - n); for (let i = 0; i + 1 < xs.length; i += 2) this.hl(round(xs[i]), y, round(xs[i + 1]) - round(xs[i]), c); } }
  line(x0, y0, x1, y1, c, t = 1) { const n = max(abs(round(x1) - round(x0)), abs(round(y1) - round(y0)), 1); for (let i = 0; i <= n; i++) this.rect(round(lerp(x0, x1, i / n)) - (t >> 1), round(lerp(y0, y1, i / n)) - (t >> 1), t, t, c); }
  path(p, c, t = 1) { for (let i = 1; i < p.length; i++) this.line(...p[i - 1], ...p[i], c, t); }
  blit(s, x, y, flip) { for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { const v = s.d[j * s.w + (flip ? s.w - 1 - i : i)]; if (v) this.set(x + i, y + j, v); } }
  outline(c) { c = U(c); const o = this.d.slice(), w = this.w; for (let y = 0; y < this.h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!o[i] && ((x && o[i - 1]) || (x < w - 1 && o[i + 1]) || (y && o[i - w]) || (y < this.h - 1 && o[i + w]))) this.d[i] = c; } return this; }
  // stepped, dithered blend of everything opaque toward a colour; amount(x, y) is 0..1
  tint(c, amount, steps = 6, y0 = 0, y1 = this.h) { const t = rgb(c); for (let y = max(0, y0); y < min(this.h, y1); y++) for (let x = 0; x < this.w; x++) { const i = y * this.w + x, v = this.d[i]; if (!v) continue; const a = min(steps, dq(amount(x, y) * steps, x, y)) / steps; if (a <= 0) continue; const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255; this.d[i] = ((255 << 24) | ((b + (t[2] - b) * a) << 16) | ((g + (t[1] - g) * a) << 8) | (r + (t[0] - r) * a)) >>> 0; } return this; }
  px() { const p = px(this.w, this.h), im = p.g.createImageData(this.w, this.h); new Uint32Array(im.data.buffer).set(this.d); p.g.putImageData(im, 0, 0); return p; }
}

// ---- rock, tooth, speaker, string ------------------------------------------------------------------------------------
// R = [gap, shadow facet, centre facet, lit facet, edge light]
const col = (b, x, w, top, bot, R, sd = 0, joints = 1, capk = .3) => {
  x = round(x); w = max(3, round(w)); top = round(top); const l = max(1, round(w * .3)), r = max(1, round(w * .27)), k = max(2, round(w * capk)), hk = k >> 1;
  for (let y = top + hk; y < bot; y++) { b.hl(x, y, 1, R[0]); b.hl(x + 1, y, l - 1, R[1]); b.hl(x + l, y, w - l - r, R[2]); b.hl(x + w - r, y, r, R[3]); }
  if (joints) for (let y = top + k + 5 + hash(sd, 3) * 16, i = 0; y < bot - 3; y += 13 + hash(sd, i++, 7) * 30) { b.hl(x + 1, y, l - 1, R[0]); b.hl(x + l, y + 1, w - l - r, R[1]); b.hl(x + w - r, y, r, R[2]); if (w > 9) { b.hl(x + w - r, y + 1, r, R[4]); if (hash(sd, i, 8) > .6) b.rect(x + l, y + 2, 3, 2, R[1]); } }
  for (let j = 0; j <= k; j++) { const u = j / k, i = u < .5 ? 1 - u * 2 : u * 2 - 1; b.hl(x + round(l * i), top + j, w - round((l + r) * i), j === 0 ? R[4] : R[3]); }
  if (k > 3) { for (let j = 1; j < k; j++) { const u = j / k, i = u < .5 ? 1 - u * 2 : u * 2 - 1; b.hl(x + round(l * i), top + j, max(1, round(w * .2)), R[2]); } b.hl(x + l, top + k, w - l - r, R[4]); }
};
// Height profile shared by a rock mass and the tooth it becomes: v = 0 at the tip, 1 at the root.
const prof = (n, p) => Math.pow(min(1, abs(n)), 1 / p);
// Stepped mass of columns whose outline is that profile.
const mass = (b, cx, w, top, base, p, cw, R, sd, lean = 0) => {
  const n = max(3, round(w / cw)), a = w / n, bot = b.h; const list = [];
  for (let i = 0; i < n; i++) { const u = ((i + .5) / n) * 2 - 1, y = top + (base - top) * prof(u, p) * .94 + (hash(sd, i) - .35) * 16; list.push([i, y]); }
  for (const [i, y] of list) col(b, cx - w / 2 + i * a + lean * (1 - (y - top) / (base - top)), a + 1, y, bot, R, sd * 31 + i);
  for (let i = 0; i < n - 1; i++) if (hash(sd, i, 4) > .5) col(b, cx - w / 2 + (i + .45) * a, a * .9, max(list[i][1], list[i + 1][1]) + 14 + hash(sd, i, 5) * 46, bot, R.map((c, k) => k > 1 ? R[k - 1] : c).concat(), sd * 77 + i);
};
// T: five tones dark to light. dir = 1 points up, -1 hangs.
const tooth = (b, cx, w, tip, len, p, T, o = {}) => {
  const { dir = 1, lean = 0, sd = 0, ridges = 1 } = o;
  for (let j = 0; j < len; j++) { const v = (j + .6) / len, hw = w / 2 * Math.pow(v, p) * (1 - .16 * sm(.72, 1, v)), c = cx + lean * (1 - v) * (1 - v), y = tip + dir * j; const x0 = round(c - hw), x1 = round(c + hw);
    for (let x = x0; x <= x1; x++) { const n = (x - c) / max(1, hw), wob = n + .06 * sin(v * 9 + sd); let t = 2.3 + wob * 1.75 - v * v * 1.5 - (n > .93 ? 1 : 0); if (wob > .42 && wob < .58 && v > .1 && v < .62) t += 1; if (ridges && abs(wob + .18) < .035 && v > .28) t -= 1; if (ridges && abs(wob + .55) < .04 && v > .45) t -= .8; b.set(x, y, T[clamp(floor(t + bayer(x & 3, y & 3) * .55), 0, 4)]); } }
};
const gum = (b, cx, y, w, h, G, dir = 1) => { b.oval(cx, y, w / 2, h, G[1]); b.oval(cx + w * .08, y - dir * h * .12, w * .38, h * .72, G[2]); b.oval(cx + w * .16, y - dir * h * .3, w * .22, h * .36, G[3]); b.hl(cx + w * .1, y - dir * h * .62, w * .16, G[4]); };
// Speaker: C = [rim, deep, mid, light, dust cap], glow = lava ramp or null
const cone = (b, x, y, r, C, glow = null, pupil = 0) => {
  const ry = r * .96; b.oval(x, y, r, ry, C[0]); b.oval(x, y, r - max(1, r * .1), ry - max(1, r * .1), C[1]);
  const q = r * .78; for (let j = -floor(q); j <= q; j++) for (let i = -floor(q); i <= q; i++) { const d = hypot(i, j) / q; if (d > 1) continue; const lit = (-i * .75 + j * .65) / (q * d + .01) * d + .1; let t = lit > .42 ? 3 : lit > -.05 ? 2 : 1; if (r > 9 && abs(d - .66) < .55 / q * 1.4) t = max(1, t - 1); b.set(x + i, y + j, C[t]); }
  if (r > 5) for (let a = -1.2; a < .35; a += .5 / r) b.set(x + cos(a) * (r - .5), y + sin(a) * (ry - .5), C[3]);
  if (glow) { const g = r * .5; for (let j = -floor(g); j <= g; j++) for (let i = -floor(g); i <= g; i++) { const d = hypot(i, j) / g; if (d <= 1) { const t = (1 - d) * 4.4 + bayer(i & 3, j & 3) * .7; if (t > .5) b.set(x + i, y + j, glow[clamp(floor(t) + 1, 1, 5)]); } } if (pupil) for (let j = -floor(g * .95); j <= g * .95; j++) { const k = max(0, round(pupil * (1 - abs(j) / g))); b.hl(x - k, y + j, k * 2 + 1, C[1]); } }
  else { b.oval(x, y, max(1, r * .27), max(1, r * .27), C[2]); if (r > 6) { b.oval(x + r * .06, y - r * .07, r * .17, r * .17, C[4]); } }
};
// One amplifier cabinet: lit right flank, bevelled front, grid of cones
const cab = (b, x, y, w, h, R, o = {}) => {
  const { nx = 2, ny = 2, glow = null, pupil = 0, side = max(3, round(w * .1)) } = o; x = round(x); y = round(y); w = round(w); h = round(h);
  b.rect(x, y, w, h, R[2]); b.rect(x + w - side, y, side, h, R[3]); b.hl(x, y, w, R[4]); b.hl(x, y + 1, w - side, R[3]); b.vl(x, y + 1, h - 1, R[1]); b.hl(x, y + h - 1, w, R[0]); b.vl(x + w - side - 1, y + 2, h - 3, R[0]);
  const fx = x + 3, fw = w - side - 7, fy = y + 4, fh = h - 8; if (fw < 6) return; b.rect(fx, fy, fw, fh, R[1]); b.hl(fx, fy, fw, R[0]); b.hl(fx, fy + fh, fw + 1, R[3]);
  if (ny) { const cw = fw / nx, ch = fh / ny, r = min(cw, ch) / 2 - 1; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) cone(b, round(fx + cw * (i + .5)), round(fy + ch * (j + .5)), r, [R[0], R[0], R[1], R[2], R[3]], glow, pupil); }
  else for (let i = 0; i * 7 + 6 < fw; i++) { b.oval(fx + 4 + i * 7, fy + fh / 2, 2, 2, R[3]); b.set(fx + 4 + i * 7, fy + fh / 2 - 1, glow ? glow[4] : R[0]); }
};
// Lava string. amp > 0 rings as a standing wave with its ghosted envelope.
const string = (b, x0, y0, x1, y1, sag, L, o = {}) => {
  const { amp = 0, n = 3, ph = 1, t = 2 } = o, N = round(abs(x1 - x0)); let py = null; const Y = (i, k) => { const u = i / N; return lerp(y0, y1, u) + sag * 4 * u * (1 - u) + amp * k * sin(PI * n * u); };
  if (amp) for (let i = 0; i <= N; i++) { const a = Y(i, 1), c = Y(i, -1), lo = round(min(a, c)), hi = round(max(a, c)); for (let y = lo; y <= hi; y++) if (y === lo || y === hi ? (i & 3) < 3 : bayer((x0 + i) & 3, y & 3) < .2) b.set(x0 + i, y, y === lo || y === hi ? L[2] : L[1]); }
  for (let i = 0; i <= N; i++) { const y = round(Y(i, ph)), a = py === null ? y : min(y, py), h = py === null ? 1 : max(1, abs(y - py)); b.rect(x0 + i, a, 1, h + t - 1, L[3]); b.vl(x0 + i, a - 1, 1, L[amp ? 4 : 3]); b.set(x0 + i, a, L[(i / N) > .25 && (i / N) < .8 ? 5 : 4]); if (t > 1) b.set(x0 + i, a + h + t - 1, L[2]); py = y; }
};

// ---- geography: the same list builds rock (0, 1) and teeth (2) --------------------------------------------------------
const W = 1280, TOP = 420; // layer canvases start at y = -TOP
const FAR = [[210, 330, -172, .3], [452, 96, -96, .5], [720, 84, -214, .55, 14], [812, 60, -120, .55], [1080, 210, -128, .34]];
const MID = [[560, 120, -196, .52, -10], [655, 74, -112, .55, 6], [1130, 104, -150, .5, 8]];
const UPPER = [[36, 84, 150], [150, 112, 218], [262, 70, 104], [520, 60, 96], [636, 104, 198], [764, 84, 120], [1010, 70, 110], [1122, 120, 226], [1232, 72, 126]];
const LOBES = [[60, 120, 118], [186, 96, 78], [300, 88, 54], [398, 74, 38], [484, 70, 30], [570, 72, 36], [664, 90, 50], [768, 104, 80], [888, 126, 124]]; // static upper jaw in the sky
const SUN = [512, 212];

function sky(P, stage, seed) {
  const w = 960, h = 540, b = new B(w, h), S = P.ramp[stage].map(U), N = S.length - 1, [sx, sy] = SUN, put = (x, y, v) => { b.d[y * w + x] = S[clamp(dq(v, x, y, 2.4), 0, N)]; };
  const base = (x, y) => { const d = hypot((x - sx) * .72, (y - sy) * 1.15); return Math.pow(min(1, y / 400), 1.15) * N * .8 + 3.6 * Math.exp(-d / 95) + 1.1 * Math.exp(-d / 260) * (stage === 2 ? 1.6 : 1) - (stage === 2 ? 1 : 0); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, base(x, y));
  // the sun: banded disc, or the eye it always was
  const R = 46, D = P.sun; if (stage < 2) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = hypot(i, j); if (d > R) continue; const v = (j / R * .5 - i / R * .22 + .5) * 3 + bayer(i & 3, j & 3) * .5; let c = D[clamp(floor(3.7 - v), 0, 3)]; if (d > R - 2) c = D[3]; if (stage === 1) { const k = 5 * (1 - (j / 34) ** 2); if (abs(j) < 34 && abs(i) < k) c = D[0]; else if (abs(j) < 37 && abs(i) < k + 2) c = D[4]; } b.set(sx + i, sy + j, c); }
  else eye(b, sx, sy, P);
  // ash: overlapping billows, each lit on the side that faces the sun
  const ball = (cx, cy, rx, r, dark, y0, y1, ref = cy, tone = -1) => { const dl = hypot(sx - cx, sy - cy) + 1, lx = (sx - cx) / dl, ly = (sy - cy) / dl, near = Math.exp(-dl / 230); for (let y = max(y0, floor(cy - r)); y <= min(y1, cy + r); y++) for (let x = max(0, floor(cx - rx)); x <= min(w - 1, cx + rx); x++) { const a = (x - cx) / rx, c = (y - cy) / r, d = a * a + c * c; if (d > 1) continue; const lit = a * lx + c * ly; put(x, y, (tone < 0 ? base(x, ref) - dark + .5 : tone) + (lit > .87 ? 2 + (near > .5) : lit > .68 ? 1 : 0) + (lit > .4 ? 0 : (c * .5 - .1) * .5)); } };
  const bank = (x0, x1, yb, r, dark, sd) => { const n = round((x1 - x0) / (r * .5)), list = []; for (let i = 0; i < n; i++) { const u = (i + hash(sd, i)) / n, e = Math.pow(sin(PI * clamp(u, .02, .98)), .8) * (.55 + .45 * sin(u * 7 + sd)); const q = r * (.22 + .78 * abs(e) * (.5 + .5 * hash(sd, i, 1))); list.push([lerp(x0, x1, u), yb - q * .25 - abs(e) * r * .9 * hash(sd, i, 2), q]); } list.sort((a, c) => a[1] - c[1]); for (const [cx, cy, q] of list) ball(cx, cy, q * 1.9, q, dark, 0, yb - 1, yb - r); for (let k = 0; k < 9; k++) { const X = lerp(x0, x1, hash(sd, k, 5)), l = 30 + hash(sd, k, 6) * 70; for (let i = 0; i < l; i++) for (let j = 0; j < 2 - (i < 6 || i > l - 6); j++) { const yy = yb + floor(k / 3) * 3 + j; if (X + i >= 0 && X + i < w) put(floor(X + i), yy, base(X + i, yy) - .9); } } };
  if (stage < 2) { // a ceiling of ash whose lobes hang exactly where teeth will be
    const g = stage ? 1.08 : .9; for (let y = 0; y < 26; y++) for (let x = 0; x < w; x++) put(x, y, .5);
    for (const [lx, lw, ll] of LOBES) { const m = round(4 + ll / 14); for (let k = 0; k < m; k++) { const u = k / (m - 1), n = (k & 1 ? 1 : -1) * (.5 + .5 * hash(lx, k)), q = lerp(30, 13, u) * (.85 + .35 * hash(lx, k, 1)) * (lw / 100); ball(lx + n * lw * .42 * (1 - u), 6 + (ll * g - 14) * u, q * 1.6, q, .9, 0, 300, 40, u < .5 ? .5 : 1); } }
    bank(-120, 400, 262, 34, .9, seed % 97 + 3); bank(640, 1080, 236, 30, .9, seed % 97 + 10); bank(556, 700, 150, 9, .5, 5); bank(300, 452, 226, 11, .5, 8);
  } else jaw(b, P); 
  return b.px();
}
function eye(b, x, y, P) {
  const E = P.eye, L = P.lava, up = n => -56 * Math.pow(max(0, 1 - n * n), .75) - 6 * n, dn = n => 44 * Math.pow(max(0, 1 - n * n), .9) - 6 * n;
  for (let k = 5; k >= 0; k--) { const hw = 122 + [0, 9, 26, 36, 58, 70][k], g = [0, 7, 17, 24, 37, 46][k]; for (let i = -hw; i <= hw; i++) { const n = i / hw, wb = k * .7 * sin(i * .045 + k * 2.3) + k * .35 * sin(i * .13 + k), a = up(n) * (1 + k * .1) - g * (1 - n * n) + wb, c = dn(n) * (1 + k * .06) + g * .8 * (1 - n * n) + wb; for (let j = floor(a); j <= c; j++) { const top = j - a, bt = c - j; let t = 5 - k + (n > .1 ? 1 : 0); if (top < 2) t += k < 3 ? 2 : k < 5 ? 1 : 0; else if (bt < 2) t += k < 3 ? 1 : 0; else if (j < 0 && top > 5) t -= 1; b.set(x + i, y + j, P.flesh[clamp(floor(t * .72 + bayer((x + i) & 3, (y + j) & 3) * .7), 0, 5)]); } } }
  const hw = 120; for (let i = -hw; i <= hw; i++) { const n = i / hw, a = up(n), c = dn(n); for (let j = ceil(a); j <= c; j++) { const d = hypot(i, j), an = Math.atan2(j, i); let q;
    if (d < 47) { const st = hash(floor((an + PI) * 9.5), 5), sl = max(0, 9 * (1 - (j / 43) ** 2)); if (abs(i) < sl && abs(j) < 43) q = abs(i) < sl - 3 && abs(j) < 34 ? E[0] : E[1]; else if (d > 43) q = L[0]; else { const v = 4.9 - d / 13 + st * 1.5 + bayer(i & 3, j & 3) * .6; q = L[clamp(floor(v), 1, 5)]; } }
    else { const v = 4.6 - abs(n) * 2.4 - (j - a < 11 ? 1.5 : 0) - (j - a < 5 ? 1 : 0) + bayer(i & 3, j & 3) * .7; q = E[clamp(floor(v), 1, 5)]; }
    if (j - a < 3 || c - j < 1.6) q = E[0]; b.set(x + i, y + j, q); } }
  for (let k = 0; k < 9; k++) { const s = k & 1 ? 1 : -1; let vx = x + s * 114 * (1 - k * .02), vy = y - 8 + k * 3 - s * 5; for (let i = 0; i < 24 + 22 * hash(k, 2); i++) { vx -= s; vy += round((hash(k, i, 3) - .5) * 1.5); if (hypot(vx - x, vy - y) > 50) b.set(vx, vy, L[2]); } }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { let vx = x + s * (122 + k * 2), vy = y - s * 7 + (k - 2) * 3; for (let i = 0; i < 34 + 16 * hash(k, s, 8); i++) { b.set(vx, vy, P.flesh[i < 12 ? 0 : 1]); b.set(vx, vy + 1, P.flesh[i < 18 ? 4 : 3]); vx += s; vy += (k - 2) * .22 + s * -.1 + .3 * sin(i * .2 + k); } }
  b.oval(x + 19, y - 21, 7, 5, L[5]); b.oval(x - 20, y + 19, 3, 2, L[4]);
}
function jaw(b, P) { // distant upper jaw arching over the eye, fixed in the sky
  const G = P.gumFar, T = P.boneFar, e = x => 26 + 74 * Math.pow(abs(x - SUN[0]) / 470, 2) + 0;
  for (const [x, w, l] of LOBES) tooth(b, x, w, e(x) + l * 1.12, l * 1.12 + 14, .5, T, { dir: -1, sd: x, lean: (SUN[0] - x) * .05 });
  for (let x = 0; x < b.w; x++) { let g = e(x) - 12; for (const [lx, w] of LOBES) { const n = (x - lx) / (w * .55); if (abs(n) < 1) g = max(g, e(lx) - 14 + 22 * (1 - sqrt(1 - n * n)) + 2); } g = round(g); for (let y = 0; y < g; y++) { const k = g - y; let t = k < 2 ? 0 : k < 5 ? 3 : k < 9 ? 4 : k < 18 ? 2 : 1; if (k > 24 && sin(x * .02 + y * .16 + 2 * sin(x * .009)) > .55) t = 2; b.set(x, y, G[t]); } }
}

function layers(P, stage, seed) {
  const s = stage, L = P.lava, H = 800, out = [], Y = y => y + TOP, hot = P.hot[s];
  const rock = hz => P.rock.map(c => mix(c, P.haze[s], hz)), bone = hz => P.bone.map((c, i) => mix(c, P.boneFar[i], min(1, hz * 1.7))), gums = hz => P.gum.map(c => mix(c, P.haze[s], hz)), lava = hz => L.map(c => mix(c, P.haze[s], hz));
  const land = (b, m, base, cw, R, T, G) => { for (const [cx, w, top, p, lean = 0] of m) { const sd = cx + seed; if (s < 2) mass(b, cx, w, Y(top), Y(base), p, cw, R, sd, lean); else if (p < .4) for (const [q, k, e] of [[.36, .34, 34], [-.32, .5, 12], [.12, .46, -14], [-.08, .24, 52], [.27, .3, 58]]) tooth(b, cx + q * w, w * k, Y(top) - 6 + e, base - top + 12 - e, .56, T, { sd: cx + q * 9 }); else tooth(b, cx, w * 1.04, Y(top) - 6, base - top + 12, p, T, { sd: cx, lean }); } if (s === 2) for (const [cx, w] of m) gum(b, cx, Y(base) + 4, w * 1.3, 24, G); };
  // plateaus of columns: whole groups share a height, some columns are broad slabs, some gaps drop away
  const ridge = (b, f, cw, R, sd, amp = 1) => { for (let x = 0, i = 0, g = 0, left = 0, gh = 0; x < W;) { if (!left) { left = 2 + floor(hash(sd, g, 9) * 7); gh = (hash(sd, g++, 10) - .5) * cw * 1.7 * amp; } let w = round(cw * (hash(sd, i, 2) > .72 ? 1.5 : .55 + .5 * hash(sd, i, 3))); if (W - x - w < cw * .5) w = W - x; col(b, x, w + 1, Y(f(x + w / 2) + gh + (hash(sd, i, 1) - .5) * cw * .3), H, R, sd * 13 + i, 1, .22); x += w; i++; left--; } };
  const wave = (a, p1, q, p2) => x => a * sin(x / W * PI * 2 * p1 + 1) + q * sin(x / W * PI * 2 * p2 + 2);
  // 1. far rim of the caldera
  { const b = new B(W, H, true), hz = [.72, .68, .5][s], R = rock(hz); land(b, FAR, -26, 11, R, bone(.52), gums(.5)); const f = wave(9, 1, 6, 3); ridge(b, x => -30 + f(x), 15, R, 11);
    b.tint(hot, (x, y) => sm(Y(-150), Y(30), y) * .75, 8); out.push({ c: b.px(), depth: .06, y: -TOP }); }
  // 2. amplifier cliffs
  { const b = new B(W, H, true), hz = [.5, .46, .36][s], R = rock(hz), g = s ? lava(s === 1 ? .35 : .12) : null, ridgeF = wave(14, 1, 7, 2);
    if (s === 2) { const T = bone(.3), G = gums(.24); for (const [x, w, l] of UPPER) tooth(b, x, w, l + 48, l + 48, .52, T, { dir: -1, sd: x, lean: 12 * sin(x) }); for (let x = 0; x < W; x++) { let e = 40; for (const [lx, w] of UPPER) { const n = ((x - lx + W * 1.5) % W - W / 2) / (w * .56); if (abs(n) < 1) e = max(e, 44 + 26 * (1 - sqrt(1 - n * n))); else e = max(e, 58); } e = round(e + 6 * sin(x / W * PI * 6)); for (let y = 0; y < e; y++) { const k = e - y; b.set(x, y, G[k < 2 ? 0 : k < 5 ? 2 : k < 9 ? 4 : k < 20 ? 3 : k < 34 ? 2 : 1]); } } }
    land(b, MID, -22, 14, R, bone(.36), gums(.3));
    const stack = (x, y, w, hh, o) => cab(b, x, Y(y) - hh, w, hh, R, { glow: g, pupil: s === 2 ? 2 : 0, ...o });
    mass(b, 170, 330, Y(-150), Y(10), .22, 17, R, seed + 1); // plinth
    stack(40, -96, 116, 92, {}); stack(48, -188, 104, 30, { ny: 0 }); stack(158, -84, 92, 74, { nx: 1, ny: 1 }); stack(164, -158, 82, 66, {}); stack(170, -224, 74, 58, { nx: 1, ny: 1 }); stack(176, -282, 62, 22, { ny: 0 }); stack(252, -60, 78, 62, {});
    mass(b, 900, 190, Y(-74), Y(10), .24, 15, R, seed + 2); stack(846, -62, 98, 78, { nx: 1, ny: 1 }); stack(856, -140, 80, 26, { ny: 0 });
    if (s) for (const [x, y, n] of [[210, -302, 3], [894, -164, 2]]) for (let i = 0; i < n; i++) { const X = x - n * 8 + i * 14, h2 = 18 + 14 * hash(i, x); b.vl(X, Y(y) - h2 + 20, h2, R[1]); b.rect(X - 1, Y(y) - h2 + 18, 3, 3, s === 2 ? L[4] : L[3]); }
    ridge(b, x => -22 + ridgeF(x), 20, R, 23); b.tint(hot, (x, y) => sm(Y(-130), Y(50), y) * .6, 8); let y0 = -TOP, c = b; if (s === 2) { // the palate carries on far above the normal view
      const up = 460, G = gums(.24); c = new B(W, H + up, true); c.d.set(b.d, up * W); for (let y = 0; y < up; y++) for (let x = 0; x < W; x++) { const k = up - y, v = sin((k + 26 * sin(x / W * PI * 4) + 9 * sin(x / W * PI * 10)) * .075); c.d[y * W + x] = U(G[clamp(dq((v > .8 ? 2.4 : v < -.7 ? .4 : 1.2) - k / 420, x, y), 0, 4)]); } y0 -= up; }
    out.push({ c: c.px(), depth: .14, y: y0 }); }
  // 3. spires and lava strings
  { const b = new B(W, H, true), hz = [.27, .25, .2][s], R = rock(hz), SP = [[300, 132, -292, .5, -14], [398, 66, -128, .55, 10], [846, 150, -248, .46, 16], [752, 58, -100, .55, -4]], LS = lava(.06);
    const strings = (x0, x1, ya, yb, n) => { for (let i = 0; i < n; i++) string(b, x0 + i * 5, Y(ya + i * 15), x1 - i * 4, Y(yb + i * 13), s === 2 ? 4 : 12 - i, LS, s === 2 ? { amp: 11 - i, n: 2 + i, ph: i & 1 ? -.8 : .9, t: 2 } : { t: s ? 2 : i % 3 ? 1 : 2, amp: 0 }); };
    strings(300, 860, -262, -222, 5); if (s) strings(872, 1580, -214, -266, s === 2 ? 4 : 2);
    land(b, SP, -10, 17, R, bone(.2), gums(.16));
    for (const [x, ya, n] of [[300, -262, 5], [858, -222, 5]]) for (let i = 0; i < n; i++) { const X = x + (x < 500 ? i * 5 : -i * 4), y0 = Y(ya + i * (x < 500 ? 15 : 13)); b.oval(X, y0, 5, 5, R[0]); b.oval(X, y0, 4, 4, R[2]); b.oval(X + 1, y0 - 1, 2, 2, R[4]); b.set(X, y0, LS[4]); if (s) { b.rect(X + (x < 500 ? -14 : 6), y0 - 1, 8, 3, R[3]); b.oval(X + (x < 500 ? -15 : 15), y0, 3, 4, R[3]); b.vl(X + (x < 500 ? -13 : 17), y0 - 3, 5, R[4]); } }
    if (s) for (const [x, y0, n] of [[284, -250, 170], [334, -170, 110], [838, -214, 150], [884, -150, 100], [398, -110, 70]]) for (let j = 0; j < n; j++) { const X = x + round(2 * sin(j * .09 + x) + 1.4 * sin(j * .031)); b.set(X, Y(y0 + j), LS[j < 6 ? 5 : sin(j * .12 + x) > -.2 ? 4 : 3]); if (s === 1 || j % 9 < 6) b.set(X + 1, Y(y0 + j), LS[2]); }
    if (s) for (const [xa, ya, xb, yb, sag] of [[330, -236, 400, -118, 26], [400, -118, 756, -88, 34], [752, -92, 826, -196, 30]]) { const n = xb - xa; for (let i = 0; i <= n; i++) { const u = i / n, X = xa + i, q = Y(lerp(ya, yb, u) + sag * 4 * u * (1 - u)); b.set(X, q, R[0]); if (i % 26 === 13) { b.vl(X, q + 1, 3, R[0]); b.rect(X - 2, q + 4, 5, 6, LS[3]); b.rect(X - 1, q + 5, 3, 4, LS[5]); b.hl(X - 2, q + 3, 5, R[3]); } } }
    const f = wave(16, 1, 8, 2); ridge(b, x => -18 + f(x + 300), 24, R, 37); b.tint(hot, (x, y) => sm(Y(-90), Y(80), y) * .55, 8); b.tint(P.haze[s], (x, y) => sm(Y(-210), Y(-150), y) * .22 * (1 - sm(Y(-20), Y(0), y)), 6); out.push({ c: b.px(), depth: .26, y: -TOP }); }
  // 4. low column fields with one falls of lava
  { const b = new B(W, H, true), R = rock([.34, .32, .24][s]), LS = lava(.18), f = x => -26 - 46 * Math.exp(-(((x - 210) / 120) ** 2)) - 26 * Math.exp(-(((x - 890) / 170) ** 2)) + 5 * sin(x / W * PI * 6); 
    if (s === 2) for (const [x, w, t] of [[210, 70, -108], [280, 46, -74], [890, 64, -80]]) { tooth(b, x, w, Y(t), -t + 20, .5, bone(.16), { sd: x }); gum(b, x, Y(x < 400 ? -62 : -40), w * 1.3, 15, gums(.1)); }
    ridge(b, f, 27, R, 53, 1.7);
    for (const [x, w, y0] of [[566, 12, -4], [1066, 7, -8]]) for (let y = Y(y0); y < H; y++) { const k = w + min(10, (y - Y(y0)) * .08); for (let i = -k; i <= k; i++) { const v = 4.4 - abs(i) / k * 2.6 + sin(i * 1.3 + y * .05) * .5; b.set(x + i, y, LS[clamp(floor(v + bayer(x + i & 3, y & 3) * .5), 1, 5)]); } }
    b.tint(hot, (x, y) => sm(Y(-40), Y(120), y) * .5, 8); out.push({ c: b.px(), depth: .42, y: -TOP }); }
  // 5. near rim and the river, or tongue, of lava below it
  { const b = new B(W, H, true), R = rock([.2, .18, .12][s]), f = x => 34 + 12 * sin(x / W * PI * 2 + .5) + 7 * sin(x / W * PI * 6); if (s < 2) ridge(b, f, 34, R, 71, 1.9); else { // the near rim is the gum we have been running along
      const DT = P.bone.map((c, i) => mix(c, P.gumFar[min(4, i)], .62)), G = P.gumFar, tl = []; for (let x = 10, i = 0; x < W - 30; i++) { const big = Math.pow(hash(i, 72), 1.6), w = 24 + big * 74; if (hash(i, 73) > .3) tl.push([x + w / 2, w, min(20, f(x) + 14 - big * 84 + hash(i, 74) * 16)]); x += w * (hash(i, 75) > .75 ? 1.5 : .94); } for (const [x, w, y] of tl) tooth(b, x, w, Y(y), 100 - y, .54, DT, { sd: x, lean: 16 * sin(x) });
      for (let x = 0; x < W; x++) { let e = 58; for (const [tx, w, y] of tl) { const n = (x - tx) / (w * .52); if (abs(n) < 1) e = max(e, 50 + 24 * sqrt(1 - n * n)); } for (let y = round(Y(e)); y < H; y++) { const k = y - Y(e); b.set(x, y, G[k < 2 ? 0 : k < 5 ? 4 : k < 9 ? 3 : k < 22 ? 2 : 1]); } } }
    // the river: dark crust rafts drifting on lava; finally a wet tongue
    const n1 = (x, k, a) => sin(x / W * PI * 2 * k + a); for (let y = Y(92); y < H; y++) for (let x = 0; x < W; x++) { const yy = y - Y(92), e = 8 * n1(x, 2, 0) + 4 * n1(x, 5, 1); if (yy < e + 8) continue; const z = 1 + yy * .02, v = n1(x + 26 * sin(yy * .11 / z), 7, yy * .5 / z) + .8 * n1(x, 13, 2 - yy * .33 / z) + .5 * n1(x, 29, yy * .7 / z); let t = v > .75 ? .6 : v > .5 ? 1.5 : v > .1 ? 2.5 : v > -.9 ? 3 : 4; if (yy < e + 11) t = 4.6; else if (yy < e + 15) t = max(t, 3.4); const q = s === 2 ? P.gum : L; if (s === 2) t = yy < e + 11 ? 4 : 2.4 + .7 * n1(x, 3, yy * .04) + (v > 1.1 ? -.6 : v < -1.3 ? .9 : 0) - yy * .006; b.set(x, y, q[clamp(floor(t + bayer(x & 3, y & 3) * .5), s === 2 ? 1 : 0, q.length - 1)]); }
    out.push({ c: b.px(), depth: .62, y: -TOP }); }
  return out;
}

// ---- island ------------------------------------------------------------------------------------------------------------
const CW = 22, edge = i => i * CW + floor(hash(i, 91) * 9) - 4;
function ground(p, o) {
  const { x0, w, top, h, bottom, P, stage: s } = o, b = new B(w, p.h), G = P.rock, L = P.lava, T = P.bone, X = x => x - x0, Yy = y => y + top;
  const i0 = floor((x0 - 60) / CW), i1 = ceil((x0 + w + 60) / CW);
  // one hanging column between world x a..e; on the last visit its end is a fang
  const pillar = (i, a, e, tp, bt, R, seam, dark, cap) => { const cw = e - a, l = round(cw * .3), r = round(cw * .27), js = hash(i, 20) * 30, k = cap ? 6 : 0;
    for (let x = max(a, x0); x < min(e, x0 + w); x++) { const q = x - a, u = (q + .5) / cw * 2 - 1, f = q === 0 ? 0 : q < l ? 1 : q < cw - r ? 2 : 3, slope = q < l ? (l - q) / l : q >= cw - r ? (q - cw + r + 1) / r : 0, hy = round(cap ? max(tp + slope * 3, h(x) + 6) : h(x)), end = round(s === 2 ? bt - 46 * Math.pow(abs(u), 1.7) + 8 : bt - slope * 5);
      for (let y = hy; y < end; y++) { const d = y - hy, up = end - y; let t = f; const jy = ((y + js + (f === 2 ? 1 : 0)) % 47 + 47) % 47, dk = dark + d / max(1, end - hy) * 1.3 + bayer(x & 3, y & 3) * .4; if (f && dk > .95) t = max(1, t - 1); if (jy < 1) t = 0; else if (jy < 2 && f === 3) t = min(4, t + 1);
        let c = R[t]; if (cap && d < k - slope * 3) c = d === 0 ? P.near[4] : f === 1 ? R[2] : R[3];
        if (up < 26 && f && s < 2) c = P.deep[clamp(floor((26 - up) / 9 + bayer(x & 3, y & 3) * .8), 0, 2) + (f === 3 ? 1 : 0)];
        if (q === 0 && seam && d > 34 && up > 6) { const z = sin(y * .13 + i) + sin(y * .05 + i * 3); c = z > .7 ? L[4] : z > -.6 ? L[3] : z > -1.2 ? L[2] : c; }
        if (s === 2 && up < 58) { const v = 1 - up / 58, q2 = 2.2 + u * 1.6 - (1 - v) * 1.6 - (u > .85 ? 1 : 0) + (u > .3 && u < .5 ? 1 : 0), gl = 46 + 9 * u * u - up; c = gl < -4 ? P.gum[f + (gl > -8 ? 1 : 0)] : gl < 0 ? P.gum[0] : T[clamp(floor(q2 + bayer(x & 3, y & 3) * .5), 0, 4)]; }
        if (up <= 1) c = P.ink; else if (s < 2 && up <= 3 && f > 1) c = L[2]; b.set(X(x), Yy(y), c); } } };
  for (let i = i0; i <= i1; i++) { const a = edge(i), e = edge(i + 1), mid = (a + e) / 2; pillar(i, a, e, 0, bottom(mid) + (hash(i, 17) - .5) * 34 - (hash(i, 18) > .8 ? 26 : 0), G, hash(i, 19) > (s ? .6 : .76), .55, false); }
  const NR = G.map((c, k) => k > 1 ? P.near[k] : c);
  for (let g = floor((x0 - 200) / 208); g <= floor((x0 + w) / 208); g++) { const n = 3 + floor(hash(g, 31) * 4), pk = floor(hash(g, 32) * n), g0 = g * 208 + 20 + floor(hash(g, 33) * 60); let a = g0; const fall = 12 + hash(g, 34) * 9, list = []; for (let i = 0; i < n; i++) { const cw = 17 + floor(hash(g, i, 35) * 12); list.push([i, a, a + cw]); a += cw; } list.sort((m, q) => abs(q[0] - pk) - abs(m[0] - pk));
    for (const [i, l, e] of list) { const m = (l + e) / 2, off = abs(i - pk), tp = max(h(l), h(m), h(e)) + 14 + off * fall + hash(g, i, 36) * 8; for (let y = round(tp) + 2; y < bottom(m) - 20; y++) { if (X(l) - 1 >= 0) b.set(X(l) - 1, Yy(y), P.ink); } pillar(g * 9 + i, l, e, round(tp), bottom(m) + 16 - off * 13, NR, false, .1, true); } }
  // speaker hollows in the cliff
  for (let c = floor((x0 - 260) / 336); c <= floor((x0 + w + 60) / 336); c++) { const cx = c * 336 + 60 + floor(hash(c, 41) * 180), r = 16 + floor(hash(c, 42) * 13), cy = round(max(h(cx - r), h(cx), h(cx + r)) + r + 24); if (cy + r > bottom(cx) - 34) continue; const bx = X(cx), by = Yy(cy);
    b.rect(bx - r - 4, by - r - 3, r * 2 + 8, r * 2 + 6, G[0]); b.rect(bx - r - 3, by - r - 2, r * 2 + 6, r * 2 + 4, G[2]); b.hl(bx - r - 3, by - r - 2, r * 2 + 6, G[4]); b.vl(bx + r + 2, by - r - 2, r * 2 + 4, G[3]); cone(b, bx, by, r, [G[0], G[0], G[1], G[2], G[3]], s ? L : null, s === 2 ? 3 : 0); for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.set(bx + i * (r), by + j * (r), G[4]); }
  // the lip
  for (let x = x0; x < x0 + w; x++) { const y = round(h(x)), n = hash(floor(x / 3), 51), Q = P.lip, i = X(x), hl = round(h(x - 1)), hr = round(h(x + 1)), n2 = hash(floor(x / 7), 52); b.set(i, Yy(y), Q[0]); b.set(i, Yy(y + 1), n2 > .78 ? Q[0] : Q[1]); b.set(i, Yy(y + 2), Q[1]); b.set(i, Yy(y + 3), n > .4 ? Q[2] : Q[1]); b.set(i, Yy(y + 4), n > .7 ? Q[2] : Q[3]); b.set(i, Yy(y + 5), Q[3]); b.set(i, Yy(y + 6), P.ink); if (n2 > .7) b.set(i, Yy(y + 7), P.ink);
    if (hr > y + 3) for (let j = 1; j < hr - y; j++) b.set(i, Yy(y + j), j < 5 ? Q[0] : Q[1]); if (hl > y + 3) for (let j = 1; j < hl - y; j++) b.set(i, Yy(y + j), P.ink);
    if (s && n2 > .86) { const k = floor(4 + hash(floor(x / 7), 53) * 14), m = ((x % 7) + 7) % 7; if (m > 1 && m < 5) for (let j = 2; j < k - abs(m - 3) * 2; j++) b.set(i, Yy(y + j), m === 3 && j > 3 ? L[4] : L[3]); } }
  p.draw(b.px(), 0, 0);
}

// ---- things you stand on, swing from and meet --------------------------------------------------------------------------
const lipRow = (b, x, y, w, P) => { b.hl(x, y, w, P.lip[0]); b.hl(x, y + 1, w, P.lip[1]); for (let i = 0; i < w; i++) b.set(x + i, y + 2, P.lip[hash(floor(i / 4), w) > .5 ? 2 : 1]); b.hl(x, y + 3, w, P.lip[3]); };
function platform(w, o) {
  const { kind = 'ledge', P, stage: s = 0, seed = 1 } = o, G = P.rock, L = P.lava, b = new B(w + 32, 96), x = 16, y = 16;
  if (kind === 'slab') { // an obsidian fretboard, playable from either face
    b.rect(x, y, w, 24, G[2]); b.rect(x, y + 4, w, 3, G[3]); b.rect(x, y + 17, w, 4, G[1]);
    for (let i = 12, k = 0; i < w - 6; i += max(11, 27 - k * 1.4), k++) { b.vl(x + i, y + 4, 17, G[4]); b.vl(x + i + 1, y + 4, 17, G[0]); if (k % 2 === 1 && i < w - 20) { b.oval(x + i + 9, y + 12, 3, 3, s ? L[3] : P.near[4]); b.set(x + i + 10, y + 11, s ? L[5] : P.lip[1]); } }
    for (let k = 0; k < 4; k++) for (let i = 2; i < w - 2; i++) { const yy = y + 6 + k * 4 + (s === 2 ? round(sin(i * .16 + k * 2) * 1.3 * sin(i / w * PI)) : 0); b.set(x + i, yy, L[s ? (i + k * 9) % 37 < 12 ? 4 : 3 : 2]); }
    lipRow(b, x, y, w, P); b.hl(x, y + 23, w, P.lip[1]); b.hl(x, y + 22, w, P.lip[3]); b.hl(x, y + 21, w, G[0]); b.vl(x + w - 1, y + 1, 22, P.lip[2]); b.vl(x, y + 1, 22, G[1]); b.outline(P.ink);
  } else if (kind === 'bounce') { // a woofer on its back
    const c = x + w / 2 - .5; for (let j = 0; j < 20; j++) { const hw = lerp(w / 2 - 2, 9, Math.pow(j / 19, .7)); for (let i = -round(hw); i <= hw; i++) { const n = i / hw; b.set(c + i, y + 7 + j, G[abs((n * 4.5 + 10) % 1.5 - .75) < .12 ? 0 : n > .45 ? 3 : n > -.35 ? 2 : 1]); } } b.rect(c - 12, y + 26, 25, 9, G[1]); b.rect(c, y + 26, 13, 9, G[2]); b.rect(c + 9, y + 26, 4, 9, G[3]); b.hl(c - 12, y + 26, 25, G[4]); b.hl(c - 8, y + 30, 17, L[s ? 4 : 2]);
    b.rect(x, y + 3, w, 5, G[1]); b.hl(x, y + 3, w, G[4]); b.rect(x + w - 8, y + 4, 8, 4, G[3]); b.hl(x + 3, y, w - 6, P.lip[0]); b.hl(x + 1, y + 1, w - 2, L[4]); b.hl(x, y + 2, w, L[3]); b.hl(c - 9, y, 19, L[5]); b.hl(c - 7, y + 1, 15, P.lip[0]); b.outline(P.ink);
  } else if (kind === 'perch') { // a tuning peg of basalt
    b.rect(x + 9, y + 7, 9, 36, G[2]); b.vl(x + 9, y + 7, 36, G[1]); b.vl(x + 10, y + 7, 36, G[1]); b.rect(x + 15, y + 7, 3, 36, G[3]); for (let i = 0; i < 5; i++) { b.line(x + 8, y + 15 + i * 4, x + 18, y + 13 + i * 4, L[s ? 4 : 2]); b.set(x + 16, y + 13 + i * 4, L[5]); } b.poly([[x + 9, y + 43], [x + 18, y + 43], [x + 13.5, y + 54]], G[1]); b.rect(x, y, w, 9, G[2]); b.rect(x + w - 6, y, 6, 9, G[3]); b.hl(x + 1, y + 8, w - 2, G[0]); lipRow(b, x, y, w, P); b.outline(P.ink);
  } else { // floating raft of columns, hanging ends lit from below
    const n = round(w / 17), a = w / n; for (let i = 0; i < n; i++) { const u = (i + .5) / n * 2 - 1, d = 13 + 32 * Math.pow(1 - u * u, .8) * (.55 + .45 * hash(i, w, seed)); const xx = x + i * a; col(b, xx, a + 1, y, y + d, G, i * 7 + w, 1, .2); b.hl(xx + 2, y + d - 1, a - 2, L[s ? 3 : 2]); b.hl(xx + 3, y + d - 2, a - 4, P.deep[1]); if (s === 2) for (let j = 0; j < 9; j++) b.hl(xx + a / 2 - (4 - j / 2), y + d + j, 9 - j, P.bone[j < 2 ? 1 : 3]); }
    b.rect(x, y + 3, w, 5, G[1]); lipRow(b, x, y, w, P); b.hl(x, y + 4, w, P.ink); if (s) for (let i = 0; i < n; i += 2) b.rect(x + i * a + 3, y + 1, 3, 5 + (i * 5) % 7, L[3]); b.outline(P.ink);
  }
  return b.px();
}
function growth(st, o) {
  const { P, stage: s = 0 } = o, G = P.rock, L = P.lava, b = new B(72, 176), base = 160;
  if (!st) { b.poly([[10, 160], [16, 154], [25, 156], [31, 152], [36, 157], [43, 151], [50, 156], [57, 153], [63, 160]], G[2]); b.poly([[43, 151], [50, 156], [57, 153], [63, 160], [46, 160]], G[3]); b.path([[14, 158], [24, 157], [30, 159], [37, 156], [46, 158], [58, 157]], L[3], 2); b.path([[26, 157], [31, 158], [37, 156], [45, 157]], L[5]); b.outline(P.ink); b.rect(9, 160, 55, 4, L[2]); b.rect(20, 160, 32, 2, L[4]); return b.px(); }
  const H = st * 40, y = base - H, bot = base + 6;
  if (st === 3) { col(b, 4, 15, base - 62, bot, G, 3); col(b, 54, 15, base - 78, bot, G, 4); }
  if (st >= 2) { col(b, 9, 13, base - (st === 2 ? 34 : 88), bot, G, 5); col(b, 50, 13, base - (st === 2 ? 52 : 50), bot, G, 6); }
  for (let i = 0; i < 3; i++) col(b, 16 + i * 13, 15, y + 2, bot, G, 11 + i + st, 1, .2);
  for (let j = 14; j < H; j++) { const z = 28 + round(2 * sin(j * .16)); b.set(z, y + j, L[3 + (sin(j * .2) > 0)]); if (st > 1) b.set(43 + round(sin(j * .11)), y + j, L[sin(j * .13) > -.3 ? 3 : 2]); }
  if (st === 3) { cab(b, 19, y + 12, 35, 40, G, { nx: 1, ny: 1, glow: L, pupil: s === 2 ? 2 : 0 }); cab(b, 19, y + 53, 35, 14, G, { ny: 0, glow: L }); }
  if (st === 2) { b.rect(20, y + 14, 33, 30, G[0]); cone(b, 36, y + 29, 13, [G[1], G[0], G[1], G[2], G[3]], L); }
  for (const [x, w, t] of [[5, 12, 17], [22, 11, 11], [38, 10, 9], [55, 12, 15]].slice(st > 1 ? 0 : 1, st > 1 ? 4 : 3)) col(b, x, w, base - t, bot, P.rock, x);
  b.rect(16, y, 40, 8, G[2]); b.rect(48, y, 8, 8, G[3]); lipRow(b, 16, y, 40, P); b.hl(16, y + 8, 40, P.ink); b.outline(P.ink); return b.px();
}
function tower(o) {
  const { P, stage: s = 0 } = o, G = P.rock, L = P.lava, b = new B(56, 240);
  col(b, 38, 13, 66, 240, G, 41); col(b, 33, 14, 30, 240, G, 42); col(b, 8, 17, 6, 240, G, 43, 1, .4); col(b, 21, 17, 16, 240, G, 44, 1, .4); col(b, 30, 15, 118, 240, G.map((c, i) => i > 1 ? P.near[i] : c), 45, 1, .4); col(b, 41, 11, 176, 240, G, 46, 1, .4);
  for (let j = 40; j < 236; j++) { const v = sin(j * .11) + sin(j * .043 + 1); if (v > -.7) b.set(24 + round(sin(j * .09)), j, L[v > .6 ? 4 : 3]); if (s && v < .3) b.set(14 + round(sin(j * .14)), j, L[3]); }
  for (const y of [84, 148, 206]) { b.rect(9, y, 38 - (y < 100 ? 6 : 0), 6, G[1]); b.hl(9, y, 38 - (y < 100 ? 6 : 0), G[4]); for (let i = 0; i < 6; i++) b.rect(12 + i * 6, y + 2, 2, 2, s ? L[4] : G[3]); }
  if (s) cone(b, 28, 58, 10, [G[1], G[0], G[1], G[2], G[3]], L, s === 2 ? 2 : 0);
  for (let j = 12; j < 240; j++) { b.set(8, j, P.lip[1]); b.set(9, j, P.lip[3]); } b.outline(P.ink); return b.px();
}
function hook(o) { // a claw of basalt gripping a steel string-post
  const { P, stage: s = 0 } = o, G = P.rock, L = P.lava, b = new B(40, 40); b.poly([[8, 2], [31, 1], [35, 9], [30, 17], [24, 12], [16, 12], [11, 18], [5, 9]], G[2]); b.poly([[24, 1], [31, 1], [35, 9], [30, 17], [27, 11]], G[3]); b.poly([[8, 2], [14, 2], [13, 11], [11, 18], [5, 9]], G[1]); b.hl(9, 2, 22, P.lip[1]); b.hl(14, 6, 12, L[s ? 4 : 3]);
  for (let a = 0; a < 6.28; a += .06) for (let r = 7; r < 10; r++) b.set(20 + cos(a) * r, 21 + sin(a) * r, r > 8.8 ? L[2] : cos(a) - sin(a) > .3 ? L[5] : L[3]); b.outline(P.ink); return b.px();
}

// The Horn: a volcano that is a speaker cabinet with a horn for a crater, and at last a face
function landmark(st, o) {
  const { P } = o, G = P.rock, L = P.lava, N = P.near, b = new B(360, 340), cx = 180, my = 92;
  const hw = y => 40 + 128 * Math.pow(clamp((y - 156) / 164), 1.45), glow = st ? L : null;
  if (st === 2) { // the shout
    for (let k = 0; k < 3; k++) { const r = 56 + k * 21, t = 3 - (k > 1 ? 1 : 0); for (let a = -2.75; a < -.39; a += .5 / r) { if (abs(a + 1.57) < .28) continue; const x = cx + cos(a) * r * 1.12, y = my - 2 + sin(a) * r * .86; if (bayer(floor(x) & 3, floor(y) & 3) < 1.05 - k * .2) b.rect(x, y, 2, k < 2 ? 3 : 2, L[t]); } }
    for (let y = 3; y < my + 8; y++) { const v = (my + 8 - y) / 97, r = (15 + 17 * Math.pow(1 - v, 2) + 20 * sm(.5, .86, v) + 3 * sin(y * .32)) * sqrt(max(0, 1 - Math.pow(max(0, v - .8) / .2, 2))); for (let x = -round(r); x <= r; x++) { const n = x / r + .12 * sin(y * .22 + x * .1); b.set(cx + x, y, L[clamp(floor(5.6 - abs(n) * 3.4 - (n < 0 ? .5 : 0) + bayer(x & 3, y & 3) * .7), 2, 5)]); } }
    for (const [dx, y, r] of [[-62, 30, 6], [-84, 58, 4], [58, 18, 7], [86, 46, 5], [104, 72, 3], [-46, 9, 4], [-104, 34, 3]]) { b.oval(cx + dx, y, r + 1, r + 1, L[2]); b.oval(cx + dx, y, r, r, L[3]); b.oval(cx + dx + r * .25, y - r * .25, r * .55, r * .55, L[5]); }
  }
  // back slope
  const cols = []; for (let i = -15; i <= 15; i++) cols.push(i); cols.sort((a, c) => abs(a) - abs(c));
  for (const i of cols) { const dx = abs(i) * 11, v = clamp((dx - 40) / 128), y = 156 + 164 * Math.pow(v, 1 / 1.45) + (hash(i, 61) - .5) * 14; col(b, cx + i * 11 - 6, 13, y, 330, G, i * 3 + 100, 1, .4); }
  // horn
  const mr = 104, my2 = 172; for (let y = my; y < my2; y++) { const v = (my2 - y) / (my2 - my), r = 30 + 6 * v + (mr - 36) * Math.pow(v, 2.6); for (let x = -round(r); x <= r; x++) { const n = x / r, a = Math.asin(clamp(n, -1, 1)) / (PI / 2), pet = ((a * 4.5 + 9.5) % 1 + 1) % 1; let t = 1.6 + a * 1.7 + v * .5; if (pet < .08) t = 0; else if (pet > .8) t += .9; if (y > my2 - 9) t -= 1; const c = clamp(floor(t + bayer(x & 3, y & 3) * .5), 0, 4); b.set(cx + x, y, N[c]); } if (y === my2 - 26 || y === my2 - 25) b.hl(cx - r, y, 2 * r, y & 1 ? G[0] : N[4]); }
  if (st === 2) for (let i = -5; i <= 5; i++) { const x = cx + i * 19; tooth(b, x, 19, my - 15 + abs(i) * 2.2, 22 - abs(i), .55, P.bone, { sd: i, lean: i * 1.8, ridges: 0 }); }
  b.oval(cx, my, mr, 15, G[0]); b.oval(cx, my, mr - 1, 14, N[4]); b.oval(cx - 1, my + 1, mr - 5, 12, G[1]); b.oval(cx + 2, my + 3, mr - 14, 9, st ? L[2] : G[0]); if (st) { b.oval(cx + 3, my + 4, mr - 24, 7, L[3]); b.oval(cx + 4, my + 5, mr - 42, 5, L[4]); if (st === 2) { b.oval(cx, my + 4, 40, 5, L[5]); b.rect(cx - 17, my - 12, 35, 14, L[5]); } } else b.oval(cx + 6, my + 6, 40, 3, P.deep[1]);
  for (let a = -1.35; a < -.1; a += .004) { b.set(cx + cos(a) * (mr - 1), my + sin(a) * 14, P.lip[0]); }
  if (st === 2) for (let i = -5; i <= 5; i++) tooth(b, cx + i * 17.5, 17, my + 13 - abs(i) * 1.7 - (abs(i) === 5 ? 3 : 0) - 15, 17 - abs(i), .5, P.bone, { sd: i + 9, ridges: 0 });
  if (st) for (const [dx, n, w] of st === 1 ? [[-58, 34, 3], [40, 48, 3]] : [[-74, 40, 4], [-30, 66, 4], [52, 78, 5], [84, 26, 3]]) for (let j = 0; j < n; j++) { const v = 1 - j / 80, q = 36 / mr + (1 - 36 / mr) * Math.pow(max(0, v), 2.6), k = max(1, w - j / n * w * .6), x = cx + dx * q; b.hl(x - k, my + 13 - abs(dx) * .06 + j, k * 2, L[3]); b.hl(x - k / 2, my + 13 - abs(dx) * .06 + j, k, L[4]); }
  // cabinet
  const X = 112, Yc = 176, CWd = 136, CH = 138; b.rect(X - 2, Yc - 2, CWd + 4, CH + 6, G[0]); b.rect(X, Yc, CWd, CH, N[2]); b.poly([[X, Yc], [X + CWd, Yc], [X + CWd - 7, Yc + 7], [X + 7, Yc + 7]], N[3]); b.rect(X + CWd - 7, Yc + 4, 7, CH - 4, N[3]); b.rect(X, Yc + 4, 5, CH - 4, N[1]); b.hl(X, Yc, CWd, P.lip[1]); b.vl(X + CWd - 1, Yc, CH, N[4]); b.rect(X + 7, Yc + 8, CWd - 15, CH - 12, G[1]); b.hl(X + 7, Yc + 8, CWd - 15, G[0]); b.vl(X + 7, Yc + 8, CH - 12, G[0]);
  for (const [i, j] of [[0, 0], [1, 0]]) { const x = X + i * (CWd - 13), y = Yc + j * CH; b.rect(x, y, 13, 9, N[1]); b.hl(x, y, 13, P.lip[1]); b.rect(x + 9, y + 1, 4, 8, N[3]); b.rect(x + 5, y + 3, 2, 2, N[4]); }
  const C = [G[0], G[0], G[1], G[2], N[3]];
  for (const i of [-1, 1]) { cone(b, cx + i * 35 - 1, Yc + 35, 22, C, glow, st === 2 ? 4 : 0); if (st === 2) { for (let k = 0; k < 8; k++) b.line(cx + i * 58, Yc + 6 + k, cx + i * 12, Yc + 17 + k, k === 0 ? N[4] : N[k > 5 ? 1 : 2]); b.oval(cx + i * 35 + 3, Yc + 29, 3, 2, L[5]); } }
  if (st < 2) { cone(b, cx - 1, Yc + 90, 39, C, glow); if (!st) b.path([[cx - 22, Yc + 64], [cx - 12, Yc + 78], [cx - 17, Yc + 88], [cx - 5, Yc + 101], [cx - 9, Yc + 114]], G[0], 2); b.rect(cx - 5, Yc + 14, 10, 7, st ? L[3] : N[1]); b.rect(cx - 3, Yc + 15, 6, 4, st ? L[5] : N[3]); }
  else { // woofer becomes a roaring mouth
    const y = Yc + 92, rx = 53, ry = 36; b.oval(cx - 1, y, rx + 3, ry + 3, G[0]); b.oval(cx - 1, y, rx + 2, ry + 2, P.gum[2]); b.oval(cx + 1, y - 1, rx, ry, P.gum[3]); b.oval(cx - 1, y, rx - 4, ry - 4, P.gum[0]); for (let j = -30; j <= 30; j++) for (let i = -46; i <= 46; i++) { const d = hypot(i / 46, (j - 5) / 30); if (d < .82 && hypot(i / 49, j / 32) < 1) b.set(cx + i, y + j, L[clamp(floor((1 - d) * 6 + bayer(i & 3, j & 3) * .8), 0, 5)]); }
    b.oval(cx + 2, y + 24, 25, 9, P.gum[2]); b.oval(cx + 5, y + 22, 18, 5, P.gum[3]); b.vl(cx + 3, y + 18, 11, P.gum[1]);
    for (let i = -3; i <= 3; i++) { const c = sqrt(1 - (i / 4.1) ** 2) * 32, l = [15, 21, 13, 12, 13, 22, 15][i + 3]; tooth(b, cx + i * 12.5, 13, y - c + l, l + 3, .5, P.bone, { dir: -1, sd: i, ridges: 0 }); if (abs(i) < 3) tooth(b, cx + i * 14, 13, y + c - l * .8, l * .8 + 3, .5, P.bone, { sd: i + 4, ridges: 0 }); } }
  // foot columns overlapping the cabinet
  for (const [x, w, y] of [[8, 14, 300], [24, 15, 288], [42, 16, 262], [60, 17, 278], [82, 17, 244], [101, 15, 284], [118, 13, 303], [330, 14, 302], [313, 16, 284], [295, 16, 266], [276, 17, 240], [258, 17, 272], [240, 15, 296]]) col(b, x, w, y, 330, G.map((c, i) => i > 1 ? N[i] : c), x, 1, .4);
  if (st) for (const x of [58, 98, 256, 292]) for (let j = st === 1 ? 292 : 262; j < 326; j++) b.set(x + round(sin(j * .2)), j, L[sin(j * .17 + x) > 0 ? 4 : 3]);
  b.outline(P.ink); if (st < 2) { const c = new B(360, 340); for (const [dx, dy, r0] of [[58, 78, 3], [44, 72, 6], [66, 66, 4], [30, 64, 8], [47, 58, 9], [14, 54, 7], [31, 47, 13], [12, 38, 11], [24, 31, 10], [2, 26, 9], [12, 19, 8], [-2, 13, 6], [5, 8, 6]]) { const r = r0 * (st ? 1.2 : .85), x = cx - 2 + dx * (st ? 1 : .8), y = my + 2 - dy, k = dy < 20 ? 0 : 9; for (let j = -ceil(r); j <= r; j++) for (let i = -ceil(r * 1.3); i <= r * 1.3; i++) { const Q = round(y + j), a = i / r / 1.3, e = j / r; if (Q < 0 || a * a + e * e > 1) continue; const l = a * .75 - e * .65; c.set(x + i, Q, st && k < 3 ? L[l > .4 ? 3 : 2] : P.smoke[l > .56 ? 2 : l > -.05 ? 1 : 0]); } } c.blit(b, 0, 0); return c.px(); } return b.px();
}

function props(o) {
  const { P, stage: s = 0 } = o, G = P.rock, N = P.near, L = P.lava, K = P.lip, out = [], glow = s ? L : null, mk = (w, h, fn, e = {}) => { const b = new B(w, h); fn(b); b.outline(P.ink); out.push({ c: b.px(), ax: e.ax ?? w >> 1, ay: h - 3, weight: 1, layer: 'back', sway: 0, ...e }); };
  mk(84, 92, b => { for (const [x, w, y] of [[20, 15, 34], [34, 17, 8], [50, 15, 24], [8, 14, 58], [63, 14, 50], [26, 15, 60], [44, 16, 68]]) col(b, x, w, y, 90, G, x, 1, .4); if (s) for (let j = 34; j < 88; j++) b.set(50 + round(sin(j * .2)), j, L[3 + (j >> 3 & 1)]); if (s === 2) cone(b, 43, 38, 7, [G[0], G[0], G[1], G[2], G[3]], L, 2); }, { weight: 1.4 });
  mk(58, 62, b => { cab(b, 4, 20, 50, 40, N, { nx: 2, ny: 1, glow, pupil: s === 2 ? 2 : 0 }); cab(b, 8, 5, 43, 15, N, { ny: 0, glow }); b.hl(4, 20, 50, K[1]); b.hl(8, 5, 43, K[1]); b.rect(20, 2, 18, 2, G[3]); b.poly([[1, 60], [10, 52], [18, 60]], G[2]); b.poly([[40, 60], [50, 50], [57, 60]], G[3]); }, { weight: 1.2, light: { x: 29, y: 40, r: 26, colour: L[3] } });
  mk(46, 58, b => { for (const [x, y, w, l] of [[14, 22, 13, -7], [32, 28, 12, 8], [23, 5, 15, 2]]) { b.poly([[x + l, y], [x - w / 2, y + 16], [x - w / 2 + 3, 56], [x + w / 2 - 2, 56], [x + w / 2, y + 13]], G[1]); b.poly([[x + l, y], [x + 1, y + 18], [x + 1, 56], [x + w / 2 - 2, 56], [x + w / 2, y + 13]], N[3]); b.line(x + l, y, x + 1, y + 18, K[1]); b.line(x + w / 2 - 1, y + 14, x + w / 2 - 3, 54, L[3]); } }, { weight: 1 });
  mk(50, 70, b => { for (const [x, y, r] of [[13, 30, 8], [35, 20, 10], [25, 46, 7]]) { b.rect(x - 3, y + r, 7, 66 - y - r, G[1]); b.rect(x + 1, y + r, 3, 66 - y - r, G[3]); b.rect(x - r + 1, y + r + 4, r * 2 - 1, 5, N[2]); b.hl(x - r + 1, y + r + 4, r * 2 - 1, N[4]); b.oval(x, y - 3, r - 1, r, P.deep[2]); b.rect(x - r + 1, y - 3, r * 2 - 1, r + 7, P.deep[2]); b.rect(x + r - 3, y - 6, 2, r + 7, K[1]); b.vl(x - r + 3, y - 3, r + 4, P.deep[3]); b.rect(x - 3, y - 4, 7, 9, L[s ? 4 : 2]); b.rect(x - 1, y - 6, 3, 9, L[s ? 5 : 3]); b.vl(x, y + 4, 5, G[0]); b.set(x, y - r - 4, K[2]); } }, { weight: .9, sway: .12, light: { x: 35, y: 20, r: 24, colour: L[4] } }); // valve blossoms
  mk(54, 60, b => { const p = [[6, 57], [16, 50], [28, 53], [37, 46], [32, 35], [22, 29], [24, 18], [34, 13]]; b.path(p, G[0], 7); b.path(p, G[2], 5); b.path(p.map(q => [q[0] + 1, q[1] - 1]), G[4], 1); b.rect(33, 7, 9, 11, N[3]); b.hl(33, 7, 9, K[1]); b.rect(42, 10, 8, 5, L[4]); b.hl(42, 10, 8, L[5]); b.rect(45, 10, 1, 5, L[1]); b.rect(50, 11, 2, 3, L[5]); if (s) { b.set(37, 10, L[5]); b.set(38, 10, L[5]); } }, { weight: .7, sway: .35 }); // a lead rearing like a snake
  mk(64, 44, b => { const f = (x, y, a, l, d) => { if (l < 4) { b.oval(x, y, 2, 2, L[s ? 5 : 3]); return; } const X = x + cos(a) * l, Y = y + sin(a) * l; b.line(x, y, X, Y, d ? P.gum[3] : P.gum[2], max(1, 4 - d)); b.line(x + 1, y, X + 1, Y, P.gum[4], 1); f(X, Y, a - .55, l * .72, d + 1); f(X, Y, a + .5, l * .66, d + 1); }; f(20, 41, -1.9, 12, 0); f(32, 41, -1.45, 14, 0); f(45, 41, -1.05, 11, 0); }, { weight: .7, sway: .2 }); // fire coral
  mk(40, 28, b => { b.poly([[2, 26], [9, 12], [15, 9], [27, 9], [32, 13], [38, 26]], G[2]); b.poly([[24, 9], [27, 9], [32, 13], [38, 26], [28, 26]], G[3]); b.poly([[2, 26], [9, 12], [14, 10], [12, 26]], G[1]); b.oval(20, 10, 9, 3, L[2]); b.oval(20, 10, 7, 2, L[4]); b.oval(21, 6, 3, 3, L[3]); b.oval(22, 5, 1, 1, L[5]); b.path([[25, 11], [27, 17], [25, 22], [28, 26]], L[3], 2); }, { weight: .6, light: { x: 20, y: 8, r: 20, colour: L[3] } });
  mk(34, 102, b => { col(b, 8, 9, 14, 100, G, 5, 1, .5); col(b, 16, 9, 6, 100, G, 6, 1, .5); for (let i = 0; i < 4; i++) { const y = 18 + i * 13; b.rect(i & 1 ? 2 : 25, y + 1, 6, 3, N[3]); b.oval(i & 1 ? 2 : 31, y + 2, 2, 4, N[4]); b.oval(16, y + 2, 2, 2, L[4]); for (let j = y + 3; j < 98; j += 1) b.set(12 + i * 3 + (s === 2 ? round(sin(j * .4 + i)) : 0), j, L[s ? 4 - (i & 1) : 2]); } if (!s) b.path([[21, 57], [26, 70], [23, 84], [29, 99]], L[2]); }, { weight: .9 }); // stringed post
  mk(36, 30, b => { col(b, 3, 11, 14, 28, G, 71, 0, .4); col(b, 13, 12, 6, 28, G, 72, 0, .4); col(b, 23, 10, 18, 28, G, 73, 0, .4); }, { weight: .6 });
  mk(30, 40, b => { for (const [y, w, l] of [[30, 24, 0], [21, 18, 2], [13, 13, -1], [6, 8, 1]]) { b.poly([[15 + l - w / 2, y - 1], [15 + l + w / 2, y - 1], [15 + l + 2, y + 8], [15 + l - 2, y + 8]], y % 2 ? P.gum[2] : N[2]); b.hl(15 + l - w / 2, y - 1, w, K[1]); b.line(15 + l + w / 2 - 1, y, 15 + l + 2, y + 7, y % 2 ? P.gum[4] : N[4]); } }, { weight: .5 }); // cairn of plectra
  const dk = [P.ink, P.shadow, P.shadow, G[1], G[2]];
  mk(96, 46, b => { for (const [x, w, y] of [[2, 18, 28], [18, 22, 10], [38, 20, 21], [56, 19, 33], [73, 20, 26]]) col(b, x, w, y, 46, dk, x, 0, .3); b.path([[29, 12], [34, 5], [43, 3]], P.ink, 3); }, { layer: 'front', weight: 1 });
  mk(70, 54, b => { for (const [x, l, w] of [[12, 28, 14], [30, 47, 18], [50, 36, 15], [62, 18, 11]]) tooth(b, x, w, 54 - l, l, .55, dk, { sd: x, lean: 9, ridges: 0 }); }, { layer: 'front', weight: .9 });
  return out;
}

function folk(o) {
  const { P, stage: s = 0 } = o, G = P.rock, N = P.near, L = P.lava, K = P.lip, fr = (n, w, h, fn) => Array.from({ length: n }, (_, i) => { const b = new B(w, h); fn(b, i, i / n * PI * 2); b.outline(P.ink); return b.px(); });
  const beetle = fr(4, 34, 24, (b, i, a) => { const bob = i & 1; for (let k = 0; k < 3; k++) { const d = round(sin(a + k * 2.1) * 2); b.path([[10 + k * 6, 15 + bob], [9 + k * 6 + d, 19], [8 + k * 6 + d * 2, 22]], N[2], 2); } b.poly([[3, 16 + bob], [5, 9 + bob], [10, 4 + bob], [18, 4 + bob], [23, 9 + bob], [24, 16 + bob]], G[2]); b.poly([[14, 4 + bob], [18, 4 + bob], [23, 9 + bob], [24, 16 + bob], [15, 16 + bob]], N[3]); b.path([[10, 4 + bob], [13, 9 + bob], [12, 15 + bob]], L[4]); b.path([[18, 5 + bob], [19, 10 + bob], [23, 13 + bob]], L[3]); b.hl(11, 4 + bob, 8, K[0]); b.rect(23, 10 + bob, 6, 6, N[2]); b.hl(23, 10 + bob, 6, N[4]); b.rect(27, 12 + bob, 2, 2, L[5]); b.path([[28, 11 + bob], [31, 8 + bob], [31, 4 + bob]], N[4], 2); });
  const kite = fr(6, 46, 40, (b, i, a) => { const f = round(sin(a) * 5), y = 14; b.poly([[22, y - 5], [2, y - 4 - f], [12, y + 4], [22, y + 11]], L[2]); b.poly([[22, y - 5], [42, y - 5 - f], [32, y + 4], [22, y + 11]], L[3]); b.poly([[22, y - 5], [35, y - 4 - f * .6], [29, y + 2], [22, y + 7]], L[4]); b.line(2, y - 4 - f, 22, y - 5, L[4]); b.line(22, y - 5, 42, y - 5 - f, L[5]); b.vl(22, y - 5, 16, P.gum[1]); b.oval(22, y - 3, 3, 3, G[1]); b.set(21, y - 3, L[5]); b.set(24, y - 3, L[5]); for (let j = 0; j < 14; j++) { const x = 22 + round(sin(j * .45 + a) * (1 + j * .22)); b.set(x, y + 11 + j, L[3]); if (j % 5 === 3) { b.rect(x - 2, y + 10 + j, 5, 3, L[4]); b.set(x, y + 11 + j, L[1]); } } });
  const crab = fr(4, 32, 26, (b, i, a) => { const y = i & 1; for (let k = -2; k <= 2; k++) if (k) b.path([[16 + k * 4, 17], [16 + k * 6 + round(sin(a + k) * 1.5), 20], [16 + k * 6, 24]], P.gum[3], 2); cab(b, 7, 3 + y, 19, 16, N, { nx: 1, ny: 1, glow: L, side: 3 }); b.hl(7, 3 + y, 19, K[1]); b.vl(12, 18 + y, 3, P.gum[4]); b.vl(19, 18 + y, 3, P.gum[4]); b.set(12, 18 + y, L[5]); b.set(19, 18 + y, L[5]); b.oval(27, 17 + y, 3, 2, P.gum[3]); b.set(29, 15 + y, P.gum[4]); });
  const moth = fr(4, 24, 20, (b, i, a) => { const w = [10, 7, 3, 7][i]; b.poly([[12 - w, 4], [12, 6], [12, 16]], N[3]); b.poly([[12, 6], [12 + w, 3], [12, 16]], K[2]); b.line(12, 6, 12 + w - 1, 3, K[0]); b.set(12 + (w >> 1), 7, L[3]); b.set(12 - (w >> 1), 8, L[3]); b.vl(12, 5, 10, G[1]); b.set(10, 2, G[4]); b.set(14, 2, G[4]); });
  const newt = fr(4, 44, 26, (b, i, a) => { const n = round(sin(a) * 2); b.path([[4, 14 + n], [3, 19], [8, 23], [16, 21]], G[2], 4); b.path([[4, 13 + n], [9, 21], [17, 19]], L[3]); b.oval(20, 18, 9, 5, G[2]); b.oval(23, 16, 6, 3, N[3]); b.poly([[24, 19], [27, 9 + n], [33, 5 + n], [40, 9 + n], [39, 13 + n], [32, 14 + n], [30, 21]], G[3]); b.hl(29, 6 + n, 8, K[1]); b.rect(35, 8 + n, 2, 2, L[5]); b.oval(30, 15 + n, 3 + (i === 1), 3 + (i === 1), L[4]); b.set(31, 14 + n, L[5]); b.rect(14, 21, 3, 4, G[1]); b.rect(26, 21, 3, 4, G[3]); for (let k = 0; k < 4; k++) b.poly([[12 + k * 4, 14], [14 + k * 4, 10 - n], [16 + k * 4, 14]], L[3]); });
  return [{ frames: beetle, fps: 8, kind: 'walk', count: 3 + s, y: [0, 0], depth: 1, react: 'scatter' }, { frames: kite, fps: 8, kind: 'fly', count: 3 + s * 2, y: [-280, -190], depth: .7, react: 'dance' }, { frames: crab, fps: 7, kind: 'walk', count: 2 + s, y: [0, 0], depth: .95, react: 'dance' }, { frames: moth, fps: 10, kind: 'fly', count: 3 + s * 2, y: [-210, -110], depth: .8, react: 'scatter' }, { frames: newt, fps: 5, kind: 'sit', count: 1 + s, y: [0, 0], depth: 1, react: 'look' }];
}

function palette(v = {}) {
  const { key = 0, mode = 1, bright = .5, energy = .7 } = v, d = ((key * 7) % 12 - 5.5) * 1.5, q = (bright - .5) * .05 + (mode ? 0 : .015), r = (h, s, l) => hsl(h + d, s, l + q), z = (h, s, l) => hsl(h + d * .7, s, l);
  const lava = [z(345, .62, .17), z(354, .72, .32), z(9, .82, .47), z(20, .95, .55), z(37, 1, .63), z(50, 1, .84)];
  const ramp = [
    [r(287, .36, .13), r(296, .34, .17), r(306, .33, .215), r(318, .33, .265), r(331, .35, .32), r(343, .39, .385), r(353, .45, .455), r(4, .52, .53), r(13, .62, .61), r(22, .75, .69), r(31, .88, .78), r(40, 1, .88)],
    [r(280, .40, .13), r(290, .38, .175), r(302, .37, .225), r(316, .37, .28), r(331, .41, .34), r(345, .47, .41), r(350, .42, .46), r(1, .46, .54), r(15, .60, .62), r(26, .9, .69), r(36, 1, .78), r(46, 1, .89)],
    [r(268, .55, .075), r(284, .52, .11), r(306, .52, .15), r(326, .56, .20), r(340, .62, .26), r(350, .68, .33), r(346, .60, .36), r(356, .58, .43), r(13, .66, .53), r(28, .95, .64), r(40, 1, .74), r(50, 1, .88)]];
  const rock = [r(276, .46, .065), r(280, .38, .125), r(288, .30, .195), r(306, .25, .29), r(336, .26, .43)];
  return { ink: r(272, .5, .045), sky: [0, 2, 4, 6, 8, 10].map(i => ramp[0][i]), fog: ramp[0][6], rim: lava[4], light: r(32, 1, .85), shadow: r(276, .42, .10), abyss: r(280, .5, .05), accent: lava[3], accent2: z(178, .45, .6),
    lava, ramp, rock, near: [rock[0], r(282, .36, .16), r(293, .28, .245), r(315, .25, .36), r(345, .32, .53)], deep: [r(300, .45, .16), r(328, .52, .22), r(345, .60, .30), r(356, .62, .38)], lip: [r(36, 1, .84), r(24, .86, .66), r(8, .58, .47), r(330, .38, .26)],
    haze: [r(345, .30, .43), r(350, .38, .43), r(342, .55, .28)], hot: [z(12, .55, .56), z(14, .72, .55), z(8, .80, .46)], sun: [z(352, .75, .38), z(2, .80, .47), z(10, .88, .55), z(20, .95, .63), z(38, 1, .78)],
    bone: [r(316, .38, .23), r(336, .36, .38), r(8, .46, .58), r(30, .72, .76), r(42, .95, .90)], boneFar: [r(328, .46, .20), r(340, .44, .29), r(352, .45, .41), r(8, .56, .54), r(24, .74, .68)], gum: [r(325, .60, .10), r(335, .58, .17), r(344, .60, .27), r(352, .62, .39), r(8, .72, .60)], gumFar: [r(320, .58, .10), r(326, .56, .12), r(334, .56, .17), r(344, .60, .26), r(356, .62, .38)],
    flesh: [r(318, .58, .10), r(330, .58, .15), r(340, .60, .22), r(349, .62, .30), r(358, .66, .41), r(14, .78, .57)], eye: [r(300, .7, .05), r(340, .65, .20), z(6, .62, .42), z(20, .74, .60), z(34, .90, .74), z(46, 1, .88)], smoke: [r(312, .26, .24), r(322, .24, .32), r(340, .28, .44)] };
}

export default {
  id: 'ember', name: 'The Overdrive', gravityWell: false, water: null, sun: { x: SUN[0] / 960, y: SUN[1] / 540, r: 46 }, weather: { kind: 'ember', density: .5, colour: '#ff8a22', wind: .35 },
  fit: f => clamp(.05 + .42 * f.energy + .14 * f.density + .13 * (1 - f.tonal) + .16 * f.mode + .1 * f.bass + .08 * f.drum - .18 * sm(.45, .1, f.energy)),
  palette, sky, layers, ground, platform, growth, tower, landmark, props, hook, folk,
};
