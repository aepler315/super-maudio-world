// The fourth performer. Shots are chosen with the whole song in hand, then smoothed with a look-ahead filter,
// so the camera starts moving before the moment that explains the move.
import { clamp, lerp, smooth, hash } from '../core/math.js';
import { CAST, BODY, actor, refrainAt } from './motion.js';

const VW = 640, VH = 360;

export function planCamera(show) {
  const HZ = 30, n = Math.ceil(show.dur * HZ) + 2, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), R = new Float32Array(n), S = show.sections, cl = show.climax.t;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.min(show.dur, i / HZ); while (k < S.length - 1 && t >= S[k].t1) k++;
    const s = S[k], p = {}; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const w of CAST) { const o = (p[w] = actor(show, w, t)); x0 = Math.min(x0, o.x); x1 = Math.max(x1, o.x); y0 = Math.min(y0, o.y - BODY[w].h); y1 = Math.max(y1, o.y); }
    const L = p[s.lead], T = s.t1 - s.t0, shot = Math.floor(((t - s.t0) / T) * Math.max(1, Math.round(T / 7))), pick = hash(show.seed, s.i, shot), travelling = s.D && t > s.dep - 0.35;
    let need = Math.min(VW / (x1 - x0 + 190), VH / (y1 - y0 + 150)), z = 1 + 0.16 * (1 - s.energy), fx = lerp((x0 + x1) / 2, L.x, 0.35) + 62, fy = lerp((y0 + y1) / 2, -70, 0.55);
    if (s.hush) { z = pick < 0.45 ? 1.45 : 0.86; fx = lerp((x0 + x1) / 2, L.x, 0.6) + 24; } else if (pick < 0.22) z = 1.32; else if (pick > 0.8) z = 0.82;
    for (const q of s.sets) {
      const e = t - q.t;
      if (q.k === 'toss' && e > -0.7 && t < q.t1 + 0.3) { z = Math.min(z, 0.92); fy -= 26; }
      if (q.k === 'handoff' && Math.abs(e) < 0.55) z = Math.max(z, 1.4);
      if (q.k === 'unison' && e > -1.1 && e < 0.5) z = Math.min(z, 0.98);
      if (q.k === 'topple' && e > -0.5 && e < 1.4) { z = Math.min(z, 0.8); fx = lerp(fx, q.x + 90, 0.35); }
    }
    if (s.star && Math.abs(t - s.star.t) < 1.1) { z = Math.min(z, 0.86); fy -= 34; }
    if (t < s.t0 + 1.5 && s.visit) z = Math.min(z, 0.8); // coming back: let the viewer see what has changed
    if (Math.abs(t - cl) < 2.4) z = Math.min(z, 0.76);
    if (t < 2.4 && k === 0) z = lerp(0.5, z, smooth(t / 2.4));
    if (!S[k + 1]) { const F = show.finale, e = smooth((t - F.t0) / Math.max(0.5, (F.t - F.t0) * 0.9)); z = lerp(z, 0.5, e); need = lerp(need, 0.5, e); fy = lerp(fy, -170, e); fx = lerp(fx, show.finale.x, e); }
    let roll = 0;
    if (travelling) {
      const v = clamp((t - s.dep + 0.35) / (s.D + 0.35)), d = refrainAt(show.refrain, t, 110), far = Math.abs(show.places[S[k + 1].place].in - show.X[Math.min(show.X.length - 1, Math.floor(s.dep * 60))]), arc = Math.sin(Math.PI * v);
      z = lerp(0.74, clamp(0.62 - far / 26000, 0.36, 0.62), arc); fx = d.x + 40; fy = d.y + 60 * (1 - arc); need = 9; if (t > s.dep) roll = clamp(Math.sin(d.an) * 0.16, -0.13, 0.13);
    }
    const zz = clamp(Math.min(z, Math.max(0.58, need)), 0.3, 1.8);
    if (!travelling) { const hy = VH / 2 / zz, hx = VW / 2 / zz, top = y0 - 26 + hy, low = y1 + 34 - hy, l = x1 + 44 - hx, r = x0 - 44 + hx; fy = low > top ? (low + top) / 2 : clamp(fy, low, top); fx = l > r ? (l + r) / 2 : clamp(fx, l, r); } // nobody leaves the picture
    X[i] = fx; Y[i] = fy; Z[i] = Math.log(zz); R[i] = roll;
  }
  // Symmetric kernels look into the future by construction. Position follows tightly, framing breathes slowly.
  const blur = (a, sec) => { const w = Math.max(1, Math.round(sec * HZ)), pre = new Float64Array(n + 1); let src = a; for (let q = 0; q < 3; q++) { const o = new Float32Array(n); for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + src[i]; for (let i = 0; i < n; i++) { const m = Math.min(w, i, n - 1 - i); o[i] = (pre[i + m + 1] - pre[i - m]) / (2 * m + 1); } src = o; } return src; };
  return { hz: HZ, x: blur(X, 0.2), y: blur(Y, 0.34), z: blur(Z, 0.36), r: blur(R, 0.22) };
}
export function cameraAt(c, t) { const q = clamp(t * c.hz, 0, c.x.length - 1.001), i = q | 0, f = q - i; return { x: lerp(c.x[i], c.x[i + 1], f), y: lerp(c.y[i], c.y[i + 1], f), z: Math.exp(lerp(c.z[i], c.z[i + 1], f)), r: lerp(c.r[i], c.r[i + 1], f) }; }
