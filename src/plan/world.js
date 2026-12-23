// Places, their terrain, and the Refrain's flight between them.
import { clamp, lerp, smooth, rng, hash, mean } from '../core/math.js';
import { terrainY } from './motion.js';
import { KITS } from '../world/kits/index.js';

export function locateNum(a, t) { let l = 0, h = a.length - 1; while (l < h) { const m = (l + h + 1) >> 1; if (a[m] <= t) l = m; else h = m - 1; } return l; }
export const growthStage = (c, visit) => clamp(visit - c.visit, 0, 3);
export const overChasm = (pl, x, t, m = 8) => !!pl.chasm && x > pl.chasm.x0 - m && x < pl.chasm.x1 + m && !(pl.tower && t > pl.tower.hit);

export function buildPlaces(show, A, bpos) {
  const used = new Map(), maxDen = Math.max(6, ...A.sections.map(s => s.density)); let x = 0, lastKit = '';
  for (let p = 0; p < A.places; p++) {
    const V = A.sections.filter(s => s.place === p), f = k => mean(V.map(k));
    const feat = { energy: f(s => s.energy), density: clamp(f(s => s.density) / maxDen), bright: clamp((f(s => s.bright) - 0.35) * 2.4), tonal: f(s => s.tonal), pulse: f(s => s.pulse) * A.pulse, drum: f(s => s.voice.drum), bass: f(s => s.voice.bass), lead: f(s => s.voice.lead), mode: A.mode, meter: A.meter, range: clamp(A.character.range), rise: f(s => s.rise) };
    let best = null; for (const k of KITS) { const v = k.fit(feat) - 0.62 * (used.get(k.id) || 0) - (k.id === lastKit ? 0.5 : 0) + 0.34 * hash(A.seed, p, k.id.length * 7 + k.id.charCodeAt(0)); if (!best || v > best.v) best = { v, k }; }
    const kit = best.k; used.set(kit.id, (used.get(kit.id) || 0) + 1); lastKit = kit.id;
    const n = Math.max(...V.map(s => (A.metric ? bpos(s.t1) - bpos(s.t0) : (s.t1 - s.t0) / A.period))), pace = clamp(118 + 92 * feat.energy + 46 * feat.density, 118, 240), W = clamp(pace * Math.max(...V.map(s => s.t1 - s.t0)), 760, 4300);
    const pl = { id: p, kit: kit.id, name: kit.name, seed: (hash(A.seed, p, 3) * 1e9) | 0, x, W: Math.ceil(W) + 320, in: x + 150, span: W, unit: W / Math.max(1, n), beats: n, feat, pal: { key: (A.key + p * 5) % 12, mode: A.mode, bright: feat.bright, energy: feat.energy }, visits: V.length, platforms: [], hooks: [], scars: [], rails: [], tower: null, chasm: null, chroma: V[0].chroma };
    terrain(pl, A); show.places.push(pl); x += pl.W + 420;
    const c = kit.palette({ ...pl.pal, seed: pl.seed }); pl.colours = { main: c.accent, light: c.light, dark: c.shadow, accent: c.accent2 };
  }
  show.width = x - 420;
}

function terrain(pl, A) {
  const n = Math.ceil(pl.W / 4) + 2, h = new Float32Array(n), r = rng(pl.seed), step = Math.max(60, pl.unit * (pl.unit < 70 ? 4 : 2)), rolling = pl.feat.pulse < 0.25;
  // Heights come from the passage's own harmony, laid out on its own beat lattice.
  const lv = []; let y = 0; for (let i = 0; i <= Math.ceil(pl.W / step) + 1; i++) { const c = pl.chroma[(i * 7) % 12] - 0.45; y = clamp(y * 0.55 - c * 34 + (r() - 0.5) * 14, -62, 6); lv.push(rolling ? y : Math.round(y / 14) * 14); }
  const rampW = Math.min(0.9, 34 / step);
  for (let i = 0; i < n; i++) { const q = (i * 4 - 150) / step, k = Math.max(0, Math.floor(q)), f = q - k, a = lv[k], b = lv[k + 1] ?? a; h[i] = q < 0 ? lv[0] : lerp(a, b, rolling ? smooth(f) : smooth((f - 1 + rampW) / rampW)); }
  pl.h = h;
  // One chasm, with a tall thing standing beside it. Whether it still stands is a question of history.
  if (pl.span > 1500 && !A.silent) {
    const w = 156, cx = Math.round((pl.span * (0.52 + 0.16 * r())) / pl.unit) * pl.unit + pl.in, ty = Math.round(Math.min(terrainY(pl, cx - 20), terrainY(pl, cx + w + 20)));
    pl.chasm = { x0: cx, x1: cx + w }; for (let i = 0; i < n; i++) { const xx = pl.x + i * 4, e = clamp(Math.min(xx - (cx - 130), cx + w + 130 - xx) / 60); if (e > 0) h[i] = lerp(h[i], ty, smooth(e)); }
    pl.tower = { x: cx - 34, x0: cx - 34, x1: cx - 34 + 236, y: ty, fall: Infinity, hit: Infinity };
  }
  // Platforms: a per-bar motif chosen from the harmony, varied along the way. They exist whether or not anyone uses them.
  const bar = Math.max(150, pl.unit * (A.metric ? A.meter : 4)), tiers = [-58, -112, -164], top = pl.chroma.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(v => v[1]), per = (1 + pl.feat.energy * 1.6 + pl.feat.density) * (bar < 260 ? 0.6 : 1);
  for (let b = 0; pl.in + b * bar < pl.x + pl.W - 220; b++) for (let q = 0, k = Math.max(1, Math.round(per + r() * 0.7 - 0.35)); q < k; q++) {
    const note = top[(q * 2 + (b % 4) * (1 + (b >> 2))) % top.length], xx = Math.round(pl.in + b * bar + (note / 12) * bar + q * 20), z = r(), kind = z < 0.15 ? 'bounce' : z < 0.32 ? 'perch' : z < 0.42 ? 'slab' : 'ledge', w = kind === 'bounce' ? 44 : kind === 'perch' ? 26 : kind === 'slab' ? 150 : 64 + Math.round(r() * 5) * 12;
    addPlatform(pl, { x0: xx, x1: xx + w, y: Math.round(terrainY(pl, xx + w / 2) + tiers[(note + q + (b >> 1)) % 3] + (r() - 0.5) * 10), kind, seed: (r() * 1e6) | 0 });
  }
}
function addPlatform(pl, o) {
  if (o.x0 < pl.in + 60 || o.x1 > pl.in + pl.span + 40) return;
  for (const p of pl.platforms) if (o.x0 < p.x1 + 26 && o.x1 > p.x0 - 26 && Math.abs(o.y - p.y) < 46) return;
  if (pl.tower && o.x1 > pl.tower.x - 30 && o.x0 < pl.tower.x1 + 6) return; // the tower needs room to stand and to fall
  pl.platforms.push(o);
}

export function planRefrain(show, A, Xt) {
  const hz = 30, n = Math.ceil(A.dur * hz) + 40, x = new Float32Array(n), y = new Float32Array(n), len = new Float32Array(n), S = show.sections;
  // Cruising: far above and a little ahead, weaving slowly.
  const cruise = t => ({ x: Xt(Math.min(t, A.dur)) + 170 + 150 * Math.sin(t * 0.31 + 1), y: -262 - 34 * Math.sin(t * 0.53) - 24 * Math.sin(t * 0.21 + 2) });
  for (let i = 0, k = 0, from = null; i < n; i++) {
    const t = i / hz; while (k < S.length - 1 && t >= S[k].t1) { k++; from = null; }
    const s = S[k], prev = S[k - 1]; let p = cruise(t);
    if (s.D && t >= s.dep - 1.5) {
      const xa = Xt(s.dep), xb = show.places[S[k + 1].place].in, H = clamp(120 + Math.abs(xb - xa) * 0.07, 150, 620);
      if (t < s.dep) { const v = smooth((t - s.dep + 1.5) / 1.5); p = { x: lerp(p.x, xa + 150 + (t - s.dep) * 260, v), y: lerp(p.y, -96, v * v) }; }
      else { const u = clamp((t - s.dep) / s.D), back = clamp((xa - xb) / 500); // going back means two wide turns, never a fold
        if (from === null) from = i ? x[i - 1] : xa + 150; p = { x: lerp(lerp(from, xb + 230, 0.5 * u + 0.5 * smooth(u)), lerp(from, xb - 90, smooth(u / 0.84)) + 260 * Math.sin(Math.PI * clamp(u / 0.4)) + 320 * smooth((u - 0.66) / 0.4) / smooth(0.85), back), y: lerp(-96, -120, u) - H * Math.sin(Math.PI * u) ** 1.2 }; }
    } else if (prev && prev.D && t < s.t0 + 2.4) { const u = smooth((t - s.t0) / 2.4); p = { x: lerp(show.places[s.place].in + 230 + (t - s.t0) * 300, p.x, u), y: lerp(-120 - (t - s.t0) * 38, p.y, u) }; }
    if (i && !(s.D && t >= s.dep)) p.x = Math.max(p.x, x[i - 1] + 1.4); // its body follows its head, so it always swims forwards
    x[i] = p.x; y[i] = p.y;
  }
  // The last thing it does: wind itself into a coil around whoever is left standing.
  const F = show.finale, i0 = Math.floor(F.t0 * hz), cx = F.x, cy = -205; if (i0 > 1 && i0 < n) { const bx = x[i0], by = y[i0]; for (let i = i0; i < n; i++) { const t = i / hz - F.t0, k = smooth(t / 1.6), an = -0.9 + t * F.w, r = Math.max(120, 330 - t * 14); x[i] = lerp(bx + t * 120, cx + Math.cos(an) * r * 1.35, k); y[i] = lerp(by, cy + Math.sin(an) * r * 0.62, k); } }
  for (let q = 0; q < 2; q++) for (let i = 1; i < n - 1; i++) { x[i] = (x[i - 1] + 2 * x[i] + x[i + 1]) / 4; y[i] = (y[i - 1] + 2 * y[i] + y[i + 1]) / 4; }
  for (let i = 1; i < n; i++) len[i] = len[i - 1] + Math.max(0.01, Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  const grow = S.map(s => ({ t: s.D ? s.dep : s.t1, len: clamp(30 * (s.t1 - s.t0), 60, 460), place: s.place, sec: s.i }));
  show.refrain = { hz, x, y, len, grow, full: 46 + grow.reduce((a, g) => a + g.len, 0) };
}
