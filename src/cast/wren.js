// WREN: a wading bird who trained as a tightrope walker. Tall, thin, serene, vain about landings.
// Pose = flat record of numbers -> skeleton -> software raster (index buffer) -> one putImageData.
// Pose space: x forward from the feet centre, heights UP from the ground. Limb angles: 0 hangs down, + swings forward.
import { hash, clamp, lerp, smooth, mod, TAU } from '../core/math.js';
const { sin, cos, PI, abs, max, min, round, sqrt, hypot, atan2, floor, ceil } = Math;
const W = 112, CX = 56, GY = 84, INK = '#1c1130';
/** rope > 0 means Wren has swung to the right of the anchor, so the grip is up and to the left. Flip if the engine disagrees. */
export const ROPE_SIGN = -1;
export const GRIP = 62;

// ---------------------------------------------------------------- palette: material * 8 + tone (0 crease, 1 dark .. 4 light)
const MATS = {
  coat: ['#8d6a8c', '#b493a6', '#e0c9b8', '#f7ead0', '#fffbec'],
  skin: ['#7c4450', '#b87663', '#e2a884', '#f6cda6', '#ffe6c8'],
  leg: ['#7a3330', '#b0552f', '#dd8a35', '#f4b04a', '#ffdb86'],
  dark: ['#1f1238', '#2f1c50', '#452c6c', '#64478f', '#8c70b4'],
  scarf: ['#5f0f4c', '#94125f', '#d41d77', '#f54796', '#ff93bd'],
  cape: ['#4f3a78', '#735aa0', '#a48dc4', '#d3bfdc', '#f7e8ea'],
  line: ['#2c1748', '#3b1f5b', '#542a70', '#743a86', '#94509a'],
  glow: ['#1c1130', '#d8a640', '#ffe78c', '#fff8dc', '#ffffff'],
};
const M = {}, PAL = new Uint32Array(80), rgbOf = h => { const n = parseInt(h.slice(1), 16); return (255 << 24 | (n & 255) << 16 | (n >> 8 & 255) << 8 | n >> 16) >>> 0; };
Object.keys(MATS).forEach((k, i) => { M[k] = (i + 1) * 8; MATS[k].forEach((c, j) => { PAL[(i + 1) * 8 + j] = rgbOf(c); }); });
PAL[1] = rgbOf(INK);

// ---------------------------------------------------------------- raster
const C = new Uint8Array(W * W), ID = new Uint8Array(W * W);
let img = null, out = null, part = 0;
const LX = 0.62, LY = -0.78;
const put = (x, y, c) => { if (x > 0 && y > 0 && x < W - 1 && y < W - 1) { const i = y * W + x; C[i] = c; ID[i] = part; } };
const toneOf = l => l < -0.5 ? 1 : l < 0.12 ? 2 : l < 0.74 ? 3 : 4;
/** Tapered capsule, toned by the angle of its surface to the key light. `bias` darkens or lightens the whole limb. */
function cap(x0, y0, r0, x1, y1, r1, m, bias = 0) {
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-6, R = max(r0, r1) + 1;
  const xa = floor(min(x0, x1) - R), xb = ceil(max(x0, x1) + R), ya = floor(min(y0, y1) - R), yb = ceil(max(y0, y1) + R);
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const u = clamp(((x - x0) * dx + (y - y0) * dy) / L2), ex = x - x0 - dx * u, ey = y - y0 - dy * u, r = r0 + (r1 - r0) * u, d = ex * ex + ey * ey;
    if (d <= r * r) put(x, y, m + clamp(toneOf((ex * LX + ey * LY) / max(r, 0.8)) + bias, 1, 4));
  }
}
const XS = new Float64Array(24);
/** Hard-edged polygon, flat array of x,y. tone is a constant or f(x,y). */
function poly(q, m, tone) {
  let a = 1e9, b = -1e9; const n = q.length; for (let i = 1; i < n; i += 2) { a = min(a, q[i]); b = max(b, q[i]); }
  for (let y = max(1, floor(a)); y <= min(W - 2, ceil(b)); y++) {
    let k = 0; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, y0 = q[i + 1], y1 = q[j + 1]; if (y0 <= y !== y1 <= y) XS[k++] = q[i] + (y - y0) / (y1 - y0) * (q[j] - q[i]); }
    for (let i = 1; i < k; i++) { const v = XS[i]; let j = i - 1; while (j >= 0 && XS[j] > v) { XS[j + 1] = XS[j]; j--; } XS[j + 1] = v; }
    for (let i = 0; i + 1 < k; i += 2) for (let x = round(XS[i]); x <= round(XS[i + 1]); x++) put(x, y, m + (typeof tone === 'number' ? tone : tone(x, y)));
  }
}

// ---------------------------------------------------------------- pose record
const BASE = {
  px: 0, py: 28, sp: 0.02, ch: 0, nk: 0.06, hd: 0, yaw: 0, rot: 0, pv: 28,
  nx: 2, nh: 2, na: 0, fx: -3, fh: 2, fa: 0, kn: 1, kf: 1,                  // ankles, foot pitch (+ = toe down), knee bend side
  a: 0.12, ae: 0.2, b: -0.12, be: 0.2, aw: 2.6, g: 0, gb: 0, gx: 0, gh: 62, // near arm, far arm, lateral spread, grip weights + target
  ca: 0.1, cs: 0.1, cl: 25, cb: 0, op: 0, ct: 0, cu: 62,                    // cape angle, spread, length, curl, umbrella open/tilt/height
  ta: 0, wr: 0, eo: 1, sm: 0, mo: 0, br: 0, lk: 1,                          // coat tail, scarf wrap, eye open, smug lids, mouth, brow, look weight
};
const KEYS = Object.keys(BASE), P = o => Object.assign({}, BASE, o);
const mixP = (A, B, u) => { const o = {}; for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; o[k] = A[k] + (B[k] - A[k]) * u; } return o; };
/** Key poses with holds: K(u, t0, pose0, t1, pose1, ...). Each pair eases in and out, so equal neighbours hold. */
const K = (u, ...k) => { if (u <= k[0]) return mixP(k[1], k[1], 0); for (let i = 2; i < k.length; i += 2) if (u < k[i]) return mixP(k[i - 1], k[i + 1], smooth((u - k[i - 2]) / (k[i] - k[i - 2]))); const e = k[k.length - 1]; return mixP(e, e, 0); };
const seg = (x, a, b) => smooth((x - a) / (b - a));
/** Foot standing on its toe: toe x and heel pitch give the ankle. */
const toe = (x, an) => [x - 6 * cos(an), 1.6 + 6 * sin(an)];
const near = (o, x, an) => { const t = toe(x, an); o.nx = t[0]; o.nh = t[1]; o.na = an; return o; };
const far = (o, x, an) => { const t = toe(x, an); o.fx = t[0]; o.fh = t[1]; o.fa = an; return o; };
const cat = (v, k, c) => { let i = 0; const n = k.length; while (i < n - 2 && v > k[i + 1]) i++; const p0 = c[max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[min(n - 1, i + 2)], u = clamp((v - k[i]) / (k[i + 1] - k[i])); return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0))); };

// ---------------------------------------------------------------- run cycle. One cycle is 76 px of ground, stance is planted exactly.
const CYC = 76, ST = 0.35, TO = 1.05, KT = [0, 0.28, 0.6, 0.86, 1];
const offX = 18 - ST * CYC - 6 * cos(TO), offH = 1.6 + 6 * sin(TO);
const SX = [offX, -11, 5, 15, 12], SH = [offH, 17, 13, 5.5, 2], SA = [TO, 1.35, 0.7, -0.2, -0.28];
function leg(f) {
  f = mod(f, 1);
  if (f < ST) { const x = 18 - f * CYC, an = f < 0.05 ? -0.28 * (1 - f / 0.05) : TO * smooth((f - 0.17) / (ST - 0.17)); return an <= 0 ? [x - 6, 2, an] : [x - 6 * cos(an), 1.6 + 0.4 * (1 - an / TO) + 6 * sin(an), an]; }
  const v = (f - ST) / (1 - ST); return [cat(v, KT, SX), cat(v, KT, SH), cat(v, KT, SA)];
}
function runLegs(o, stride) {
  const f = stride / CYC, A = leg(f), B = leg(f + 0.5);
  o.nx = A[0]; o.nh = A[1]; o.na = A[2]; o.fx = B[0]; o.fh = B[1]; o.fa = B[2]; return f;
}
/** Small careful steps for carrying: same planted rule, shorter cycle. */
function walkLegs(o, stride, amt) {
  for (const n of [0, 1]) {
    const f = mod(stride / 40 + n * 0.5, 1), s = f < 0.6, v = (f - 0.6) / 0.4, an = s ? 0.5 * seg(f, 0.42, 0.6) : 0.5 * (1 - v), h = 2 + (s ? 0 : sin(PI * v) * 6) + 6 * sin(an);
    const x = (s ? 12 - f * 40 : lerp(-12, 12, smooth(v))) + 6 * (1 - cos(an));
    if (n) { o.fx = lerp(o.fx, x, amt); o.fh = lerp(o.fh, h, amt); o.fa = lerp(o.fa, an, amt); } else { o.nx = lerp(o.nx, x, amt); o.nh = lerp(o.nh, h, amt); o.na = lerp(o.na, an, amt); }
  }
  return o;
}

// ---------------------------------------------------------------- key poses
const STAND = near(P({ px: -1, py: 28.4, sp: -0.05, ch: 0.02, a: -0.75, ae: 1.5, b: 0.15, be: 0.25, ca: 0.16 }), 9, 0.75);
const HERON = P({ px: -2, py: 29, sp: -0.02, ch: -0.05, nk: 0.02, fx: -4, nx: 1, nh: 16, na: 0.95, a: 0.35, ae: 0.35, b: -0.6, be: -0.2, ca: 0.12, sm: 0.5, eo: 0.8 });
const PUSH = far(near(P({ px: 2, py: 33, sp: 0.1, ch: -0.12, nk: 0, a: -0.8, ae: -0.1, b: 2, be: 0.5, ca: 0.05, cs: 0.05, eo: 1.2 }), -1, 1.45), -4, 1.3);
const JETE = P({ px: 0, py: 31, sp: 0.02, ch: -0.16, nk: -0.05, hd: -0.12, nx: 26, nh: 24.5, na: 0.12, fx: -25, fh: 22, fa: 2.75, kf: -0.2, a: -1.35, ae: -0.2, b: 2.2, be: 0.3, ca: 0.55, cs: 0.2, ta: 0.5, sm: 0.45 });
const FLOAT = P({ px: 0, py: 31, sp: 0.05, ch: -0.1, nx: 11, nh: 16, na: 0.8, fx: -13, fh: 9, fa: 1.9, a: -1.4, ae: -0.2, b: 1.75, be: 0.3, ca: 0.8, cs: 0.24, ta: 0.5 });
const FALL = P({ px: 0, py: 31, sp: 0.1, ch: -0.06, nk: 0.12, hd: 0.25, nx: 7, nh: 14, na: 1.1, fx: -7, fh: 5, fa: 1.5, a: -2.1, ae: -0.4, b: 2.3, be: 0.4, ca: 1.5, cs: 0.3, cb: 0.25, ta: 1, eo: 1.2 });
const REACH = far(near(P({ px: -1, py: 32, sp: 0.04, ch: -0.05, nk: 0.16, hd: 0.3, a: -1.5, ae: -0.3, b: 1.6, be: 0.3, ca: 1.7, cs: 0.32, cb: 0.2, ta: 1.1 }), 7, 1.05), -1, 1.2);
const PLIE = P({ px: -2, py: 16, sp: 0.62, ch: 0.12, nk: -0.2, hd: 0.18, nx: 8, nh: 2, fx: -8, fh: 2, a: -0.75, ae: 0.1, b: -1.2, be: -0.1, ca: 0.55, cs: 0.34, cl: 23, ta: 0.4, eo: 0.35 });
const TADA = near(P({ px: -2, py: 27, sp: -0.12, ch: -0.14, nk: 0, hd: -0.3, fx: -5, a: -2.15, ae: -0.2, b: 1.2, be: 0.25, ca: 0.5, cs: 0.12, sm: 1, eo: 0.5 }), 17, 0.35);
const GLIDE = P({ px: -5, py: 29.5, sp: 0.3, ch: -0.2, nk: -0.02, hd: -0.05, nx: -25, nh: 13, na: 2.0, fx: -18, fh: 5.5, fa: 1.7, g: 1, gb: 1, gx: 4, gh: 60, op: 1, ct: 0.08, cs: 0.02, cl: 9, ta: 0.35, sm: 0.8, eo: 0.7 });
const SWB = P({ px: -3, py: 30, sp: 0.1, ch: -0.08, nk: 0.4, hd: -0.15, nx: -17, nh: 9, na: 1.9, fx: -24, fh: 16, fa: 2.2, g: 1, gb: 1, ca: 0.6, cs: 0.2, ta: 0.4 });
const SWF = P({ px: 3, py: 30, sp: -0.35, ch: -0.05, nk: 0.42, hd: -0.15, nx: 28, nh: 21, na: 0.25, fx: 20, fh: 9, fa: 0.6, g: 1, gb: 1, ca: 0.25, cs: 0.14, ta: 0.1, sm: 0.6, eo: 0.8 });
const SWEND = mixP(SWF, SWB, 0.25);
const HANG = P({ px: 0, py: 29.6, sp: 0.02, ch: 0.02, nk: 0.02, hd: -0.12, nx: 3, nh: 15, na: 1.2, fx: 0, fh: 7, fa: 1.45, a: 1.75, ae: -0.25, gb: 1, ca: 0.12, cs: 0.08, sm: 0.7, eo: 0.8 });
const GRIND = P({ px: -3, py: 23.5, sp: 0.02, ch: 0.16, nk: 0, hd: 0.05, nx: 8, fx: -10, a: 1.45, ae: 0.15, b: -1.75, be: -0.3, ca: 0.95, cs: 0.28, cb: 0.1, ta: 0.7, eo: 0.9 });
const SLIDE = P({ px: -7, py: 7, sp: -0.75, ch: 0.1, nk: 0.35, hd: -0.1, nx: 19, nh: 2, na: -0.35, fx: 2, fh: 2, fa: 0.1, a: -0.9, ae: 0.1, b: 1.75, be: 0.15, ca: -0.1, cs: 0.2, cl: 19, eo: 0.9 });
const TUCK = P({ px: 0, py: 30, sp: 0.35, ch: 0.2, nk: 0, hd: 0.3, nx: 5, nh: 21, na: 0.9, fx: 1, fh: 19, fa: 1, a: -2.3, ae: -0.5, b: 2.5, be: 0.6, ca: 0.9, cs: 0.3, eo: 0.7 });
const NEEDLE = P({ px: 0, py: 34, sp: 0, ch: 0, nk: 0, hd: 0.55, nx: 1, nh: 5.8, na: 1.5, fx: 0, fh: 6.4, fa: 1.5, a: -3, ae: -0.12, b: 3.05, be: 0.1, ca: 2.95, cs: 0.05, cl: 26, ta: 0.1, eo: 1.1, br: 1, lk: 0 });
const PIRO = far(P({ px: 0, py: 33, sp: 0, ch: 0, nk: 0, hd: -0.05, nx: 8, nh: 20, na: 1.0, a: 1.45, ae: 0.7, b: 1.25, be: 0.8, aw: 5, ca: 0.6, cs: 0.16, wr: 1, sm: 0.8, eo: 0.6 }), 3, 1.3);
const DASHA = P({ px: -7, py: 21, sp: 0.15, ch: 0.3, nk: -0.1, nx: 3, fx: -12, fh: 5, fa: 0.7, a: -0.9, ae: 0.9, b: -0.6, be: 0.9, ca: 0.3, br: 1, eo: 0.7 });
const DASH = P({ px: -2, py: 24, sp: 1.12, ch: 0.12, nk: -0.12, hd: 0.02, nx: -28, nh: 17, na: 2.9, fx: -23, fh: 8, fa: 2.4, a: -0.35, ae: 0.05, b: 2.85, be: 0.1, ca: 0.05, cs: 0.03, cl: 27, ta: -0.2, br: 1, eo: 0.75, lk: 0.2 });
const COIL = P({ px: 0, py: 14, sp: 0.4, ch: 0.2, nk: -0.05, hd: 0.1, nx: 6, nh: 2, fx: -6, fh: 2, a: -0.8, ae: 0.3, b: -1, be: 0.2, ca: 0.6, cs: 0.2, eo: 0.5 });
const STAR = P({ px: 0, py: 31, sp: 0, ch: -0.08, nk: 0, hd: -0.15, nx: 17, nh: 9, na: 0.75, fx: -17, fh: 9, fa: 2.35, kf: -0.2, a: -2.45, ae: -0.1, b: 2.45, be: 0.1, aw: 3, ca: 1.2, cs: 0.3, mo: 0.9, eo: 1.2, ta: 0.6 });
const RIDE = P({ px: -2, py: 27.6, sp: -0.12, ch: 0.02, nk: 0.02, hd: -0.05, nx: 5, fx: -7, a: -0.6, ae: 1.2, b: 2.35, be: 1, ca: 0.4, cs: 0.14, sm: 0.5, eo: 0.85, ta: 0.3 });
const CARRY = P({ px: -1, py: 24, sp: -0.02, ch: -0.02, nk: -0.02, hd: 0.05, nx: 7, fx: -8, a: -2.8, ae: -0.3, b: 2.75, be: 0.3, ca: 0.1, cs: 0.12, br: -1, eo: 0.9 });
const SWOON = P({ px: -2, py: 10, sp: -0.9, ch: 0, nk: 0.5, hd: -0.15, nx: 24, nh: 20, na: 0.15, fx: 23, fh: 15, fa: 0.3, a: 0.1, ae: 0.5, b: -2.6, be: -0.9, ca: 0.8, cs: 0.16, cl: 13, ta: 0, eo: 0.5, sm: 1, lk: 0 });
const WIND = P({ px: -6, py: 22, sp: -0.32, ch: -0.1, nk: 0.2, hd: 0, nx: 11, nh: 8, na: -0.2, fx: -10, a: -1.9, ae: -0.7, b: 1.35, be: 0.1, ca: 0.2, cs: 0.14, eo: 0.8, br: 1 });
const RELEASE = far(P({ px: 6, py: 24, sp: 0.5, ch: 0.12, nk: -0.15, hd: 0, nx: 14, a: 2.0, ae: 0.05, b: -1.3, be: -0.3, ca: 0.8, cs: 0.26, mo: 0.6, eo: 1.2 }), -9, 0.9);
const FOLLOW = P({ px: 9, py: 27, sp: 0.75, ch: 0.1, nk: -0.3, hd: -0.05, nx: 10, fx: -16, fh: 26, fa: 2.7, kf: -0.2, a: 0.9, ae: 0, b: -1.5, be: -0.1, ca: 0.9, cs: 0.2 });
const SWAN = P({ px: 2, py: 29, sp: 0.95, ch: -0.42, nk: -0.5, hd: -0.3, nx: -20, nh: 34, na: 3.2, fx: -24, fh: 28, fa: 3.0, kn: -0.6, kf: -0.6, a: -2.2, ae: 0.1, b: 1.9, be: -0.2, ca: 1.35, cs: 0.32, cb: -0.2, mo: 0.5, eo: 1.3, ta: 0.6, cl: 21 });
const OPENA = P({ px: 1, py: 26, sp: 0.06, ch: -0.1, nk: -0.12, hd: -0.45, nx: 9, fx: -8, a: 2.35, ae: 0.35, b: 1.9, be: 0.45, aw: 4, ca: 0.3, cs: 0.16, mo: 0.4, eo: 1.3 });
const CRADLE = P({ px: -2, py: 14, sp: 0.16, ch: 0.25, nk: 0.1, hd: 0.3, nx: 10, fx: -11, a: 0.75, ae: 1.15, b: 0.6, be: 1.1, aw: 4, ca: 0.6, cs: 0.32, eo: 0.3, ta: 0.4 });
const HOLD = P({ px: -2, py: 25, sp: -0.14, ch: 0.02, nk: 0.05, hd: 0.15, nx: 6, fx: -7, a: 0.7, ae: 1.2, b: 0.55, be: 1.15, aw: 4, sm: 0.9, eo: 0.6 });
const CLING = P({ px: -8, py: 26, sp: 0.2, ch: -0.1, nk: -0.45, hd: -0.45, nx: 4, nh: 19, na: -1.35, fx: 5, fh: 8, fa: -1.35, a: 2.1, ae: 0.15, b: 2.6, be: 0.1, ca: 0.25, cs: 0.16, eo: 1.1, g: 1, gb: 1, gx: 9, gh: 53 });
const VEE = P({ px: 0, py: 28.6, sp: -0.04, ch: -0.08, nk: 0, hd: -0.3, nx: 2, fx: -3, a: 2.6, ae: 0.1, b: -2.6, be: -0.1, ca: 1.9, cs: 0.34, cl: 26, mo: 1, eo: 1, sm: 0.2 });
const PETITE = near(P({ px: -1, py: 24.5, sp: 0.1, hd: 0.1, a: 1.2, ae: 1.1, b: -1.2, be: -1, ca: 0.9, cs: 0.3, sm: 1, eo: 0.5 }), 10, 0.9);
const SIT = P({ px: -6, py: 4.2, sp: -0.5, ch: 0.2, nk: 0.2, hd: -0.05, nx: 4, nh: 2, na: 0.1, fx: 21, fh: 2, fa: -0.5, a: -0.75, ae: 0, b: 1.1, be: 0.5, ca: 0, cs: 0.2, cl: 15, ta: 0.6, eo: 0.8, sm: 0.4 });
const LOOK = far(near(P({ px: 3, py: 30.5, sp: 0.26, ch: 0.1, nk: 0.22, hd: 0.05, a: -0.95, ae: -0.15, b: 2.05, be: 1, ca: 0.1, cs: 0.08, eo: 1.3 }), 8, 0.6), -4, 1.0);
const INHALE = near(P({ px: -1, py: 29, sp: -0.08, ch: -0.12, nk: 0, hd: -0.35, a: 0.9, ae: 0.3, b: 2.8, be: 0.25, ca: 0.1, cs: 0.1, sm: 0.9, eo: 0.6 }), 11, 0.5);
const BOW = P({ px: -7, py: 20, sp: 1.2, ch: 0.3, nk: 0.15, hd: 0.4, nx: 17, nh: 3, na: -0.3, fx: -9, fh: 2, a: 2, ae: 0.2, b: -1.7, be: -0.15, ca: 1.35, cs: 0.27, cb: -0.12, cl: 27, ta: 0.5, eo: 0.1, sm: 1, lk: 0 });

// ---------------------------------------------------------------- moves
const twist = (turns, u) => mod(u * turns * TAU + PI, TAU) - PI, dur = s => max(0.05, s.a + s.left), copy = o => Object.assign({}, o);
const MOVES = {
  idle(s) {
    const b = sin(s.t * 1.9), o = mixP(STAND, HERON, seg(s.a, 1.1, 1.7) * seg(s.left, 0.15, 0.5) * (1 - s.mood * 0.7 > 0.4 ? 1 : 0));
    o.py += b * 0.45; o.a += b * 0.05; o.b -= b * 0.05; o.nk += sin(s.t * 1.9 - 0.8) * 0.03; o.ca += sin(s.t * 1.3) * 0.03; o.px += sin(s.t * 0.9) * 0.6; return o;
  },
  run(s) {
    const q = clamp(s.vx / 170), o = P({ px: 1, sp: 0.1 + 0.2 * q, ch: 0.05, nk: -0.05, hd: 0.02, ca: 0.2, cs: 0.12, ta: 0.35 }), w = runLegs(o, s.stride) * TAU;
    o.py = 26.8 - 1.8 * cos(2 * (w - 0.19 * TAU)); o.hd += 0.07 * cos(2 * w - 1.9); o.nk += 0.05 * cos(2 * w - 1.6);
    const sw = cos(w - 0.25); o.a = -0.42 - 0.85 * sw; o.ae = 0.5 - 0.35 * sw; o.b = -0.42 + 0.85 * sw; o.be = 0.5 + 0.35 * sw; o.ch += 0.05 * sw;
    o.ca += 0.12 * cos(2 * w - 2.6); o.cs += 0.05 * cos(2 * w - 3.4); o.ta += 0.22 * cos(2 * w - 2.9); o.br = 0.4 * q; return o;
  },
  jump(s) { const o = K(s.u, 0, PUSH, 0.12, PUSH, 0.42, JETE, 0.62, JETE, 1, FLOAT); o.ca += s.power * 0.15 * sin(PI * s.u); return o; },
  fall(s) { const o = K(s.u, 0, FLOAT, 0.4, FALL, 1, FALL), f = sin(s.t * 17); o.ca += f * 0.05; o.cs += sin(s.t * 23) * 0.025; o.a += f * 0.04; return o; },
  land(s) {
    const D = dur(s), hold = min(0.16, D * 0.4), rise = min(0.42, D * 0.85), o = K(s.a, 0, REACH, min(0.05, D * 0.2), PLIE, hold, PLIE, rise, TADA, 9, TADA);
    o.py += (1 - s.power) * 4 * (1 - seg(s.a, hold, rise)); const k = seg(s.a, rise * 0.8, rise + 0.1) * (1 - seg(s.a, rise + 0.1, rise + 0.4)); o.py += k * 0.8; o.a += k * 0.15; return o;
  },
  glide(s) {
    const o = copy(GLIDE), pop = sin(clamp(s.a / 0.34) * PI), w = s.t * 2.1; o.op = seg(s.a, 0, 0.16) * (1 + 0.09 * pop) * (0.35 + 0.65 * seg(s.left, -0.02, 0.14)); o.py += 1.5 * pop;
    o.nx += sin(w - 0.9) * 2 + 5 * pop; o.nh += cos(w - 0.9) * 2 + 9 * pop; o.fx += sin(w - 1.4) * 1.8; o.fh += cos(w - 1.4) * 1.4 + 7 * pop;
    o.ct += sin(w) * 0.06 + clamp(s.vy / 900, -0.15, 0.12); o.sp += sin(w - 0.4) * 0.04; o.gx += sin(w) * 0.8; return o;
  },
  swing(s) { const o = K(s.u, 0, SWB, 0.12, SWB, 0.62, SWF, 0.88, SWF, 1, SWEND); o.gx = 0; o.gh = GRIP; o.pv = 0; o.rot = ROPE_SIGN * (s.rope || 0); return o; },
  hang(s) {
    const o = copy(HANG), w = sin(s.t * 1.7), v = sin(s.t * 1.7 - 0.7); o.gx = 0; o.gh = GRIP; o.pv = 0; o.rot = ROPE_SIGN * (s.rope || 0); o.px += w * 1.2; o.nx += v * 3; o.fx += v * 2.6; o.a += v * 0.12; o.sp -= w * 0.05; return o;
  },
  grind(s) { const o = copy(GRIND), w = sin(s.t * 9.3) * 0.6 + sin(s.t * 14.1) * 0.4; o.py += w * 0.7 - 4 * (1 - seg(s.a, 0.05, 0.3)); o.a += w * 0.16; o.b += w * 0.16; o.sp += w * 0.05; o.ca += sin(s.t * 13) * 0.06; return o; },
  slide(s) { const o = K(s.u, 0, SLIDE, 0.72, SLIDE, 1, mixP(SLIDE, STAND, 0.35)); o.sp += sin(s.t * 19) * 0.02; o.a += sin(s.t * 6) * 0.06; return o; },
  stomp(s) { return K(s.u, 0, TUCK, 0.26, TUCK, 0.42, NEEDLE, 1, NEEDLE); },
  spin(s) {
    const n = max(1, round(dur(s) * 2)), u = s.u, e = u < 0.5 ? 1.2 * u * u + u * 0.4 : 1 - (1.2 * (1 - u) ** 2 + (1 - u) * 0.4), b = sin(PI * clamp(u)), o = K(u, 0, PIRO, 0.84, PIRO, 1, mixP(PIRO, TADA, 0.5)); o.yaw = twist(n, e); o.ca += 0.3 * b; o.cs += 0.12 * b; o.wr = sqrt(max(0, b)); return o;
  },
  dash(s) { const q = min(0.2, 0.07 / dur(s)), o = K(s.u, 0, DASHA, q, DASHA, q * 2.2, DASH, 0.82, DASH, 1, mixP(DASH, FLOAT, 0.45)); o.nh += sin(s.t * 21) * 0.5; return o; },
  bounce(s) { return K(s.u, 0, COIL, 0.05, COIL, 0.24, STAR, 0.62, STAR, 1, FLOAT); },
  ride(s) { const o = copy(RIDE), w = sin(s.t * 5.2); o.py += w * 0.7 - 0.6; o.sp += sin(s.t * 2.6) * 0.03; o.ca += w * 0.06; o.a += w * 0.03; return o; },
  carry(s) { const o = copy(CARRY), m = clamp(abs(s.vx) / 30), w = sin(s.t * 11) * (1 - m) * 0.5; if (m > 0) walkLegs(o, s.stride, m); o.px += w; o.py += m * 0.9 * cos(s.stride / 20 * TAU); o.sp += w * 0.03; return o; },
  carried(s) { const o = copy(SWOON), w = sin(s.t * 3.1); o.nh += w * 1.4; o.nx += cos(s.t * 3.1); o.fh += sin(s.t * 3.1 - 1); o.b += w * 0.12; o.hd += w * 0.05; return o; },
  throw(s) { return K(s.u, 0, mixP(STAND, WIND, 0.5), 0.2, WIND, 0.36, WIND, 0.47, RELEASE, 0.66, FOLLOW, 0.8, FOLLOW, 1, mixP(FOLLOW, STAND, 0.7)); },
  thrown(s) { const o = K(s.u, 0, mixP(SWAN, TUCK, 0.6), 0.22, SWAN, 0.74, SWAN, 1, FALL); o.rot = lerp(-0.45, 0.3, smooth(s.u)) * sin(PI * clamp(s.u)); o.nh += sin(s.t * 9); o.a += sin(s.t * 8) * 0.08; return o; },
  catch(s) { return K(s.u, 0, mixP(STAND, OPENA, 0.4), 0.16, OPENA, 0.36, OPENA, 0.48, CRADLE, 0.62, CRADLE, 0.86, HOLD, 1, HOLD); },
  cling(s) { const o = copy(CLING), k = 1 - seg(s.a, 0.02, 0.22), w = sin(s.t * 2.4); o.py -= 2.5 * k; o.px += 1.5 * k; o.b += w * 0.03; o.hd += w * 0.06; o.ca += w * 0.05 + k * 0.5; return o; },
  cheer(s) {
    const c = mod(s.a / 0.82, 1), lift = max(0, sin(PI * clamp((c - 0.16) / 0.5))) * (5 + 3 * s.mood), q = clamp(lift / 5), o = K(c, 0, PETITE, 0.12, PETITE, 0.3, VEE, 0.66, VEE, 0.9, PETITE, 1, PETITE);
    o.py += lift; o.nh = lerp(o.nh, 7.5 + lift, q); o.fh = lerp(o.fh, 7 + lift, q); o.na = lerp(o.na, 1.4, q); o.fa = lerp(o.fa, 1.45, q); o.ca += sin(s.t * 14) * 0.08; return o;
  },
  sit(s) { const o = copy(SIT), w = sin(s.t * 1.8); o.ch += w * 0.03; o.fa += max(0, sin(s.t * 4.2)) * 0.3; o.a += w * 0.03; return o; },
  look(s) { const o = copy(LOOK), w = sin(s.t * 2.2); o.px += w * 0.5; o.nk += seg(s.a, 0.1, 0.35) * 0.1 + w * 0.02; o.b += w * 0.05; return o; },
  bow(s) { const o = K(s.u, 0, mixP(STAND, INHALE, 0.4), 0.16, INHALE, 0.24, INHALE, 0.46, BOW, 0.74, BOW, 0.94, TADA, 1, TADA); o.ca += sin(s.t * 2) * 0.02; return o; },
};
const GROUND = { idle: 1, run: 1, land: 1, slide: 1, grind: 1, ride: 1, carry: 1, throw: 1, catch: 1, cheer: 1, sit: 1, look: 1, bow: 1 };
const LEAVE = { jump: 1, bounce: 1, thrown: 1, stomp: 1, spin: 0.6, dash: 0.7, glide: 0.7, swing: 0.8, hang: 0.7, cling: 0.7 };
// Vertical speed at the end of the previous move, so the cloth keeps its memory across a cut.
const ENDVY = { jump: 0, fall: 300, stomp: 480, bounce: 0, thrown: 220, glide: 50 };

/** Full pose of one move, including the wind-up for whatever follows. */
function full(move, s) {
  const o = (MOVES[move] || MOVES.idle)(s), n = s.next, g = GROUND[move];
  if (move !== 'swing' && move !== 'hang') o.pv = g ? 0 : 28;
  if (n && n !== move && s.left < 0.12) {
    const w = 1 - smooth(s.left / 0.12);
    if (g && LEAVE[n]) { const k = w * LEAVE[n]; o.py -= clamp(o.py - 6, 0, 8) * k; o.sp += 0.3 * k; o.nk -= 0.12 * k; o.a = lerp(o.a, -0.9, k); o.b = lerp(o.b, -1.1, k); o.ae = lerp(o.ae, 0.2, k); o.be = lerp(o.be, 0.2, k); o.eo *= 1 - 0.3 * k; }
    else if (!g && GROUND[n] && move !== 'carried') { const q = mixP(o, REACH, w * 0.9); for (const k of ['ca', 'g', 'gb', 'gx', 'gh', 'op', 'rot', 'pv', 'yaw']) q[k] = o[k]; return q; }
    else if (n === 'glide') { o.a = lerp(o.a, 2.7, w * 0.7); o.b = lerp(o.b, 2.9, w * 0.7); }
    else if (g && (n === 'bow' || n === 'cheer')) { o.py += w; o.ch -= 0.08 * w; }
  }
  return o;
}
const ARM = { a: 1, b: 1, ae: 1, be: 1, hd: 1, nk: 1 }, CLOTH = { ca: 1, cs: 1, cl: 1, cb: 1, op: 1, ct: 1, ta: 1, wr: 1 }, prevS = {};
function solve(s) {
  const o = full(s.move, s), sq = s.land || 0;
  if (sq > 0 && GROUND[s.move] && s.move !== 'land') { o.py = max(5, o.py - 6 * sq); o.sp += 0.14 * sq; o.cs += 0.1 * sq; }
  if (s.a < 0.17 && s.prev && s.prev !== s.move) {
    Object.assign(prevS, { t: 0, look: null, mood: 0, tint: null, power: 0, rope: 0, vx: 0, vy: 0, stride: 0 }, s, { u: 1, left: 0, a: 0.6, move: s.prev, next: s.move, prev: null, land: 0 });
    const q = full(s.prev, prevS), body = smooth(s.a / 0.09), arm = smooth(s.a / 0.12), tail = smooth(s.a / 0.17);
    if (abs(q.rot - o.rot) > PI) q.rot += q.rot < o.rot ? TAU : -TAU; if (abs(q.yaw - o.yaw) > PI) q.yaw += q.yaw < o.yaw ? TAU : -TAU;
    for (const k of KEYS) o[k] = q[k] + (o[k] - q[k]) * (ARM[k] ? arm : CLOTH[k] ? tail : body);
  }
  return o;
}

// ---------------------------------------------------------------- skeleton to pixels
let F = null, sinR = 0, cosR = 1, sinY = 0, cosY = 1;
/** Pose space (x, height, lateral z) to canvas, through yaw about the spine axis and rotation about the pivot. */
const TX = (x, h, z = 0) => CX + (x * cosY - z * sinY) * cosR + (h - F.pv) * sinR;
const TY = (x, h, z = 0) => GY - F.pv - (h - F.pv) * cosR + (x * cosY - z * sinY) * sinR;
const THIGH = 13.6, SHIN = 13.6, UP = 10, LOW = 10.4;
/** Two-bone solve. Returns [jx, jh, ex, eh]. */
function ik(x, h, tx, th, l1, l2, side) {
  let dx = tx - x, dh = th - h, d = hypot(dx, dh) || 1e-3; const m = l1 + l2 - 0.05; if (d > m) { dx *= m / d; dh *= m / d; d = m; }
  const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * d), -l1, l1), e = sqrt(max(0, l1 * l1 - c * c)) * clamp(side, -1, 1), ux = dx / d, uh = dh / d;
  return [x + ux * c - uh * e, h + uh * c + ux * e, x + dx, h + dh];
}
function drawLeg(L, z, an, bias) {
  const hx = TX(F.px, F.py, z), hy = TY(F.px, F.py, z), kx = TX(L[0], L[1], z), ky = TY(L[0], L[1], z), ax = TX(L[2], L[3], z), ay = TY(L[2], L[3], z);
  cap(hx, hy, 1.9, kx, ky, 1.3, M.leg, bias); cap(kx, ky, 1.25, ax, ay, 1.05, M.leg, bias);
  const tx = L[2] + cos(an) * 6, th = L[3] - sin(an) * 6, qx = L[2] - cos(an) * 0.8, qh = L[3] + sin(an) * 0.6;
  cap(TX(qx, qh, z), TY(qx, qh, z), 1.5, TX(tx, th, z), TY(tx, th, z), 0.8, M.dark, bias < 0 ? 0 : 1);
}
function drawArm(A, z, bias) {
  const zz = z * 0.8, zs = z > 0 ? 2.2 : -2.2, x0 = TX(A[0], A[1], zs), y0 = TY(A[0], A[1], zs), x1 = TX(A[2], A[3], zz), y1 = TY(A[2], A[3], zz), x2 = TX(A[4], A[5], z), y2 = TY(A[4], A[5], z);
  cap(x0, y0, 1.7, x1, y1, 1.25, M.coat, bias); cap(x1, y1, 1.25, lerp(x1, x2, 0.72), lerp(y1, y2, 0.72), 1.6, M.coat, bias);
  cap(lerp(x1, x2, 0.84), lerp(y1, y2, 0.84), 1.05, x2, y2, 1.2, M.dark, bias < 0 ? 0 : 1);
}
const N = 17, SCX = new Float64Array(N), SCY = new Float64Array(N), SCZ = new Float64Array(N), SCN = new Float64Array(N);
/** Cloth is analytic: every link reads the wind a little later than the one before it. */
function scarf(s, x0, y0, o, n, len, ph) {
  const pv = s.prev ? (ENDVY[s.prev] || 0) : s.vy, spd = min(1, abs(s.vx) / 260), f = s.t * 9; let x = x0, y = y0; SCX[0] = x; SCY[0] = y;
  for (let i = 1; i < n; i++) {
    const k = i / (n - 1), w = s.prev ? smooth((s.a - i * 0.011) / 0.14) : 1, vy = lerp(pv, s.vy, w), wx = -s.vx / 95 - 0.32, wy = clamp(-vy / 120, -3, 3) + 0.95 - min(0.75, abs(s.vx) / 210);
    const an = atan2(wy, wx), am = (0.2 + 0.42 * k) * (0.55 + 0.75 * spd), b = (an < 0 ? an + TAU : an) + sin(f - i * (0.62 + ph * 0.1) + ph) * am + sin(s.t * 2.3 - i * 0.31 + ph * 2) * 0.16;
    SCN[i] = cos(f - i * 0.62 + ph); x += cos(b) * len; y += sin(b) * len; SCX[i] = x; SCY[i] = y; SCZ[i] = -1;
  }
  if (o.wr > 0.01) for (let i = 1; i < n; i++) { const q = o.yaw - i * 0.34 - 1.2 + ph, r = 3 + i * 1.35; SCX[i] = lerp(SCX[i], x0 - sin(q) * r, o.wr); SCY[i] = lerp(SCY[i], y0 + 1 + i * 0.9 + sin(q * 2) * 0.6, o.wr); SCZ[i] = o.wr > 0.4 ? cos(q) : -1; }
  const lo = GROUND[s.move] ? GY - 2 : 107; for (let i = 1; i < n; i++) { SCX[i] = clamp(SCX[i], 4, 107); SCY[i] = clamp(SCY[i], 4, lo); }
}
function drawScarf(n, front, w0) {
  for (let i = n - 1; i > 0; i--) { if ((SCZ[i] > 0) !== front) continue; const k = i / (n - 1), r = w0 * (1 - 0.45 * k), b = SCN[i] > 0.45 ? 0 : SCN[i] < -0.35 ? -1 : 0; cap(SCX[i - 1], SCY[i - 1], r, SCX[i], SCY[i], r, M.scarf, b); }
}
/** Folded wing-cape: a fan of long feathers from the shoulder blade. */
function drawCape(o, sx, sh, lean, lift, mv) {
  const n = 4, len = o.cl * (1 - 0.72 * clamp(o.op)), q = [], fan = abs(o.cs) * n, cl = cos(lean);
  for (let i = 0; i <= n; i++) {
    const an = -(o.ca + lift) - lean - (i - n * 0.5) * o.cs, l = len * (1 - 0.055 * (n - i) * (1 + fan)), bend = o.cb + 0.1, ox = -1.2 - (i - n * 0.5) * 0.75 * cl, b = sh - 1;
    const mx = sx + ox + sin(an + bend) * l * 0.55, mh = b - cos(an + bend) * l * 0.55, tx = sx + ox + sin(an) * l, th = b - cos(an) * l;
    const lo = GROUND[mv] ? 2 : -99; q.push(TX(sx + ox, sh - 0.5), TY(sx + ox, sh - 0.5), TX(mx, max(lo, mh)), TY(mx, max(lo, mh)), TX(tx, max(lo, th)), TY(tx, max(lo, th)));
  }
  const v = 0.13 + 0.1 * min(1, fan);
  for (let i = 0; i < n; i++) {
    const a = i * 6, b = a + 6, vx = lerp((q[a + 4] + q[b + 4]) / 2, q[a], v), vy = lerp((q[a + 5] + q[b + 5]) / 2, q[a + 1], v);
    poly([q[a], q[a + 1], q[a + 2], q[a + 3], q[a + 4], q[a + 5], vx, vy, q[b + 4], q[b + 5], q[b + 2], q[b + 3], q[b], q[b + 1]], M.cape, i & 1 ? 2 : 3);
  }
  for (let i = 0; i <= n; i++) { const a = i * 6; cap(lerp(q[a + 2], q[a + 4], 0.55), lerp(q[a + 3], q[a + 5], 0.55), 0.5, q[a + 4], q[a + 5], 0.9, M.line, 1); }
}
/** The umbrella: a real dome, so the ribs foreshorten correctly as it tilts. */
function drawCanopy(o, cx, cy, tilt, t) {
  const op = o.op, R = lerp(4, 31, op), H = lerp(19, 17.5, clamp(op)), c = cos(tilt), n = sin(tilt), Q = ceil(max(R, H) + 3), PN = 6;
  for (let y = floor(cy - Q); y <= cy + 6; y++) for (let x = floor(cx - Q); x <= cx + Q; x++) {
    const X = (x - cx) * c + (y - cy) * n, Y = -(x - cx) * n + (y - cy) * c, h = -Y / H; if (h < -0.12 || h > 1) continue;
    const wide = R * sqrt(1 - max(0, h) ** 2); if (abs(X) > wide + 0.3) continue;
    const f = Math.acos(clamp(X / max(wide, 0.5), -1, 1)) / PI * PN, k = min(PN - 1, floor(f)), v = f - k, sc = sin(PI * v) * (0.3 + 0.04 * sin(t * 9 + k * 1.7));
    if (h < sc - 0.1) { if (h > sc * 0.45 - 0.1 && h > -0.02) put(x, y, M.dark + (v < 0.2 || v > 0.8 ? 2 : 1)); continue; }
    const lit = X / R * 0.75 + h * 0.62, tn = lit > 0.72 ? 4 : lit > 0.3 ? 3 : lit > -0.18 ? 2 : 1, rib = min(v, 1 - v) * wide * PI / PN * sin(PI * clamp(f / PN, 0.08, 0.92)) < 0.55 && h < 0.97;
    put(x, y, h < sc + 0.02 ? M.scarf + (lit > 0.2 ? 3 : 2) : rib ? M.cape + max(0, tn - 2) : (k & 1 ? M.cape : M.coat) + tn);
  }
  cap(cx + n * H, cy - c * H, 1.1, cx + n * (H + 4), cy - c * (H + 4), 0.5, M.dark, 1);
}
function drawHead(o, s, hx, hy, pitch) {
  const cp = cos(pitch), sp = sin(pitch), f = cosY, zf = sinY, dir = f >= 0 ? 1 : -1, X = (u, v) => hx + u * cp - v * sp, Y = (u, v) => hy + u * sp + v * cp;
  const L = (u0, v0, r0, u1, v1, r1, m, b = 0) => cap(X(u0, v0), Y(u0, v0), r0, X(u1, v1), Y(u1, v1), r1, m, b), lk = s.look, lx = lk ? lk.x * o.lk : 0, ly = lk ? lk.y * o.lk : 0;
  part++; L(-3 * f, -2, 1.1, -7.5 * f, -4.6, 0.6, M.coat, -1); L(-7.5 * f, -4.6, 0.7, -10 * f, -3.4, 0.5, M.scarf, 1);
  part++; L(0.6 * f, 2, 3, 1 * f, 3, 2.7, M.skin); L(-0.6 * f, -1.2, 4.1, -1.2 * f, 0.8, 3.5, M.coat);
  if (zf < -0.45) return;
  // mask: a dark band the eyes burn through
  const c0 = -1.2 * f + zf * 1.2, c1 = 3.4 * f + zf * 2.2 * dir; L(c0, 0.9, 2, c1 - 0.3 * dir, 1.1, 2, M.dark);
  const mx = round(X(3 * f, 4.4)), my = round(Y(3 * f, 4.4));
  if (o.mo > 0.35) { put(mx, my, M.skin); put(mx - dir, my, M.dark + 1); if (o.mo > 0.7) { put(mx, my + 1, M.scarf + 3); put(mx - dir, my + 1, M.dark + 1); } } else if (o.sm > 0.5) { put(mx, my, M.skin); put(mx - dir, my, M.skin); }
  const cell = floor(s.t / 2.6), bt = s.t - cell * 2.6 - hash(cell, 77) * 1.9 - 0.25, blink = (bt > 0 && bt < 0.11) || (hash(cell, 78) > 0.72 && bt > 0.2 && bt < 0.3), open = blink ? 0 : o.eo;
  for (const d of [0.62, -0.62]) {
    const az = atan2(zf, f) + d; if (sin(az) < 0.12) continue; const u = cos(az) * 2.9 - (dir > 0 ? 0.4 : -0.4), ex = round(X(u, 0.7) + lx * 0.4), ey = round(Y(u, 0.7) + ly * 0.6);
    if (open < 0.3) { put(ex - 1, ey + 1, M.glow + 2); put(ex, ey + 1, M.glow + 2); put(ex + 1, ey + (o.sm > 0.5 ? 0 : 1), M.glow + 1); continue; }
    const top = open > 1.1 ? -1 : 0, bot = open < 0.75 ? 0 : 1; for (let y = top; y <= bot; y++) { put(ex, ey + y, M.glow + 3); put(ex + dir, ey + y, M.glow + (y === top ? 3 : 2)); }
    put(ex + (lx < -0.35 ? 0 : dir), ey + (ly > 0.35 ? bot : ly < -0.5 ? top : min(1, bot)), M.glow);
    if (o.sm > 0.5) put(ex - dir, ey, M.glow + 1);
  }
  // the brim: long as a beak, faintly hooked
  part++; const bl = 13 * abs(f) + 3 * max(0, zf), dn = max(0, zf) * 1.5;
  if (abs(f) > 0.3) { L(-4 * f, -3.2, 1, 3.6 * f, -3 + dn, 1.3, M.leg); L(3.4 * f, -3 + dn, 1.4, dir * bl * 0.72, -2.4 + dn, 1.05, M.leg); L(dir * bl * 0.72, -2.4 + dn, 1, dir * bl, -0.6 + dn, 0.5, M.leg, -1); }
  else { L(-3.6, -2.4, 1.2, 3.6, -2.4, 1.2, M.leg); L(0, -2, 1.6, 3 * f, -0.6, 0.8, M.leg); }
}

function paint(s, o) {
  F = o; C.fill(0); ID.fill(0); part = 1;
  const rot = o.rot + (s.rot || 0); sinR = sin(rot); cosR = cos(rot); sinY = sin(o.yaw); cosY = cos(o.yaw);
  const lean = o.sp + o.ch, wx = o.px + sin(o.sp) * 6, wh = o.py + cos(o.sp) * 6, sx = wx + sin(lean) * 6.4, sh = wh + cos(lean) * 6.4, nl = lean + o.nk, hx = sx + sin(nl) * 8.6 + 0.6, hh = sh + cos(nl) * 8.6;
  const LN = ik(o.px, o.py, o.nx, o.nh, THIGH, SHIN, o.kn), LF = ik(o.px, o.py, o.fx, o.fh, THIGH, SHIN, o.kf);
  if (GROUND[s.move]) { LN[1] = max(LN[1], 2.4); LF[1] = max(LF[1], 2.4); }
  const arm = (a, e, g, gx, gh) => {
    const p = a - lean; let ex = sx + sin(p) * UP, eh = sh - 1 - cos(p) * UP, x = ex + sin(p + e) * LOW, h = eh - cos(p + e) * LOW;
    if (g > 0.001) { const q = ik(sx, sh - 1, gx, gh, UP + 1, LOW + 1, 1); ex = lerp(ex, q[0], g); eh = lerp(eh, q[1], g); x = lerp(x, q[2], g); h = lerp(h, q[3], g); } return GROUND[s.move] && !s.rot ? [sx, sh - 1, ex, max(2.5, eh), x, max(2, h)] : [sx, sh - 1, ex, eh, x, h];
  };
  const gl = 7 * clamp(o.op * 4), AN = arm(o.a, o.ae, o.g, o.gx - gl, o.gh), AF = arm(o.b, o.be, o.gb, o.gx + gl * 1.3, o.gh - (o.g > 0.5 && o.op < 0.02 ? 3 : 0));
  const vy = lerp(ENDVY[s.prev] || 0, s.vy, s.prev ? smooth((s.a - 0.02) / 0.16) : 1), lift = (clamp(s.vx / 240) * 0.42 + clamp(vy / 320, -0.2, 1) * 0.35) * (1 - clamp(o.op)) * (1 - 0.7 * clamp(abs(lean)));
  const flip = cosY < 0, backView = sinY < -0.5;
  const farArm = () => { part++; drawArm(AF, -o.aw, -1); }, nearArm = () => { part++; drawArm(AN, o.aw, 0); }, cape = () => { part++; drawCape(o, sx, sh, lean, lift, s.move); };
  if (o.op > 0.06) { part++; drawCanopy(o, TX(sx + 1, o.cu - 3), TY(sx + 1, o.cu - 3), o.ct + rot, s.t); }
  const nx = TX(sx - 0.5, sh + 1), ny = TY(sx - 0.5, sh + 1); scarf(s, nx, ny, o, 10, 2.25, 1.9); part++; drawScarf(10, false, 1.35);
  if (!backView && !flip) cape();
  if (flip) nearArm(); else farArm();
  part++; if (flip) drawLeg(LN, 1.2, o.na, -1); else drawLeg(LF, -1.2, o.fa, -1);
  scarf(s, nx, ny, o, N, 2.45, 0); part++; drawScarf(N, false, 1.75);
  part++; if (flip) drawLeg(LF, -1.2, o.fa, 0); else drawLeg(LN, 1.2, o.na, 0);
  // coat: nipped waist, short front, long swallow tail that remembers where the hips were
  part++; const tn = atan2(LN[0] - o.px, o.py - LN[1]), tf = atan2(LF[0] - o.px, o.py - LF[1]), fr = clamp(max(tn, tf) * 0.62 + 0.18, -0.2, 1.5), bk = clamp(min(tn, tf) * 0.5 - 0.2 - o.ta * 0.5 - lift * 0.5, -2.2, 0.1) - o.sp * 0.4, cs = cos(o.sp), sn = sin(o.sp), md = (fr + bk) / 2, wv = sin(s.t * 6) * 0.5;
  const q = [], low = GROUND[s.move] ? 1 : -99, pt = (x, h) => q.push(TX(x, max(low, h)), TY(x, max(low, h))), hem = (an, l, dx = 0) => pt(o.px + sin(an) * l + dx, o.py - cos(an) * l);
  pt(wx - 2.6 * cs, wh + 2.6 * sn); pt(wx + 2.6 * cs, wh - 2.6 * sn); pt(o.px + 2.4 * cs, o.py - 1); hem(fr, 8.5, 0.8); hem(md, 5.5); hem(bk, 14.5, wv); hem(bk - 0.35, 7); pt(o.px - 2.4 * cs, o.py);
  const ax = TX(o.px, o.py), ay = TY(o.px, o.py); poly(q, M.coat, (x, y) => { const l = ((x - ax) * 0.8 - (y - ay - 3) * 0.3) / 5; return l < -0.9 ? 1 : l < 0 ? 2 : l < 1.1 ? 3 : 4; });
  const bx = TX(wx, wh), by = TY(wx, wh); cap(ax, ay, 2.5, bx, by, 2, M.coat); cap(bx, by, 2, TX(sx, sh - 1.3), TY(sx, sh - 1.3), 2.7, M.coat);
  put(round(TX(wx + 1.2, wh + 3)), round(TY(wx + 1.2, wh + 3)), M.leg + 3); put(round(TX(wx + 1, wh)), round(TY(wx + 1, wh)), M.leg + 3);
  if (backView || flip) cape();
  cap(TX(sx, sh), TY(sx, sh), 1.4, TX(hx - 0.5, hh - 2), TY(hx - 0.5, hh - 2), 1.1, M.dark, 0);
  drawHead(o, s, round(TX(hx, hh)), round(TY(hx, hh)), (o.hd + lean * 0.25 + (s.look ? s.look.y * 0.22 * o.lk : 0)) * (flip ? -1 : 1) + rot);
  part++; cap(nx - 1.3 * cosR, ny - 1.3 * sinR, 1.7, nx + 1.9 * cosR, ny + 0.4 + 1.9 * sinR, 1.7, M.scarf);
  if (o.wr > 0.01) { part++; drawScarf(N, true, 1.75); }
  if (flip) farArm(); else nearArm();
}
function flush(p, tint) {
  if (!img) { img = p.g.createImageData(W, W); out = new Uint32Array(img.data.buffer); }
  const ink = PAL[1];
  for (let y = 1; y < W - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
    const c = C[i], l = C[i - 1], r = C[i + 1], u = C[i - W], d = C[i + W]; if (!c) { out[i] = l | r | u | d ? ink : 0; continue; }
    const me = ID[i]; out[i] = PAL[c < M.glow && ((l && ID[i - 1] > me) || (r && ID[i + 1] > me) || (u && ID[i - W] > me) || (d && ID[i + W] > me)) ? c & ~7 : c];
  }
  if (tint) { const n = rgbOf(tint), D = img.data; for (let i = 0; i < D.length; i += 4) if (D[i + 3]) { D[i] = (D[i] + (n & 255)) >> 1; D[i + 1] = (D[i + 1] + (n >> 8 & 255)) >> 1; D[i + 2] = (D[i + 2] + (n >> 16 & 255)) >> 1; } }
  p.g.putImageData(img, 0, 0);
}
export default {
  id: 'wren', size: { w: 20, h: 52 },
  colours: { main: '#f7ead0', light: '#fffbec', dark: '#452c6c', accent: '#f54796' },
  draw(p, s) { paint(s, solve(s)); flush(p, s.tint); },
  /** For tools: the blended pose record. */
  pose: solve,
};
