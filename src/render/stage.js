// Draws the world at any song time. No state is carried between frames except textures.
import { clamp, lerp, smooth, hash, locate, mod, TAU } from '../core/math.js';
import { px, rgb, bayer } from '../art/px.js';
import { GL } from './gl.js';
import { paintAll, CHUNK, TOP, CH } from './paint.js';
import { BODY, CAST, actor, pose, refrainAt as refrainAt0, refrainLength, groundY, terrainY, railY } from '../plan/motion.js';
import { growthStage } from '../plan/world.js';
import { cameraAt } from '../plan/camera.js';
import { buildRefrain, poster as paintPoster, posterPoint, posterTime } from '../world/refrain.js';
import { roadTile, drawRide } from './ride.js';
import pip from '../cast/pip.js'; import moss from '../cast/moss.js'; import wren from '../cast/wren.js';

const ACT = { pip, moss, wren }, REST = -79, VH = 360, CS = 112;
const c3 = h => rgb(h).map(v => v / 255), stageOf = s => (s.visits > 1 ? (s.last && s.visit > 0 ? 2 : Math.min(1, s.visit)) : 0);

export function createStage(canvas) {
  const gl = new GL(canvas); let show = null, sets = new Map(), W = 1280, H = 720, D = 1, common = null, ctl = null, map = null, stats = { frame: 0, draws: 0, textures: 0 }, curTitle = '';
  const px1 = (() => { // shared sprites
    const glow = px(128, 128); glow.map((x, y) => { const r = Math.hypot(x - 63.5, y - 63.5) / 64, v = Math.max(0, 1 - r) ** 2, q = Math.floor(v * 9 + bayer(x, y)) / 9; return [255 * q, 255 * q, 255 * q, 255 * q]; });
    const spark = px(9, 9); spark.rect(4, 0, 1, 9, '#ffffff').rect(0, 4, 9, 1, '#ffffff').rect(3, 3, 3, 3, '#ffffff');
    const note = px(13, 15); note.disc(3.5, 11, 3, '#ffffff').rect(6, 1, 2, 11, '#ffffff').rect(7, 1, 5, 2, '#ffffff').rect(10, 2, 2, 4, '#ffffff').outline('#1b1440');
    const ring = px(64, 64); ring.ring(32, 32, 29, '#ffffff', 2); const puff = px(11, 11); puff.disc(5, 5, 4, '#ffffff'); const star = px(31, 31); star.poly([[15, 0], [19, 10], [30, 11], [21, 18], [25, 30], [15, 23], [5, 30], [9, 18], [0, 11], [11, 10]], '#ffe27a').poly([[15, 5], [18, 12], [25, 13], [15, 17]], '#fffbe0').outline('#4a1c3a');
    const shade = px(48, 9); shade.oval(23.5, 4, 22, 3.4, '#ffffff'); const rope = px(4, 8); rope.rect(0, 0, 4, 8, '#2a1a3a').rect(1, 0, 2, 8, '#e8c48a').rect(1, 0, 1, 3, '#a8744a').rect(2, 4, 1, 3, '#fff0c0');
    const o = { glow, spark, note, ring, puff, star, shade, rope }; for (const k in o) o[k] = gl.tex(o[k]); return o;
  })();
  const actors = Array.from({ length: 6 }, () => { const p = px(CS, CS); return { p, t: gl.tex(p) }; });

  /* ================= loading ================= */
  async function load(s, title = '', progress = () => {}, signal) {
    const old = ctl; ctl = new AbortController(); old?.abort(); signal?.addEventListener('abort', () => ctl.abort());
    const need = new Map(); for (const q of s.sections) need.set(q.place + '/' + stageOf(q), { pl: s.places[q.place], stage: stageOf(q), key: q.place + '/' + stageOf(q) });
    const fresh = new Map(); for (const j of need.values()) fresh.set(j.key, { layers: [], chunks: [], platforms: {}, growth: {}, props: [], folk: [] });
    const part = (j, k, d) => {
      const S = fresh.get(j.key); if (k === 'info') return Object.assign(S, d); if (!d) return;
      const src = d.c || d; let base = null; if (k === 'layer') { const q = new OffscreenCanvas(32, 1), g = q.getContext('2d'); g.drawImage(src, 0, src.height - 2, src.width, 1, 0, 0, 32, 1); const v = g.getImageData(0, 0, 32, 1).data, a = [0, 0, 0, 0]; for (let i = 0; i < 128; i++) a[i & 3] += v[i] / 32 / 255; base = a; }
      const t = gl.tex(src, { repeat: k === 'layer', mip: k === 'chunk' || k === 'landmark' || k === 'tower' }); src.close?.(); const e = d.c ? { ...d, t, c: null, base } : { t };
      if (k === 'layer') S.layers[d.i] = e; else if (k === 'chunk') S.chunks[d.i] = e; else if (k === 'platform') S.platforms[d.key] = t; else if (k === 'growth') S.growth[d.g + '/' + d.v] = t; else if (k === 'prop') S.props[d.i] = e; else if (k === 'folk') { (S.folk[d.i] ??= { ...e, frames: [] }).frames[d.j] = t; } else S[k] = t;
    };
    try { await paintAll([...need.values()], part, p => progress(p * 0.92, 'Painting the world'), ctl.signal); }
    catch (e) { for (const S of fresh.values()) freeSet(S); throw e; }
    const body = {}, R = buildRefrain({ seed: s.seed }); for (const pl of s.places) { const S = fresh.get(pl.id + '/0') || [...fresh.entries()].find(([k]) => k.startsWith(pl.id + '/'))[1]; body[pl.id] = [0, 1, 2, 3].map(z => [0, 1, 2].map(i => { const q = R.seg(S.P, i, z); return { ...gl.tex(q) }; })).map(a => a); body[pl.id].fin = [0, 1, 2, 3].map(z => gl.tex(R.fin(S.P, z))); }
    const com = { body, R, head: R.head.map(h => gl.tex(h)), headOpen: R.headOpen.map(h => gl.tex(h)), tail: [0, 1, 2, 3].map(z => gl.tex(R.tail(z))), road: {} };
    for (const S of sets.values()) freeSet(S); if (common) { for (const k in common.body) { common.body[k].flat().forEach(gl.free, gl); common.body[k].fin.forEach(gl.free, gl); } [...common.head, ...common.headOpen, ...common.tail, ...Object.values(common.road)].forEach(gl.free, gl); } if (map) { gl.free(map.t); map = null; }
    sets = fresh; common = com; show = s; curTitle = title; decorate(); progress(1, 'Ready');
  }
  function freeSet(S) { const all = [S.sky, S.tower, S.landmark, S.hook, ...S.layers.map(l => l?.t), ...S.chunks.map(l => l?.t), ...Object.values(S.platforms), ...Object.values(S.growth), ...S.props.map(l => l?.t), ...S.folk.flatMap(f => f?.frames || [])]; for (const t of all) gl.free(t); }
  let deco = [];
  function decorate() { // scatter props and inhabitants once, by hash
    deco = show.places.map(pl => {
      const S = setOf(pl.id, 0), out = [], n = Math.round(pl.W / 74), tot = S.props.reduce((a, p) => a + p.weight, 0), lm = pl.x + pl.W * lerp(0.2, 0.36, hash(pl.seed, 9));
      for (let i = 0; i < n; i++) { let v = hash(pl.seed, i, 1) * tot, k = 0; while (k < S.props.length - 1 && (v -= S.props[k].weight) > 0) k++; const x = pl.x + 50 + ((i + 0.8 * hash(pl.seed, i, 2)) / n) * (pl.W - 100); if (pl.chasm && x > pl.chasm.x0 - 70 && x < pl.chasm.x1 + 40) continue; if (S.props[k].layer === 'front' && hash(pl.seed, i, 5) < 0.6) continue; out.push({ k, x, flip: hash(pl.seed, i, 3) < 0.5, late: hash(pl.seed, i, 4) }); }
      return { props: out, lm };
    });
  }
  const setOf = (place, stage) => sets.get(place + '/' + stage) || sets.get(place + '/' + Math.max(0, stage - 1)) || sets.get(place + '/0') || sets.get(place + '/2') || sets.get(place + '/1');
  /** What stage is this place in at time t: that of the visit now under way, or the last one that happened. */
  function placeState(p, t) { let v = null, n = null; for (const s of show.sections) if (s.place === p) { if (s.t0 <= t + 0.001) v = s; else if (!n) n = s; } const near = n && show.sections[n.i - 1]?.D && t > show.sections[n.i - 1].dep; const s = near ? n : v || n; return { s, stage: stageOf(s), seen: !!v }; }

  /* ================= frame ================= */
  let cam, S0, u, ox, oy, cr, sr; // S0: screen px per art px at zoom 1
  const sx = (x, y) => ox + ((x - cam.x) * cr - (y - cam.y) * sr) * u, sy = (x, y) => oy + ((x - cam.x) * sr + (y - cam.y) * cr) * u;
  /** Sprite in world space. (ax, ay) is the anchor inside the texture. */
  function spr(t, x, y, ax, ay, o = {}) {
    if (!t) return; const w = t.w, h = t.h, kx = (o.sx ?? o.s ?? 1) * (o.flip ? -1 : 1), ky = o.sy ?? o.s ?? 1, an = o.an || 0, c = Math.cos(an), s = Math.sin(an), k = o.skew || 0, X = [], cx = sx(x, y), cy = sy(x, y), R = (Math.hypot(w * kx, h * ky) + 8) * u; if (cx < -R || cy < -R || cx > W + R || cy > H + R) return;
    for (const [a, b] of [[0, 0], [w, 0], [0, h], [w, h]]) { let px = (a - ax) * kx, py = (b - ay) * ky; px += k * -py; const qx = x + px * c - py * s, qy = y + px * s + py * c; X.push(sx(qx, qy), sy(qx, qy)); }
    const col = o.col || WHITE; gl.quad(t, ...X, 0, 0, 1, 1, col[0], col[1], col[2], o.a ?? 1);
  }
  const WHITE = [1, 1, 1];
  const flat = (t, x, y, ax, ay, o) => { gl.kind = 1; spr(t, x, y, ax, ay, o); gl.kind = 0; };
  const glow = (x, y, r, col, a) => { gl.blend(true); gl.quad(px1.glow, sx(x - r, y - r), sy(x - r, y - r), sx(x + r, y - r), sy(x + r, y - r), sx(x - r, y + r), sy(x - r, y + r), sx(x + r, y + r), sy(x + r, y + r), 0, 0, 1, 1, col[0] * a, col[1] * a, col[2] * a, 1); gl.blend(false); };
  const ribbon = (pts, w, col, a = 1) => { gl.kind = 0; for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, k = (typeof w === 'function' ? w(i / pts.length) : w) / 2, nx = (-dy / l) * k, ny = (dx / l) * k; gl.quad(gl.white, sx(p[0] + nx, p[1] + ny), sy(p[0] + nx, p[1] + ny), sx(q[0] + nx, q[1] + ny), sy(q[0] + nx, q[1] + ny), sx(p[0] - nx, p[1] - ny), sy(p[0] - nx, p[1] - ny), sx(q[0] - nx, q[1] - ny), sy(q[0] - nx, q[1] - ny), 0, 0, 1, 1, col[0], col[1], col[2], a); } };
  const loudAt = t => { const i = clamp(Math.round(t * show.fr), 0, show.env.length - 1); return Math.min(1.1, show.env[i]); };
  const beatAt = t => { const b = show.beats; if (!show.metric || b.length < 2) return 0; let l = 0, h = b.length - 1; while (l < h) { const m = (l + h + 1) >> 1; if (b[m] <= t) l = m; else h = m - 1; } return Math.exp(-Math.max(0, t - b[l]) * 6) * show.pulse; };

  function backdrop(place, stage, t) {
    const S = setOf(place, stage), z = cam.z, pl = show.places[place], sun = S.sun, zs = Math.max(0.68 * Math.max(1, W / H / 1.7778), lerp(1, z, 0.22)) * S0, px0 = (cam.x - pl.x - pl.W / 2) * -0.012 * zs, hy = 389, sky = S.sky;
    const x0 = W / 2 - (sky.w / 2) * zs + clamp(px0, -((sky.w * zs - W) / 2), (sky.w * zs - W) / 2), y0 = clamp(H * 0.5 + (REST - lerp(REST, cam.y, 0.03)) * zs - (hy + REST) * zs, H - sky.h * zs, 0); gl.quad(sky, x0, y0, x0 + sky.w * zs, y0, x0, y0 + sky.h * zs, x0 + sky.w * zs, y0 + sky.h * zs, 0, 0, 1, 1);
    if (sun) { gl.blend(true); const r = sun.r * 4.4 * zs * (1 + 0.04 * beatAt(t)), X = x0 + sun.x * 960 * zs, Y = y0 + sun.y * 540 * zs, c = c3(S.P.light); gl.quad(px1.glow, X - r, Y - r, X + r, Y - r, X - r, Y + r, X + r, Y + r, 0, 0, 1, 1, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, 1); gl.blend(false); }
    for (const l of S.layers) {
      const d = l.depth, k = lerp(1, z, 0.22 + 0.78 * d) * S0, w = l.t.w, h = l.t.h, cx = (cam.x - pl.x) * d - (l.drift || 0) * t, y = H / 2 + (l.y - lerp(REST, cam.y, d)) * k, u0 = (cx - W / 2 / k) / w, u1 = (cx + W / 2 / k) / w;
      gl.quad(l.t, 0, y, W, y, 0, y + h * k, W, y + h * k, u0, 0, u1, 1); if (y + h * k < H && l.base[3] > 0.5) { const b = l.base, e = y + h * k; gl.quad(gl.white, 0, e - 1, W, e - 1, 0, H, W, H, 0, 0, 1, 1, b[0], b[1], b[2], 1); for (let i = 1; i < 7; i++) gl.quad(gl.white, 0, e - i * 3 * k, W, e - i * 3 * k, 0, e, W, e, 0, 0, 1, 1, b[0], b[1], b[2], 0.22); }
    }
    if (S.water) { const wy = H / 2 + (S.water.y - cam.y) * u; if (wy < H) { const B = gl.snapshot(), c = c3(S.water.colour || S.P.sky[4]), top = Math.max(0, wy), dv = H - top; gl.kind = 3; gl.wob = 1; gl.quad(B, 0, top, W, top, 0, H, W, H, 0, 1 - wy / H + (top - wy) / H, 1, 1 - wy / H + (H - wy) / H * 0.98, lerp(1, c[0], 0.45), lerp(1, c[1], 0.45), lerp(1, c[2], 0.45), 1); gl.kind = 0; gl.wob = 0; const g = c3(S.water.glint || S.P.light); for (let i = 0; i < 46; i++) { const q = hash(i, 71), yy = wy + q * q * 90 * u, w = (6 + 26 * hash(i, 3)) * u * (0.5 + q), x = mod(hash(i, 5) * W * 1.3 - cam.x * (0.5 + q * 0.5) * u + Math.sin(t * 0.7 + i) * 8 * u, W * 1.3) - W * 0.15; if (Math.sin(t * 1.9 + i * 2.4) > 0.1) gl.quad(gl.white, x, yy, x + w, yy, x, yy + u, x + w, yy + u, 0, 0, 1, 1, g[0], g[1], g[2], 0.5); } } }
  }

  function island(pl, t, L) {
    const st = placeState(pl.id, t), S = setOf(pl.id, st.stage), dc = deco[pl.id], v = st.s.visit, here = st.seen; if (pl.x > L.r || pl.x + pl.W < L.l) return;
    const beat = beatAt(t), lm = dc.lm; spr(S.landmark, lm, terrainY(pl, lm) + 6, 180, 320, { sy: 1 + 0.008 * beat });
    for (const [i, q] of dc.props.entries()) { const p = S.props[q.k] || S.props[0]; if (!p || p.layer === 'front' || (st.stage === 0 && q.late > 0.62) || (st.stage === 1 && q.late > 0.86)) continue; const y = terrainY(pl, q.x); let sk = p.sway * (0.05 * Math.sin(t * 1.3 + q.x * 0.02) + 0.03 * beat * Math.sin(i)); for (const w of L.pos) { const d = (w.x - q.x) / 40; if (Math.abs(d) < 1 && y - w.y < 70) sk += p.sway * 0.25 * (1 - Math.abs(d)) * Math.sign(-d || 1); } spr(p.t, q.x, y + 2, p.ax, p.ay, { flip: q.flip, skew: sk }); if (p.light) glow(q.x + (p.light.x - p.ax) * (q.flip ? -1 : 1), y + p.light.y - p.ay, p.light.r * 1.6, c3(p.light.colour), 0.35 + 0.25 * beat); }
    // the tower: standing, falling, or lying where it fell
    const w = pl.tower; if (w) { const f = clamp((t - w.fall) / (w.hit - w.fall)), after = t - w.hit, an = (Math.PI / 2) * (f < 1 ? f * f * f : 1 + (after < 0.5 ? -0.05 * Math.exp(-after * 9) * Math.abs(Math.sin(after * 18)) : 0)); spr(S.tower, w.x, w.y, 8, 239, { an, }); }
    for (const c of S.chunks) if (c && c.x0 < L.r && c.x0 + CHUNK > L.l) spr(c.t, c.x0, -TOP, 0, 0);
    for (const q of pl.platforms) { let dip = 0; for (const e of L.near) if (e.x > q.x0 - 4 && e.x < q.x1 + 4 && Math.abs(e.y - q.y) < 5 && t >= e.t) { const a = t - e.t; dip += (q.kind === 'bounce' ? 9 : 4) * e.s * Math.sin(Math.min(a * 26, 40)) * Math.exp(-a * 8); } for (const o of L.pos) if (!o.air && Math.abs(o.y - q.y) < 3 && o.x > q.x0 && o.x < q.x1) o.dip = dip; spr(S.platforms[q.kind + (q.x1 - q.x0) + '/' + (q.seed % 3)], q.x0 - 16, q.y - 16 + dip, 0, 0); }
    for (const [i, c] of pl.scars.entries()) { if (t < c.t) continue; const g = growthStage(c, v), k = g ? 1 : clamp((t - c.t) * 14); let wob = 0; for (const o of L.pos) if (Math.abs(o.x - c.x) < 22 && !o.air && Math.abs(o.y - (c.y - 40 * g)) < 4) wob = 0.02; spr(S.growth[g + '/' + (c.seed & 1)] || S.growth['0/0'], c.x, c.y, 36, 160, { sy: k, skew: g ? 0.012 * g * Math.sin(t * 1.1 + i) + wob * Math.sin(t * 9) : 0 }); if (g && L.sec?.place === pl.id) glow(c.x, c.y - 40 * g, 34, c3(S.P.accent2 || S.P.light), 0.16 + 0.24 * beat); }
    for (const r of pl.rails) { if (t < r.t) continue; const old = v > r.visit, col = c3(ACT[r.by].colours.main), pts = []; for (let i = 0; i <= 24; i++) pts.push([r.x0 + r.dx * i, r.y[i]]); if (old) { ribbon(pts, 7, c3(S.P.ink)); ribbon(pts, 5, col); ribbon(pts.map(p => [p[0], p[1] - 1.5]), 1.6, [1, 0.97, 0.86]); for (let i = 0; i <= 24; i += 4) glow(pts[i][0], pts[i][1], 11, col, 0.3); } else ribbon(pts, 1.4, col, 0.5 * Math.exp(-(t - r.t) * 0.12)); }
    for (const h of pl.hooks) if (h.visit <= v || here) { spr(S.hook, h.x, h.y, 20, 30, {}); }
    for (const s of show.sections) if (s.star && s.place === pl.id) star(s, t, pl);
  }
  function star(s, t, pl) { // a star thrown in an earlier passage, arriving on this one's strongest accent and staying lit
    const q = s.star, X = show.X[Math.min(show.X.length - 1, Math.round(q.t * 60))] + 130, Y = terrainY(pl, X) - 12, e = t - q.t, col = c3(show.places[q.from].colours.light); if (e < -1.7) return;
    if (e < 0) { const u2 = 1 + e / 1.7, f = uu => [X - 560 * (1 - uu), Y - 640 * (1 - uu ** 1.7)]; const p = f(u2), pts = []; for (let i = 0; i < 14; i++) pts.push(f(Math.max(0, u2 - i * 0.022))); ribbon(pts, k => 9 * (1 - k), col, 0.8); spr(px1.star, p[0], p[1], 15, 15, { an: t * 9 }); glow(p[0], p[1], 90, col, 0.7); }
    else { const b = Math.abs(Math.sin(e * 5)) * 16 * Math.exp(-e * 2.4); spr(px1.star, X, Y - b, 15, 15, { an: 0.2 * Math.sin(t * 1.4) }); glow(X, Y - b, 120, col, 0.42 + 0.9 * Math.exp(-e * 3) + 0.15 * beatAt(t)); }
  }
  function folk(place, stage, t, front) {
    const S = setOf(place, stage), pl = show.places[place], beat = beatAt(t); S.folk.forEach((f, i) => { if (!f) return; const near = f.depth >= 0.97; if (near !== front) return; const n = Math.round(f.count * (1 + stage * 0.6)); for (let k = 0; k < n; k++) {
      const h1 = hash(pl.seed, i, k), h2 = hash(pl.seed, i + 40, k), sp = { fly: 26, swim: 16, walk: 9, hop: 14, sit: 0 }[f.kind] * (0.6 + h1), dir = h2 < 0.5 ? -1 : 1, span = near ? pl.W - 160 : pl.W * f.depth + 700; let x = mod(h1 * span + dir * sp * t, span), y = lerp(f.y[0], f.y[1], h2), wx, wy; const fr = f.frames[Math.floor((t + h1 * 9) * f.fps) % f.frames.length]; if (!fr) continue;
      if (f.kind === 'fly' || f.kind === 'swim') y += 9 * Math.sin(t * 1.4 + k * 2 + i); if (f.kind === 'hop') y -= Math.abs(Math.sin(t * 4 + k)) * 9; if (f.react === 'dance') y -= beat * 5;
      if (near) { wx = pl.x + 80 + x; if (pl.chasm && wx > pl.chasm.x0 - 20 && wx < pl.chasm.x1 + 20 && f.kind !== 'fly' && f.kind !== 'swim') continue; const g = terrainY(pl, wx); wy = f.kind === 'walk' || f.kind === 'hop' || f.kind === 'sit' ? g + (y - lerp(f.y[0], f.y[1], h2)) : g + y; if (f.react === 'scatter') for (const e of recent) { const a = t - e.t, d = wx - e.x; if (a > 0 && a < 1.6 && Math.abs(d) < 110) { const q = Math.sin((a / 1.6) * Math.PI) * (1 - Math.abs(d) / 110); wx += Math.sign(d) * 60 * q; wy -= 70 * q; } } const face = f.react === 'look' && lastPos ? Math.sign(lastPos.x - wx) || 1 : dir; spr(fr, wx, wy, fr.w / 2, fr.h, { flip: face < 0 }); }
      else { const kz = lerp(1, cam.z, 0.22 + 0.78 * f.depth) * S0, X = W / 2 + (x - 350 - (cam.x - pl.x) * f.depth) * kz, Y = H / 2 + (y - lerp(REST, cam.y, f.depth)) * kz, w = fr.w * kz, h = fr.h * kz; if (X < -w || X > W + w) continue; const a = dir < 0 ? 1 : 0; gl.quad(fr, X, Y - h, X + w, Y - h, X, Y, X + w, Y, a, 0, 1 - a, 1); }
    } });
  }

  /** 1 = here among them, 0 = a far shape in the haze. It comes close for journeys, the climax and the end. */
  function nearness(t) { let k = 0; for (const s of show.sections) { if (s.D) k = Math.max(k, smooth((t - s.dep + 1.6) / 1.3) * smooth((s.t1 + 1.9 - t) / 1.6)); if (s.ride && t >= s.t0 && t <= s.t1) k = 1; } const c = show.climax.t; return Math.max(k, smooth((t - c + 2.6) / 2) * smooth((c + 4 - t) / 2.4), smooth((t - show.finale.t0) / 1.6)); }
  function far(p, k) { const f = lerp(0.42, 1, k); return { ...p, x: cam.x + (p.x - cam.x) * f + (1 - k) * 60, y: cam.y + (p.y - cam.y) * f - 58 * (1 - k) / Math.max(0.7, cam.z), r: p.r * f }; }
  function refrain(t, riding, L) {
    const near = nearness(t), refrainAt = (R, T, b) => far(refrainAt0(R, T, b), near); gl.wob = 0.62 * (1 - near);
    const R = show.refrain, len = refrainLength(R, t), C = common, secs = R.grow.filter(g => t > g.t), z = r => (r < 8 ? 0 : r < 17 ? 1 : r < 30 ? 2 : 3); let back = len, i = 0; const list = [];
    while (back > 6 && list.length < 900) { const p = refrainAt(R, t, back); if (p.x > L.l - 90 && p.x < L.r + 90) list.push([p, back, i]); back -= Math.max(2.2, p.r * 0.52); i++; }
    const tl = refrainAt(R, t, len), zt = z(tl.r * 2), tt = C.tail[zt]; if (tt) spr(tt, tl.x, tl.y, tt.w * 0.9, tt.h / 2, { an: tl.an, s: 1 });
    const place = b => { let a = 46; for (const g of secs) { a += g.len * smooth((t - g.t) / 1.6); if (b < a) return g.place; } return secs.length ? secs[secs.length - 1].place : show.sections[0].place; };
    for (const [p, b, k] of list) { const wv = Math.sin(b * 0.045 - t * 5) * Math.min(6, p.r * 0.3) * (riding ? 0.35 : 1), nx = -Math.sin(p.an) * wv, ny = Math.cos(p.an) * wv, q = C.body[place(b)], zi = z(p.r), T = q[zi][k % 3], s = (p.r * 2) / (T.h * 0.8), fl = Math.cos(p.an) < 0; if (k % 9 === 4 && p.r > 6) { const F = q.fin[zi]; spr(F, p.x + nx, p.y + ny, F.w / 2, F.h * 0.9, { an: p.an + 0.25 * Math.sin(t * 5 + b * 0.05), sx: s, sy: fl ? -s : s }); } spr(T, p.x + nx, p.y + ny, T.w / 2, T.h / 2, { an: p.an, sx: s, sy: fl ? -s : s }); }
    const h = refrainAt(R, t, 0), zi = z(h.r), open = loudAt(t) > 0.72 && riding, src = (open ? C.R.headOpen : C.R.head)[zi], T = (open ? C.headOpen : C.head)[zi], fl = Math.cos(h.an) < 0, nk = src.neckX ?? T.w * 0.2, ny = src.neckY ?? T.h / 2, s = clamp((h.r * 2.5) / (T.h * 0.62), 0.6, 1.5); spr(T, h.x, h.y, nk, ny, { an: h.an, sx: s, sy: fl ? -s : s }); gl.wob = 0;
  }
  /** The path just run lifts off the ground and is reeled in to become new body. */
  function peel(t) {
    for (const s of show.sections) { const a = s.D ? s.dep : s.t1 - 1.2, e = t - a; if (e < -0.2 || e > 2) continue; const col = c3(s.colours.light), R = show.refrain, tail = refrainAt0(R, t, refrainLength(R, t) - 4), pts = []; const n = 64, T0 = Math.max(s.t0, a - 5.5); for (let i = 0; i <= n; i++) { const q = i / n, o = actor(show, s.lead, lerp(T0, a, q)), k = smooth((e - (1 - q) * 0.55) / 1.1); pts.push([lerp(o.x, tail.x, k), lerp(o.y - 6 - 50 * Math.sin(k * Math.PI), tail.y, k)]); } ribbon(pts, k => 2.5 + 4 * smooth((e + 0.2) * 3) * (1 - k * 0.3), col, clamp((2 - e) * 2) * clamp((e + 0.2) * 5) * 0.95); }
  }
  let recent = [], lastPos = null;

  function performer(who, p, slot, o = {}) {
    const A = actors[slot], c = A.p; c.g.clearRect(0, 0, CS, CS); const d = p.dir; ACT[who].draw(c, p); gl.tex(c, { into: A.t }); gl.kind = o.ghost ? 1 : 2; spr(A.t, p.x, p.y + (o.dip || 0), 56, 84, { flip: d < 0, col: o.ghost, a: o.a ?? 1 }); gl.kind = 0;
  }
  function burst(e, t, S) {
    const a = t - e.t; if (a < 0 || a > 0.9) return; const col = c3(ACT[e.who].colours.main), dust = c3(S.P.light), k = e.k === 'stomp' || e.tag === 'unison' ? 1.5 : e.k === 'grit' ? 0.4 : 0.8;
    if (e.k === 'grit') { if (a < 0.4) for (let i = 0; i < 2; i++) { const h = hash((e.t * 997) | 0, i); flat(px1.spark, e.x - a * 160 * (0.5 + h), e.y + a * a * 500 - a * 90 * h, 4, 4, { s: 0.7 * (1 - a / 0.4), col: i ? col : [1, 0.95, 0.7] }); } return; }
    if (e.on !== 'air') for (let i = 0; i < 6 * k; i++) { const h = hash((e.t * 991) | 0, i), g = i % 2 ? 1 : -1, v = (26 + 70 * h) * k * (0.5 + e.s); if (a < 0.5) flat(px1.puff, e.x + g * v * (1 - Math.exp(-a * 6)) * 0.45, e.y - 2 - 14 * h * a * k, 5, 5, { s: (0.35 + 0.6 * h) * k * (1 - a / 0.5), col: dust, a: 0.85 }); }
    if (e.s > 0.45 && a < 0.42) for (let i = 0; i < 5 * k; i++) { const h = hash((e.t * 983) | 0, i, 3), an = -Math.PI * (0.12 + 0.76 * h), v = 90 + 130 * hash(i, 4) * k; flat(px1.spark, e.x + Math.cos(an) * v * a, e.y - 4 + Math.sin(an) * v * a + 260 * a * a, 4, 4, { s: 0.9 * (1 - a / 0.42), col: i % 2 ? col : [1, 1, 0.92] }); }
    if ((e.k === 'stomp' || e.tag === 'unison' || e.k === 'arrive') && a < 0.45) { const r = 0.4 + a * 5 * k; flat(px1.ring, e.x, e.y, 32, 32, { sx: r, sy: r * 0.26, col, a: 1 - a / 0.45 }); glow(e.x, e.y - 6, 70 * k, col, 0.6 * (1 - a / 0.45)); }
  }
  function weather(w, S, t, a) {
    if (!w || !w.kind) return; const n = Math.round(150 * (w.density ?? 0.5) * a), c = c3(w.colour || S.P.light), K = { rain: [520, 60, 1, 9], snow: [26, 14, 2, 2], ember: [-46, 22, 2, 2], petal: [30, 40, 3, 2], bubble: [-24, 6, 2, 2], dust: [4, 12, 1, 1], spark: [-20, 30, 1, 2], leaf: [36, 50, 3, 2] }[w.kind] || [20, 10, 2, 2];
    for (let i = 0; i < n; i++) { const d = 0.5 + 0.9 * hash(i, 1), s = S0 * d * lerp(1, cam.z, 0.6), Wd = W + 60 * S0, Hd = H + 40 * S0, x = mod(hash(i, 2) * Wd + ((K[1] + (w.wind || 0) * 30) * t + Math.sin(t * 1.3 + i) * 9 - cam.x * d) * s, Wd) - 30 * S0, y = mod(hash(i, 3) * Hd + (K[0] * t * (0.7 + 0.6 * hash(i, 4)) - (cam.y - REST) * d) * s, Hd) - 20 * S0; gl.quad(gl.white, x, y, x + K[2] * s, y, x, y + K[3] * s, x + K[2] * s, y + K[3] * s, 0, 0, 1, 1, c[0], c[1], c[2], 0.35 + 0.5 * hash(i, 6)); }
  }

  function rideView(s, t, L, k) {
    const S = setOf(s.place, stageOf(s)), pl = show.places[s.place], keep = cam; gl.flush(); if (k < 1) { gl.dis = k; gl.slant = t < s.t0 + 1 ? 1 : -1; }
    drawRide({ gl, W, H, S0, show, common, recent, sprites: px1, light: c3(S.P.light), actCol: w => c3(ACT[w].colours.light), poses: L.pos, setOf: p => setOf(p, placeState(p, s.t0).stage), road: p => (common.road[p] ??= gl.tex(roadTile(show.places[p].colours), { mip: true })),
      backdrop(x, hy) { cam = { x: pl.x + pl.W / 2 + x, y: -44 - (hy / H - 0.4) * 200, z: 1, r: 0 }; u = S0; backdrop(s.place, stageOf(s), t); cam = keep; u = cam.z * S0; },
      performer(p, X, Y, g, bank) { const A = actors[CAST.indexOf(p.who)], c = A.p; c.g.clearRect(0, 0, CS, CS); ACT[p.who].draw(c, p); gl.tex(c, { into: A.t }); gl.kind = 2; const f = p.dir < 0, cb = Math.cos(bank), sb = Math.sin(bank), q = (x, y) => [X + (x * cb - y * sb) * g, Y + (x * sb + y * cb) * g]; gl.quad(A.t, ...q(-56, -84), ...q(56, -84), ...q(-56, 28), ...q(56, 28), f ? 1 : 0, 0, f ? 0 : 1, 1); gl.kind = 0; } }, s, t);
    gl.flush(); gl.dis = 0; gl.slant = 0;
  }
  function render(t, o = {}) {
    if (!show) return; const t0 = performance.now(); t = clamp(t, 0, show.dur - 1e-3); gl.resize(Math.round(W), Math.round(H)); cam = cameraAt(show.cam, t); S0 = H / VH; u = cam.z * S0; ox = W / 2; oy = H / 2; cr = Math.cos(cam.r); sr = Math.sin(cam.r);
    const si = locate(show.sections, t, 't0'), s = show.sections[si], n = show.sections[si + 1], riding = !!(s.D && t > s.dep), v = riding ? clamp((t - s.dep) / s.D) : 0, S = setOf(s.place, stageOf(s)), vw = (W / u) * 0.56 + 60, L = { l: cam.x - vw, r: cam.x + vw, pos: [], near: [], sec: s };
    recent = []; { const E = show.events; for (let i = locate(E, t); i >= 0 && E[i] && t - E[i].t < 1.7; i--) if (E[i].t <= t) recent.push(E[i]); } L.near = recent.filter(e => t - e.t < 0.7 && e.k !== 'grit');
    for (const w of CAST) L.pos.push({ ...pose(show, w, t), who: w }); lastPos = L.pos.find(p => p.who === s.lead);
    const rim = c3(v > 0.5 && n ? setOf(n.place, stageOf(n)).P.rim : S.P.rim); gl.begin(Math.max(1, Math.round(S0)), rim, t); gl.setFog(c3(S.P.sky[Math.min(3, S.P.sky.length - 1)]));
    const behind = s.ride ? smooth((t - s.t0) / 0.7) * smooth((s.dep + 0.45 - t) / 0.7) : 0;
    backdrop(s.place, stageOf(s), t); folk(s.place, stageOf(s), t, false);
    if (riding && v > 0.18) { const N = setOf(n.place, stageOf(n)); if (v < 0.86) { gl.flush(); gl.dis = smooth((v - 0.18) / 0.68); gl.slant = n.place === s.place ? 0 : show.places[n.place].x > show.places[s.place].x ? 1 : -1; } backdrop(n.place, stageOf(n), t); gl.dis = 0; }
    if (behind < 1) {
    if (!riding) refrain(t, false, L);
    for (const pl of show.places) island(pl, t, L);
    folk(s.place, stageOf(s), t, true); if (riding) folk(n.place, stageOf(n), t, true);
    peel(t); if (riding) refrain(t, true, L);
    // notes waiting on somebody's path, then flying off to the Refrain
    for (const p of show.picks) { if (p.sec !== s.i || p.x < L.l || p.x > L.r) continue; const e = t - p.t, col = c3(ACT[p.w].colours.light); if (e < 0) { if (e < -3) continue; spr(px1.note, p.x, p.y + 2 * Math.sin(t * 3 + p.x), 6, 8, { col, a: clamp((e + 3) * 2) }); } else if (e < 0.7) { const h = far(refrainAt0(show.refrain, t, 0), nearness(t)), k = smooth(e / 0.7); flat(px1.spark, lerp(p.x, h.x, k * k), lerp(p.y, h.y, k), 4, 4, { s: 1.6 * (1 - k * 0.6), col: [1, 0.96, 0.75] }); if (e < 0.2) glow(p.x, p.y, 40, col, 1 - e * 5); } }
    // echoes: who they were last time, on the same beat, in the same place
    if (s.visit > 0 && !riding && !s.ride && !show.sections.find(z => z.place === s.place && z.visit === s.visit - 1).ride) { const q = show.sections.filter(z => z.place === s.place && z.visit === s.visit - 1)[0], X = show.X[Math.min(show.X.length - 1, Math.round(t * 60))]; let a = Math.ceil(q.t0 * 60) + 1, b = Math.floor(q.dep * 60) - 1; if (X < show.X[b] - 1) { while (b - a > 1) { const m = (a + b) >> 1; if (show.X[m] < X) a = m; else b = m; } const te = lerp(a / 60, b / 60, clamp((X - show.X[a]) / Math.max(0.01, show.X[b] - show.X[a]))); const col = c3(s.colours.light), in1 = clamp((t - s.t0) * 1.5) * clamp((s.dep - t) * 2); q.order.slice(0, 2).forEach((w, i) => { const p = pose(show, w, te), l = L.pos.find(z => z.who === s.lead), near = Math.hypot(p.x - l.x, p.y - l.y); p.t = te; p.look = { x: 0, y: 0 }; p.mood = 0.4; p.tint = null; performer(w, p, 3 + i, { ghost: col, a: 0.42 * in1 * clamp((near - 10) / 46) }); }); } }
    for (const w of [...s.order].reverse()) { const p = L.pos.find(z => z.who === w); const pl = show.places[p.s.place ?? s.place]; if (!riding && pl) { const g = groundY(pl, p.x, t), hgt = clamp((g - p.y) / 150); flat(px1.shade, p.x, (p.air ? g : p.y) + 1, 24, 4, { sx: (BODY[w].w / 34) * (1 - hgt * 0.6), sy: 1 - hgt * 0.5, col: c3(S.P.shadow), a: 0.5 * (1 - hgt * 0.7) }); }
      if (p.s.k === 'swing') { const h = p.s, gx = p.x - Math.sin(-p.rope) * 0 , top = [h.hx, h.hy], g = BODY[w].h + 10, dx = top[0] - p.x, dy = top[1] - p.y, l = Math.hypot(dx, dy) || 1, end = [p.x + (dx / l) * g, p.y + (dy / l) * g]; ribbon([top, end], 4, c3(S.P.ink)); ribbon([top, end], 2, [0.96, 0.82, 0.58]); }
      if (p.move === 'dash' || p.move === 'spin' || p.move === 'glide' || p.s.k === 'swing' || p.s.fromTag === 'thrown') { const pts = []; for (let i = 0; i < 12; i++) { const q = actor(show, w, Math.max(s.t0, t - i * 0.016)); pts.push([q.x, q.y - BODY[w].h * 0.45]); } ribbon(pts, k => BODY[w].w * 0.45 * (1 - k), c3(ACT[w].colours.main), 0.42); }
    }
    }
    for (const w of [...s.order].reverse()) { const p = L.pos.find(z => z.who === w); const l = L.pos.find(z => z.who !== w && (z.who === s.lead || w === s.lead)) || L.pos[0]; const lx = (l.x - p.x) * p.dir, ly = l.y - p.y - 10, m = Math.hypot(lx, ly) || 1; p.look = { x: lx / m, y: ly / m }; p.t = t; p.mood = clamp(s.energy * 0.6 + loudAt(t) * 0.5); p.tint = null; if (behind < 1) performer(w, p, CAST.indexOf(w), { dip: p.dip }); }
    if (behind > 0) rideView(s, t, L, behind);
    if (behind < 1) for (const e of recent) burst(e, t, S);
    // foreground
    if (!behind) for (const [i, pl] of show.places.entries()) if (pl.x < L.r && pl.x + pl.W > L.l) { const st = placeState(i, t), Q = setOf(i, st.stage); for (const q of deco[i].props) { const p = Q.props[q.k]; if (!p || p.layer !== 'front') continue; const d = 1.35, X = W / 2 + (q.x - cam.x) * d * u, k = u * 1.2; if (X < -200 * k || X > W + 200 * k) continue; const w = p.t.w * k, h = p.t.h * k, Y = H + 16 * k - h * 0.42 + (cam.y - REST) * -0.5 * k, c = c3(Q.P.ink); gl.kind = 1; gl.quad(p.t, X - w / 2, Y, X + w / 2, Y, X - w / 2, Y + h, X + w / 2, Y + h, 0, 0, 1, 1, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1); gl.kind = 0; } }
    if (behind < 0.5) weather(S.weather, S, t, 1 - v); if (riding) weather(setOf(n.place, stageOf(n)).weather, setOf(n.place, stageOf(n)), t, v);
    // silence drains colour; the return gives it back at once
    let sat = 1, flash = 0; for (const q of show.silences) if (t > q.t0 && t < q.t1 + 0.12 && q.t1 < show.dur - 0.1) sat = Math.min(sat, t < q.t1 ? 1 - 0.92 * smooth((t - q.t0) / 0.2) : lerp(0.08, 1, (t - q.t1) / 0.12)); for (const h of show.hits) { const e = t - h.t; if (e >= 0 && e < 0.22) flash = Math.max(flash, 0.34 * (1 - e / 0.22) * clamp(h.v * 2)); } const ce = t - show.climax.t; if (ce >= 0 && ce < 0.3) flash = Math.max(flash, 0.42 * (1 - ce / 0.3));
    if (show.ending.type === 'fade' && !n) sat = Math.min(sat, lerp(1, 0.5, smooth((t - (show.dur - 6)) / 6)));
    const m = o.map ? smooth(o.map) : 0; if (m > 0) drawMap(m, t);
    gl.end({ sat: m > 0.5 ? 1 : sat, flash, lens: riding ? 0.35 * Math.sin(Math.PI * v) : 0, dark: 0.26, flashC: c3(S.P.light), tone: c3(S.P.sky[2]), fx: 0.5, fy: 0.5 });
    stats.frame = performance.now() - t0; stats.draws = gl.draws; stats.textures = gl.live.size;
  }

  /* ================= the whole song as one picture ================= */
  function posterData() { const s = show, th = {}; for (const w of CAST) { th[w] = Array.from({ length: 1200 }, (_, i) => { const t = (i / 1199) * s.dur, p = actor(s, w, Math.min(t, s.dur - 0.01)), pl = s.places[s.sections[locate(s.sections, t, 't0')].place]; return clamp((terrainY(pl, p.x) - p.y) / 210); }); } const nC = 160, ch = Array.from({ length: nC }, (_, i) => Array.from(s.sections[locate(s.sections, (i / nC) * s.dur, 't0')].chroma)); return { title: curTitle, dur: s.dur, loud: s.loud, chroma: ch, hits: s.events.filter(e => e.k === 'stomp' || e.tag === 'unison' || e.k === 'arrive').map(e => ({ t: e.t, s: e.s })), sections: s.sections.map(q => ({ t0: q.t0, t1: q.t1, place: q.place, visit: q.visit, colours: q.colours })), threads: th, seed: s.seed }; }
  function posterCanvas(w, h, lift = 0) { const c = document.createElement('canvas'); c.width = w; c.height = h; paintPoster(c.getContext('2d'), w, h, { ...posterData(), lift }); return c; }
  function mapReady() { const w = Math.round(W / 3) * 3, h = Math.round(H / 3) * 3; if (!map || map.w !== w || map.h !== h) { if (map) gl.free(map.t); map = { w, h, t: gl.tex(posterCanvas(w, h, 84 * D * Math.max(1, Math.min(1.5, H / D / 900)))), data: posterData() }; } return map; }
  function drawMap(m, t) { const q = mapReady(); gl.flush(); gl.dis = m < 1 ? m : 0; gl.slant = 0; gl.quad(q.t, 0, 0, W, 0, 0, H, W, H, 0, 0, 1, 1); gl.dis = 0; if (m > 0.9) { const p = posterPoint(t, W, H, q.data), r = 12 * S0; gl.kind = 1; gl.quad(px1.ring, p.x - r, p.y - r, p.x + r, p.y - r, p.x - r, p.y + r, p.x + r, p.y + r, 0, 0, 1, 1, 1, 1, 0.9, 1); gl.kind = 0; } }

  return {
    load, render, stats, resize(w, h, dpr = 1) { let k = Math.min(dpr, 2); const cap = 2160 / (h * k); if (cap < 1) k *= cap; D = k; W = Math.max(64, Math.round(w * k)); H = Math.max(64, Math.round(h * k)); },
    poster: (w, h) => posterCanvas(w, h), mapPick(x, y) { if (!show) return null; const q = mapReady(); return posterTime(x * D, y * D, W, H, q.data); }, dispose() { ctl?.abort(); for (const S of sets.values()) freeSet(S); sets.clear(); show = null; }, get show() { return show; },
  };
}
