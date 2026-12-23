// The Reed Organ: a flooded marsh of colossal living organ pipes at dusk-gold.
// Geography that never changes: a crown of pipes on the horizon (the drowned giant's hair), five bamboo tips beside it (its fingers),
// the choir on the right, one colossal grove, and long open water between them. Later visits raise what was always underneath.
import { px, rgb, hex, mix, hsl, hash, clamp, lerp, bayer, rng, noise1 } from '../../art/px.js';

const PI = Math.PI, R = Math.round, W = 1280;
const WL = { far: -54, mid: -40, near: -18, bank: 6, fore: 40 }; // waterline (world y) of each layer: the water plane climbs to a horizon at -58
const HZ = 389 - 58;

// ---------------------------------------------------------------- colour
function shift(c, dh, ks = 1, dl = 0) {
  const [r, g, b] = rgb(c).map(v => v / 255), a = Math.max(r, g, b), i = Math.min(r, g, b), l = (a + i) / 2, d = a - i; let h = 0;
  if (d) h = a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return hsl(h * 60 + dh, clamp((d ? d / (1 - Math.abs(2 * l - 1) || 1) : 0) * ks), clamp(l + dl));
}
const mixR = (r, c, u) => r.map(q => mix(q, c, u));
const BASE = {
  sky: ['#3f4c80', '#6d659c', '#a87a9c', '#dd9b88', '#f5c37e', '#ffe9ac'], skyLate: ['#15194c', '#33297a', '#703a90', '#c04d84', '#f5835a', '#ffd67e'],
  brass: ['#2f1c48', '#5e3352', '#9a5342', '#d08d3c', '#f2c25a', '#fff0ae'], bam: ['#1d2748', '#2c4c5c', '#4b7b58', '#8aa850', '#ccd068', '#f8f4b0'],
  verd: ['#1b2350', '#28476e', '#38798a', '#5fae9c', '#a6dcb0', '#eefaca'], reed: ['#38224a', '#694058', '#a36856', '#d09a62', '#f0ce8a', '#fff2c6'],
  petal: ['#34125a', '#6e2072', '#b63a86', '#ea6a9c', '#ffa8b0', '#ffe8cc'], iris: ['#1c1650', '#40308e', '#7058c8', '#a48cec', '#d8c4ff', '#fff6ff'], leaf: ['#17244a', '#22485a', '#3a7450', '#78a040', '#c8cc50', '#fff4a4'],
};
function palette(v) {
  const k = (((v.key * 7) % 12) / 11 - 0.5) * 18, m = v.mode > 0.5 ? -7 : 2, s = 0.92 + v.energy * 0.16, dl = (v.bright - 0.5) * 0.04, P = {};
  for (const n in BASE) P[n] = BASE[n].map(c => shift(c, (k + m) * (n.startsWith('sky') ? 0.9 : 0.55), s, dl));
  const S = P.sky;
  return Object.assign(P, { ink: '#170d2c', fog: mix(S[3], S[4], 0.45), rim: P.brass[5], light: S[5], shadow: mix(S[1], '#241a50', 0.45), abyss: '#1c1640', accent: P.petal[3], accent2: '#6ff0d4', glow: '#fff3b8' });
}
/** Stage-dependent materials: tarnished, polished, blazing. */
function mats(P, st) {
  const o = { st, P, ink: P.ink, glow: P.glow };
  for (const n of ['brass', 'bam', 'verd', 'reed', 'petal', 'iris', 'leaf']) o[n] = P[n].map((c, i) => st === 0 ? mix(shift(c, 0, 0.8), P.sky[1], 0.1) : st === 1 ? c : shift(c, 0, 1.12, i > 3 ? 0.02 : 0));
  o.sky = P.sky.map((c, i) => st === 2 ? P.skyLate[i] : st === 1 ? mix(shift(c, -3, 1.1), P.skyLate[i], 0.16) : c);
  o.haze = st === 2 ? mix(o.sky[3], o.sky[4], 0.35) : mix(o.sky[3], o.sky[4], 0.45); o.water = o.sky.map(c => mix(c, st === 2 ? '#241a66' : '#3a4a80', 0.36));
  return o;
}

// ---------------------------------------------------------------- brushes
const RUNS = new Map();
/** Cylinder shading across a width, lit from the right: [start, length, ramp index]. */
function runs(w) {
  let r = RUNS.get(w); if (r) return r; r = [];
  for (let i = 0; i < w; i++) { const u = (i + 0.5) / w, k = w < 4 ? (i === 0 ? 1 : i === w - 1 ? 4 : 3) : i === 0 ? 0 : u < 0.13 && w > 11 ? 2 : u < 0.33 ? 1 : u < 0.53 ? 2 : u < 0.68 ? 3 : u < 0.8 ? (w > 6 ? 5 : 4) : u < 0.92 ? 4 : i === w - 1 && w > 8 ? 2 : 3; const l = r[r.length - 1]; if (l && l[2] === k) l[1]++; else r.push([i, 1, k]); }
  RUNS.set(w, r); return r;
}
const tube = (p, x, y, w, h, C) => { for (const [a, l, k] of runs(w)) p.rect(x + a, y, l, h, C[k]); };
/** A standing pipe. x = left edge at its base. o: lean (px per px), swell, foot, node (spacing), bands [0..1], mouth 0..1 (height), glow, cut 'flat'|'slant'|'none', bloom */
function pipe(p, x, y0, y1, w, C, o = {}) {
  y0 = R(y0); y1 = R(y1); const H = Math.max(1, y1 - y0), lean = o.lean || 0, sw = o.swell || 0, foot = o.foot || 0, bend = o.bend || 0;
  const at = y => { const u = (y1 - y) / H; let ww = w; if (sw) ww += w * sw * Math.pow(Math.max(0, Math.sin(u * PI * (o.waves || 2.5) + (o.ph || 0))), 2); if (foot && y > y1 - foot) ww = w * (0.26 + 0.74 * ((y1 - y) / foot)); ww = Math.max(2, R(ww)); return [R(x + w / 2 + (y1 - y) * lean + bend * u * u - ww / 2), ww]; };
  let s = y0, c = at(y0); for (let y = y0 + 1; y <= y1; y++) { const n = y < y1 ? at(y) : [1e9, 0]; if (n[0] !== c[0] || n[1] !== c[1]) { tube(p, c[0], s, c[1], y - s, C); s = y; c = n; } }
  if (o.node) for (let y = y0 + R(o.node * 0.6), i = 0; y < y1 - 3; y += R(o.node * (1 + 0.16 * (i % 3))), i++) { const [a, b] = at(y); p.rect(a - 1, y, b + 2, 1, C[4]); p.rect(a - 1, y + 1, b + 2, 1, C[1]); p.rect(a + R(b * 0.6), y, Math.ceil(b * 0.3), 1, C[5]); p.rect(a, y + 2, R(b * 0.6), 1, C[1]); if (w > 14) { p.rect(a - 1, y + 2, b + 2, 1, C[0]); p.rect(a, y - 1, b, 1, C[3]); } }
  for (const f of o.bands || []) { const y = R(lerp(y1, y0, f)), [a, b] = at(y), t = w > 13 ? 4 : 2; p.rect(a - 1, y, b + 2, t, C[2]); p.rect(a + R(b * 0.45), y, R(b * 0.55) + 1, t - 1, C[4]); p.rect(a - 1, y + t, b + 2, 1, C[0]); p.rect(a + R(b * 0.68), y, Math.max(1, R(b * 0.14)), 1, C[5]); }
  if (o.mouth && w > 5) { const y = R(lerp(y1, y0, o.mouth)), [a, b] = at(y), m = Math.max(3, R(b * 0.62)), l = a + ((b - m) >> 1), hh = Math.max(2, R(b * 0.26)); const lip = R(m * 0.9);
    for (let j = 0; j < lip; j++) { const q = R(m * 0.5 * Math.sqrt(1 - (j / lip) ** 2)); p.rect(l + m / 2 - q, y - j - 1, q * 2, 1, j < 1 ? C[5] : C[3]); p.rect(l + m / 2 - q, y - j - 1, Math.max(1, q * 0.6), 1, C[2]); }
    p.rect(l - 1, y, m + 2, hh, o.dark || C[0]); if (o.glow) { p.rect(l, y + 1, m, hh - 1, o.glow[0]); if (hh > 3) p.rect(l + 1, y + R(hh / 2), m - 2, hh - R(hh / 2), o.glow[1]); } p.rect(l - 1, y + hh, m + 2, 1, C[4]); p.rect(l - 1, y + hh + 1, m + 2, 1, C[1]); }
  const [tx, tw] = at(y0), cx = tx + tw / 2;
  if (o.bloom) return bloom(p, cx, y0, tw, o.bloom, o.open ?? 1, o.gl), cx;
  if (o.cut === 'slant') { const t = Math.max(3, R(tw * 0.85)), ry = Math.max(1, tw * 0.2), rr = runs(tw); for (const [a, l, k] of rr) for (let i = a; i < a + l; i++) { const u = (i + 0.5) / tw * 2 - 1, m = y0 - t * (u + 1) / 2, q = ry * Math.sqrt(1 - u * u) + t * 0.12 * (1 - u * u); p.rect(tx + i, m, 1, y0 - m + 1, C[k]); p.rect(tx + i, m - q, 1, q * 2 + 1, C[4]); if (tw > 7 && i > 0 && i < tw - 1 && q > 1.2) { p.rect(tx + i, m - q + 1, 1, q * 2 - 1, C[u > 0.1 ? 1 : 0]); } } }
  else if (o.cut !== 'none') { const ry = Math.max(1, tw * 0.17); p.oval(cx - 0.5, y0, tw / 2 - 0.5, ry, C[4]); if (tw > 5) { p.oval(cx - 0.5, y0, tw / 2 - 1.6, Math.max(0.6, ry - 0.9), C[0]); if (tw > 12) p.oval(cx - 2, y0 + 1, tw / 2 - 4, Math.max(0.4, ry - 1.6), C[1]); } }
  return cx;
}
/** A throat: the pipe opens into a flower that sings. y = where the flare leaves the pipe. */
function bloom(p, cx, y, w, T, open = 1, G) {
  const fh = R(w * (0.7 + 0.5 * open)), rx = w * (0.62 + 0.62 * open), ry = Math.max(1.4, rx * 0.34), yy = y - fh; cx -= 0.5;
  const lobe = (x0, y0, x1, y1, k, c, e) => { p.limb(x0, y0, rx * 0.3 * k, x1, y1, rx * 0.1 * k, c); if (w > 8) p.limb(lerp(x0, x1, 0.3) + rx * 0.06, lerp(y0, y1, 0.3) - rx * 0.09, rx * 0.13 * k, x1, y1 - 1, 0.5, e); };
  for (const u of w < 7 ? [-0.6, 0.6] : [0, -0.48, 0.48, -0.95, 0.95]) lobe(cx + u * rx * 0.62, yy, cx + u * rx * 1.42, yy - rx * (0.62 - Math.abs(u) * 0.3), 1.25, T[u < -0.2 ? 2 : 3], T[u < -0.2 ? 3 : 4]);
  for (let j = 0; j < fh; j++) { const ww = Math.max(2, R(w + (2 * rx - w) * Math.pow(j / fh, 2.1))); tube(p, R(cx + 0.5 - ww / 2), y - j - 1, ww, 1, T); }
  p.oval(cx, yy, rx, ry, T[4]); p.oval(cx, yy, rx - 1.2, ry - 0.9, T[0]); if (rx > 4) { p.oval(cx - rx * 0.08, yy + 0.6, rx * 0.72, ry * 0.62, T[1]); p.oval(cx, yy + ry * 0.25, rx * 0.46, ry * 0.42, G ? G[0] : T[2]); if (G && rx > 6) p.oval(cx, yy + ry * 0.35, rx * 0.24, ry * 0.2, G[1]); }
  if (w > 6) for (const u of [-0.8, 0.8]) lobe(cx + u * rx * 0.9, yy + ry * 0.7, cx + u * rx * 1.36, yy + ry + rx * 0.3, 0.8, T[u < 0 ? 2 : 3], T[u < 0 ? 3 : 5]);
}
/** Horizontal veil over what is already painted: strength a0 at y0 to a1 at y1, dithered between quantised steps. */
function veil(p, y0, y1, col, a0, a1, hold = 0) {
  const g = p.g; g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = col;
  for (let y = R(y0); y < R(y1) + hold; y++) { const a = lerp(a0, a1, clamp((y - y0) / (y1 - y0))) * 12; g.globalAlpha = clamp((Math.floor(a) + (a % 1 > ((y & 1) ? 0.66 : 0.33) ? 1 : 0)) / 12); g.fillRect(0, y, p.w, 1); } g.restore();
}
/** Broken mirror image of everything above row `b`. */
function reflect(p, b, len, tint, k = 0.8, seed = 1, sq = 1.5) {
  const t = px(p.w, b); t.draw(p, 0, 0); t.g.globalCompositeOperation = 'source-atop'; t.g.globalAlpha = 0.4; t.rect(0, 0, p.w, b, tint);
  for (let j = 0; j < len; j++) { const u = j / len, sy = b - 1 - R(j * sq); if (sy < 0) break; if (hash(j >> 1, seed) < u * 0.55) continue; const a = (hash(j, seed, 3) - 0.5) * 2 * (1 + u * 4) + Math.sin(j * 0.9) * u * 2, dx = R(a); p.g.globalAlpha = R(k * (1 - u) * 8) / 8; for (const o of [0, -p.w, p.w]) if (!(dx === 0 && o) && Math.abs(dx + o) < p.w) p.g.drawImage(t.c, 0, sy, p.w, 1, dx + o, b + j, p.w, 1); } p.g.globalAlpha = 1;
}
const wrap = (p, x, r, fn) => { for (const o of [-p.w, 0, p.w]) if (x + o + r > 0 && x + o - r < p.w) { p.g.save(); p.g.translate(o, 0); fn(); p.g.restore(); } };
/** Tuft of blades. */
function tuft(p, x, y, n, h, C, seed, spread = 0.5) { for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) * 2 - 1 : 0, hh = h * (0.55 + 0.45 * hash(i, seed)) * (1 - Math.abs(u) * 0.35), k = u * h * spread, s = x + u * n * 0.8, c = C[hash(i, seed, 2) < 0.35 ? 1 : u > 0.2 ? 3 : 2]; for (let j = 0; j < hh; j++) { const v = j / hh; p.rect(s + k * v * v, y - j, v < 0.4 && h > 14 ? 2 : 1, 1, v > 0.75 && u > -0.2 ? C[4] : c); } } }
function cattail(p, x, y, h, C, D, k = 0) { for (let j = 0; j < h; j++) p.rect(x + k * (j / h) ** 2, y - j, 1, 1, C[j > h * 0.6 ? 3 : 2]); const tx = R(x + k * 0.8); p.rect(tx - 1, y - h - 1, 4, 9, D[1]); p.rect(tx + 1, y - h - 1, 2, 9, D[3]); p.rect(tx, y - h - 2, 2, 11, D[2]); p.rect(tx + 1, y - h, 1, 6, D[4]); p.rect(tx + 1, y - h - 5, 1, 3, C[4]); }
function pad(p, x, y, rx, C, ry = Math.max(1.5, rx * 0.24), notch = true) { p.oval(x, y + 2, rx, ry, C[0]); p.oval(x, y, rx, ry, C[2]); p.oval(x + rx * 0.12, y - 0.4, rx * 0.8, ry * 0.7, C[3]); p.oval(x + rx * 0.3, y - ry * 0.3, rx * 0.42, ry * 0.36, C[4]); if (notch && rx > 7) p.poly([[x - 1, y], [x - rx * 0.75, y + ry * 1.1], [x - rx * 0.4, y + ry * 1.3]], C[0]); p.rect(x + rx * 0.2, y - ry, rx * 0.5, 1, C[5]); }
/** Small wading heron silhouette with a pleated bellows body. */
function wader(p, x, y, s, C, flip = 1) { const f = flip; p.rect(x, y - 9 * s, 1, 9 * s, C[1]); p.rect(x + 3 * f, y - 9 * s, 1, 9 * s, C[1]); p.oval(x + f, y - 11 * s, 4.5 * s, 3 * s, C[2]); p.oval(x + 2 * f, y - 12 * s, 3 * s, 1.6 * s, C[4]); p.curve([[x + 5 * f * s, y - 12 * s], [x + 7 * f * s, y - 16 * s], [x + 5 * f * s, y - 19 * s], [x + 7 * f * s, y - 22 * s]], C[3], Math.max(1, R(s))); p.line(x + 7 * f * s, y - 22 * s, x + 13 * f * s, y - 21 * s, C[4]); }
/** Hanging bridge woven from reeds. */
function bridge(p, x0, y0, x1, y1, sag, C, d = 10) { const n = Math.abs(x1 - x0); let l = null; for (let i = 0; i <= n; i++) { const u = i / n, x = x0 + (x1 - x0) * u, y = R(lerp(y0, y1, u) + sag * 4 * u * (1 - u)); p.rect(x, y, 1, 1, C[5]); p.rect(x, y + 1, 1, 2, C[i % 4 ? 3 : 1]); p.rect(x, y + 3, 1, 1, C[0]); const r = R(lerp(y0, y1, u) + sag * 3.4 * u * (1 - u)) - d; p.rect(x, r, 1, 1, C[2]); if (i % 12 === 6) p.rect(x, r, 1, y - r, C[2]); if (i % 24 === 9) p.rect(x, y + 4, 1, 4 + R(hash(i, 7) * 9), C[1]); l = y; } return l; }

// ---------------------------------------------------------------- sky
const SUN = { x: 0.61, y: 0.4, r: 38 };
function sky(P, st, seed) {
  const M = mats(P, st), p = px(960, 540), im = p.g.createImageData(960, 540), D = new Uint32Array(im.data.buffer), pack = (r, g, b) => (255 << 24) | (b << 16) | (g << 8) | r;
  const N = 20, late = st === 2, table = S => Array.from({ length: N + 1 }, (_, i) => { const v = (i / N) * 5, k = Math.min(4, Math.floor(v)); return rgb(mix(S[k], S[k + 1], v - k)); }), T = table(M.sky), Q = table(M.water), sx = 960 * SUN.x, sy = 540 * SUN.y, A = [rgb('#5fe8d0'), rgb(P.sky[4]), rgb(P.accent)];
  const n1 = noise1(seed + 1, 64), n2 = noise1(seed + 2, 64), pipes = []; for (let x = 0; x < 960; ) { const w = 7 + R(hash(x, seed, 5) * 11); for (let i = 0; i < w && x + i < 960; i++) pipes.push([hash(x, seed, 6), i / w]); x += w; }
  for (let y = 0; y < 540; y++) for (let x = 0; x < 960; x++) {
    const b = bayer(x, y) - 0.5, wet = y >= HZ; let my = wet ? HZ - (y - HZ) * 1.35 : y, d = Math.hypot(x - sx, (my - sy) * 1.12), t = Math.pow(clamp(my / HZ), late ? 1.25 : 1.05) * 0.94 + (late ? 0.34 : 0.3) * Math.exp(-d / (late ? 120 : 150)) - 0.02;
    let c = (wet ? Q : T)[R(clamp(t * N + b, 0, N))], q = 0, a = A[0];
    if (st && !wet) { // light standing in the air as ranks of pipes
      const [h, f] = pipes[x], base = 226 + 26 * n1(x / 90) - (late ? 0 : 34), ht = (late ? 176 : 90) * (0.45 + 0.55 * h) * (0.6 + 0.4 * n2(x / 60)), u = (base - y) / ht, win = clamp(0.62 + 1.1 * n2(x / 130 + 9));
      if (u > 0 && u < 1) { q = (1 - u) * Math.min(1, u * 9) * win * (f < 0.12 ? 0.2 : f > 0.6 && f < 0.8 ? 1.15 : 0.75) * (late ? 0.95 : 0.3); a = u < 0.18 ? A[1] : u > 0.62 && late ? A[2] : A[0]; q = Math.floor(q * 8 + b + 0.5) / 8; }
    }
    if (q > 0) { q = Math.min(0.85, q); D[y * 960 + x] = pack(c[0] + (a[0] - c[0]) * q, c[1] + (a[1] - c[1]) * q, c[2] + (a[2] - c[2]) * q); } else D[y * 960 + x] = pack(c[0], c[1], c[2]);
  }
  p.g.putImageData(im, 0, 0); const G = rng(seed + 77);
  if (late) for (let i = 0; i < 90; i++) { const x = G() * 960, y = G() * G() * 210; p.dot(x, y, G() < 0.3 ? '#fff4d8' : M.sky[2]); if (i % 17 === 0) { p.rect(x - 1, y, 3, 1, '#fff4d8'); p.rect(x, y - 1, 1, 3, '#fff4d8'); } }
  // the sun; on the last visit it is the rose window of the whole marsh
  const r = SUN.r; if (late) { for (const [k, n] of [[1.75, 24], [2.5, 36], [3.4, 48]]) for (let i = 0; i < n * 6; i++) { const f = (i / 6) % 1; if (f < 0.56) { const a = (i / (n * 6)) * PI * 2; p.rect(sx + Math.cos(a) * r * k, sy + Math.sin(a) * r * k, 2, k < 2 ? 2 : 1, M.sky[k < 2 ? 5 : 4]); } } }
  p.disc(sx, sy, r + 3, mix(M.sky[4], M.sky[5], 0.5)); p.disc(sx, sy, r, M.sky[5]); p.disc(sx + 1, sy - 1, r - 4, '#fff6d2');
  if (late) { const dk = mix(M.petal[0], M.petal[1], 0.4), at = (n, q, o, rr, c) => { for (let i = 0; i < n; i++) { const a = ((i + o) / n) * PI * 2; p.disc(sx + Math.cos(a) * q, sy + Math.sin(a) * q, rr, c); } }; p.disc(sx, sy, 32, dk); at(16, 27.5, 0, 3.6, M.sky[5]); at(8, 18, 0.5, 5.6, M.sky[4]); at(8, 18, 0.5, 3.6, M.glow); at(8, 10.4, 0, 2, M.petal[3]); p.disc(sx, sy, 6.6, M.sky[5]); p.disc(sx, sy, 4, '#fffdf0'); }
  // long bars of cloud laid across the light
  const bar = (x, y, w, h, c, e) => { for (let j = 0; j < h; j++) { const k = Math.sqrt(1 - ((j + 0.5) / h * 2 - 1) ** 2), o = (hash(j, R(x), seed) - 0.5) * w * 0.12; p.rect(x - (w / 2) * k + o, y + j, w * k, 1, j === 0 ? e : c); } };
  const c1 = mix(M.sky[2], M.sky[3], 0.65), c2 = mix(M.sky[3], M.sky[4], 0.5); for (const [x, y, w, h, c] of [[sx - 60, sy + 14, 210, 5, c1], [sx + 40, sy + 24, 150, 4, c1], [sx + 90, sy + 6, 90, 3, c2], [sx - 210, sy + 40, 260, 6, c2], [sx + 230, sy + 46, 230, 5, c2], [150, 286, 300, 5, c2], [840, 300, 260, 4, c2], [470, 306, 360, 4, c2]]) bar(x, y, w, h, c, M.sky[5]);
  // glitter road under the sun and long quiet ripples
  for (let y = HZ; y < 540; y++) { const u = (y - HZ) / 209, w = 26 + u * 120; if (y === HZ) p.rect(0, y, 960, 1, mix(M.sky[5], M.sky[4], 0.4)); for (let i = 0; i < 3 + u * 3; i++) { const l = (4 + 26 * u) * (0.4 + G()); if (G() < 0.72 - u * 0.25) p.rect(sx + (G() + G() - 1) * w - l / 2, y, l, 1, M.sky[G() < 0.55 ? 5 : 4]); } if ((y - HZ) % (2 + R(u * 5)) === 0) for (let i = 0; i < 5; i++) { const l = 20 + G() * 90; p.rect(G() * 960 - 40, y, l, 1, M.water[G() < 0.4 ? 2 : 4]); } }
  return p;
}
/** A bank of cumulus: one lit mass, flat underneath. */
function cloud(p, cx, by, w, h, C, seed) {
  const t = px(w + 60, h + 40), G = rng(seed), puffs = [], n = 9 + R(w / 22); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 2 - 1, top = h * Math.pow(1 - Math.abs(u) ** 1.7, 0.8) * (0.55 + 0.45 * Math.sin(u * 5 + seed)), r = Math.max(5, (0.24 + 0.16 * G()) * h * (1.15 - Math.abs(u) * 0.55)); puffs.push([30 + (u * 0.5 + 0.5) * w, h + 20 - Math.max(0, top - r), r], [30 + (u * 0.47 + 0.5) * w, h + 20 - Math.max(0, top - r) * 0.4, r * 1.1]); }
  puffs.sort((a, b) => a[1] - b[1]);
  for (const [k, dx, dy, c] of [[1, 0, 0, 1], [0.8, 0.2, -0.16, 2], [0.56, 0.38, -0.36, 3]]) for (const [x, y, r] of puffs) t.oval(x + r * dx, y + r * dy, r * k * 1.08, r * k, C[c]);
  for (const [x, y, r] of puffs) if (y < h * 0.98 && r > 6) { t.oval(x + r * 0.42, y - r * 0.42, r * 0.5, r * 0.46, C[4]); t.oval(x + r * 0.3, y - r * 0.28, r * 0.5, r * 0.46, C[3]); t.oval(x - r * 0.02, y + r * 0.12, r * 0.46, r * 0.36, C[2]); }
  t.g.clearRect(0, h + 20, w + 60, 40); for (let i = 0; i < 7; i++) { const l = w * (0.2 + 0.3 * G()), x = 30 + G() * (w - l); t.rect(x, h + 20 + (i >> 1) * 2, l, 1 + (i < 3 ? 1 : 0), C[i % 2 ? 1 : 2]); } t.rect(30 + w * 0.12, h + 17, w * 0.7, 3, C[0]); t.rect(30 + w * 0.3, h + 15, w * 0.35, 2, C[0]);
  wrap(p, cx, w / 2 + 40, () => p.draw(t, cx - w / 2 - 30, by - h - 20));
}

// ---------------------------------------------------------------- the drowned giant
const CROWN = [[-122, 44, 15], [-108, 74, 14], [-94, 58, 16], [-78, 96, 18], [-60, 84, 15], [-45, 118, 20], [-25, 104, 17], [-9, 138, 23], [14, 112, 17], [31, 124, 20], [51, 88, 16], [67, 101, 17], [84, 60, 15], [99, 72, 14], [113, 38, 13]];
/** Per-pixel sculpted face built out of standing pipes. (x0, y0) = hairline centre. open: 0 asleep, 1 awake. */
function face(p, cx, y0, C, M, open) {
  const w = 250, h = 214, im = p.g.createImageData(w, h), d = im.data, g = (x, a, s) => Math.exp(-(((x - a) / s) ** 2)), rgbs = C.map(rgb);
  const halfw = y => y < 0 ? 0 : 118 - 6 * Math.sin(y * 0.02) - Math.max(0, y - 96) ** 1.45 * 0.07;
  const z = (x, y) => { const X = x / 124, Y = (y - 74) / 170, ax = Math.abs(x); return 88 * Math.sqrt(Math.max(0.02, 1 - X * X - Y * Y)) + 17 * g(y, 42 + ax * 0.07, 10) * g(ax, 42, 38) - 21 * g(ax, 46, 25) * g(y, 66, 13) + (7 + 23 * clamp((y - 48) / 60)) * g(x, 0, 11 + 7 * clamp((y - 60) / 50)) * (y < 114 ? 1 : g(y, 114, 6)) + 11 * g(ax, 66, 24) * g(y, 104, 20) - 9 * g(ax, 62, 20) * g(y, 142, 20) + 9 * g(y, 132, 6) * g(x, 0, 36) + 11 * g(y, 158, 7) * g(x, 0, 32) + 13 * g(y, 186, 13) * g(x, 0, 30); };
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const x = i - 125, q = Math.floor((x + 500) / 11), f = ((x + 500) % 11) / 11, e = 5 * hash(q, 3) + (Math.abs(x) > 96 ? 6 : 0); if (Math.abs(x) > halfw(y) || y < e) continue;
    const nx = z(x - 1, y) - z(x + 1, y), ny = z(x, y - 1) - z(x, y + 1), l = 1 / Math.hypot(nx, ny, 2), pr = f - 0.5, lit = (nx * 0.66 - ny * 0.56 + 1.1) * l + pr * 0.42 - (f < 0.1 ? 0.26 : 0) + (f > 0.62 && f < 0.8 ? 0.08 : 0), k = clamp(R(0.9 + lit * 3.9 + (bayer(i, y) - 0.5) * 0.5), 0, 5), o = (y * w + i) * 4, c = rgbs[k]; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
  const t = px(w, h); t.g.putImageData(im, 0, 0);
  for (const s of [-1, 1]) { const ex = 125 + s * 46, ey = 68; if (open) { for (let i = -25; i <= 25; i++) { const u = i / 25, a = R(9 * Math.sqrt(1 - u * u)), b = R(6 * Math.sqrt(1 - u * u)); t.rect(ex + i, ey - a + 2, 1, a + b, C[0]); if (Math.abs(i) < 23) { t.rect(ex + i, ey - a + 6, 1, Math.max(1, a + b - 6), M.sky[4]); if (Math.abs(i) < 17) t.rect(ex + i, ey - a + 8, 1, Math.max(1, a + b - 9), M.glow); } } t.disc(ex + 2, ey, 5, M.petal[2]); t.disc(ex + 2, ey, 3, M.petal[0]); t.rect(ex + 3, ey - 3, 2, 2, '#ffffff'); for (let i = -28; i <= 28; i++) t.rect(ex + i, ey - 8 + R((i / 28) ** 2 * 9), 1, 3, C[i > 0 ? 3 : 2]); } else for (let i = -25; i <= 25; i++) { t.rect(ex + i, ey + 6 - R((i / 25) ** 2 * 7), 1, 2, C[0]); t.rect(ex + i, ey + 8 - R((i / 25) ** 2 * 7), 1, 1, C[4]); } }
  if (open) { t.oval(125, 145, 27, 9, C[0]); t.oval(125, 147, 22, 6, M.petal[1]); t.oval(125, 149, 14, 3.4, M.sky[4]); for (let i = -4; i <= 4; i++) { t.rect(125 + i * 5 - 1, 138 + Math.abs(i) * 0.8, 3, 6 - Math.abs(i) * 0.7, C[i > 0 ? 5 : 4]); } }
  p.draw(t, cx - 125, y0);
}
function giant(p, cx, base, C, M) {
  const st = M.st, rise = [0, 84, 158][st], hair = base - rise, T = mixR(M.petal, M.haze, 0.3), I = mixR(M.iris, M.haze, 0.22), G = [M.sky[4], M.glow];
  if (st === 2) { for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) pipe(p, cx + s * (112 + i * 13) - 7, base - 62 + i * i * 0.75 + (i % 2) * 6, base + 2, 13, C, { lean: s * 0.12, mouth: i % 3 ? 0 : 0.5 }); } }
  if (st) face(p, cx, hair, C, M, st === 2);
  const sway = st === 2 ? 0.1 : 0; for (const front of [0, 1]) CROWN.forEach(([x, h, w], i) => { if (i % 2 !== front) return; const by = hair + 6 + Math.abs(x) * (st ? 0.24 : 0.04) + front * 3; pipe(p, cx + x - w / 2, by - h - (st ? Math.abs(x) * 0.12 : 0), by, w, C, { lean: x * 0.0012 * (st + 1) , mouth: 0.24, glow: st === 2 ? G : null, bands: h > 80 ? [0.62] : [], bloom: st === 2 && i % 2 ? (i % 4 === 1 ? T : I) : null, gl: G, open: h > 110 ? 0.95 : 0.6, swell: sway, ph: i }); });
  if (st) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = cx + s * (118 - i * 13) + (hash(i, s + 5) - 0.5) * 6, y = hair + 40 + i * 13, l = Math.min(base - y, 30 + 60 * hash(i, s, 4)); if (l > 6) { p.rect(x, y, 1, l, C[5]); p.rect(x + 1, y + 4, 1, l * 0.6, C[4]); } }
}
/** Five bamboo tips; a hand, once you have seen it. */
function hand(p, cx, base, C, M) {
  const st = M.st, up = [0, 26, 84][st], F = [[-40, 52, 14, -0.13, 20], [-20, 88, 15, -0.05, 26], [0, 100, 16, 0.02, 30], [20, 90, 15, 0.09, 26], [46, 42, 15, 0.34, 18]];
  if (st) { const y = base - up; p.poly([[cx - 40, y - 2], [cx + 34, y - 2], [cx + 48, y + 14], [cx + 30, base - 14], [cx + 20, base + 2], [cx - 22, base + 2], [cx - 28, base - 16]], C[1]); for (let i = 0; i < 7; i++) pipe(p, cx - 36 + i * 10, y - 4 + Math.abs(i - 3) * 1.5, base - (i === 0 || i === 6 ? 24 : 0), 11, C, { cut: 'none', lean: (3 - i) * -0.05 }); }
  for (const [x, h, w, l, n] of F) pipe(p, cx + x - w / 2 + (st && x > 40 ? -8 : 0), base - up - h + (st && x > 40 ? 22 : 0), base - up + (st ? (x > 40 ? 26 : 4) : 3), w, C, { lean: st ? l * 1.2 : l * 0.35, node: n, cut: 'slant' });
}

// ---------------------------------------------------------------- layers
function layers(P, st, seed) {
  const M = mats(P, st), out = [], hz = (r, u) => mixR(r, M.haze, u), late = st === 2, G = [M.sky[4], M.glow];
  { const p = px(W, 330), S = M.sky, a = late ? [mix(S[1], S[0], 0.2), mix(S[1], S[2], 0.6), mix(S[2], S[3], 0.35), mix(S[3], S[4], 0.3), S[5]] : [mix(S[2], S[1], 0.3), mix(S[2], S[3], 0.3), mix(S[3], S[2], 0.15), mix(S[3], S[4], 0.62), mix(S[4], S[5], 0.8)], b = mixR(a, S[4], 0.45);
    cloud(p, 900, 292, 220, 34, b, seed + 3); cloud(p, 480, 296, 180, 26, b, seed + 4); cloud(p, 1110, 236, 330, 104, a, seed + 5); cloud(p, 90, 196, 250, 66, a, seed + 6); cloud(p, 640, 92, 190, 36, a, seed + 8); cloud(p, 1240, 270, 200, 44, b, seed + 9);
    out.push({ c: p, depth: 0.03, y: -389, drift: 2 }); }
  { const top = -400, p = px(W, 540), b = WL.far - top, C = hz(M.brass, late ? 0.42 : 0.56), V = hz(M.verd, 0.6), B = hz(M.bam, late ? 0.42 : 0.56);
    for (const [x, w, h] of [[60, 240, 12], [1010, 420, 17], [700, 150, 7], [1200, 200, 10]]) wrap(p, x, w, () => { for (let i = -w / 2; i < w / 2; i++) { const e = h * Math.pow(1 - (i / (w / 2)) ** 2, 0.7) * (0.6 + 0.4 * (0.5 + 0.5 * noise1(x, 99)(i / 13 + 40))); p.rect(x + i, b - e, 1, e, V[2]); p.rect(x + i, b - e, 1, 1, V[4]); } });
    giant(p, 290, b, C, M); hand(p, 506, b, B, M);
    [[880, 60, 9], [893, 92, 11], [908, 126, 13], [925, 104, 11], [940, 70, 10], [1034, 34, 8], [1046, 46, 9], [1168, 78, 12], [1184, 58, 9]].forEach(([x, h, w], i) => pipe(p, x, b - h * (1 + st * 0.08), b, w, i < 5 ? V : C, { mouth: 0.25, bloom: late && i % 2 ? hz(M.petal, 0.45) : null, open: 0.6, gl: G })); bridge(p, 948, b - 40, 1034, b - 28, 12, C, 6);
    p.g.globalCompositeOperation = 'destination-out'; for (let y = b; y < p.h; y++) { p.g.globalAlpha = Math.min(1, 0.62 + Math.floor((y - b) / 6) * 0.07); p.g.fillRect(0, y, W, 1); } p.g.globalAlpha = 1; p.g.globalCompositeOperation = 'source-over'; // what is under water only glimmers
    veil(p, b - 70, b, M.haze, 0, [0.62, 0.3, 0.3][st]); veil(p, 0, b - 180, M.sky[late ? 2 : 3], late ? 0.12 : 0.3, 0.06); reflect(p, b, 74, M.water[3], 0.85, seed, 1.6); ripples(p, b, 40, M, seed + 21, 26); out.push({ c: p, depth: 0.06, y: top }); }
  { const top = -430, p = px(W, 580), b = WL.mid - top, C = hz(M.brass, late ? 0.24 : 0.34), B = hz(M.bam, late ? 0.24 : 0.36), V = hz(M.verd, 0.34), Y = hz(M.reed, 0.34), T = hz(M.petal, 0.16), I = hz(M.iris, 0.16), br = late ? 0.16 : 0;
    // the choir: an organ case that has lost its case
    const choir = [[772, 96, 16, V], [790, 128, 18, V], [812, 176, 22, C], [838, 236, 28, C], [870, 262, 34, C], [908, 220, 26, C], [938, 168, 20, V], [962, 132, 18, V], [986, 150, 20, C], [1010, 192, 24, C], [1040, 112, 18, V]];
    for (const f of [0, 1]) choir.forEach(([x, h, w, c], i) => { if ((i % 2) !== f) return; pipe(p, x, b - h * (1 + st * 0.05) + (f ? 8 : 0), b + f * 2, w, c, { mouth: 0.2 + (i % 3) * 0.05, bands: h > 170 ? [0.5, 0.9] : [0.82], lean: (x - 905) * 0.00022, swell: br, ph: i * 0.8, glow: late || (st && i % 3 === 0) ? G : null, bloom: st === 2 && ![0, 3, 7, 8].includes(i) || st === 1 && i === 4 ? (c === V || i === 9 ? I : T) : null, gl: G, open: late ? [0, 0.6, 0.8, 0, 0.9, 0.7, 0.6, 0, 0, 1, 0.7][i] : 0.3 }); });
    pipe(p, 74, b - 232, b, 24, B, { node: 44, cut: 'slant', lean: 0.09, bloom: late ? T : null, gl: G, open: 0.8 }); pipe(p, 48, b - 150, b + 2, 18, B, { node: 34, cut: 'slant', lean: -0.05 }); pipe(p, 104, b - 86, b + 2, 14, B, { node: 26, cut: 'slant', lean: 0.16 });
    pipe(p, 268, b - 54, b, 13, C, { mouth: 0.4, bloom: late ? T : null, gl: G }); bridge(p, 118, b - 62, 270, b - 46, 26, Y); if (st) { pipe(p, 1130, b - 74, b, 15, B, { node: 24, cut: 'slant' }); bridge(p, 1052, b - 92, 1136, b - 66, 14, Y); }
    for (const [x, w, h] of [[84, 170, 13], [905, 380, 16], [500, 120, 6], [270, 60, 8]]) { mound(p, x, b + 3, w, h, Y, B, seed + x); }
    for (const [x, s, f] of [[486, 1, 1], [520, 1, -1]].slice(0, 1 + st)) wader(p, x, b - 2, s, Y, f);
    veil(p, b - 96, b + 4, M.haze, 0, late ? 0.42 : 0.6); reflect(p, b + 3, 66, M.water[2], 0.8, seed + 1, 1.7); ripples(p, b + 4, 44, M, seed + 22, 18); out.push({ c: p, depth: 0.14, y: top }); }
  { const top = -400, p = px(W, 590), b = WL.near - top, B = hz(M.bam, late ? 0.18 : 0.3), C = hz(M.brass, late ? 0.18 : 0.3), Y = hz(M.reed, 0.28), T = hz(M.petal, 0.12), I = hz(M.iris, 0.12);
    // one colossal grove, cut off by the top of the world
    pipe(p, 196, b - 330, b, 44, B, { node: 78, lean: -0.03, cut: 'slant', swell: late ? 0.08 : 0 }); pipe(p, 250, b - 246, b + 4, 30, B, { node: 58, lean: 0.05, cut: 'slant', bloom: late ? I : null, gl: G, open: 0.8 }); pipe(p, 172, b - 150, b + 4, 22, B, { node: 40, lean: -0.13, cut: 'slant' });
    if (st) for (const [x, y, r] of [[186, b - 176, 15], [236, b - 120, 19], [182, b - 92, 12]]) { pad(p, x, y, r, hz(M.leaf, 0.24)); }
    pipe(p, 610, b - 104, b + 2, 24, C, { mouth: 0.3, lean: -0.26, bands: [0.7], bloom: late ? T : null, gl: G }); pipe(p, 640, b - 62, b + 2, 18, C, { mouth: 0.34, lean: 0.1, bloom: late ? I : null, gl: G, open: 0.7 });
    pipe(p, 1010, b - 46, b + 2, 15, B, { node: 20, cut: 'slant', lean: 0.12 }); mound(p, 226, b + 5, 230, 20, Y, B, seed + 1); mound(p, 634, b + 4, 150, 13, Y, B, seed + 2); mound(p, 1016, b + 4, 100, 9, Y, B, seed + 3);
    for (const [x, r] of [[420, 17], [452, 11], [820, 20], [866, 12], [1130, 15]]) pad(p, x, b + 10 + (x % 7), r, hz(M.leaf, 0.34)); wader(p, 742, b + 6, 1.6, Y, -1);
    veil(p, b - 130, b + 6, M.haze, 0.04, late ? 0.46 : 0.62); reflect(p, b + 6, 80, M.water[2], 0.7, seed + 2, 1.6); ripples(p, b + 8, 60, M, seed + 23, 16); out.push({ c: p, depth: 0.26, y: top }); }
  { const top = -80, p = px(W, 330), b = WL.bank - top, L = hz(M.leaf, 0.4), Y = hz(M.reed, 0.42); // low, soft, quiet: performers cross in front of this
    for (const [x, w, h, s] of [[180, 300, 15, 4], [700, 220, 11, 5], [1100, 380, 18, 6]]) { mound(p, x, b, w, h, Y, L, seed + s); wrap(p, x, w, () => { for (let i = 0; i < w / 26; i++) tuft(p, x - w * 0.36 + i * 19 + hash(i, s) * 8, b - h * 0.4, 6, 18 + 20 * hash(i, s, 2), L, i * 9 + s, 0.4); }); }
    for (const [x, r] of [[420, 26], [476, 16], [540, 34], [880, 22], [925, 30]]) pad(p, x, b + 16 + (x % 9), r, L); veil(p, 0, b, M.haze, 0.3, 0.35); reflect(p, b + 1, 50, M.water[1], 0.5, seed + 4, 1.2); ripples(p, b + 4, 90, M, seed + 24, 14); out.push({ c: p, depth: 0.42, y: top }); }
  { const top = -30, p = px(W, 330), b = WL.fore - top, L = mixR(M.leaf, M.water[0], 0.5), n = noise1(seed + 9, 20), n2 = noise1(seed + 10, 80); // the drowned bed: a dark floor that closes the picture
    for (let x = 0; x < W; x++) { const y = R(b + 6 - 15 * n(x / 64) - 4 * n2(x / 16)); p.rect(x, y, 1, 330 - y, L[1]); p.rect(x, y, 1, 2, L[3]); p.rect(x, y + 2, 1, 3, L[2]); p.rect(x, y + 5, 1, Math.max(0, 4 + 7 * n2(x / 16 + 30)), L[2]); }
    for (let i = 0; i < 34; i++) { const x = hash(i, seed, 1) * W; if (Math.sin(x * 0.0147) < -0.1) continue; wrap(p, x, 30, () => tuft(p, x, b + 8 - 15 * n(x / 64), 5, 12 + 13 * hash(i, 2), L, i, 0.5)); }
    for (const [x, y, n0] of [[150, 96, 5], [560, 128, 4], [930, 88, 6]]) for (let i = 0; i < n0; i++) pipe(p, x + i * 25, b + y - 60 + 26 * hash(i, x) + i * i * 2, 330, 20 + (i % 2) * 6, mixR(L, L[1], 0.62), { mouth: 0.6, lean: 0.05 * (i - 2) });
    veil(p, b + 26, 330, late ? '#1b1450' : P.abyss, 0, 0.8); veil(p, 0, b + 12, M.haze, 0.3, 0.26); veil(p, b + 12, b + 60, M.haze, 0.26, 0); out.push({ c: p, depth: 0.62, y: top }); }
  return out;
}
/** Reed islet: a lens with a ragged grassy top. */
function mound(p, x, y, w, h, Y, L, seed) { wrap(p, x, w / 2 + 10, () => { for (let i = -w / 2; i < w / 2; i++) { const u = i / (w / 2), e = R(h * Math.pow(1 - u * u, 0.6) * (0.72 + 0.28 * hash(R(i / 4), seed))); if (e < 1) continue; p.rect(x + i, y - e, 1, e, Y[1]); p.rect(x + i, y - e, 1, Math.max(1, e * 0.55), L[2]); p.rect(x + i, y - e, 1, Math.max(1, e * 0.2), u > -0.3 ? L[4] : L[3]); } }); }
function ripples(p, b, len, M, seed, n) { const G = rng(seed); for (let i = 0; i < n; i++) { const y = b + R(G() * G() * len), x = G() * W, l = 14 + G() * (30 + (y - b)), c = M.water[G() < 0.55 ? 5 : 4]; wrap(p, x, l, () => { p.rect(x, y, l, 1, c); if (l > 30) p.rect(x + l * 0.3, y + 2, l * 0.4, 1, c); }); } }
// ---------------------------------------------------------------- the island: a raft of bundled pipes hanging in the water
const SETS = [[14, 20, 14], [27, 21], [11, 15, 22], [19, 11, 18], [32, 16], [12, 10, 26], [48]];
function ground(p, o) {
  const { x0, w, top, h, bottom, P, stage: st, seed } = o, M = mats(P, st), L = M.leaf, dk = (r, u) => mixR(r, P.ink, u), soft = (r, u) => r.map((c, i) => mix(mix(c, r[2], i > 2 ? 0.42 : 0.2), P.ink, u)), Bs = [soft(M.brass, 0.3), soft(M.reed, 0.42), soft(M.verd, 0.34), soft(M.bam, 0.38)], Ds = Bs.map(r => mixR(r, mix(P.ink, P.abyss, 0.5), 0.3)), zone = X => n(X / 210) * 0.8 + n(X / 90 + 50) * 0.2, n = noise1(seed + 31, 4096), s1 = 48, G = [M.petal[3], M.glow];
  for (let x = 0; x < w; x++) { const X = x0 + x, a = h(X) + top, b = bottom(X) + top - 22; p.rect(x, a, 1, b - a, mix(P.ink, P.abyss, 0.5)); }
  for (let k = Math.floor(x0 / s1) - 1; k * s1 < x0 + w + s1; k++) {
    const zz = zone(k * s1 + 24), set = SETS[Math.abs(n(k * 0.31 + 9)) > 0.42 ? 6 : Math.floor(hash(k, seed, 1) * 6)]; let X = k * s1;
    set.forEach((pw, i) => { const q = hash(k * 7 + i, seed, 2), xc = X + pw / 2, up = Math.min(h(X), h(X + pw - 1)), bt = R(bottom(xc) + (hash(k * 7 + i, seed, 3) - 0.6) * 26), mt = q < 0.12 ? (k + i) & 3 : zz < -0.25 ? 2 : zz < 0.08 ? 1 : zz < 0.4 ? 0 : 3, C = (n(X / 120 + 200) > 0.12 ? Ds : Bs)[mt], deep = hash(k * 7 + i, seed, 4);
      if (deep < 0.14 && pw < 16) { const m = R(h(xc) + 44 + deep * 200); tube(p, X - x0, m + top, pw, Math.max(0, bt - 20 - m), dk(C, 0.35)); p.rect(X - x0, m + top, pw, 1, C[3]); if (st && deep > 0.05) { p.rect(X - x0 + 2, m + top - 7, pw - 4, 7, G[0]); p.rect(X - x0 + 3, m + top - 4, pw - 6, 4, G[1]); } }
      else pipe(p, X - x0, up + top, bt + top, pw, C, { cut: 'none', foot: R(pw * 1.25), mouth: deep > 0.62 ? 0.3 + q * 0.28 : 0, glow: st === 2 && deep > 0.72 ? G : null, dark: P.ink, node: mt === 3 ? 46 : 0, bands: mt !== 3 && q > 0.6 ? [0.16 + q * 0.08] : [] }); X += pw; });
  }
  for (const wy of [30, 132]) for (let x = 0; x < w; x++) { const X = x0 + x; if ((wy > 99 && n(X / 160 + 77) < 0.05) || wy + 20 > bottom(X) || wy < h(X) + 18) continue; const sag = R(2 * Math.sin(X * 0.13)), c = (X + (wy >> 1)) & 7, y = wy + top + sag, S = Bs[1]; p.rect(x, y - 1, 1, 1, S[4]); p.rect(x, y, 1, 6, S[c < 4 ? 3 : 2]); p.rect(x, y + (c & 3) + 1, 1, 1, S[1]); p.rect(x, y + 6, 1, 2, P.ink); }
  for (let k = Math.floor((x0 - 90) / 380); k * 380 < x0 + w + 90; k++) { // a mouth cut across a whole rank
    const c = k * 380 + 90 + R(hash(k, seed, 20) * 200), x = c - x0, m = 26 + R(hash(k, seed, 21) * 10), y = top + 88, S = mixR(M.brass, P.ink, 0.14); if (bottom(c) < 122) continue;
    for (let j = 0; j < 50; j++) { const q = R(m * Math.sqrt(1 - (j / 50) ** 1.7)); p.rect(x - q - 2, y - j, q * 2 + 4, 1, P.ink); p.rect(x - q, y - j, q * 2, 1, S[2]); p.rect(x - q, y - j, q * 0.6, 1, S[1]); p.rect(x + q * 0.25, y - j, q * 0.5, 1, S[3]); p.rect(x + q - 3, y - j, 3, 1, S[4]); for (const v of [-0.5, 0, 0.5]) if (Math.abs(v) * m < q - 2) p.rect(x + v * m, y - j, 1, 1, S[v > 0 ? 2 : 0]); if (j === 6 || j === 7) p.rect(x - q, y - j, q * 2, 1, S[j === 7 ? 5 : 1]); }
    p.rect(x - m - 4, y, m * 2 + 8, 17, P.ink); if (st) { p.rect(x - m, y + 5, m * 2, 12, st === 2 ? M.petal[2] : M.petal[1]); p.rect(x - m + 5, y + 9, m * 2 - 10, 8, st === 2 ? M.petal[3] : M.petal[2]); if (st === 2) p.rect(x - m + 12, y + 13, m * 2 - 24, 4, M.glow); } p.rect(x - m - 4, y + 17, m * 2 + 8, 5, S[3]); p.rect(x - m - 4, y + 17, m * 2 + 8, 1, S[5]); p.rect(x - m - 4, y + 22, m * 2 + 8, 2, P.ink); }
  veil(p, top + 6, top + 210, P.abyss, 0.04, 0.72); p.outline(P.ink);
  for (let x = 0; x < w; x++) { // reed mat: the part that says "stand here"
    const X = x0 + x, y = R(h(X)) + top, d = hash(X >> 2, seed, 8), t = R(8 + 2.5 * n(X / 11) + (d > 0.62 ? (d - 0.5) * 20 * (1 - Math.abs((X & 3) - 1.5) * 0.3) : 0));
    p.g.clearRect(x, 0, 1, y); p.rect(x, y + 1, 1, t + 4, mix(P.ink, P.abyss, 0.4)); p.rect(x, y + 1, 1, t, L[2]); p.rect(x, y + t - 1, 1, 2, L[1]); p.rect(x, y + 1, 1, 3 + R(1.5 + 1.5 * n(X / 5)), L[3]); p.rect(x, y + 1, 1, 2, L[4]); p.rect(x, y, 1, 1, L[5]);
    if (hash(X, seed, 9) < 0.09) p.rect(x, y + 4, 1, 4, L[4]); else if (hash(X, seed, 9) > 0.93) p.rect(x, y + 3, 1, 5, L[1]);
    const rt = R(h(X + 1)) + top, lf = R(h(X - 1)) + top; if (rt - y > 3) { p.rect(x, y + 1, 1, rt - y + 3, L[4]); } if (lf - y > 3) p.rect(x, y + 1, 1, lf - y, L[1]);
    const g = hash(X, seed, 10); if (g < 0.1) p.rect(x, y - 1 - R(g * 28), 1, 1 + R(g * 28), g < 0.05 ? L[4] : L[3]);
  }
  if (st) for (let k = Math.floor(x0 / 26) - 1; k * 26 < x0 + w + 8; k++) { const q = hash(k, seed, 12); if (q > 0.24 + st * 0.2) continue; const X = k * 26 + R(q * 30), x = X - x0, y = R(h(X)) + top; p.rect(x - 1, y + 4, 3, 1, M.petal[4]); p.rect(x, y + 3, 1, 3, M.petal[4]); p.dot(x, y + 4, M.glow); }
}

// ---------------------------------------------------------------- things to stand on
const canvasOf = (w, h) => px(w, h);
/** Pipe lying on its side; top row is the lit walkable edge. */
function log(p, x, y, w, h, C, node = 0, cap = true) { for (let j = 0; j < h; j++) { const u = j / h; p.rect(x, y + j, w, 1, C[j === 0 ? 5 : u < 0.22 ? 4 : u < 0.45 ? 3 : u < 0.7 ? 2 : j === h - 1 ? 2 : 1]); } if (node) for (let i = R(node * 0.7); i < w - 6; i += node) { p.rect(x + i, y, 1, h, C[1]); p.rect(x + i + 1, y, 1, h - 1, C[4]); p.rect(x + i + 1, y, 1, 2, C[5]); p.rect(x + i - 1, y + 1, 1, h - 1, C[2]); } if (cap && h > 6) { p.rect(x + w - 3, y, 3, h, C[4]); p.rect(x + w - 2, y + 2, 2, h - 4, C[0]); p.rect(x, y, 2, h, C[1]); p.rect(x, y, 2, 1, C[4]); } }
function lash(p, x, y, h, C) { for (let i = 0; i < 6; i++) p.rect(x + i, y - 1, 1, h + 2, C[i === 5 ? 5 : i & 1 ? 4 : 2]); p.rect(x, y + h, 6, 1, C[1]); }
function drum(p, cx, y, rx, d, M) { const S = M.reed, V = M.verd; for (let j = 0; j < d; j++) { const q = R(rx * (0.94 - 0.2 * Math.sin((j / d) * PI * 0.8))); tube(p, R(cx - q), y + 3 + j, q * 2, 1, M.brass); } for (let i = -3; i < 4; i++) { p.line(cx + i * rx * 0.27, y + 4, cx + (i + 0.5) * rx * 0.24, y + d + 1, S[5]); p.line(cx + (i + 1) * rx * 0.26, y + 4, cx + (i + 0.5) * rx * 0.24, y + d + 1, S[2]); } p.oval(cx - 0.5, y + 3, rx, 3.4, V[1]); p.oval(cx - 0.5, y + 2, rx, 2.4, M.leaf[3]); p.rect(cx - rx * 0.86, y, rx * 1.72, 2, M.leaf[4]); p.rect(cx - rx * 0.86, y, rx * 1.72, 1, M.leaf[5]); p.rect(cx - rx * 0.4, y + 2, rx * 0.8, 1, M.leaf[4]); p.rect(cx + rx * 0.3, y + 3, rx * 0.4, 1, M.leaf[4]); }
function pleats(p, cx, y, w, h, C, n) { const q = h / n; for (let j = 0; j < h; j++) { const f = (j % q) / q, k = 1 - Math.abs(f * 2 - 1), ww = R(w * (0.72 + 0.28 * k)); p.rect(cx - ww / 2, y + j, ww, 1, C[f < 0.5 ? 3 : 1]); p.rect(cx + ww * 0.12, y + j, ww * 0.3, 1, C[f < 0.5 ? 5 : 2]); if (f < 0.15) p.rect(cx - ww / 2, y + j, ww, 1, C[0]); } }
function platform(w, o) {
  const p = canvasOf(w + 32, 96), M = mats(o.P, o.stage), st = o.stage, s = (o.seed | 0) + w, G = [M.petal[3], M.glow], k = o.kind;
  if (k === 'slab') { log(p, 16, 16, w, 24, M.brass, 0, false); p.rect(16, 38, w, 1, M.brass[3]); p.rect(16, 39, w, 1, M.brass[4]); for (const x of [16, 16 + w - 9]) { for (let j = 0; j < 24; j++) p.rect(x, 16 + j, 9, 1, M.verd[j === 0 ? 5 : j < 6 ? 4 : j < 12 ? 3 : j < 23 ? 2 : 4]); p.rect(x + 2, 19, 1, 18, M.verd[1]); p.rect(x + 6, 19, 1, 18, M.verd[5]); }
    const n = Math.max(2, Math.floor((w - 40) / 26)), d = (w - 18) / n; for (let i = 0; i < n; i++) { const x = R(25 + d * (i + 0.5)); p.oval(x, 28, 7, 4.4, M.brass[0]); p.oval(x + 0.5, 28.5, 5.6, 3, st === 2 ? G[0] : o.P.ink); if (st) p.oval(x + 1, 29, 3, 1.4, st === 2 ? G[1] : M.petal[2]); p.rect(x - 5, 33, 11, 1, M.brass[4]); if (i) { const b = R(25 + d * i); p.rect(b, 17, 2, 22, M.brass[1]); p.rect(b + 2, 17, 1, 22, M.brass[4]); } } }
  else if (k === 'bounce') { const c = 16 + w / 2; pleats(p, c, 32, 24, 24, M.reed, 3); drum(p, c, 16, w / 2, 14, M); p.poly([[c - 9, 55], [c + 9, 55], [c + 3, 70], [c - 1, 78], [c - 3, 68]], M.leaf[1]); p.poly([[c, 55], [c + 9, 55], [c + 3, 70]], M.leaf[3]); if (st) for (const f of [-1, 1]) p.poly([[c + f * 6, 60], [c + f * 20, 54], [c + f * 11, 64]], M.leaf[f > 0 ? 4 : 2]); }
  else if (k === 'perch') { const c = 16 + w / 2; pipe(p, c - 7, 20, 72, 14, M.brass, { foot: 22, mouth: 0.52, glow: st ? G : null, cut: 'none' }); tube(p, c - 10, 20, 20, 4, M.verd); p.rect(c - 13, 16, 26, 5, M.verd[2]); p.rect(c - 13, 16, 26, 1, M.verd[5]); p.rect(c - 12, 17, 24, 1, M.verd[4]); p.rect(c + 4, 18, 7, 2, M.verd[4]); p.rect(c - 13, 20, 26, 1, M.verd[0]); }
  else { const n = Math.max(3, R(w / 15)); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 2 - 1, pw = 7 + R(hash(i, s) * 4), x = 24 + (i + 0.5) / n * (w - 16) - pw / 2, l = 14 + 26 * (1 - u * u) * (0.55 + 0.45 * hash(i, s, 2)); pipe(p, x, 32, 34 + l, pw, i % 3 ? M.brass : M.verd, { foot: 9, cut: 'none', mouth: l > 24 ? 0.55 : 0, glow: st === 2 ? G : null }); }
    log(p, 22, 27, w - 12, 9, M.reed, 17); log(p, 16, 16, w, 12, M.bam, 29); for (const f of [0.17, 0.8]) lash(p, R(16 + w * f), 17, 18, M.reed); for (let x = 18; x < 14 + w; x++) if (hash(x >> 2, s, 3) < 0.45) p.rect(x, 17, 1, 2 + hash(x, s, 4) * 4, M.leaf[3]); p.rect(16, 16, w, 1, M.leaf[5]); if (st) for (let i = 0; i < 2 + st; i++) { const x = R(22 + hash(i, s, 7) * (w - 14)); p.rect(x - 1, 20, 4, 2, M.petal[4]); p.rect(x, 19, 2, 4, M.petal[4]); p.rect(x, 20, 2, 2, M.glow); } }
  return p.outline(o.P.ink);
}
function growth(stage, o) {
  const p = canvasOf(72, 176), M = mats(o.P, o.stage), L = M.leaf, T = M.petal, G = [T[3], M.glow];
  if (!stage) { p.oval(36, 162, 24, 5, M.reed[1]); p.oval(36, 162, 18, 3.4, o.P.ink); p.oval(38, 163, 11, 1.8, M.verd[2]); p.rect(38, 162, 9, 1, M.verd[4]); for (const [x, k, h] of [[14, -4, 7], [20, -3, 5], [50, 3, 8], [56, 5, 6], [30, -1, 4], [43, 1, 5]]) { p.line(x, 161, x + k, 161 - h, M.reed[k > 0 ? 4 : 2], 2); } p.outline(o.P.ink); return p.g.clearRect(0, 0, 72, 150), p; }
  const y = 160 - stage * 40, h = stage * 40; p.oval(36, 163, 23, 5, L[1]); p.oval(38, 161, 19, 3.4, L[3]); 
  if (stage > 1) { pipe(p, 9, 160 - h * 0.55, 162, 9, M.verd, { mouth: 0.4, lean: -0.05, bloom: T, gl: G, open: 0.5 }); pipe(p, 52, 160 - h * 0.42, 162, 10, M.bam, { node: 15, lean: 0.07, cut: 'slant' }); }
  pipe(p, 25, y + 14, 162, 22, stage === 2 ? M.brass : stage === 1 ? M.bam : M.brass, { cut: 'none', mouth: stage > 1 ? 0.42 : 0, glow: G, bands: stage === 3 ? [0.18, 0.72] : stage === 2 ? [0.2] : [], node: stage === 1 ? 12 : 0 });
  for (let j = 0; j < 9; j++) tube(p, 25 - (9 - j), y + 5 + j, 22 + (9 - j) * 2, 1, M.verd); drum(p, 36, y, 23, 5, M); p.rect(16, y, 40, 1, L[5]);
  for (const [x, k, l] of [[24, -1, 11], [48, 1, 13]]) { const by = 158 - h * 0.12; p.poly([[x, by], [x + k * l, by - 7], [x + k * l * 0.5, by + 3]], L[k > 0 ? 4 : 2]); }
  return p.outline(o.P.ink);
}
function tower(o) {
  const p = canvasOf(56, 240), M = mats(o.P, o.stage), st = o.stage, C = M.brass, V = M.verd, G = st ? [M.petal[3], M.glow] : null; tube(p, 8, 16, 40, 224, C);
  p.rect(38, 24, 2, 210, C[4]); for (const y of [30, 92, 178, 226]) { tube(p, 8, y, 40, 8, V); p.rect(8, y, 40, 1, V[5]); p.rect(8, y + 7, 40, 1, V[0]); p.rect(8, y + 8, 40, 1, C[0]); for (let i = 13; i < 46; i += 8) { p.rect(i, y + 3, 2, 2, V[5]); p.rect(i, y + 5, 2, 1, V[1]); } }
  for (let j = 0; j < 34; j++) { const q = R(14 * Math.sqrt(1 - (j / 34) ** 2)); p.rect(28 - q, 146 - j, q * 2, 1, C[3]); p.rect(28 - q, 146 - j, q * 0.7, 1, C[1]); p.rect(28 + q - 2, 146 - j, 2, 1, C[5]); } p.rect(13, 147, 30, 12, o.P.ink); if (G) { p.rect(15, 151, 26, 8, G[0]); p.rect(19, 154, 18, 5, G[1]); } p.rect(12, 159, 32, 2, C[5]); p.rect(12, 161, 32, 2, C[1]);
  for (let i = 0; i < 5; i++) { const y = 48 + i * 8; p.rect(18 + (i & 1) * 9, y, 6, 3, C[0]); p.rect(18 + (i & 1) * 9, y + 3, 6, 1, C[5]); } for (let i = 0; i < 26; i++) { const x = 9 + R(hash(i, 3) * 37), y = 234 - R(hash(i, 4) ** 2 * 44); p.rect(x, y, 3, 2, M.leaf[2]); p.rect(x + 1, y - 1, 3, 1, M.leaf[4]); }
  p.oval(27.5, 15, 19.5, 6, C[4]); p.oval(27.5, 15, 17, 4.4, o.P.ink); p.oval(25, 16.5, 12, 2.4, st ? M.petal[1] : C[1]); if (st === 2) p.oval(27, 17, 7, 1.4, M.glow); p.rect(8, 15, 1, 225, C[4]); p.outline(o.P.ink); return p;
}
function hook(o) { const p = canvasOf(40, 40), M = mats(o.P, o.stage), pts = []; for (let i = 0; i <= 16; i++) { const a = PI * 1.05 - (i / 16) * PI * 1.25; pts.push([20 + Math.cos(a) * 11, 14 - Math.sin(a) * 10]); } p.curve([[9, 38], [8, 26], ...pts], M.reed[1], 5); p.curve([[9, 38], [8, 26], ...pts], M.reed[3], 3); p.curve(pts.slice(6).map(q => [q[0], q[1] - 1]), M.reed[5], 1); p.rect(6, 25, 6, 3, M.verd[3]); p.rect(9, 25, 3, 1, M.verd[5]); p.line(30, 17, 21, 24, M.reed[2], 2); p.disc(20, 28, 5.2, M.brass[4]); p.disc(20, 28, 2.6, o.P.ink); p.erase(19, 27, 3, 3); p.rect(22, 24, 2, 2, M.brass[5]); if (o.stage) { p.poly([[8, 27], [0, 21], [3, 30]], M.leaf[3]); p.poly([[9, 32], [17, 33], [10, 36]], M.leaf[4]); } return p.outline(o.P.ink); }

// ---------------------------------------------------------------- the leaning temple
function eave(p, cx, y, w, h, C, seed) { // thatched roof with lifted corners
  for (let i = -w / 2; i <= w / 2; i++) { const u = Math.abs(i) / (w / 2), top = R(y - h * Math.pow(1 - u, 0.75) - (u > 0.72 ? ((u - 0.72) / 0.28) ** 2 * 10 : 0)), bt = R(y + 7 - (u > 0.6 ? ((u - 0.6) / 0.4) ** 2 * 15 : 0) + (hash(R(i / 3), seed) * 4)); const x = cx + i, r = i > -w * 0.08; p.rect(x, top, 1, bt - top, C[r ? 3 : 2]); if (hash(i, seed, 2) < 0.3) p.rect(x, top + 2 + hash(i, seed, 3) * h * 0.5, 1, 4 + h * 0.3, C[r ? 4 : 1]); if (hash(i, seed, 4) < 0.2) p.rect(x, bt - 6, 1, 6, C[r ? 2 : 1]); p.rect(x, top, 1, r ? 3 : 2, C[r ? 5 : 4]); p.rect(x, bt - 2, 1, 2, C[1]); p.rect(x, bt, 1, 4, C[0]); }
}
/** A trumpet flower seen three-quarter on, bell pointing along angle a. */
function horn(p, x0, y0, x1, y1, r, a, K, T, M, ink) {
  const dx = Math.cos(a), dy = -Math.sin(a), nx = -dy, ny = dx, s = nx * 0.6 - ny * 0.7 > 0 ? 1 : -1, L = Math.hypot(x1 - x0, y1 - y0), at = (t, k) => [x0 + dx * t + nx * k, y0 + dy * t + ny * k], wd = t => { const u = t / L; return 3.5 + 4 * u + (r - 8) * Math.max(0, (u - 0.62) / 0.38) ** 2.2; };
  const strip = (a0, a1, c, t0 = 0, t1 = L) => { const A = [], B = []; for (let i = 0; i <= 12; i++) { const t = lerp(t0, t1, i / 12); A.push(at(t, wd(t) * a0)); B.unshift(at(t, wd(t) * a1)); } p.poly(A.concat(B), c); };
  strip(-1.25, 1.25, ink); for (const [C, t0, t1] of [[K, 0, L * 0.66], [T, L * 0.66, L]]) { strip(-1, 1, C[2], t0, t1); strip(-s, -s * 0.45, C[1], t0, t1); strip(s * 0.1, s * 0.82, C[3], t0, t1); strip(s * 0.38, s * 0.62, C[5], t0, t1); } strip(-1.15, 1.15, K[4], L * 0.63, L * 0.67);
  const ring = (k, c, o = 0) => { const q = []; for (let i = 0; i < 28; i++) { const b = (i / 28) * PI * 2; const [x, y] = at(L + o + Math.sin(b) * r * k * 0.62, Math.cos(b) * r * k); q.push([x, y]); } p.poly(q, c); };
  for (const pass of [0, 1, 2]) for (let i = 0; i < 8; i++) { const b = (i / 8) * PI * 2 + 0.39, [x, y] = at(L + Math.sin(b) * r * 0.66, Math.cos(b) * r * 1.02), lit = x - x1 - (y - y1) > 0; if (pass === 0) p.disc(x, y, r * 0.36 + 1, ink); else if (pass === 1) p.disc(x, y, r * 0.36, T[lit ? 4 : 3]); else p.disc(x + 1, y - 1, r * 0.16, T[lit ? 5 : 4]); }
  ring(1.02, T[4]); ring(0.86, T[3], -0.5); ring(0.68, T[2], -1); ring(0.5, T[0], -1); ring(0.3, M.sky[4], -1); ring(0.16, M.glow, -1);
}
function landmark(state, o) {
  const M = mats(o.P, state), ink = o.P.ink, u = px(420, 340), C = M.brass, V = M.verd, Y = M.reed, T = M.petal, G = state ? [T[3], M.glow] : null, cx = 210, B = 304, rise = state === 2 ? 14 : 0;
  if (state === 2) for (const back of [1, 0]) for (let i = 0; i < 13; i++) { if ((i % 2) !== back) continue; const a = PI * (1.06 - (i / 12) * 1.12), l = back ? 138 : 112, r = back ? 20 : 17, ex = cx + Math.cos(a) * l * 1.08, ey = 172 - Math.sin(a) * l, sx = cx + Math.cos(a) * 40, sy = 172 - Math.sin(a) * 40, K = i % 4 === 1 ? V : C; // a peacock of trumpets
    horn(u, sx, sy, ex, ey, r, a, K, K === V ? M.iris : T, M, ink); }
  const q = px(420, 340), flat = (x0, n, w, f, b, K, m = 0.2) => { for (let i = 0; i < n; i++) pipe(q, x0 + i * w, f(i), b, w, typeof K === 'function' ? K(i) : K, { mouth: m, glow: G, dark: ink, bloom: null }); };
  // crown rank
  const cr = [40, 62, 88, 62, 40]; for (const i of [0, 4, 1, 3, 2]) { const w = [15, 17, 23, 17, 15][i], x = cx + [-44, -25, 0, 25, 44][i]; pipe(q, x - w / 2, 118 - rise - cr[i] + (state === 2 ? 30 : state ? 12 : 0), 124 - rise, w, i === 1 || i === 3 ? V : C, { mouth: 0.34, glow: G, dark: ink, bands: [0.72], bloom: state ? (i === 1 || i === 3 ? M.iris : T) : null, open: [0, 0.25, 0.8][state], gl: G }); }
  // second storey, wind-chest behind the rose
  q.rect(cx - 62, 124 - rise, 124, 84, V[0]); flat(cx - 62, 3, 14, i => 128 - rise + i * 5, 206, i => i === 1 ? V : C); flat(cx + 20, 3, 14, i => 138 - rise - i * 5, 206, i => i === 1 ? V : C); q.rect(cx - 21, 128 - rise, 42, 80, V[1]); q.rect(cx + 14, 128 - rise, 7, 80, V[3]); q.rect(cx - 21, 128 - rise, 3, 80, V[0]);
  const ry = 160 - rise; q.disc(cx, ry, 21, ink); q.disc(cx, ry, 19.5, C[4]); q.disc(cx - 1, ry + 1, 17.5, C[2]); q.disc(cx, ry, 15, state === 2 ? M.sky[4] : state ? T[2] : ink); for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2 + 0.2; if (state === 2) { q.limb(cx + Math.cos(a) * 9, ry + Math.sin(a) * 9, 1.6, cx + Math.cos(a) * 13, ry + Math.sin(a) * 13, 2.8, i & 1 ? T[3] : M.glow); } else q.line(cx, ry, cx + Math.cos(a) * 15, ry + Math.sin(a) * 15, C[state ? 4 : 2]); } q.disc(cx, ry, state === 2 ? 6 : 4, state === 2 ? ink : C[4]); q.disc(cx + 1, ry - 1, 2, state === 2 ? '#ffffff' : C[5]); for (let i = 0; i < 3; i++) tube(q, cx - 15 + i * 11, 186 - rise, 8, 20 + rise, C);
  const shade = (x, y, w, h, a) => { q.g.globalCompositeOperation = 'source-atop'; q.g.globalAlpha = a; q.rect(x, y, w, h, '#2a1656'); q.g.globalAlpha = 1; q.g.globalCompositeOperation = 'source-over'; }; shade(cx - 70, 128 - rise, 38, 90, 0.34); shade(cx - 70, 124 - rise, 140, 13, 0.5); shade(cx - 70, 137 - rise, 140, 4, 0.25);
  eave(q, cx, 124 - rise, 164, 17, Y, 3);
  // ground storey: two round towers, flats stepping inward to a door that is a mouth
  q.rect(cx - 96, 206, 192, B - 206, V[0]); flat(cx - 98, 3, 15, i => 212, B, C, 0.3); flat(cx + 53, 3, 15, i => 212, B, C, 0.3); flat(cx - 53, 3, 9, i => 212, B, V, 0.42); flat(cx + 26, 3, 9, i => 212, B, V, 0.42); for (const x of [cx - 100, cx + 51]) { tube(q, x, 250, 49, 6, V); q.rect(x, 250, 49, 1, V[5]); q.rect(x, 256, 49, 2, V[0]); tube(q, x - 1, B - 8, 51, 8, Y); q.rect(x - 1, B - 8, 51, 1, Y[5]); }
  q.rect(cx - 25, 238, 50, B - 238, C[2]); q.disc(cx, 240, 24.5, C[3]); q.disc(cx + 1, 239, 23.5, C[4]); q.disc(cx, 241, 20, ink); q.rect(cx - 20, 241, 41, B - 241, ink); q.rect(cx + 21, 241, 3, B - 241, C[4]); if (state) { q.disc(cx, 262, 15, T[1]); q.rect(cx - 15, 262, 31, B - 262, T[1]); q.disc(cx, 274, 11, T[3]); q.rect(cx - 11, 274, 23, B - 274, T[3]); q.disc(cx, 286, 7, M.glow); q.rect(cx - 7, 286, 15, B - 286, M.glow); } else { q.disc(cx, 280, 10, V[1]); q.rect(cx - 10, 280, 21, 24, V[1]); } for (let i = -3; i <= 3; i++) { const l = 15 - Math.abs(i) * 3; q.rect(cx + i * 6 - 2, 222 + Math.abs(i) * 2, 4, l, C[1]); q.rect(cx + i * 6, 222 + Math.abs(i) * 2, 2, l, C[5]); }
  shade(cx - 104, 206, 76, 100, 0.32); shade(cx - 104, 206, 78, 17, 0.45); shade(cx + 27, 206, 78, 17, 0.5); shade(cx + 27, 223, 78, 5, 0.25);
  eave(q, cx, 210, 238, 20, Y, 9); for (const s of [-1, 1]) for (const [d, y, l] of [[106, 212, 17], [97, 216, 11], [70, 126 - rise, 13]]) { const x = cx + s * d; q.rect(x, y - 8, 1, 8, ink); tube(q, x - 2, y, 5, l, s > 0 ? C : V); if (state) q.rect(x - 1, y + l - 2, 3, 2, M.glow); }
  if (state) for (let i = 0; i < 16; i++) { const x = cx - 104 + hash(i, 5) * 208, l = 8 + hash(i, 6) * (state === 2 ? 40 : 26); for (let j = 0; j < l; j++) q.rect(x + Math.sin(j * 0.4 + i) * 1.4, 214 + j, 1, 1, M.leaf[j & 3 ? 2 : 4]); if (i % 3 === 0) q.rect(x - 1, 214 + l, 3, 3, T[4]); }
  q.outline(ink); u.draw(q, 0, 0);
  // lean the whole thing, row by row, then stand it in its mound
  const p = canvasOf(360, 340), lean = [0.17, 0.1, 0][state]; for (let y = 0; y < B; y++) p.g.drawImage(u.c, 0, y, 420, 1, R(-30 - (B - y) * lean + lean * 90), y, 420, 1);
  for (let j = 0; j < 5; j++) { const w = 214 + j * 13, y = B - 3 + j * 6, x = 180 - w / 2 + (state === 2 ? 0 : 6); p.rect(x - 1, y, w + 2, 7, ink); p.rect(x, y, w, 5, Y[2]); p.rect(x, y, w, 1, Y[5]); p.rect(x + w * 0.45, y + 1, w * 0.55, 2, Y[3]); p.rect(x, y + 1, w * 0.25, 4, Y[1]); for (let i = 0; i < 9; i++) { const kx = 180 - 36 + i * 8 - j * 2 + (i - 4) * j * 0.6; p.rect(kx, y, 7, 5, i % 2 ? ink : '#fff3d6'); p.rect(kx, y, 7, 1, i % 2 ? Y[1] : '#ffffff'); if (!(i % 2)) p.rect(kx, y + 3, 7, 2, Y[4]); } }
  for (let i = 0; i < 30; i++) { const s = i & 1 ? 1 : -1, x = 180 + s * (62 + hash(i, 8) * 100), k = [M.leaf[1], M.leaf[2], M.leaf[2], M.leaf[3], M.leaf[4], M.leaf[5]]; if (i < 8) p.oval(x, 322, 16, 7 + hash(i, 1) * 5, M.leaf[1]); else tuft(p, x, 324, 6, 11 + hash(i, 9) * 17, k, i, 0.45); } p.g.clearRect(0, 324, 360, 16); for (let x = 20; x < 340; x++) { const y = 320 + R(hash(x >> 2, 3) * 3); p.rect(x, y, 1, 324 - y, M.leaf[1]); } return p;
}

// ---------------------------------------------------------------- props
function props(o) {
  const M = mats(o.P, o.stage), st = o.stage, hz = r => mixR(r, M.haze, 0.2), C = hz(M.brass), V = hz(M.verd), B = hz(M.bam), Y = hz(M.reed), L = hz(M.leaf), T = hz(M.petal), I = hz(M.iris), G = st ? [T[3], M.glow] : null, ink = mix(o.P.ink, M.haze, 0.2), out = [], bl = (f = 1) => st >= f ? T : null, op = [0.2, 0.5, 1][st];
  const add = (w, h, fn, e) => { const p = canvasOf(w, h); fn(p); if (!e.dark) p.outline(ink); out.push({ c: p, ax: w >> 1, ay: h - 3, weight: 1, layer: 'back', sway: 0, ...e }); }, base = (p, w, h) => { for (let i = 0; i < 5; i++) tuft(p, w * (0.18 + i * 0.16), h - 2, 5, 9 + hash(i, w) * 8, L, i + w, 0.5); };
  add(74, 150, p => { pipe(p, 44, 74, 148, 14, V, { mouth: 0.3, glow: G }); pipe(p, 14, 58, 148, 16, C, { mouth: 0.3, glow: G, bloom: bl(2), open: 0.6, gl: G }); pipe(p, 27, 30 + (st === 2 ? 6 : 0), 148, 20, C, { mouth: 0.24, glow: G, bands: [0.66], bloom: bl(), open: op * 0.8, gl: G }); tube(p, 10, 128, 52, 6, Y); p.rect(10, 128, 52, 1, Y[5]); base(p, 74, 150); }, { weight: 1.2 });
  add(66, 168, p => { pipe(p, 20, 60, 166, 11, B, { node: 24, lean: -0.05, cut: 'slant' }); pipe(p, 28, 22, 166, 15, B, { node: 32, cut: 'slant', lean: 0.03 }); pipe(p, 41, 96, 166, 10, B, { node: 20, cut: 'slant', lean: 0.12 }); for (const [x, y, f] of [[33, 60, 1], [31, 92, -1], [40, 116, 1]]) { p.poly([[x, y], [x + f * 20, y - 7], [x + f * 13, y + 2]], L[f > 0 ? 4 : 2]); p.poly([[x, y + 2], [x + f * 16, y + 7], [x + f * 8, y + 5]], L[f > 0 ? 3 : 1]); } base(p, 66, 168); }, { weight: 1, sway: 0.15 });
  add(48, 70, p => { cattail(p, 20, 68, 46, L, Y, -5); cattail(p, 26, 68, 54, L, Y, 4); cattail(p, 31, 68, 34, L, Y, 9); tuft(p, 24, 68, 11, 30, L, 3, 0.5); }, { weight: 2, sway: 0.7 });
  add(60, 46, p => { pipe(p, 26, 22, 44, 8, B, { cut: 'none' }); drum(p, 30, 8, 24, 12, M); base(p, 60, 46); }, { weight: 1.3, sway: 0.1 });
  add(74, 86, p => { pipe(p, 42, 26, 62, 12, C, { cut: 'flat', bloom: bl(), open: op, gl: G, lean: 0.08 }); pleats(p, 32, 48, 48, 30, Y, 4); p.rect(6, 42, 52, 7, V[3]); p.rect(6, 42, 52, 1, V[5]); p.rect(6, 43, 18, 6, V[1]); p.rect(4, 78, 56, 6, V[2]); p.rect(4, 78, 56, 1, V[4]); p.line(8, 42, 1, 30, Y[3], 3); base(p, 74, 86); }, { weight: 0.8 });
  add(112, 48, p => { log(p, 6, 17, 92, 24, C, 0, false); for (const x of [18, 70]) { p.rect(x, 16, 6, 26, V[2]); p.rect(x, 16, 6, 3, V[5]); p.rect(x, 20, 6, 7, V[3]); } p.oval(98, 28.5, 6, 12, C[4]); p.oval(98.5, 28.5, 4, 9.6, G ? T[1] : o.P.ink); if (G) p.oval(98, 31, 2.4, 6, M.glow); p.oval(44, 28, 10, 5, C[0]); if (G) p.oval(45, 29, 7, 3, T[3]); for (let x = 8; x < 92; x++) if (hash(x >> 3, 6) < 0.6) { p.rect(x, 15, 1, 4 + hash(x >> 1, 7) * 7, L[2]); p.rect(x, 14, 1, 2, L[4]); } base(p, 104, 48); }, { weight: 0.7 });
  add(34, 84, p => { pipe(p, 10, 20, 82, 4, Y, { cut: 'none', bend: 5 }); p.line(14, 18, 24, 16, Y[4], 2); p.rect(24, 17, 1, 6, Y[3]); p.oval(24, 31, 7, 8, Y[2]); p.oval(25, 31, 5, 6.4, st ? M.glow : Y[3]); for (const x of [20, 24, 28]) p.rect(x, 24, 1, 15, Y[1]); p.rect(19, 23, 11, 2, C[4]); p.rect(20, 39, 9, 2, C[2]); base(p, 34, 84); }, { weight: 1, sway: 0.25, light: { x: 24, y: 31, r: st ? 34 : 14, colour: M.glow } });
  add(52, 74, p => { pipe(p, 21, 42, 72, 7, V, { bloom: I, open: 0.5 + op * 0.5, gl: G, bend: 4 }); p.poly([[24, 62], [6, 50], [14, 64]], L[2]); p.poly([[26, 66], [47, 55], [36, 68]], L[4]); base(p, 52, 74); }, { weight: 1.4, sway: 0.4, light: { x: 28, y: 32, r: 10 + st * 9, colour: T[4] } });
  add(30, 22, p => tuft(p, 15, 20, 9, 16, M.leaf, 8, 0.6), { weight: 3, sway: 0.6, layer: 'front', dark: 1 });
  add(116, 96, p => { pipe(p, 8, 28, 94, 13, C, { mouth: 0.3, glow: G }); pipe(p, 92, 40, 94, 14, V, { mouth: 0.36, glow: G, bloom: st > 1 ? I : null, open: 0.7, gl: G }); bridge(p, 14, 44, 100, 52, 14, Y, 11); base(p, 60, 96); }, { weight: 0.6 });
  add(56, 22, p => { p.oval(28, 16, 24, 6, V[1]); p.oval(31, 13, 19, 6, V[2]); p.oval(35, 11, 13, 4, V[3]); p.oval(38, 9, 7, 2, V[4]); for (let x = 10; x < 46; x++) if (hash(x >> 2, 9) < 0.6) p.rect(x, 7 + Math.abs(x - 32) * 0.22, 1, 4, L[3]); }, { weight: 1.6 });
  { const D = ['#120a26', '#160d2c', '#1b1034', '#22143c', '#33204c', '#4a2f58'].map(c => mix(c, o.P.ink, 0.4)); add(92, 104, p => { cattail(p, 30, 102, 66, D, D, -12); cattail(p, 44, 102, 80, D, D, 6); cattail(p, 58, 102, 54, D, D, 18); tuft(p, 45, 102, 20, 52, D, 5, 0.6); }, { weight: 0.7, sway: 0.5, layer: 'front', dark: 1 }); add(70, 78, p => { pipe(p, 22, 22, 76, 14, D, { node: 22, cut: 'slant', lean: -0.05 }); pipe(p, 38, 44, 76, 11, D, { node: 16, cut: 'slant', lean: 0.1 }); tuft(p, 34, 76, 14, 26, D, 4, 0.6); }, { weight: 0.4, layer: 'front', dark: 1 }); }
  return out;
}

// ---------------------------------------------------------------- inhabitants
function folk(o) {
  const M = mats(o.P, o.stage), st = o.stage, ink = o.P.ink, C = M.brass, V = M.verd, Y = M.reed, T = M.petal, fin = p => p.outline(ink), eye = (p, x, y) => { p.rect(x, y, 2, 2, st === 2 ? M.glow : '#ffffff'); p.rect(x + 1, y, 1, 2, ink); };
  const bellows = (p, x, y, w, h, n) => { p.oval(x, y, w / 2, h / 2, Y[2]); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 2 - 1, q = R(h / 2 * Math.sqrt(1 - u * u * 0.8)); p.rect(x + u * w / 2 - 1, y - q, 1, q * 2, Y[1]); p.rect(x + u * w / 2, y - q, Math.max(1, w / n - 1.5), q, Y[4]); p.rect(x + u * w / 2, y - q, Math.max(1, w / n - 1.5), 2, Y[5]); p.rect(x + u * w / 2, y, Math.max(1, w / n - 1.5), q, Y[i % 2 ? 3 : 2]); } };
  const heron = i => { const p = canvasOf(50, 60), a = [0, 2, 0, -2][i], b = [0, -1, 1, -1][i], w = 22 + [0, 3, 5, 2][i]; p.curve([[22, 38], [22 + a, 47], [20 + a * 2, 57]], C[2], 2); p.rect(20 + a * 2, 57, 5, 1, C[3]); p.curve([[27, 38], [27 - a, 47], [27 - a * 2, 57]], C[4], 2); p.rect(27 - a * 2, 57, 5, 1, C[5]); p.poly([[14, 28 + b], [2, 36 + b], [13, 37 + b]], V[2]); p.poly([[14, 27 + b], [1, 32 + b], [13, 33 + b]], V[4]); bellows(p, 24, 32 + b, w, 17, 6); p.curve([[33, 27 + b], [37, 21 + b], [33, 15 + b], [35, 9 + b]], V[2], 4); p.curve([[34, 26 + b], [38, 20 + b], [34, 15 + b], [36, 9 + b]], V[4], 2); p.oval(36, 8 + b, 4, 3.4, V[3]); p.rect(34, 5 + b, 5, 1, V[5]); p.poly([[39, 6 + b], [49, 9 + b], [39, 10 + b]], C[4]); p.rect(40, 7 + b, 5, 1, C[5]); p.line(33, 6 + b, 26, 3 + b, T[3], 2); eye(p, 37, 7 + b); return fin(p); };
  const fly = i => { const p = canvasOf(64, 52), k = [-1, -0.35, 0.75, 0.2][i]; p.poly([[30, 25], [14, 25 + k * 18], [4, 26 + k * 22], [20, 30]], V[1]); p.line(21, 27, 4, 30, C[3], 2); bellows(p, 28, 27, 20 - k * 4, 13, 5); p.curve([[37, 25], [43, 21], [46, 23], [50, 19]], V[3], 3); p.oval(51, 18, 3.4, 3, V[3]); p.poly([[54, 17], [63, 19], [54, 20]], C[4]); p.line(49, 16, 43, 13, T[3], 2); eye(p, 52, 17); p.poly([[36, 25], [26, 25 + k * 20], [12, 27 + k * 24], [22, 29]], V[3]); p.poly([[34, 25], [25, 25 + k * 17], [14, 26 + k * 21], [27, 27]], V[4]); return fin(p); };
  const frog = i => { const p = canvasOf(30, 26), u = [0, 2, 5, 3][i], c = M.leaf; p.oval(7, 20, 5, 4, c[1]); p.oval(22, 20, 5, 4, c[2]); p.oval(14, 16, 9, 7, c[2]); p.oval(16, 14, 7, 5, c[3]); p.oval(17, 12, 5, 2.4, c[4]); if (u) { p.oval(20, 18, 2 + u, 1.5 + u, T[3]); p.oval(21 + u * 0.2, 17 - u * 0.2, 1 + u * 0.55, 0.6 + u * 0.5, T[5]); } else p.rect(16, 17, 8, 1, c[1]); p.oval(12, 7, 2.6, 2.6, c[3]); p.oval(19, 7, 2.6, 2.6, c[4]); eye(p, 12, 6); eye(p, 19, 6); p.rect(4, 23, 7, 1, c[4]); p.rect(19, 23, 7, 1, c[4]); return fin(p); };
  const dfly = i => { const p = canvasOf(30, 20), a = i ? 5 : -5; p.poly([[14, 9], [8, 9 + a], [3, 8 + a * 1.4], [11, 11]], V[4]); p.poly([[17, 9], [14, 9 + a], [10, 7 + a * 1.4], [15, 11]], V[5]); p.line(2, 12, 18, 10, T[3], 2); p.rect(5, 11, 2, 2, T[5]); p.rect(10, 11, 2, 2, T[5]); p.disc(20, 10, 2.6, C[4]); eye(p, 21, 9); return fin(p); };
  const fish = i => { const p = canvasOf(32, 18), a = [0, 2, 0, -2][i]; p.poly([[9, 9], [1, 3 + a], [3, 9], [1, 15 + a]], T[2]); p.oval(17, 9, 9, 5, C[2]); p.oval(18, 7.5, 7, 3, C[4]); p.rect(12, 5, 1, 8, C[1]); p.rect(16, 4, 1, 10, C[1]); p.poly([[14, 5], [18, 0], [21, 5]], T[3]); p.rect(25, 9, 3, 2, ink); eye(p, 21, 6); return fin(p); };
  return [{ frames: [0, 1, 2, 3].map(heron), fps: 5, kind: 'walk', count: 2 + st, y: [-8, 0], depth: 0.92, react: 'look' }, { frames: [0, 1, 2, 3].map(fly), fps: 7, kind: 'fly', count: 2 + st * 2, y: [-210, -120], depth: 0.7, react: 'scatter' },
    { frames: [0, 1, 2, 3].map(frog), fps: 6, kind: 'hop', count: 3 + st, y: [-4, 0], depth: 1, react: 'dance' }, { frames: [0, 1].map(dfly), fps: 14, kind: 'fly', count: 3 + st * 2, y: [-120, -50], depth: 0.95, react: 'scatter' }, { frames: [0, 1, 2, 3].map(fish), fps: 8, kind: 'swim', count: 2 + st, y: [28, 46], depth: 0.8, react: 'look' }];
}

const BP = palette({ key: 0, mode: 0, bright: 0.5, energy: 0.5 });
export default {
  id: 'marsh', name: 'The Reed Organ',
  fit: f => clamp(0.12 + 0.46 * f.tonal + 0.2 * (1 - f.pulse) + 0.14 * f.lead + 0.12 * (1 - f.drum) + 0.1 * (1 - Math.abs(f.energy - 0.45) * 2) - 0.12 * Math.max(0, f.density - 0.6) + (f.meter === 3 ? 0.05 : 0)),
  palette, gravityWell: false, water: { y: 26, colour: mix(BP.sky[1], '#3a4a80', 0.4), glint: BP.sky[5] },
  weather: { kind: 'dust', density: 0.3, colour: BP.brass[5], wind: 6 }, sun: { ...SUN },
  sky, layers, ground, platform, growth, tower, landmark, props, hook, folk,
};
