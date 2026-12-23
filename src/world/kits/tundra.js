// THE QUIET. A snowfield at blue hour. Very little is here, and the little there is turns out to be asleep.
import { px, rgb, mix, hsl, hash, clamp, lerp, bayer, noise1 } from '../../art/px.js';

const TAU = Math.PI * 2, mod = (a, n) => ((a % n) + n) % n, ss = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const u32 = c => { const v = rgb(c); return ((255 << 24) | (v[2] << 16) | (v[1] << 8) | v[0]) >>> 0; };
const T = cols => cols.map(u32);
/** Tone from a ramp of packed colours, 0..1, dithered only close to the joins so clusters stay clean. */
const pick = (t, v, x, y, hard = 3) => { const n = t.length, f = clamp(v, 0, 0.9999) * n - 0.5, i = Math.floor(f), e = (f - i - 0.5) * hard + 0.5; return t[clamp(bayer(x, y) < e ? i + 1 : i, 0, n - 1)]; };
const spline = pts => {
  const N = pts.length, m = pts.map((_, k) => { const p = pts[Math.max(0, k - 1)], q = pts[Math.min(N - 1, k + 1)]; return (q[1] - p[1]) / (q[0] - p[0]); });
  return x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < N; i++) if (x <= pts[i][0]) { const a = pts[i - 1], b = pts[i], w = b[0] - a[0], u = (x - a[0]) / w, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * w * m[i - 1] + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * w * m[i]; } return pts[N - 1][1]; };
};
const wnoise = seed => { const n = noise1(seed, 4096); return x => n(x + 2048); };

/** Packed pixel buffer, wraps in x. */
class Buf {
  constructor(w, h) { this.w = w; this.h = h; this.a = new Uint32Array(w * h); }
  set(x, y, c) { if (y >= 0 && y < this.h) this.a[y * this.w + mod(x, this.w)] = c; }
  /** Dithered dissolve of the bottom n rows. */
  fadeBottom(n) { for (let y = this.h - n; y < this.h; y++) for (let x = 0; x < this.w; x++) if (bayer(x, y) < (y - this.h + n) / n) this.a[y * this.w + x] = 0; return this; }
  px() { const p = px(this.w, this.h), im = p.g.createImageData(this.w, this.h); new Uint32Array(im.data.buffer).set(this.a); p.g.putImageData(im, 0, 0); return p; }
}

/** A single mountain: ridge line falls from the summit, right side takes the light, flutes fan out of the peak. */
function peak(b, o) {
  const { x, top, wl, wr, base, pow = 0.85, cols, flute = 7, jag = 10, seed = 1, fog = 0 } = o, n1 = wnoise(seed), n2 = wnoise(seed + 7), n3 = wnoise(seed + 13), t = T(cols), H = base - top;
  const rid = []; for (let d = 0; d <= H; d++) rid[d] = n1(d / 34) * Math.min(26, d * 0.3) + n2(d / 9) * Math.min(6, d * 0.12) - d * 0.12;
  for (let i = -wl; i <= wr; i++) {
    const u = Math.abs(i) / (i < 0 ? wl : wr), y0 = Math.round(top + H * Math.pow(u, pow) + (n2(i / 11) * 0.6 + n3(i / 4) * 0.3) * jag * Math.min(1, Math.abs(i) / 14) * (1 - u));
    for (let y = y0; y < Math.min(base, b.h); y++) {
      const d = Math.max(1, y - top), s = i - rid[clamp(d, 0, H)], ang = (s + rid[clamp(d, 0, H)] * (1 - Math.exp(-Math.abs(s) / 26))) / (d + 16), k = ang * flute + n3(d / 33 + Math.floor(ang * flute) * 3.7) * 0.2, f = k - Math.floor(k), kk = Math.floor(k), c = hash(kk, seed), cut = hash(kk, seed + 2 + Math.floor((d + c * 70 + Math.abs(s) * 0.5) / 58)) > 0.42;
      let v = s > 0 ? 0.70 + (cut && f < 0.42 ? -0.3 : 0) + c * 0.12 : 0.25 + (cut && f > 0.7 ? 0.2 : 0) + c * 0.08;
      if (s > 0 && s < 2.5) v = 0.95; if (y - y0 < 2 && i > 0) v = Math.max(v, 0.85);
      v = lerp(v, 0.62, ss(d / H) * fog); b.set(x + i, y, pick(t, v, x + i, y, 4));
    }
  }
}
/** Snow drift with a crest function: faces that fall to the right are lit, the rest rolls into blue. */
function drift(b, f, cols, o = {}) {
  const { from = 0, to = b.w, fall = 90, bias = 0.5, gain = 0.09, crest = 0.16, seed = 3, streak = 0.1 } = o, t = T(cols), n = noise1(seed, b.w / 80), m = noise1(seed + 5, b.w / 40);
  for (let x = from; x < to; x++) {
    const y0 = Math.round(f(x)), sl = (f(x + 7) - f(x - 7)) / 14, nx = n(x / 80) * 5;
    for (let y = Math.max(0, y0); y < b.h; y++) {
      const d = y - y0, w = Math.sin(y * 0.11 + nx) * 0.5 + m((x + y * 2.2) / 40) * 0.5;
      const v = bias + sl * gain * 9 * Math.exp(-d / 38) + (d < 2 ? crest : 0) - (d / fall) * 0.1 + (w > 0.52 ? streak : 0) * Math.min(1, d / 14);
      b.set(x, y, pick(t, v, x, y, 4));
    }
  }
}

// ---- the sleeper: one drawing of a whale, 1000 long, used in the hill (calf) and under the ground (mother)
const wTop = spline([[-20, -8], [60, -24], [160, -40], [300, -74], [450, -120], [610, -152], [760, -160], [880, -142], [960, -98], [1000, -30]]);
const wBot = spline([[-20, 0], [60, 8], [160, 24], [300, 58], [450, 96], [610, 126], [790, 130], [910, 96], [978, 40], [1000, -22]]);
const wMouth = spline([[690, 58], [730, 40], [790, 8], [860, -22], [930, -34], [1000, -28]]);
/** 0 outside, 1 back, 2 rim, 3 belly, 4 groove, 5 eye, 6 mouth, 7 light spots, 8 flipper, 9 flipper rim, 10 staff line. e = pixel size in whale units */
function whale(X, Y, e) {
  if (X < -20 || X > 1000 || Y < -170 || Y > 330) return 0;
  const fx = (X - 560) * 0.62 - (Y - 96) * 0.78, fy = (X - 560) * 0.78 + (Y - 96) * 0.62 + 6, fl = -fx / 210, fw = 34 * Math.sin(Math.PI * Math.pow(clamp(fl, 0, 1), 0.55)) + 3;
  if (fl > 0 && fl < 1 && Math.abs(fy + fl * fl * 22) < fw) return Math.abs(fy + fl * fl * 22) > fw - e * 1.5 ? 9 : 8;
  const t = wTop(X), b = wBot(X); if (Y < t || Y > b) return 0;
  const ex = X - 742, ey = Y + 6 - (1 - (ex / 30) ** 2) * 13; if (Math.abs(ex) < 30 && Math.abs(ey) < e * 1.3) return 5;
  if (Math.abs(ex) < 26 && Math.abs(ex) % 13 < e && ey > 0 && ey < 11) return 5;
  if (Y < t + e * 2) return 2;
  if (X > 690) { const m = wMouth(X); if (Math.abs(Y - m) < e) return 6; if (Y > m) { const k = (Y - m) / (b - m + 1) * 9; return k - Math.floor(k) < 0.24 ? 4 : 3; } }
  const m = lerp(58, 44, clamp((690 - X) / 330, 0, 1)); if (X > 400 && Y > m + (690 - X) * 0.05) { const k = (Y - m) / (b - m + 1) * 9; return X > 470 + hash(Math.floor(k), 3) * 90 && k - Math.floor(k) < 0.24 ? 4 : 3; }
  if (X > 90 && X < 690) { // along the flank, five lines and the notes that lie on them
    const g = 9 * clamp((b - t) / 190, 0.45, 1), l = x => { const t2 = wTop(x); return t2 + (wBot(x) - t2) * 0.36 + Math.sin(x / 70) * 8; }, q = Math.floor(X / 46), sx = q * 46 + 12 + hash(q, 5) * 22, no = Math.floor(hash(q, 8) * 9) - 4;
    if (hash(q, 9) > 0.25 && Math.hypot((X - sx) * 0.8, Y - l(sx) - no * g / 2) < g * 0.52) return 7; const k = (Y - l(X)) / g, r = Math.round(k); if (Math.abs(r) < 3 && Math.abs(k - r) * g < e * 0.5) return 10;
  }
  return 1;
}

// ---- colour sets per stage
const memo = new Map();
function K(P, stage) {
  const key = P.ink + P.aurA + P.sky[4] + stage; let k = memo.get(key); if (k) return k;
  const H = P.H, a = P.aurA, g = stage === 2 ? 0.2 : stage === 1 ? 0.05 : 0, tint = (c, m = 1) => mix(c, stage === 2 ? mix(a, '#0a3a6a', 0.35) : a, g * m), r = (list, m) => list.map(c => tint(hsl(...c), m));
  const dk = stage === 2 ? 0.86 : 1, L = l => l * dk;
  k = {
    far: r([[H + 4, 0.36, L(0.52)], [H + 4, 0.38, L(0.57)], [H + 6, 0.42, L(0.63)], [H + 10, 0.46, L(0.69)], [H + 20, 0.5, L(0.76)]]),
    mid: r([[H, 0.4, L(0.40)], [H, 0.4, L(0.46)], [H + 2, 0.42, L(0.53)], [H + 4, 0.46, L(0.63)], [H + 8, 0.55, L(0.74)], [H + 16, 0.6, L(0.82)]]),
    hill: r([[H - 2, 0.42, L(0.44)], [H, 0.43, L(0.51)], [H, 0.46, L(0.59)], [H + 3, 0.5, L(0.68)], [H + 8, 0.58, L(0.77)], [H + 14, 0.65, L(0.84)]]),
    near: r([[H - 2, 0.42, L(0.52)], [H - 2, 0.45, L(0.57)], [H, 0.48, L(0.62)], [H + 2, 0.52, L(0.68)], [H + 6, 0.56, L(0.73)]]),
    close: r([[H - 4, 0.44, L(0.46)], [H - 3, 0.45, L(0.505)], [H - 2, 0.47, L(0.55)], [H, 0.5, L(0.6)], [H + 3, 0.54, L(0.66)]]),
    snow: r([[H - 2, 0.52, 0.5], [H - 4, 0.6, 0.64], [H - 6, 0.68, 0.77], [H - 10, 0.8, 0.88], [H - 10, 1, 0.965]], stage === 2 ? 0.8 : 1),
    ice: stage === 2 ? ['#0b1f4c', '#10376c', '#165a8c', '#2389a8', '#55c8c4', '#b9f7e2', '#f2fff6'].map(c => mix(c, a, 0.1)) : r([[H - 2, 0.55, 0.2], [H - 6, 0.52, 0.3], [H - 12, 0.5, 0.42], [H - 18, 0.52, 0.56], [H - 24, 0.6, 0.71], [H - 30, 0.75, 0.86], [H - 30, 1, 0.96]]),
    rock: r([[H + 6, 0.42, 0.14], [H + 4, 0.38, 0.2], [H + 2, 0.34, 0.27], [H, 0.32, 0.36], [H - 2, 0.34, 0.47]]),
    warm: ['#a8453f', '#ff9a4a', '#ffd27a', '#fff3c0'], fog: tint(P.fog), ink: P.ink,
  };
  memo.set(key, k); return k;
}

// ---- sky
/** Luminous ribbon accumulated along a folded path: folds brighten by themselves. */
function glowRibbon(acc, acB, W, H, o) {
  const { x0, x1, y, amp, fold, len, gain, seed } = o, n = wnoise(seed), m = wnoise(seed + 3), N = 2600;
  for (let i = 0; i < N; i++) {
    const s = i / N, q = s * 17, X = Math.round(lerp(x0, x1, s) + Math.sin(q * 1.3 + n(q / 3) * 3) * fold + n(q) * fold * 0.7), Y = y + amp * Math.sin(s * 4.4 + seed) + n(q / 2 + 40) * amp * 0.45 + Math.cos(q * 1.3 + n(q / 3) * 3) * 17, ray = 0.5 + 0.5 * m(s * 210), L = len * (0.55 + 0.6 * ray), env = Math.min(1, s * 5, (1 - s) * 5) * gain * (0.45 + ray * 0.75);
    if (X < 0 || X >= W) continue; for (let k = -7; k < L; k++) { const yy = Math.round(Y - k); if (yy >= 0 && yy < H) { const e = env * (k < 0 ? 1 + k / 7 : Math.pow(1 - k / L, 1.5)), up = ss((k / L - 0.12) / 0.6); acc[yy * W + X] += e * (1 - up); acB[yy * W + X] += e * up; } }
  }
}
function sky(P, stage, seed) {
  const W = 960, H = 540, HY = 389, b = new Buf(W, H), S = stage === 2 ? P.sky2 : P.sky, N = 20, base = [];
  for (let i = 0; i < N; i++) { const f = i / (N - 1) * (S.length - 1), j = Math.min(S.length - 2, Math.floor(f)); base.push(mix(S[j], S[j + 1], f - j)); }
  const tab = c => base.map(s => [0, 1, 2, 3, 4, 5].map(l => u32(mix(s, c, l * 0.155)))), tA = tab(P.aurA), tB = tab(P.aurB), tM = tab(stage === 2 ? mix(P.aurL, P.aurB, 0.45) : mix(P.moon, P.sky[4], 0.4)), acc = new Float32Array(W * H), acB = new Float32Array(W * H);
  if (stage < 2) { glowRibbon(acc, acB, W, H, { x0: -60, x1: 620, y: stage ? 196 : 176, amp: 40, fold: 34, len: stage ? 165 : 118, gain: stage ? 0.2 : 0.13, seed: 4 }); if (stage) glowRibbon(acc, acB, W, H, { x0: 380, x1: 1040, y: 104, amp: 26, fold: 40, len: 100, gain: 0.14, seed: 9 }); }
  else glowRibbon(acc, acB, W, H, { x0: -80, x1: 1050, y: 250, amp: 40, fold: 40, len: 240, gain: 0.12, seed: 4 });
  const blur = (a, r) => { const t = new Float32Array(W); for (let y = 0; y < 330; y++) { const o = y * W; let q = 0; for (let x = -r; x < W; x++) { if (x + r < W) q += a[o + x + r]; if (x - r - 1 >= 0) q -= a[o + x - r - 1]; if (x >= 0) t[x] = q / (2 * r + 1); } a.set(t, o); } };
  for (const a of [acc, acB]) { blur(a, 4); blur(a, 2); }
  const mx = 706, my = 104, n = wnoise(seed & 1023);
  for (let y = 0; y < H; y++) {
    const g = y <= HY ? Math.pow(y / HY, 1.12) : 1 - (y - HY) / 420, vi = g * (N - 1), i0 = Math.floor(vi), e = (vi - i0 - 0.5) * 2.4 + 0.5;
    for (let x = 0; x < W; x++) {
      const by = bayer(x, y), i = Math.min(N - 1, by < e ? i0 + 1 : i0), aA = acc[y * W + x], aB = acB[y * W + x], a = aA + aB, d = Math.hypot(x - mx, y - my);
      let m = clamp(1 - (d - 17) / 80, 0, 1) ** 2 * 2.6; const hr = Math.abs(d - 118); if (hr < 5) m += (1 - hr / 5) * (0.75 + 0.5 * n(Math.atan2(y - my, x - mx) * 5)); else if (d < 113) m -= 0.2; if (stage === 2) m *= 1.3;
      const A = a * 5, tb = A > m ? (aB / (a + 1e-6) > 0.25 + by * 0.5 ? tB : tA) : tM, l = clamp(Math.max(A, m), 0, 5), li = Math.floor(l); b.a[y * W + x] = tb[i][Math.min(5, by < (l - li - 0.5) * 1.8 + 0.5 ? li + 1 : li)];
    }
  }
  const p = b.px();
  for (let i = 0; i < 62; i++) { const x = Math.floor(hash(i, 21) * W), y = Math.floor(hash(i, 22) ** 1.6 * 235), z = hash(i, 23), s = base[Math.floor(y / 21)]; if (Math.hypot(x - mx, y - my) < 60) continue; p.dot(x, y, mix(s, P.moon, z > 0.7 ? 0.85 : 0.42)); if (z > 0.955) { const c = mix(s, P.moon, 0.4); p.dot(x - 1, y, c).dot(x + 1, y, c).dot(x, y - 1, c).dot(x, y + 1, c); } }
  // a gibbous moon with soft maria
  p.disc(mx, my, 16, mix(P.moon, S[3], 0.32)); p.disc(mx + 2, my - 1, 14, P.moon); const mc = mix(P.moon, S[3], 0.18); p.oval(mx - 3, my - 5, 5, 3, mc).oval(mx + 5, my + 3, 4, 3, mc).oval(mx - 5, my + 5, 3, 2, mc).oval(mx + 6, my - 7, 2, 1, mc);
  // long bars of cloud low in the clear air
  const bar = (x, y, w, h, c, c2) => { for (let j = 0; j < h; j++) { const u = 1 - Math.abs((j - h * 0.4) / (h * 0.62)) ** 1.6; p.rect(x + w * (1 - u) * 0.5 + n(j + x) * 16, y + j, w * u, 1, j < 1 ? c2 : c); } };
  bar(520, 292, 330, 6, mix(S[4], S[3], 0.45), mix(S[5], S[4], 0.4)); bar(610, 304, 150, 3, mix(S[4], S[3], 0.3), S[5]); bar(60, 322, 210, 4, mix(S[5], S[4], 0.6), S[5]);
  return p;
}

// ---- pianos that are cliffs
function upright(p, cx, by, a, z, C, stage, P, melt = 1) {
  const ca = Math.cos(a), sa = Math.sin(a), R = (u, v) => [cx + (u * ca + v * sa) * z, by - (v * ca - u * sa) * z], q = (u0, v0, u1, v1, c) => p.poly([R(u0, v0), R(u1, v0), R(u1, v1), R(u0, v1)], c), [d0, d1, m, l, l2, s] = C;
  p.poly([R(100, -30), R(136, -10), R(136, 176), R(100, 188)], l); p.poly([R(118, -20), R(136, -10), R(136, 176), R(118, 182)], l2); for (let i = 0; i < 6; i++) { const v = 20 + i * 27; p.poly([R(100, v), R(118 + hash(i, 4) * 16, v + 8), R(118 + hash(i, 4) * 10, v + 11), R(100, v + 6)], m); }
  q(-100, -30, 100, 188, d1); q(-100, -30, 100, 66, d0); q(-90, 106, -8, 178, d0); q(4, 106, 90, 178, d0); q(-88, 106, -8, 175, mix(d0, d1, 0.5)); q(6, 106, 90, 175, mix(d0, d1, 0.5)); q(-100, 98, 100, 101, m); q(97, 66, 100, 188, m);
  for (let i = 0; i < 9; i++) { const u = -86 + i * 20 + hash(i, 9) * 8, v = 112 + hash(i, 5) * 40; if (u > -14 && u < 6) continue; q(u, v, u + 2, v + 16 + hash(i, 6) * 20, m); }
  p.poly([R(-108, 186), R(108, 186), R(142, 176), R(142, 182), R(110, 194), R(-108, 194)], m); // lid
  // keys, and the water that ran off them and froze
  q(-108, 66, 108, 76, m); p.poly([R(108, 66), R(142, 78), R(142, 96), R(108, 76)], l2);
  for (let i = 0; i < 21; i++) {
    const u = -105 + i * 10; q(u, 76, u + 10, 98, l2); q(u, 76, u + 1.2, 98, m); q(u + 1.2, 76, u + 9, 79, s); const L = Math.max(0, 62 * Math.sin(i * 0.42 + 0.4) ** 2 + hash(i, 31) * 34 - 12) * melt;
    if (L > 6) { p.poly([R(u + 1, 78), R(u + 9.6, 78), R(u + 7.6, 78 - L * 0.7), R(u + 5, 78 - L), R(u + 2.6, 78 - L * 0.6)], l); p.poly([R(u + 6, 78), R(u + 9.6, 78), R(u + 7.6, 78 - L * 0.7), R(u + 6, 78 - L * 0.8)], l2); }
  }
  for (let i = 0; i < 20; i++) if ([1, 1, 0, 1, 1, 1, 0][i % 7]) { const u = -95 + i * 10; q(u - 3, 84, u + 3, 99, d0); q(u + 1.4, 85, u + 3, 99, stage === 2 ? P.aurA : d1); }
  const cap = (u0, u1, v, h, sd) => { const n = wnoise(sd); for (let u = u0; u < u1; u += 0.8) { const e = Math.min(1, (u - u0) / 14, (u1 - u) / 14), H = h * (0.55 + 0.45 * e) + n(u / 16) * 3, dr = 3 + n(u / 9) * 4, A = R(u, v + H), B = R(u, v - Math.max(0, dr)); p.rect(A[0], A[1], 2, B[1] - A[1], l2); p.rect(A[0], A[1], 2, 2, s); } };
  cap(-112, 112, 194, 13, 5); cap(-108, -30, 97, 5, 8);
}
function grand(p, cx, by, a, z, C, stage, P) {
  const ca = Math.cos(a), sa = Math.sin(a), R = (u, v) => [cx + (u * ca + v * sa) * z, by - (v * ca - u * sa) * z], g = (pts, c) => p.poly(pts.map(q => R(...q)), c), [d0, d1, m, l, l2, s] = C;
  g([[-128, 84], [-70, 206], [-20, 226], [60, 214], [122, 170], [168, 150], [150, 110], [90, 84]], d1); g([[-128, 84], [-70, 206], [-64, 206], [-108, 92], [60, 92], [90, 84]], m); g([[-20, 226], [60, 214], [122, 170], [168, 150], [166, 145], [120, 163], [58, 206], [-20, 218], [-70, 199], [-70, 206]], l2);
  for (let i = 0; i < 7; i++) { const u = -84 + i * 32 + hash(i, 2) * 12, v = 178 - Math.abs(i - 2) * 9; g([[u, 100], [u + 26, v], [u + 30, v], [u + 5, 100]], i % 3 ? mix(d1, m, 0.4) : m); }
  g([[-128, 78], [150, 78], [150, 92], [-128, 92]], d0); for (let i = 0; i < 22; i++) g([[-110 + i * 11.4, 78], [-109 + i * 11.4, 78], [-96 + i * 9.6, 92], [-97 + i * 9.6, 92]], stage === 2 ? P.aurA : stage ? l : m); // strings
  g([[70, 78], [76, 78], [104, 170], [99, 172]], l); // prop
  g([[-140, 40], [120, 40], [158, 52], [170, 66], [158, 78], [-140, 78]], m); g([[-140, 40], [120, 40], [158, 52], [165, 60], [-140, 52]], d1); g([[128, 42], [158, 52], [170, 66], [158, 78], [134, 78]], l); g([[-140, 74], [160, 74], [158, 79], [-140, 79]], s);
  g([[-176, 44], [-138, 40], [-138, 60], [-176, 62]], d1); for (let i = 0; i < 9; i++) { const u = -176 + i * 4.3; g([[u, 60], [u + 3.6, 60], [u + 7.6, 72], [u + 4, 72]], i % 7 === 2 || i % 7 === 6 ? s : l2); }
  g([[-120, -20], [-104, -20], [-100, 40], [-126, 40]], d1); g([[60, -20], [76, -20], [82, 40], [54, 40]], d1); g([[70, -20], [76, -20], [82, 40], [70, 40]], m); g([[10, -20], [18, -20], [22, 40], [6, 40]], d0);
  const n = wnoise(6); for (let u = -66; u < 118; u += 0.8) { const v = u < -20 ? lerp(207, 226, (u + 70) / 50) : u < 60 ? lerp(226, 214, (u + 20) / 80) : lerp(214, 170, (u - 60) / 62), A = R(u, v + 5 + n(u / 14) * 4), B = R(u, v - 3 - n(u / 8) * 4); p.rect(A[0], A[1], 2, B[1] - A[1], l2); p.rect(A[0], A[1], 2, 2, s); }
}
/** Frozen waterfall set in a cliff: hanging columns of unequal length and girth. */
function icefall(b, x0, x1, topf, basef, t, seed) {
  let x = x0, i = 0; while (x < x1) {
    const w = 5 + Math.floor(hash(i, seed) * 11), g = hash(i, seed + 1), len = 0.5 + 0.55 * hash(i, seed + 2);
    for (let k = 0; k < w && x + k < x1; k++) { const X = x + k, y0 = Math.round(topf(X)), y1 = basef(X), L = (y1 - y0) * len, u = k / w; for (let y = y0; y < y1; y++) { const q = (y - y0) / L; if (q > 1 || Math.abs(u - 0.5) > 0.5 * (1 - q ** 3) + 0.06) continue; b.set(X, y, pick(t, 0.36 + (u > 0.62 ? 0.42 : u > 0.3 ? 0.2 : 0) + g * 0.14 - q * 0.16 + (y - y0 < 3 ? 0.3 : 0), X, y, 4)); } } x += w; i++;
  }
}
function hut(p, x, y, c, stage) { // baseline centre, about 34 wide
  const [, d1, m, , l2, s] = c.hill, w = c.warm; p.rect(x - 14, y - 13, 28, 15, '#3a3463'); p.rect(x + 6, y - 13, 8, 15, '#5a4a78'); for (let i = 0; i < 4; i++) p.rect(x - 14, y - 11 + i * 4, 28, 1, '#2c2952');
  p.poly([[x - 19, y - 10], [x - 3, y - 25], [x + 6, y - 25], [x + 20, y - 10]], l2); p.poly([[x + 2, y - 25], [x + 6, y - 25], [x + 20, y - 10], [x + 12, y - 10]], s); p.rect(x - 19, y - 11, 39, 2, m); p.rect(x - 9, y - 32, 5, 11, '#3a3463'); p.rect(x - 10, y - 33, 7, 2, s);
  p.rect(x - 8, y - 9, 8, 7, w[1]).rect(x - 7, y - 8, 6, 5, w[2]).rect(x - 5, y - 8, 1, 5, w[0]).rect(x + 7, y - 9, 4, 5, w[2]); if (stage) p.rect(x - 1, y - 20, 3, 3, w[2]);
  for (let i = 0; i < 26; i++) { const u = i / 26, r = 1 + u * 3; if (hash(i, 4) > 0.86 - u * 0.3) continue; p.oval(x - 7 - u * u * 34 + Math.sin(i * 0.6) * 2, y - 36 - i * 2.2, r, r * 0.8, mix(c.fog, d1, 0.25 + u * 0.25)); }
}
function farBirch(p, x, y, h, c, lean, seed) {
  const [a, , m, , s] = c, X = v => x + lean * v * v * h; for (let j = 0; j < h; j++) { const v = j / h, w = Math.max(1, Math.round((1 - v) * 3.6)); p.rect(X(v), y - j, w, 1, m); p.rect(X(v) + w - 1, y - j, 1, 1, s); if (hash(j, seed) > 0.84) p.rect(X(v), y - j, Math.ceil(w * 0.6), 1, a); }
  for (let i = 0; i < 7; i++) { const v = 0.42 + i * 0.085, d = i % 2 ? 1 : -1, L = (1 - v) * h * 0.42 + 4; p.line(X(v), y - v * h, X(v) + d * L * 0.7, y - v * h - L * 0.8, m); p.line(X(v) + d * L * 0.4, y - v * h - L * 0.45, X(v) + d * L, y - v * h - L * 0.5, m); }
}

/** Aurora turned to stuff: a folded sheet painted back to front, each strip lit by the way it faces. */
function curtain(b, o) {
  const { x0, x1, hem, top, folds, fold, seed, P, sway = 24, fade = 90 } = o, n = wnoise(seed), N = Math.round((x1 - x0) * 2 + fold * folds * TAU * 3), st = [], rim = u32(P.aurL), rimD = u32(mix(P.aurA, P.night, 0.55));
  const shades = [0, 1, 2, 3, 4, 5].map(s => Array.from({ length: 15 }, (_, i) => { const v = i / 14, body = v < 0.5 ? mix(P.night, P.aurB, 0.12 + v * 1.4) : (v < 0.75 ? mix(mix(P.night, P.aurB, 0.82), P.aurM, (v - 0.5) * 4) : mix(P.aurM, P.aurA, (v - 0.75) * 4)); return u32(s < 3 ? mix(body, P.night, 0.7 - s * 0.22) : mix(body, P.aurL, (s - 3) * 0.26 * v)); }));
  for (let i = 0; i <= N; i++) { const s = i / N, q = s * folds * TAU + n(s * folds * 0.8) * 2.2, A = fold * (0.55 + 0.35 * (n(s * 6 + 30) + 1)); st.push({ i, x: lerp(x0, x1, s) + Math.sin(q) * A, z: Math.cos(q), f: Math.cos(q + 0.9), hem: hem + Math.cos(q) * 9 + Math.sin(s * 5 + seed) * sway + n(s * 3) * sway * 0.6 }); }
  st.sort((a, c) => a.z - c.z);
  for (const s of st) {
    const X = Math.round(s.x), Y = Math.round(s.hem), g = hash(Math.floor(s.i / 41), seed), v0 = 0.46 + s.f * 0.46 + (g > 0.8 ? 0.09 : g < 0.15 ? -0.08 : 0);
    for (let y = Math.max(0, top); y <= Y; y++) {
      const v = (y - top) / (Y - top), al = (y - top) / fade; if (al < 1 && bayer(X, y) > al) continue; if (y > Y - 3) { b.set(X, y, y === Y ? rimD : rim); continue; }
      const cr = mod(y + s.i * 0.14 + g * 9, 97) < 2 && g > 0.4 ? 0.14 : 0, sh = clamp(v0 + cr + (v > 0.9 ? 0.12 : 0), 0, 0.999) * 6, si = Math.floor(sh), vi = v * 14, vj = Math.floor(vi); b.set(X, y, shades[bayer(X, y) < (sh - si - 0.5) * 3 + 0.5 ? Math.min(5, si + 1) : si][Math.min(14, bayer(X + 1, y) < vi - vj ? vj + 1 : vj)]);
    }
  }
}

function layers(P, stage, seed) {
  const c = K(P, stage), out = [], BOT = 110, sd = seed % 977;
  { // 1: the far range. One great summit, a shoulder, then a long rest.
    const W = 1600, top = 300, b = new Buf(W, top + BOT), B = top + 20, n = noise1(sd + 2, 12), pk = (x, t, wl, wr, s, pow, fl) => peak(b, { x, top: B - t, wl, wr, base: B, pow, cols: c.far, flute: fl || 6, seed: s, fog: 0.85, jag: 12 });
    pk(1010, 74, 230, 260, 4, 1.0, 5); pk(90, 62, 260, 300, 8, 1.1, 5); pk(850, 132, 210, 190, 5, 0.86); pk(600, 286, 330, 300, 11, 0.7, 7); pk(415, 118, 170, 150, 21, 0.85); pk(1330, 104, 200, 170, 31, 0.9);
    const t = T([c.far[2], c.far[3], c.far[4], c.fog]); for (let x = 0; x < W; x++) for (let y = B - 12 - Math.round(n(x / W * 12) * 7); y < b.h; y++) b.set(x, y, pick(t, 0.2 + (y - B + 20) / 60, x, y, 2)); b.fadeBottom(46); out.push({ c: b.px(), depth: 0.06, y: -top });
  }
  if (stage === 2) { // the aurora has come down
    const W = 1500, top = 440, b = new Buf(W, top + 4); curtain(b, { x0: 1010, x1: 1420, hem: 330, top: 40, folds: 7, fold: 30, seed: 5, P, sway: 12 }); curtain(b, { x0: 90, x1: 470, hem: 372, top: 0, folds: 6, fold: 36, seed: 14, P, sway: 18 }); curtain(b, { x0: 560, x1: 690, hem: 280, top: 60, folds: 3, fold: 26, seed: 23, P, sway: 10 }); out.push({ c: b.px(), depth: 0.1, y: -top });
  }
  { // 2: pianos that are cliffs
    const W = 1760, top = 330, b = new Buf(W, top + BOT), n = noise1(sd + 4, 11), n2 = noise1(sd + 5, 44), f = x => top - 52 - 17 * n(x / 160) - 4 * n2(x / 40) - 26 * Math.exp(-(((x - 470) / 150) ** 2)) - 30 * Math.exp(-(((x - 1290) / 170) ** 2));
    const p0 = px(W, top + BOT); grand(p0, 1290, top - 58, 0.13, 1.02, c.mid, stage, P); upright(p0, 455, top - 66, -0.15, 0.86, c.mid, stage, P);
    drift(b, f, c.mid.slice(1), { bias: 0.52, seed: 8, gain: 0.1 }); drift(b, x => f(x) + 16 + 12 * n(x / 160 + 4.4), c.mid.slice(1), { bias: 0.56, seed: 12, gain: 0.1 }); b.fadeBottom(46); p0.draw(b.px(), 0, 0); out.push({ c: p0, depth: 0.14, y: -top });
  }
  { // 3: the hill. (It is not a hill.) A hut has stood on it for years.
    const W = 1920, top = 330, b = new Buf(W, top + BOT), z = 0.6, ox = 380, oy = top - 66, drape = spline([[-60, 40], [700, -100], [780, -166], [900, -152], [1010, -112], [1130, -62], [1300, 10], [1480, 60], [1560, 72]]), n = noise1(sd + 6, 12), n2 = noise1(sd + 7, 48), thaw = [0, 0.42, 1][stage];
    const flat = x => top - 34 - 9 * n(x / 160) - 2 * n2(x / 40), wx = x => (x - ox) / z, shell = x => oy + wTop(clamp(wx(x), -20, 1000)) * z - 9;
    const cliff = x => { const u = x - 1420; return u < 0 || u > 330 ? flat(x) : lerp(flat(x), top - 124 - 7 * n2(x / 40) - (u > 150 ? 22 : 0), ss(u / 60) * ss((330 - u) / 46)); };
    const hill = x => { const X = wx(x); if (stage < 2 && X > 120) return Math.min(flat(x), shell(x) - 5 * (1 + n(x / 53)) + (X > 990 ? 400 : 0), oy + drape(X) * z - 9 - 3 * n2(x / 40)); const e = X > 1000 ? ss((X - 1000) / 40) : X < 120 ? ss((120 - X) / 160) : 0; return Math.min(flat(x), lerp(shell(x) - (1 - thaw) * 4 * (1 + n(x / 53)), flat(x), e)); };
    // tail fluke: in the first visit only an odd forked crag
    const tl = T(c.hill), fx = 330, fy = top - 146, inF = (x, y) => { const X = x - fx, Y = y - fy; const k = stage < 2 ? 5 : 0, st = Math.abs(X + 6 - Y * 0.1) < 7 + k * (1 + 0.7 * n2(y / 15)) + Math.max(0, Y - 26 + k * 3) * (0.24 + k * 0.045) && Y > 8; const s = Math.abs(X) / (stage < 2 ? (X < 0 ? (stage ? 46 : 27) : 60) : 66); if (k && s < 1 && Y > -(X < 0 ? 5 : 14) * Math.sqrt(s) - (X < 0 ? 5 : 18) * s * s + 5 * s ** 9 - 4 * n2((x + 900) / 14) * (1 - s) && Y < 34 * (1 - s) ** 0.6 - 14 * s + 5) return true; return st || (s < 1 && Y > -20 * Math.sqrt(s) - 16 * s * s + 6 && Y < 30 * (1 - s) ** 0.7 - 20 * s + 4); };
    const body = stage === 2 ? T([mix(P.aurA, P.night, 0.82), mix(P.aurA, P.night, 0.62), mix(P.aurA, P.night, 0.4), mix(P.aurA, P.night, 0.15), P.aurL]) : tl;
    for (let y = fy - 40; y < top; y++) for (let x = fx - 70; x < fx + 74; x++) if (inF(x, y)) { const lit = !inF(x + 3, y - 2), cap = !inF(x, y - (stage < 2 ? 9 : 4)), sh = !inF(x - 4, y + 1); b.set(x, y, pick(body, cap && stage < 2 ? 0.97 : lit ? 0.86 : sh ? 0.12 : 0.36 + (x - fx) * 0.002, x, y, 4)); }
    // the cliff and its frozen fall
    const rk = T([c.hill[0], c.hill[1], c.hill[2], c.hill[3]]); for (let x = 1415; x < 1756; x++) for (let y = Math.round(cliff(x)); y < top; y++) { const u = x + 4 * n2(y / 40), k = Math.floor(u / 13), q = mod(u, 13) / 13; b.set(x, y, pick(rk, 0.18 + hash(k, 6) * 0.24 + (q > 0.7 ? 0.26 : 0) + (x > 1700 ? 0.2 : 0), x, y, 5)); }
    icefall(b, 1522, 1626, x => cliff(x) + 2, () => top - 26, stage === 2 ? T([c.ice[2], c.ice[3], mix(P.aurA, c.ice[3], 0.4), P.aurA, P.aurL]) : T(c.hill.slice(1)), 9);
    for (let x = 1412; x < 1760; x++) { const y0 = Math.round(cliff(x)), th = 7 + 3 * n2(x / 40 + 3); for (let k = 0; k < th; k++) b.set(x, y0 + k - 2, tl[k < th - 3 ? 5 : 3]); }
    // hill body: snow, thinning to ice, with the calf inside
    const G = k => mix(P.night, P.aurA, k), B = k => mix(P.night, P.aurB, k), ti = T(stage === 2 ? [G(0.16), G(0.26), G(0.38), G(0.54), G(0.74), P.aurL] : c.hill.map((q, i) => mix(mix(q, P.night, 0.3), P.aurA, 0.1 + i * 0.03))), wc = stage === 2 ? T([B(0.12), B(0.24), B(0.36), mix(P.aurB, P.aurA, 0.3), P.aurL]) : T([0.72, 0.6, 0.5, 0.22, 0.05].map(q => mix(c.hill[1], P.night, q)));
    drift(b, x => { const X = wx(x); return X > -60 && X < 1560 ? hill(x) : flat(x) + 2; }, c.hill, { bias: 0.48, gain: 0.055, seed: 14, crest: 0.4, streak: 0.12, fall: 60 });
    if (thaw) for (let x = ox - 10; x < ox + 1000 * z + 8; x++) {
      const h0 = Math.round(hill(x)); for (let y = h0 + (stage === 2 ? 0 : 12); y < top; y++) {
        const X = wx(x), Y = (y - oy) / z; if (stage === 1) { const e = Math.hypot((X - 760) / 250, (Y + 20) / 105) + 0.13 * n2((x + y) / 40) + 0.08 * n2((x * 3 - y) / 40); if (e > 1) continue; if (e > 0.965) { b.set(x, y, tl[Y + 0.3 * (760 - X) < -30 ? 2 : 5]); continue; } }
        const w = whale(X, Y, 1.7), d = y - h0; let col; if (!w) col = pick(ti, d < 2 ? 1 : 0.62 - d / 260 + (mod(x + y * 0.6, 71) < 3 ? 0.2 : 0), x, y); else if (w === 1) col = pick(wc, 0.5 - (Y + 150) / 420 + (X - 500) / 1700, x, y, 2); else col = wc[[0, 0, 3, 2, 0, 4, 0, 4, 1, 3, 2][w]];
        if (stage === 2 && w && (mod(x * 0.8 + y, 211) < 2 || mod(x * 0.5 + y + 60, 307) < 1.5)) col = pick(ti, 0.42, x, y); b.set(x, y, col);
      }
    }
    if (stage === 2) for (let x = ox - 30; x < ox + 1010 * z; x++) { const y0 = Math.round(hill(x)), k = n2(x / 40 + 1) * 5 + 2; for (let j = 0; j < k; j++) b.set(x, y0 + j - 1, tl[j > k - 2 ? 3 : 5]); }
    drift(b, x => flat(x) + 14 + 7 * n(x / 160 + 6.5), c.hill, { bias: 0.6, gain: 0.08, seed: 18 }); b.fadeBottom(46);
    const p = b.px(); hut(p, 716, Math.round(hill(716)) + 2, c, stage); out.push({ c: p, depth: 0.26, y: -top });
  }
  { // 4: near drifts, one stand of birches, all kept pale
    const W = 1680, top = 200, b = new Buf(W, top + BOT), n = noise1(sd + 9, 7), n2 = noise1(sd + 10, 28), f = x => top - 24 - 15 * n(x / 240) - 3 * n2(x / 60), p = px(W, top + BOT);
    [[1180, 118, 0.10], [1203, 142, -0.05], [1246, 104, 0.16], ...(stage ? [[1150, 84, -0.14], [1276, 122, 0.05]] : [])].forEach(([x, h, l], i) => farBirch(p, x, Math.round(f(x)) + 3, h, c.near, l, i));
    drift(b, f, c.near, { bias: 0.5, seed: 22, gain: 0.1, crest: 0.3 }); drift(b, x => f(x) + 14 + 9 * n(x / 240 + 3.2), c.near, { bias: 0.55, seed: 25, gain: 0.1 }); b.fadeBottom(46); p.draw(b.px(), 0, 0); out.push({ c: p, depth: 0.42, y: -top });
  }
  { // 5: the closest roll of snow
    const W = 1520, top = 70, b = new Buf(W, top + BOT), n = noise1(sd + 12, 5), n2 = noise1(sd + 13, 25); drift(b, x => top + 2 - 17 * n(x / 304) - 3 * n2(x / 60.8), c.close, { bias: 0.5, seed: 32, gain: 0.1, crest: 0.25 }); b.fadeBottom(46); out.push({ c: b.px(), depth: 0.62, y: -top });
  }
  return out;
}

// ---- ground
function ground(p, o) {
  const { x0, w, top, h, bottom, P, stage } = o, c = K(P, stage), S = T(c.snow), I = T(c.ice), R = T(c.rock), ink = u32(P.ink), M = 10, b = new Buf(w, p.h), hs = [], bs = [], nA = wnoise(71), nB = wnoise(72), nC = wnoise(73), gA = k => mix(P.night, P.aurA, k), gB = k => mix(P.night, P.aurB, k);
  const G = T([gA(0.14), gA(0.24), gA(0.36), gA(0.52), gA(0.72), P.aurL]), WC = T([mix(P.night, '#04061c', 0.4), gB(0.13), gB(0.26), mix(P.aurB, P.aurA, 0.35), P.aurL]);
  for (let i = -M; i < w + M; i++) { const x = x0 + i; hs.push(Math.round(h(x))); const k = Math.floor(x / 9), q = mod(x, 9) / 9 - 0.5; bs.push(Math.round(bottom(x) + nB(x / 21) * 7 + (hash(k, 77) > 0.45 ? hash(k, 78) ** 2 * 34 * (1 - Math.abs(q) * 2.1) : 0))); }
  for (let i = 0; i < w; i++) {
    const x = x0 + i, H = hs[i + M], B = bs[i + M], th = Math.round(9 + 4 * nA(x / 31) + 3 * nB(x / 9)), wob = nC(x / 26) * 5;
    for (let y = H; y <= B; y++) {
      const d = y - H; let er = 99, el = 99; for (let k = 1; k <= 7; k++) { if (er === 99 && (hs[i + M + k] > y || bs[i + M + k] < y)) er = k; if (el === 99 && (hs[i + M - k] > y || bs[i + M - k] < y)) el = k; }
      let col;
      if (d === 0) col = S[4]; else if (er === 1 || el === 1 || y === B) col = ink;
      else if (d < th) col = pick(S, d < 3 ? 0.95 : 0.86 - (d / th) * 0.42 + (er < 5 ? 0.2 : 0) - (el < 5 ? 0.3 : 0), x, y, 4); else if (d === th) col = S[0]; else if (d === th + 1) col = I[0];
      else {
        const cw = 34, cx = x + nA(x / 61) * 26 + (y - x * 0.1) * 0.22, k = Math.floor(cx / cw), q = mod(cx, cw) / cw, bk = y + hash(k, 40) * 60 + q * 14, g = hash(k * 7 + Math.floor(bk / 47), 41), dp = clamp((d - th) / 130, 0, 1);
        if (stage === 2) {
          const w2 = whale((mod(x + 520, 2300) - 300) / 1.45, (y - 88) / 0.98, 1.6);
          let v = 0.55 - dp * 0.35 + (q > 0.93 ? 0.16 : 0) + (g - 0.5) * 0.2 + (B - y < 14 ? 0.3 : 0) + (d - th < 5 ? 0.25 : 0); if (er < 4) v += 0.3;
          if (w2) { col = w2 === 1 ? pick(WC, 0.5 - (y + 40) / 330, x, y, 1.6) : WC[[0, 0, 3, 2, 0, 4, 0, 4, 1, 3, 2][w2]]; if (mod(x + y * 0.6, 283) < 1.6 || mod(x - y * 1.3, 461) < 1.4) col = G[2]; } else col = pick(G, v, x, y, 3);
        } else { // frozen earth holding lenses of ice
          const lens = Math.abs(y - (52 + nC(x / 130) * 24)) - 30 * nA(x / 120 + 5) + 4, ice = lens < 0 || B - y < 20 + wob;
          if (ice) { let v = 0.2 + (q > 0.82 ? 0.22 : q < 0.12 ? -0.1 : 0.05) + g * 0.18 + (lens < 0 && lens > -2 ? 0.2 : 0) + (er < 4 ? 0.25 : 0) - (el < 4 ? 0.12 : 0) + stage * 0.1; if (B - y < 6) v += 0.12; col = pick(I, v, x, y, 4); }
          else { let v = 0.5 - dp * 0.3 + (g - 0.5) * 0.34 + (q > 0.9 ? 0.13 : 0) - (mod(bk, 47) < 1.5 ? 0.16 : 0); if (er < 4) v += 0.35; if (el < 4) v -= 0.25; col = pick(R, v, x, y, 5); }
        }
      }
      b.set(i, y + top, col);
    }
    if (hash(Math.floor(x / 5), 91) > 0.93 && mod(x, 5) < 3) { const L = 2 + Math.floor(hash(x, 92) * 3); for (let k = 1; k <= L; k++) b.set(i, H - k + top, k === L ? S[2] : u32(c.rock[2])); }
  }
  p.draw(b.px(), 0, 0);
}

// ---- ice as a material
/** Paint a shape made of ice. inside(x,y) returns 0..1 position across the blade (left to right), or -1. */
function ice(p, x0, y0, x1, y1, inside, cols, seed, o = {}) {
  const { glow = 0, blk = 31, slant = 0.7 } = o, t = T(cols), W = x1 - x0, H = y1 - y0, b = new Buf(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = inside(x + x0, y + y0); if (q < 0) continue; const f = q < 0.2 ? 0 : q < 0.52 ? 1 : q < 0.86 ? 2 : 3, s = y + (f & 1 ? x : -x) * slant + hash(f, seed) * blk, g = hash(Math.floor(s / blk) * 5 + f, seed + 1); let v = [0.24, 0.42, 0.62, 0.93][f] + (g - 0.5) * 0.22 + glow * 0.16; if (mod(s, blk) < 1.4 && f < 3) v += 0.22; b.a[y * W + x] = pick(t, v, x + x0, y + y0, 9); }
  p.draw(b.px(), x0, y0);
}
/** The tuning fork, standing on (cx, by). */
const forkShape = (cx, by, H, gap, tw, sw, lean, tl = 1, tr = 1) => {
  const ro = gap / 2 + tw, ri = gap / 2, yb = H * 0.3 + ro; return (x, y) => {
    const v = by - y; if (v < -2) return -1; const X = x - cx - lean * v;
    if (v > yb) { const L = X < 0, topv = (L ? tl : tr) * H - (L ? (X + ro) : (X - ri)) * 0.7, tp = tw * (1 - 0.32 * (v - yb) / (H - yb)); if (v > topv) return -1; return L ? (X > -ri - tp && X < -ri ? (X + ri + tp) / tp : -1) : (X >= ri && X < ri + tp ? (X - ri) / tp : -1); }
    const r = Math.hypot(X, v - yb); if (r >= ri && r < ro) { const a = Math.cos(Math.atan2(yb - v, X)); return clamp(lerp(1 - (r - ri) / tw, (r - ri) / tw, (a + 1) / 2) * 0.8 + a * 0.18, 0, 0.999); }
    const w = sw * (1 + 0.5 * clamp(1 - v / (H * 0.3), 0, 1)); return Math.abs(X) < w / 2 && v < yb - ri ? (X + w / 2) / w : -1;
  };
};
/** A plain blade: root x, height, width, lean. */
const bladeShape = (x, by, h, w, l) => (X, Y) => { const v = by - Y, W = w * (1 - (Math.max(0, v) / h) ** 2.4), q = X - x - l * v; return v <= h && Math.abs(q) < W / 2 ? (q + W / 2) / W : -1; };
function mound(p, cx, by, w, h, S, seed = 1) { const n = wnoise(seed); for (let i = -w; i <= w; i++) { const e = i / w, H = h * (1 - e * e) ** 1.3 + n(i / 9) * 2 * (1 - e * e), y = Math.round(by - H); for (let k = 0; k < by - y; k++) p.dot(cx + i, y + k, S[clamp(Math.round(k < 2 ? 4 : 3 + e * 1.4 - k / 9), 1, 4)]); } }

function landmark(state, o) {
  const { P } = o, c = K(P, state), p = px(360, 340), I = state === 2 ? c.ice : c.ice.slice(1), cx = 176, by = 318, H = 286, lean = state === 2 ? 0 : 0.055, tl = [0.73, 0.86, 1][state], shp = forkShape(cx, by, H, 74, 36, 34, lean, tl, 1);
  ice(p, 40, 0, 330, 326, shp, I, 5, { glow: state * 0.5, blk: 43 });
  // attendant blades at the foot
  const blade = (x, h, w, l, s) => ice(p, Math.max(0, x - 60), by - h - 2, Math.min(360, x + 60), by + 4, bladeShape(x, by, h, w, l), I, s);
  blade(112, 74, 20, -0.24, 3); blade(248, 104, 24, 0.17, 8); if (state) { blade(82, 44, 14, -0.4, 4); blade(284, 60, 18, 0.34, 9); } if (state === 2) { blade(58, 78, 18, -0.3, 14); blade(312, 92, 18, 0.2, 19); }
  if (state) { // light runs in the old cracks
    const g = state === 2 ? P.aurL : P.aurA, crack = (x, y, L, d) => { let X = x; for (let j = 0; j < L; j++) { X += (hash(Math.floor(j / 5), d) - 0.5) * 2.2; if (shp(Math.round(X), y + j) >= 0) p.dot(X, y + j, g); } }; crack(cx + 66, 70, state === 2 ? 130 : 54, 3); crack(cx - 46, 120, state === 2 ? 110 : 40, 6); crack(cx + 6, 236, 50, 8);
  }
  p.outline(P.ink); const S = c.snow;
  if (state === 2) { // the air between the tines is strung, and what it sings has frozen round it
    for (let r = 0; r < 4; r++) { const R = 118 + r * 17; for (let a = 0; a < 900; a++) { const A = a / 900 * TAU, x = cx + Math.cos(A) * R, y = 130 + Math.sin(A) * R * 0.94; if (Math.abs(Math.cos(A)) < 0.52 + r * 0.09 || Math.sin(A) > 0.62) continue; p.rect(x, y, r < 2 ? 2 : 1, 1, r & 1 ? P.aurB : P.aurA); } }
    for (let i = 0; i < 9; i++) { const x = cx - 32 + i * 8, y1 = by - H * 0.3 - 73 + Math.sqrt(Math.max(0, 37 * 37 - (x - cx) ** 2)); for (let y = 46 + Math.abs(i - 5) * 9; y < y1; y++) { const a = Math.sin((y - 40) / 150 * Math.PI * (2 + (i % 3))) * 2.2; p.dot(x + a, y, y < 130 ? P.aurL : P.aurA); if (bayer(x, y) < 0.4) p.dot(x - a, y, P.aurB); } }
  }
  mound(p, cx, 321, 112, 26, S, 5); mound(p, cx + 74, 321, 66, 17, S, 9);
  // snow lodged on the high tine and in the crook
  const sn = (x0, x1, f, h) => { const n = wnoise(x0); for (let x = x0; x < x1; x++) { const e = Math.min(1, (x - x0 + 1) / 6, (x1 - x) / 6), y = f(x), t = Math.round(h * e + n(x / 5)); p.rect(x, y - t, 1, t, S[4]); p.rect(x, y, 1, 2 + n(x / 4) * 2, S[2]); } };
  if (state < 2) { const u = cx + lean * (H * 0.3 + 73); sn(Math.round(u) - 24, Math.round(u) + 26, x => by - H * 0.3 - 73 + Math.sqrt(Math.max(0, 37 * 37 - (x - u) ** 2)) + 1, 9); const e = Math.round(cx + lean * H); sn(e + 38, e + 61, x => { for (let y = 0; y < 90; y++) if (shp(x, y) >= 0) return y; return 40; }, 5); }
  return p;
}

function platform(w, o) {
  const { P, kind, stage, seed } = o, c = K(P, stage), S = c.snow, I = c.ice, p = px(w + 32, 96), n = wnoise(seed % 99 + w), W = w;
  if (kind === 'slab') { // a frozen keyboard, playable from both faces
    p.rect(16, 16, W, 25, I[3]); p.rect(16, 16, W, 2, S[4]); const kw = W / Math.round(W / 11);
    for (let i = 0; i * kw < W - 1; i++) { const x = 16 + Math.round(i * kw), nx = 16 + Math.round((i + 1) * kw); p.rect(x, 18, nx - x, 18, S[3]); p.rect(x, 18, 1, 21, I[2]); p.rect(x + 1, 18, 2, 18, S[2]); p.rect(nx - 2, 18, 1, 18, S[4]); p.rect(x + 1, 36, nx - x - 1, 3, S[1]); }
    for (let i = 1; i * kw < W - 6; i++) if ([1, 1, 0, 1, 1, 1, 0][(i - 1) % 7]) { const x = 16 + Math.round(i * kw) - 3; p.rect(x, 18, 7, 12, P.ink); p.rect(x + 1, 18, 5, 10, stage === 2 ? P.aurA : I[1]); p.rect(x + 4, 18, 2, 10, stage === 2 ? P.aurL : I[3]); } p.rect(16, 39, W, 2, I[4]); p.outline(P.ink); return p;
  }
  if (kind === 'bounce') { // a stack of ice bells: it gives, it rings
    const cx = 16 + W / 2, R = 15; for (let k = 0; k < 4; k++) { const y = 26 + k * 9, r = R - k * 1.5; p.oval(cx, y + 3, r, 4, I[1]); p.oval(cx + 1, y + 2, r - 1, 3, I[3]); p.oval(cx + 3, y + 1, r - 5, 1, I[5]); p.oval(cx, y + 4, r - 5, 1, I[0]); }
    p.oval(cx, 62, 8, 4, I[2]); p.poly([[cx - 6, 62], [cx + 6, 62], [cx + 1, 78]], I[3]); p.rect(16, 17, W, 6, S[3]); p.rect(18, 23, W - 4, 2, S[1]); p.rect(16, 16, W, 2, S[4]); p.rect(16, 18, 8, 5, S[2]); p.rect(28, 19, W - 26, 1, stage === 2 ? P.aurL : P.accent2); p.outline(P.ink); return p;
  }
  // ledge and perch: a shelf of snow on blue ice with unequal icicles
  const hang = i => { const e = Math.min(i, W - 1 - i) / (W * 0.5), k = Math.floor(i / 7), q = Math.abs(mod(i, 7) / 7 - 0.5) * 2; return 13 + 15 * Math.sqrt(Math.max(0, e)) * (kind === 'perch' ? 1.7 : 1) + 4 * n(i / 13) + Math.max(0, (hash(k, seed % 50 + W) ** 2) * 30 * e * (1 - q)); };
  for (let i = 0; i < W; i++) {
    const L = Math.round(hang(i)), th = Math.round(7 + 2.5 * n(i / 9)), k = Math.floor((i + 3 * n(i / 11)) / 11), q = mod(i, 11) / 11;
    for (let y = 0; y < L; y++) { let col; if (y < 2) col = S[4]; else if (y < th) col = S[clamp(Math.round(3.4 - y / th * 1.2 + (i > W - 5 ? 1 : 0) - (i < 5 ? 1 : 0)), 1, 4)]; else if (y === th) col = I[1]; else col = I[Math.floor(clamp(0.62 - (y - th) / 60 + (q > 0.75 ? 0.2 : q < 0.2 ? -0.12 : 0) + (hash(k, 5) - 0.5) * 0.24 + (i > W - 6 ? 0.25 : 0) + (L - y < 5 ? 0.15 : 0), 0, 0.99) * 6)]; p.dot(16 + i, 16 + y, col); }
  }
  p.outline(P.ink); return p;
}

function growth(stage, o) {
  const { P } = o, c = K(P, o.stage), S = c.snow, I = c.ice, p = px(72, 176), B = 160;
  if (stage === 0) { for (const [x, h, w, l] of [[14, 6, 8, -4], [23, 9, 7, -2], [48, 9, 8, 3], [58, 6, 8, 5]]) { p.poly([[x - w / 2, B], [x + l, B - h], [x + w / 2, B]], I[3]); p.poly([[x + l, B - h], [x + w / 2, B], [x + 1, B]], I[5]); } p.outline(P.ink); p.oval(36, B + 1, 15, 3, I[1]); p.oval(36, B + 2, 11, 2, I[0]); for (const d of [-26, -13, 4, 15, 27]) p.line(36 + d * 0.4, B + 3, 36 + d, B + 9 + (d & 3), P.aurA); return p; }
  // a stem of clustered crystal opening into two tines that carry a table of snow
  const H = stage * 40, T0 = B - H, w0 = 15 + stage * 2, yb = T0 + 34, ri = 9, ro = 19;
  ice(p, 0, T0 + 5, 72, B + 8, (x, y) => {
    const X = x + 0.5 - 36; if (stage > 1 && y < yb) { const a = Math.abs(X); return a >= ri && a < ro ? (X < 0 ? (X + ro) / 10 : (X - ri) / 10) : -1; } if (stage > 1 && y < yb + ro) { const r = Math.hypot(X, y - yb); if (r < ri) return -1; if (r < ro) return (X + ro) / (2 * ro); }
    const w = (stage === 1 ? lerp(36, 26, clamp((y - T0) / 18, 0, 1)) : w0) + Math.max(0, y - B + 14) * 0.7; return Math.abs(X) < w / 2 ? (X + w / 2) / w : -1;
  }, I.slice(1), 11 + stage, { blk: 23, glow: 0.4 });
  const sh = (x, h, w, l) => ice(p, 0, B - h - 1, 72, B + 7, bladeShape(x, B + 6, h + 6, w, l), I.slice(1), x, { blk: 15 }); sh(19, 12 + stage * 6, 11, -0.2); sh(54, 16 + stage * 8, 12, 0.15); if (stage === 3) { sh(27, 44, 10, -0.1); sh(47, 30, 9, 0.06); }
  const n = wnoise(stage + 3); for (let i = 0; i < 40; i++) { const t = 7 + Math.round(2 * n(i / 6) + (stage === 3 ? hash(i >> 2, 6) ** 2 * 11 * (1 - Math.abs((i & 3) - 1.5) / 2) : 0)); p.rect(16 + i, T0, 1, t, S[i < 6 ? 2 : 3]); p.rect(16 + i, T0 + t - 2, 1, 2, S[1]); p.rect(16 + i, T0, 1, 2, S[4]); }
  p.outline(P.ink); return p;
}

function tower(o) { // the ice needle: one dead straight edge, one that climbs in broken steps
  const { P, stage } = o, c = K(P, stage), I = c.ice, p = px(56, 240), wd = y => { const u = y / 238, k = Math.floor((238 - y) / 34); return 4 + 41 * Math.pow(u, 0.82) + (hash(k, 12) - 0.35) * 5 * Math.min(1, y / 40) + (mod(238 - y, 34) - 17) * 0.06; };
  ice(p, 0, 3, 56, 239, (x, y) => { const w = wd(y), X = x - 9; return X >= 0 && X < w && y > 3 + X * 1.6 ? X / w : -1; }, I.slice(1), 21, { blk: 37, slant: 0.9, glow: stage * 0.4 });
  p.rect(9, 6, 1, 233, c.snow[2]); for (let k = 0; k < 6; k++) { const y = 238 - k * 34 - 32, w = wd(y); p.rect(9 + w - 6, y, 6, 2, c.snow[4]); } for (let i = 0; i < 3; i++) { let X = 18 + i * 6; for (let j = 0; j < 34 + i * 12; j++) { X += (hash(j >> 2, 60 + i) - 0.5) * 1.3; const y = 70 + i * 52 + j; if (X - 9 < wd(y) - 3) p.dot(X, y, stage === 2 ? P.aurL : I[5]); } }
  p.outline(P.ink); return p;
}
function hook(o) { const { P, stage } = o, c = K(P, stage), I = c.ice, S = c.snow, p = px(40, 40); p.poly([[8, 3], [32, 3], [27, 10], [13, 10]], I[3]); p.poly([[21, 3], [32, 3], [27, 10], [21, 10]], I[5]); p.rect(9, 2, 22, 3, S[4]); p.rect(18, 9, 5, 9, I[3]); p.rect(21, 9, 2, 9, I[5]); p.rect(12, 9, 2, 5, I[4]); p.rect(27, 9, 2, 7, I[4]); p.ring(20, 24, 6, I[4], 2); p.rect(16, 29, 9, 3, stage === 2 ? P.aurL : P.accent); p.rect(18, 29, 5, 1, S[4]); p.outline(P.ink); return p; }

// ---- props
function birch(w, h, lean, seed, o, trunks = 1) {
  const { P, stage } = o, c = K(P, stage), S = c.snow, p = px(w, h), x0 = Math.round(w * (lean > 0 ? 0.42 : 0.58)), dk = c.rock[1], tw = c.rock[2], tp = px(w, h); let id = 0;
  const twig = (x, y, a, L, t) => { // rises, then droops at the tip under the weight of the cold
    const k = id++, r = hash(k, seed), pts = [[x, y]], n = Math.max(2, Math.round(L / 5)); let A = a; for (let i = 0; i < n; i++) { A += (hash(i + k * 9, seed + 1) - 0.5) * 0.5 + (Math.cos(A) > 0 ? 1 : -1) * (i / n) * 0.34; x += Math.cos(A) * L / n; y += Math.sin(A) * L / n; pts.push([x, y]); if (i > 0 && L > 11 && hash(i + k * 5, seed + 2) > 0.3) twig(x, y, A + (hash(i, k + seed) > 0.5 ? 0.75 : -0.75), L * (0.42 + r * 0.2), 1); }
    tp.curve(pts, tw, t); if (t > 1) tp.curve(pts.map(q => [q[0], q[1] - 1]), S[3]); if (L < 14) { const l = 3 + r * 7; tp.line(x, y, x + (Math.cos(A) > 0 ? 1 : -1), y + l, tw); if (stage && r > 0.45) tp.rect(x + (Math.cos(A) > 0 ? 1 : -1), y + l, 1, 1 + stage, stage === 2 ? P.aurL : S[4]); }
  };
  for (let q = trunks - 1; q >= 0; q--) {
    const hh = (h - 14) * (q ? 0.72 : 1), ln = q ? -lean * 1.5 : lean, X = v => x0 - q * 5 + ln * v * v * h + Math.sin(v * 7 + seed) * h * 0.012, Y = v => h - 6 - v * hh, N = Math.round(hh / 13);
    for (let i = 0; i < N; i++) { const v = 0.34 + 0.6 * (i + hash(i, seed + 4) * 0.7) / N, d = (hash(i, seed + 6) > 0.5) !== (i % 2 > 0) ? 1 : -1, L = hh * (0.3 * (1 - v) + 0.08) * (0.7 + hash(i, seed + 8) * 0.6); twig(X(v), Y(v), -Math.PI / 2 + d * (0.55 + hash(i, seed + 7) * 0.45), L, L > 20 ? 2 : 1); }
    for (let j = 0; j < hh; j++) { const v = j / hh, t = Math.max(1, Math.round((1 - v) * (hh / 17) + 1.2)), x = Math.round(X(v)) - (t >> 1), y = Math.round(Y(v)); p.rect(x, y, t, 1, S[3]); p.rect(x, y, Math.ceil(t * 0.35), 1, S[1]); if (t > 2) p.rect(x + t - 1, y, 1, 1, S[4]); const k = hash(j >> 1, seed + 5); if (k > 0.82) p.rect(x + (k > 0.92 ? 0 : t * 0.4), y, Math.ceil(t * 0.55), 1, dk); }
  }
  p.outline(P.ink); tp.draw(p, 0, 0); mound(tp, x0, h, 15, 9, S, seed); return tp;
}
function props(o) {
  const { P, stage } = o, c = K(P, stage), S = c.snow, I = c.ice, R = c.rock, out = [], add = (c2, ax, ay, weight, layer, sway, light) => out.push({ c: c2, ax, ay, weight, layer, sway, ...(light ? { light } : {}) });
  add(birch(110, 156, 0.13, 3, o, 2), 46, 154, 0.7, 'back', 0.25); add(birch(84, 112, -0.16, 8, o), 49, 110, 0.8, 'back', 0.3); add(birch(50, 66, 0.1, 6, o), 21, 64, 0.8, 'back', 0.45);
  { const p = px(64, 92); ice(p, 0, 0, 64, 90, forkShape(30, 88, 82, 14, 9, 9, 0.05, 0.86, 1), I.slice(1), 4, { blk: 19, glow: stage * 0.4 }); p.outline(P.ink); mound(p, 30, 92, 26, 10, S, 4); add(p, 30, 90, 0.7, 'back', 0); }
  { const p = px(70, 52), bl = (x, h, w, l, s) => ice(p, 0, 0, 70, 50, bladeShape(x, 49, h, w, l), I.slice(1), s, { blk: 17 }); bl(24, 26, 9, -0.35, 2); bl(33, 44, 12, 0.06, 3); bl(46, 30, 10, 0.3, 5); p.outline(P.ink); mound(p, 35, 52, 30, 7, S, 7); add(p, 35, 50, 0.9, 'back', 0); }
  { // a small upright, lost in the snow
    const p = px(120, 104); upright(p, 56, 92, -0.12, 0.42, [R[1], R[2], R[4], S[1], S[3], S[4]], stage, P, 0.3); p.outline(P.ink); mound(p, 56, 104, 55, 19, S, 3); add(p, 56, 101, 0.3, 'back', 0); }
  { // a metronome of ice, stopped
    const p = px(44, 62), a = [0, 0.18, -0.3][stage]; p.poly([[8, 56], [16, 8], [27, 8], [36, 56]], I[2]); p.poly([[25, 8], [27, 8], [36, 56], [27, 56]], I[4]); p.poly([[13, 46], [18, 14], [24, 14], [27, 46]], I[0]); p.line(20, 46, 20 + Math.sin(a) * 34, 46 - Math.cos(a) * 34, S[4]); p.rect(18 + Math.sin(a) * 20, 24, 5, 5, P.accent); p.rect(9, 47, 27, 3, I[5]); p.rect(16, 5, 12, 4, S[4]); p.outline(P.ink); mound(p, 22, 62, 21, 9, S, 2); add(p, 22, 60, 0.35, 'back', 0); }
  { // lantern on a bent pole
    const p = px(44, 70); p.curve([[12, 68], [12, 26], [15, 16], [22, 12], [29, 14]], R[1], 3); p.curve([[13, 68], [13, 26], [16, 17], [23, 13]], R[3], 1); p.rect(28, 15, 1, 5, R[3]); p.rect(24, 20, 10, 13, R[1]); p.rect(26, 22, 6, 9, c.warm[1]); p.rect(27, 23, 4, 7, c.warm[2]); p.rect(28, 25, 2, 4, c.warm[3]); p.rect(23, 18, 12, 3, S[4]); p.outline(P.ink); mound(p, 13, 70, 12, 6, S, 6); add(p, 13, 68, 0.3, 'back', 0.1, { x: 29, y: 27, r: 46, colour: c.warm[1] }); }
  { // standing stones under caps of snow
    const p = px(72, 46), st = (x, y, a, b) => { p.oval(x, y, a, b, R[1]); p.oval(x + a * 0.25, y - 1, a * 0.7, b * 0.75, R[3]); p.oval(x - a * 0.3, y + b * 0.3, a * 0.6, b * 0.5, R[1]); }; st(28, 34, 19, 12); st(31, 18, 12, 8); st(51, 39, 12, 7); p.oval(33, 11, 10, 3, S[4]); p.oval(29, 12, 7, 2, S[3]); p.oval(33, 25, 12, 2, S[2]); p.oval(53, 32, 8, 2, S[4]); p.outline(P.ink); mound(p, 36, 46, 33, 8, S, 8); add(p, 36, 44, 0.6, 'back', 0); }
  { // fallen birch
    const p = px(104, 34); p.limb(12, 25, 6, 82, 17, 4, S[2]); p.limb(12, 23, 4, 82, 15, 2, S[4]); for (let i = 0; i < 9; i++) p.rect(20 + i * 7 + hash(i, 2) * 4, 21 - i * 0.8, 1 + (i & 1), 5, R[1]); p.oval(11, 25, 4, 6, R[2]); p.oval(10, 25, 2, 4, R[4]); p.line(60, 15, 72, 3, R[3], 2); p.line(82, 17, 97, 8, R[3]); p.line(82, 17, 95, 20, R[3]); p.outline(P.ink); mound(p, 46, 34, 42, 8, S, 11); add(p, 46, 32, 0.4, 'back', 0); }
  const bk = mix(P.ink, P.night, 0.35), rm = mix(P.ink, c.close[1], 0.4);
  { const p = px(90, 44); for (let i = 0; i < 15; i++) { const x = 18 + i * 3.8 + hash(i, 2) * 3, h = 14 + hash(i, 3) * 27, l = (hash(i, 4) - 0.25) * 15; p.curve([[x, 44], [x + l * 0.3, 44 - h * 0.6], [x + l, 44 - h]], bk); if (i % 3 === 0) p.oval(x + l, 44 - h, 1, 3, bk); } p.oval(45, 46, 43, 9, bk); p.rect(28, 37, 34, 1, rm); add(p, 45, 42, 0.5, 'front', 0.6); }
  { const p = px(110, 50); p.poly([[14, 50], [26, 14], [33, 22], [38, 50]], bk); p.poly([[36, 50], [56, 2], [63, 12], [66, 50]], bk); p.poly([[62, 50], [86, 24], [90, 29], [88, 50]], bk); p.line(57, 3, 64, 13, rm).line(64, 13, 66, 44, rm).line(27, 15, 34, 23, rm).line(86, 24, 90, 29, rm); p.oval(54, 52, 53, 9, bk); add(p, 54, 47, 0.35, 'front', 0); }
  return out;
}

// ---- inhabitants
function folk(o) {
  const { P, stage } = o, c = K(P, stage), S = c.snow, I = c.ice, ink = P.ink, eye = stage === 2 ? P.aurL : ink, list = [], run = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const fox = f => {
    const p = px(46, 30), a = f / 4 * TAU, y = 16 - Math.round(Math.abs(Math.sin(a))), tw = Math.round(Math.sin(a)), leg = (x, ph, col) => { const s = Math.sin(a + ph), l = Math.max(0, Math.cos(a + ph)); p.line(x, y + 3, x + s * 2, y + 7, col, 2); p.line(x + s * 2, y + 7, x + s * 4, 26 - l * 2, col, 2); p.rect(x + s * 4, 26 - l * 2, 2, 1, I[1]); };
    leg(18, 2.2, S[1]); leg(30, 5.3, S[1]); p.limb(16, y + 1, 3, 7, y + 1 + tw, 4, S[2]); p.limb(16, y, 2, 7, y + tw, 3, S[3]); p.oval(3, y + 1 + tw, 2, 2, S[4]); p.limb(17, y + 1, 4, 30, y, 4, S[2]); p.limb(18, y - 1, 3, 30, y - 2, 3, S[4]); leg(20, 5.3, S[3]); leg(31, 2.2, S[3]); p.limb(31, y - 1, 4, 35, y - 5, 4, S[3]);
    p.poly([[31, y - 7], [32, y - 14], [36, y - 8]], S[2]); p.poly([[35, y - 8], [38, y - 14], [39, y - 6]], S[4]); p.poly([[33, y - 9], [40, y - 8], [45, y - 3], [36, y - 1]], S[4]); p.rect(36, y - 2, 7, 1, S[2]); p.outline(ink); p.rect(38, y - 6, 1, 2, eye); p.rect(44, y - 4, 1, 1, ink); return p;
  };
  list.push({ frames: run(4, fox), fps: 7, kind: 'walk', count: 2, y: [0, 0], depth: 0.95, react: 'look' });
  const curl = b => { const p = px(36, 22); p.oval(18, 14 - b, 14, 7 + b, S[2]); p.oval(20, 12 - b, 11, 5, S[4]); p.limb(6, 17, 3, 24, 18, 3, S[3]); p.oval(25, 17, 3, 2, S[4]); p.poly([[24, 9], [25, 3], [29, 9]], S[3]); p.poly([[28, 9], [31, 4], [32, 11]], S[4]); p.oval(28, 13, 5, 4, S[4]); p.outline(ink); p.rect(27, 14, 3, 1, ink); p.dot(33, 14, ink); p.line(8, 14, 15, 15, S[1]); return p; };
  list.push({ frames: run(2, curl), fps: 1.2, kind: 'sit', count: 1, y: [0, 0], depth: 0.9, react: 'look' });
  const stilt = f => {
    const p = px(40, 58), a = f / 4 * TAU, y = 24, n = Math.round(Math.sin(a * 2)), leg = (ph, col) => { const s = Math.sin(a + ph), up = Math.max(0, Math.cos(a + ph)); p.curve([[17, y], [17 + s * 4 + up * 3, y + 15 - up * 4], [17 + s * 7, 55 - up * 7]], col, 1); p.line(17 + s * 7, 55 - up * 7, 21 + s * 7, 55 - up * 7, col); };
    leg(Math.PI, I[2]); p.poly([[4, y + 2], [12, y - 6], [24, y - 5], [25, y + 1], [16, y + 5]], I[3]); p.poly([[8, y - 2], [13, y - 6], [24, y - 5], [23, y - 1]], S[4]); p.line(5, y + 1, 16, y + 1, I[2]); p.curve([[23, y - 3], [28, y - 7], [27 + n, y - 14], [29 + n, y - 19]], S[3], 2); p.oval(30 + n, y - 20, 2, 2, S[4]); p.poly([[31 + n, y - 22], [39, y - 17], [31 + n, y - 18]], P.accent); p.line(28 + n, y - 22, 23 + n, y - 24, I[4]); leg(0, I[4]); p.outline(ink); p.dot(30 + n, y - 20, ink); return p;
  };
  list.push({ frames: run(4, stilt), fps: 4, kind: 'walk', count: 2, y: [0, 0], depth: 0.85, react: 'dance' });
  const flyer = f => { const p = px(58, 40), w = [-15, -6, 9, 1][f], y = 20; p.poly([[24, y], [36, y], [22, y + w * 0.9], [12, y + w * 0.7 + 1]], I[2]); p.line(16, y + 1, 1, y + 4, I[3]); p.line(16, y + 2, 2, y + 6, I[2]); p.limb(18, y + 1, 1, 34, y, 3, S[2]); p.limb(20, y, 1, 34, y - 1, 2, S[4]); p.curve([[36, y - 1], [42, y - 4], [47, y - 4]], S[3], 2); p.oval(48, y - 4, 2, 2, S[4]); p.poly([[50, y - 5], [57, y - 3], [50, y - 2]], P.accent); p.poly([[25, y], [37, y], [30, y + w], [20, y + w * 1.15]], S[3]); p.poly([[30, y], [37, y], [30, y + w], [25, y + w * 1.05]], S[4]); p.outline(ink); p.dot(48, y - 4, ink); return p; };
  list.push({ frames: run(4, flyer), fps: 6, kind: 'fly', count: 3, y: [-230, -130], depth: 0.7, react: 'scatter' });
  const hare = f => { const p = px(26, 24), y = [14, 11, 13][f], st = [0, 4, 1][f]; p.oval(10, y, 6 + st * 0.3, 5, S[2]); p.oval(11, y - 1, 5, 3, S[4]); p.oval(4, y + 1, 2, 2, S[4]); p.oval(17 + st * 0.3, y - 3, 4, 3, S[4]); p.line(16, y - 6, 13 - st * 0.7, y - 11, S[3], 2); p.line(18, y - 6, 17 - st * 0.7, y - 12, S[4], 2); p.line(8, y + 4, 5 - st, y + 6, S[2], 2); p.line(15, y + 4, 17 + st, y + 6, S[3], 2); p.outline(ink); p.dot(19, y - 4, eye); return p; };
  list.push({ frames: run(3, hare), fps: 6, kind: 'hop', count: 2, y: [0, 0], depth: 0.92, react: 'scatter' });
  return list;
}

function palette(v) {
  const k = ((v.key || 0) * 7) % 12, H = 226 + (k - 5.5) * 1.6 + (v.mode ? 5 : -3), hA = (v.mode ? 172 : 158) + (k - 5.5) * 2.2, hB = v.mode ? 292 : 262, br = (v.bright ?? 0.5) - 0.5, ho = v.mode ? 326 : 344;
  return { H, ink: hsl(H + 8, 0.55, 0.11), sky: [hsl(H + 8, 0.58, 0.15), hsl(H + 4, 0.52, 0.25), hsl(H, 0.48, 0.38 + br * 0.06), hsl(H + 3, 0.47, 0.54 + br * 0.06), hsl(H + 24, 0.45, 0.71 + br * 0.05), hsl(ho, 0.62, 0.85)],
    sky2: [hsl(H + 26, 0.6, 0.09), hsl(H + 20, 0.56, 0.15), hsl(H + 8, 0.52, 0.24), hsl(H - 8, 0.5, 0.36), hsl(hA + 26, 0.46, 0.52), hsl(hA + 6, 0.55, 0.74)],
    fog: hsl(H + 16, 0.5, 0.79), rim: hsl(ho, 0.8, 0.9), light: hsl(H - 10, 1, 0.965), shadow: hsl(H - 2, 0.5, 0.42), abyss: hsl(H + 6, 0.55, 0.16), accent: '#ff9a4a', accent2: hsl(hA, 0.62, 0.66),
    aurA: hsl(hA, 0.62, 0.62), aurB: hsl(hB, 0.6, 0.6), aurM: hsl((hA + hB) / 2 - 6, 0.66, 0.6), aurL: hsl(hA - 12, 0.9, 0.88), moon: hsl(48, 0.75, 0.94), night: hsl(H + 12, 0.62, 0.17) };
}

export default {
  id: 'tundra', name: 'The Quiet',
  fit(f) { return clamp(0.34 * (1 - f.energy) + 0.28 * (1 - f.density) + 0.14 * (1 - f.drum) + 0.12 * f.range + 0.08 * f.tonal + 0.08 * (1 - f.pulse) - 0.1 * f.bass * f.energy, 0, 1); },
  palette, gravityWell: false, water: null, weather: { kind: 'snow', density: 0.32, colour: '#f2f6ff', wind: -10 }, sun: { x: 0.735, y: 0.193, r: 17 },
  sky, layers, ground, platform, growth, tower, landmark, props, hook, folk,
};
