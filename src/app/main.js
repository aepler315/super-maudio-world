// The application shell: title screen, opening songs, the loop, keys, recording.
import { Px, px, mix, hash, clamp, bayer, noise1 } from '../art/px.js';
import { Player, Transport, UserError, Cancelled, watchdog, decode, face, serpent, INK, CREAM, RED, BLUE, SAND } from './player.js';
import { drawBody } from '../world/refrain.js'; import pip from '../cast/pip.js'; import moss from '../cast/moss.js'; import wren from '../cast/wren.js';
import { Recorder, download, fileName } from './recorder.js';

/* global __WORKER__, __PAINTER__, __DIST__ */
const DIST = typeof __DIST__ !== 'undefined', blobURL = s => URL.createObjectURL(new Blob([s], { type: 'text/javascript' })), $ = s => document.querySelector(s), app = $('#app');
const calmQuery = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => calmQuery.matches;
const DEMOS = [{ id: 'starling-parade', title: 'Starling Parade' }, { id: 'last-light-on-the-estuary', title: 'Last Light on the Estuary' }, { id: 'seventeen-hinges', title: 'Seventeen Hinges' }];

/* ================================================================== title picture */
/** Rounded box, hard edged. r = [tl, tr, br, bl] */
function box(p, x, y, w, h, r, col = INK) { const [a, b, c, d] = r, ins = (k, n) => (k >= n || !n ? 0 : Math.round(n - Math.sqrt(Math.max(0, n * n - (n - k - 0.5) ** 2)))); for (let j = 0; j < h; j++) { const l = Math.max(ins(j, a), ins(h - 1 - j, d)), e = Math.max(ins(j, b), ins(h - 1 - j, c)); p.rect(x + l, y + j, w - l - e, 1, col); } }
const cut = (p, fn) => { p.g.globalCompositeOperation = 'destination-out'; fn(); p.g.globalCompositeOperation = 'source-over'; };
/** Chunky hand-built letterforms. w, h = body, s = stem. Drawn at (8, 12) so ears and tails have room. */
const SHAPES = {
  M(p, w, h, s) { p.poly([[0, h], [0, -9], [5, -7], [w / 2, h * 0.36], [w - 5, -7], [w, -9], [w, h], [w - s, h], [w - s, h * 0.42], [w / 2, h * 0.82], [s, h * 0.42], [s, h]], INK); },
  A(p, w, h, s) { p.poly([[0, h], [w * 0.27, 3], [w * 0.36, 0], [w * 0.64, 0], [w * 0.73, 3], [w, h], [w - s, h], [w - s - 2.5, h * 0.78], [s + 2.5, h * 0.78], [s, h]], INK); cut(p, () => { const m = w / 2; p.oval(m - 0.5, h * 0.42, 5, 6, INK).rect(m - 5.5, h * 0.42, 11, h * 0.17, INK); }); },
  U(p, w, h, s) { box(p, 0, 0, w, h, [3, 3, w * 0.42, w * 0.42]); cut(p, () => box(p, s, -2, w - 2 * s, h - s + 1, [0, 0, 7, 7])); },
  D(p, w, h, s) { box(p, 0, 0, w, h, [3, w * 0.5, w * 0.5, 3]); cut(p, () => box(p, s, s - 2, w - 2 * s + 1, h - 2 * s + 4, [0, 10, 10, 0])); },
  I(p, w, h, s) { const a = (w - s) / 2; p.rect(a, 0, s, h, INK); box(p, 0, 0, w, 11, [2, 2, 2, 2]); box(p, 0, h - 11, w, 11, [2, 2, 2, 2]); },
  O(p, w, h, s) { box(p, 0, 0, w, h, Array(4).fill(w * 0.46)); cut(p, () => box(p, s, s, w - 2 * s, h - 2 * s, Array(4).fill((w - 2 * s) * 0.44))); },
  S(p, w, h, s) { box(p, 0, 0, w, h, [7, 4, 7, 4]); cut(p, () => { const g = (h - 3 * s) / 2; p.rect(s, s, w, g, INK).rect(-1, h - s - g, w - s + 1, g, INK); }); },
  P(p, w, h, s) { box(p, 0, 0, w, Math.round(h * 0.68), [2, 8, 8, 0]); p.rect(0, 4, s, h - 4, INK); cut(p, () => p.rect(s, s - 1, w - 2 * s, h * 0.68 - 2 * s + 2, INK)); },
  E(p, w, h, s) { box(p, 0, 0, w, h, [2, 3, 3, 2]); cut(p, () => { const g = (h - 3 * s) / 2; p.rect(s, s, w, g, INK).rect(s, h - s - g, w, g, INK).rect(w - 3, s + g, 4, s, INK); }); },
  R(p, w, h, s) { SHAPES.P(p, w, h, s); p.poly([[w * 0.36, h * 0.6], [w * 0.8, h * 0.6], [w + 1, h], [w - s + 1, h]], INK); },
  W(p, w, h, s) { p.poly([[0, 0], [s, 0], [s + 1, h * 0.56], [w / 2, h * 0.2], [w - s - 1, h * 0.56], [w - s, 0], [w, 0], [w - 2, h], [w - 8, h], [w / 2, h * 0.62], [8, h], [2, h]], INK); },
  L(p, w, h, s) { box(p, 0, 0, s, h, [2, 2, 0, 2]); box(p, 0, h - s, w, s, [0, 2, 2, 2]); },
};
const GOLD = { light: '#fff6cf', main: '#ffc94d', dark: '#f0813a', side: '#a3283f', deep: '#5f1b45' }, MILK = { light: '#ffffff', main: '#fdeccb', dark: '#e6aa86', side: '#2a6684', deep: '#1d3a63' };
const HUES = ['#e8503a', '#f5a53c', '#f6e3b4', '#3fa796', '#2f62b5', '#c8437f'].map(m => ({ main: m, light: mix(m, '#fff4c8', 0.5), dark: mix(m, '#2a1656', 0.45) }));
/** One finished letter: extruded down-left, three-tone face with a rolling light line, lit from the upper right. */
function letter(ch, w, h, s, pal, deep, special) {
  const m = px(w + 30, h + 36); m.g.translate(14, 16); SHAPES[ch](m, w, h, s); m.g.setTransform(1, 0, 0, 1, 0, 0);
  const W = m.w, H = m.h, d = m.g.getImageData(0, 0, W, H).data, on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 0, p = px(W, H);
  const row = (fn) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) fn(x, y); };
  for (let k = deep; k > 0; k--) row((x, y) => p.dot(x - Math.ceil(k * 0.6), y + k, k > deep - 2 ? pal.deep : pal.side));
  row((x, y) => {
    const v = (y - 16) / h, line = 0.46 + Math.sin(x * 0.16 + ch.charCodeAt(0)) * 0.05, up = !on(x, y - 1) || !on(x, y - 2), right = !on(x + 1, y) || !on(x + 1, y - 1), down = !on(x, y + 1) || !on(x, y + 2), left = !on(x - 1, y);
    let c = v < line ? mix(pal.main, pal.light, 0.42) : v < line + 0.03 ? pal.light : v > 0.8 && bayer(x, y) < (v - 0.8) * 4 ? mix(pal.main, pal.dark, 0.55) : pal.main;
    if (special) { const cx = 14 + w / 2, cy = 16 + h / 2, a = (Math.atan2(y - cy, x - cx) / Math.PI / 2 + 1.36) % 1, seg = a * 24, hue = HUES[Math.floor(a * 6) % 6]; const rr = Math.hypot(x - cx, (y - cy) * w / h), mid = (w - s) / 2; c = seg % 1 < 0.14 ? hue.dark : rr > mid + 2 && y < cy + 8 ? hue.light : rr < mid - 3 ? hue.dark : hue.main; }
    if (down || left) c = special ? mix(c, '#2a1656', 0.35) : pal.dark; if (up || right) c = special ? mix(c, '#fffbe0', 0.55) : pal.light; p.dot(x, y, c);
  });
  return p;
}
const MAGENTA = '#d13b7c';
function dress(p, ch, w, h, s) { // small stories inside the big letters
  const X = 14, Y = 16;
  if (ch === 'M') { p.poly([[X + 3, Y - 4], [X + 4, Y + 5], [X + 10, Y + 5]], '#e8503a'); p.poly([[X + w - 3, Y - 4], [X + w - 4, Y + 5], [X + w - 10, Y + 5]], '#e8503a'); }
  if (ch === 'U') { const a = X + s, n = w - 2 * s, y = Y + 22; for (let x = 0; x < n; x++) { const t = y + Math.round(Math.sin(x * 0.55) * 1.2); for (let j = t; j < Y + h - s + 1; j++) if (p.g.getImageData(a + x, j, 1, 1).data[3] === 0) p.dot(a + x, j, j === t ? '#d9f6e2' : j < t + 4 ? '#4fb3a5' : '#26738a'); } const b = a + (n >> 1); p.poly([[b - 5, y - 3], [b + 6, y - 3], [b + 3, y + 1], [b - 3, y + 1]], INK).rect(b, y - 11, 1, 8, INK).poly([[b + 1, y - 11], [b + 6, y - 4], [b + 1, y - 4]], CREAM); }
  if (ch === 'I') { const y = Y + 13, a = X + (w - s) / 2 - 1; p.rect(a, y, s + 2, 5, MAGENTA).rect(a, y, s + 2, 1, '#ff86ac').rect(a, y + 4, s + 2, 1, '#8a1f5c'); for (let i = 0; i < 13; i++) { const yy = y + 4 + Math.round(Math.sin(i * 0.5) * 2 + i * 0.35); p.rect(a - 1 - i, yy - 1, 1, 6 - (i >> 2), INK).rect(a - 1 - i, yy, 1, 4 - (i >> 2), i % 5 === 4 ? '#8a1f5c' : MAGENTA); } }
  if (ch === 'O') { const x = X + w * 0.66, y = Y + 7; p.oval(x, y, 11, 9, INK).oval(x, y, 10, 8, HUES[0].main).oval(x + 1, y - 4, 7, 3, HUES[0].light).oval(x - 1, y + 6, 6, 1, HUES[0].dark); p.rect(x + 1, y - 5, 7, 7, INK).rect(x + 2, y - 4, 5, 5, '#fffbe6').rect(x + 4, y - 3, 3, 3, INK).rect(x - 7, y - 4, 5, 5, INK).rect(x - 6, y - 3, 3, 3, '#fffbe6').rect(x - 5, y - 2, 2, 2, INK); p.rect(x - 2, y + 4, 9, 1, INK).dot(x + 7, y + 3, INK).poly([[x - 9, y - 6], [x - 13, y - 14], [x - 5, y - 9]], '#f5a53c').poly([[x + 6, y - 8], [x + 9, y - 15], [x + 11, y - 6]], '#f5a53c'); }
  return p.outline(INK, true);
}
function makeLogo() {
  const out = [], word = (str, x, y, h, s, ws, pal, deep, gap, hop) => { [...str].forEach((ch, i) => { const w = ws[i], big = deep > 4; out.push({ p: dress(letter(ch, w, h, s, pal, deep, big && ch === 'O'), big ? ch : '', w, h, s), x: x - 14, y: y - 16 + hop[i] }); x += w + gap; }); return x - gap; };
  word('SUPER', 2, 0, 25, 7, [20, 21, 21, 19, 22], MILK, 3, 6, [3, 1, 0, 1, 3]);
  const end = word('MAUDIO', 0, 45, 54, 14, [54, 48, 44, 44, 24, 52], GOLD, 6, 7, [0, 2, -1, 1, 0, -2]);
  word('WORLD', end - 142, 113, 25, 7, [32, 23, 23, 19, 23], MILK, 3, 6, [0, 1, 3, 4, 3]);
  return { parts: out, w: end, h: 146 };
}
const SKY = ['#174f6c', '#1c5e76', '#246f80', '#32828a', '#4a9593', '#68a89b', '#89b9a1', '#abc9a5', '#cbd5a6', '#e6daa5', '#f6d69b', '#fbc98d', '#fab980'];
function cloud(p, x, y, s, seed, c) { // flat-bottomed cumulus, lit from the upper right
  const n = 5 + Math.floor(hash(seed, 1) * 3), blobs = Array.from({ length: n }, (_, i) => { const u = i / (n - 1), k = Math.sin(u * Math.PI); return [x + (u - 0.5) * 78 * s, y - k * 15 * s * (0.6 + hash(seed, i, 2) * 0.7), (8 + k * 12 * (0.7 + hash(seed, i, 3) * 0.5)) * s]; });
  const pass = (dx, dy, k, col) => { for (const [a, b, r] of blobs) { const rr = r * k, yy = b + dy * r; for (let j = Math.ceil(yy - rr); j <= Math.min(y, yy + rr); j++) { const q = rr * Math.sqrt(Math.max(0, 1 - ((j - yy) / rr) ** 2)) * 1.25; p.rect(a + dx * r - q, j, q * 2, 1, col); } } };
  pass(0, 0, 1, c[0]); pass(0.13, -0.1, 0.84, c[1]); pass(0.3, -0.26, 0.55, c[2]); p.rect(x - 46 * s, y, 92 * s, Math.max(1, 2 * s), c[0]);
}
function islandArt() {
  const w = 196, h = 170, p = px(w, h), n1 = noise1(5, 40), n2 = noise1(9, 90), top = x => Math.round(46 - Math.sin((x - 10) / 176 * Math.PI) * 9 + n1(x * 0.06) * 2.4), low = x => { const u = (x - 98) / 88; return Math.round(top(x) + 8 + Math.pow(Math.max(0, 1 - Math.abs(u) ** 1.5), 0.9) * 78 + n2(x * 0.17) * 9 * (1 - Math.abs(u)) - (((x + 7) % 23) < 9 ? 6 * (1 - Math.abs(u)) : 0)); };
  const R = ['#3b2352', '#5e3257', '#8c4a57', '#bd6f5b', '#e3a06c'];
  for (let x = 10; x < 187; x++) { const a = top(x), b = low(x); for (let y = a; y <= b; y++) { const v = (y - a) / Math.max(1, b - a), gx = Math.floor(x / 17), gy = Math.floor(y / 24); let d1 = 1e9, d2 = 1e9, sx = 0, sy = 0, id = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const cx = (gx + i + 0.15 + hash(gx + i, gy + j, 1) * 0.7) * 17, cy = (gy + j + 0.15 + hash(gx + i, gy + j, 2) * 0.7) * 24, d = Math.abs(x - cx) * 1.35 + Math.abs(y - cy) * 0.85; if (d < d1) { d2 = d1; d1 = d; sx = cx; sy = cy; id = hash(gx + i, gy + j, 3); } else if (d < d2) d2 = d; } let k = 3 - v * 2.5 + (x - 98) / 88 * 0.7 + (id - 0.5) * 0.8 + ((x - sx) * 1.2 - (y - sy) * 0.5 > 2 ? 0.7 : -0.25); if (d2 - d1 < 1.5) k -= 0.9; p.dot(x, y, R[clamp(Math.round(k), 0, 4)]); } }
  for (let x = 9; x < 188; x++) { const a = top(clamp(x, 10, 186)), d = 5 + Math.round(hash(x >> 2, 3) * 5 + (x % 4 === 0 ? -2 : 0)); p.rect(x, a, 1, d, '#2f7d68').rect(x, a, 1, Math.max(3, d - 3), '#55a869').rect(x, a - 1, 1, 2, '#c8e07f'); if (hash(x, 8) > 0.72) p.rect(x, a - 3 - Math.round(hash(x, 9) * 2), 1, 3, hash(x, 5) > 0.5 ? '#c8e07f' : '#55a869'); }
  // tree with three clear masses
  const T = [[138, top(138)], [141, 34], [136, 22]]; p.limb(T[0][0], T[0][1] + 2, 3.4, T[1][0], T[1][1], 2.4, '#5e3257').limb(T[1][0], T[1][1], 2.4, T[2][0], T[2][1], 1.6, '#5e3257').limb(141, 33, 1.6, 152, 24, 1, '#5e3257'); p.line(140, top(138), 143, 34, '#bd6f5b');
  for (const [x, y, r] of [[126, 21, 11], [156, 21, 10], [140, 13, 13]]) { p.oval(x, y, r * 1.25, r * 0.8, '#1f5c66').oval(x + 1, y - 1, r * 1.1, r * 0.66, '#2f8a74').oval(x + r * 0.35, y - r * 0.28, r * 0.72, r * 0.38, '#77bd73'); for (let i = 0; i < 5; i++) p.rect(x - r + hash(x, i) * r * 1.6, y + hash(y, i) * 4, 3, 1, '#1f5c66'); p.rect(x + r * 0.4, y - r * 0.5, 4, 1, '#d6eb93').rect(x + r * 0.1, y - r * 0.35, 3, 1, '#d6eb93'); }
  p.outline(INK); return p;
}
function trioArt(T) { // the three themselves, waiting for a song
  const p = px(150, 100), each = (who, x, o) => { const c = px(112, 112); who.draw(c, { move: 'idle', next: 'idle', prev: 'idle', u: 0.5, a: 2 + T, left: 9, vx: 0, vy: 0, stride: 0, power: 0, land: 0, rope: 0, rot: 0, look: { x: 0.8, y: -0.5 }, mood: 0.3, tint: null, t: T, ...o }); p.draw(c, x - 56, 92 - 84); };
  each(moss, 34, { move: 'sit' }); each(wren, 104, {}); each(pip, 72, {}); return p;
}
class Title {
  constructor(canvas) { this.canvas = canvas; this.logo = makeLogo(); this.island = islandArt();  }
  /** Work out the arrangement for this window, then paint everything that stands still. */
  resize(cssW, cssH, dpr, colH, colW) {
    const dw = Math.round(cssW * dpr), dh = Math.round(cssH * dpr), L = this.logo, ui = s => Math.max(s, Math.ceil(1.6 * dpr)); let s = Math.max(1, Math.round(Math.min(dw / 640, dh / 360))), mode;
    while (s > 1 && (dw / s < 600 || dh / s < 330)) s--;
    const fits = () => (26 + L.h + 10) * s + colH * ui(s) <= dh; mode = dw < dh * 0.95 || cssW < 560 ? 'tall' : fits() ? 'wide' : 'side';
    if (mode === 'side' && (L.w + 6) * s + colW * ui(s) + 10 * dpr > dw) mode = 'tall';
    if (mode === 'tall') { s = Math.max(1, Math.floor(Math.min(dw / (L.w + 18), dh / 330))); }
    const W = this.W = Math.ceil(dw / s), H = this.H = Math.ceil(dh / s), u = ui(s) / dpr, k = s / dpr; this.mode = mode; this.k = k;
    const spare = mode === 'wide' ? Math.max(0, dh / s - (26 + L.h + 10) - colH * ui(s) / s) : 0;
    this.lx = mode === 'tall' ? Math.round((W - L.w) / 2) : Math.round(mode === 'side' ? clamp((W - L.w - colW * ui(s) / s) / 3, 4, 40) : clamp(W * 0.056, 24, 80)); this.ly = mode === 'wide' ? Math.round(22 + spare * 0.42) : mode === 'side' ? Math.round((H - L.h) / 2) : Math.round(clamp(H * 0.05, 14, 44));
    const col = colH * u / k, topY = this.ly + L.h + 6, free = H - col - 14 - topY, colY = free > 150 ? H - col - 14 : topY + 4, rh = Math.min(free, W * 0.95); this.empty = mode === 'tall' && free <= 150; this.R = mode === 'tall' ? { x: 0, y: topY + (free - rh) / 2, w: W, h: rh } : { x: Math.max(W * 0.5, this.lx + L.w - 6), y: 0, w: 0, h: H * 0.93 }; if (!this.R.w) this.R.w = W - this.R.x; this.hz = Math.round(mode !== 'tall' ? H * 0.7 : this.empty ? H * 0.78 : this.R.y + rh * 0.76);
    this.place = mode === 'wide' ? { left: this.lx * k, top: (this.ly + L.h + 12) * k, u } : mode === 'side' ? { left: Math.min((this.lx + L.w + Math.max(5, this.lx * 0.8)) * k, cssW - colW * u - 8), top: null, u } : { left: null, top: colY * k, u };
    this.canvas.width = W; this.canvas.height = H; this.canvas.style.width = W * k + 'px'; this.canvas.style.height = H * k + 'px'; this.screen = new Px(this.canvas); this.back(); this.last = -1; return this.place;
  }
  back() {
    const { W, H, hz, R } = this, p = this.bg = px(W, H), sx = Math.round(R.x + R.w * (this.mode === 'tall' ? 0.2 : 0.13)), sy = hz - 27; p.bands(0, 0, W, hz, SKY);
    for (let y = Math.max(0, sy - 80); y < hz; y++) for (let x = Math.max(0, sx - 110); x < Math.min(W, sx + 110); x++) { const d = Math.hypot((x - sx) * 0.8, y - sy); if (d < 84 && bayer(x, y) < (1 - d / 84) * 0.85) p.dot(x, y, d < 40 ? '#ffe9b0' : '#fdd79a'); }
    const far = ['#8fb9a4', '#c3cfa6', '#f0dfae'], near = ['#c9a48f', '#f0c79b', '#fff0c6']; for (let i = 0; i < Math.ceil(W / 90); i++) cloud(p, i * 96 + hash(i, 3) * 40, hz - 2 - hash(i, 6) * 4, 0.55 + hash(i, 4) * 0.45, i + 20, i % 2 ? near : far); p.disc(sx, sy, 27, '#ffe9b0').disc(sx, sy, 25, '#fff3cb').disc(sx + 1, sy - 1, 21, '#fffce8').rect(sx - 27, sy + 13, 55, 1, '#fbd193').rect(sx - 24, sy + 18, 49, 2, '#fbd193');
    for (let x = 0; x < W; x++) { const a = Math.max(0, Math.sin(x * 0.021 + 1) * 9 + Math.sin(x * 0.073) * 3 - 2); if (a > 0.6) p.rect(x, hz - a, 1, a, '#7fa39a').rect(x, hz - a, 1, 1, '#a9bb9d'); }
    p.bands(0, hz, W, H - hz, ['#f3bd88', '#86b09a', '#3f8d95', '#246b84', '#184f70', '#133f60'], 1); p.rect(0, hz, W, 1, '#ffe2ae');
    for (let y = hz + 2; y < H; y += 2) { const v = (y - hz) / (H - hz); for (let i = 0; i < W / 26; i++) { const x = hash(i, y) * W, l = 3 + hash(i, y, 2) * (5 + v * 16); if (hash(i, y, 4) > 0.45) p.rect(x, y, l, 1, mix(v < 0.25 ? '#d9cfa0' : '#4f9fa0', '#184f70', clamp(v * 0.9))); } }
    this.sx = sx; const c = this.sky = px(W + 220, Math.round(hz * 0.8)); [[0.1, 0.62, 0.7], [0.42, 0.3, 0.9], [0.63, 0.72, 0.8], [0.9, 0.42, 1.15]].forEach(([x, y, s], i) => cloud(c, x * c.w, y * c.h, s, i + 3, y < 0.5 ? ['#3d8590', '#6ba9a2', '#a5cbb0'] : ['#7fb0a0', '#b9cda8', '#eee0b2']));
    const f = this.fg = px(W, 60), dark = '#0f2b48'; for (let x = 0; x < W; x++) { const e = Math.min(x / (W * 0.3), (W - x) / (W * 0.22)), n = clamp(1 - e); if (n > 0) f.rect(x, 60 - n * 13 - 1, 1, 14, dark); } const reed = (x, h, lean) => { f.curve([[x, 60], [x + lean * 0.3, 60 - h * 0.6], [x + lean, 60 - h]], dark, 1); f.rect(x + lean - 1, 60 - h - 6, 3, 8, dark); }; for (let i = 0; i < 15; i++) { reed(hash(i, 1) ** 1.6 * W * 0.2, 14 + hash(i, 2) * 26, (hash(i, 3) - 0.3) * 9); reed(W - hash(i, 4) ** 1.6 * W * 0.13, 12 + hash(i, 5) * 22, (hash(i, 6) - 0.7) * 9); }
  }
  /** The Refrain, coiling out of the sea and over the island. */
  dragon(p, T) {
    const R = this.R, P = [[0.1, 0.8, 2.2], [0.17, 0.68, 4], [0.36, 0.585, 6], [0.62, 0.61, 8.5], [0.88, 0.56, 11], [0.955, 0.4, 13], [0.84, 0.235, 14.5], [0.62, 0.17, 15.5], [0.42, 0.215, 15.5], [0.32, 0.3, 14]], z = this.mode === 'tall' ? 0.72 : 1;
    const at = v => { const a = Math.min(P.length - 2, Math.floor(v)), f = v - a, q = [P[Math.max(0, a - 1)], P[a], P[a + 1], P[Math.min(P.length - 1, a + 2)]]; return c => { const [k, l, m, n] = q.map(w => w[c]); return 0.5 * (2 * l + (m - k) * f + (2 * k - 5 * l + 4 * m - n) * f * f + (3 * l - k - 3 * m + n) * f * f * f); }; };
    const pts = Array.from({ length: 34 }, (_, i) => { const c = at(i / 33 * (P.length - 1)), h = HUES[Math.floor(i / 5.7) % 6]; return { x: R.x + c(0) * R.w, y: R.y + c(1) * R.h + Math.sin(i * 0.36 - T * 0.9) * (0.6 + i / 17), r: c(2) * z, power: i % 6 === 3 ? 0.8 : 0.4, palette: h.pal ||= { main: h.main, light: h.light, dark: h.dark, accent: '#ffd27a' } }; });
    drawBody(p, pts, { headScale: 1.45, age: 0.75, flip: true });
  }
  draw(now) {
    const T = calm() ? 1 : Math.floor(now / 125) / 8; if (T === this.last) return; this.last = T; const { W, H, hz, R, screen: q } = this;
    q.g.drawImage(this.bg.c, 0, 0); const cx = -Math.round((T * 1.5) % (W + 220)); q.g.drawImage(this.sky.c, cx, 4); q.g.drawImage(this.sky.c, cx + W + 220, 4);
    for (let i = 0; i < 46; i++) { const v = (i / 46) ** 1.3, y = hz + 2 + v * (H - hz), w = 4 + hash(i, 2) * (10 + v * 26), x = this.sx + (hash(i, 7) - 0.5) * (20 + v * 90) + Math.sin(T * 1.1 + i * 2.4) * 3; if (Math.sin(T * 1.7 + i * 1.9) > -0.35) q.rect(x - w / 2, y, w, 1, v < 0.4 ? '#fff3c8' : '#f7cf96'); }
    if (!this.empty) { this.dragon(q, T); const bob = Math.round(Math.sin(T * 0.7) * 1.4), ix = Math.round(R.x + R.w * 0.64 - 98), iy = Math.round(R.y + R.h * 0.62 - 46) + bob; q.draw(this.island, ix, iy).draw(trioArt(T), ix - 6, iy - 50);
    for (let i = 0; i < 26; i++) { const y = iy + 128 + i * 2; if (y > hz + 4 && y < H) q.rect(ix + 60 + hash(i, 4) * 20 + Math.sin(T + i) * 2, y + 10, 40 + hash(i, 6) * 30 - i, 1, '#1d5a78'); } }
    q.g.drawImage(this.fg.c, 0, H - 60); this.logo.parts.forEach((l, i) => q.draw(l.p, this.lx + l.x, this.ly + l.y + (calm() ? 0 : Math.round(Math.sin(T * 1.5 - i * 0.55) * 1.2))));
  }
}

/* ================================================================== state */
const S = { mode: 'title', stage: null, canvas: null, title: '', map: 0, mapOn: false, mapMove: null, dirty: true, wake: 0, slips: 0, u: 2 };
const rec = new Recorder(), player = new Player(why => { S.dirty = true; if (why === 'end') { setMap(true, 0.4); if (rec.active) S.tail = performance.now() + 5200; } refresh(); });
const act = {
  toggle() { if (S.mode !== 'show' || job) return; if (player.blocked) return player.unblock(); if (player.ended) setMap(false); player.toggle(); if (rec.active) player.playing ? rec.resume() : rec.pause(); },
  restart() { if (rec.active) return say('A recording runs straight through. Press R to finish it.'); setMap(false); player.seek(0); player.play(); },
  seek(t) { if (rec.active) return say('A recording runs straight through. Press R to finish it.'); if (player.ended) setMap(false); player.seek(t); },
  map() { setMap(!S.mapOn, player.playing ? 0 : 0.5); }, mute() { player.toggleMute(); }, volume(v) { player.setVolume(v); keep(); },
  record() { rec.active ? stopRecording() : startRecording(); }, save: saveArt, open: () => $('#file').click(),
  full() { document.fullscreenElement ? document.exitFullscreen() : app.requestFullscreen && app.requestFullscreen({ navigationUI: 'hide' }).catch(() => say('This browser keeps pages out of full screen.')); },
};
const bar = new Transport($('#bar'), player, act, calm); let title, job = null, tick = 0, toastId = 0;
const keep = () => { try { localStorage.setItem('smw-volume', String(player.vol)); } catch {} };
function setMap(on, wait = 0) { S.mapOn = on; S.mapMove = { from: S.map, to: on ? 1 : 0, at: performance.now() + wait * 1000, ms: calm() ? 1 : on ? 1500 : 750 }; S.dirty = true; refresh(); }
function refresh() { bar.sync({ map: S.mapOn, recording: rec.active }); app.dataset.map = S.mapOn ? 'on' : 'off'; $('#start').hidden = !(S.mode === 'show' && player.blocked && !job); app.dataset.rec = rec.active ? 'on' : 'off'; if (!player.playing && !player.ended) wake(); }
function say(msg, ms = 3800) { const t = $('#toast'); clearTimeout(toastId); t.textContent = msg; t.classList.add('on'); toastId = setTimeout(() => t.classList.remove('on'), ms); }
function wake() { S.wake = performance.now(); app.classList.remove('idle'); }

/* ================================================================== opening a song */
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
class Job {
  constructor(name) { this.name = name; this.live = true; this.ends = []; this.stop = new Promise((_, no) => { this.fail = no; }); this.stop.catch(() => {}); }
  check() { if (!this.live) throw new Cancelled(); }
  cancel() { if (!this.live) return; this.live = false; this.fail(new Cancelled()); for (const f of this.ends.splice(0)) try { f(); } catch {} }
  /** Wait for work, but give way to Cancel and to a watchdog that work must pet at least every ms. */
  async wait(ms, err, work) { const dog = watchdog(ms, () => bark(err)); let bark; const late = new Promise((_, no) => { bark = no; }); late.catch(() => {}); try { const v = await Promise.race([work(() => dog.pet()), late, this.stop]); this.check(); return v; } finally { dog.stop(); } }
}
function plan(j, buffer, tell) {
  const channels = () => { const n = Math.min(2, buffer.numberOfChannels), half = buffer.duration > 480 ? 2 : 1; return Array.from({ length: n }, (_, c) => { const a = buffer.getChannelData(c); if (half === 1) return a.slice(); const o = new Float32Array(a.length >> 1); for (let i = 0; i < o.length; i++) o[i] = (a[2 * i] + a[2 * i + 1]) / 2; return o; }); }, rate = buffer.sampleRate / (buffer.duration > 480 ? 2 : 1);
  const here = async () => { const [{ analyse }, { planShow }] = await Promise.all([import('../audio/analyse.js'), import('../plan/plan.js')]), step = s => (p, l) => { j.check(); tell({ stage: s, p, label: l }); }, br = async () => { await breathe(); j.check(); }; return planShow(await analyse(channels(), rate, step('listen'), br), step('plan'), br); };
  return new Promise((yes, no) => {
    let w, spoke = false; const fallback = () => { if (w) w.terminate(); if (j.live) here().then(yes, no); };
    try { w = DIST ? new Worker(S.workerURL ||= blobURL(__WORKER__)) : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch { return fallback(); }
    j.ends.push(() => w.terminate()); w.onmessage = ({ data }) => { spoke = true; if (data.show) { w.terminate(); yes(data.show); } else if (data.error) { w.terminate(); no(new Error(data.error)); } else tell(data); };
    w.onerror = e => { e.preventDefault(); if (spoke) { w.terminate(); no(new Error(e.message || 'worker stopped')); } else fallback(); }; w.onmessageerror = fallback;
    const ch = channels(); w.postMessage({ channels: ch, rate }, ch.map(a => a.buffer));
  });
}
const wentQuiet = what => new UserError(`${what} went quiet`, 'Nothing moved for a while, so it was stopped. Trying once more usually works.');
/** Throw a stage away and give its graphics memory back at once. */
function discard(stage, canvas) { try { stage && stage.dispose(); } catch {} if (!canvas) return; try { const g = canvas.getContext('webgl2'), x = g && g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch {} canvas.remove(); }
/** src = { title, get(): Promise<Blob> }. Every song, dropped, chosen or demo, comes through here. */
async function open(src) {
  player.wake(); if (rec.active) await stopRecording(); const again = job ? job.again : player.playing; if (job) job.cancel(); player.pause();
  const j = job = new Job(src.title); j.again = again; j.src = src; showLoading(src.title); refresh(); let canvas, stage;
  j.ends.push(() => { if (canvas && canvas !== S.canvas) discard(stage, canvas); });
  const tell = (a, b) => ({ p, label }) => { if (j === job && j.live) progress(a + (b - a) * clamp(p || 0), label); };
  try {
    progress(0, 'Opening the file'); const blob = await j.wait(45000, wentQuiet('Opening the file'), () => src.get()); progress(0.04, 'Unpacking the sound');
    const buffer = await j.wait(75000, wentQuiet('Unpacking the sound'), () => decode(blob, player.rate)), listen = tell(0.14, 0.6), map = tell(0.6, 0.74);
    const show = await j.wait(25000, wentQuiet('Listening'), pet => plan(j, buffer, m => { pet(); (m.stage === 'plan' ? map : listen)(m); }));
    const { createStage } = await j.wait(25000, wentQuiet('Building the world'), () => import('../render/stage.js')); progress(0.74, 'Building the world'); await breathe(); j.check();
    canvas = document.createElement('canvas'); canvas.className = 'stage waiting'; $('#stages').append(canvas); stage = createStage(canvas); stage.resize(innerWidth, innerHeight, devicePixelRatio || 1);
    const paint = tell(0.74, 1); await j.wait(25000, wentQuiet('Building the world'), pet => stage.load(show, src.title, (p, l) => { j.check(); pet(); paint({ p, label: l || 'Building the world' }); }));
    stage.resize(innerWidth, innerHeight, devicePixelRatio || 1); stage.render(0, { playing: false, map: 0 }); j.check();
    const old = S.stage, oldCanvas = S.canvas; S.stage = stage; S.canvas = canvas; S.title = src.title; S.map = 0; S.mapMove = null; S.mapOn = false; S.slips = 0; S.mode = app.dataset.mode = 'show'; j.live = false; job = null;
    canvas.classList.remove('waiting'); canvas.addEventListener('pointerup', onStage); player.setBuffer(buffer); bar.setShow({ ...show, dur: buffer.duration }); document.title = `${src.title} · Super Maudio World`; hidePanel(); layout(); wake(); player.play();
    if (old) discard(old, oldCanvas);
  } catch (e) {
    if (j !== job) return; j.cancel(); job = null; if (e instanceof Cancelled) return backAgain(again);
    if (!(e instanceof UserError)) console.warn('Could not open the song:', e); const u = e instanceof UserError ? e : e && e.name === 'QuotaExceededError' || /memory|allocation/i.test(String(e)) ? new UserError('This song needs more memory than the browser has free', 'Closing a few tabs, or using a shorter song, will help.') : new UserError('Something slipped while opening that', 'Try it once more, or pick another song.');
    showError(u, src, again);
  }
}
function backAgain(again) { hidePanel(); layout(); if (S.mode === 'show' && again) player.play(); refresh(); S.dirty = true; }
function openFile(f) { if (f) open({ title: f.name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/_+/g, ' ').trim() || f.name, get: async () => f }); }
const fromScript = id => new Promise((yes, no) => { const s = document.createElement('script'), box = window.SMW_DEMOS = window.SMW_DEMOS || {}; s.src = `demos/${id}.js`; s.onload = () => { const b = box[id]; delete box[id]; s.remove(); if (!b) return no(new Error('empty demo')); const t = atob(b), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); yes(new Blob([a], { type: 'audio/mpeg' })); }; s.onerror = () => { s.remove(); no(new Error('no demo file')); }; document.head.append(s); });
const openDemo = d => open({ title: d.title, get: async () => { try { if (DIST) return await fromScript(d.id); const r = await fetch(`demos/${d.id}.mp3`); if (!r.ok) throw new Error(r.status); return await r.blob(); } catch { throw new UserError(`${d.title} didn't arrive`, 'The demo file should sit in the demos folder next to this page. Your own songs work without it.'); } } });

/* ================================================================== panel: progress and errors */
const LP = { p: 0, at: 0, ink: px(150, 24) }; $('#p-serpent').append(LP.ink.c);
function progress(p, label) { if (p === 0) LP.p = LP.at = 0; LP.p = Math.max(LP.p, p); if (label) $('#p-label').textContent = label; $('#p-serpent').setAttribute('aria-valuenow', Math.round(LP.p * 100)); }
function drawProgress(now) { LP.at += (LP.p - LP.at) * 0.16; if (calm()) LP.at = LP.p; const phase = calm() ? 0 : Math.floor(now / 90) * 0.42, k = `${Math.round(LP.at * 124)}|${phase}`; if (k === LP.k) return; LP.k = k; serpent(LP.ink, { head: LP.at, phase, alive: true, berry: LP.at < 0.95 ? 1 : null, size: u => 0.42 + 0.26 * Math.sin(u * 9 + 0.6), joins: [1 / 6, 2 / 6, 0.5, 4 / 6, 5 / 6], colour: u => ({ ...HUES[Math.min(5, Math.floor(u * 6))], accent: '#fff0c0' }) }); }
const showPanel = kind => { app.dataset.panel = kind; $('#panel').hidden = false; $('#p-serpent').hidden = $('#p-label').hidden = kind !== 'loading'; $('#p-body').hidden = kind === 'loading'; $('#p-retry').hidden = $('#p-open').hidden = kind === 'loading'; layout(); };
function showLoading(name) { $('#p-title').textContent = name; $('#p-title').title = name; showPanel('loading'); face($('#p-cancel'), { label: 'Cancel', c: BLUE }); $('#p-cancel').onclick = cancel; $('#p-cancel').focus({ preventScroll: true }); }
function showError(e, src, again) {
  $('#p-title').textContent = e.message; $('#p-title').title = ''; $('#p-body').textContent = e.body || ''; showPanel('error'); face($('#p-open'), { label: 'Choose another', c: RED }); face($('#p-retry'), { label: 'Try again', c: BLUE }); face($('#p-cancel'), { label: S.mode === 'show' ? 'Back to the song' : 'Back', c: BLUE });
  $('#p-retry').onclick = () => open(src); $('#p-open').onclick = act.open; $('#p-cancel').onclick = () => backAgain(again); $('#p-open').focus({ preventScroll: true }); refresh();
}
function hidePanel() { $('#panel').hidden = true; app.dataset.panel = ''; if ($('#panel').contains(document.activeElement)) document.activeElement.blur(); }
function cancel() { if (!job) return; const j = job; job = null; j.cancel(); backAgain(j.again); }

/* ================================================================== recording and artwork */
async function startRecording() {
  if (S.mode !== 'show' || job) return; if (!Recorder.kinds().length) return say('This browser has no video recorder. Chrome, Edge or a recent Firefox can do it.', 6000);
  try {
    player.pause(); player.seek(0); player.pause(); player.ended = false; player.at = 0; setMap(false); S.map = 0; S.mapMove = null; S.tail = 0; app.classList.add('filming'); player.filming = true; S.stage.resize(1920, 1080, 1); S.stage.render(0, { playing: false, map: 0 });
    rec.start(S.canvas, player.tap(), () => { say('The recorder stopped early. What it caught is being saved.', 6000); stopRecording(); }); player.play(); say('Recording from the start. Press R to finish early.', 3200);
  } catch (e) { console.warn(e); await rec.stop(); app.classList.remove('filming'); player.filming = false; layout(); player.play(); say("The recorder wouldn't start in this browser. Chrome or Edge usually can.", 6000); }
  refresh();
}
async function stopRecording() {
  if (!rec.active) return; const name = S.title, out = rec.stop(); S.tail = 0; app.classList.remove('filming'); player.filming = false; layout(); refresh(); const v = await out; refresh();
  if (v) { download(v.blob, fileName(name, `Super Maudio World.${v.ext}`)); say('Your video is in Downloads.'); } else say('Nothing was recorded that time. Press R to try again.', 5000);
}
async function saveArt() {
  if (S.mode !== 'show' || job) return;
  try { const c = await S.stage.poster(3840, 2160), b = c.convertToBlob ? await c.convertToBlob({ type: 'image/png' }) : await new Promise(r => c.toBlob(r, 'image/png')); if (!b) throw new Error('no image'); download(b, fileName(S.title, 'Super Maudio World.png')); say('The picture is in Downloads.'); } catch (e) { console.warn(e); say("The picture couldn't be saved. Freeing some memory and trying again may help.", 6000); } S.dirty = true;
}

/* ================================================================== pointer, keys, windows */
function onStage(e) {
  if (job || e.button || S.mode !== 'show' || !$('#panel').hidden) return; if (player.blocked) return player.unblock();
  if (S.mapOn) { const r = S.canvas.getBoundingClientRect(), t = rec.active ? null : S.stage.mapPick(e.clientX - r.left, e.clientY - r.top); if (t != null && Number.isFinite(t)) { setMap(false); player.seek(t); player.play(); } return; }
  if (e.pointerType !== 'mouse' && S.hid) return; act.toggle();
}
addEventListener('pointermove', e => { if (e.movementX || e.movementY || e.pointerType !== 'mouse') wake(); }, { passive: true });
addEventListener('pointerdown', () => { S.hid = app.classList.contains('idle'); wake(); }, { capture: true, passive: true });
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const f = document.activeElement, k = e.key.length === 1 ? e.key.toLowerCase() : e.key, onButton = f && f.tagName === 'BUTTON', show = S.mode === 'show' && !job && $('#panel').hidden;
  if (k === 'Escape') { if (job) cancel(); else if (!$('#panel').hidden) $('#p-cancel').click(); else if (S.mapOn && !player.ended) setMap(false); return; }
  if (k === 'f' && !e.repeat) return act.full(); if (k === 'o' && !e.repeat) return act.open(); if (!show) return;
  if ((k === ' ' || k === 'Enter') && onButton) return wake(); if (f === $('#volume') && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); return act.volume(player.vol + (k === 'ArrowLeft' ? -0.05 : 0.05)); }
  const run = { ' ': act.toggle, ArrowLeft: () => act.seek(player.time() - 5), ArrowRight: () => act.seek(player.time() + 5), Home: () => act.seek(0), ArrowUp: () => act.volume(player.vol + 0.05), ArrowDown: () => act.volume(player.vol - 0.05), m: act.map, x: act.mute, s: act.save, r: act.record }[k];
  if (k === 'Tab') wake(); if (!run) return; e.preventDefault(); if (e.repeat && !k.startsWith('Arrow')) return; if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'x') wake(); run();
});
$('#file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; openFile(f); }); $('#start').addEventListener('click', () => player.unblock());
let drags = 0; const files = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files'), dropOff = () => { drags = 0; app.classList.remove('dropping'); };
addEventListener('dragenter', e => { if (files(e)) { e.preventDefault(); drags++; app.classList.add('dropping'); } }); addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }); addEventListener('dragleave', e => { if (files(e) && --drags <= 0) dropOff(); });
addEventListener('drop', e => { e.preventDefault(); dropOff(); const it = [...(e.dataTransfer.items || [])].find(i => i.kind === 'file'), entry = it && it.webkitGetAsEntry && it.webkitGetAsEntry(); if (entry && entry.isDirectory) return say('That is a folder. Drop one song from inside it.'); const l = [...e.dataTransfer.files], f = l.find(x => /^(audio|video)\//.test(x.type)) || l[0]; f ? openFile(f) : say('Drop a music file from your computer.'); });
addEventListener('beforeunload', e => { if (rec.active) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (rec.active && player.playing) { S.away = true; rec.pause(); player.pause(); } } else { S.dirty = true; player.lastNow = 0; if (S.away) { S.away = false; if (rec.active) { rec.resume(); player.play(); say('Welcome back. The recording waited for you.'); } } else if (player.playing) player.wake(); } });
document.addEventListener('fullscreenchange', () => { const n = document.fullscreenElement ? 'Leave full screen (F)' : 'Full screen (F)'; $('#b-full').title = n; $('#b-full').setAttribute('aria-label', n); });

function layout() {
  const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1, u = S.u = Math.max(1, Math.round((w > 1700 && h > 900 ? 3 : w < 420 ? 1.75 : 2) * dpr)) / dpr; app.style.setProperty('--u', u);
  if (S.mode === 'title') { const c = $('#column'), pl = title.resize(w, h, dpr, 127, 160); app.style.setProperty('--u', pl.u); app.dataset.layout = title.mode; c.style.left = pl.left == null ? '' : `${pl.left}px`; c.style.top = pl.top == null ? '' : `${pl.top}px`; c.style.maxHeight = `${Math.max(60, h - (pl.top || 0) - 4)}px`; const wide = title.mode === 'wide', p = $('#panel').style; p.setProperty('--px', wide ? `${pl.left}px` : '50%'); p.setProperty('--py', wide ? `${pl.top}px` : '50%'); p.setProperty('--ps', wide ? '0' : '-50%'); } else { app.dataset.layout = ''; $('#panel').removeAttribute('style'); if (!rec.active) S.stage.resize(w, h, dpr); bar.resize(u); }
  S.dirty = true;
}
let sizeId = 0; addEventListener('resize', () => { cancelAnimationFrame(sizeId); sizeId = requestAnimationFrame(layout); });

/* ================================================================== the loop */
function frame(now) {
  requestAnimationFrame(frame); if (S.mode === 'title') title.draw(now); if (!$('#panel').hidden && app.dataset.panel === 'loading') drawProgress(now); if (S.mode !== 'show') return;
  player.watch(); if (S.mapMove) { const m = S.mapMove, q = clamp((performance.now() - m.at) / m.ms), v = q * q * (3 - 2 * q); S.map = m.from + (m.to - m.from) * v; S.dirty = true; if (q >= 1) S.mapMove = null; }
  const t = player.time(), busy = player.playing || rec.active; if (busy || S.dirty) { S.dirty = false; try { S.stage.render(t, { playing: player.playing, map: S.map }); S.slips = 0; } catch (e) { if (++S.slips === 1) console.error('render', e); if (S.slips === 90) say('The picture stumbled. Pressing Home or opening the song again should bring it back.', 7000); S.dirty = S.slips < 90; } }
  bar.paint(t); if (rec.active && S.tail && performance.now() > S.tail) stopRecording(); if ((player.playing || player.ended) && !job && bar.drag == null && performance.now() - S.wake > 2500) app.classList.add('idle');
}
function start() {
  if (DIST) globalThis.__SMW_PAINTER__ = blobURL(__PAINTER__); // the stage paints its places in workers of its own
  try { const v = parseFloat(localStorage.getItem('smw-volume')); if (v >= 0 && v <= 1) player.vol = v; } catch {}
  title = new Title($('#title-art')); face($('#choose'), { label: 'Choose a song', z: 2, c: RED, w: 160, shade: '#6e1636' }); face($('#start'), { label: 'Click to start', z: 2, c: RED, shade: '#6e1636' }); $('#choose').onclick = act.open;
  DEMOS.forEach((d, i) => { const b = document.createElement('button'); b.className = 'demo'; b.setAttribute('aria-label', `Play ${d.title}`); face(b, { label: d.title, art: emblem(i), c: SAND, col: '#3b2352', w: 160, h: 27, left: 4 }); b.onclick = () => openDemo(d); $('#demos').append(b); });
  layout(); refresh(); requestAnimationFrame(frame); app.classList.add('ready'); setTimeout(() => { import('../render/stage.js').catch(() => {}); }, 400);
}
/** Small painted postcards for the demos. */
function emblem(i) {
  const p = px(26, 20); if (i === 0) { p.bands(0, 0, 26, 20, ['#2f7f95', '#8fc4ae', '#f6dca0']); [[4, 12], [8, 8], [12, 5], [17, 4], [21, 7], [13, 11], [18, 11]].forEach(([x, y], k) => p.rect(x, y, 2, 1, INK).dot(x - 1, y - (k % 2 ? 1 : 0), INK).dot(x + 2, y - 1, INK)); p.rect(0, 17, 26, 3, '#2f7d68').rect(0, 17, 26, 1, '#8fcf6d'); }
  if (i === 1) { p.bands(0, 0, 26, 11, ['#6d3f78', '#d5647a', '#f9b27c']); p.disc(16, 10, 4, '#fff0c0'); p.rect(0, 11, 26, 9, '#2b4a7d'); [[12, 11, 9], [13, 13, 7], [11, 15, 8], [14, 17, 5]].forEach(([x, y, w]) => p.rect(x, y, w, 1, '#ffd08a')); p.rect(3, 6, 1, 9, INK).rect(6, 8, 1, 7, INK).rect(2, 5, 3, 1, INK); }
  if (i === 2) { p.rect(0, 0, 26, 20, '#1d3a63'); p.rect(2, 3, 9, 14, '#e0a13f').rect(15, 3, 9, 14, '#e0a13f').rect(2, 3, 9, 1, '#ffe39a').rect(15, 3, 9, 1, '#ffe39a').rect(2, 16, 9, 1, '#8f4a35').rect(15, 16, 9, 1, '#8f4a35').rect(11, 2, 4, 16, INK).rect(12, 3, 2, 4, '#c9d9e0').rect(12, 8, 2, 4, '#c9d9e0').rect(12, 13, 2, 4, '#c9d9e0'); for (const [x, y] of [[4, 5], [8, 9], [4, 13], [17, 5], [21, 9], [17, 13]]) p.rect(x, y, 2, 2, '#5f1b45'); }
  p.g.fillStyle = INK; p.g.globalCompositeOperation = 'destination-over'; return p;
}
start();
