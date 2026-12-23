// Whole-recording analysis. Pure function of the samples: no knowledge of any demo.
// Every uncertain estimate carries a confidence so later stages can lean on it or ignore it.
import { TAU, clamp, lerp, mean, quantile } from '../core/math.js';

const SR = 22050, N = 1024, H = 512, FR = SR / H, BINS = 512;
export const FRAME_RATE = FR;

export function makeFFT(n) {
  const lg = Math.log2(n), rev = new Uint32Array(n), c = new Float32Array(n / 2), s = new Float32Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < lg; b++) if ((i >> b) & 1) r |= 1 << (lg - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { c[i] = Math.cos((TAU * i) / n); s[i] = -Math.sin((TAU * i) / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let q = re[i]; re[i] = re[j]; re[j] = q; q = im[i]; im[i] = im[j]; im[j] = q; } }
    for (let z = 2; z <= n; z <<= 1) {
      const h = z >> 1, k = n / z;
      for (let i = 0; i < n; i += z) for (let j = 0, w = 0; j < h; j++, w += k) {
        const a = i + j, b = a + h, x = re[b] * c[w] - im[b] * s[w], y = re[b] * s[w] + im[b] * c[w];
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  };
}
const hann = n => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((TAU * i) / n));
const midi = hz => 69 + 12 * Math.log2(hz / 440);

function median(buf, n) { // insertion sort: n is always small here
  for (let i = 1; i < n; i++) { const v = buf[i]; let j = i - 1; while (j >= 0 && buf[j] > v) { buf[j + 1] = buf[j]; j--; } buf[j + 1] = v; }
  return buf[n >> 1];
}

function resample(chs, sr) {
  const ratio = sr / SR, len = Math.floor(chs[0].length / ratio), x = new Float32Array(len), side = new Float32Array(len);
  let pk = 0;
  const L = chs[0], R = chs[1] || chs[0];
  for (let i = 0; i < len; i++) {
    const p = Math.floor(i * ratio), q = Math.min(L.length, Math.max(p + 1, Math.floor((i + 1) * ratio)));
    let a = 0, b = 0; for (let j = p; j < q; j++) { a += L[j]; b += R[j]; }
    const c = Math.max(1, q - p); x[i] = (a + b) / (2 * c); side[i] = (a - b) / (2 * c);
    const m = Math.abs(x[i]); if (m > pk) pk = m;
  }
  // Opposite-phase recordings vanish in mono. Fall back to one channel.
  let ex = 0, es = 0; for (let i = 0; i < len; i += 7) { ex += x[i] * x[i]; es += side[i] * side[i]; }
  if (es > ex * 6) { pk = 0; for (let i = 0; i < len; i++) { x[i] += side[i]; pk = Math.max(pk, Math.abs(x[i])); } }
  return { x, peak: pk, width: clamp(Math.sqrt(es / (ex + 1e-9))) };
}

export async function analyse(chs, sr, progress = () => {}, breathe = async () => {}) {
  const dur = chs[0].length / sr;
  const { x, peak, width } = resample(chs, sr), len = x.length;
  const silent = peak < 0.0015;
  if (!silent) for (let i = 0; i < len; i++) x[i] /= peak;
  const F = Math.max(8, Math.ceil(len / H));
  const time = f => (f * H) / SR;

  /* ---- spectrogram, centred frames ---- */
  const fft = makeFFT(N), win = hann(N), re = new Float32Array(N), im = new Float32Array(N);
  const S = new Float32Array(F * BINS), rms = new Float32Array(F);
  for (let f = 0; f < F; f++) {
    let e = 0;
    for (let i = 0; i < N; i++) { const v = x[f * H + i - N / 2] || 0; e += v * v; re[i] = v * win[i]; im[i] = 0; }
    rms[f] = Math.sqrt(e / N); fft(re, im);
    for (let k = 0; k < BINS; k++) S[f * BINS + k] = Math.hypot(re[k], im[k]) / 256;
    if (f % 800 === 0) { progress(0.04 + 0.2 * f / F, 'Listening'); await breathe(); }
  }

  /* ---- harmonic / percussive split by median filtering, at reduced resolution above 5 kHz ---- */
  const BW = 192, edges = new Uint16Array(BW + 1);
  for (let b = 0; b <= BW; b++) edges[b] = b <= 96 ? b : Math.round(96 + (BINS - 96) * ((b - 96) / (BW - 96)) ** 1.35);
  const Q = new Float32Array(F * BW);
  for (let f = 0; f < F; f++) for (let b = 0; b < BW; b++) {
    let s = 0; const a = edges[b], z = Math.max(a + 1, edges[b + 1]); for (let k = a; k < z; k++) s += S[f * BINS + k];
    Q[f * BW + b] = s / (z - a);
  }
  const Hm = new Float32Array(F * BW), Pm = new Float32Array(F * BW), buf = new Float32Array(17);
  for (let f = 0; f < F; f++) {
    for (let b = 0; b < BW; b++) {
      let n = 0; for (let j = -6; j <= 6; j++) { const g = f + j; if (g >= 0 && g < F) buf[n++] = Q[g * BW + b]; }
      const h = median(buf, n);
      n = 0; for (let j = -7; j <= 7; j++) { const g = b + j; if (g >= 0 && g < BW) buf[n++] = Q[f * BW + g]; }
      const p = median(buf, n), hh = h * h, pp = p * p, m = hh / (hh + pp + 1e-12), v = Q[f * BW + b];
      Hm[f * BW + b] = v * m; Pm[f * BW + b] = v * (1 - m);
    }
    if (f % 500 === 0) { progress(0.24 + 0.24 * f / F, 'Separating drums from notes'); await breathe(); }
  }

  /* ---- continuous descriptors ---- */
  const bandOf = hz => { const k = (hz * N) / SR; let b = 0; while (b < BW - 1 && edges[b + 1] <= k) b++; return b; };
  const BE = [30, 90, 180, 360, 720, 1400, 2800, 5600, 11000].map(bandOf), NB = 8;
  const bands = new Float32Array(F * NB), bright = new Float32Array(F), harm = new Float32Array(F), perc = new Float32Array(F);
  for (let f = 0; f < F; f++) {
    let c = 0, m = 0, hs = 0, ps = 0;
    for (let b = 0; b < BW; b++) { const v = Q[f * BW + b]; c += v * Math.log2(1 + edges[b]); m += v; hs += Hm[f * BW + b]; ps += Pm[f * BW + b]; }
    bright[f] = m > 1e-6 ? c / m / 9 : 0; harm[f] = hs; perc[f] = ps;
    for (let q = 0; q < NB; q++) { let s = 0; for (let b = BE[q]; b < Math.max(BE[q] + 1, BE[q + 1]); b++) s += Q[f * BW + b]; bands[f * NB + q] = Math.log1p(40 * s / Math.max(1, BE[q + 1] - BE[q])); }
  }
  const loudRef = quantile(rms, 0.96) + 1e-6, loud = new Float32Array(F);
  { let y = 0; for (let f = 0; f < F; f++) { const v = Math.min(1.25, rms[f] / loudRef); y += (v > y ? 0.4 : 0.09) * (v - y); loud[f] = y; } }

  /* ---- onset streams ---- */
  const flux = (M, lo, hi) => {
    const o = new Float32Array(F);
    for (let f = 2; f < F; f++) { let s = 0; for (let b = lo; b < hi; b++) { const r = f * BW + b, p = Math.max(M[r - 2 * BW], M[r - 2 * BW - 1] || 0, M[r - 2 * BW + 1] || 0, M[r - BW] * 0.6), v = Math.log1p(60 * M[r]) - Math.log1p(60 * p); if (v > 0) s += v; } o[f] = s / (hi - lo); }
    return o;
  };
  const cut = bandOf, fl = {
    low: flux(Q, 1, Math.max(4, cut(150))), mid: flux(Pm, cut(200), cut(3000)), high: flux(Pm, cut(5000), BW),
    note: flux(Hm, cut(180), cut(4200)), bass: flux(Hm, 1, cut(260)),
  };
  // Refine an onset to a few milliseconds by finding the steepest rise of the raw envelope around it.
  const refine = t => {
    const c = Math.round(t * SR), w = 48; let best = 0, bt = t, prev = null;
    for (let i = c - 1150; i < c + 1150; i += w) { let e = 0; for (let j = 0; j < w * 3; j++) { const v = x[i + j] || 0; e += v * v; } e = Math.sqrt(e); if (prev !== null) { const d = e - prev; if (d > best) { best = d; bt = (i + w) / SR; } } prev = prev === null ? e : lerp(prev, e, 0.7); }
    return clamp(bt, 0, dur);
  };
  const floorAll = Math.max(...Object.values(fl).map(a => quantile(a, 0.985))) * 0.16 + 1e-6;
  const pick = (a, gap, k = 1.45) => {
    const ref = Math.max(quantile(a, 0.98), floorAll), out = [];
    let run = 0; const W = 14;
    const pre = new Float64Array(F + 1); for (let f = 0; f < F; f++) pre[f + 1] = pre[f] + a[f];
    for (let f = 1; f < F - 1; f++) {
      const lo = Math.max(0, f - W), hi = Math.min(F, f + 6), av = (pre[hi] - pre[lo]) / (hi - lo);
      if (a[f] < av * k + ref * 0.09 || a[f] < a[f - 1] || a[f] <= a[f + 1]) continue;
      if (loud[Math.min(F - 1, f + 2)] < 0.012) continue;
      const s = clamp(a[f] / ref, 0, 1.4), t = time(f), l = out[out.length - 1];
      if (l && t - l.t < gap) { if (l.s < s) { l.t = t; l.s = s; } } else out.push({ t, s });
      run++;
    }
    for (const o of out) o.t = refine(o.t);
    out.sort((p, q) => p.t - q.t); return out;
  };
  const kicks = silent ? [] : pick(fl.low, 0.1), snares = silent ? [] : pick(fl.mid, 0.09), hats = silent ? [] : pick(fl.high, 0.07);
  progress(0.5, 'Hearing the harmony'); await breathe();

  /* ---- pitch: chroma, bass line, lead line, on a finer FFT ---- */
  const M = 4096, HP = 1024, FP = Math.max(4, Math.ceil(len / HP)), PR = SR / HP, f2 = makeFFT(M), w2 = hann(M), r2 = new Float32Array(M), i2 = new Float32Array(M);
  const chroma = new Float32Array(FP * 12), lead = new Float32Array(FP), leadC = new Float32Array(FP), bassP = new Float32Array(FP), bassC = new Float32Array(FP), mag = new Float32Array(1100);
  const LO = 45, HI = 96, sal = new Float32Array((HI - LO) * 2), prevSal = new Float32Array(sal.length);
  const at = hz => { const k = (hz * M) / SR, i = k | 0; return i > 1098 ? 0 : lerp(mag[i], mag[i + 1], k - i); };
  for (let f = 0; f < FP; f++) {
    for (let i = 0; i < M; i++) { r2[i] = (x[f * HP + i - M / 2] || 0) * w2[i]; i2[i] = 0; } f2(r2, i2);
    let tot = 0; for (let k = 0; k < 1100; k++) { mag[k] = Math.sqrt(Math.hypot(r2[k], i2[k]) / 1024); tot += mag[k]; }
    for (let k = 12; k < 800; k++) if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1]) {
      const a = mag[k - 1], b = mag[k], c = mag[k + 1], hz = ((k + (0.5 * (a - c)) / (a - 2 * b + c + 1e-9)) * SR) / M;
      chroma[f * 12 + (((Math.round(midi(hz)) % 12) + 12) % 12)] += b * (k < 380 ? 1 : 0.45);
    }
    // harmonic-sum salience with inertia, so the line prefers to continue rather than hop between voices
    let bi = 0, sum = 0;
    for (let q = 0; q < sal.length; q++) {
      const hz = 440 * 2 ** ((LO + q / 2 - 69) / 12); let s = 0; for (let h = 1; h <= 6; h++) s += at(hz * h) * 0.82 ** (h - 1);
      s *= 1 - 0.35 * Math.max(0, (57 - LO - q / 2) / 12); let c = 0; for (let d = -2; d <= 2; d++) c = Math.max(c, prevSal[q + d] || 0);
      sal[q] = s * (1 + 0.28 * c); sum += s; if (sal[q] > sal[bi]) bi = q;
    }
    const top = sal[bi], av = sum / sal.length; for (let q = 0; q < sal.length; q++) prevSal[q] = top > 1e-6 ? Math.max(0, 1 - Math.abs(q - bi) / 3) : 0;
    lead[f] = LO + bi / 2; leadC[f] = clamp((top / (av + 1e-6) - 1.5) / 1.8) * clamp(tot / 6);
    let b = 0, bv = 0, bs = 0; for (let k = 6; k < 52; k++) { const v = mag[k] + 0.6 * mag[2 * k] + 0.3 * mag[3 * k]; bs += v; if (v > bv) { bv = v; b = k; } }
    bassP[f] = b ? midi((b * SR) / M) : 40; bassC[f] = clamp((bv / (bs / 46 + 1e-6) - 1.4) / 2) * clamp(mag[b] * 2);
    if (f % 300 === 0) { progress(0.5 + 0.16 * f / FP, 'Hearing the harmony'); await breathe(); }
  }
  const pf = t => clamp(Math.round(t * PR), 0, FP - 1);
  // Notes: harmonic onsets given a pitch from just after the attack and a length from how long that pitch holds.
  const notesFrom = (on, line, conf, gap) => {
    const out = [];
    for (let i = 0; i < on.length; i++) {
      const a = pf(on[i].t + 0.07), end = i + 1 < on.length ? on[i + 1].t : dur, v = []; let c = 0;
      for (let f = a; f <= Math.min(FP - 1, a + 2); f++) { v.push(line[f]); c = Math.max(c, conf[f]); }
      v.sort((p, q) => p - q); const m = v[v.length >> 1]; let f = a; const l0 = loud[Math.min(F - 1, Math.round((on[i].t + 0.05) * FR))];
      while (f < FP - 1 && f / PR < end && Math.abs(line[f + 1] - m) < 1.6 && loud[Math.min(F - 1, Math.round((f / PR) * FR))] > l0 * 0.16) f++;
      out.push({ t: on[i].t, d: Math.max(gap, Math.min(end, f / PR) - on[i].t), m, s: on[i].s, c });
    }
    return out;
  };
  const notes = silent ? [] : notesFrom(pick(fl.note, 0.11, 1.35), lead, leadC, 0.1), bass = silent ? [] : notesFrom(pick(fl.bass, 0.14, 1.35), bassP, bassC, 0.12);

  /* ---- pulse ---- */
  progress(0.68, 'Finding the pulse'); await breathe();
  const O = new Float32Array(F), nrm = a => quantile(a, 0.98) + floorAll;
  { const a = nrm(fl.low), b = nrm(fl.mid), c = nrm(fl.high), d = nrm(fl.note); for (let f = 0; f < F; f++) O[f] = fl.low[f] / a + 0.9 * fl.mid[f] / b + 0.25 * fl.high[f] / c + 0.5 * fl.note[f] / d; }
  const local = new Float32Array(F); { let y = O[0]; for (let f = 0; f < F; f++) { y += 0.03 * (O[f] - y); local[f] = Math.max(0, O[f] - y); } }
  const l0 = Math.round(0.28 * FR), l1 = Math.min(F >> 1, Math.round(1.15 * FR));
  const acAt = (a, b, l) => { let s = 0, e = 1e-9; for (let f = a + l; f < b; f++) { s += local[f] * local[f - l]; e += local[f] * local[f]; } return s / e; };
  // Tempo is tracked in overlapping windows, then joined with a penalty on jumps. Tempo changes survive; octave flips do not.
  const WN = Math.round(9 * FR), WH = Math.round(3 * FR), wins = []; for (let a = 0; a === 0 || a + WN * 0.5 < F; a += WH) wins.push([a, Math.min(F, a + WN)]);
  const ac = wins.map(([a, b]) => { const r = new Float32Array(l1 + 1); for (let l = l0; l <= l1; l++) r[l] = (acAt(a, b, l) + 0.55 * acAt(a, b, l * 2) + 0.3 * acAt(a, b, Math.min(b - a - 2, l * 4))) * Math.exp(-0.5 * (Math.log2(l / FR / 0.52) / 0.8) ** 2); return r; });
  let score = null; const back = [];
  for (const r of ac) { const n = new Float32Array(l1 + 1).fill(-1e9), bk = new Int32Array(l1 + 1); for (let l = l0; l <= l1; l++) { if (!score) { n[l] = r[l]; continue; } let bv = -1e9, bi = l; for (let j = l0; j <= l1; j++) { const v = score[j] - 2.2 * Math.min(0.55, Math.abs(Math.log2(l / j))); if (v > bv) { bv = v; bi = j; } } n[l] = bv + r[l]; bk[l] = bi; } back.push(bk); score = n; }
  const lags = new Array(wins.length); if (l1 >= l0) { let l = l0; for (let j = l0; j <= l1; j++) if (score[j] > score[l]) l = j; for (let i = wins.length - 1; i >= 0; i--) { lags[i] = l; l = back[i][l] || l; } } else lags.fill(Math.round(0.5 * FR));
  const lagAt = f => { const p = clamp((f - WN / 2) / WH, 0, lags.length - 1), i = Math.floor(p); return lerp(lags[i], lags[Math.min(lags.length - 1, i + 1)], p - i); };
  const D = new Float32Array(F), P = new Int32Array(F).fill(-1), sd = Math.sqrt(mean(local.map(v => v * v))) + 1e-6;
  for (let f = 0; f < F; f++) { const L = lagAt(f); let b = 0, bi = -1; for (let j = Math.max(0, f - Math.round(L * 1.7)); j <= f - Math.round(L * 0.6); j++) { const g = Math.log((f - j) / L), v = D[j] - 70 * g * g; if (bi < 0 || v > b) { b = v; bi = j; } } D[f] = local[f] / sd + Math.max(0, bi >= 0 ? b : 0); P[f] = bi; }
  let e = F - 1; for (let f = Math.max(0, F - Math.round(lagAt(F))); f < F; f++) if (D[f] > D[e]) e = f;
  let beats = []; for (let f = e; f >= 0; f = P[f]) beats.unshift(time(f));
  let per = beats.length > 2 ? (beats[beats.length - 1] - beats[0]) / (beats.length - 1) : 0.5;
  while (beats[0] > per * 0.6) beats.unshift(beats[0] - per); while (beats[beats.length - 1] < dur + per) beats.push(beats[beats.length - 1] + per);
  // Confidence per beat: do real onsets fall on the grid more than between it, and is the grid even?
  const all = [...kicks, ...snares, ...notes].sort((a, b) => a.t - b.t);
  const beatConf = new Float32Array(beats.length);
  for (let i = 0; i < beats.length; i++) { let on = 0, off = 0; for (let j = Math.max(0, i - 6); j < Math.min(beats.length - 1, i + 6); j++) { const p = beats[j + 1] - beats[j], g = (t, w) => { let m = 0; const c = Math.round(t * FR); for (let f = c - w; f <= c + w; f++) m = Math.max(m, local[f] || 0); return m; }; on += g(beats[j], 2); off += 0.5 * (g(beats[j] + p * 0.31, 1) + g(beats[j] + p * 0.69, 1)); } beatConf[i] = clamp((on / (off + 0.02 * sd * 12 + 1e-6) - 1) / 1.4) * clamp(on / (sd * 12)); }
  // A real pulse also shows as strong self-similarity at the beat period. Noise and drones fail this even when a grid can be fitted.
  let best = 0; { const m = mean(local), z = local.map(v => v - m), cov = l => { let q = 0, p = 1e-9; for (let f = l; f < F; f++) { q += z[f] * z[f - l]; p += z[f] * z[f]; } return q / p; }; for (let l = Math.round(0.24 * FR); l < Math.min(F / 3, 2.2 * FR); l++) best = Math.max(best, cov(l)); }
  const regular = clamp((best - 0.1) / 0.14), pulse = clamp(mean(beatConf) * 1.35) * regular; for (let i = 0; i < beatConf.length; i++) beatConf[i] *= regular;
  // Snap beats to real nearby attacks, so contact lands on the hit rather than on an average grid
  for (let i = 1; i < beats.length - 1; i++) { let b = null; for (const o of all) { if (o.t > beats[i] + 0.05) break; if (Math.abs(o.t - beats[i]) < 0.045 && (!b || o.s > b.s)) b = o; } if (b) beats[i] = lerp(beats[i], b.t, 0.85); }

  /* ---- unit grid for structure: beats where there is a pulse, even steps where there is none ---- */
  progress(0.76, 'Finding what repeats'); await breathe();
  const metric = pulse > 0.22; let grid = metric ? beats.filter(b => b < dur - 0.05) : []; if (!metric) { const st = clamp(dur / 700, 0.5, 1); for (let t = 0; t < dur; t += st) grid.push(t); per = metric ? per : st; }
  if (grid[0] > 0) grid.unshift(0); if (grid[0] < 0) grid[0] = 0; const G = grid.length, end = i => (i + 1 < G ? grid[i + 1] : dur);
  const FD = 12 + NB + 4, feat = [], uchr = [], uloud = new Float32Array(G), udens = new Float32Array(G), ubright = new Float32Array(G);
  for (let i = 0; i < G; i++) {
    const v = new Float32Array(FD), a = clamp(Math.floor(grid[i] * FR), 0, F - 1), b = clamp(Math.ceil(end(i) * FR), a + 1, F), pa = pf(grid[i]), pb = Math.max(pa + 1, pf(end(i)));
    let mx = 1e-6; for (let f = pa; f < pb; f++) for (let c = 0; c < 12; c++) v[c] += chroma[f * 12 + c] || 0; for (let c = 0; c < 12; c++) mx = Math.max(mx, v[c]); for (let c = 0; c < 12; c++) v[c] /= mx; uchr.push(v.slice(0, 12));
    for (let f = a; f < b; f++) { for (let q = 0; q < NB; q++) v[12 + q] += bands[f * NB + q] / (b - a); uloud[i] += loud[f] / (b - a); ubright[i] += bright[f] / (b - a); v[20] += perc[f] / (harm[f] + perc[f] + 1e-6) / (b - a); }
    v[21] = uloud[i] * 2; v[22] = ubright[i] * 3; feat.push(v);
  }
  for (const o of all) { let i = 0, b = G - 1; while (i < b) { const m = (i + b + 1) >> 1; if (grid[m] <= o.t) i = m; else b = m - 1; } udens[i] += o.s; } for (let i = 0; i < G; i++) { udens[i] /= Math.max(0.1, end(i) - grid[i]); feat[i][23] = Math.log1p(udens[i]); }
  for (let c = 0; c < FD; c++) { let m = 0, s = 0; for (const v of feat) m += v[c] / G; for (const v of feat) s += (v[c] - m) ** 2 / G; s = Math.sqrt(s) + 0.03; const w = c < 12 ? 1 : 0.9; for (const v of feat) v[c] = ((v[c] - m) / s) * w; }
  const cos = (a, b, lo = 0, hi = FD) => { let d = 0, p = 1e-9, q = 1e-9; for (let i = lo; i < hi; i++) { d += a[i] * b[i]; p += a[i] * a[i]; q += b[i] * b[i]; } return d / Math.sqrt(p * q); };

  /* ---- meter and downbeats ---- */
  let meter = 4, meterConf = 0, phase = 0;
  if (metric && G > 20) {
    const acc = new Float32Array(G), chg = new Float32Array(G), lowRef = nrm(fl.low); for (let i = 0; i < G; i++) { const c = Math.round(grid[i] * FR); for (let f = c - 2; f <= c + 3; f++) acc[i] = Math.max(acc[i], (fl.low[f] || 0) / lowRef + 0.4 * (O[f] || 0)); if (i) chg[i] = 1 - cos(uchr[i], uchr[i - 1], 0, 12); }
    const ma = mean(acc), mc = mean(chg), cand = []; for (const m of [3, 4, 5, 6, 7]) { let s = 0, n = 0; for (let i = m; i < G; i++) { s += cos(feat[i], feat[i - m]) + 0.4 * (acc[i] - ma) * (acc[i - m] - ma); n++; } let best = -9, ph = 0; for (let p = 0; p < m; p++) { let v = 0, c = 0; for (let i = p; i < G; i += m) { v += (acc[i] - ma) + 1.6 * (chg[i] - mc); c++; } v /= c; if (v > best) { best = v; ph = p; } } cand.push({ m, v: s / n + best * 0.5 + (m === 4 ? 0.05 : m > 4 ? -0.02 : 0), ph }); }
    cand.sort((a, b) => b.v - a.v); if (cand[0].m === 6) { const i = cand.findIndex(c => c.m === 3); if (cand[i].v > cand[0].v - 0.25) cand.unshift(...cand.splice(i, 1)); } meter = cand[0].m; phase = cand[0].ph; meterConf = clamp((cand[0].v - cand[1].v) * 6);
  }

  const win2 = Math.round(2 * FR), slow = new Float32Array(F); { let s = 0; for (let f = 0; f < F; f++) { s += loud[f]; if (f >= win2) s -= loud[f - win2]; slow[f] = s / Math.min(f + 1, win2); } }
  const hits = []; for (const o of [...kicks, ...snares].sort((a, b) => a.t - b.t)) { const f = Math.round(o.t * FR), before = slow[Math.max(0, f - 3)], after = slow[Math.min(F - 1, f + win2)], jump = after - before; if (jump > 0.2 && o.s > 0.4) { const l = hits[hits.length - 1]; if (l && o.t - l.t < 3) { if (jump * o.s > l.v) Object.assign(l, { t: o.t, v: jump * o.s }); } else hits.push({ t: o.t, v: jump * o.s }); } }
  /* ---- sections: novelty on the self-similarity matrix, then clustering by best-aligned diagonal ---- */
  const sim = (i, j) => cos(feat[i], feat[j]);
  const K = clamp(Math.round((metric ? 8 : 9) / Math.max(0.3, (dur / G))) >> 0, 4, 24), nov = new Float32Array(G);
  for (let i = 1; i < G; i++) { let s = 0, w = 0; for (let a = 1; a <= K; a++) for (let b = 0; b < K; b++) { const p = i - a, q = i + b, g = Math.exp(-((a * a + b * b) / (K * K)) * 1.6); if (p < 0 || q >= G) continue; s -= g * sim(p, q); w += g; const p2 = i - 1 - b, q2 = i - 1 + a; if (p2 >= 0) { s += 0.5 * g * sim(p, p2); } if (q2 < G) s += 0.5 * g * sim(q, q2); } nov[i] = w ? s / w : 0; if (i % 60 === 0) await breathe(); }
  const drops = new Set(hits.filter(h => h.v > 0.14 && h.t > 4 && h.t < dur - 4).map(h => { let b = 0; for (let i = 1; i < G; i++) if (Math.abs(grid[i] - h.t) < Math.abs(grid[b] - h.t)) b = i; return b; })); // the return of the full band is always a new passage
  const want = silent ? 0 : clamp(dur / 16, 1, 40), minU = Math.max(3, Math.round(clamp(dur / 12, 2, 7.5) / (dur / G))), order = [...nov.keys()].filter(i => i >= Math.min(minU, G / 3) && i <= G - Math.min(minU, G / 3)).map(i => ({ i, v: nov[i] * (metric && meterConf > 0.15 && (i - phase) % meter === 0 ? 1.18 : 1) + (drops.has(i) ? 1 : 0) })).sort((a, b) => b.v - a.v);
  const th = mean(nov) + 0.35 * Math.sqrt(mean(nov.map(v => (v - mean(nov)) ** 2))), cuts = [0]; for (const o of order) { if (silent || cuts.length > want * 1.6 || o.v < th) break; if (cuts.every(c => Math.abs(c - o.i) >= (drops.has(o.i) || drops.has(c) ? minU * 0.7 : minU))) cuts.push(o.i); }
  cuts.sort((a, b) => a - b);
  // No section may outstay its welcome: long even stretches are divided on the grid.
  for (let i = 0; i < cuts.length; i++) { const z = cuts[i + 1] ?? G, L = grid[Math.min(G - 1, z - 1)] - grid[cuts[i]]; if (L > 30 && !silent) { const step = metric ? meter * 4 : 1, m = cuts[i] + Math.max(minU, Math.round((z - cuts[i]) / 2 / step) * step); if (m < z - minU) { cuts.splice(i + 1, 0, m); i--; } } }
  let secs = cuts.map((c, i) => { const z = cuts[i + 1] ?? G; return { i, u0: c, u1: z, t0: i ? grid[c] : 0, t1: z < G ? grid[z] : dur }; });
  const align = (A, B) => { // best mean similarity along a shifted diagonal; long overlaps required
    const n = A.u1 - A.u0, m = B.u1 - B.u0, k = Math.min(n, m); let best = -1; for (let o = -Math.floor(n * 0.4); o <= m * 0.4; o++) { let s = 0, c = 0; for (let i = 0; i < n; i++) { const j = i + o; if (j < 0 || j >= m) continue; const a = feat[A.u0 + i], b = feat[B.u0 + j]; s += 0.62 * cos(a, b, 0, 12) + 0.38 * cos(a, b, 12, FD); c++; } if (c >= k * 0.6 && s / c > best) best = s / c; } return best - 0.12 * Math.abs(Math.log(n / m)); };
  const n0 = secs.length, sm = secs.map(() => new Float32Array(n0)); for (let i = 0; i < n0; i++) { for (let j = i + 1; j < n0; j++) sm[i][j] = sm[j][i] = align(secs[i], secs[j]); await breathe(); }
  let cl = secs.map(s => [s.i]); for (;;) { let b = -9, p = 0, q = 0; for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { let s = 0; for (const a of cl[i]) for (const c of cl[j]) s += sm[a][c]; s /= cl[i].length * cl[j].length; if (s > b) { b = s; p = i; q = j; } } if (cl.length < 2 || b < 0.36) break; cl[p].push(...cl[q]); cl.splice(q, 1); }
  cl.forEach(c => c.sort((a, b) => a - b)); cl.sort((a, b) => a[0] - b[0]);
  cl.forEach((c, id) => c.forEach((s, v) => { const o = secs[s]; o.place = id; o.visit = v; o.visits = c.length; o.last = v === c.length - 1; o.kin = c.length > 1 ? clamp(mean(c.filter(z => z !== s).map(z => sm[s][z]))) : 0; }));

  /* ---- describe every section ---- */
  const inS = (a, s) => a.filter(o => o.t >= s.t0 && o.t < s.t1), wsum = a => a.reduce((s, o) => s + o.s, 0);
  for (const s of secs) {
    const d = Math.max(0.2, s.t1 - s.t0), av = a => { let q = 0; for (let i = s.u0; i < s.u1; i++) q += a[i]; return q / Math.max(1, s.u1 - s.u0); };
    s.energy = av(uloud); s.density = av(udens); s.bright = av(ubright);
    s.voice = { drum: wsum(inS(kicks, s)) / d * 0.7 + wsum(inS(snares, s)) / d + wsum(inS(hats, s)) / d * 0.3, bass: inS(bass, s).reduce((q, o) => q + o.s * o.c * Math.min(1, o.d * 2), 0) / d, lead: inS(notes, s).reduce((q, o) => q + o.s * o.c * Math.min(1.5, o.d * 2.5), 0) / d };
    const a = Math.floor(s.t0 * FR), b = Math.max(a + 2, Math.min(F, Math.floor(s.t1 * FR))), third = Math.max(1, (b - a) / 3 | 0); s.rise = mean(loud.subarray(b - third, b)) - mean(loud.subarray(a, a + third)); let hp = 0, pp = 0; for (let f = a; f < b; f++) { hp += harm[f]; pp += perc[f]; } s.tonal = hp / (hp + pp + 1e-6);
    const c = new Float32Array(12); for (let i = s.u0; i < s.u1; i++) for (let k = 0; k < 12; k++) c[k] += uchr[i][k]; const m = Math.max(...c, 1e-6); s.chroma = Array.from(c, v => v / m); let i0 = 0, b0 = beatConf.length; const idx = beats.map((t, i) => [t, i]).filter(([t]) => t >= s.t0 && t < s.t1).map(z => z[1]); s.pulse = idx.length ? mean(idx.map(i => beatConf[i])) : 0;
  }
  const vmax = k => Math.max(1e-6, ...secs.map(s => s.voice[k])); { const a = vmax('drum'), b = vmax('bass'), c = vmax('lead'), top = Math.max(a, b * 1.6, c * 1.3); for (const s of secs) { s.voice.drum /= Math.max(a, top * 0.4); s.voice.bass /= Math.max(b, top * 0.25); s.voice.lead /= Math.max(c, top * 0.3); } }

  /* ---- whole-song facts ---- */
  progress(0.9, 'Reading the shape of the song'); await breathe();
  const sil = []; { let a = -1; for (let f = 0; f <= F; f++) { const q = f < F && rms[f] < loudRef * 0.02; if (q && a < 0) a = f; if (!q && a >= 0) { if ((f - a) / FR > 0.28) sil.push({ t0: time(a), t1: f >= F ? dur : time(f) }); a = -1; } } }
  let climax = { t: dur * 0.75, v: -1 }; for (const s of secs) { const v = s.energy + 0.25 * Math.min(1, s.density / 12) + 0.18 * (s.t0 / dur) + (s.last && s.visits > 1 ? 0.1 : 0); if (v > climax.v) { const c = [...kicks, ...snares, ...notes].filter(o => o.t >= s.t0 - 0.05 && o.t < s.t0 + (s.t1 - s.t0) * 0.6).sort((a, b) => b.s - a.s)[0]; climax = { t: c ? c.t : s.t0, v, section: s.i }; } }
  const lastHit = [...all].reverse().find(o => o.s > 0.25), quietAt = (() => { let f = F - 1; while (f > 0 && rms[f] < loudRef * 0.02) f--; return time(f); })();
  const tail = quietAt - (lastHit ? lastHit.t : 0), l4 = slow[clamp(Math.round((quietAt - 1) * FR), 0, F - 1)], l12 = slow[clamp(Math.round((quietAt - Math.min(12, dur * 0.2)) * FR), 0, F - 1)];
  const ending = { type: silent ? 'silence' : l4 < l12 * 0.45 && tail < 3 ? 'fade' : tail > 1.1 ? 'ring' : lastHit && lastHit.s > 0.55 ? 'impact' : 'cut', t: lastHit ? lastHit.t : quietAt, quiet: quietAt };
  const tot = new Float32Array(12); for (const v of uchr) for (let c = 0; c < 12; c++) tot[c] += v[c];
  let key = 0, mode = 0, kb = -9, k2 = -9; const prof = [[6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]]; for (let k = 0; k < 12; k++) prof.forEach((p, m) => { const mp = mean(p), mt = mean(tot); let s = 0, a = 1e-9, b = 1e-9; for (let i = 0; i < 12; i++) { const u = p[i] - mp, v = tot[(i + k) % 12] - mt; s += u * v; a += u * u; b += v * v; } s /= Math.sqrt(a * b); if (s > kb) { k2 = kb; kb = s; key = k; mode = m; } else if (s > k2) k2 = s; });
  const ioi = []; for (let i = 1; i < beats.length; i++) ioi.push(beats[i] - beats[i - 1]); const mi = mean(ioi);
  let seed = len | 0; for (let i = 0; i < len; i += 997) seed = (Math.imul(seed, 31) + Math.round(x[i] * 1000)) | 0;
  // Last time each voice is heard: endings use it.
  const lastOf = a => { const g = a.filter(o => o.s > 0.3); return g.length ? g[g.length - 1].t : 0; };
  progress(1, 'Understood'); await breathe();
  return {
    dur, seed, silent, fr: FR, loud, bright, bands, NB,
    onsets: { kick: kicks, snare: snares, hat: hats }, notes, bass,
    beats, beatConf, pulse, metric, period: metric ? mi : 0.5, tempoDrift: metric ? (quantile(ioi, 0.8) - quantile(ioi, 0.2)) / mi : 0, meter, meterConf, phase,
    lead, leadC, pr: PR, sections: secs, places: cl.length, silences: sil, hits, climax, ending, key, mode, keyConf: clamp((kb - k2) * 8),
    lastDrum: Math.max(lastOf(kicks), lastOf(snares)), lastBass: lastOf(bass), lastLead: lastOf(notes),
    character: { density: all.length / dur, range: quantile(loud, 0.9) - quantile(loud, 0.15), bright: mean(bright), tonal: mean(secs.map(s => s.tonal)), width, percussive: 1 - mean(secs.map(s => s.tonal)), repetition: 1 - cl.length / secs.length },
  };
}
