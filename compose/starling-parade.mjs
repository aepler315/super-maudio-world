// STARLING PARADE: an original piece, synthesised sample by sample. D major leaning mixolydian, 144 BPM, 86 bars and a final hit.
//   node compose/starling-parade.mjs            writes tools/starling-parade.wav and demos/starling-parade.mp3
//   node compose/starling-parade.mjs --report   also prints the level of every bus in every section
import { writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url)), TOOLS = path.resolve(here, '../../tools'), DEMOS = path.resolve(here, '../demos');
const REPORT = process.argv.includes('--report');
const SR = 44100, BPM = 144, E8 = 30 / BPM, BARS = 86, LEAD_IN = 0.12, TOTAL = Math.ceil((LEAD_IN + BARS * 8 * E8 + 4.0) * SR);
const TAU = Math.PI * 2, clamp = (x, a, b) => x < a ? a : x > b ? b : x, dB = x => 10 ** (x / 20), hz = m => 440 * 2 ** ((m - 69) / 12);

// ---------- deterministic chance ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20240607), bell = () => (R() + R() + R() - 1.5) / 1.5;
const NOISE = new Float32Array(1 << 18); { const n = rng(7); for (let i = 0; i < NOISE.length; i++) NOISE[i] = n() * 2 - 1; }
const SIN = new Float32Array(4097); for (let i = 0; i <= 4096; i++) SIN[i] = Math.sin(i / 4096 * TAU);
const sn = p => { p -= Math.floor(p); const x = p * 4096, i = x | 0; return SIN[i] + (SIN[i + 1] - SIN[i]) * (x - i); };

// ---------- time: eighth-note grid, slightly swung sixteenths, played by people ----------
const T = (bar, e = 0) => { const f = e - Math.floor(e); return LEAD_IN + (bar * 8 + e + (Math.abs(f - 0.5) < 0.01 ? 0.045 : 0)) * E8; };
const hum = ms => bell() * ms / 1000;

// ---------- buses ----------
const B = {}, blank = () => ({ L: new Float32Array(TOTAL), R: new Float32Array(TOTAL) }), bus = n => B[n] || (B[n] = blank());
function put(name, buf, t, g = 1, pan = 0) { // equal-power pan
  const b = bus(name), o = Math.round(t * SR), a = (clamp(pan, -1, 1) + 1) * Math.PI / 4, l = Math.cos(a) * g * 1.414, r = Math.sin(a) * g * 1.414, L = b.L, Rr = b.R;
  for (let i = Math.max(0, -o), n = Math.min(buf.length, TOTAL - o); i < n; i++) { L[o + i] += buf[i] * l; Rr[o + i] += buf[i] * r; }
}

// ---------- filters ----------
function coef(type, f, q = 0.707, g = 0) {
  const w = TAU * Math.min(f, SR * 0.49) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (g / 40); let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -1 - c; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'pk') { b0 = 1 + al * A; b1 = a1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
  else { const k = 2 * Math.sqrt(A) * al, h = type === 'hs' ? 1 : -1; b0 = A * (A + 1 + h * (A - 1) * c + k); b1 = -2 * h * A * (A - 1 + h * (A + 1) * c); b2 = A * (A + 1 + h * (A - 1) * c - k); a0 = A + 1 - h * (A - 1) * c + k; a1 = 2 * h * (A - 1 - h * (A + 1) * c); a2 = A + 1 - h * (A - 1) * c - k; }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
function filt(x, ...spec) { const [b0, b1, b2, a1, a2] = coef(...spec); let p = 0, q = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + p; p = b1 * v - a1 * y + q; q = b2 * v - a2 * y; x[i] = y; } return x; }
const eq = (b, ...spec) => { filt(b.L, ...spec); filt(b.R, ...spec); return b; };

// ---------- plucked strings: Karplus-Strong with pick position, tuned allpass and velocity-dependent brightness ----------
function pluck(m, dur, v, { t60 = 2.6, bright = 0.6, pick = 0.17, rel = 0.05, damp = 0.35 } = {}) {
  const f = hz(m), rho = Math.min(0.99995, 10 ** (-3 / (f * t60))), P = SR / f - damp, N = Math.floor(P - 0.3), fr = P - N, c = (1 - fr) / (1 + fr);
  const n = Math.floor((dur + rel * 4) * SR), out = new Float32Array(n), line = new Float32Array(N), ex = new Float32Array(N), cut = clamp(bright * (0.45 + 0.65 * v), 0.04, 0.96);
  let lp = 0, lp2 = 0, mean = 0; const o = Math.floor(R() * 131071);
  for (let i = -40; i < N; i++) { lp += cut * (NOISE[(o + i + 64) & 262143] - lp); lp2 += Math.min(1, cut * 1.6) * (lp - lp2); if (i >= 0) { ex[i] = lp2; mean += lp2; } }
  mean /= N; let e = 0; const k = Math.max(1, Math.round(pick * N)); for (let i = 0; i < N; i++) { line[i] = ex[i] - mean - 0.85 * (ex[(i - k + N) % N] - mean); e += line[i] ** 2; }
  const relAt = Math.floor(dur * SR), kr = Math.exp(-1 / (rel * SR)); let w = 0, prev = 0, ax = 0, ay = 0, env = v * 0.32 / Math.sqrt(e / N + 1e-9);
  for (let i = 0; i < n; i++) { const x = line[w], l = (1 - damp) * x + damp * prev; prev = x; const y = c * l + ax - c * ay; ax = l; ay = y; line[w] = y * rho; if (++w === N) w = 0; if (i > relAt) env *= kr; out[i] = x * env; }
  for (let i = 0; i < 24 && i < n; i++) out[i] *= i / 24;
  return out;
}

// ---------- blown voices: additive, brightness follows the breath ----------
const VOICES = {
  brass: { H: 20, tilt: 0.62, a: 0.028, dark: 0.55, open: 0.135, bite: 0.10, vib: 0.16, vr: 5.4, form: [[1150, 700, 1.0], [2500, 900, 0.7]], breath: 0.012, scoop: -0.5 },
  horn: { H: 14, tilt: 0.8, a: 0.045, dark: 0.75, open: 0.32, bite: 0.10, vib: 0.08, vr: 4.8, form: [[520, 380, 0.9]], breath: 0.01, scoop: -0.3 },
  reed: { H: 15, tilt: 0.7, a: 0.022, dark: 0.55, open: 0.26, bite: 0.05, vib: 0.10, vr: 5.0, form: [[1500, 700, 0.9]], breath: 0.02, scoop: -0.15, odd: 0.42 },
  flute: { H: 7, tilt: 1.5, a: 0.055, dark: 1.0, open: 0.62, bite: 0.04, vib: 0.22, vr: 4.9, form: [], breath: 0.10, scoop: -0.12 },
};
function blow(kind, m, dur, v, { from = null, det = 0, vibDelay = 0.22, swell = 0 } = {}) {
  const q = VOICES[kind], f0 = hz(m), n = Math.floor((dur + 0.16) * SR), out = new Float32Array(n), H = Math.min(q.H, Math.floor(15000 / f0)), amp = new Float64Array(H + 1), tgt = new Float64Array(H + 1), ph = new Float64Array(H + 1), base = new Float64Array(H + 1);
  for (let k = 1; k <= H; k++) { ph[k] = R(); let b = k ** -q.tilt; for (const [c, w, g] of q.form) b *= 1 + g * Math.exp(-(((k * f0 - c) / w) ** 2)); if (q.odd && k % 2 === 0) b *= q.odd; base[k] = b; }
  const legato = from !== null, a = legato ? q.a * 0.6 : q.a, slide = legato ? clamp(from - m, -5, 5) * 0.55 : q.scoop, tau = legato ? 0.016 : 0.022, vo = R(), no = (R() * 200000) | 0, vr = q.vr * (1 + 0.05 * bell()); let nz = 0, nb = 0, inc = 0, e = 0;
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0) {
      const t = i / SR; e = t < a ? (legato ? 0.45 + 0.55 * t / a : (t / a) ** 0.7) : 1; e *= 1 + q.bite * 2.2 * Math.exp(-((t - a) ** 2) / 0.0016); e *= t < 0.35 ? 1 : 0.90 + 0.1 * Math.exp(-(t - 0.35) * 3); if (swell) e *= 1 - swell + swell * Math.min(1, t / (dur * 0.7));
      if (t > dur) e *= Math.exp(-(t - dur) / 0.028);
      const vd = clamp((t - vibDelay) / 0.35, 0, 1), cents = q.vib * vd * Math.sin(TAU * (vr * t + vo)); inc = f0 * 2 ** ((slide * Math.exp(-t / tau) + cents + det) / 12) / SR;
      const o = q.open * (1 + q.dark * (1 - Math.min(1.15, e * (0.45 + 0.6 * v))) * 3.2); let sum = 0;
      for (let k = 1; k <= H; k++) { tgt[k] = base[k] * Math.exp(-(k - 1) * o); sum += tgt[k] ** 2; }
      const g = e * v * 0.34 / Math.sqrt(sum); for (let k = 1; k <= H; k++) tgt[k] *= g;
    }
    let s = 0; for (let k = 1; k <= H; k++) { amp[k] += (tgt[k] - amp[k]) * 0.02; let p = ph[k] + inc * k; p -= Math.floor(p); ph[k] = p; s += SIN[(p * 4096) | 0] * amp[k]; }
    nz += 0.25 * (NOISE[(no + i) & 262143] - nz); nb += 0.03 * (nz - nb); out[i] = s + (nz - nb) * q.breath * e * v;
  }
  return out;
}

// ---------- string section: six detuned band-limited saws spread across the stage, each player drifting ----------
function section(name, m, t, dur, v, { a = 0.12, rel = 0.22, cut = 2600, pan = 0, wide = 0.8, swell = 0, vib = 0.09 } = {}) {
  const n = Math.floor((dur + rel * 3) * SR), f0 = hz(m), Lb = new Float32Array(n), Rb = new Float32Array(n), oct = [];
  for (let k = 0; k < 6; k++) { const ang = (clamp(pan + wide * (k - 2.5) / 2.5, -1, 1) + 1) * Math.PI / 4; oct.push({ p: R(), d: (k - 2.5) * 0.035 + bell() * 0.02, r: 4.6 + R() * 1.3, o: R(), g: Math.cos(ang), h: Math.sin(ang), i: 0 }); }
  let l1 = 0, l2 = 0, r1 = 0, r2 = 0, env = 0, c = 0;
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0) { const u = i / SR, vd = Math.min(1, u / 0.5); for (const o of oct) o.i = f0 * 2 ** ((o.d + vib * vd * Math.sin(TAU * (o.r * u + o.o))) / 12) / SR; env = u < a ? Math.sin(u / a * Math.PI / 2) : 1; if (swell) env *= 1 - swell + swell * Math.min(1, u / dur) ** 1.4; if (u > dur) env *= Math.exp(-(u - dur) / rel); c = 1 - Math.exp(-TAU * cut * (0.45 + 0.6 * env * (0.4 + 0.6 * v)) / SR); }
    let sl = 0, sr = 0; for (let k = 0; k < 6; k++) { const o = oct[k], d = o.i; let p = o.p + d; if (p >= 1) p -= 1; o.p = p; let s = 2 * p - 1; if (p < d) { const x = p / d; s -= x + x - x * x - 1; } else if (p > 1 - d) { const x = (p - 1) / d; s -= x * x + x + x + 1; } sl += s * o.g; sr += s * o.h; }
    l1 += c * (sl - l1); l2 += c * (l1 - l2); r1 += c * (sr - r1); r2 += c * (r1 - r2); Lb[i] = l2 * env * v * 0.11; Rb[i] = r2 * env * v * 0.11;
  }
  const b = bus(name), o = Math.round(t * SR); for (let i = 0; i < n && o + i < TOTAL; i++) { b.L[o + i] += Lb[i]; b.R[o + i] += Rb[i]; }
}

// ---------- struck things ----------
function epiano(m, dur, v) { const f = hz(m) / SR, n = Math.floor((dur + 0.25) * SR), out = new Float32Array(n), d = 1.5 * 2 ** ((60 - m) / 24); for (let i = 0; i < n; i++) { const t = i / SR, r = t > dur ? Math.exp(-(t - dur) / 0.05) : 1, tine = sn(f * i * 14.02) * 0.10 * v * Math.exp(-t * 22), mod = sn(f * i * 1.0007) * (0.35 + 1.5 * v * v) * Math.exp(-t * 4.5); out[i] = Math.min(1, i / 60) * r * v * 0.36 * (sn(f * i + mod * 0.16 + tine) * Math.exp(-t / d) + 0.22 * sn(2 * f * i + 0.1 * mod) * Math.exp(-t * 3)); } return out; }
function modal(m, v, parts, len) { const f = hz(m), n = Math.floor(len * SR), out = new Float32Array(n); for (const [r, a, d] of parts) { if (f * r > 17000) continue; const w = f * r / SR, k = Math.exp(-1 / (d * SR)); let e = a * v * 0.4, p = R() * 0.05; for (let i = 0; i < n; i++) { out[i] += sn(p) * e; p += w; if (p > 1) p -= 1; e *= k; } } for (let i = 0; i < 30; i++) out[i] *= i / 30; return out; }
const glock = (m, v) => modal(m, v, [[1, 1, 0.75], [2.756, 0.32 * v, 0.28], [5.404, 0.16 * v, 0.10], [2.003, 0.10, 0.4]], 2.4);
const marimba = (m, v) => modal(m, v, [[1, 1, 0.30], [3.93, 0.34 * v, 0.09], [9.6, 0.13 * v, 0.025], [2.01, 0.09, 0.16]], 1.1);
function noiseHit(len, decay, filters, seed) { const n = Math.floor(len * SR), x = new Float32Array(n), o = (seed * 3571) & 131071, k = Math.exp(-1 / (decay * SR)); let e = 1; for (let i = 0; i < n; i++) { x[i] = NOISE[(o + i) & 262143] * e; e *= k; } for (const f of filters) filt(x, ...f); return x; }
function metal(len, decay, base, hp, seed) { // inharmonic square cluster under noise: cymbals
  const n = Math.floor(len * SR), x = new Float32Array(n), r = rng(seed), Q = Array.from({ length: 14 }, (_, i) => ({ f: base * (1 + i * 0.37 + r() * 0.31) / SR, p: r(), g: 1 / (1 + i * 0.05) })), k = Math.exp(-1 / (decay * SR)); let e = 1;
  for (let i = 0; i < n; i++) { let s = 0; for (const q of Q) { q.p += q.f; if (q.p > 1) q.p -= 1; s += (q.p < 0.5 ? 1 : -1) * q.g; } x[i] = (s * 0.05 + NOISE[(i + seed * 991) & 262143] * 0.55) * e; e *= k; }
  return filt(filt(x, 'hp', hp, 0.8), 'lp', 12500, 0.6);
}
const KIT = {}; // several takes of each drum, so repeats are never identical
{
  const mk = (n, f, takes = 4) => { KIT[n] = Array.from({ length: takes }, (_, i) => f(i, rng(i * 97 + n.length * 13 + n.charCodeAt(0)))); };
  mk('kick', i => { const n = Math.floor(0.42 * SR), x = new Float32Array(n), cl = noiseHit(0.02, 0.0035, [['bp', 3400, 0.7]], i + 3); let p = 0; for (let j = 0; j < n; j++) { const t = j / SR; p += (50 + 105 * Math.exp(-t / 0.017) + 160 * Math.exp(-t / 0.004)) / SR; x[j] = Math.tanh(1.6 * sn(p) * Math.exp(-t / 0.082)) * 0.92 * Math.min(1, (0.42 - t) / 0.04) + (cl[j] || 0) * 1.3; } return x; });
  mk('snare', (i, r) => { const n = Math.floor(0.42 * SR), w = noiseHit(0.42, 0.085, [['hp', 1300, 0.7], ['pk', 4200, 0.8, 4], ['lp', 10500]], i + 11), c = noiseHit(0.42, 0.011, [['bp', 2300, 0.5]], i + 29), x = new Float32Array(n), d = 1 + (r() - 0.5) * 0.02; for (let j = 0; j < n; j++) { const t = j / SR, s = t + 0.0028 * (1 - Math.exp(-t / 0.008)); x[j] = Math.tanh(1.3 * (0.72 * sn(196 * d * s) * Math.exp(-t / 0.062) + 0.38 * sn(331 * d * s) * Math.exp(-t / 0.038) + w[j] * 0.62 + c[j] * 1.6)) * Math.min(1, j / 12); } return x; }, 6);
  mk('field', (i, r) => { const w = noiseHit(0.24, 0.05, [['hp', 1900, 0.8], ['pk', 5200, 0.9, 5], ['lp', 11500]], i + 41), d = 1 + (r() - 0.5) * 0.02, x = new Float32Array(w.length); for (let j = 0; j < x.length; j++) { const t = j / SR; x[j] = (0.45 * sn(286 * d * t) * Math.exp(-t / 0.03) + 0.2 * sn(512 * d * t) * Math.exp(-t / 0.02) + w[j] * 0.8) * Math.min(1, j / 10); } return x; }, 8);
  mk('stick', i => { const c = noiseHit(0.1, 0.006, [['bp', 2600, 0.9]], i + 61), x = new Float32Array(c.length); for (let j = 0; j < x.length; j++) { const t = j / SR; x[j] = 0.5 * sn(1720 * t) * Math.exp(-t / 0.012) + 0.35 * sn(815 * t) * Math.exp(-t / 0.018) + c[j]; } return x; });
  mk('hat', i => metal(0.09, 0.019, 3900, 7200, i + 71), 6); mk('open', i => metal(0.42, 0.13, 3700, 6400, i + 83)); mk('crash', i => { const x = metal(2.6, 0.62, 2450, 2900, i + 101); for (let j = 0; j < 90; j++) x[j] *= j / 90; return x; }, 3);
  mk('ride', i => { const x = metal(0.9, 0.24, 3050, 5200, i + 131), b = modal(83, 0.5, [[1, 1, 0.22], [1.51, 0.6, 0.16], [2.3, 0.4, 0.1]], 0.9); for (let j = 0; j < x.length; j++) x[j] = x[j] * 0.7 + b[j] * 0.35; return x; }, 3);
  mk('tamb', i => { const x = noiseHit(0.13, 0.034, [['hp', 7800, 1.1], ['pk', 9500, 1.5, 5]], i + 151); for (let j = 0; j < x.length; j++) x[j] *= Math.min(1, j / 200) * (0.65 + 0.35 * sn(j / SR * 63)); return x; });
  mk('clap', i => { const x = new Float32Array(0.22 * SR | 0), h = noiseHit(0.22, 0.04, [['bp', 1500, 0.9], ['hp', 700]], i + 171), s = noiseHit(0.02, 0.004, [['bp', 1700, 0.8]], i + 181); for (const d of [0, 0.011, 0.021]) for (let j = 0; j < s.length; j++) x[(d * SR | 0) + j] += s[j]; const o = 0.03 * SR | 0; for (let j = 0; j + o < x.length; j++) x[j + o] += h[j]; return x; });
  const tom = f => (i, r) => { const n = 0.5 * SR | 0, c = noiseHit(0.05, 0.007, [['bp', 2400, 0.6]], i + 201), x = new Float32Array(n), d = 1 + (r() - 0.5) * 0.015; let p = 0, q = 0; for (let j = 0; j < n; j++) { const t = j / SR, g = f * d * (1 + 0.28 * Math.exp(-t / 0.035)) / SR; p += g; q += g * 1.593; x[j] = Math.tanh(1.3 * (sn(p) * Math.exp(-t / 0.15) + 0.4 * sn(q) * Math.exp(-t / 0.06))) * 0.85 * Math.min(1, (0.5 - t) / 0.05) + (c[j] || 0); } return x; };
  mk('t1', tom(176), 3); mk('t2', tom(131), 3); mk('t3', tom(92), 3);
}
const DRUM = { kick: [0.95, 0, 0], snare: [0.78, 0.04, 5], field: [0.5, -0.22, 2], stick: [0.5, 0.12, 4], hat: [0.40, 0.34, 1], open: [0.38, 0.34, 1], crash: [0.62, -0.5, 0], crash2: [0.55, 0.6, 0], ride: [0.34, -0.42, 1], tamb: [0.40, -0.62, 3], clap: [0.36, 0.1, 6], t1: [0.72, 0.36, 2], t2: [0.78, -0.04, 2], t3: [0.86, -0.42, 2] };
function hit(d, t, v) { const [g, pan, late] = DRUM[d], k = KIT[d === 'crash2' ? 'crash' : d]; let b = k[(R() * k.length) | 0]; const nm = d === 'kick' ? 'kick' : /crash|hat|open|ride|tamb/.test(d) ? 'cym' : 'drums'; t += late / 1000 + hum(d === 'kick' ? 2.5 : 4); v *= 1 + bell() * 0.09; if (v < 0.4 && (d === 'snare' || d === 'field')) b = filt(Float32Array.from(b), 'lp', 2600 + 9000 * v); put(nm, b, t, g * v, pan); }
const LV = { X: 1, x: 0.82, o: 0.55, g: 0.24, f: 0.95, r: 0.6 };
/** One bar of sixteenths per string. f = flam, r = 32nd-note double stroke, g = ghost. */
function drums(bar, pat, lvl = 1) { for (const [d, s] of Object.entries(pat)) for (let i = 0; i < s.length; i++) { const c = s[i]; if (!LV[c]) continue; const t = T(bar, i / 2), v = LV[c] * lvl; if (c === 'f') hit(d, t - 0.026, v * 0.35); if (c === 'r') hit(d, t + E8 / 4, v * 0.8); hit(d, t, v); } }

// ---------- notation: "A4/3 r/1 F#5/2'" is pitch/eighths; ' short, > accented, _ held ----------
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = s => { const m = /^([A-G])(#|b)?(-?\d)$/.exec(s); return PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
function read(str, bars) { let e = 0; const out = []; for (const tok of str.trim().split(/\s+/)) { const m = /^([A-Gr][#b]?-?\d?)\/([\d.]+)(['>_]*)$/.exec(tok); if (!m) throw new Error('bad note ' + tok); const d = +m[2]; if (m[1] !== 'r') out.push({ m: midi(m[1]), e, d, short: m[3].includes("'"), acc: m[3].includes('>') }); e += d; } if (bars && Math.abs(e - bars * 8) > 1e-6) throw new Error(`${e / 8} bars, wanted ${bars}: ${str.slice(0, 40)}`); return out; }

// ---------- the tune ----------
// The hook: a leap of a sixth, a turn, and a different landing each time (fifth, second, flat seventh, home). Its pickup lives in the bar before.
const HOOK = read(`F#5/3> E5/1 D5/2 E5/1 A5/4> B5/1 A5/2 r/1 A4/1
  F#5/3> E5/1 D5/2 B4/1 E5/5> D5/1 E5/1 r/1 A4/1
  F#5/3> E5/1 D5/2 E5/1 C6/4> B5/1 A5/2 G5/1 A5/1
  B5/2> A5/1 G5/1 F#5/2 E5/1 D5/6>_ r/3`, 8);
const HOOK2 = read(`F#5/3> E5/1 D5/2 E5/1 A5/4> B5/1 A5/2 r/1 A4/1
  F#5/3> E5/1 D5/2 B4/1 E5/5> F#5/1 G5/1 G#5/1 A5/1
  D6/3> C#6/1 B5/2 A5/1 C6/4> B5/1 A5/2 G5/1 A5/1
  B5/2> C#6/1 D6/1 C#6/2 A5/1 D6/6>_ r/3`, 8); // the last time, it finally reaches the octave
// the flat-seven chord arrives an eighth early, pushed by the tune
const CH = [[8, 'D'], [8, 'F#m7'], [8, 'G'], [8, 'A'], [7, 'Bm7'], [9, 'Cadd9'], [4, 'G'], [4, 'A'], [8, 'D']];
const CH2 = [[8, 'D'], [8, 'D/F#'], [8, 'G'], [4, 'A'], [4, 'A/C#'], [7, 'Bm7'], [9, 'Cadd9'], [4, 'Em7'], [4, 'A7'], [8, 'D']];
const HBASS = read(`D2/3> D3/1' A2/1.5 A2/.5' B2/1 C#3/1 F#2/3> F#3/1' C#3/1.5 C#3/.5' A2/1 F#2/1
  G2/3> G3/1' D3/1.5 D3/.5' B2/1 G2/1 A2/3> A2/1' E2/1 G2/1 A2/1 A#2/1
  B2/3> B2/1' F#2/1.5 F#2/.5' A2/1 C3/1> C3/3 C3/1' G2/1.5 E2/.5' D2/1 F#2/1
  G2/2> B2/1 D3/1 A2/2> C#3/1 E3/1 D3/2> A2/1 F#2/1 D2/2 A2/1' C#3/1'`, 8);
const HBASS2 = read(`D2/3> D3/1' C#3/1 B2/1 A2/1 D2/1 F#2/3> F#3/1' E3/1 D3/1 A2/1 F#2/1
  G2/3> G3/1' F#3/1 D3/1 B2/1 G2/1 A2/1.5> A2/1.5>' r/1 F#2/1>' G2/1>' G#2/1>' A2/1>'
  B2/3> B2/1' D3/1 C#3/1 B2/1 C3/1> C3/3 C3/1' G2/1 E2/1 C3/1 D3/1
  E2/2> G2/1 B2/1 A2/2> C#3/1 G2/1 D2/2> F#2/1 A2/1 D3/1 C#3/1 B2/1 A2/1`, 8);
// New in the last chorus: a descant that moves while the hook holds its breath.
const DESC = read(`r/4 A5/2 B5/2 C#6/3> D6/1 E6/2 C#6/2 D6/4> B5/2 D6/2 E6/3> D6/1 C#6/2 A5/2
  D6/2 E6/2 F#6/4> G6/3> F#6/1 E6/2 D6/2 D6/2 B5/2 C#6/2 E6/2 F#6/2> E6/1 D6/1 A5/4_`, 8);
const DESC2 = read(`r/4 F#6/2 E6/2 D6/3> E6/1 F#6/2 A6/2 B6/3> A6/1 G6/2 D6/2 E6/2> F#6/1 E6/1' r/4
  F#6/4> D6/2 F#6/2 G6/3> F#6/1 E6/2 D6/2 G6/2> F#6/1 E6/1 E6/2 G6/2 F#6/6>_ r/2`, 8);
const HORN = read(`F#4/6 G4/1 A4/9 r/1 B4/1 A4/1 G4/1 B4/4 C#5/4 r/4 D5/3 B4/1 F#4/3 G4/1 G4/3 A4/1 C5/2 E4/2 G4/4 A4/3 G4/1 F#4/6_ r/2`, 8);
const V1 = read(`r/1 B4/1' D5/1' B4/1' C#5/2> A4/1 F#4/1 B4/3> r/5 r/1 A4/1' D5/1' A4/1' B4/2> A4/1 F#4/1 E4/3> r/5
  r/1 B4/1' D5/1' B4/1' C#5/2> D5/1 E5/1 D5/3> B4/1 G4/2 A4/1 B4/1 r/1 G4/1' B4/1' G4/1' E5/2> D5/1 B4/1 C#5/4>_ r/4`, 8);
const V2 = read(`r/1 B4/1' D5/1' B4/1' C#5/2> A4/1 F#4/1 B4/2> D5/1' F#5/1 E5/1 D5/1 r/2 r/1 A4/1' D5/1' A4/1' B4/2> A4/1 F#4/1 E4/2> A4/1' C#5/1 E5/1 C#5/1 r/2
  r/1 B4/1' D5/1' B4/1' C#5/1.5> D5/.5 E5/1 F#5/1 G5/3> F#5/1 D5/2 A4/1 B4/1 r/1 G4/1' B4/1' G4/1' E5/2> D5/1 B4/1 C#5/2> E5/2_ r/4`, 8);
const VCH = [[8, 'Bm7'], [8, 'Gmaj7'], [8, 'D/F#'], [8, 'A'], [8, 'Bm7'], [8, 'Gmaj7'], [8, 'Em7'], [4, 'A'], [4, 'Asus4']];
const VBASS = read(`B1/1.5> r/.5 B2/1' r/1 A2/1' r/1 F#2/1' A2/1 G2/1.5> r/.5 G2/1' r/1 D3/1' B2/1 G2/1' r/1 F#2/1.5> r/.5 F#2/1' r/1 A2/1' D3/1 A2/1' G2/1 A2/1.5> r/.5 E2/1' r/1 A2/1' C#3/1 B2/1' A2/1
  B1/1.5> r/.5 B2/1' r/1 A2/1' r/1 F#2/1' A2/1 G2/1.5> r/.5 G2/1' B2/1 D3/1' B2/1 G2/1' F#2/1 E2/1.5> r/.5 E3/1' r/1 D3/1' B2/1 G2/1' E2/1 A2/1.5> r/.5 A2/1' E2/1 A2/1 B2/1 E3/1 A2/1`, 8);
const ANSWER = read(`r/12 F#5/1 G5/1 B5/1' D6/1 r/12 E5/1 A5/1 C#6/1' E6/1 r/16 r/12 A5/1 B5/1 C#6/1 E6/1`, 8);
const PRE = read(`G4/3> F#4/1 G4/2 B4/2 A4/3> G4/1 A4/2 C#5/2 B4/3> A4/1 B4/2 D5/2 E5/5>_ r/3`, 4);
const PCH = [[8, 'Em7'], [8, 'F#m7'], [8, 'Gmaj7'], [4, 'Asus4'], [4, 'A']], PBASS = read(`E2/2' E2/1 E2/1' E2/1 E2/1 G2/1 E2/1 F#2/2' F#2/1 F#2/1' F#2/1 F#2/1 A2/1 F#2/1 G2/2' G2/1 G2/1' G2/1 G2/1 B2/1 G2/1 A2/2> A2/1 A2/1 C#3/1 E3/1 r/2`, 4);
// The parade riff: 3+3+2 over I, flat VII, IV, V.
const RIFF = read(`A5/1.5> F#5/1.5> D5/1' A4/1 D5/1 F#5/1 r/1 G5/1.5> E5/1.5> C5/1' G4/1 C5/1 E5/1 r/1 B5/1.5> G5/1.5> D5/1' B4/1 D5/1 G5/1 r/1 A5/1.5> G5/1.5> E5/1' C#5/1 E5/1 A5/2>`, 4);
const RCH = [[8, 'D'], [8, 'Cadd9'], [8, 'G'], [8, 'A']], RBASS = read(`D2/1.5> D2/1.5> D3/1 A2/1 F#2/1 A2/1 D2/1 C3/1.5> C3/1.5> G2/1 E2/1 G2/1 C3/1 G2/1 B2/1.5> B2/1.5> D3/1 G2/1 B2/1 D3/1 G2/1 A2/1.5> A2/1.5> E3/1 C#3/1 A2/1 G2/1 E2/1`, 4);
const TURN = read(`A5/1.5> F#5/1.5> D5/1' A4/1 D5/1 F#5/1 r/1 E5/1.5> A5/1.5> G5/1' E5/1' r/3`, 2), TBASS = read(`D2/1.5> D2/1.5> D3/1 A2/1 F#2/1 A2/1 D2/1 A2/1.5> A2/1.5> G2/1 E2/1 r/3`, 2);
// The bridge breathes the hook at half speed over other harmony.
const BRIDGE = read(`F#5/6 E5/2 D5/4 E5/4 A5/6 G5/2 E5/7_ A4/1 F#5/6 E5/2 D5/4 E5/4 G5/6 F#5/2 E5/8_`, 8);
const BCH = [[8, 'Gmaj7'], [8, 'D/F#'], [8, 'Em7'], [8, 'A'], [8, 'Bm7'], [8, 'Gmaj7'], [8, 'Cadd9'], [4, 'Asus4'], [4, 'A']];
const BBASS = read(`G2/6 D3/2 F#2/6 A2/2 E2/6 B2/2 A2/6 G2/2 B1/6 F#2/2 G2/6 D3/2 C3/6 G2/2 A2/8_`, 8), CELLO = read('r/32 D4/4 C#4/2 A3/2 B3/6 D4/2 E4/4 D4/2 G4/2 E4/4 C#4/4', 8);
const BUILD = read(`F#5/3> E5/1 D5/2 E5/2 G5/3> F#5/1 E5/2 F#5/2 A5/2> G5/1 F#5/1 B5/2> A5/1 G5/1 C#6/1'> r/1 C#6/1'> r/1 E6/1'> r/3`, 4);
const BUCH = [[8, 'D/A'], [8, 'Em7/A'], [4, 'F#m7/A'], [4, 'G/A'], [8, 'A7']];
const CODA = read(`C6/3> B5/1 A5/2 G5/2 B5/3> A5/1 G5/2 E5/2 D5/1'> E5/1' F#5/1'> A5/1' B5/1'> C6/1' D6/1'> E6/1' F#6/1'> r/2 F#6/1'> r/4`, 4), COCH = [[8, 'Cadd9'], [8, 'G']];
const COBASS = read(`C3/3> C3/1' G2/1.5 E2/.5' C2/1 D2/1 G2/3> G2/1' D3/1.5 B2/.5' A2/1 G2/1 D3/1'> C#3/1' B2/1'> A2/1' G2/1'> F#2/1' E2/1'> C2/1' D2/1'> r/2 D2/1'> r/4`, 4);

// ---------- harmony: every pad and guitar voice moves to the nearest place in the next chord ----------
const QUAL = { '': [0, 4, 7], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], add9: [0, 4, 7, 2], sus4: [0, 5, 7], 7: [0, 4, 7, 10] };
function chord(s) { const [c, b] = s.split('/'), m = /^([A-G]#?)(.*)$/.exec(c), pcOf = x => (PC[x[0]] + (x[1] === '#' ? 1 : 0)) % 12, r = pcOf(m[1]); return { root: r, bass: b ? pcOf(b) : r, pcs: QUAL[m[2]].map(i => (i + r) % 12) }; }
function lead(chords, lo, hi, nv, state) { // least total motion, all chord tones present, no mud at the bottom
  let e = 0; return chords.map(([d, name]) => {
    const c = chord(name), pool = []; for (let m = lo; m <= hi; m++) if (c.pcs.includes(m % 12)) pool.push(m); let best = null, bs = 1e9; const avg = a => a.reduce((x, y) => x + y) / nv;
    const rec = (i, a) => { if (a.length === nv) { let s = (Math.min(c.pcs.length, nv) - new Set(a.map(x => x % 12)).size) * 9 + Math.abs(avg(a) - (lo + hi) / 2) * 0.5; if (state.v && state.v.length === nv) a.forEach((x, k) => { const q = Math.abs(x - state.v[k]); s += q + (q > 4 ? q : 0); }); if (a[1] - a[0] < 3) s += 5; if (s < bs) { bs = s; best = a.slice(); } return; } for (let k = i; k < pool.length; k++) { a.push(pool[k]); rec(k + 1, a); a.pop(); } };
    rec(0, []); state.v = best; const o = { e, d, v: best, c }; e += d; return o;
  });
}
const at = (vs, e) => vs.find(x => e >= x.e && e < x.e + x.d) || vs[vs.length - 1];
/** Second voice: the nearest chord tone a third to a sixth under the tune, or a scale third under passing notes. */
function under(m, c) { if (c.pcs.includes(m % 12)) for (let k = 3; k < 10; k++) if (c.pcs.includes((m - k) % 12)) return m - k; const nat = c.pcs.includes(0); for (const k of [3, 4]) { const p = (m - k) % 12; if ([2, 4, 6, 7, 9, 11, nat ? 0 : 1].includes(p)) return m - k; } return m - 5; }

// ---------- players ----------
function sing(name, notes, bar, v, kind, { pan = 0, tr = 0, late = 0, arc = 0.12, pick = 0, dets = [0], swell = 0 } = {}) {
  let prev = null; const all = pick ? [{ m: 69, e: -1, d: 1 }, ...notes] : notes, top = Math.max(...all.map(n => n.m)), low = Math.min(...all.map(n => n.m));
  for (const n of all) {
    const t = T(bar, n.e) + late + hum(6), leg = prev && Math.abs(prev.e + prev.d - n.e) < 0.01 && !prev.short, d = n.d * E8 * (n.short ? 0.52 : 0.96), vv = v * (1 + arc * ((n.m - low) / (top - low + 1) * 2 - 1)) * (n.acc ? 1.1 : 0.94) * (n.v || 1) * (1 + bell() * 0.05);
    for (const x of dets) put(name, blow(kind, n.m + tr, d, clamp(vv, 0, 1.2), { from: leg ? prev.m + tr : null, det: x, vibDelay: n.d >= 3 ? 0.2 : 0.4, swell: n.d >= 5 ? swell : 0 }), t + Math.abs(x) * 0.05, 1 / Math.sqrt(dets.length), pan + Math.sign(x) * 0.35); prev = n;
  }
}
function bassline(notes, bar, v, pick = 1) { for (const n of notes) { const d = n.d * E8 * (n.short ? 0.5 : 0.93), t = T(bar, n.e) + hum(4) - 0.002, vv = v * (n.acc ? 1.08 : 0.88) * (1 + bell() * 0.06), b = pluck(n.m, d, vv, { t60: 3.4, bright: 0.34 * pick, pick: 0.13, rel: 0.028, damp: 0.5 }), f = hz(n.m) / SR; for (let i = 0; i < b.length; i++) { const s = i / SR, e = Math.min(1, s / 0.006) * (s > d ? Math.exp(-(s - d) / 0.022) : 1) * (0.72 + 0.28 * Math.exp(-s * 5)); b[i] = b[i] * 0.95 + (sn(f * i) * 0.40 + sn(2 * f * i) * 0.13) * e * vv; } put('bass', b, t); } }
function comp(vs, bar, pat, v, inst, { len = 0.9, pan = 0, spread = 0.006 } = {}) { // sixteenths, "-" holds; strums alternate down and up
  const end = vs[vs.length - 1].e + vs[vs.length - 1].d; let down = true;
  for (let s = Math.round(vs[0].e * 2); s < end * 2; s++) { const c = pat[s % pat.length]; if (!LV[c]) continue; let l = 1; while (l < pat.length && pat[(s + l) % pat.length] === '-') l++; const g = at(vs, s / 2), t = T(bar, s / 2) + hum(5), ns = down ? g.v : [...g.v].reverse(); down = !down; ns.forEach((m, i) => inst(m, t + i * spread + hum(1.5), l * E8 / 2 * len, v * LV[c] * (1 + bell() * 0.08), pan)); }
}
const gtr = side => (m, t, d, v) => put(side < 0 ? 'ampL' : 'ampR', pluck(m, d, v, { t60: d < 0.12 ? 0.35 : 3, bright: 0.62 + side * 0.05, pick: 0.12 + side * 0.03, rel: d < 0.12 ? 0.02 : 0.045 }), t);
const clean = (n = 'clean', o = {}) => (m, t, d, v, pan) => put(n, pluck(m, d, v, { t60: 2.2, bright: 0.72, pick: 0.21, rel: 0.09, ...o }), t, 1, pan);
const ep = (m, t, d, v, pan) => put('keys', epiano(m, d, v), t, 1, pan);
function pad(vs, bar, v, o = {}) { for (const g of vs) g.v.forEach((m, i) => section('strings', m, T(bar, g.e) + hum(8), g.d * E8 * 0.98, v, { pan: (i / (g.v.length - 1) - 0.5) * 0.5, ...o })); }
const bells = (f, notes, bar, v, { pan = 0, tr = 0 } = {}) => { for (const n of notes) put('bells', f(n.m + tr, v * (n.acc ? 1.1 : 0.9) * (1 + bell() * 0.08)), T(bar, n.e) + hum(4), 1, pan + bell() * 0.12); };
const power = (vs, bar, pat, v) => { for (const s of [-1, 1]) comp(vs.map(g => { const r = 40 + ((g.c.bass - 4 + 12) % 12), th = g.c.root === g.c.bass ? 7 : 12; return { ...g, v: [r, r + th, r + (th === 7 ? 12 : 15 + (g.c.pcs.includes((r + 15) % 12) ? 0 : 1))] }; }), bar, pat, v, gtr(s), { len: 0.94, spread: 0.004 }); };
const sweep = (t0, t1, v) => { const n = ((t1 - t0) * SR) | 0, x = new Float32Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) { const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(0.2, (500 + 7000 * u * u) / SR)); b += f * (NOISE[(i * 3 + 77) & 262143] - a - 0.5 * b); a += f * b; x[i] = b * u ** 2.4 * v * 0.3; } put('fx', x, t0); };

// ---------- the drummer ----------
const G = {
  verse: ['kick:X.....x.x....... stick:....x.......x..o hat:x.o.x.o.x.o.x.oo', 'kick:X.....x.x..x.... stick:....x..o....x... hat:x.o.x.o.x.o.x.o.'],
  verse2: ['kick:X.....x.x..o.... snare:....x..g.g..x..g hat:x.oox.oox.oox.oo tamb:....x.......x...', 'kick:X..o..x.x....... snare:....x.g..g..x.gg hat:x.oox.oox.oox... tamb:....x.......x... open:..............x.'],
  chorus: ['kick:X..x..x.x..x..x. snare:....X..g.g..X..g hat:x.x.x.x.x.x.x.x. tamb:..o...o...o...o.', 'kick:X..x..x...x..x.. snare:....X..g.gg.X... open:..x...x...x...x. hat:x...x...x...x...'],
  big: ['kick:X..x..x.x..x..x. snare:....X..g.g..X.gg ride:X.x.X.x.X.x.X.x. tamb:x.oox.oox.oox.oo clap:....x.......x...', 'kick:X.xx..x...xx..x. snare:....X..g.gg.X..g ride:X.x.X.x.X.x.X.x. tamb:x.oox.oox.oox.oo clap:....x.......x...'],
  riff: ['kick:X..X..X...x...x. snare:...f..f.....X.gg open:X..x..x. hat:........x.x.x.x.', 'kick:X..X..X...x..... snare:...f..f.....X... open:X..x..x. hat:........x.x.x.x. t1:.............xo.'],
};
const P = s => Object.fromEntries(s.split(' ').map(x => x.split(':')));
const F = {
  tumble: 'kick:X.......X.....X. snare:X.xxx.ggx....... t1:........xxx..... t2:...........xx... t3:.............XXX',
  gallop: 'kick:X...X...X...X... snare:X.xx........X.XX t1:....X.xx........ t3:........X.xx....',
  climb: 'kick:X..x..x.X.X.X.X. snare:....X..gX.x.X.XX t3:X..x..x......... t2:.........x.x.x..',
  stop: 'kick:X..X....X.X.X.X. snare:...f....X.X.X.XX t2:........X.X..... t3:............X.X.',
  short: 'kick:X..x..x.X....... snare:....X..g..xxX.X. t2:.............x.x hat:x.x.x.x.',
};
const groove = (g, bar, n, lvl, fill, fl = 1) => { for (let i = 0; i < n; i++) if (fill && i === n - 1) drums(bar + i, P(F[fill]), fl); else drums(bar + i, P(G[g][i % 2]), lvl * (1 + 0.04 * (i / n))); };
const crash = (bar, e = 0, v = 1, two = 0) => { hit('crash', T(bar, e), v); if (two) hit('crash2', T(bar, e) + 0.004, v * 0.9); };

// ---------- THE PIECE ----------
const S = {}; { let b = 0; for (const [n, l] of [['intro', 4], ['parade', 4], ['verse1', 8], ['pre1', 4], ['chorus1', 8], ['turn', 2], ['verse2', 8], ['pre2', 4], ['chorus2', 8], ['post', 4], ['bridge', 8], ['build', 4], ['chorus3a', 8], ['chorus3b', 8], ['coda', 4]]) { S[n] = b; b += l; } if (b !== BARS) throw new Error('bars ' + b); }
const vg = {}, vp = {}, pads = (c, nv = 4) => lead(c, 55, 71, nv, vp), arps = (c, nv = 4) => lead(c, 57, 74, nv, vg);
function arpeggio(vs, bar, v, order, { pan = 0, name = 'clean', len = 1.7, o = {} } = {}) { const end = vs[vs.length - 1].e + vs[vs.length - 1].d; for (let e = 0; e < end; e++) { const g = at(vs, e), k = order[e % order.length], m = g.v[k % g.v.length] + 12 * Math.floor(k / g.v.length); clean(name, o)(m, T(bar, e) + hum(5), len * E8, v * (e % 4 === 0 ? 1.1 : e % 2 ? 0.8 : 0.92) * (1 + bell() * 0.08), pan + (e % 2 ? 0.18 : -0.18)); } }

{ // Intro: one guitar remembers half the tune; the field drum answers from down the street.
  const b = S.intro, c = arps([[8, 'D'], [8, 'F#m7'], [8, 'G'], [8, 'A']]);
  for (const n of HOOK.filter(n => n.e < 29)) { clean('solo', { t60: 3.2, bright: 0.8 })(n.m, T(b, n.e) + hum(6), n.d * E8 * 1.1, 0.72 + (n.acc ? 0.14 : 0), 0.08); clean('solo', { t60: 3, bright: 0.6 })(n.m - 12, T(b, n.e) + 0.008 + hum(5), n.d * E8, 0.42, -0.2); }
  arpeggio(c, b, 0.42, [0, 2, 1, 3, 2, 1, 3, 2], { pan: -0.35 }); bassline(read('D2/8 F#2/6 r/2 G2/6 D3/2 A2/3> A2/1 C#3/1 E3/1 A2/1 C#3/1', 4), b, 0.6);
  drums(b + 1, P('field:g.ggo.g.g.ggo.gg'), 0.8); drums(b + 2, P('field:x.ggx.g.o.ggx.gg kick:x.......x.......')); drums(b + 3, P('field:x.ggx.ggrrrrrrrr kick:x...x...x...x... t3:............x.xx'), 1);
  bells(glock, read('r/12 F#6/1 E6/1 C#6/2 r/12 C#6/1 E6/1 A6/2', 4), b, 0.35, { pan: 0.45 }); pad(pads([[8, 'G'], [8, 'A']], 3), b + 2, 0.42, { swell: 0.75, cut: 1900 });
}
function parade(b, n, v, full) { // the 3+3+2 riff
  const turn = n < 4, notes = turn ? TURN : RIFF, g = pads(turn ? [[8, 'D'], [8, 'A']] : RCH, 3); sing('lead', notes, b, v, 'brass', { dets: full ? [-0.05, 0.05] : [0], arc: 0.08 }); sing('horns', notes, b, v * 0.8, 'horn', { tr: -12, pan: -0.25 });
  bassline(turn ? TBASS : RBASS, b, 0.95); power(g, b, turn ? 'X--X--X-x-x-x-x-X--X--X-X-......' : 'X--X--X-x-x-x-x-', 0.85); comp(g, b, 'X--X--X-..x...x.', 0.6, ep, { pan: 0.2 }); if (full) bells(glock, notes, b, 0.4, { tr: 12, pan: 0.4 });
}
parade(S.parade, 4, 0.82, 0); groove('riff', S.parade, 4, 0.92, 'tumble', 0.92); crash(S.parade, 0, 0.9);

function verse(b, second) { // low, dry, short notes, room between them
  const c = arps(VCH), mel = second ? V2 : V1;
  for (const n of mel) clean('solo', { t60: 1.6, bright: 0.66, pick: 0.11 })(n.m, T(b, n.e) + hum(5), n.d * E8 * (n.short ? 0.45 : 0.95), 0.8 * (n.acc ? 1.12 : 0.92) * (1 + bell() * 0.06), 0.1);
  sing('reed', mel, b, second ? 0.72 : 0.62, 'reed', { pan: -0.08, late: 0.004 }); if (second) sing('reed', mel.filter(n => n.e % 16 >= 4).map(n => ({ ...n, m: under(n.m, at(c, n.e).c) })), b, 0.42, 'reed', { pan: 0.4, late: 0.009 });
  bassline(VBASS, b, 0.88); comp(c, b, '....x.....x.o...', 0.52, ep, { len: 0.7, pan: -0.3 }); if (!second) bells(marimba, ANSWER, b, 0.62, { pan: 0.5, tr: -12 });
  if (second) { comp(c, b, 'o.g.x.gog.g.x.go', 0.40, clean('strum', { t60: 0.5, bright: 0.85 }), { len: 0.8, pan: 0.55, spread: 0.007 }); pad(pads(VCH, 3), b, 0.34, { cut: 1500, a: 0.25 }); bells(glock, ANSWER, b, 0.26, { pan: 0.55 }); }
  groove(second ? 'verse2' : 'verse', b, 8, second ? 0.86 : 0.80, 'short', 0.78); crash(b, 0, 0.55);
}
function pre(b, second) { // tenths over a climbing bass, one step a bar
  const c = pads(PCH), v = second ? 0.86 : 0.76; sing('reed', PRE, b, v * 0.8, 'reed'); sing('horns', PRE, b, v, 'horn', { pan: -0.2, swell: 0.4 }); if (second) sing('lead', PRE, b, 0.42, 'brass', { tr: 12 });
  bassline(PBASS, b, 0.9); pad(c, b, 0.62, { swell: 0.5, cut: 2300 }); power(c, b, second ? 'x.x.xxx.x.x.xxx.' : 'x.....x.x.....x.', second ? 0.5 : 0.42); comp(c, b, 'x..x..x.x..x..x.', 0.5, ep, { len: 0.8, pan: -0.3 });
  for (let i = 0; i < 3; i++) drums(b + i, P(second ? 'kick:X...x...x...x... snare:..g...g...x..xgg hat:x.x.x.x.x.x.x.x. tamb:....x.......x...' : 'kick:X.....x.x....... t3:x..x..x.o..x..x. hat:o.x.o.x.o.x.o.x.'), 0.72 + i * 0.09);
  drums(b + 3, P(second ? F.gallop : F.climb.replace('X.XX', 'XXX.')), 0.95); if (second) sweep(T(b + 1), T(b + 4), 0.7);
}
function chorus(b, lvl) { // 1: tune and band. 2: harmony, bells, strings. 3: descant. 4: everything, new bass, the octave.
  const last = lvl === 4, ch = last ? CH2 : CH, tune = last ? HOOK2 : HOOK, c = pads(ch), v = [0, 0.86, 0.92, 0.95, 1][lvl];
  sing('lead', tune, b, v, 'brass', { dets: lvl > 1 ? [-0.045, 0.045] : [0], pick: 1, arc: 0.1 }); sing('horns', tune, b, v * (lvl > 1 ? 0.62 : 0.7), 'horn', { tr: -12, pan: -0.15, pick: 1 });
  if (lvl === 2 || last) sing('horns', tune.map(n => ({ ...n, m: under(n.m, at(c, n.e).c) })), b, last ? 0.66 : 0.6, 'brass', { pan: 0.45, late: 0.006 });
  bassline(last ? HBASS2 : HBASS, b, 1); power(c, b, last ? 'X--x--x-x-x-x-x-'.repeat(3) + 'X--X--..........' + 'X--x--x-x-x-x-x-'.repeat(4) : lvl === 1 ? 'X-----x-x.x.x-x-' : 'X--x--x-x.x.x-x-', 0.8 + lvl * 0.04); pad(c, b, [0, 0.36, 0.5, 0.5, 0.56][lvl], { cut: 2100 + lvl * 250 });
  const a = arps(ch); const rest = x => last ? x.repeat(3) + x.slice(0, 6) + '.'.repeat(10) + x.repeat(4) : x; comp(a, b, rest('x..x..x..x..x.x.'), 0.46, clean('strum', { t60: 1.0, bright: 0.85 }), { len: 1.1, pan: 0.6 }); comp(a, b, rest('x-----x---x-x---'), 0.42, ep, { pan: -0.45, len: 0.9 });
  if (lvl === 2) bells(glock, tune.filter(n => n.acc || n.d > 1), b, 0.42, { tr: 12, pan: 0.42 });
  if (lvl >= 3) { const d = last ? DESC2 : DESC; for (const n of d) { section('desc', n.m, T(b, n.e) + hum(7), n.d * E8 * 0.97, 0.9 * (n.acc ? 1.08 : 0.94), { a: 0.05, rel: 0.09, cut: 5200, wide: 0.55, pan: -0.25, vib: 0.14 }); section('desc', n.m - 12, T(b, n.e) + hum(7), n.d * E8 * 0.97, 0.55, { a: 0.05, rel: 0.09, cut: 3600, wide: 0.7, pan: 0.15 }); } bells(glock, d.filter(n => n.acc), b, 0.36, { pan: -0.4 }); }
  if (last) sing('horns', HORN, b, 0.6, 'horn', { pan: -0.5, dets: [-0.04, 0.04] });
  if (last) for (const [i, m] of [42, 43, 44, 45].entries()) for (const s of [-1, 1]) for (const k of [0, 12, 24]) gtr(s)(m + k, T(b + 3, 4 + i), E8 * 0.55, 0.95); // the whole band climbs in unison, then the tune lands on the octave
  const g = lvl >= 3 ? 'big' : 'chorus'; groove(g, b, 4, 0.9 + lvl * 0.03, last ? 'stop' : 'short', last ? 1.05 : 0.95); groove(g, b + 4, 4, 0.92 + lvl * 0.03, [0, 'gallop', 'tumble', 'gallop', 'climb'][lvl], 1);
  crash(b, 0, 1, lvl > 1); crash(b + 4, 0, 0.75); if (lvl > 1) { crash(b + 4, 7, 0.85); hit('kick', T(b + 4, 7), 0.9); } if (last) for (const k of [2, 6]) crash(b + k, 0, 0.7);
}
verse(S.verse1, 0); pre(S.pre1, 0); chorus(S.chorus1, 1);
parade(S.turn, 2, 0.84, 0); drums(S.turn, P(G.riff[0]), 0.95); drums(S.turn + 1, P('kick:X..X..X.X....... snare:...f..f.X...x.xx t1:..........xx.... t3:............xx..'), 0.9); crash(S.turn, 0, 0.8);
verse(S.verse2, 1); pre(S.pre2, 1); chorus(S.chorus2, 2);
parade(S.post, 4, 0.92, 1); groove('riff', S.post, 3, 1); drums(S.post + 3, P('kick:X..X..X...x...X. snare:...f..f.x.x.X... t1:.........x...... t3:...........x.... open:X..x..x.'), 1); crash(S.post, 0, 0.95, 1); crash(S.post + 2, 0, 0.7);

{ // Bridge: the drums go home. Flute has the hook at half speed; harp-like plucks, low strings, one bell, cellos from the fifth bar.
  const b = S.bridge, c = pads(BCH), a = arps(BCH); sing('flute', BRIDGE.map(n => ({ ...n, v: [0.72, 0.68, 0.84, 0.72, 0.9, 0.86, 1.12, 0.92][n.e >> 3] })), b, 0.85, 'flute', { arc: 0.16, late: 0.012, swell: 0.3 }); arpeggio(a, b, 0.5, [0, 1, 2, 3, 5, 3, 2, 1], { name: 'harp', pan: -0.1, len: 5, o: { t60: 3.2, bright: 0.55, pick: 0.34, rel: 0.3 } });
  pad(c, b, 0.42, { a: 0.5, rel: 0.5, cut: 1300, swell: 0.3, wide: 1 }); bassline(BBASS, b, 0.5, 0.5); hit('crash', T(b), 0.6); hit('kick', T(b), 0.8);
  bells(glock, read('r/20 D6/1 E6/3 r/20 B5/1 D6/1 F#6/2 r/12 A5/1 C#6/1 E6/2', 8), b, 0.34, { pan: 0.4 }); CELLO.forEach((n, k) => section('desc', n.m, T(b, n.e), n.d * E8, 0.7 + 0.02 * k, { a: 0.14, cut: 2100, pan: 0.3, wide: 0.35 }));
  drums(b + 7, P('field:........g.g.gggg'), 0.8); sweep(T(b + 6), T(b + 8), 0.35);
}
{ // Build: dominant pedal, the hook's turn climbing and shortening, then a held breath.
  const b = S.build, c = pads(BUCH), cr = [0.5, 0.66, 0.85, 1]; sing('horns', BUILD, b, 0.62, 'horn', { arc: 0.32, tr: -12 }); sing('lead', BUILD, b, 0.5, 'brass', { arc: 0.32 }); pad(c.slice(0, 4), b, 0.72, { swell: 0.2, cut: 2700 }); pad([{ ...c[4], d: 5 }], b, 0.72, { cut: 3000, rel: 0.06 });
  for (let e = 0; e < 29; e++) if (e < 24 || e % 2 === 0) bassline([{ m: e >= 24 ? 33 : e % 4 === 3 ? 45 : 33, e, d: 0.9, short: e < 16 || e > 23, acc: e % 4 === 0 }], b, 0.55 + e * 0.016);
  power(c.slice(0, 4), b, 'x.x.x.x.x.x.x.x.', 0.6); power([{ ...c[4], e: 0, d: 5 }], b + 3, 'X-..X-..X-......', 0.95);
  ['field:x.ggx.ggx.ggx.gg kick:X...X...X...X...', 'field:x.ggxgggx.ggxgrr kick:X...X...X...X... t3:....o.......o.x.', 'field:rrrrrrrrrrrrrrrr kick:X.X.X.X.X.X.X.X. t3:x...x...x.x.x.x. snare:....o...o.o.xxxx', 'kick:X...X...X....... snare:f...f...f....... t3:X...X...X....... field:..rr..rr'].forEach((p, i) => drums(b + i, P(p), cr[i]));
  for (const e of [0, 2, 4]) crash(b + 3, e, e === 4 ? 0.8 : 0.45); sweep(T(b), T(b + 3, 4), 1); comp(c.slice(0, 4), b, 'x..x..x.x..x..x.', 0.5, ep, { pan: -0.3 });
}
chorus(S.chorus3a, 3); chorus(S.chorus3b, 4);
{ // Coda: flat seven, four, everyone in contrary motion out from the middle, two shouts, home.
  const b = S.coda, c = pads(COCH), end = T(BARS); sing('lead', CODA, b, 1, 'brass', { dets: [-0.045, 0.045] }); sing('horns', CODA, b, 0.7, 'horn', { tr: -12, pan: -0.2 }); sing('horns', CODA.map(n => ({ ...n, m: under(n.m, chord(n.e < 8 ? 'Cadd9' : n.e < 16 ? 'G' : 'D')) })), b, 0.6, 'brass', { pan: 0.45 });
  bassline(COBASS, b, 1); power(c, b, 'X--x--x-x-x-x-x-', 0.95); pad(c, b, 0.55, { cut: 3000 }); for (const n of COBASS.filter(n => n.e >= 16)) for (const s of [-1, 1]) for (const k of [0, 7]) gtr(s)(n.m + (n.m > 47 ? 0 : 12) + k, T(b, n.e), n.d * E8 * (n.short ? 0.6 : 0.9), 0.95);
  for (const n of read('G6/3> F#6/1 E6/2 D6/2 D6/3> E6/1 G6/2 B6/2', 2)) section('desc', n.m, T(b, n.e) + hum(6), n.d * E8 * 0.97, 0.85, { a: 0.05, rel: 0.09, cut: 5200, pan: -0.25, wide: 0.55 }); bells(glock, CODA.filter(n => n.e >= 16), b, 0.4, { pan: 0.35 });
  drums(b, P(G.big[0]), 1); drums(b + 1, P(G.big[1]), 1); crash(b, 0, 0.9, 1); crash(b + 1, 0, 0.7); drums(b + 2, P('kick:X...X...X...X... snare:X.gxX.gxX.gxXxXX tamb:x.x.x.x.x.x.x.x.'), 1); drums(b + 3, P('kick:X.....X......... snare:f.....f......gox t3:X.....X.........'), 1); crash(b + 3, 0, 0.9); crash(b + 3, 3, 0.9);
  for (const [m, p] of [[74, -0.3], [78, 0.3], [81, 0], [86, 0.15]]) put('lead', blow('brass', m, 1.5, 0.95, { det: p * 0.1 }), end + hum(3), 0.62, p); for (const [m, p] of [[50, 0], [57, -0.4], [62, 0.4], [66, -0.2]]) put('horns', blow('horn', m, 1.5, 0.9), end + hum(3), 0.8, p); // the hit
  bassline([{ m: 38, e: 0, d: 8, acc: 1 }, { m: 26, e: 0, d: 8 }], BARS, 0.9); for (const s of [-1, 1]) for (const m of [38, 45, 50, 54, 57]) gtr(s)(m, end + (m - 38) * 0.0006, 1.9, 0.95); for (const m of [62, 66, 69, 74, 78, 86]) section('strings', m, end, 1.55, 0.6, { a: 0.02, rel: 0.25, cut: 4200 });
  for (const m of [74, 81, 86, 90]) put('bells', glock(m, 0.6), end + (m - 74) * 0.002, 1, (m - 82) / 16); crash(BARS, 0, 1.1, 1); for (const d of ['kick', 'snare', 't3', 't2']) hit(d, end, 1.1);
}
const tMade = performance.now();

// ---------- bus processing ----------
function amp(x, side) { // tube-ish drive with half-sample oversampling and a cabinet after it
  filt(x, 'hp', 110, 0.7); filt(x, 'pk', 750, 0.7, 4); filt(x, 'lp', 6500, 0.7); const y = new Float32Array(x.length); let p = 0, z = 0; const sh = v => Math.tanh(v + 0.18) - 0.178;
  for (let i = 0; i < x.length; i++) { const v = x[i] * 7.5, h = sh((v + p) * 0.5), k = sh(v); y[i] = z * 0.25 + h * 0.5 + k * 0.25; z = k; p = v; }
  filt(y, 'hp', 95, 0.7); filt(y, 'pk', 420, 0.9, -3); filt(y, 'pk', 2300 + side * 250, 1.0, 5); filt(y, 'lp', 4600 + side * 300, 0.8); return filt(y, 'lp', 5600, 0.6);
}
function squash(b, { th = -18, ratio = 3, att = 0.01, rel = 0.12, make = 0, knee = 6, key = null } = {}) {
  const ka = Math.exp(-8 / (att * SR)), kr = Math.exp(-8 / (rel * SR)), K = key || b; let env = 0, g = dB(make), gt = g;
  for (let i = 0; i < TOTAL; i++) { if (i % 8 === 0) { let p = 0; for (let j = i; j < i + 8 && j < TOTAL; j++) p = Math.max(p, Math.abs(K.L[j]), Math.abs(K.R[j])); const l = 20 * Math.log10(p + 1e-7) - th, o = l < -knee / 2 ? 0 : l > knee / 2 ? l : (l + knee / 2) ** 2 / (2 * knee), red = o * (1 - 1 / ratio); env = red + (env - red) * (red > env ? ka : kr); gt = dB(make - env); } g += (gt - g) * 0.15; b.L[i] *= g; b.R[i] *= g; }
  return b;
}
function fdn(inp, { t60 = 1.9, damp = 0.35, pre = 0.018, size = 1, mod = 6 } = {}) { // eight modulated delay lines through a Hadamard matrix
  const D = [1423, 1777, 2137, 2473, 2843, 3181, 3547, 3907].map(d => Math.round(d * size)), lines = D.map(() => new Float32Array(8192)), lp = new Float64Array(8), hp = new Float64Array(8), g = D.map(d => 10 ** (-3 * d / (SR * t60))), out = blank(), v = new Float64Array(8), pd = Math.round(pre * SR);
  const ap = [142, 379, 107, 277].map(n => ({ n, b: new Float32Array(n), i: 0 })), dif = (a, x) => { const d = a.b[a.i], y = d - 0.62 * x; a.b[a.i] = x + 0.62 * y; if (++a.i === a.n) a.i = 0; return y; };
  for (let i = 0; i < TOTAL; i++) {
    const j = i - pd, l = dif(ap[1], dif(ap[0], j >= 0 ? inp.L[j] : 0)), r = dif(ap[3], dif(ap[2], j >= 0 ? inp.R[j] : 0)), w = i & 8191;
    for (let k = 0; k < 8; k++) { const q = D[k] + mod * (1 + SIN[((i * (0.35 + k * 0.07) / SR + k * 0.13) % 1 * 4096) | 0]), a = q | 0, f = q - a, L = lines[k], s = L[(w - a) & 8191] * (1 - f) + L[(w - a - 1) & 8191] * f; lp[k] += (1 - damp) * (s - lp[k]); hp[k] += 0.012 * (lp[k] - hp[k]); v[k] = (lp[k] - hp[k]) * g[k]; }
    out.L[i] = (v[0] - v[2] + v[4] - v[6] + 0.5 * (v[1] + v[5])) * 0.5; out.R[i] = (v[1] - v[3] + v[5] - v[7] + 0.5 * (v[2] + v[4])) * 0.5;
    for (let s = 1; s < 8; s <<= 1) for (let a = 0; a < 8; a++) if (!(a & s)) { const p = v[a], q = v[a | s]; v[a] = p + q; v[a | s] = p - q; }
    for (let k = 0; k < 8; k++) lines[k][w] = v[k] * 0.35355339 + (k & 1 ? r : l) * (k & 2 ? -0.4 : 0.4);
  }
  return out;
}
const mixInto = (d, s, g) => { for (let i = 0; i < TOTAL; i++) { d.L[i] += s.L[i] * g; d.R[i] += s.R[i] * g; } };
{ const l = amp(B.ampL.L, -1), r = amp(B.ampR.R, 1); B.gtr = blank(); for (let i = 0; i < TOTAL; i++) { B.gtr.L[i] = l[i] + r[i] * 0.12; B.gtr.R[i] = r[i] + l[i] * 0.12; } delete B.ampL; delete B.ampR; }
{ const b = B.bass; for (const c of [b.L, b.R]) for (let i = 0; i < TOTAL; i++) c[i] = Math.tanh(c[i] * 1.7) * 0.7; eq(b, 'hp', 34, 0.7); eq(b, 'pk', 250, 0.9, -2.5); eq(b, 'pk', 900, 0.9, 3.5); eq(b, 'lp', 4200, 0.7); squash(b, { th: -16, ratio: 4, att: 0.012, rel: 0.1, make: 3 }); squash(b, { th: -12, ratio: 2, att: 0.002, rel: 0.07, key: B.kick }); }
eq(B.lead, 'hp', 260); eq(B.lead, 'pk', 2800, 0.8, 2.5); squash(B.lead, { th: -16, ratio: 2.5, att: 0.015, rel: 0.15, make: 2 });
eq(B.horns, 'hp', 170); eq(B.horns, 'pk', 380, 0.8, -2); eq(B.strings, 'hp', 210); eq(B.strings, 'pk', 1700, 0.7, -2.5); eq(B.strings, 'hs', 6000, 0.7, 2); eq(B.desc, 'hp', 240); eq(B.keys, 'hp', 200); eq(B.keys, 'pk', 420, 0.8, -2); eq(B.strum, 'hp', 420); eq(B.strum, 'hs', 5000, 0.7, 3); eq(B.clean, 'hp', 190); eq(B.solo, 'hp', 170); eq(B.solo, 'pk', 2600, 0.8, 3); eq(B.reed, 'hp', 220); eq(B.gtr, 'hp', 120); eq(B.cym, 'hp', 2400, 0.7); eq(B.cym, 'hs', 9000, 0.7, 2); eq(B.kick, 'pk', 320, 0.9, -4); eq(B.drums, 'hp', 75); eq(B.drums, 'pk', 420, 1, -2);

function chorusFx(b, ms = 9, depth = 2.2, mix = 0.6) { // two slow taps in opposite phase
  const a = Float32Array.from(b.L), c = Float32Array.from(b.R), tap = (x, i, d) => { const p = i - d, k = Math.floor(p); return k < 0 ? 0 : x[k] + (x[k + 1] - x[k]) * (p - k); }, u = SR / 1000;
  for (let i = 0; i < TOTAL; i++) { const w = sn(i / SR * 0.55); b.L[i] = a[i] * 0.8 + mix * tap(a, i, (ms + depth * w) * u); b.R[i] = c[i] * 0.8 + mix * tap(c, i, (ms * 1.5 - depth * w) * u); }
}
{ const k = blank(); mixInto(k, B.kick, 1); mixInto(k, B.drums, 1.2); for (const n of ['gtr', 'strings', 'horns', 'desc', 'keys', 'strum']) squash(B[n], { th: -13, ratio: 1.6, att: 0.001, rel: 0.075, key: k }); squash(B.lead, { th: -9, ratio: 1.25, att: 0.001, rel: 0.06, key: k }); } // the band leans back when the drums speak
chorusFx(B.keys); chorusFx(B.reed, 13, 1.6, 0.42); chorusFx(B.solo, 17, 1.2, 0.3);

const MIX = { // gain dB, hall send, room send, echo send
  kick: [-2, 0, 0.05, 0], drums: [1.6, 0.09, 0.34, 0], cym: [-3.5, 0.05, 0.10, 0], bass: [-2.5, 0, 0, 0], gtr: [-12.7, 0.05, 0.12, 0], lead: [1.2, 0.16, 0.05, 0.13], horns: [-6.5, 0.26, 0.1, 0], strings: [-2.3, 0.34, 0, 0], desc: [-3.8, 0.30, 0, 0.08], keys: [-5, 0.14, 0.1, 0.05], strum: [-4, 0.10, 0.15, 0], clean: [-3.5, 0.26, 0.1, 0.14], solo: [-4, 0.20, 0.14, 0.12],
  harp: [-3, 0.36, 0, 0.18], reed: [-8, 0.20, 0.16, 0.10], flute: [-11, 0.42, 0, 0.22], bells: [-5, 0.30, 0, 0.16], fx: [-9, 0.3, 0, 0] };
const hall = blank(), room = blank(), echo = blank(), wet = blank(), M = blank(), rhythm = blank();
for (const [n, [g, h, r, e]] of Object.entries(MIX)) { if (!B[n]) throw new Error('no bus ' + n); const k = dB(g); mixInto(/kick|drums|cym/.test(n) ? rhythm : M, B[n], k); if (h) mixInto(hall, B[n], k * h); if (r) mixInto(room, B[n], k * r); if (e) mixInto(echo, B[n], k * e); }
{ const n = Math.round(3 * E8 * SR), m = Math.round(4 * E8 * SR), v = (a, i, d) => i >= d ? a[i - d] : 0; let a = 0, c = 0; for (let i = 0; i < TOTAL; i++) { a += 0.3 * ((v(echo.L, i, n) + v(echo.R, i, m) * 0.5 + 0.38 * v(wet.R, i, n)) - a); c += 0.3 * ((v(echo.R, i, m) + 0.38 * v(wet.L, i, m)) - c); wet.L[i] = a; wet.R[i] = c; } mixInto(M, wet, 0.8); mixInto(hall, wet, 0.3); } // dotted ping-pong
eq(hall, 'hp', 260); eq(hall, 'lp', 8500); eq(room, 'hp', 160);
const wetHall = fdn(hall, { t60: 2.1, damp: 0.32, pre: 0.024 }), wetRoom = fdn(room, { t60: 0.55, damp: 0.25, pre: 0.004, size: 0.42, mod: 2 });
{ const crush = { L: Float32Array.from(rhythm.L), R: Float32Array.from(rhythm.R) }; squash(crush, { th: -26, ratio: 8, att: 0.004, rel: 0.09, make: 10 }); squash(rhythm, { th: -10, ratio: 2, att: 0.02, rel: 0.1 }); mixInto(rhythm, crush, 0.12); mixInto(M, rhythm, 1); }
for (let i = 0; i < TOTAL; i++) { const d = (wetHall.L[i] - wetHall.R[i]) * 0.3; wetHall.L[i] += d; wetHall.R[i] -= d; } mixInto(M, wetHall, 1.5); mixInto(M, wetRoom, 1.1);

// ---------- master ----------
const RIDE = { intro: -2, parade: -1.4, verse1: -1.6, pre1: -1, chorus1: -1, turn: -0.4, verse2: -1.2, pre2: -0.5, chorus2: -0.3, post: -0.3, bridge: -3, 'bridge+4': -1.6, 'bridge+6': -0.6, build: -0.8, chorus3a: 0.6, chorus3b: 1.4, coda: 1.4 }; // the hand on the fader
{ const marks = Object.entries(RIDE).map(([n, d]) => { const [s, o] = n.split('+'); return [Math.round((T(S[s] + (+o || 0)) - 0.03) * SR), dB(d)]; }); const hitAt = T(BARS) * SR; let k = 0, g = marks[0][1]; for (let i = 0; i < TOTAL; i++) { while (k + 1 < marks.length && i >= marks[k + 1][0]) k++; g += (marks[k][1] * (i > hitAt ? 0.42 + 0.95 * Math.exp((hitAt - i) / (0.42 * SR)) : 1) - g) * 0.0006; M.L[i] *= g; M.R[i] *= g; } } // the last hit speaks, then falls away
eq(M, 'hp', 28, 0.7); eq(M, 'ls', 95, 0.7, 0.5); eq(M, 'pk', 300, 0.7, -1.2); eq(M, 'hs', 7500, 0.7, 1.8); squash(M, { th: -9, ratio: 1.7, att: 0.03, rel: 0.14, make: 1, knee: 8 });
function lufs(b, i0 = 0, i1 = TOTAL) { const w = c => filt(filt(c.slice(i0, i1), 'hs', 1681.97, 0.7072, 4), 'hp', 38.135, 0.5003), l = w(b.L), r = w(b.R), H = Math.round(0.1 * SR), q = []; for (let i = 0; i + H <= l.length; i += H) { let s = 0; for (let j = i; j < i + H; j++) s += l[j] ** 2 + r[j] ** 2; q.push(s / H); } const bl = []; for (let i = 0; i + 4 <= q.length; i++) bl.push((q[i] + q[i + 1] + q[i + 2] + q[i + 3]) / 4); const L = p => -0.691 + 10 * Math.log10(p + 1e-12), mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1), g1 = bl.filter(p => L(p) > -70), th = L(mean(g1)) - 10; return L(mean(g1.filter(p => L(p) > th))); }
function limit(b, gain, ceil) { // soft clip, then 3 ms look-ahead with an inter-sample estimate
  const n = TOTAL, A = 132, need = new Float32Array(n), o = blank(), sc = x => { const a = Math.abs(x); return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.45 * Math.tanh((a - 0.8) / 0.45)); };
  for (const c of ['L', 'R']) { const x = b[c], y = o[c]; for (let i = 0; i < n; i++) y[i] = sc(x[i] * gain); for (let i = 1; i < n - 2; i++) need[i] = Math.max(need[i], Math.abs(y[i]), Math.abs(0.5625 * (y[i] + y[i + 1]) - 0.0625 * (y[i - 1] + y[i + 2])) * 1.02); }
  const dq = new Int32Array(n), rel = Math.exp(-1 / (0.07 * SR)), box = new Float32Array(A).fill(1); let h = 0, t = 0, g = 1, sum = A, bi = 0;
  for (let i = 0; i < n + A - 1; i++) { if (i < n) { while (t > h && need[dq[t - 1]] <= need[i]) t--; dq[t++] = i; } while (h < t && dq[h] <= i - A) h++; const pk = h < t ? need[dq[h]] : 0, want = pk > ceil ? ceil / pk : 1; g = want < g ? want : want + (g - want) * rel; sum += g - box[bi]; box[bi] = g; if (++bi === A) bi = 0; const j = i - A + 1; if (j >= 0) { o.L[j] *= sum / A; o.R[j] *= sum / A; } }
  return o;
}
const TARGET = -13; let gain = dB(TARGET - lufs(M)), out; for (let k = 0; k < 4; k++) { out = limit(M, gain, dB(-1.8)); const l = lufs(out); if (Math.abs(l - TARGET) < 0.05) break; gain *= dB(TARGET - l); }
{ const f0 = TOTAL - SR; for (let i = f0; i < TOTAL; i++) { const u = (1 - (i - f0) / SR) ** 2; out.L[i] *= u; out.R[i] *= u; } }

if (REPORT) {
  const names = Object.keys(S), cols = Object.keys(MIX), rms = (b, g, a, z) => { let s = 0; for (let i = a; i < z; i++) s += b.L[i] ** 2 + b.R[i] ** 2; return 10 * Math.log10(s / (z - a) / 2 + 1e-9) + g; }; console.log(['section'.padEnd(9), 'LUFS ', ...cols.map(c => c.slice(0, 5).padStart(5))].join(' '));
  names.forEach((n, i) => { const a = T(S[n]) * SR | 0, z = (i + 1 < names.length ? T(S[names[i + 1]]) : T(BARS)) * SR | 0; console.log([n.padEnd(9), lufs(out, a, z).toFixed(1), ...cols.map(c => { const r = rms(B[c], MIX[c][0], a, z); return (r < -65 ? '.' : r.toFixed(0)).padStart(5); })].join(' ')); });
}
const pcm = Buffer.alloc(44 + TOTAL * 4); pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + TOTAL * 4, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22); pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(TOTAL * 4, 40);
for (let i = 0; i < TOTAL; i++) { const d = (R() - R()) / 32768; pcm.writeInt16LE(Math.round(clamp(out.L[i] + d, -1, 1) * 32767), 44 + i * 4); pcm.writeInt16LE(Math.round(clamp(out.R[i] + d, -1, 1) * 32767), 46 + i * 4); }
mkdirSync(TOOLS, { recursive: true }); mkdirSync(DEMOS, { recursive: true }); const wav = path.join(TOOLS, 'starling-parade.wav'), mp3 = path.join(DEMOS, 'starling-parade.mp3'); writeFileSync(wav, pcm);
const enc = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=Starling Parade', mp3], { stdio: 'inherit' }); if (enc.status !== 0) throw new Error('ffmpeg failed');
console.log(`${(TOTAL / SR).toFixed(1)} s of music, ${lufs(out).toFixed(2)} LUFS, notes ${(tMade / 1000).toFixed(1)} s, total ${(performance.now() / 1000).toFixed(1)} s`);
