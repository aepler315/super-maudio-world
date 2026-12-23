// THE PERCUSSION WORKS. A brick-red and teal machine city built on the rim of a half-buried wheel.
// Stage 2: the wheel stands up and turns out to be a bass drum with a riveted heart beating inside; the city folds up around it as the kit.
import { px, rng, hash, clamp, lerp, rgb, mix, hsl, bayer, noise1 } from '../../art/px.js';
const TAU = Math.PI * 2, LX = 0.6, LY = -0.8;

/* ---------- toolkit ---------- */
const uc = new Map();
const u32 = h => { let v = uc.get(h); if (v === undefined) { const c = rgb(h); v = ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0; uc.set(h, v); } return v; };
/** Per-pixel stamp: fn(x,y) returns a hex colour or 0. */
function pixels(w, h, fn) { const p = px(w, h), im = p.g.createImageData(p.w, p.h), d = new Uint32Array(im.data.buffer); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const c = fn(x, y); if (c) d[y * p.w + x] = u32(c); } p.g.putImageData(im, 0, 0); return p; }
const haze = (r, fog, k) => r.map(c => mix(c, fog, k));
const pick = (r, v) => r[clamp(Math.floor(v), 0, r.length - 1)];
function hueTurn(h, deg) { const [r, g, b] = rgb(h).map(v => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; if (!d) return h; const s = d / (1 - Math.abs(2 * l - 1)), a = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return hsl(a * 60 + deg, clamp(s), l); }
/** Vertical cylinder rows between y0 and y1; half width and centre may change with height. */
function cyl(p, x, y0, y1, w0, w1, c, dx = 0) {
  for (let y = Math.round(y0); y < y1; y++) {
    const u = (y - y0) / Math.max(1, y1 - y0), w = lerp(w0, w1, u), l = Math.round(x + dx * (1 - u) - w / 2), W = Math.round(w);
    p.rect(l, y, W, 1, c[2]); p.rect(l, y, Math.round(W * .36), 1, c[1]); p.rect(l, y, Math.max(1, Math.round(W * .08)), 1, c[2]);
    p.rect(l + Math.round(W * .6), y, Math.max(1, Math.round(W * .28)), 1, c[3]); if (W > 9) p.rect(l + Math.round(W * .7), y, Math.max(1, Math.round(W * .1)), 1, c[4]);
  }
}
/** Horizontal cylinder (pipe). */
function pipe(p, x, y, w, h, c) { p.rect(x, y, w, h, c[2]); p.rect(x, y + h * .62, w, h - Math.round(h * .62), c[1]); p.rect(x, y + 1, w, Math.max(1, h * .3), c[3]); p.rect(x, y + Math.round(h * .16) + 1, w, 1, c[4]); p.rect(x, y + h - 1, w, 1, c[1]); }
const rivet = (p, x, y, c) => { p.dot(x, y, c[5] || c[4]); p.dot(x - 1, y + 1, c[0]); };
/** Shaded beam between two points; light falls on whichever long side faces up and right. */
function beam(p, x0, y0, x1, y1, w, c, o = {}) {
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L; let nx = -uy, ny = ux; if (nx * LX + ny * LY < 0) { nx = -nx; ny = -ny; }
  const q = (a, b, col) => p.poly([[x0 + nx * a, y0 + ny * a], [x1 + nx * a, y1 + ny * a], [x1 + nx * b, y1 + ny * b], [x0 + nx * b, y0 + ny * b]], col), h = w / 2;
  q(-h, h, c[2]); q(-h, -h * .35, c[1]); q(h * .3, h, c[3]); if (w > 7) q(h - 1.6, h, c[4]);
  if (o.lattice) for (let t = 3; t < L - o.lattice; t += o.lattice) { const m = t + o.lattice / 2, e = t + o.lattice, a = h * .5; p.line(x0 + ux * t - nx * a, y0 + uy * t - ny * a, x0 + ux * m + nx * a, y0 + uy * m + ny * a, c[0]); p.line(x0 + ux * m + nx * a, y0 + uy * m + ny * a, x0 + ux * e - nx * a, y0 + uy * e - ny * a, c[0]); }
  if (o.rivets) for (let t = o.rivets / 2; t < L; t += o.rivets) rivet(p, x0 + ux * t, y0 + uy * t, c);
}
/** Selected bricks only: clusters of courses, never a full grid. */
function bricks(p, x, y, w, h, c, o = {}) {
  const bw = o.bw || 10, bh = o.bh || 5, s = o.seed || 0, dens = o.dens ?? .34;
  for (let j = Math.floor(y / bh); j * bh < y + h; j++) for (let i = Math.floor(x / bw) - 1; i * bw < x + w; i++) {
    const g = hash(i >> 2, j >> 2, s + 9), r = hash(i, j, s); if (r > dens * (g > .55 ? 2.1 : .45)) continue;
    const X = i * bw + (j & 1 ? bw >> 1 : 0), Y = j * bh, a = Math.max(x, X), b = Math.min(x + w, X + bw - 1), t = Math.max(y, Y), e = Math.min(y + h, Y + bh - 1); if (b <= a || e <= t) continue;
    p.rect(a, t, b - a, e - t, hash(i, j, s + 1) > .42 ? c[1] : c[0]); if (hash(i, j, s + 1) > .8) p.rect(a, t, b - a, 1, c[2]);
  }
}
/** Spur gear with real holes. c = 5+ tone ramp. */
function gear(R, n, o) {
  const c = o.c, D = Math.ceil(R) * 2 + 3, m = D / 2, dep = o.dep ?? Math.max(2, R * .13), sp = o.spokes ?? 5, rot = o.rot || 0, ri = R * (o.rim ?? .7), hb = R * (o.hub ?? .24), sw = R * (o.sw ?? .1);
  const st = pixels(D, D, (x, y) => {
    const X = x + .5 - m, Y = y + .5 - m, r = Math.hypot(X, Y); if (r > R) return 0;
    const a = Math.atan2(Y, X), lam = r ? (X * LX + Y * LY) / r : 0, f = ((a / TAU + 1) * n + rot * n / TAU) % 1, up = clamp((r - R + dep) / dep), solid = f > .1 + up * .1 && f < .62 - up * .1;
    if (r > R - dep) return solid ? (r > R - 1.6 || lam > .6 ? pick(c, 2.5 + lam * 1.8) : c[2]) : 0;
    if (r > ri) { const e = R - dep - r; return e < R * .05 + .7 ? pick(c, 2.4 + lam * 2.2) : r < ri + R * .05 + .7 ? pick(c, 2.4 - lam * 2) : c[2]; }
    if (r < hb) return r > hb - 1.5 ? pick(c, 2.4 + lam * 2.2) : r < hb * .45 ? c[0] : c[3];
    for (let i = 0; i < sp; i++) { const t = i * TAU / sp + rot, u = X * Math.cos(t) + Y * Math.sin(t), v = -X * Math.sin(t) + Y * Math.cos(t), w = sw * (1.5 - r / R * .6); if (u > 0 && Math.abs(v) < w) { const l = (-Math.sin(t) * LX + Math.cos(t) * LY) * (v > 0 ? 1 : -1); return Math.abs(v) > w - 1.2 ? pick(c, 2.4 + l * 2) : c[2]; } }
    return o.back || 0;
  }); st.m = m; return st;
}
/** Smoke and steam: overlapping lit spheres resolved to few tones. */
function puffs(core, c, o = {}) {
  const list = []; [...core].map((q, i) => [q, q[1] + q[2] * .3 + hash(i, 5) * q[2] * 1.2]).sort((a, b) => a[1] - b[1]).forEach(([[x, y, r]], i) => { if (r > 5) for (let k = 0; k < 3; k++) { const a = -2.9 + hash(i, k, 77) * 2.9; list.push([x + Math.cos(a) * r * .84, y + Math.sin(a) * r * .8, r * (.28 + .26 * hash(i, k, 78))]); } list.push([x, y, r]); });
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of list) { x0 = Math.min(x0, q[0] - q[2]); x1 = Math.max(x1, q[0] + q[2]); y0 = Math.min(y0, q[1] - q[2]); y1 = Math.max(y1, q[1] + q[2]); }
  x0 = Math.floor(x0); y0 = Math.floor(y0); const W = Math.ceil(x1 - x0) + 1, H = Math.ceil(y1 - y0) + 1, z = new Float32Array(W * H).fill(-1e9), t = new Float32Array(W * H);
  for (let n = 0; n < list.length; n++) { const [X, Y, r] = list[n], B = Math.min(H - 1, Math.floor(Y - y0 + r)); for (let y = Math.max(0, Math.ceil(Y - y0 - r)); y <= B; y++) { const b = (y + y0 - Y) / r, h = Math.sqrt(Math.max(0, 1 - b * b)) * r, e = Math.min(W - 1, Math.floor(X - x0 + h)); for (let x = Math.max(0, Math.ceil(X - x0 - h)); x <= e; x++) { const a = (x + x0 - X) / r, i = y * W + x; z[i] = n; t[i] = Math.hypot(a - .3, b + .4) > 1.17 ? 0 : Math.hypot(a + .42, b - .56) > 1.32 ? 3 : Math.hypot(a + .36, b - .48) > .86 ? 2 : 1; } } }
  const s = pixels(W, H, (x, y) => {
    const i = y * W + x; if (z[i] < -1e8) return 0; const g = o.flat ?? (1 - y / H) * .8 + (x / W) * .2, f = o.fade ? clamp((y / H - 1 + o.fade) / o.fade) : 0; if (f && bayer(x + x0, y + y0) < f * 1.05) return 0;
    const q = t[i]; return pick(c, g * 2.7 + (o.lift || 0) + [-.45, .3, 1, 1.7][q]);
  }); s.x = x0; s.y = y0; return s;
}
function plume(x, y, len, r, seed, bend = 1) { const R = rng(seed), out = []; for (let i = 0; i < 19; i++) { const u = i / 18, w = r * (.4 + u * 1.6), k = u * u * len; out.push([x - k * bend + (R() - .5) * w * .8, y - Math.sqrt(u) * len * .5 + (R() - .5) * w * .7, w * (.72 + R() * .4) * (u > .8 ? 1 - (u - .8) * 2.6 : 1)]); } return out; }
function bank(x, y, w, h, seed, n = 20) { const R = rng(seed), out = []; for (let i = 0; i < n; i++) { const u = ((i + .2 + R() * .6) / n * 2 - 1) * .92, e = Math.pow(1 - Math.abs(u), .7), r = 7 + h * .34 * e * (.6 + R() * .8); out.push([x + u * w / 2, y - R() * h * .75 * e - r * .3, r]); } return out; }
/** Tilted cymbal, conic shine. */
function cymbal(rx, ry, tilt, c) {
  const S = Math.ceil(rx) * 2 + 4, m = S / 2, ca = Math.cos(tilt), sa = Math.sin(tilt);
  const s = pixels(S, S, (x, y) => {
    const X = x + .5 - m, Y = y + .5 - m, u = (X * ca + Y * sa) / rx, v = (-X * sa + Y * ca) / ry, r = Math.hypot(u, v); if (r > 1) return Math.hypot(u, v - 2.2 / ry) <= 1 ? c[0] : 0;
    if (r < .22) return pick(c, 3 + (u * .8 - v) * 9); if (r < .27) return c[1];
    const a = Math.atan2(v, u), sh = Math.cos(a * 2 + .9) * 1.3 + Math.cos(a * 5 + 1) * .45, gr = Math.floor(r * rx / 5) % 3 === 0 ? -.7 : 0; return r > .955 ? c[5] : pick(c, 3 + sh + gr);
  }); s.m = m; return s;
}
/** Upright drum: x centre, y top of skin. */
function drum(p, x, y, w, h, c, hoop, skin, o = {}) {
  const e = o.e ?? Math.max(2, w * .13), hh = Math.max(2, h * .09); p.oval(x, y + h, w / 2, e, c[0]);
  for (let i = 0; i < w; i++) {
    const X = Math.round(x - w / 2) + i, u = (i + .5) / w * 2 - 1, d = Math.sqrt(1 - u * u) * e, t = u < -.86 ? 2 : u < -.3 ? 1 : u < .2 ? 2 : u < .4 ? 3 : u < .58 ? 4 : u < .85 ? 3 : 2, ht = Math.min(hoop.length - 1, u < -.4 ? 2 : u < .25 ? 3 : u < .7 ? 5 : 4);
    p.rect(X, y + d, 1, h, c[t]); p.rect(X, y + d, 1, hh, hoop[ht]); p.rect(X, y + d + h - hh, 1, hh, hoop[Math.max(1, ht - 1)]);
  }
  const n = o.lugs ?? 4; for (let i = 0; i < n; i++) { const u = Math.sin(((i + .5) / n - .5) * 2.6), X = x + u * w * .47, d = Math.sqrt(1 - u * u) * e; p.rect(X, y + d + h * .12, 1, h * .74, hoop[4] || hoop[2]); p.rect(X - 1, y + d + h * .28, 3, Math.max(2, h * .16), hoop[u > 0 ? 4 : 2] || hoop[2]); }
  p.oval(x, y, w / 2, e, hoop[2]); p.oval(x + .5, y, w / 2 - 1.6, e - 1, skin[1]); p.oval(x + w * .08, y - e * .1, w * .33, e * .6, skin[2]); if (o.glow) p.oval(x, y, w * .2, e * .4, o.glow);
}
function chain(p, x, y, n, c) { for (let i = 0; i < n; i++) { if (i & 1) p.rect(x, y + i * 3, 1, 4, c[3]); else { p.rect(x - 1, y + i * 3, 3, 4, c[2]); p.dot(x, y + i * 3 + 1, c[0]); p.dot(x, y + i * 3 + 2, c[0]); p.dot(x + 1, y + i * 3, c[4]); } } }
/** Riveted mechanical heart. b = half width in pixels. E ember ramp, M metal ramp for portholes. */
function heart(b, c, E, M) {
  const W = Math.ceil(b * 2.5), cx = W / 2, cy = W * .5, F = (X, Y) => { const q = X * X + Y * Y - 1; return Math.pow(Math.max(0, X * X * Y * Y * Y - q * q * q), .3); };
  const st = pixels(W, W, (x, y) => {
    let X = (x - cx) / b, Y = -(y - cy) / b + .1; const xx = X * .97 + Y * .2; Y = Y * .97 - X * .2; X = xx * (xx < 0 ? 1.04 : 1); const z = F(X, Y); if (z <= 0) return 0;
    const nx = (F(X + .03, Y) - z) / .03, ny = (F(X, Y + .03) - z) / .03, l = 1 / Math.hypot(nx, ny, .9), lam = ((-nx * LX + ny * LY) * l + .32 * l) * .55 + (X * .3 + Y * .42 + .12 + (X > 0 ? .1 * (1 - Math.hypot(X - .5, Y - .45)) : 0));
    for (const [ox, oy, r] of [[-.42, .3, .27], [.4, .34, .22], [.02, -.36, .24]]) { const d = Math.hypot(X - ox, Y - oy); if (d < r) { if (d > r * .8) return pick(M, 3 + ((X - ox) * LX - (Y - oy) * LY) / d * 2.4); return Math.abs(((X + Y * .2) * 9 + 20) % 1 - .5) < .13 && d < r * .78 ? E[0] : pick(E, 4.9 - d / r * 3.4); } if (d < r + .045) return c[0]; }
    const s1 = X * (1 + .35 * Y) - .02, s2 = Y - .02 + X * X * .35; if (Math.abs(s1) < .022 || Math.abs(s2) < .02 || Math.abs(Y + .62) < .016) return c[0];
    if ((Math.abs(s1 + .08) < .018 && y % Math.max(4, Math.round(b * .1)) < 1.5) || (Math.abs(s2 - .07) < .018 && x % Math.max(4, Math.round(b * .1)) < 1.5)) return pick(c, 3.2 + lam * 3.9);
    return pick(c, 1.35 + lam * 3.9);
  }); st.cx = cx; st.cy = cy; return st;
}
const stamp = (w, h, ax, ay, fn) => { const p = px(w, h); fn(p); p.ax = ax; p.ay = ay; return p; };
/** Place a stamp on a wrapping layer, optionally tilted (nearest neighbour). */
function put(p, s, x, y, ang = 0) { const W = p.w; for (const k of [-W, 0, W]) { if (x + k < -s.w - s.h || x + k > W + s.w + s.h) continue; if (!ang) p.draw(s, x + k - s.ax, y - s.ay); else { p.g.save(); p.g.translate(Math.round(x + k), Math.round(y)); p.g.rotate(ang); p.g.drawImage(s.c, -s.ax, -s.ay); p.g.restore(); } } }
function mistOver(p, y0, y1, col, max = 1, n = 9) { p.g.save(); p.g.globalCompositeOperation = 'source-atop'; for (let i = 0; i < n; i++) { const a = Math.round(lerp(y0, y1, i / n)), b = i === n - 1 ? p.h : Math.round(lerp(y0, y1, (i + 1) / n)); p.g.globalAlpha = max * Math.pow((i + 1) / n, 1.2); p.rect(0, a, p.w, b - a, col); } p.g.restore(); }
function dissolve(p, y0) { p.g.save(); p.g.globalCompositeOperation = 'destination-out'; for (let y = y0; y < p.h; y++) { const e = (y - y0 + 1) / (p.h - y0); for (let q = 0; q < 4; q++) if (bayer(q, y) < e) for (let x = q; x < p.w; x += 4) p.g.fillRect(x, y, 1, 1); } p.g.restore(); }

/* ---------- city parts, all built as stamps with base centre anchors ---------- */
function chimney(w, h, c, s, seed) {
  return stamp(w + 24, h + 12, w / 2 + 12, h + 2, p => {
    const x = w / 2 + 12, b = h + 2, t = 2; cyl(p, x, t + 6, b, w * .66, w, c); bricks(p, Math.round(x - w * .3), t + 20, Math.round(w * .6), h - 40, c, { bw: 7, bh: 4, seed, dens: .16 });
    for (const u of [0, .1, .46, .8]) { const y = Math.round(t + 6 + u * h), ww = lerp(w * .66, w, u) + (u < .05 ? 6 : 3), k = u < .05 ? 6 : 3; cyl(p, x, y, y + k, ww, ww, s); p.rect(x - ww / 2 + 1, y + k, ww - 2, 1, c[0]); } p.rect(x - w * .3, t + 4, w * .6, 2, c[0]);
  });
}
function block(w, h, c, s, seed, lit) {
  return stamp(w + 8, h + 12, w / 2 + 4, h + 10, p => {
    const x = 4, y = 10, r = Math.round(w * .2); p.rect(x, y, w, h, c[2]); p.rect(x, y, 3, h, c[1]); p.rect(x + w - r, y, r, h, c[3]); p.rect(x + w - 1, y, 1, h, c[4]); bricks(p, x + 4, y + 8, w - r - 6, h - 12, c, { seed, dens: .2 }); p.rect(x - 2, y, w + 4, 3, s[2]); p.rect(x - 2, y, w + 4, 1, s[4]); p.rect(x, y + 3, w - r, 2, c[1]);
    const n = Math.max(1, Math.floor((w - r) / 13)); for (let j = 0; j < Math.floor((h - 14) / 20); j++) for (let i = 0; i < n; i++) { if (hash(i, j, seed) < .4) continue; const X = x + 6 + i * 13, Y = y + 11 + j * 20; p.rect(X, Y, 6, 9, c[0]); p.rect(X + 1, Y - 1, 4, 1, c[0]); if (lit && hash(i, j, seed + 3) > .62) { p.rect(X + 1, Y + 1, 4, 7, lit); p.rect(X + 3, Y, 1, 9, c[0]); } }
    if (w > 40) { const X = Math.round(x + w * .25); p.rect(X, 2, 12, 8, s[2]); p.rect(X + 9, 2, 3, 8, s[3]); p.rect(X - 1, 1, 14, 2, s[4]); }
  });
}
function saw(n, tw, h, c, s, lit) {
  const w = n * tw; return stamp(w + 6, h + 34, w / 2 + 3, h + 32, p => {
    const y = 32, x = 3; p.rect(x, y, w, h, c[2]); for (let i = 0; i < n; i++) { const X = x + i * tw; p.poly([[X, y], [X + tw - 7, y - 26], [X + tw, y]], s[2]); p.poly([[X + tw - 7, y - 26], [X + tw, y], [X + tw - 9, y], [X + tw - 13, y - 17]], s[4]); if (lit) p.poly([[X + tw - 4, y - 8], [X + tw, y], [X + tw - 9, y], [X + tw - 10, y - 8]], lit); p.line(X, y, X + tw - 7, y - 26, s[4]); p.line(X + tw - 7, y - 26, X + tw - 1, y, s[5]); p.rect(X + tw - 1, y, 2, h, c[1]); }
    p.rect(x, y, w, 2, s[3]); p.rect(x, y + 2, w, 2, c[1]); p.rect(x + w - 5, y + 3, 5, h, c[3]);
    for (let i = 0; i < n; i++) if (i % 3 !== 1) { const X = x + i * tw + tw * .3; p.rect(X, y + 12, tw * .4, h, c[0]); p.oval(X + tw * .2, y + 12, tw * .2, 5, c[0]); } bricks(p, x + 2, y + 5, w - 8, h - 6, c, { seed: 4, dens: .15 });
  });
}
function ballTank(r, leg, s, b) {
  const S = r * 2 + 8; return stamp(S, S + leg, S / 2, S + leg - 2, p => {
    const x = S / 2, y = r + 4; for (const k of [-.72, -.25, .25, .72]) beam(p, x + k * r, y + r * .5, x + k * r * 1.1, S + leg, 4, s); beam(p, x - r * .8, y + r + leg * .5, x + r * .8, y + r + leg * .5, 2, s);
    p.draw(pixels(S, S, (X, Y) => { const a = (X - x) / r, d = (Y - y) / r, q = a * a + d * d; if (q > 1) return 0; const k = Math.sqrt(1 - q), v = a * .52 + d * -.62 + k * .5; return Math.abs(d - a * a * .1 - .1 * k) < .035 ? s[0] : pick(s, 1.1 + v * 4.3); }), 0, 0);
    p.rect(x - r * .98, y + 2, r * 1.96, 3, b[2]); p.rect(x + r * .3, y + 2, r * .45, 2, b[4]); p.rect(x - 5, 0, 10, 5, b[2]); p.rect(x + 1, 0, 4, 5, b[4]);
  });
}
function hammerTower(w, h, c, s, E, drop) {
  return stamp(w + 30, h + 14, w / 2 + 15, h + 12, p => {
    const x = w / 2 + 15, b = h + 12, y = Math.round(18 + h * drop); beam(p, x - w * .32, 18, x - w * .46, b, 9, s, { lattice: 14 }); beam(p, x + w * .32, 18, x + w * .46, b, 9, s, { lattice: 14 }); p.rect(x - 2, 20, 4, h * drop, s[1]); p.rect(x + 1, 20, 1, h * drop, s[4]);
    p.poly([[x - 13, y], [x + 13, y], [x + 20, y + 14], [x + 20, y + 42], [x - 20, y + 42], [x - 20, y + 14]], c[2]); p.poly([[x + 6, y], [x + 13, y], [x + 20, y + 14], [x + 20, y + 42], [x + 8, y + 42]], c[3]); p.rect(x - 20, y + 14, 8, 28, c[1]); p.rect(x - 21, y + 36, 42, 6, s[2]); p.rect(x + 6, y + 36, 15, 2, s[4]);
    p.rect(x - w * .5, 6, w, 14, c[2]); p.rect(x - w * .5, 6, w, 2, c[4]); p.rect(x + w * .3, 6, w * .2, 14, c[3]); p.rect(x - w * .5, 18, w, 2, c[0]); p.draw(gear(15, 10, { c: s }), x + w * .2, 0);
    p.rect(x - w * .5, b - 20, w, 20, c[2]); p.rect(x - w * .5, b - 20, w, 2, c[4]); p.rect(x - 16, b - 28, 32, 8, s[2]); p.rect(x - 16, b - 28, 32, 2, E || s[4]);
  });
}
const tomStand = (r, h, s, b, skin, E) => stamp(r * 2 + 20, h + 20, r + 10, h + 18, p => { const x = r + 10; beam(p, x, r * 1.1 + 10, x, h + 18, 7, s, { rivets: 12 }); drum(p, x, 4 + r * .3, r * 2, r * 1.15, b, s, skin, { e: r * .3, lugs: 5, glow: E }); });

/* ---------- skies and layers ---------- */
const skyRamp = (P, stage) => stage === 2 ? P.sky2 : stage === 0 ? P.sky0 : P.sky;
const mistCol = (P, stage) => [P.mist0, P.mist, P.mist2][stage];
function sky(P, stage, seed) {
  const S = skyRamp(P, stage), N = 21, C = Array.from({ length: N }, (_, i) => { const v = i / (N - 1) * 5, k = Math.min(4, Math.floor(v)); return mix(S[k], S[k + 1], v - k); }), m = mistCol(P, stage), D = Array.from({ length: 9 }, (_, i) => mix(m, stage === 2 ? P.abyss2 : P.abyss, Math.pow(i / 8, 1.2) * .8)), sx = 691, sy = stage === 2 ? 184 : 176, L = P.light, c1 = P.cloud[stage];
  const p = pixels(960, 540, (x, y) => {
    if (y > 389) { const v = (y - 389) / 151 * 8, i = Math.floor(v); return D[Math.min(8, i + (v - i > .5 + (bayer(x, y) - .5) * .5 ? 1 : 0))]; }
    const dx = x - sx, dy = (y - sy) * 1.15, d = Math.sqrt(dx * dx + dy * dy); let v = y / 389; v += Math.max(0, 1 - d / 330) * (stage === 2 ? .34 : .3) * (1 - v); v = clamp(v) * (N - 1); const i = Math.floor(v); return C[Math.min(N - 1, i + (v - i > .5 + (bayer(x, y) - .5) * .62 ? 1 : 0))];
  });
  if (stage < 2) {
    p.disc(sx, sy, 50, mix(S[3], L, .35)); p.disc(sx, sy, 43, L); p.disc(sx + 3, sy - 3, 37, '#fffbe4');
    // the steam bank
    const R = rng(seed + 5), a = [], lump = (x, y, w, h, n, r) => { for (let i = 0; i < n; i++) { const u = (i + .5) / n * 2 - 1, e = Math.sqrt(1 - u * u); a.push([x + u * w + (R() - .5) * 14, y - h * e * (.55 + R() * .45), r * (.45 + .55 * e) * (.8 + R() * .4)]); a.push([x + u * w * .9, y - h * e * R() * .5, r * (.8 + R() * .5)]); } };
    lump(300, 312, 150, 150, 9, 34); lump(178, 322, 150, 96, 9, 28); lump(262, 210, 78, 74, 6, 27); lump(60, 330, 130, 44, 7, 20); for (let i = 0; i < 20; i++) { const u = i / 19; a.push([240 - u * 215, 190 - u * 30 + R() * 6, 23 * (1 - u * .82)]); }
    let q = puffs(a, c1, { fade: .14, lift: .1 }); p.draw(q, q.x, q.y); q = puffs(bank(800, 338, 420, 95, seed + 8, 30), c1, { fade: .22, lift: -.2 }); p.draw(q, q.x, q.y);
    for (const [x, y, w] of [[604, 204, 150], [752, 156, 96], [660, 146, 58], [500, 92, 120], [856, 232, 84]]) { p.rect(x, y, w, 2, c1[3]); p.rect(x + 9, y - 1, w * .6, 1, c1[4]); p.rect(x + w * .2, y + 2, w * .55, 2, c1[2]); p.rect(x + w * .34, y + 4, w * .22, 1, c1[2]); }
  } else {
    // shock rings: the clouds have been drummed into ripples around the great drum
    const cx = 432, cy = 264; for (const [r, w, k] of [[500, 44, 2], [366, 27, 1]]) { const R = rng(seed + k * 7), a = [], n = 34 + k * 8; for (let i = 0; i < n; i++) { const u = i / (n - 1), t = Math.PI * (1.0 + u), g = .5 + .5 * Math.pow(Math.abs(Math.sin(u * 7.3 + k * 1.7)), .7); a.push([cx + Math.cos(t) * (r + (R() - .5) * w * .8), cy + Math.sin(t) * (r + (R() - .5) * w * .8) * .82, w * g * (.75 + R() * .4)]); } const q = puffs(a, c1, { lift: .15 }); p.draw(q, q.x, q.y); }
    p.disc(sx, sy, 62, mix(S[2], S[4], .45)); const cy1 = cymbal(58, 34, -.3, P.brass); p.draw(cy1, sx - cy1.m, sy - cy1.m);
  }
  return p;
}
const WX = 480; // the Great Wheel, layer x
function wheelLayer(P, stage, seed) {
  const W = 1600, TOP = 420, H = 600, p = px(W, H), m = mistCol(P, stage), k = stage === 2 ? .3 : .62, B = haze(P.brick, m, k), T = haze(P.steel, m, k), E = haze(P.ember, m, stage === 2 ? .05 : .42), G = haze(P.brass, m, stage === 2 ? .22 : .5);
  const cy = TOP + [70, 4, -118][stage], R = 178, hs = [.55, .85, 1.1][stage], S = 640, mm = S / 2;
  // distant ridge of works, long and low with one far mass
  const n = noise1(seed + 2, W / 40), F = haze(P.steel, m, stage === 2 ? .55 : .74); for (let x = 0; x < W; x++) { const i = Math.floor(x / 16), q = x % 16, far = Math.exp(-Math.pow((x - 1180) / 170, 2)), v = 22 + 20 * n(x / 40) + far * 96 + hash(i, seed) * 16 * (.4 + far), fl = hash(i, seed + 1) > .9 ? 26 * far + 8 : 0; p.rect(x, TOP - Math.round(v + (q > 5 && q < 10 ? fl : 0)), 1, H, F[2 + (q > 11 ? 1 : 0)]); }
  const disk = pixels(S, S, (x, y) => {
    const X = x + .5 - mm, Y = y + .5 - mm, r = Math.hypot(X, Y); if (r > R + 88) return 0; const a = Math.atan2(Y, X), lam = (X * LX + Y * LY) / (r || 1), t = (a / TAU + 1) % 1;
    if (r > R + 14) { // the city on the rim, radiating
      const q = t * 64, i = Math.floor(q), f = q - i, h0 = hash(i, seed, 7), big = Math.pow(.5 + .5 * Math.sin(t * TAU * 3 + 1.2), 1.4), ht = (8 + h0 * 20 + big * 36) * hs, e = r - R - 14, tan = LX * -Math.sin(a) + LY * Math.cos(a), side = (f - .5) * (tan > 0 ? 1 : -1) * 2;
      if (e > ht) return hash(i, seed, 8) > .74 && Math.abs(f - .5) < .15 && e < ht + 20 * hs ? (side > 0 ? B[3] : B[2]) : 0; if (e > ht - 2) return B[4];
      if (stage && e > 5 && Math.floor(e) % 9 < 4 && Math.abs(f - .5) > .12 && Math.abs(f - .5) < .28 && hash(i, Math.floor(e / 9), 3) > .7) return E[3]; return side > .55 ? B[4] : side > -.5 ? (h0 > .5 ? B[3] : T[3]) : B[2];
    }
    if (r > R) { const f = (t * 32) % 1; return f > .16 && f < .72 ? (r > R + 11 ? pick(T, 3 + lam * 2) : f > .6 || f < .24 ? T[2] : T[3]) : T[1]; }
    if (r > R * .9) { const e = R - r; if (e < 3) return pick(T, 2.8 + lam * 2.4); if (e > R * .1 - 3) return pick(T, 2.6 - lam * 2); return (t * 32) % 1 < .1 && Math.abs(e - R * .05) < 2 ? G[4] : pick(T, 2.6 + lam * .9); }
    const u = r / (R * .9);
    if (stage === 2) { const wob = u + .02 * Math.sin(a * 6); if (Math.abs((wob * 6) % 1 - .5) < .055) return mix(pick(P.drumhead, 5 - u * 4.6), P.ember[4], .35); const v = 5.4 - u * 5.4 + lam * u * 1.1, fr = v - Math.floor(v); return pick(P.drumhead, v + (fr > .75 && bayer(x, y) > .5 ? .3 : 0)); }
    // dormant or stirring face: brick terraces between spokes
    const sp = (t * 8 + [.1, .32][stage]) % 1, near = Math.min(sp, 1 - sp) * TAU / 8 * r; if (r < 34) return r > 30 ? pick(T, 2.6 + lam * 2.4) : r < 14 ? (stage ? E[3] : T[1]) : T[3]; if (near < 9) return near > 7 ? T[2] : pick(T, 3.2 + lam * .6);
    if (stage && r < 74) return r > 70 ? T[1] : pick(E, 3.4 - (r - 34) / 20); return Math.floor(r / 17) % 2 ? B[2] : (Math.floor(r) % 17 < 2 ? B[4] : B[3]);
  });
  p.draw(disk, WX - mm, cy - mm);
  if (stage === 2) { // arteries run from the heart to the hoop, then out through the city as chimneys
    const h = heart(74, haze(P.brick, P.ember[2], .1), P.ember, P.brass), ax = WX, ay = cy + 6, St = haze(P.steel, m, .16), v = (pts, w, c) => { for (let i = 1; i < pts.length; i++) beam(p, ax + pts[i - 1][0], ay + pts[i - 1][1], ax + pts[i][0], ay + pts[i][1], w, c); for (const q of pts.slice(1, -1)) p.disc(ax + q[0], ay + q[1], w / 2 + 2, c[3]); };
    v([[-24, -40], [-30, -104], [-70, -128], [-118, -216]], 20, St); v([[30, -46], [28, -92], [74, -118], [122, -208]], 17, St); v([[2, -40], [2, -262]], 24, haze(P.brick, m, .12)); for (const y of [-92, -140, -186, -232]) cyl(p, ax + 2, ay + y, ay + y + 7, 31, 31, P.brass);
    v([[-60, 10], [-116, 22], [-150, 70]], 11, St); v([[62, 14], [112, 6], [152, 52]], 11, St); p.draw(h, ax - h.cx, ay - h.cy);
  }
  mistOver(p, TOP - (stage === 2 ? 118 : 74), TOP + 24, m, stage === 2 ? .92 : .96); p.rect(0, TOP + 40, W, H, m); dissolve(p, H - 90); return { c: p, depth: .06, y: -TOP };
}
function cloudLayer(P, stage, seed) { const p = px(1400, 300), c = P.cloud[stage]; for (const [x, y, w, h, n, s] of [[210, 190, 300, 46, 24, 1], [820, 120, 200, 34, 17, 2], [1130, 230, 360, 50, 28, 3]]) { const q = puffs(bank(x, y, w, h, seed + s, n), c, { fade: .13 }); for (const k of [-1400, 0, 1400]) p.draw(q, q.x + k, q.y); } return { c: p, depth: .035, y: -330, drift: stage === 2 ? 7 : 3 }; }
/** In stage 2 the plain curls up away from the drum. */
const fold = (x, W, c, amt) => ({ y: amt * (.5 - .5 * Math.cos((x - c) / W * TAU)), a: Math.atan(amt * Math.PI / W * Math.sin((x - c) / W * TAU)) * -2.2 });
function townLayer(P, stage, seed) {
  const W = 1440, TOP = 400, H = 580, p = px(W, H), m = mistCol(P, stage), k = stage === 2 ? .36 : .5, B = haze(P.brick, m, k), T = haze(P.steel, m, k), G = haze(P.brass, m, k * .8), E = haze(P.ember, m, .25), lit = stage ? E[3] : 0, awake = stage === 2, F = x => awake ? fold(x, W, 520, 92) : { y: 0, a: 0 };
  const at = (s, x, dy = 0, tilt = 1) => { const f = F(x); put(p, s, x, TOP - f.y + dy + 8, f.a * tilt); }, smoke = (x, y, len, r, s, b) => { if (!stage) return; const f = F(x), q = puffs(plume(x + Math.sin(f.a) * -y, TOP + y - f.y, len, r, s, b), P.cloud[stage].map(c => mix(c, m, .3))); q.ax = 0; q.ay = 0; put(p, q, q.x, q.y); };
  smoke(170, -236, 150, 15, 11, .8); smoke(256, -268, 190, 19, 12, 1); smoke(1236, -160, 120, 12, 13, .9);
  at(chimney(30, 262 + stage * 6, B, T, 1), 256); at(chimney(24, 232, B, T, 2), 170); at(chimney(20, 168, T, B, 3), 213); if (stage) at(chimney(14, 118, B, T, 9), 128);
  at(block(96, 66, B, T, 4, lit), 206); at(block(44, 104, B, T, 5, lit), 292); if (awake) at(tomStand(46, 158, T, B, [G[2], G[4], G[5]], E[3]), 366); else at(ballTank(36, 26, T, B), 362);
  at(saw(5, 30, 26, B, T, lit), 478, 6); at(block(38, 46, B, T, 6, lit), 588, 4); at(block(120, 20, T, B, 7, 0), 690, 6);
  at(hammerTower(84, 206, B, T, lit, [.5, .22, .06][stage]), 960); at(block(66, 74, B, T, 8, lit), 1040); at(saw(3, 34, 40, B, T, lit), 1122); at(chimney(26, 152, B, T, 10), 1236); at(ballTank(24, 18, T, B), 1290); at(block(80, 30, B, T, 11, lit), 1372, 4); at(block(60, 22, T, B, 12, 0), 52, 6);
  if (awake) { at(tomStand(58, 176, T, B, [G[2], G[4], G[5]], E[3]), 1130, -40); const c1 = cymbal(92, 26, .2, G), c2 = cymbal(74, 20, -.26, G); c1.ax = c1.ay = c1.m; c2.ax = c2.ay = c2.m; put(p, c1, 176, TOP - 306); put(p, c2, 1262, TOP - 262); }
  const g = noise1(seed + 20, W / 60); for (let x = 0; x < W; x++) { const y = TOP - Math.round(F(x).y) - 2 - Math.round(4 * g(x / 60)); p.rect(x, y, 1, H, T[2]); p.rect(x, y, 1, 2, T[4]); if (awake) { if (x % 40 < 22) p.rect(x, y + 8, 1, 12, T[1]); p.rect(x, y + 26, 1, 2, T[1]); } }
  mistOver(p, TOP - 96, TOP + 34, m, .92); p.rect(0, TOP + 36, W, H, m); dissolve(p, H - 90); return { c: p, depth: .15, y: -TOP };
}
function worksLayer(P, stage, seed) {
  const W = 1600, TOP = 330, H = 520, p = px(W, H), m = mistCol(P, stage), k = stage === 2 ? .46 : .42, sh = mix(m, stage === 2 ? P.haze2 : P.haze, stage === 2 ? .4 : .55), B = haze(P.brick, sh, k), T = haze(P.steel, sh, k), G = haze(P.brass, sh, k), E = haze(P.ember, sh, .2), lit = stage ? E[3] : 0, awake = stage === 2, F = x => awake ? fold(x, W, 700, 64) : { y: 0, a: 0 }, at = (s, x, dy = 0, t = 1) => { const f = F(x); put(p, s, x, TOP - f.y + dy + 8, f.a * t); };
  // flywheel house
  const g1 = gear([78, 84, 92][stage], 22, { c: T, spokes: 6, rot: [.1, .4, .7][stage], rim: .76, dep: 9 }), g2 = gear(34, 12, { c: B, spokes: 4, rot: .3 + stage * .2 }); for (const [g, x, y] of [[g1, 322, [44, 60, 104][stage]], [g2, 424, [70, 92, 148][stage]]]) { g.ax = g.ay = g.m; put(p, g, x, TOP - F(x).y - y); } at(block(150, 40, B, T, 21, lit), 330, 4);
  // conveyor gantry up to the hopper
  const y0 = TOP - 26 - F(470).y, y1 = TOP - [150, 168, 190][stage] - F(790).y; if (awake) { beam(p, 462, y0 + 10, 430, y0 - 88, 17, T, { lattice: 18 }); } else beam(p, 470, y0, 790, y1, 17, T, { lattice: 18 }); for (const u of awake ? [] : [.24, .58, .86]) { const X = lerp(470, 790, u), Y = lerp(y0, y1, u); beam(p, X, Y + 8, X - 9, TOP + 20, 5, T); beam(p, X, Y + 8, X + 9, TOP + 20, 5, T); } for (let i = 1; i < 9; i++) if (hash(i, seed) > .35 && stage === 1) { const u = i / 9.3, X = lerp(470, 790, u), Y = lerp(y0, y1, u) - 12; p.disc(X, Y, 4, B[2]); p.rect(X, Y - 4, 3, 2, B[4]); }
  if (!awake) at(stamp(100, 230, 50, 228, q => {
    const h = 222 - [170, 188, 206][stage]; q.poly([[12, h], [88, h], [88, h + 44], [64, h + 76], [36, h + 76], [12, h + 44]], B[2]); q.poly([[68, h], [88, h], [88, h + 44], [64, h + 76], [58, h + 76], [68, h + 44]], B[3]); q.rect(12, h, 7, 44, B[1]); q.rect(8, h - 3, 84, 5, T[3]); q.rect(8, h - 3, 84, 1, T[5]); q.rect(12, h + 42, 76, 3, T[2]); q.rect(66, h + 42, 22, 1, T[4]); for (let i = 0; i < 7; i++) rivet(q, 18 + i * 11, h + 10, B); beam(q, 22, h + 48, 14, 230, 7, T, { lattice: 16 }); beam(q, 78, h + 48, 86, 230, 7, T, { lattice: 16 }); q.rect(44, h + 76, 12, 14, T[2]); q.rect(51, h + 76, 5, 14, T[4]);
  }), 800);
  at(block(92, 34, B, T, 23, lit), 902, 4);
  // boilers, then a crane
  at(stamp(196, 120, 98, 118, q => { for (const [x, y, w, h] of [[10, 58, 150, 44], [40, 20, 112, 38]]) { pipe(q, x + 8, y, w - 16, h, T); q.oval(x + w - 9, y + h / 2 - .5, 9, h / 2 - .5, T[3]); q.oval(x + 8, y + h / 2 - .5, 8, h / 2 - .5, T[1]); for (const u of [.2, .5, .78]) { q.rect(x + w * u, y - 1, 4, h + 2, B[2]); q.rect(x + w * u, y + 3, 4, h * .25, B[4]); } } for (const x of [30, 78, 130]) q.rect(x, 100, 12, 20, B[1]); q.rect(94, 6, 9, 15, B[2]); q.rect(99, 6, 4, 15, B[3]); q.rect(91, 4, 15, 3, B[4]); }), 1230);
  at(stamp(230, 240, 60, 238, q => { const y = 36 + (22 - stage * 4) * 3; beam(q, 60, 40, 60, 240, 13, B, { lattice: 18 }); beam(q, 20, 50, 214, 30, 9, B, { lattice: 14 }); q.line(60, 8, 210, 28, B[1]); q.line(60, 8, 24, 48, B[1]); beam(q, 60, 6, 60, 40, 7, B); q.rect(12, 50, 26, 22, T[2]); q.rect(30, 50, 8, 22, T[3]); q.rect(12, 50, 26, 2, T[4]); chain(q, 186, 36, 22 - stage * 4, T); q.rect(174, y, 25, 17, B[2]); q.rect(190, y, 9, 17, B[3]); q.rect(174, y, 25, 2, B[4]); }), 1408, 0, .6);
  if (awake) at(tomStand(52, 120, T, B, [G[2], G[4], G[5]], E[3]), 1060);
  const n = noise1(seed + 31, W / 80); for (let x = 0; x < W; x++) { const y = TOP - Math.round(F(x).y) - 4 - Math.round(7 * n(x / 80)); p.rect(x, y, 1, H, B[2]); p.rect(x, y, 1, 2, B[4]); p.rect(x, y + 2, 1, 5, B[3]); }
  mistOver(p, TOP - 110, TOP + 44, m, .9); p.rect(0, TOP + 50, W, H, m); dissolve(p, H - 90); return { c: p, depth: .27, y: -TOP };
}
function nearLayer(P, stage, seed) { // calm: a broken viaduct, slag, one great pipe
  const W = 1440, TOP = 150, H = 330, p = px(W, H), m = mistCol(P, stage), hz = mix(m, stage === 2 ? P.haze2 : P.haze, .7), c = haze(P.steel, hz, .5), b = haze(P.brick, hz, .54);
  const mound = (x, w, h, q) => { for (let i = -w; i < w; i++) { const u = i / w, y = h * (1 - Math.pow(Math.abs(u), 1.5)) + 3 * Math.sin(i * .09), X = ((x + i) % W + W) % W, lit = u > -.1 ? h * .5 * Math.pow(Math.max(0, Math.sin((u + .1) / 1.1 * Math.PI)), .8) + 4 * Math.sin(i * .21) : 0; p.rect(X, TOP + 24 - y, 1, H, q[2]); if (lit > 0) p.rect(X, TOP + 24 - y, 1, lit, q[3]); p.rect(X, TOP + 24 - y, 1, 2, u > -.2 ? q[4] : q[3]); } };
  p.rect(0, TOP + 26, W, H, c[2]); mound(1050, 250, 66, c); mound(1250, 170, 48, b); mound(60, 130, 40, c);
  p.rect(140, TOP - 52, 560, 90, b[2]); p.rect(136, TOP - 56, 552, 6, b[3]); p.rect(136, TOP - 57, 552, 2, b[4]);
  for (let i = 0; i < 6; i++) { const x = 190 + i * 92; p.g.globalCompositeOperation = 'destination-out'; p.rect(x - 32, TOP - 8, 64, 120, '#000000'); p.oval(x, TOP - 8, 32, 32, '#000000'); p.g.globalCompositeOperation = 'source-over'; for (let a = 0; a < 40; a++) { const t = Math.PI * (1 + a / 39); p.rect(x + Math.cos(t) * 33 - 1, TOP - 8 + Math.sin(t) * 33 - 1, 3, 3, a < 16 ? b[3] : b[1]); } p.rect(x - 34, TOP - 8, 3, 90, b[3]); }
  p.poly([[688, TOP - 58], [702, TOP - 58], [702, TOP + 60], [672, TOP + 60], [680, TOP + 4], [690, TOP - 20]], b[2]);
  pipe(p, 700, TOP + 6, 380, 20, c); for (const x of [716, 838, 1010]) { p.rect(x, TOP + 3, 7, 26, c[2]); p.rect(x, TOP + 5, 7, 7, c[4]); } if (stage) p.draw(gear(24, 12, { c, spokes: 5, rot: stage }), 900, TOP - 20);
  mistOver(p, TOP - 44, TOP + 62, m, 1, 11); p.g.save(); p.g.globalCompositeOperation = 'destination-over'; for (let i = 0; i < 8; i++) { p.g.globalAlpha = (i + 1) / 8; p.rect(0, TOP + 18 + i * 6, W, i === 7 ? H : 6, m); } p.g.restore(); dissolve(p, H - 90); return { c: p, depth: .44, y: -TOP };
}
const layers = (P, stage, seed) => [cloudLayer, wheelLayer, townLayer, worksLayer, nearLayer].map(f => f(P, stage, seed));

/* ---------- ground ---------- */
function ground(p, o) {
  const { x0, w, top, h, bottom, P, stage, seed } = o, B = P.brick, S = P.steel, G = P.brass, E = P.ember, I = P.ink, H = p.h, hi = [], lo = [], wy = y => y + top;
  for (let i = -2; i < w + 3; i++) { hi.push(Math.round(h(x0 + i)) + top); lo.push(Math.round(bottom(x0 + i) + 5 * Math.sin((x0 + i) * .07) + (hash(Math.floor((x0 + i) / 11), seed) - .5) * 16) + top); }
  p.rect(0, 0, w, H, B[3]);
  // value steps down the island: light brick, brick, oxblood, plum. Joins follow the courses.
  for (let j = -14; j < 60; j++) { const Y = wy(j * 6); for (let i = Math.floor(x0 / 12) - 1; i * 12 < x0 + w; i++) {
    const X = i * 12 - x0 + (j & 1 ? 6 : 0), v = j * 6 + 26 * (hash(i >> 2, j >> 1, seed + 1) - .5) + 18 * Math.sin(i * .3), t = v < 34 ? 3 : v < 92 ? 2 : v < 158 ? 1 : 0; if (t !== 3) p.rect(X, Y, 12, 6, B[t]);
    const r = hash(i, j, seed), g = hash(i >> 2, j >> 2, seed + 2), k = B[Math.max(0, t - 1)]; if (r < (g > .5 ? .5 : .08)) { p.rect(X, Y + 5, 11, 1, k); p.rect(X + 11, Y, 1, 6, k); if (r < .07) p.rect(X, Y, 10, 1, B[t + 1]); if (r > .43) p.rect(X, Y, 11, 5, k); }
  } }
  for (let k = Math.floor((x0 - 260) / 196); k * 196 < x0 + w + 200; k++) {
    const x = k * 196 - x0 + Math.round(hash(k, seed, 3) * 70), kind = (((k * 2 + (hash(seed, 4) * 5 | 0)) % 5) + 5) % 5;
    if (kind === 0) { // furnace arch
      const X = x + 60, Y = wy(62), on = stage > 0 || hash(k, 9) > .6; p.disc(X, Y, 31, B[1]); p.rect(X - 31, Y, 63, 34, B[1]); for (let a = 0; a < 11; a++) { const t = Math.PI * (1 + a / 10); p.disc(X + Math.cos(t) * 28, Y + Math.sin(t) * 28, 4, a < 4 ? B[2] : B[4]); p.dot(X + Math.cos(t) * 28 + 2, Y + Math.sin(t) * 28 - 2, B[5]); } p.disc(X, Y, 23, I); p.rect(X - 23, Y, 47, 32, I);
      if (on) { p.oval(X, Y + 32, 21, 26, E[0]); p.oval(X + 1, Y + 32, 16, 19, E[1]); p.oval(X + 2, Y + 33, 11, 12, E[2]); p.oval(X + 2, Y + 33, 6, 6, E[3]); } p.rect(X - 23, Y + 32, 47, 30, B[1]); for (let i = -2; i < 3; i++) p.rect(X + i * 9 - 1, Y - 18 + Math.abs(i) * 4, 2, 50 - Math.abs(i) * 4, I); p.rect(X - 30, Y + 30, 61, 5, S[2]); p.rect(X - 30, Y + 30, 61, 1, S[4]); p.rect(X - 30, Y + 35, 61, 2, I);
    } else if (kind === 1) { // buried gear
      const g = gear(40, 16, { c: [I, S[0], S[1], S[2], S[3], S[4]], spokes: 5, rot: hash(k, 5) * 3 + stage * .3, back: I }); p.draw(g, x + 30, wy(66) - g.m); if (stage === 2) p.disc(x + 30 + g.m, wy(66), 5, E[3]);
    } else if (kind === 2) { // pipe run dropping to the underside
      const X = x + 40; p.rect(X - 4, wy(26), 1, H, I); for (const [d, W, c] of [[0, 14, S], [20, 9, G]]) { cyl(p, X + d + W / 2, wy(28), H, W, W, c); p.rect(X + d - 1, wy(28), 1, H, I); p.rect(X + d + W, wy(28), 1, H, I); for (const y of [44, 96, 148]) { const Y = wy(y + d / 4); p.rect(X + d - 2, Y, W + 4, 5, c[2]); p.rect(X + d - 2, Y, W + 4, 1, c[4]); p.rect(X + d - 2, Y + 5, W + 4, 1, I); } } p.rect(X - 6, wy(24), 42, 6, S[1]); p.rect(X - 6, wy(24), 42, 1, S[3]);
    } else if (kind === 3) { // the big tuned drum let into the wall
      const X = x + 66, Y = wy(78), R = 44; p.draw(pixels(R * 2 + 5, R * 2 + 5, (a, b) => { const u = a - R - 2, v = b - R - 2, r = Math.hypot(u, v), l = (u * LX + v * LY) / (r || 1); if (r > R + 2) return 0; if (r > R + 1) return I; if (r > R - 6) { const t = (Math.atan2(v, u) / TAU + 1.03) * 10 % 1; return t < .22 ? pick(S, 3 + l * 2.4) : pick(G, 2.4 + l * 2.4); } if (r > R - 8) return I; return stage ? pick(E, 3.7 - r / 15 + l * .5) : pick(B, 2.4 - r / 30 + l * .8); }), X - R - 2, Y - R - 2); for (const d of [-10, 0, 10]) p.rect(X + d - 2, Y - 12 + Math.abs(d) * .5, 4, 24 - Math.abs(d), B[0]);
    } else { // a rest: two old arches, long since bricked up
      for (const [d, R, y] of [[52, 34, 74], [112, 22, 80]]) { const X = x + d, Y = wy(y); p.disc(X, Y, R, B[1]); p.rect(X - R, Y, R * 2 + 1, 38, B[1]); p.disc(X + 2, Y + 4, R - 5, B[2]); p.rect(X - R + 7, Y + 4, R * 2 - 9, 34, B[2]); for (let a = 1; a < 9; a++) { const t = Math.PI * (1 + a / 9); p.line(X + Math.cos(t) * (R - 5), Y + Math.sin(t) * (R - 5), X + Math.cos(t) * R, Y + Math.sin(t) * R, B[0]); } for (let i = 0; i < 9; i++) p.rect(X - R + 10 + hash(i, k, 21) * (R * 2 - 26), Y + 1 + (i % 6) * 6, 10, 5, B[1]); p.rect(X - R - 2, Y + 38, R * 2 + 5, 3, B[3]); p.rect(X - R - 2, Y + 41, R * 2 + 5, 1, B[0]); }
    }
  }
  // riveted deck, stepped with the walk surface
  for (let i = 0; i < w; i++) {
    const y = hi[i + 2], pl = (((x0 + i) % 48) + 48) % 48, z = pl % 12; p.rect(i, y, 1, 13, S[pl > 30 && pl < 42 ? 3 : 2]); p.rect(i, y + 9, 1, 4, S[1]); p.rect(i, y + 13, 1, 2, I); p.rect(i, y + 15, 1, 3, B[1]); if (!pl) p.rect(i, y + 2, 1, 11, S[0]); if (pl === 1) p.rect(i, y + 3, 1, 6, S[4]); if (z === 6) { p.rect(i, y + 5, 1, 2, S[5]); p.rect(i, y + 7, 1, 1, S[0]); } else if (z === 5) p.rect(i, y + 6, 1, 2, S[0]);
    p.rect(i, y, 1, 1, P.lip); p.rect(i, y + 1, 1, 2, pl > 26 && pl < 45 ? G[5] : G[4]); p.rect(i, y + 3, 1, 1, G[2]);
  }
  // silhouette, side faces and underside
  for (let i = 0; i < w; i++) {
    const y = hi[i + 2], b = lo[i + 2], l = hi[i + 1], r = hi[i + 3], bl = lo[i + 1], br = lo[i + 3]; if (r > y + 2) p.rect(i, y, 1, r - y, I); else if (hi[i + 4] > y + 2) p.rect(i, y + 3, 1, hi[i + 4] - y - 3, S[4]); if (l > y + 2) p.rect(i, y, 1, l - y, I);
    p.rect(i, b - 9, 1, 9, B[0]); p.rect(i, b - 4, 1, 4, I); if (b > bl + 1) p.rect(i, bl, 1, b - bl, I); if (b > br + 1) p.rect(i, br, 1, b - br, I); p.g.clearRect(i, 0, 1, y); p.g.clearRect(i, b, 1, H - b);
  }
  for (let k = Math.floor((x0 - 120) / 97); k * 97 < x0 + w + 40; k++) { // things that hang beneath
    const q = hash(k, seed, 12), X = k * 97 + Math.round(q * 50), b = Math.round(bottom(X)) + top - 12, i = X - x0; if (q < .4) { const n = 9 + Math.floor(q * 24), y = b + n * 3; chain(p, i, b, n, P.iron); p.rect(i - 5, y, 11, 9, I); p.rect(i - 4, y + 1, 9, 7, S[1]); p.rect(i + 1, y + 1, 4, 4, S[3]); }
    else if (q < .7) { p.rect(i - 7, b, 14, 26, I); cyl(p, i, b, b + 24, 12, 12, S); p.rect(i - 9, b + 14, 18, 5, I); p.rect(i - 8, b + 15, 16, 3, G[2]); p.rect(i + 2, b + 15, 5, 1, G[4]); }
  }
}

/* ---------- play-plane objects ---------- */
function deck(p, x, y, w, P) { const G = P.brass; p.rect(x, y, w, 1, P.lip); p.rect(x, y + 1, w, 2, G[4]); p.rect(x + w * .6, y + 1, w * .3, 1, G[5]); p.rect(x, y + 3, w, 1, G[2]); }
function platform(w, o) {
  const { P, stage, kind } = o, S = P.steel, B = P.brick, G = P.brass, E = P.ember, p = px(w + 32, 96), x = 16, y = 16, cx = Math.round(x + w / 2);
  if (kind === 'bounce') {
    drum(p, cx, y + 4, w, 16, B, G, P.skin, { e: 3, lugs: 5 }); p.g.clearRect(0, 0, w + 32, y); p.rect(x, y, w, 1, P.lip); p.rect(x, y + 1, w, 3, P.skin[2]); p.rect(x, y + 4, w, 1, P.skin[0]); p.rect(x - 1, y + 5, w + 2, 3, G[3]); p.rect(x + w * .55, y + 5, w * .35, 1, G[5]);
    for (const s of [-11, 0, 11]) for (let i = 0; i < 6; i++) { p.rect(cx + s - 4, 40 + i * 4, 8, 2, S[i & 1 ? 2 : 3]); p.rect(cx + s + (i & 1 ? -4 : 2), 41 + i * 4, 3, 2, S[4]); } p.rect(cx - 19, 63, 38, 6, S[2]); p.rect(cx - 19, 63, 38, 1, S[5]); p.rect(cx - 19, 67, 38, 2, S[1]);
  } else if (kind === 'perch') { p.rect(x, y, w, 7, S[2]); p.rect(x + w * .6, y, w * .4, 7, S[3]); deck(p, x, y, w, P); cyl(p, cx, y + 7, y + 20, 14, 10, S); cyl(p, cx, y + 20, y + 58, 6, 6, G); cyl(p, cx, y + 40, y + 48, 14, 14, B); p.poly([[cx - 6, y + 58], [cx + 6, y + 58], [cx, y + 72]], S[2]); p.poly([[cx + 1, y + 58], [cx + 6, y + 58], [cx, y + 72]], S[4]); }
  else if (kind === 'slab') {
    p.rect(x, y, w, 25, B[2]); p.rect(x, y + 14, w, 7, B[1]); for (let i = 0; i * 40 < w; i++) { const X = x + i * 40, W = Math.min(40, w - i * 40); p.rect(X, y + 4, 1, 17, B[0]); p.rect(X + 1, y + 4, 1, 17, B[4]); for (const [a, b] of [[6, 7], [W - 6, 7], [6, 17], [W - 6, 17]]) if (a > 0 && a < W) rivet(p, X + a, y + b, B); if (W === 40 && i % 2 === 1) { p.oval(X + 20, y + 12, 9, 5, P.ink); p.rect(X + 13, y + 16, 14, 1, B[4]); if (stage) p.oval(X + 20, y + 13, 5, 2, E[2]); } }
    p.rect(x + w * .52, y + 5, w * .2, 1, B[4]); deck(p, x, y, w, P); p.rect(x, y + 21, w, 1, G[2]); p.rect(x, y + 22, w, 2, G[3]); p.rect(x, y + 24, w, 1, P.lip); p.rect(x, y, 3, 25, G[2]); p.rect(x + w - 3, y, 3, 25, G[4]); p.rect(x, y, w, 1, P.lip);
  } else {
    p.rect(x, y, w, 12, S[2]); p.rect(x, y + 8, w, 4, S[1]); for (let i = 6; i < w - 3; i += 12) rivet(p, x + i, y + 6, S); for (let i = 24; i < w - 8; i += 36) p.rect(x + i, y + 4, 1, 8, S[0]); p.rect(x + w - 2, y + 3, 2, 9, S[4]); deck(p, x, y, w, P);
    const d = Math.min(26, 12 + w * .1); beam(p, x + 8, y + 14, cx - 7, y + 13 + d, 5, B); beam(p, x + w - 8, y + 14, cx + 7, y + 13 + d, 5, B); const g = gear(11 + stage, 10, { c: G, spokes: 4, rot: stage * .4, back: P.ink }); p.draw(g, cx - g.m, y + 12 + d - g.m); const n = 5 + (w % 5), e = y + 13 + n * 3; chain(p, x + 7, y + 13, n, P.iron); p.rect(x + 2, e, 11, 10, B[2]); p.rect(x + 8, e, 5, 10, B[3]); p.rect(x + 2, e, 11, 1, B[4]);
  }
  p.outline(P.ink); return p;
}
function growth(stage, o) {
  const { P } = o, S = P.steel, B = P.brick, G = P.brass, E = P.ember, p = px(72, 176), b = 160;
  if (!stage) { p.poly([[8, b], [16, b - 7], [26, b - 3], [32, b - 6], [46, b - 4], [56, b - 9], [64, b]], S[2]); p.poly([[44, b], [56, b - 9], [64, b]], S[4]); p.poly([[8, b], [16, b - 7], [20, b]], S[3]); p.rect(20, b - 2, 32, 2, E[1]); p.rect(26, b - 2, 20, 1, E[3]); p.outline(P.ink); return p; }
  const t = b - stage * 40; if (stage > 1) { const g = gear(stage === 3 ? 17 : 12, 11, { c: G, spokes: 4, rot: stage * .5, back: P.ink }); p.draw(g, 49 - g.m, b - 34 - g.m); } if (stage === 3) { const g = gear(10, 9, { c: S, spokes: 3 }); p.draw(g, 18 - g.m, b - 58 - g.m); }
  // telescoping piston under a drum
  const body = b - t - 20; for (let i = 0; i < stage; i++) { const y1 = b - 8 - (body - 6) * i / stage, y0 = b - 8 - (body - 6) * (i + 1) / stage, w = 26 - i * 5; cyl(p, 36, y0, y1, w, w, i & 1 ? S : B); if (!(i & 1)) bricks(p, Math.round(36 - w * .4), Math.round(y0) + 4, Math.round(w * .8), Math.round(y1 - y0) - 6, B, { bw: 8, bh: 5, seed: i, dens: .25 }); cyl(p, 36, y1 - 4, y1, w + 5, w + 5, G); p.rect(36 - w / 2, y0, w, 1, P.ink); }
  p.rect(17, b - 8, 38, 8, S[2]); p.rect(17, b - 8, 38, 1, S[4]); p.rect(42, b - 7, 13, 7, S[3]); p.rect(17, b - 2, 38, 2, S[1]); for (let i = 0; i < 4; i++) rivet(p, 21 + i * 10, b - 5, S); if (stage === 3) for (const x of [16, 53]) beam(p, x < 30 ? 27 : 45, b - 74, x + 1, t + 18, 3, S);
  drum(p, 36, t + 3, 40, 13, B, G, P.skin, { e: 3, lugs: 4 }); p.g.clearRect(0, 0, 72, t); p.rect(16, t, 40, 1, P.lip); p.rect(16, t + 1, 40, 2, P.skin[2]); p.rect(16, t + 3, 40, 1, P.skin[0]); p.rect(16, t + 4, 40, 2, G[3]); p.rect(38, t + 4, 14, 1, G[5]); p.outline(P.ink); return p;
}
function tower(o) {
  const { P, stage } = o, B = P.brick, S = P.steel, G = P.brass, p = px(56, 240); cyl(p, 28, 14, 236, 40, 40, B); bricks(p, 10, 20, 32, 210, B, { bw: 9, bh: 5, seed: 3, dens: .2 }); for (const y of [44, 92, 140, 188]) { cyl(p, 28, y, y + 7, 40, 40, S); p.rect(8, y + 7, 40, 1, P.ink); for (let i = 0; i < 5; i++) rivet(p, 12 + i * 8, y + 3, S); }
  cyl(p, 28, 0, 10, 42, 42, S); cyl(p, 28, 10, 15, 40, 40, G); p.rect(12, 0, 32, 3, P.ink); if (stage) p.rect(18, 1, 20, 2, P.ember[2]); cyl(p, 28, 226, 240, 40, 40, S); p.rect(8, 226, 40, 1, S[5]); for (let y = 24; y < 220; y += 6) if (y % 48 > 6) { p.rect(39, y, 7, 1, S[5]); p.rect(39, y + 1, 7, 1, B[0]); }
  p.disc(22, 118, 8, G[2]); p.disc(22, 118, 6, P.skin[2]); p.line(22, 118, 26, 114, P.ink); p.dot(18, 116, B[2]); p.g.clearRect(0, 0, 8, 240); p.rect(8, 0, 1, 240, P.ink); p.rect(9, 0, 1, 240, S[4]); p.rect(48, 0, 1, 240, P.ink); return p;
}
function hook(o) { const { P, stage } = o, S = P.steel, G = P.brass, p = px(40, 40), g = gear(13, 10, { c: P.brick, spokes: 0, hub: .5, back: P.brick[2] }); p.rect(17, 0, 6, 8, S[2]); p.rect(20, 0, 3, 8, S[4]); p.draw(g, 20 - g.m, 14 - g.m); p.disc(20, 14, 6, G[3]); p.disc(21, 13, 4, G[4]); p.disc(20, 14, 2, stage ? P.ember[3] : P.ink); p.ring(20, 29, 5, G[3], 2); p.ring(20, 29, 5, G[4], 1); p.outline(P.ink); return p; }

/* ---------- landmark: the Tuned Anvil ---------- */
function anvil(p, P) {
  const S = P.steel, G = P.brass, I = P.ink;
  p.poly([[96, 176], [282, 176], [282, 192], [256, 196], [240, 206], [222, 216], [216, 236], [226, 250], [250, 258], [250, 270], [110, 270], [110, 258], [134, 250], [144, 236], [138, 216], [122, 206], [98, 200], [66, 194], [40, 180], [38, 176]], S[2]);
  p.poly([[38, 176], [40, 180], [66, 194], [98, 200], [122, 206], [138, 216], [144, 236], [134, 250], [110, 258], [110, 270], [138, 270], [142, 256], [156, 238], [150, 214], [126, 198], [92, 190]], S[1]);
  p.poly([[200, 178], [282, 178], [282, 192], [256, 196], [240, 206], [222, 216], [216, 236], [226, 250], [250, 258], [250, 270], [218, 270], [214, 254], [202, 240], [204, 212], [220, 198], [226, 186]], S[3]); p.poly([[218, 258], [250, 258], [250, 260], [218, 261]], S[5]); p.line(217, 216, 211, 236, S[4], 2);
  p.rect(38, 172, 244, 6, S[4]); p.rect(38, 172, 244, 1, S[6]); p.rect(170, 173, 92, 2, S[5]); p.rect(38, 178, 244, 1, S[1]); // the face, then tuning tongues of falling length
  for (let i = 0; i < 7; i++) { const x = 112 + i * 17, l = 26 - i * 3; p.rect(x, 180, 2, l, I); p.rect(x + 2, 180, 1, l, S[4]); p.rect(x, 180 + l, 12, 2, I); p.rect(x + 5, 180 + l - 6, 4, 3, G[4]); p.rect(x + 5, 180 + l - 3, 4, 1, G[2]); }
  p.rect(262, 179, 5, 9, I); return p;
}
function mallet(p, x, y, P, hot) {
  const B = P.brick, G = P.brass, S = P.steel, E = P.ember; p.poly([[x - 28, y], [x + 28, y], [x + 44, y + 14], [x + 44, y + 48], [x + 36, y + 56], [x - 36, y + 56], [x - 44, y + 48], [x - 44, y + 14]], B[2]); p.poly([[x - 28, y], [x - 16, y], [x - 26, y + 14], [x - 26, y + 48], [x - 22, y + 56], [x - 36, y + 56], [x - 44, y + 48], [x - 44, y + 14]], B[1]);
  p.poly([[x + 12, y], [x + 28, y], [x + 44, y + 14], [x + 44, y + 48], [x + 36, y + 56], [x + 18, y + 56], [x + 20, y + 14]], B[3]); p.poly([[x + 12, y], [x + 28, y], [x + 44, y + 14], [x + 40, y + 14], [x + 26, y + 3], [x + 12, y + 2]], B[5]); p.rect(x + 42, y + 14, 2, 34, B[5]); p.rect(x - 45, y + 20, 90, 9, G[2]); p.rect(x - 45, y + 20, 90, 2, G[4]); p.rect(x + 14, y + 20, 24, 2, G[5]); p.rect(x - 45, y + 29, 90, 1, P.ink); for (let i = 0; i < 6; i++) rivet(p, x - 36 + i * 14, y + 25, G);
  p.rect(x - 37, y + 50, 74, 7, hot ? E[3] : S[2]); p.rect(x - 30, y + 55, 62, 2, hot ? E[4] : S[1]); if (!hot) p.rect(x + 8, y + 50, 26, 2, S[4]); for (let i = -1; i < 2; i++) p.rect(x + i * 7 - 2, y + 35 - (i ? 0 : 2), 4, 8 + (i ? 0 : 4), P.ink);
}
function plinth(p, P) { const B = P.brick, b = 320; p.poly([[56, b], [68, 288], [84, 288], [92, 268], [268, 268], [276, 288], [292, 288], [304, b]], B[2]); p.poly([[250, 268], [268, 268], [276, 288], [292, 288], [304, b], [266, b]], B[3]); p.poly([[56, b], [68, 288], [84, 288], [92, 268], [110, 268], [94, b]], B[1]); bricks(p, 98, 276, 154, 42, B, { seed: 5, dens: .3 }); p.rect(66, 287, 26, 2, P.brass[3]); p.rect(268, 287, 26, 2, P.brass[5]); }
function landmark(state, o) {
  const { P } = o, S = P.steel, B = P.brick, G = P.brass, E = P.ember, I = P.ink, p = px(360, 340), b = 320, cx = 180;
  if (state === 2) { // struck awake: frame flung open into a kit, anvil parted around a heart
    const halo = px(360, 340); for (const [r, n, c] of [[96, 40, E[3]], [124, 52, E[2]], [152, 60, E[1]]]) for (let i = 0; i < n; i++) if ((i + (r >> 3)) % 4 && i / n > .52 && i / n < .98) { const a = i / n * TAU, a2 = (i + .7) / n * TAU; halo.line(cx + Math.cos(a) * r, 176 + Math.sin(a) * r, cx + Math.cos(a2) * r, 176 + Math.sin(a2) * r, c, 2); }
    beam(p, 118, 276, 54, 92, 16, S, { lattice: 18 }); beam(p, 242, 276, 306, 92, 16, S, { lattice: 18 }); beam(p, 92, 206, 28, 190, 7, S); beam(p, 268, 206, 332, 190, 7, S); beam(p, 54, 92, 50, 58, 5, G); beam(p, 306, 92, 312, 46, 5, G); for (const x of [54, 306]) { p.disc(x, 96, 9, G[2]); p.disc(x + 1, 95, 6, G[4]); p.disc(x, 96, 2, I); }
    drum(p, 34, 166, 52, 40, B, G, P.skin, { e: 9, lugs: 4 }); drum(p, 326, 166, 52, 40, B, G, P.skin, { e: 9, lugs: 4 }); let c = cymbal(47, 15, .22, G); p.draw(c, 50 - c.m, 56 - c.m); c = cymbal(44, 14, -.26, G); p.draw(c, 313 - c.m, 46 - c.m);
    const a = anvil(px(360, 340), P), L = px(360, 340), R = px(360, 340); L.g.drawImage(a.c, 0, 0, 180, 340, 0, 0, 180, 340); R.g.drawImage(a.c, 180, 0, 180, 340, 180, 0, 180, 340); L.rect(174, 172, 6, 98, E[2]); L.rect(178, 172, 2, 98, E[4]); R.rect(180, 172, 6, 98, E[1]); R.rect(180, 172, 2, 98, E[3]);
    const turn = (s, ang, x, y, dx, dy) => { p.g.save(); p.g.translate(x + dx, y + dy); p.g.rotate(ang); p.g.drawImage(s.c, -x, -y); p.g.restore(); }; turn(L, -.3, 140, 268, -16, 2); turn(R, .3, 220, 268, 16, 2);
    for (const [x0, y0, x1, y1, w, q] of [[166, 176, 150, 128, 11, S], [184, 172, 184, 116, 13, B], [204, 178, 222, 132, 10, S]]) { beam(p, x0, y0, x1, y1, w, q); p.disc(x1, y1, w / 2 + 2, G[3]); p.disc(x1 + 1, y1 - 1, w / 2 - 1, G[5]); } const h = heart(47, B, E, G), hh = px(h.w, h.h); hh.draw(h, 0, 0); hh.outline(I); p.draw(hh, cx - h.cx, 212 - h.cy);
    plinth(p, P); p.rect(90, 266, 180, 3, G[4]); const d = pixels(76, 60, (x, y) => { const X = x - 37.5, Y = y - 36, r = Math.hypot(X, Y), l = (X * LX + Y * LY) / (r || 1); if (r > 37) return 0; if (r > 35) return I; if (r > 29) return pick(G, 2.8 + l * 2.6); if (r > 27.5) return I; return pick(E, 5 - r / 6.5 + l * .4); }); p.draw(d, cx - 38, b - 58); for (const k of [-7, 0, 7]) p.rect(cx + k - 1, b - 34 + Math.abs(k), 2, 18 - Math.abs(k), B[1]);
    p.rect(cx - 3, 0, 6, 26, S[1]); p.rect(cx, 0, 3, 26, S[4]); mallet(p, cx, 24, P, true); p.outline(I); p.g.globalCompositeOperation = 'destination-over'; p.draw(halo, 0, 0); p.g.globalCompositeOperation = 'source-over'; p.g.clearRect(0, b + 1, 360, 20); return p;
  }
  // gantry behind, with crown beam and flywheel
  for (const x of [92, 268]) { beam(p, x, 34, x, 276, 17, B); p.rect(x - 4, 60, 7, 200, B[1]); for (let y = 62; y < 250; y += 20) { p.line(x - 4, y, x + 2, y + 18, B[3], 2); rivet(p, x + 6, y + 4, B); } for (const y of [54, 262]) { p.rect(x - 12, y, 24, 7, S[2]); p.rect(x + 2, y, 10, 7, S[3]); p.rect(x - 12, y, 24, 1, S[5]); p.rect(x - 12, y + 7, 24, 1, I); } }
  p.rect(66, 22, 228, 26, S[2]); p.rect(66, 40, 228, 8, S[1]); p.rect(66, 20, 228, 2, S[5]); p.rect(66, 22, 228, 1, S[4]); p.rect(214, 24, 60, 3, S[3]); p.rect(66, 48, 228, 1, I); for (let i = 0; i < 19; i++) rivet(p, 72 + i * 12, 30, S); p.poly([[120, 21], [150, 8], [210, 8], [240, 21]], B[2]); p.poly([[196, 8], [210, 8], [240, 21], [212, 21]], B[4]); p.rect(148, 6, 64, 3, G[4]);
  const fly = gear(state ? 40 : 36, 18, { c: S, spokes: 5, rot: state * .5, rim: .76 }); p.draw(fly, 292 - fly.m, 58 - fly.m); p.disc(292, 58, 5, G[4]); p.disc(291, 59, 3, G[2]); chain(p, 60, 40, state ? 34 : 22, P.iron); const wy = 40 + (state ? 34 : 22) * 3; p.rect(47, wy, 27, 34, S[2]); p.rect(63, wy, 11, 34, S[3]); p.rect(47, wy, 27, 2, S[5]); p.rect(47, wy + 24, 27, 4, G[3]); p.disc(60, 38, 10, G[2]); p.disc(61, 37, 7, G[3]); p.disc(60, 38, 2, I);
  const hy = state ? 72 : 116; for (const x of [-14, 0, 14]) cyl(p, cx + x, 48, hy + 4, x ? 5 : 10, x ? 5 : 10, x ? G : S); mallet(p, cx, hy, P, state === 1); p.outline(I);
  plinth(p, P); p.rect(90, 268, 180, 4, S[2]); p.rect(90, 268, 180, 1, S[4]);
  p.oval(cx, b - 14, 26, 24, B[4]); p.rect(cx - 26, b - 14, 53, 14, B[4]); p.oval(cx, b - 12, 21, 20, I); p.rect(cx - 21, b - 12, 43, 12, I); if (state) { p.oval(cx, b - 2, 18, 17, E[1]); p.oval(cx + 1, b - 1, 13, 12, E[2]); p.oval(cx + 2, b, 7, 7, E[4]); } for (const k of [-10, 0, 10]) p.rect(cx + k - 1, b - 30 + Math.abs(k), 3, 40, I); p.rect(cx - 27, b - 14, 2, 14, B[2]);
  const an = anvil(px(360, 340), P); an.outline(I); p.draw(an, 0, 0); if (state) { p.rect(140, 169, 80, 3, E[2]); p.rect(150, 168, 60, 2, E[4]); } p.outline(I); p.g.clearRect(0, b + 1, 360, 20); return p;
}

/* ---------- props ---------- */
function props(o) {
  const { P, stage } = o, S = P.steel, B = P.brick, G = P.brass, E = P.ember, I = P.ink, K = P.iron, out = [], add = (w, h, weight, layer, sway, fn, light) => { const p = px(w, h); fn(p, w >> 1, h - 1); if (layer === 'back') p.outline(I); const q = { c: p, ax: w >> 1, ay: h - 1, weight, layer, sway }; if (light) q.light = light; out.push(q); };
  add(46, 96, 1, 'back', 0, (p, x, b) => { cyl(p, x, 26, b, 7, 9, S); cyl(p, x, b - 10, b, 20, 24, B); p.disc(x, 22, 19, S[1]); p.disc(x, 22, 18, G[3]); p.disc(x + 1, 21, 16, G[4]); p.disc(x, 22, 14, P.skin[1]); p.oval(x + 2, 19, 10, 9, P.skin[2]); for (let i = 0; i < 9; i++) { const a = Math.PI * (.8 + i * .175); p.rect(x + Math.cos(a) * 11, 22 + Math.sin(a) * 11, 2, 2, i > 6 ? B[2] : I); } const a = [-2.6, -1.2, -.2][stage]; p.line(x, 22, x + Math.cos(a) * 10, 22 + Math.sin(a) * 10, B[2], 2); p.disc(x, 22, 2, I); });
  add(76, 58, 1.2, 'back', 0, (p, x, b) => { drum(p, x - 18, b - 25, 30, 22, S, G, P.skin, { lugs: 3 }); drum(p, x + 18, b - 24, 32, 21, B, G, P.skin, { lugs: 4 }); drum(p, x + 2, b - 48, 28, 20, B, G, P.skin, { lugs: 3 }); });
  add(40, 92, 1.4, 'back', .1, (p, x, b) => { cyl(p, x - 6, 14, b, 5, 7, S); beam(p, x - 6, 14, x + 9, 8, 4, S); p.rect(x + 4, 8, 12, 3, G[3]); p.rect(x + 5, 11, 10, 12, E[3]); p.rect(x + 7, 12, 6, 9, E[4]); p.rect(x + 9, 11, 1, 12, B[1]); p.rect(x + 4, 22, 12, 2, G[2]); cyl(p, x - 6, b - 8, b, 15, 17, B); cyl(p, x - 6, 44, 48, 9, 9, G); }, { x: 29, y: 17, r: 34, colour: E[3] });
  add(72, 40, 1, 'back', 0, (p, x, b) => { p.poly([[2, b], [12, b - 14], [24, b - 18], [32, b - 30], [44, b - 33], [54, b - 20], [64, b - 13], [70, b]], K[1]); p.poly([[32, b - 30], [44, b - 33], [54, b - 20], [46, b - 16], [38, b - 21]], K[3]); p.poly([[54, b - 20], [64, b - 13], [70, b], [58, b - 6]], K[2]); p.poly([[12, b - 14], [24, b - 18], [28, b - 8], [16, b - 5]], K[2]); p.rect(40, b - 33, 6, 1, K[5]); if (stage) { p.poly([[26, b], [32, b - 9], [44, b - 10], [50, b]], E[1]); p.rect(34, b - 6, 9, 4, E[3]); } });
  add(66, 118, .7, 'back', 0, (p, x, b) => { beam(p, x - 19, 14, x - 22, b, 6, S); beam(p, x + 19, 14, x + 22, b, 6, S); const y = [52, 34, 18][stage]; cyl(p, x, 12, y + 6, 6, 6, G); p.rect(x - 13, y + 4, 26, 26, B[2]); p.rect(x + 4, y + 4, 9, 26, B[3]); p.rect(x - 13, y + 4, 5, 26, B[1]); p.rect(x - 13, y + 4, 26, 1, B[5]); p.rect(x - 14, y + 26, 28, 5, S[3]); p.rect(x - 26, 6, 52, 9, S[2]); p.rect(x - 26, 6, 52, 2, S[5]); p.rect(x - 24, b - 15, 48, 15, B[2]); p.rect(x + 10, b - 15, 14, 15, B[3]); p.rect(x - 24, b - 15, 48, 2, G[4]); p.rect(x - 11, b - 22, 22, 7, S[3]); p.rect(x - 11, b - 22, 22, 2, stage ? E[3] : S[5]); });
  add(68, 62, .8, 'back', 0, (p, x, b) => { const g = gear(30, 14, { c: S, spokes: 5, rot: .2 + stage * .4 }); p.draw(g, x - g.m, b - 21 - g.m); p.disc(x, b - 21, 4, G[4]); p.poly([[2, b], [12, b - 7], [30, b - 5], [44, b - 9], [60, b - 5], [66, b]], B[1]); });
  add(52, 74, 1, 'back', 0, (p, x, b) => { cyl(p, x, 22, b - 8, 38, 40, B); p.draw(pixels(40, 20, (X, Y) => { const a = (X - 19.5) / 19.5, d = (Y - 19) / 17, q = a * a + d * d; return q > 1 ? 0 : pick(B, 1.6 + (a * .5 - d * .6 + Math.sqrt(1 - q) * .5) * 3.2); }), x - 20, 4); cyl(p, x, 22, 27, 42, 42, G); cyl(p, x, 48, 52, 42, 42, G); cyl(p, x, b - 8, b, 32, 34, S); p.rect(x - 3, 1, 6, 6, G[3]); p.disc(x - 4, 38, 7, S[3]); p.disc(x - 4, 38, 5, stage ? E[3] : I); if (stage) p.disc(x - 3, 37, 3, E[4]); }, stage ? { x: 22, y: 38, r: 22, colour: E[3] } : null);
  add(58, 46, 1, 'back', 0, (p, x, b) => { cyl(p, x - 14, 12, b, 13, 13, S); p.rect(x - 14, 8, 30, 13, S[2]); p.rect(x - 14, 9, 32, 4, S[3]); p.rect(x - 14, 10, 32, 1, S[4]); p.rect(x - 14, 17, 32, 4, S[1]); p.oval(x + 18, 14, 4, 7, I); for (const y of [26, b - 5]) cyl(p, x - 14, y, y + 5, 18, 18, B); p.ring(x - 14, 7, 6, B[3], 2); p.rect(x - 15, 1, 3, 13, B[4]); });
  add(48, 40, .9, 'back', 0, (p, x, b) => { p.rect(4, b - 18, 40, 18, B[2]); p.rect(34, b - 18, 10, 18, B[3]); p.rect(4, b - 18, 40, 2, G[4]); p.rect(4, b - 9, 40, 1, B[0]); for (const [a, h, c] of [[11, 12, S], [19, 16, G], [28, 11, S], [36, 15, G]]) { p.rect(a, b - 18 - h, 2, h, G[2]); p.disc(a + 1, b - 16 - h, 4, c[2]); p.disc(a + 2, b - 17 - h, 2, c[4]); } });
  add(56, 112, .5, 'back', .25, (p, x, b) => { cyl(p, x, 22, b, 4, 5, G); beam(p, x, b - 22, x - 15, b, 3, S); beam(p, x, b - 22, x + 15, b, 3, S); const c = cymbal(25, 7, -.16, G); p.draw(c, x - c.m, 24 - c.m); p.rect(x - 1, 12, 3, 8, S[4]); });
  const dark = mix(I, P.steel[0], .25), dk2 = mix(I, P.steel[1], .45);
  add(120, 60, .8, 'front', 0, (p, x, b) => { const g = gear(38, 14, { c: [dark, dark, dark, dark, dk2, dk2], spokes: 5 }); p.draw(g, 14, b - 34); p.poly([[60, b], [70, b - 18], [92, b - 20], [112, b - 8], [119, b]], dark); });
  add(150, 40, .8, 'front', 0, (p, x, b) => { p.rect(0, b - 16, 150, 13, dark); p.rect(0, b - 16, 150, 1, dk2); for (const X of [22, 100]) { p.rect(X, b - 20, 9, 21, dark); p.rect(X, b - 20, 9, 1, dk2); } p.rect(60, b - 30, 6, 16, dark); p.oval(63, b - 32, 12, 3, dark); });
  return out;
}

/* ---------- inhabitants ---------- */
function folk(o) {
  const { P, stage } = o, S = P.steel, B = P.brick, G = P.brass, E = P.ember, I = P.ink, K = P.iron, fr = (n, w, h, fn) => Array.from({ length: n }, (_, i) => { const p = px(w, h); fn(p, i); p.outline(I); return p; });
  const stoker = fr(4, 30, 32, (p, i) => {
    const odd = i & 1, y = 2 + odd, s = [[-4, 4], [0, 1], [4, -4], [1, 0]][i]; for (const [k, c] of [[0, K[2]], [1, K[3]]]) { const X = 12 + k * 5 + s[k] * .6, up = odd && k === (i >> 1) ? 2 : 0; p.rect(X, 24, 3, 6 - up, c); p.rect(X, 28 - up, 5, 2, B[1]); }
    p.oval(15, y + 13, 9.5, 9, K[2]); p.oval(16.5, y + 10, 7, 5, K[3]); p.rect(11, y - 1, 8, 5, B[2]); p.rect(16, y - 1, 3, 5, B[3]); p.rect(9, y + 4, 12, 2, G[2]); p.rect(15, y + 4, 6, 1, G[4]); p.rect(10, y - 2, 10, 2, S[3]); // chimney-pot hat
    p.rect(14, y + 7, 9, 5, S[1]); for (const X of [14, 19]) { p.rect(X, y + 7, 4, 4, G[4]); p.rect(X + 1, y + 8, 2, 2, I); p.dot(X + 2, y + 8, E[4]); }
    p.rect(11, y + 13, 14, 9, B[2]); p.rect(19, y + 13, 6, 9, B[3]); p.rect(11, y + 13, 14, 2, G[4]); p.rect(11, y + 20, 14, 2, G[2]); for (const X of [13, 17, 21]) p.rect(X, y + 15, 1, 5, G[4]); // the belly is a drum
    p.line(8, y + 13, [6, 10, 15, 10][i], y + [18, 14, 11, 14][i], K[3], 2); p.disc([6, 11, 16, 11][i] + 1, y + [18, 13, 11, 13][i], 2, P.skin[2]);
  });
  const hat = fr(4, 28, 24, (p, i) => { const g = [0, 2, 5, 2][i], y = 14 - [0, 2, 3, 1][i]; for (const [x, k] of [[7, 0], [12, 1], [17, 0], [21, 1]]) p.line(x, y + 2, x + (x < 14 ? -2 : 2) + ((i + k) & 1), 22, K[3]); p.oval(14, y + 2, 11, 3, G[2]); p.rect(5, y + 4, 18, 1, G[1]); p.rect(9, y - g, 10, g + 2, I); if (g) { p.rect(11, y - g + 1, 2, 2, E[4]); p.rect(16, y - g + 1, 2, 2, E[4]); } p.oval(14, y - g - 1, 12, 3, G[3]); p.oval(16, y - g - 2, 7, 1.4, G[5]); p.oval(14, y - g - 4, 3, 2, G[4]); });
  const moth = fr(4, 30, 24, (p, i) => { const w = [-7, -2, 5, -1][i]; p.poly([[14, 12], [3, 11 + w], [6, 16 + w * .4], [14, 15]], S[3]); p.poly([[16, 12], [27, 11 + w], [24, 16 + w * .4], [16, 15]], S[4]); p.disc(7, 13 + w * .7, 2, G[3]); p.disc(23, 13 + w * .7, 2, G[4]); p.rect(13, 8, 5, 11, B[2]); p.rect(16, 8, 2, 11, B[3]); p.rect(13, 11, 5, 1, G[3]); p.rect(13, 15, 5, 1, G[3]); p.rect(14, 19, 3, 2, E[3]); p.dot(14, 9, E[4]); p.dot(17, 9, E[4]); p.line(13, 7, 11, 4, K[3]); p.line(17, 7, 20, 4, K[3]); });
  const kettle = fr(3, 34, 28, (p, i) => { const y = 8 + (i === 1 ? 1 : 0), m = [0, 5, 2][i]; p.rect(8, 23, 4, 4, K[2]); p.rect(21, 23, 4, 4, K[3]); p.draw(pixels(24, 18, (X, Y) => { const a = (X - 11.5) / 11.5, d = (Y - 5) / 12.5; return a * a + d * d > 1 || Y < 1 ? 0 : pick(S, 1.5 + (a * .55 - d * .5 + .4) * 3.4); }), 5, y); p.oval(17, y + 1, 12.5, 2.6, G[3]); p.oval(17, y, 10, 1.6, P.skin[2]); p.rect(19, y + 7, 2, i === 2 ? 1 : 3, E[4]); p.rect(24, y + 7, 2, i === 2 ? 1 : 3, E[4]); p.rect(21, y + 12, 4, 1, I); p.line(4, y + 6, 7, y - 5 + m, B[3], 1); p.disc(8, y - 5 + m, 2, B[4]); });
  return [{ frames: stoker, fps: 8, kind: 'walk', count: 4 + stage * 2, y: [0, 0], depth: .97, react: 'dance' }, { frames: hat, fps: 9, kind: 'hop', count: 2 + stage, y: [0, 0], depth: 1, react: 'scatter' }, { frames: moth, fps: 12, kind: 'fly', count: 3 + stage * 2, y: [-210, -110], depth: .85, react: 'scatter' }, { frames: kettle, fps: 4, kind: 'sit', count: 1 + stage, y: [0, 0], depth: .95, react: 'look' }];
}

export default {
  id: 'foundry', name: 'The Percussion Works', gravityWell: false, water: null, sun: { x: .72, y: .326, r: 46 }, weather: { kind: 'ember', density: .3, colour: '#ffb04a', wind: -14 },
  fit(f) { return clamp(.34 * f.drum + .26 * f.pulse + .2 * f.density + .16 * f.energy + .1 * (1 - f.tonal) + .04 * (f.bass || 0) - .06 * (f.lead || 0)); },
  palette(v = {}) {
    const d = (((v.key || 0) * 5) % 12 - 5.5) * 1.5 + (v.mode ? -4 : 3), t = c => hueTurn(c, d), warm = clamp((v.bright ?? .5) - .5, -.5, .5), r = a => a.map(t), sky = r(['#2d6a78', '#4f8f92', '#86b5a4', '#c3cba6', '#ecc796', '#efab84']).map(c => mix(c, warm > 0 ? '#fff0c8' : '#54607e', Math.abs(warm) * .3));
    const P = {
      ink: '#180f28', sky, fog: '#d3bd9f', mist: '#d2bfa4', rim: '#ffe9b0', light: '#fff0c0', shadow: '#33244e', abyss: '#3f5f70', accent: '#e0553f', accent2: '#2f9a90', haze: '#4f7480', haze2: '#6b4a78',
      brick: r(['#35152f', '#611f38', '#93303d', '#bf4b41', '#e07a50', '#f8b478', '#ffe2ac']), steel: r(['#11263c', '#1a4453', '#24686d', '#39928a', '#68bfa6', '#aee4c4', '#effde0']), brass: r(['#3f1f2e', '#75402e', '#ab6c31', '#dba043', '#f7d472', '#fff4bf']), iron: ['#1d1632', '#2f2748', '#473e62', '#6a607f', '#9a8fa8', '#d2c9cf'], ember: ['#7d1c2e', '#cc3f28', '#f67b2d', '#ffba45', '#fff3a8'],
      skin: ['#b98f7c', '#ead2a8', '#fff5d6'], lip: '#fff8d8', drumhead: r(['#8c3340', '#b84a42', '#d96b48', '#ee9a58', '#f9c878', '#ffe9ae']), mist0: '#c3bfb8', sky0: r(['#3d6482', '#6489a0', '#93afb4', '#bfcbc0', '#dfcfbf', '#e2bcaa']), sky2: r(['#1b2f52', '#3a3f6e', '#7a4a78', '#bf6070', '#ee9268', '#fbc983']), mist2: '#cb949c', abyss2: '#48305c',
    };
    P.cloud = [['#7894a6', '#93a9b2', '#b3c1bd', '#d6d6c8', '#f4ecd8'], ['#7a8f99', '#a49f9f', '#cfb29f', '#eecfa9', '#fff0ca'], ['#5b3f70', '#8b4c76', '#c26774', '#ee9a77', '#ffd49a']].map(r); return P;
  },
  sky, layers, ground, platform, growth, tower, landmark, props, hook, folk,
};
