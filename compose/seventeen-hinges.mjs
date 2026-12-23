// SEVENTEEN HINGES: an original progressive piece, synthesised sample by sample.
//   node compose/seventeen-hinges.mjs [--stats]
// One five-note cell (up a fifth, up a step, down a fourth, down a step) is both the riff, in sixteenths and minor,
// and the slow song in the clearing, in its relative major. At the climax the two are played together.
import { writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const WAV = resolve(here, '../../tools/seventeen-hinges.wav'), MP3 = resolve(here, '../demos/seventeen-hinges.mp3');
const STATS = process.argv.includes('--stats'), T0 = Date.now();
const SR = 44100, TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, db = x => 10 ** (x / 20), hz = m => 440 * 2 ** ((m - 69) / 12);
function rng(s) { s >>>= 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(17171), gauss = () => (R() + R() + R() + R() - 2) * 0.87;
const jit = (t, ms) => Math.max(0, t + gauss() * ms / 1000);

// ---------------------------------------------------------------- score helpers
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const N = s => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) throw Error('note ' + s); return PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
/** "D4:3 A4:1 -:2" to [{s, d, m}]; a trailing ~ slides into the note, ! accents it. */
const mel = (str, len) => { let s = 0; const o = []; for (const w of str.trim().split(/\s+/)) { const [n, d] = w.split(':'), acc = d.endsWith('!'), sl = n.endsWith('~'); if (n !== '-') o.push({ s, d: parseFloat(d), m: N(n.replace('~', '')), acc, sl }); s += parseFloat(d); } if (len && Math.abs(s - len) > 1e-6) throw Error(`length ${s} not ${len}: ${str}`); return o; };
const ch = str => str.split(' ').map(N);

const bars = []; let clock = 0.12;
/** Append a bar of `len` sixteenths at quarter = q, optionally sliding to q1 by its end. */
function bar(sec, len, q, q1 = q) { const a = 15 / q, b = 15 / q1, b0 = { sec, len, t: clock, a, b, i: bars.length }; b0.at = s => b0.t + a * s + (b - a) * s * s / (2 * len); clock = b0.at(len); bars.push(b0); return b0; }
const block = (sec, n, len, q) => Array.from({ length: n }, (_, i) => bar(sec, len, Array.isArray(q) ? q[i] : q));

const intro = block('intro', 4, 17, 138), riff = block('riff', 8, 17, 138), seven = block('seven', 12, 14, 138), five = block('five', 6, 20, 138);
const clear = block('clearing', 8, 20, [88, 90, 90, 87, 91, 92, 92, 92]);   // a triplet eighth here lasts exactly as long as
const build = block('build', 8, 14, 138);                                    // an eighth here: the bells carry straight over
const cl1 = block('climax1', 8, 17, 140), cl2 = block('climax2', 8, 17, 142), broad = [108, 107, 105, 98].map(q => bar('broad', 20, q));
const coda = [[17, 142, 146], [14, 146, 148], [11, 148, 150], [8, 150, 152], [5, 152, 152]].map(x => bar('coda', ...x)), last = bar('last', 16, 132);
const LEN = last.t + 7.6, SN = Math.ceil(LEN * SR);

// ---------------------------------------------------------------- dsp blocks
class St { constructor() { this.L = new Float32Array(SN); this.R = new Float32Array(SN); } }
const mono = () => new Float32Array(SN);
function biquad(type, f, q, g = 0) {
  const w = TAU * Math.min(f, SR * .49) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (g / 40), r = 2 * Math.sqrt(A) * al; let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -1 - c; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'pk') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else if (type === 'ls') { b0 = A * (A + 1 - (A - 1) * c + r); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - r); a0 = A + 1 + (A - 1) * c + r; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - r; }
  else { b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r); a0 = A + 1 - (A - 1) * c + r; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
function filt(x, ...specs) { for (const sp of specs) { const [b0, b1, b2, a1, a2] = biquad(...sp); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2 + 1e-20; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; } } return x; }
const eq = (st, ...sp) => { filt(st.L, ...sp); filt(st.R, ...sp); return st; };
function comp(st, thr, ratio, att, rel, make = 0, key = null) {
  const ca = Math.exp(-1 / (att * SR)), cr = Math.exp(-1 / (rel * SR)), mk = db(make), k = 1 - 1 / ratio, KL = key ? key.L : st.L, KR = key ? key.R : st.R; let e = 0, g = 1, mx = 0;
  for (let i = 0; i < SN; i++) { const p = Math.max(Math.abs(KL[i]), Math.abs(KR[i])); e = p > e ? ca * e + (1 - ca) * p : cr * e + (1 - cr) * p; if ((i & 7) === 0) { const o = 8.686 * Math.log(e + 1e-9) - thr, kn = 6, r = o < -kn / 2 ? 0 : o > kn / 2 ? o * k : k * (o + kn / 2) ** 2 / (2 * kn); g = db(-r); if (r > mx) mx = r; } st.L[i] *= g * mk; st.R[i] *= g * mk; }
  return mx;
}
/** Eight-line feedback delay network with Householder mixing, damping, slow modulation and input diffusion. */
function fdn(iL, iR, { t60, damp, size = 1, pre = 0.02, lowcut = 160 }) {
  const len = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797].map(x => Math.round(x * size)), M = 8192, mask = M - 1, bufs = len.map(() => new Float32Array(M)), lp = new Float64Array(8), g = len.map(l => 10 ** (-3 * l / (SR * t60))), out = new St(), v = new Float64Array(8), pd = Math.round(pre * SR);
  const ap = [142, 379, 107, 277].map(d => ({ d, b: new Float32Array(512), i: 0 })); const diff = (a, x) => { const r = a.b[(a.i - a.d) & 511], y = r - .62 * x; a.b[a.i & 511] = x + .62 * y; a.i++; return y; };
  for (let i = 0; i < SN; i++) {
    const a = i >= pd ? iL[i - pd] : 0, b = i >= pd ? iR[i - pd] : 0, xl = diff(ap[1], diff(ap[0], a)), xr = diff(ap[3], diff(ap[2], b)); let sum = 0;
    for (let k = 0; k < 8; k++) { const md = 5 + 4.5 * Math.sin(i * (0.5 + k * .13) * TAU / SR + k), di = md | 0, fr = md - di, p = i - len[k] + di, bf = bufs[k], s = bf[(p - 1) & mask] * (1 - fr) + bf[p & mask] * fr; lp[k] += (s - lp[k]) * (1 - damp); v[k] = lp[k] * g[k]; sum += v[k]; }
    sum *= .25; for (let k = 0; k < 8; k++) bufs[k][i & mask] = v[k] - sum + ((k & 1) ? xr : xl) * .35 + 1e-20;
    out.L[i] = v[0] - v[2] + v[4] - v[6] + .3 * v[1]; out.R[i] = v[1] - v[3] + v[5] - v[7] + .3 * v[0];
  }
  return eq(out, ['hp', lowcut, .7]);
}
function pingpong(iL, iR, tL, tR, fb, cut) { const o = new St(), a = Math.round(tL * SR), b = Math.round(tR * SR), c = 1 - Math.exp(-TAU * cut / SR); let l = 0, r = 0; for (let i = 0; i < SN; i++) { const x = i >= a ? (iL[i - a] + iR[i - a]) * .5 + fb * o.R[i - a] : 0, y = i >= b ? o.L[i - b] : 0; l += (x - l) * c; r += (y - r) * c; o.L[i] = l; o.R[i] = r * .9; } return eq(o, ['hp', 220, .7]); }
function chorus(st, depth, rate, mixv) { const c = [st.L.slice(), st.R.slice()], o = [st.L, st.R]; for (let k = 0; k < 2; k++) for (let i = 1200; i < SN; i++) { const d = 420 + depth * Math.sin(i * rate * TAU / SR + k * 2.1), j = d | 0, f = d - j; o[k][i] = c[k][i] * (1 - mixv * .4) + mixv * (c[k][i - j] * (1 - f) + c[k][i - j - 1] * f); } }

// ---------------------------------------------------------------- strings (Karplus-Strong)
/** A plucked string: pick-position comb, tuned loop, loss filter, damping at release. */
function pluck(out, t, m, dur, v, { t60 = 4, s = .3, pick = .13, bright = .5, noise = .25, rel = .05, bend = 0 } = {}) {
  const P = SR / hz(m), L = Math.floor(P - s - .2), fr = P - s - L, c = (1 - fr) / (1 + fr), d = new Float64Array(L), g0 = 10 ** (-3 * P / (SR * t60)), g1 = 10 ** (-3 * P / (SR * rel)), i0 = Math.round(t * SR), nOn = Math.round(dur * SR), n = Math.min(SN - i0, nOn + Math.round(rel * 1.6 * SR)), k = clamp(bright * (.55 + .6 * v), .012, .98);
  const pp = Math.max(1, Math.round(pick * L)); for (let i = 0; i < L; i++) d[i] = (R() * 2 - 1) * noise; d[0] += 3; d[pp] -= 3; d[(pp * 2) % L] += .5;
  let lp = 0, mean = 0, pk = 0; for (let r = 0; r < 2; r++) for (let i = 0; i < L; i++) { lp += (d[i] - lp) * k; if (r) d[i] = lp; } for (let i = 0; i < L; i++) mean += d[i] / L; for (let i = 0; i < L; i++) { d[i] -= mean; pk += d[i] * d[i]; } pk = v * .32 / Math.sqrt(pk / L + 1e-9);
  let p = 0, x1 = 0, a1 = 0, y1 = 0; for (let i = 0; i < n; i++) { const o = d[p], w = (1 - s) * o + s * x1; x1 = o; const y = c * w + a1 - c * y1; a1 = w; y1 = y; d[p] = y * (i < nOn ? g0 : g1); if (++p === L) p = 0; out[i0 + i] += o * pk * (i < 24 ? i / 24 : 1); }
}
/** One long singing string: legato, slides, delayed vibrato; notes re-excite it without stopping it. */
function sing(out, ev, { t60 = 7, s = .22, vib = .28, bright = .5, atk = 1 } = {}) {
  const M = 2048, mk = M - 1, d = new Float64Array(M); ev.sort((a, b) => a.t - b.t);
  for (let q = 0; q < ev.length;) {
    let z = q; while (z + 1 < ev.length && ev[z + 1].t - (ev[z].t + ev[z].d) < .03) z++;
    d.fill(0); let w = 0, x1 = 0, cur = ev[q].m, exc = 0, lpx = 0, k = q, a = ev[q].t; const i0 = Math.round(a * SR), iEnd = Math.min(SN - 1, Math.round((ev[z].t + ev[z].d + .12) * SR)); let age = 0, e = ev[q], gl = 1, amp = 0;
    let nxt = i0; for (let i = i0; i < iEnd; i++) {
      if (k <= z && i >= nxt) { e = ev[k]; age = 0; exc = Math.round(SR / hz(e.m)); gl = 1 - Math.exp(-1 / ((e.sl ? .045 : k === q ? .001 : .007) * SR)); if (k === q) cur = e.m - (e.sl ? 2 : 0); k++; nxt = k <= z ? Math.round(ev[k].t * SR) : 1e12; }
      const sec = age / SR; cur += (e.m - cur) * gl; const vb = vib * clamp((sec - .16) / .3, 0, 1) * Math.sin(TAU * (5.3 + .25 * Math.sin(sec * 1.7)) * sec), P = SR / hz(cur + vb) - s, j = P | 0, f = P - j;
      const ym = d[(w - j + 1) & mk], y0 = d[(w - j) & mk], yp = d[(w - j - 1) & mk], y2 = d[(w - j - 2) & mk], r = y0 + .5 * f * (yp - ym + f * (2 * ym - 5 * y0 + 4 * yp - y2 + f * (3 * (y0 - yp) + y2 - ym)));
      const lpv = (1 - s) * r + s * x1; x1 = r; const over = i > (ev[z].t + ev[z].d) * SR; let x = 0; if (age < exc) { const u = age / exc; x = ((R() * 2 - 1) * .35 + (u < .12 ? 1.6 : u < .24 ? -1.6 : 0)) * e.v * atk * (k - 1 === q ? 1 : .5); } lpx += (x - lpx) * bright;
      const yv = lpv * (over ? .9 : 10 ** (-3 * P / (SR * t60))) + lpx * .5; d[w & mk] = yv; w++; age++; amp += (e.v - amp) * .002; out[i] += yv * amp;
    }
    q = z + 1;
  }
}
/** Two-stage tube-style drive at 4x, then a closed-back 4x12 shaped by filters, gated by the dry signal. */
function amp(x, { drive, tight = 130, mid = 3, bias = .16, top = 4700, gate = .006 }) {
  const env = new Float32Array(SN); let e = 0; for (let i = 0; i < SN; i++) { const a = Math.abs(x[i]); e = a > e ? e + (a - e) * .2 : e * .99955; env[i] = e; }
  filt(x, ['hp', tight, .7], ['pk', 850, .7, mid], ['hs', 3800, .7, -5]);
  let p = 0, h1 = 0, l1 = 0, l2 = 0, l3 = 0; const hc = 1 - Math.exp(-TAU * 60 / (4 * SR)), lc = 1 - Math.exp(-TAU * 7000 / (4 * SR)), off = Math.tanh(bias);
  for (let i = 0; i < SN; i++) { const n = x[i] * drive, stp = (n - p) / 4; let y = 0; for (let k = 1; k < 5; k++) { let u = Math.tanh((p + stp * k) + bias) - off; h1 += (u - h1) * hc; u = Math.tanh((u - h1) * 3.4 - .1) + .0997; l1 += (u - l1) * lc; l2 += (l1 - l2) * lc; l3 += (l2 - l3) * lc; y += l3; } p = n; x[i] = y * .25; }
  filt(x, ['hp', 78, .9], ['pk', 130, 1, 5], ['pk', 480, 1.2, -3], ['pk', 1500, 1, -2.5], ['pk', 2800, 1.3, 4], ['lp', top, .9], ['lp', top * 1.12, .62], ['pk', 5600, 3, -6]);
  let g = 0; for (let i = 0; i < SN; i++) { const w = env[i] > gate ? 1 : env[i] / gate; g += (w - g) * (w > g ? .02 : .003); x[i] *= g * g; }
  return x;
}

// ---------------------------------------------------------------- wavetable, fm and additive voices
const TB = 2048, tabs = new Map();
/** Band-limited single cycle with a spectrum chosen per note, so nothing aliases. */
function table(kind, m) {
  const key = kind + Math.round(m); if (tabs.has(key)) return tabs.get(key); const f = hz(Math.round(m)), t = new Float32Array(TB + 1), H = Math.min(90, Math.floor(15000 / f)), pr = rng(m * 7 + kind.length);
  const form = (F, bw) => h => 1 / (1 + ((h * f - F) / bw) ** 2), a1 = form(640, 110), a2 = form(1080, 130), a3 = form(2700, 300); let pk = 0;
  for (let h = 1; h <= H; h++) { const F = h * f, a = kind === 'choir' ? (a1(h) + .55 * a2(h) + .22 * a3(h) + .05) / h ** .55 : kind === 'pad' ? 1 / h / (1 + (F / 1400) ** 2) : kind === 'string' ? 1 / h ** .9 / (1 + (F / 3800) ** 2) * (1 + .7 * form(1200, 500)(h)) : kind === 'flute' ? [0, 1, .34, .12, .07, .03][h] || 0 : kind === 'organ' ? [0, 1, .8, .55, .5, 0, .28, 0, .3, 0, .12, 0, .1][h] || 0 : 1 / h, ph = pr() * TAU; if (a > 1e-4) for (let i = 0; i < TB; i++) t[i] += a * Math.sin(TAU * h * i / TB + ph); }
  for (let i = 0; i < TB; i++) pk += t[i] * t[i]; pk = .35 / Math.sqrt(pk / TB); for (let i = 0; i < TB; i++) t[i] *= pk; t[TB] = t[0]; tabs.set(key, t); return t;
}
function ens(st, kind, t, m, dur, v, { n = 4, det = 9, att = .2, rel = .4, vib = .06, wide = .9, pan = 0, swell = 0 } = {}) {
  const tb = table(kind, m), i0 = Math.round(t * SR), len = Math.min(SN - i0, Math.round((dur + rel * 3) * SR));
  for (let k = 0; k < n; k++) {
    const sp = n > 1 ? k / (n - 1) * 2 - 1 : 0, f0 = hz(m + sp * det / 100 + gauss() * .012), p = clamp(pan + sp * wide * (k & 1 ? 1 : -1), -1, 1), gl = Math.cos((p + 1) * Math.PI / 4) * v / Math.sqrt(n), gr = Math.sin((p + 1) * Math.PI / 4) * v / Math.sqrt(n), vr = 4.6 + R() * 1.2, vp = R() * TAU; let ph = R(), a = 0, inc = 0;
    for (let i = 0; i < len; i++) { const s = i / SR; if ((i & 31) === 0) { inc = f0 * (1 + vib * .0578 * clamp(s * 1.5 - .3, 0, 1) * Math.sin(TAU * vr * s + vp)) / SR; a = (s < att ? .5 - .5 * Math.cos(Math.PI * s / att) : 1) * (s > dur ? Math.exp(-(s - dur) / rel * 2.2) : 1) * (swell ? .35 + .65 * Math.min(1, s / dur) ** swell : 1); } ph += inc; if (ph >= 1) ph -= 1; const q = ph * TB, j = q | 0, y = (tb[j] + (tb[j + 1] - tb[j]) * (q - j)) * a; st.L[i0 + i] += y * gl; st.R[i0 + i] += y * gr; }
  }
}
/** Breathy additive flute, mono with a little shimmer of air. */
function flute(st, t, m, dur, v) { const i0 = Math.round(t * SR), n = Math.min(SN - i0, Math.round((dur + .25) * SR)), tb = table('flute', m), f = hz(m); let ph = 0, b = 0, b2 = 0; for (let i = 0; i < n; i++) { const s = i / SR, a = Math.min(1, s / .07) * (s > dur ? Math.exp(-(s - dur) * 16) : 1), vb = clamp((s - .25) * 2, 0, 1) * Math.sin(TAU * 4.9 * s); ph += f * (1 + .0045 * vb - .012 * Math.exp(-s * 40)) / SR; ph -= ph | 0; const q = ph * TB, j = q | 0, nz = R() * 2 - 1; b += (nz - b) * .25; b2 += (b - b2) * .06; const y = (tb[j] * (1 + .12 * vb) + (b - b2) * (.1 + .5 * Math.exp(-s * 22))) * a * v; st.L[i0 + i] += y * .74; st.R[i0 + i] += y * .66; } }
/** Glass pluck: 1:3.5 and 1:1 FM pairs whose indices collapse quickly. */
function glass(st, t, m, v, pan, dec = .5, idx = 1) { const i0 = Math.round(t * SR), n = Math.min(SN - i0, Math.round(dec * 5 * SR)), w = TAU * hz(m) / SR, gl = Math.cos((pan + 1) * Math.PI / 4) * v * .5, gr = Math.sin((pan + 1) * Math.PI / 4) * v * .5, kA = Math.exp(-1 / (dec * SR)), kI = Math.exp(-1 / (.06 * SR)), kJ = Math.exp(-1 / (.3 * SR)); let a = 1, x = (1 + v) * idx, z = .9 * idx; for (let i = 0; i < n; i++) { const y = Math.sin(w * i + x * Math.sin(w * 3.503 * i) + z * Math.sin(w * 1.002 * i)) * a * (i < 50 ? i / 50 : 1); a *= kA; x *= kI; z *= kJ; st.L[i0 + i] += y * gl; st.R[i0 + i] += y * gr; } }
/** Tine electric piano with key-velocity bark and slow stereo tremolo. */
function tine(st, t, m, dur, v) { const i0 = Math.round(t * SR), n = Math.min(SN - i0, Math.round((dur + .5) * SR)), w = TAU * hz(m) / SR, dc = 1.9 - (m - 48) * .02; for (let i = 0; i < n; i++) { const s = i / SR, a = Math.min(1, s / .003) * Math.exp(-s / dc) * (s > dur ? Math.exp(-(s - dur) * 11) : 1), y = (Math.sin(w * i + (.35 + 1.5 * v) * Math.exp(-s * 2.2) * Math.sin(w * i + .3)) + .16 * v * Math.exp(-s * 13) * Math.sin(w * 14.02 * i)) * a * v * .4, tr = .22 * Math.sin(TAU * 4.1 * (t + s)); st.L[i0 + i] += y * (1 + tr) * .7; st.R[i0 + i] += y * (1 - tr) * .7; } }

// ---------------------------------------------------------------- drums
function modes(len, list, seed) { const o = new St(), n = Math.round(len * SR), r = rng(seed); o.n = n; for (const [f, d, a] of list) for (const c of [o.L, o.R]) { const k = 2 * Math.cos(TAU * f / SR), q = Math.exp(-1 / (d * SR)); let y1 = 0, y2 = -Math.sin(TAU * f / SR) * (r() < .5 ? -1 : 1), g = a * (.5 + r()); for (let i = 0; i < n; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; g *= q; c[i] += y * g; } } return o; }
function shorten(o) { const n = o.n; return { L: o.L.slice(0, n), R: o.R.slice(0, n) }; }
function cym(len, lo, hi, n, seed, dec, nz, att = 0) {
  const r = rng(seed), l = []; for (let i = 0; i < n; i++) { const f = lo * (hi / lo) ** ((i + r() * .9) / n); l.push([f, dec * (lo / f) ** .35 * (.5 + r()), (n > 100 ? .034 : .05) * (f < 1200 ? .4 : 1)]); }
  const o = shorten(modes(len, l, seed)), m = o.L.length; for (const c of [o.L, o.R]) { const z = new Float32Array(m); for (let i = 0; i < m; i++) z[i] = (r() * 2 - 1); filt(z, ['hp', 5200, .7], ['lp', 13500, .7]); for (let i = 0; i < m; i++) { const s = i / SR; c[i] = (c[i] + z[i] * nz * (Math.exp(-s / (dec * .3)) + .8 * Math.exp(-s * 60))) * (att ? 1 - Math.exp(-s / att) : 1) * Math.min(1, (m - i) / 2000); } filt(c, ['hp', lo < 900 ? 420 : 3000, .7]); }
  return o;
}
const CY = { crashA: cym(3.6, 380, 14500, 280, 5, .95, 1.1, .002), crashB: cym(3.2, 460, 15000, 260, 9, .8, 1.1, .002), china: cym(1.9, 330, 11000, 200, 21, .45, 1, .001), ride: cym(1.5, 700, 13500, 170, 33, .5, .22), bell: cym(1.3, 1100, 8000, 11, 41, .55, .04), hat: cym(.11, 3200, 14500, 40, 51, .024, 1.1), hat2: cym(.13, 3000, 14500, 40, 57, .03, 1), open: cym(.75, 2900, 15000, 140, 61, .17, 1.1) };
const hits = { k: [], s: [], t: [] };
function smp(st, o, t, v, pan = 0, rate = 1, rev = 0) { const i0 = Math.round(t * SR), n = Math.min(SN - i0, Math.floor(o.L.length / rate) - 1), gl = v * Math.min(1, 1 - pan), gr = v * Math.min(1, 1 + pan); for (let i = Math.max(0, -i0); i < n; i++) { const q = (rev ? n - i : i) * rate, j = q | 0, f = q - j; st.L[i0 + i] += (o.L[j] * (1 - f) + o.L[j + 1] * f) * gl; st.R[i0 + i] += (o.R[j] * (1 - f) + o.R[j + 1] * f) * gr; } }
function kick(st, t, v) { const i0 = Math.round(t * SR), n = Math.min(SN - i0, SR * .34 | 0); let ph = 0, lp = 0; for (let i = 0; i < n; i++) { const s = i / SR; ph += TAU * (51 + 95 * Math.exp(-s * 55) + 210 * Math.exp(-s * 320)) / SR; lp += ((R() * 2 - 1) - lp) * .45; const y = Math.tanh((Math.sin(ph) * Math.exp(-s / .1) * 1.5 + lp * .9 * Math.exp(-s * 330) + Math.sin(TAU * 3300 * s) * .5 * Math.exp(-s * 420)) * (.8 + .5 * v)) * v * Math.min(1, (n - i) / 900); st.L[i0 + i] += y; st.R[i0 + i] += y; } hits.k.push(t); }
const snBuf = [0, 1, 2, 3].map(q => { const r = rng(70 + q), n = SR * .42 | 0, z = [new Float32Array(n), new Float32Array(n)]; for (const c of z) { for (let i = 0; i < n; i++) c[i] = r() * 2 - 1; filt(c, ['hp', 900, .7], ['pk', 2300, 1, 5], ['pk', 5200, 1, 4], ['lp', 11500, .7]); } return z; });
function snare(st, t, v) { const i0 = Math.round(t * SR), n = Math.min(SN - i0, SR * .42 | 0), z = snBuf[R() * 4 | 0], gh = v < .45, f = 188 * (1 + gauss() * .012); let p1 = 0; for (let i = 0; i < n; i++) { const s = i / SR; p1 += TAU * f * (1 + .55 * Math.exp(-s * 110)) / SR; const b = (Math.sin(p1) * Math.exp(-s / .062) + .55 * Math.sin(p1 * 1.72 + .4) * Math.exp(-s / .04)) * (gh ? .32 : .62), e = 1.9 * (.55 * Math.exp(-s / (gh ? .035 : .1)) + .8 * Math.exp(-s / .014)) * (.5 + .5 * v); st.L[i0 + i] += Math.tanh((b + z[0][i] * e) * 1.3) * v * .8; st.R[i0 + i] += Math.tanh((b + z[1][i] * e) * 1.3) * v * .8; } hits.s.push(t); }
function tom(st, t, w, v) { const f = [168, 122, 84][w], pan = [-.42, .08, .46][w], i0 = Math.round(t * SR), n = Math.min(SN - i0, SR * .6 | 0); let p = 0, lp = 0; for (let i = 0; i < n; i++) { const s = i / SR; p += TAU * f * (1 + .5 * Math.exp(-s * 28)) / SR; lp += ((R() * 2 - 1) - lp) * .4; const y = Math.tanh((Math.sin(p) * Math.exp(-s / .17) + .3 * Math.sin(p * 1.59) * Math.exp(-s / .07) + lp * .8 * Math.exp(-s * 140)) * 1.4) * v * Math.min(1, (n - i) / 800); st.L[i0 + i] += y * Math.min(1, 1 - pan); st.R[i0 + i] += y * Math.min(1, 1 + pan); } }

// ---------------------------------------------------------------- stems
const gL = mono(), gR = mono(), lead = mono(), lead2 = mono(), bassDI = mono(), cl = new St(), nyl = new St(), ep = new St(), pad = new St(), choir = new St(), bell = new St(), org = new St(), flt = new St(), dk = new St(), ds = new St(), dt = new St(), dc = new St();
const clM = [mono(), mono()], nyM = mono();

// ---- the riff. Degrees in natural minor, so it can stand on any step of the scale; it is rewritten for each metre.
const SC = [0, 2, 3, 5, 7, 8, 10], deg = (k, sc = SC) => { const o = Math.floor(k / 7); return sc[k - 7 * o] + 12 * o; };
const RIFF = {
  '17a': '0:2:0p 2:1:0m 3:1:4s 4:2:5p 6:2:2p 8:1:0m 9:1:0m 10:2:4s 12:2:3p 14:1:1s 15:1:2s 16:1:-1s', '17b': '0:2:0p 2:1:0m 3:1:4s 4:2:5p 6:2:2p 8:1:0m 9:1:0m 10:2:6p 12:1:5s 13:1:4s 14:1:3s 15:1:2s 16:1:1s',
  '14a': '0:2:0p 2:1:0m 3:1:4s 4:2:5p 6:2:2p 8:1:0m 9:2:4s 11:1:3s 12:1:1s 13:1:-1s', '14g': '0:1:0m 1:1:0m 3:1:0m 4:2:4s 7:1:0m 8:1:0m 9:1:5s 11:2:2s 13:1:0m',
  '20a': '0:2:0p 2:1:4s 3:2:5p 5:1:2s 6:1:0m 7:1:0m 8:2:4s 10:2:0p 12:1:4s 13:2:5p 15:1:2s 16:1:3s 17:1:1s 18:1:2s 19:1:-1s', '20b': '0:2:0p 2:1:4s 3:2:5p 5:1:2s 6:1:0m 7:1:0m 8:2:6p 10:1:0m 11:1:0m 12:1:7s 13:2:6p 15:1:5s 16:1:4s 17:1:3s 18:1:2s 19:1:1s',
  '11': '0:2:0p 2:1:0m 3:1:4s 4:2:5p 6:2:2p 8:1:3s 9:1:1s 10:1:-1s', '8': '0:2:0p 2:1:0m 3:1:4s 4:2:5p 6:2:2p', '5': '0:1:0p 1:1:0m 2:1:0m 3:1:4s 4:1:5p' };
const parsed = Object.fromEntries(Object.entries(RIFF).map(([k, s]) => [k, s.split(' ').map(w => { const [a, b, c] = w.split(':'); return { s: +a, d: +b, k: parseInt(c), ty: c.slice(-1) }; })]));
const LOW = 38;   // D2, the lowest guitar string; the bass sits an octave below
/** Drive flattens a pick stroke, so its shape is written again after the amplifier: bite, settle, lift before the next. */
const handL = mono(), handR = mono(), handB = mono();
function hand(a, t, d, ty) { const i0 = Math.round(t * SR), n = Math.round(d * SR), lift = Math.min(n * .3, SR * (ty === 'b' ? .014 : .017)); for (let i = -60; i < n && i0 + i < SN; i++) { const s = Math.max(0, i) / SR, e = ty === 'm' ? 1.12 * Math.exp(-s / .052) : ty === 'b' ? .8 + .5 * Math.exp(-s / .06) : .76 + .5 * Math.exp(-s / .055); if (i0 + i >= 0) a[i0 + i] = e * Math.min(1, (n - i) / lift); } }
/** Palm-muted, single and chord strokes on both rhythm guitars: two separate performances. */
function stroke(t, d, m, ty, v, sc, tr) {
  for (const [out, det, hd] of [[gL, -.035, handL], [gR, .04, handR]]) {
    const tt = jit(t, 3.2); hand(hd, tt, d, ty); const vv = v * (.92 + .12 * R()), pick = .09 + .05 * R(), o = ty === 'm' ? { t60: .2, s: .45, bright: .2, noise: .4, rel: .03, pick } : { t60: 5, s: .28, bright: .3, noise: .25, rel: .035, pick };
    const notes = ty === 'p' ? [m, m + 7, m + 12] : ty === 'P' ? [m, m + 7, m + 12, m + 19] : [m];
    notes.forEach((n, i) => pluck(out, tt + i * .0016, n + det + gauss() * .012, Math.max(.05, d - (ty === 'm' ? .004 : .012)), vv * (ty === 'm' ? 1.05 : i ? .72 : .95), o));
  }
}
function playRiff(b, name, { k = 0, tr = 0, v = .85, sc = SC, muted = 0, upto = 99, from = 0 } = {}) { for (const n of parsed[name]) if (n.s < upto && n.s >= from) { let dd = k + n.k; stroke(b.at(n.s), b.at(n.s + n.d) - b.at(n.s), LOW + tr + deg(dd, sc), muted ? 'm' : n.ty, v * (n.s === 0 ? 1.08 : 1) * (n.ty === 'm' ? .92 : 1), sc, tr); } }
function bassNote(t, d, m, v, o = {}) { t = jit(t + .002, 3); hand(handB, t, d, 'b'); pluck(bassDI, t, m, d - .012, v * (o.soft ? .36 : 1) * (.93 + .12 * R()), { t60: o.soft ? 5 : 3.6, s: o.soft ? .4 : .3, bright: o.soft ? .045 : .065, noise: .2, pick: .17, rel: .05, ...o }); }
const bassLine = (b, str, tr = 0, v = .85, o) => mel(str, b.len).forEach((n, i) => bassNote(b.at(n.s), b.at(n.s + n.d) - b.at(n.s), n.m + tr, v * (n.s === 0 ? 1.08 : n.d < 2 ? .9 : 1), o));
const bassRiff = (b, name, k, tr = 0, v = .85, sc = SC) => parsed[name].forEach(n => bassNote(b.at(n.s), b.at(n.s + n.d) - b.at(n.s), LOW - 12 + tr + deg(k + n.k, sc), v));
const ldA = [], ldB = [];
const leadLine = (b, str, tr = 0, v = .8, into = ldA) => mel(str, b.len).forEach(n => { const t = jit(b.at(n.s) + .004, 5); into.push({ t, d: b.at(n.s + n.d) - t - .004, m: n.m + tr, v: v * (n.acc ? 1.15 : 1), sl: n.sl }); });
/** The same line a diatonic third higher and an octave down: a sixth below. */
const under = (str, sc) => str.replace(/([A-G][#b]?-?\d)(~?):/g, (_, n, sl) => { let m = N(n) - 12, c = 0; while (c < 2) { m++; if (sc.has(m % 12)) c++; } const nm = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][m % 12] + (Math.floor(m / 12) - 1); return nm + sl + ':'; });

/** Drum bar: strings of steps. X accent, x plain, o ghost, r (hats) open. */
function drums(b, p, lv = 1) {
  const V = { X: 1, x: .78, o: .26, r: .8 };
  for (const [part, str] of Object.entries(p)) { if (str.length !== b.len) throw Error(`${b.sec} ${part} ${str.length}/${b.len}`); [...str].forEach((c, i) => {
    if (c === '.') return; const t0 = b.at(i), v = lv * (V[c] || .8) * (.93 + .12 * R());
    if (part === 'k') kick(dk, jit(t0, 1.8), v); else if (part === 's') snare(ds, jit(t0 + .003, 2.5), v); else if (part === 't') tom(dt, jit(t0, 3), +c - 1, lv * (.8 + .2 * R()));
    else if (part === 'h') { if (c === 'r') smp(dc, CY.open, jit(t0, 2.5), .7 * v, .3, .98 + R() * .04); else smp(dc, R() < .5 ? CY.hat : CY.hat2, jit(t0, 2.5), 1.15 * v * (c === 'o' ? 1.4 : 1), .3, .97 + R() * .06); }
    else if (part === 'r') { smp(dc, CY.ride, jit(t0, 2.5), .55 * v, -.34, .99 + R() * .02); if (c === 'X') smp(dc, CY.bell, t0, .3 * v, -.34); }
    else if (part === 'c') smp(dc, c === 'X' ? CY.crashA : c === 'x' ? CY.crashB : CY.china, jit(t0, 1.5), (c === 'o' ? .5 : .62) * lv, c === 'X' ? -.45 : c === 'x' ? .5 : .15);
  }); }
}
/** A cycle of chord tones run at its own period across the bar lines. */
let arpPh = 0;
function arp(b, chord, { step = 1, cyc = [0, 2, 1, 3, 2], v = .4, dec = .22, idx = 1, tr = 0, acc = 3, wide = .75, grow = 0 } = {}) { for (let s = 0; s < b.len - 1e-6; s += step) { const c = cyc[arpPh % cyc.length], m = chord[c % chord.length] + 12 * Math.floor(c / chord.length) + tr, a = arpPh % acc === 0 ? 1.25 : .82; glass(bell, jit(b.at(s), 2.5), m, v * a * (1 + grow * s / b.len) * (.92 + .14 * R()), wide * Math.sin(arpPh * 1.257), dec, idx); arpPh++; } }
const chordPad = (st, kind, b, notes, v, o = {}, tr = 0, s0 = 0, s1 = b.len) => notes.forEach((m, i) => ens(st, kind, Math.max(0, b.at(s0) - .02), m + tr, b.at(s1) - b.at(s0), v * (i === notes.length - 1 ? 1.1 : .9), o));

// ================================================================= 1. INTRO, 17/16: the riff whispered on a clean guitar
const cln = (b, s, d, m, v, side = 0) => { const t = jit(b.at(s), 4), D = b.at(s + d) - b.at(s); pluck(clM[side], t, m, D + .12, v, { t60: 2.8, s: .3, bright: .3, noise: .14, pick: .2, rel: .12 }); };
intro.forEach((b, i) => {
  const nm = i % 2 ? '17b' : '17a', v = [.5, .56, .64, .74][i], stop = i === 3 ? 12 : 99;
  for (const n of parsed[nm]) if (n.s < stop) { cln(b, n.s, n.d, LOW + 12 + deg(n.k), v * (n.s === 0 ? 1.15 : n.ty === 'm' ? .7 : 1)); if (i > 0 && n.ty === 'p') cln(b, n.s, n.d + 1, LOW + 24 + deg(n.k + 2), v * .55, 1); }
  if (i > 0) { chordPad(pad, 'pad', b, ch(['', 'D3 A3 E4', 'Bb2 F3 A3 D4', 'C3 G3 Bb3 E4'][i]), .13 + i * .035, { att: .5, rel: .3 }, 0, 0, i === 3 ? 12 : 17); bassLine(b, ['', 'D2:8 C2:4 A1:5', 'Bb1:8 A1:4 F1:5', 'G1:8 A1:4 -:5'][i], 0, .5, { soft: 1 }); }
  if (i === 2) arp(b, ch('F5 A5 D6 E6'), { v: .13 }); if (i === 3) for (let s = 0; s < 12; s++) glass(bell, jit(b.at(s), 2), ch('E5 G5 C6 D6')[[0, 2, 1, 3, 2][s % 5]], .15 + s * .012, .7 * Math.sin(s * 1.257), .2);
});
drums(intro[1], { h: 'o...o...o...o....' }, .8); drums(intro[2], { h: 'o.o.x.o.o.o.x.o.o', k: 'x...........x....' }, .6); drums(intro[3], { h: 'x.o.x.o.x.o.x....', k: 'x...x...x...X....', s: '............X....', t: '.............112' + '3' }, .85);
smp(dc, CY.crashB, riff[0].t - CY.crashB.L.length / 1.35 / SR, .42, 0, 1.35, 1);

// ================================================================= 2. THE RIFF, 17/16
const RK = [0, 0, -2, -1, 0, 0, 3, -3], HM = [0, 2, 3, 5, 7, 8, 11];
const B2 = ['D1:3 A1:1 D2:2 C2:2 A1:2 F1:2 G1:2 E1:1 F1:1 A1:1', 'D1:3 A1:1 Bb1:2 A1:2 D2:2 C2:2 Bb1:1 A1:1 G1:1 F1:1 E1:1', 'Bb1:4 F1:2 D2:2 Bb1:2 A1:2 F1:2 D2:1 C2:1 A1:1', 'C2:4 G1:2 E2:2 C2:2 Bb1:2 G1:2 E1:1 F1:1 G1:1',
  'D1:3 D2:1 C2:2 A1:2 F2:2 E2:2 C2:2 A1:1 F1:1 E1:1', 'D1:3 A1:1 Bb1:2 F1:2 D2:2 C2:2 Bb1:1 A1:1 G1:1 F1:1 E1:1', 'G1:4 D2:2 Bb1:2 G1:2 F2:2 E2:2 D2:1 Bb1:1 A1:1', 'A1:4 E1:2 G1:2 A1:2 C#2:2 E2:1 D2:1 C#2:1 Bb1:1 G1:1'];
const S2P = ['F4 A4 D5 E5', 'E4 A4 D5 F5', 'F4 A4 D5 E5', 'E4 G4 Bb4 D5', 'F4 A4 D5 E5', 'E4 A4 C5 F5', 'F4 Bb4 D5 A5', 'E4 G4 C#5 F5'];
riff.forEach((b, i) => {
  playRiff(b, i % 2 ? '17b' : '17a', { k: RK[i], sc: i === 7 ? HM : SC, v: .86 }); bassLine(b, B2[i], 0, .88);
  if (i < 7) drums(b, i % 2 ? { k: 'X.x...x.xx.x..x.x', s: 'o...X..o.o..X.o.o', h: 'X.x.X.x.X.x.X.x.x' } : { k: 'X.x...x.xx.x..x..', s: '....X..o.o..X..oo', h: 'X.x.X.x.X.x.X.r..' });
  else drums(b, { k: 'X.x...x.x.x.x...x', s: '....X..oX.oxX.xxX', t: '.............1.23'.replace('1.', '..'), h: 'X.x.X.x.........' + '.' });
  if (i === 0 || i === 4) drums(b, { c: (i ? 'x' : 'X') + '................' });
  if (i === 2 || i === 6) drums(b, { c: 'x................' }, .7);
  if (i > 3) arp(b, ch(S2P[i]).map(m => m + 12), { v: .3, dec: .16 });
  chordPad(org, 'organ', b, ch(S2P[i]), .1 + (i > 3 ? .03 : 0), { n: 2, det: 5, att: .02, rel: .08, vib: .1, wide: .7 }, 0, 0, 7);
});
// the first answer: a lead that turns the cell around, rising over the second half
['-:8 A4~:4 D5:3 E5:2', 'F5:6 E5:2 C5:4 A4:5', '-:2 Bb4:2 D5:4 G5:4 F5:2 E5:1 D5:2', 'E5~:6 G5:2 C#5:4 -:5'].forEach((s, i) => leadLine(riff[4 + i], s, 0, .72));

// ================================================================= 3. SEVEN: 7/8 groove, the bass has the tune first, a five-note synth cycle turns against it
const C7 = ['F4 A4 C5 E5', 'E4 A4 C5 F5', 'D4 A4 C5 F5', 'F4 A4 Bb4 D5', 'F4 A4 C5 E5', 'G4 A4 C5 F5', 'G4 Bb4 D5 F5', 'G4 A4 C#5 E5', 'F4 A4 D5 E5', 'E4 G4 C5 D5', 'F4 A4 C5 D5', 'E4 G4 C#5 A5'], K7 = [0, 2, -2, -4 + 7, 0, 2, null, -3, -2, -1, 0, null];
const B3 = ['D2:3 A1:1 C2:2 D2:2 F2:2 E2:1 C2:1 A1:2', 'F1:4 C2:2 A1:2 F2:3 E2:1 C2:2', 'Bb1:3 F2:1 D2:2 A2:2 F2:2 D2:1 C2:1 Bb1:2', 'G1:4 D2:2 F2:2 Bb1:3 A1:1 G1:1 F1:1', 'D1:4 A1:2 D2:2 C2:3 A1:3', 'F1:4 C2:4 A1:3 E1:3', 'Eb1:4 Bb1:2 G1:2 D2:3 Bb1:3', 'A1:4 E1:2 G1:2 C#2:3 A1:3', 'Bb1:4 F1:4 D2:3 A1:3', 'C2:4 G1:4 E2:3 D2:1 C2:2', 'D2:3 C2:1 A1:4 F1:3 G1:2 G#1:1'];
const L3 = ['D5~:4 A5:4 Bb5:2 F5:4', 'E5:2 F5:2 C5:4 A4:6', 'Bb4:4 G5~:4 F5:2 D5:4', 'C#5:4 E5:4 G5:3 E5:3', 'F5:4 D6~:4 C6:2 A5:4', 'G5:4 E5:4 C6~:6', 'A5:4 Bb5:2 A5:2 F5:3 D5:3'];
const RUN = 'A2 C#3 E3 G3 Bb3 A3 G3 E3 F3 E3 C#3 D3 C#3 Bb2'.split(' ').map(N);
arpPh = 0;
seven.forEach((b, i) => {
  if (i < 11) {
    const root = LOW + (i === 6 ? 1 : deg(K7[i])); if (i < 4) { for (const [s, k] of [[4, 0], [6, 2], [9, 1], [11, 3], [12, 2]]) cln(b, s, s === 6 || s === 9 ? 1 : 2, ch(C7[i])[k] + 12, s === 4 || s === 11 ? .5 : .34, s & 1); } else for (const n of parsed['14g']) { const m = n.ty === 'm' ? root : root + (i === 6 ? [0, 4, 7, 11, 7, 11, 14][n.k] : deg(K7[i] + n.k, i === 7 ? HM : SC) - deg(K7[i])); stroke(b.at(n.s), b.at(n.s + n.d) - b.at(n.s), m, i > 3 && n.s % 4 === 0 && n.ty === 's' ? 'p' : n.ty, (i < 4 ? .62 : .74) * (n.s === 0 ? 1.1 : 1)); }
    bassLine(b, B3[i], 0, i < 4 ? .95 : .85); arp(b, ch(C7[i]).map(m => m + 12), { v: i < 4 ? .24 : .17, dec: .2 }); if (i > 3) { leadLine(b, L3[i - 4], 0, .8); if (i > 7) leadLine(b, under(L3[i - 4], new Set([0, 2, 4, 5, 7, 9, 10])), 0, .6, ldB); chordPad(pad, 'string', b, ch(C7[i]).slice(0, 3), .16, { att: .12, rel: .12, det: 12 }); }
    const f = i % 4 === 3; drums(b, { k: i % 2 ? 'X..x..x.x..x.x' : 'X..x..x.x..x..', s: f ? '....X..o..Xo' + 'xX' : i % 2 ? '..o.X..o..X..o' : '....X.o...X.o.', ...(i < 8 ? { h: i % 2 ? 'X.x.X.x.X.x.r.' : 'X.xoX.x.Xx.X.x' } : { r: 'X.x.X.x.X.xX.x' }) }, i < 4 ? .62 + i * .04 : .97);
    if (i % 4 === 0) drums(b, { c: (i ? 'x' : 'X') + '.............' });
  } else {
    RUN.forEach((m, s) => { const v = .72 + s * .015; stroke(b.at(s), b.at(s + 1) - b.at(s), m, 's', v); bassNote(b.at(s), b.at(s + 1) - b.at(s), m - 12, v); });
    drums(b, { k: 'X.x.X.x.X..X..', s: 'x.oxX.oxX.xXxX', c: 'o.............' });
  }
});
leadLine(seven[11], 'A4:1 C#5:1 E5:1 G5:1 Bb5:1 A5:1 G5:1 E5:1 F5:1 E5:1 C#5:1 D5:1 C#5:1 Bb4:1', 0, .7);

// ================================================================= 4. FIVE: the riff in 5/4, climbing by minor thirds; ends mid-sentence
const T5 = [0, 3, 5, 6, 0], P5 = ['F4 A4 D5 E5', 'F4 Ab4 C5 G5', 'F4 Bb4 D5 A5', 'Gb4 B4 Eb5 Ab5', 'F4 A4 C#5 E5'];
for (let i = 0; i < 5; i++) {
  const b = five[i], tr = T5[i]; const drop = i === 3 ? 9 : 99; playRiff(b, i % 2 ? '20b' : '20a', { tr, v: .93, sc: i === 4 ? HM : SC, upto: drop }); if (i !== 3) bassRiff(b, i % 2 ? '20b' : '20a', 0, tr, .92, i === 4 ? HM : SC); else bassLine(b, 'G#1:2 D#2:1 E2:2 B1:1 G#1:2 D#2:1 -:11', 0, .92);
  if (i === 3) drums(b, { k: 'X.xX..xxX...........', s: '...o..X............X', h: '..........o..o..x..x', c: 'x.......X...........' }); else drums(b, { k: i % 2 ? 'X.xX..xxx.X.xX..xxxx' : 'X.xX..xx..X.xX..x..x', s: i % 2 ? '...o..X..o...o..X.oX' : '...o..X..o...o..X..o', c: (i % 2 ? 'x' : 'X') + '...................', [i % 2 ? 'r' : 'h']: i % 2 ? 'X..x..X.x.X..x..X.x.' : 'r..x..r...r..x..r.x.' });
  if (i < 4) for (let g = Math.ceil((i * 20) / 3) * 3; g < (i + 1) * 20; g += 3) ch(P5[i]).forEach((m, j) => ens(org, 'organ', jit(b.at(g - i * 20), 3), m, .1, (g % 9 ? .16 : .24), { n: 2, det: 6, att: .004, rel: .05, wide: .8, vib: 0 }));
}
leadLine(five[1], '-:10 C5:1 Eb5:1 F5:1 Ab5:1 G5:1 F5:1 Eb5:1 C5:1 Bb4:2', 0, .75); leadLine(five[3], '-:10 Ab5:1 Gb5:1 Eb5:1 Db5:1 Eb5:1 Gb5:1 Ab5:1 Bb5:1 B5:2', 0, .8);
leadLine(five[4], 'D6:1 A5:1 F5:1 D5:1 C#6:1 A5:1 F5:1 E5:1 Bb5:1 A5:1 F5:1 D5:1 E5:1 F5:1 G5:1 A5:1 Bb5:1 C#6:1 D6:1 E6:1', 0, .82);
{ const b = five[5], H = [[0, 0, 'F4 A4 D5'], [3, 1, 'G4 Bb4 Eb5'], [6, 3, 'G4 Bb4 F5'], [10, 5, 'A4 D5 F5'], [13, 7, 'Bb4 C#5 G5']]; for (const [s, k, c] of H) { const d = (b.at(s + (s === 13 ? 1.6 : 1.5)) - b.at(s)); stroke(b.at(s), d, LOW + (k > 4 ? k - 12 : k), 'P', 1); bassNote(b.at(s), d, LOW - 12 + (k > 4 ? k - 0 : k), 1); ch(c).forEach(m => ens(org, 'organ', b.at(s), m, d * .8, .24, { n: 2, att: .004, rel: .04, wide: .8, vib: 0 })); ens(choir, 'choir', b.at(s), ch(c)[1], d * .8, .3, { att: .01, rel: .08 }); } drums(b, { k: 'X..X..X.xxX..X......', s: 'X..X..X...X..X......', c: 'X..x..o...x..X......' }, 1); }

// ================================================================= 5. THE CLEARING, 5/4 at two thirds of the speed: the cell unfolds into a song
const TH = ['F4:4 C5:6 D5:2 A4:8', 'G4:4 C5:4 E5:6 D5:2 C5:4', 'F5:8 E5:2 D5:2 A4:8', 'Bb4:4 D5:4 E5:5 C5:3 A4:4', 'Bb4:4 F5:6 G5:2 D5:8', 'C#5:4 E5:4 G5:8 F5:4', 'A5:6 G5:2 F5:4 C5:8', 'D5:4 G5:4 E5:12'];
const CC = [['F2', 'C3 A3 E4 G4'], ['E2', 'C3 G3 D4 E4'], ['D2', 'C3 A3 E4 F4'], ['Bb1', 'D3 A3 C4 E4'], ['G2', 'D3 A3 Bb3 F4'], ['A2', 'C#3 G3 Bb3 E4'], ['Bb1', 'D3 A3 C4 F4'], ['C2', 'D3 G3 C4 E4']];
clear.forEach((b, i) => {
  const [lo, up] = CC[i], u = ch(up), soft = i < 4 ? .8 : 1, seq = [0, 1, 2, 3, 2, 1, 3, 2, 1, 2];
  mel(TH[i], 20).forEach(n => { const t = jit(b.at(n.s) + (n.s ? .012 : .02), 9), d = b.at(n.s + n.d) - b.at(n.s); pluck(nyM, t, n.m, d + .25, .62 * soft * (n.d > 5 ? 1.12 : .92), { t60: 3.6, s: .38, bright: .16, noise: .14, pick: .3, rel: .3 }); if (i > 3) flute(flt, t + .02, n.m + (i > 5 ? 0 : 0), d - .05, .2 + (i - 4) * .025); });
  if (i > 0) seq.forEach((k, s) => { if (s === 0 || (i < 3 && s % 2 && s > 4)) return; cln(b, s * 2, 5, u[k], .24 + .05 * R() + (s % 5 === 0 ? .05 : 0), s & 1); });
  u.forEach((m, j) => { tine(ep, jit(b.at(0) + j * .024, 6), m, b.at(i % 2 ? 11 : 18) - b.at(0), (i < 1 ? .2 : .26) + .02 * i); if (i % 2) tine(ep, jit(b.at(12) + j * .02, 6), m, b.at(19) - b.at(12), .2); });
  if (i > 0) { bassNote(b.at(0), b.at(i > 3 ? 11 : 17) - b.at(0), N(lo), .5, { soft: 1 }); if (i > 3) bassNote(b.at(12), b.at(19.5) - b.at(12), N(lo) + [7, 7, 7, 7, 3, 7, 7, 4][i], .42, { soft: 1 }); }
  if (i > 1) chordPad(pad, 'pad', b, u.slice(0, 3), .06 + i * .013, { att: 1.1, rel: .9, det: 11 });
  if (i > 4) { if (i === 5) arpPh = 0; arp(b, u.map(m => m + 24), { step: 4 / 3, cyc: [0, 2, 1, 3], v: [.05, .075, .1][i - 5], dec: .5, idx: .6, acc: 4, grow: .3 }); }
});
drums(clear[7], { r: 'o.......o.......x...' }, .5);

// ================================================================= 6. BUILD: bells keep their speed, everything else changes gear
const BC = ['A3 D4 F4 E5', 'G3 C4 E4 D5', 'A3 C4 F4 G4', 'Bb3 D4 F4 A4', 'C4 F4 A4 C5', 'D4 F4 A4 Bb4', 'D4 F4 G4 B4', 'E4 G4 Bb4 C5'], BB = ['D2', 'E2', 'F1', 'G1', 'A1', 'Bb1', 'B1', 'C2'];
build.forEach((b, i) => {
  const u = ch(BC[i]), end = i === 7 ? 11 : 14, lo = N(BB[i]);
  arp(b, u.map(m => m + 12), { step: i < 4 ? 2 : 1, cyc: [0, 2, 1, 3], v: i < 2 ? .22 : .16 + i * .012, dec: .4 - i * .03, idx: .6 + i * .07, acc: 4, wide: .8 });
  chordPad(pad, 'string', b, u, .07 + i * .025, { att: .15, rel: .1, det: 12 }, 0, 0, end); chordPad(choir, 'choir', b, u.slice(1), .03 + i * .022, { att: .3, rel: .15 }, 0, 0, end);
  if (i < 2) bassNote(b.at(0), b.at(12) - b.at(0), lo, .6, { soft: 1 }); else for (const [s, d] of i < 6 ? [[0, 3], [3, 1], [4, 2], [6, 2], [8, 3], [11, 3]] : Array.from({ length: end }, (_, q) => [q, 1])) bassNote(b.at(s), b.at(s + d) - b.at(s), lo + (s === 6 || s === 11 ? 12 : 0), .58 + i * .045);
  if (i >= 2 && i < 6) playRiff(b, '14a', { v: .3 + i * .075, muted: i < 4, k: 0 });
  if (i >= 6) for (let s = 0; s < end; s++) stroke(b.at(s), b.at(s + 1) - b.at(s), lo + 12 - 12 * (lo > 34 ? 1 : 0) + (lo > 34 ? 12 : 0), s % 4 === 0 ? 'p' : 'm', .7 + (i - 6) * .1 + s * .012);
});
leadLine(build[4], 'F4:4 C5:6 D5:4', 0, .55); leadLine(build[5], 'A4:14', 0, .6); leadLine(build[6], 'G4:4 D5:6 F5:4', 0, .68); leadLine(build[7], 'E5~:4 G5:4 Bb5~:3 -:3', 0, .78);
drums(build[0], { r: 'o...o...o..o..', k: 'x.............' }, .45); drums(build[1], { r: 'o...o...o..o..', k: 'x.......x.....' }, .5); drums(build[2], { r: 'x.o.x.o.x.ox.o', k: 'X...x...x..x..', t: '......3......3' }, .42); drums(build[3], { r: 'x.o.x.o.x.ox.o', k: 'X...x...x..x..', t: '..3...2.....33' }, .54);
drums(build[4], { k: 'X...X...X..X..', t: '..32..32.32.32', s: 'o..o..o..o..oo', r: 'X...X...X..X..' }, .66); drums(build[5], { k: 'X...X...X..X..', t: '.32..32..2.321', s: 'o.oo..oo.oo.oo', r: 'X...X...X..X..' }, .84);
drums(build[6], { k: 'X.x.X.x.X.x.X.', c: 'x.............' }, .9); drums(build[7], { k: 'X.X.X.X.xxX...', c: 'o.........X...' }, .95);
for (let i = 6; i < 8; i++) for (let s = 0; s < (i === 7 ? 11 : 14); s++) snare(ds, jit(build[i].at(s), 2), .3 + ((i - 6) * 14 + s) * .025);
smp(dc, CY.crashA, cl1[0].t - CY.crashA.L.length / 1.1 / SR, .5, 0, 1.1, 1);

// ================================================================= 7. CLIMAX, 17/16: the riff under the song, both complete, then a tone higher with the song in sixths
const TC = ['F4:4 C5:6 D5:2 A4:5', 'G4:4 C5:4 E5~:4 D5:2 C5:3', 'F5~:8 E5:2 D5:2 A4:5', 'Bb4:4 D5:4 E5:4 C5:3 A4:2', 'Bb4:4 F5~:6 G5:2 D5:5', 'C#5:4 E5:4 G5~:6 F5:3', 'A5~:6 G5:2 F5:4 C5:5', 'D5:4 G5:4 E5~:9'];
const KC = [2, -1, 0, -2, 3, -3, -2, -1], CH = ['F3 A3 C4 E4', 'E3 G3 C4 E4', 'D3 F3 A3 E4', 'D3 F3 A3 E4', 'D3 F3 A3 Bb3', 'C#3 G3 A3 E4', 'D3 F3 A3 C4', 'E3 G3 C4 D4'];
const BL = ['F1:4 C2:2 A1:2 F1:2 G1:2 A1:2 C2:1 A1:1 F1:1', 'E1:4 G1:4 C2:4 G1:2 F1:1 E1:2', 'D1:4 D2:2 C2:2 A1:4 F1:2 A1:1 C2:2', 'Bb1:4 F1:4 D2:2 C2:2 Bb1:2 A1:1 F1:2', 'G1:4 D2:4 F2:2 D2:2 Bb1:2 A1:1 G1:2', 'A1:4 E1:4 C#2:4 E2:2 D2:1 C#2:2', 'Bb1:4 D2:4 F1:4 F2:2 D2:1 C2:2', 'C2:4 G1:4 E2:4 D2:2 C2:1 G1:2'];
const HI = ['C6:17', 'C6:8 G5:9', 'A5:17', 'A5:12 G5:5', 'Bb5:17', 'G5:8 A5:9', 'F5:17', 'G5:8 G5:9'], PED = new Set([0, 2, 4, 5, 7, 9, 10]), PED6 = new Set([1, 4, 5, 7, 9, 10, 2]);
arpPh = 0;
[...cl1, ...cl2].forEach((b, q) => {
  const i = q % 8, two = q > 7, tr = two ? 2 : 0, turn = q === 7, v = two ? .92 : .84;
  if (turn) { for (const [s, d, m, ty] of [[0, 4, 36, 'P'], [4, 2, 36, 'p'], [6, 1, 36, 'm'], [7, 1, 36, 'm'], [8, 4, 35, 'P'], [12, 1, 35, 'm'], [13, 1, 35, 'm'], [14, 1, 35, 'p'], [15, 1, 35, 'm'], [16, 1, 35, 'p']]) stroke(b.at(s), b.at(s + d) - b.at(s), m, ty, .9); bassLine(b, 'C2:4 G1:4 B1:4 F#1:2 A1:1 B1:2', 0, .9); leadLine(b, 'D5:4 G5:4 E5~:5 D#5:4', 0, .92); chordPad(choir, 'choir', b, ch('E3 G3 C4 D4'), .15, { att: .06, rel: .12 }, 0, 0, 8); chordPad(choir, 'choir', b, ch('D#3 F#3 B3 E4'), .17, { att: .06, rel: .12 }, 0, 8, 17); arp(b, ch('F#5 A5 B5 D#6'), { v: .13, dec: .16 }); }
  else {
    playRiff(b, i % 2 ? '17b' : '17a', { k: KC[i], tr, v, sc: i === 5 ? HM : SC, upto: q === 15 ? 12 : 99, muted: two && i === 4 }); bassLine(b, q === 15 ? 'C2:4 G1:4 E2:4 -:5' : BL[i], tr, .92); leadLine(b, TC[i], tr, two ? .95 : .9);
    chordPad(choir, 'choir', b, ch(CH[i]), two ? .17 : .13, { att: .1, rel: .15 }, tr + (two ? 12 : 0)); arp(b, ch(CH[i]).map(m => m + 24), { tr, v: two ? .2 : .17, dec: .16 });
  }
  if (two) { leadLine(b, under(TC[i], i === 5 ? PED6 : PED), tr, .8, ldB); mel(HI[i], 17).forEach(n => ens(pad, 'string', b.at(n.s) - .03, n.m + tr, b.at(n.s + n.d) - b.at(n.s), .17, { att: .14, rel: .15, det: 13, vib: .16 })); }
  chordPad(pad, 'string', b, ch(CH[i]).slice(1), .1, { att: .08, rel: .12, det: 14 }, tr + (turn ? 0 : 0), 0, turn ? 8 : 17);
  if (turn) drums(b, { k: 'X...X.xxX...x.x.x', s: '....X...x.xxX.xx.', t: '.....12.........3', c: 'x.......X........' }); else if (q === 15) drums(b, { k: 'X.xxX.xxX...X....', s: '....X..o....X....', t: '.............1123', c: 'x...........o....', r: 'X.x.X.x.X.x......' }); else if (two && (i === 4 || i === 5)) drums(b, i === 4 ? { k: 'X.......x.x......', s: '........X......oo', r: 'X...X...X...X....' } : { k: 'X.......x.x...x.x', s: '..o.....X...oxxXX', r: 'X...X...X........', t: '............1.2.3' }, .95); else drums(b, two ? { k: ['X.xxX.xxX.xxX.xxx', 'X.x.xxx.X.xxx.x.x'][i % 2], s: i % 4 === 3 ? '....X..o..x.X.xxX' : '....X..o.o..X..o.', r: 'X.x.X.x.X.x.X.x.x' } : { k: ['X.x...x.xx..x.x..', 'X.x..xx.xx.x..x.x'][i % 2], s: i % 4 === 3 ? '....X..o..o.X.oxx' : '....X..o.o..X..o.', h: 'r...r...r...r.x..' });
  if (!turn && q !== 15 && i % 2 === 0 && q !== 12) drums(b, { c: (i % 4 ? 'x' : 'X') + '................' }, q === 0 || q === 8 ? 1.1 : .8);
});

// ================================================================= 8. BROAD: 5/4, slower and wider, the cell once in full voice
['D5:4 A5~:6 Bb5:2 F5:8', 'E5:4 G5:4 C6~:8 A5:4', 'A5:8 G5:2 F5:2 D5:8', 'E5:4 G5:4 D6~:4 C#6:8'].forEach((s, i) => {
  const b = broad[i], c = ch(['D3 F3 A3 D4', 'E3 G3 C4 E4', 'F3 A3 C4 E4', 'E3 A3 D4 E4'][i]), k = [-2, -1, 0, -3][i]; leadLine(b, s, 2, 1); leadLine(b, under(s, i === 3 ? PED6 : PED), 2, .85, ldB);
  playRiff(b, i % 2 ? '20b' : '20a', { k, tr: 2, v: .95, sc: i === 3 ? HM : SC }); bassLine(b, ['Bb1:6 F1:4 Bb1:6 D2:2 C2:2', 'C2:6 G1:4 E2:6 D2:2 C2:2', 'D2:6 A1:4 F1:6 E1:2 D1:2', 'A1:6 E1:4 A1:6 G1:2 E1:2'][i], 2, .95);
  chordPad(choir, 'choir', b, c, .2, { att: .08, rel: .2 }, 14, 0, i === 3 ? 12 : 20); if (i === 3) chordPad(choir, 'choir', b, ch('E3 G3 C#4 E4'), .21, { att: .1, rel: .1 }, 14, 12, 20); chordPad(pad, 'string', b, c, .14, { att: .08, rel: .15, det: 14 }, 2); mel(['D6:20', 'E6:20', 'F6:20', 'E6:20'][i], 20).forEach(n => ens(pad, 'string', b.at(0), n.m + 2, b.at(20) - b.at(0), .14, { att: .2, det: 13, vib: .16 }));
  drums(b, { k: i % 2 ? 'X.xX..xx..X.xX..xxxx' : 'X.xX..xx..X.xX..x..x', s: i === 3 ? '......X.....X.X.XxXx' : '......X..o......X..o', t: i === 3 ? '.............1.2.3.3' : '....................', c: 'X.....' + (i % 2 ? 'x' : '.') + '...x.........', r: 'x..x..X...x..x..X...' });
});

// ================================================================= 9. CODA: the hinge closes, 17 14 11 8 5, then everything rings
['17a', '14a', '11', '8', '5'].forEach((nm, i) => {
  const b = coda[i]; playRiff(b, nm, { tr: 2, v: 1 }); bassRiff(b, nm, 0, 2, .95); for (const n of parsed[nm]) if (n.ty !== 'm') { const t = jit(b.at(n.s), 3); ldA.push({ t, d: b.at(n.s + n.d) - t - .006, m: LOW + 26 + deg(n.k), v: .8 }); if (i > 1) ens(org, 'organ', t, LOW + 26 + deg(n.k + 2), b.at(n.s + n.d) - t - .02, .16, { n: 2, att: .004, rel: .04, wide: .8, vib: 0 }); }
  const L = b.len, cut = s => s.slice(0, L); drums(b, { k: cut('X.xxX.x.xx.xX.xxx'), s: L === 5 ? 'XxxXX' : cut('....X..o....X..ox'), c: cut('X...x............'), r: cut('X.x.X.x.X.x.X.x.x') });
});
{ const b = last, t = b.t; for (const m of [28, 40, 47, 52, 56, 59]) for (const [o, d] of [[gL, -.03], [gR, .035]]) if (m > 30) { hand(o === gL ? handL : handR, t, 7.5, 'p'); pluck(o, jit(t, 2) + (m - 40) * .0009, m + d, 5.6, m < 50 ? .95 : .4, { t60: 9, s: .22, bright: .5, rel: .5 }); }
  bassNote(t, 6, 28, 1, { t60: 9, rel: .8 }); drums(b, { k: 'X...............', s: 'X...............', c: 'X...............' }, 1.1); smp(dc, CY.crashB, t + .004, .6, .5, .93); tom(dt, t, 2, 1);
  chordPad(choir, 'choir', b, ch('E4 G#4 B4 F#5'), .17, { att: .03, rel: 2.4 }, 0, 0, 14); chordPad(pad, 'string', b, ch('E3 B3 G#4 E5'), .12, { att: .02, rel: 2.6, det: 14 }, 0, 0, 14); ldA.push({ t, d: 4.6, m: 71, v: .95, sl: 1 }); ldB.push({ t, d: 4.6, m: 68, v: .8 });
  [[2.3, 76], [2.75, 83], [3.42, 85], [3.64, 80], [4.5, 78]].forEach(([d, m], i) => { glass(bell, t + d, m, .34 - i * .025, [-.3, .2, .4, -.1, 0][i], 1.3, .5); pluck(nyM, t + d, m, 2, .4, { t60: 4, s: .35, bright: .3, rel: .4, pick: .3 }); }); }

if (STATS) console.log('notes', (Date.now() - T0) / 1000, 's, length', LEN.toFixed(1)); // ---------------------------------------- mixdown
sing(lead, ldA, { vib: .3 }); sing(lead2, ldB, { vib: .22, bright: .42 });
amp(gL, { drive: 8, tight: 95, mid: 0, top: 4800 }); amp(gR, { drive: 7.4, tight: 100, mid: 1.5, top: 5200, bias: .11 });
for (let i = 0; i < SN; i++) { gL[i] *= handL[i]; gR[i] *= handR[i]; bassDI[i] = Math.tanh(bassDI[i] * 2.6) * .5; }
amp(lead, { drive: 9, tight: 170, mid: 2, top: 4300, gate: .004 }); amp(lead2, { drive: 7, tight: 170, mid: 2, top: 3900, gate: .004 });
const S = {}, put = (name, st) => (S[name] = st);
const dual = (a, b, w) => { const s = new St(), c = Math.sqrt((1 + w) / 2), d = Math.sqrt((1 - w) / 2); for (let i = 0; i < SN; i++) { s.L[i] = a[i] * c + b[i] * d; s.R[i] = b[i] * c + a[i] * d; } return s; };
put('gtr', eq(dual(gL, gR, .92), ['hp', 85, .7], ['pk', 230, .8, 2.5]));
put('lead', eq(dual(lead, lead2, .28), ['pk', 740, 1, -2.5], ['pk', 2200, .8, 2])); { const s = S.lead; for (let i = SN - 1; i >= 400; i--) s.R[i] = s.R[i] * .9 + s.L[i - 400] * .12; }
{ // bass: clean low end stays whole while a driven copy gives it teeth
  const dirty = bassDI.slice(); filt(dirty, ['hp', 190, .7], ['pk', 900, .8, 5]); for (let i = 0; i < SN; i++) dirty[i] = Math.tanh(dirty[i] * 9) * .13; filt(dirty, ['lp', 3600, .8], ['hp', 150, .7]); filt(bassDI, ['hp', 32, .7], ['pk', 85, .9, 2], ['lp', 1600, .7]); const s = new St(), loud = i => { const t = i / SR; return t < riff[0].t || (t > clear[0].t && t < build[2].t) ? .12 : 1; }; let g = 0; for (let i = 0; i < SN; i++) { if ((i & 63) === 0) g += (loud(i) - g) * .02; s.L[i] = s.R[i] = (bassDI[i] * 1.1 + dirty[i] * g) * handB[i]; } comp(s, -17, 4, .012, .12, 3); put('bass', s); }
for (let i = 0; i < SN; i++) { cl.L[i] = clM[0][i] * .85 + clM[1][i] * .3; cl.R[i] = clM[1][i] * .85 + clM[0][i] * .3; nyl.L[i] = nyM[i] * .74; nyl.R[i] = nyM[i] * .66; }
eq(cl, ['hp', 110, .7], ['pk', 2600, .8, 3]); chorus(cl, 60, .7, .45); put('clean', cl); eq(nyl, ['hp', 120, .7], ['pk', 210, 1.2, 2]); put('nylon', nyl);
put('ep', eq(ep, ['hp', 140, .7])); put('pad', eq(pad, ['hp', 170, .7], ['pk', 2600, .9, -3])); put('choir', eq(choir, ['hp', 200, .7], ['pk', 760, 1, -3])); put('bell', eq(bell, ['hp', 380, .7], ['hs', 7000, .7, -3])); put('organ', eq(org, ['hp', 250, .7], ['pk', 700, .8, -2])); put('flute', flt);
put('kick', eq(dk, ['hp', 30, .7], ['pk', 58, 1, 2], ['pk', 330, 1, -5], ['pk', 3600, 1, 3])); put('snare', eq(ds, ['hp', 110, .7], ['pk', 210, 1.2, 2])); put('toms', eq(dt, ['hp', 55, .7], ['pk', 400, 1, -4])); put('cym', eq(dc, ['hp', 380, .7], ['pk', 3300, .8, -2.5], ['hs', 9000, .7, 1]));

// gain (dB), hall, room, echo
const MIX = { gtr: [-12.2, .05, .1, 0], lead: [-8.3, .2, .04, .22], bass: [1, 0, .02, 0], clean: [-1, .3, .1, .16], nylon: [1, .4, .1, .12], ep: [-4, .3, .1, 0], pad: [-2, .32, 0, 0], choir: [2, .4, 0, 0], bell: [-.5, .32, 0, .3], organ: [1, .1, .15, 0], flute: [-4, .5, 0, .14], kick: [-9, .008, .08, 0], snare: [-4, .1, .26, 0], toms: [-7, .12, .25, 0], cym: [-3, .06, .1, 0] };
const hallIn = new St(), roomIn = new St(), echoIn = new St(), bus = new St(), drumBus = new St(), midDuck = new Float32Array(SN).fill(1);
{ let e = 0, g = 1; const l = S.lead; for (let i = 0; i < SN; i++) { const p = Math.max(Math.abs(l.L[i]), Math.abs(l.R[i])); e = Math.max(p, e * .99985); const w = 1 - .22 * clamp(e * 2.4, 0, 1); g += (w - g) * .0006; midDuck[i] = g; } }   // guitars and organ lean back when the lead speaks
const kd = new Float32Array(SN).fill(1); for (const t of hits.k) { const i0 = Math.round(t * SR), n = SR * .11 | 0; for (let i = 0; i < n && i0 + i < SN; i++) kd[i0 + i] = Math.min(kd[i0 + i], 1 - .42 * Math.min(1, i / 60) * (1 - i / n)); }
const stat = {};
for (const [k, [g, h, r, e]] of Object.entries(MIX)) { const st = S[k], G = db(g), D = ['kick', 'snare', 'toms', 'cym'].includes(k) ? drumBus : bus, dk1 = k === 'gtr' || k === 'organ', bs = k === 'bass'; for (let i = 0; i < SN; i++) { const a = G * (dk1 ? midDuck[i] : bs ? kd[i] : 1), l = st.L[i] *= a, q = st.R[i] *= a; D.L[i] += l; D.R[i] += q; hallIn.L[i] += l * h; hallIn.R[i] += q * h; roomIn.L[i] += l * r; roomIn.R[i] += q * r; echoIn.L[i] += l * e; echoIn.R[i] += q * e; } }
const echo = pingpong(echoIn.L, echoIn.R, 60 / 138 * .75, 60 / 138 * .5, .36, 2900); for (let i = 0; i < SN; i++) { hallIn.L[i] += echo.L[i] * .3; hallIn.R[i] += echo.R[i] * .3; }
const hall = fdn(hallIn.L, hallIn.R, { t60: 2.7, damp: .32, size: 1.25, pre: .028, lowcut: 210 }), room = fdn(roomIn.L, roomIn.R, { t60: .62, damp: .22, size: .42, pre: .006, lowcut: 130 });
{ const par = new St(); par.L.set(drumBus.L); par.R.set(drumBus.R); comp(par, -26, 8, .004, .09, 10); for (let i = 0; i < SN; i++) { drumBus.L[i] = drumBus.L[i] * .9 + par.L[i] * .22; drumBus.R[i] = drumBus.R[i] * .9 + par.R[i] * .22; } }
for (let i = 0; i < SN; i++) { bus.L[i] += drumBus.L[i] + hall.L[i] + room.L[i] + echo.L[i]; bus.R[i] += drumBus.R[i] + hall.R[i] + room.R[i] + echo.R[i]; }

// ---------------------------------------------------------------- master
eq(bus, ['hp', 28, .7], ['ls', 90, .7, 0], ['pk', 190, .7, 1.2], ['hs', 8500, .7, 2]);
{ let l = 0, r = 0; const c = 1 - Math.exp(-TAU * 120 / SR); for (let i = 0; i < SN; i++) { l += (bus.L[i] - l) * c; r += (bus.R[i] - r) * c; const m = (l + r) * .5; bus.L[i] += m - l; bus.R[i] += m - r; } }   // mono below 120 Hz
{ // fader rides by hand: the long loud stretches still need somewhere to go
  const rides = { intro: i => 1 + i * .3, riff: i => i < 4 ? -2 : -1.4, seven: i => i < 4 ? -4 : i < 8 ? -2.4 : -1.2, five: i => i === 5 ? .8 : -.6, clearing: i => i * .12, build: i => [3, 1.5, -2.6, -2.4, -2, -1.6, -1.2, -.8][i], climax1: i => -2 + i * .12, climax2: i => i === 4 || i === 5 ? -.8 : .5 + i * .05, broad: () => 1.3, coda: () => .8, last: () => 1.6 }; let g = 1, k = 0; for (let i = 0; i < SN; i++) { while (k + 1 < bars.length && bars[k + 1].t <= i / SR) k++; g += (db(rides[bars[k].sec](k - bars.findIndex(b => b.sec === bars[k].sec))) - g) * .0003; bus.L[i] *= g; bus.R[i] *= g; } }
const glue = comp(bus, -10.5, 2, .03, .16, 0);
function lufs(st) { const k = [st.L.slice(), st.R.slice()].map(x => filt(x, ['hs', 1681, .71, 4], ['hp', 38, .5])), w = SR * .4 | 0, h = w >> 2, bl = []; for (let a = 0; a + w < SN; a += h) { let s = 0; for (const c of k) for (let i = a; i < a + w; i += 2) s += c[i] * c[i]; bl.push(s / (w / 2)); } const L = x => -.691 + 10 * Math.log10(x + 1e-12), mean = a => a.reduce((p, c) => p + c, 0) / a.length; const g1 = bl.filter(x => L(x) > -70), th = L(mean(g1)) - 10; return L(mean(g1.filter(x => L(x) > th))); }
function limit(st, gain, ceil) { const o = new St(), W = 200, need = new Float32Array(SN), q = new Int32Array(SN); for (let i = 0; i < SN; i++) { const a = st.L[i] * gain, b = st.R[i] * gain; o.L[i] = a; o.R[i] = b; need[i] = Math.min(1, ceil / Math.max(1e-9, Math.abs(a), Math.abs(b))); } let hd = 0, tl = 0, sum = W, g = 1; const mn = new Float32Array(SN).fill(1), rel = 1 - Math.exp(-1 / (.07 * SR)); let peakR = 1; for (let i = 0; i < SN + W; i++) { if (i < SN) { while (tl > hd && need[q[tl - 1]] >= need[i]) tl--; q[tl++] = i; } const c = i - W; if (c < 0) continue; while (hd < tl && q[hd] < c) hd++; const m = hd < tl ? need[q[hd]] : 1; g = m < g ? m : g + (m - g) * rel; mn[c] = g; } sum = 0; for (let i = 0; i < W; i++) sum += 1; for (let i = 0; i < SN; i++) { sum += mn[i] - (i >= W ? mn[i - W] : 1); const v = sum / W; if (v < peakR) peakR = v; o.L[i] *= v; o.R[i] *= v; } o.gr = -20 * Math.log10(peakR); return o; }
const soft = x => { const a = Math.abs(x); return a < .6 ? x : Math.sign(x) * (.6 + .4 * Math.tanh((a - .6) / .4)); };
const TARGET = -13; let gain = db(TARGET - lufs(bus)), out;
for (let r = 0; r < 3; r++) { const s = new St(); for (let i = 0; i < SN; i++) { s.L[i] = soft(bus.L[i] * gain * .9) / .9; s.R[i] = soft(bus.R[i] * gain * .9) / .9; } out = limit(s, 1, db(-2.3)); const l = lufs(out); if (Math.abs(l - TARGET) < .1) break; if (r < 2) gain *= db(TARGET - l); }
{ const f = SR * 1.6 | 0; for (let i = 0; i < f; i++) { const g = (i / f) ** 1.5; out.L[SN - 1 - i] *= g; out.R[SN - 1 - i] *= g; } }

function writeWav(path, out) { const pcm = Buffer.alloc(44 + SN * 4); pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + SN * 4, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22); pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(SN * 4, 40);
for (let i = 0; i < SN; i++) for (let c = 0; c < 2; c++) pcm.writeInt16LE(clamp(Math.round((c ? out.R[i] : out.L[i]) * 32767 + (R() - R()) * .5), -32768, 32767), 44 + i * 4 + c * 2); writeFileSync(path, pcm); }
mkdirSync(dirname(WAV), { recursive: true }); mkdirSync(dirname(MP3), { recursive: true }); writeWav(WAV, out);
if (process.argv.includes('--stems')) for (const [k, st] of Object.entries(S)) writeWav(resolve(dirname(WAV), `hinge-stem-${k}.wav`), st);
const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', WAV, '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=Seventeen Hinges', MP3], { stdio: 'inherit' }); if (ff.status !== 0) throw Error('ffmpeg failed');
console.log(`${MP3}\n${LEN.toFixed(1)} s of music in ${((Date.now() - T0) / 1000).toFixed(1)} s, ${lufs(out).toFixed(1)} LUFS`);

if (STATS) { // per-section level of every stem, band balance and width, for mixing by measurement
  const secs = [...new Set(bars.map(b => b.sec))].map(n => { const x = bars.filter(b => b.sec === n); return [n, x[0].t, n === 'last' ? LEN : x.at(-1).at(x.at(-1).len)]; }), rms = (st, a, b) => { let s = 0, n = 0; for (let i = a * SR | 0; i < b * SR && i < SN; i += 3) { s += st.L[i] ** 2 + st.R[i] ** 2; n += 2; } return 10 * Math.log10(s / n + 1e-10); };
  console.log('glue max', glue.toFixed(1), 'limiter max', out.gr.toFixed(1)); console.log('stem'.padEnd(9) + secs.map(s => (s[0].slice(0, 6) + '@' + s[1].toFixed(0)).padStart(11)).join(''));
  S.hall = hall; S.room = room; S.echo = echo; for (const [k, st] of Object.entries(S)) console.log(k.padEnd(9) + secs.map(s => rms(st, s[1], s[2]).toFixed(1).padStart(11)).join(''));
  const bands = { sub: [20, 60], low: [60, 150], lowmid: [150, 500], mid: [500, 2000], himid: [2000, 6000], air: [6000, 16000] }; for (const [k, [lo, hi]] of Object.entries(bands)) { const c = new St(); c.L.set(out.L); c.R.set(out.R); eq(c, ['hp', lo, .54], ['hp', lo, 1.3], ['lp', hi, .54], ['lp', hi, 1.3]); console.log(('>' + k).padEnd(9) + secs.map(s => rms(c, s[1], s[2]).toFixed(1).padStart(11)).join('')); }
  console.log('>total'.padEnd(9) + secs.map(s => rms(out, s[1], s[2]).toFixed(1).padStart(11)).join('')); console.log('>crest'.padEnd(9) + secs.map(s => { let p = 0; for (let i = s[1] * SR | 0; i < s[2] * SR && i < SN; i++) p = Math.max(p, Math.abs(out.L[i]), Math.abs(out.R[i])); return (20 * Math.log10(p) - rms(out, s[1], s[2])).toFixed(1).padStart(11); }).join(''));
  console.log('>corr'.padEnd(9) + secs.map(s => { let a = 0, b = 0, c = 0; for (let i = s[1] * SR | 0; i < s[2] * SR && i < SN; i += 2) { a += out.L[i] ** 2; b += out.R[i] ** 2; c += out.L[i] * out.R[i]; } return (c / Math.sqrt(a * b)).toFixed(2).padStart(11); }).join(''));
}
