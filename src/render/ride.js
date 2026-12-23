// The forward view: the Refrain's back becomes a road, and the places it is made of drift past on either side.
import { clamp, lerp, smooth, hash, mod } from '../core/math.js';
import { px, mix, rgb, bayer } from '../art/px.js';

const Z0 = 250, ZF = 2300, TILE = 128, HALF = 120;
const curve = s => 210 * Math.sin(s * 0.00105) + 110 * Math.sin(s * 0.0023 + 1), hill = s => 60 * Math.sin(s * 0.0014 + 2) + 26 * Math.sin(s * 0.0031);

/** One stretch of the creature's back from above: overlapping scales, a brass spine, lit from the right. */
export function roadTile(c) {
  const p = px(HALF * 2, TILE), ink = mix(c.dark, '#130f2b', 0.7), tone = [mix(c.dark, '#1a1446', 0.35), c.dark, mix(c.dark, c.main, 0.6), c.main, mix(c.main, c.light, 0.45), c.light, mix(c.light, '#ffffff', 0.4)];
  p.rect(0, 0, 240, TILE, tone[2]); const RH = 16, CW = 24;
  for (let r = -1; r <= TILE / RH; r++) for (let i = -1; i < 11; i++) { // far rows first, each overlapping the one ahead
    const x0 = i * CW + (r & 1 ? CW / 2 : 0), y0 = r * RH; for (let y = 0; y < RH + 8; y++) for (let x = 0; x < CW; x++) { const u = (x - CW / 2 + 0.5) / (CW / 2), v = y / (RH + 8), X = x0 + x, Y = y0 + y; if (X < 0 || X > 239 || Y < 0 || Y >= TILE) continue; const edge = Math.sqrt(Math.max(0, 1 - u * u)) * 10 + RH - 3; if (y > edge) continue; const n = (X - 120) / 120, round = 0.62 - (n - 0.32) ** 2 * 0.62 + u * 0.16 + (0.5 - v) * 0.1, q = clamp(Math.floor((round + (bayer(X, Y) - 0.5) * 0.12) * 7), 0, 6); p.dot(X, Y, y > edge - 1.6 ? ink : y > edge - 3 ? tone[Math.min(6, q + 1)] : tone[q]); }
    if ((i * 7 + r * 3) % 5 === 0) p.disc(x0 + 12, y0 + 11, 2, c.accent);
  }
  for (let y = 0; y < TILE; y += 32) { p.poly([[120, y + 2], [131, y + 14], [120, y + 30], [109, y + 14]], ink).poly([[120, y + 4], [129, y + 14], [120, y + 27], [111, y + 14]], '#dd9433').poly([[120, y + 4], [129, y + 14], [120, y + 14]], '#fff6c4').poly([[111, y + 14], [120, y + 14], [120, y + 27]], '#6e2c2c'); }
  for (const x of [0, 233]) { p.rect(x, 0, 7, TILE, ink).rect(x + 1, 0, 5, TILE, tone[x ? 5 : 1]); for (let y = 4; y < TILE; y += 16) p.rect(x + 1, y, 5, 5, c.accent).rect(x + 1, y, 5, 1, '#fff6d8'); }
  return p;
}

/** k = everything the stage lends for a frame. */
export function drawRide(k, s, t) {
  const { gl, W, H, S0, show, setOf, common: C, road, performer, poses, sprites, actCol, backdrop } = k, R = s.ride, at = T => (T - s.t0) * R.speed, me = at(t), F = 375 * S0, eye = me + Z0;
  const slope = (curve(eye + 200) - curve(eye - 200)) / 400, lean = -(curve(eye + 700) - 2 * curve(eye) + curve(eye - 700)) * 0.00012, drop = (hill(eye + 200) - hill(eye - 200)) / 400, hy = H * 0.4 + drop * 150 * S0;
  const bank = clamp(lean, -0.12, 0.12), cb = Math.cos(bank), sb = Math.sin(bank), P = (x, y, z) => { const f = F / z, ax = (curve(me + z) - curve(eye) - slope * (z - Z0) * 0.75 + x) * f, ay = hy - H * 0.55 + (92 - y - (hill(me + z) - hill(eye) - drop * (z - Z0) * 0.85)) * f; return [W / 2 + ax * cb - ay * sb, H * 0.55 + ax * sb + ay * cb, f]; };
  backdrop(curve(eye) * 1.5 + me * 0.05, hy);
  const fogAt = z => clamp((z - 500) / 2100) * 0.8;
  const board = (T, x, y, z, ax, ay, sc = 1, flip = false) => { if (!T) return; const [X, Y, f] = P(x, y, z), g = f * sc, l = X - (flip ? T.w - ax : ax) * g, u = Y - ay * g; if (l > W || l + T.w * g < 0 || u > H) return; const a = flip ? 1 : 0; gl.quad(T, l, u, l + T.w * g, u, l, u + T.h * g, l + T.w * g, u + T.h * g, a, 0, 1 - a, 1); };
  // Sort everything that stands beside the road by distance.
  const things = [];
  for (const m of R.marks) { const z = at(m.t) + Z0 - me; if (z > 95 && z < 3400) things.push({ z, f() { const S = setOf(m.place), x = m.side * (400 + 40 * hash(m.t * 9 | 0, 2)), c = S.chunks[0]; gl.wob = fogAt(z); const y0 = -70 + 14 * Math.sin(t * 0.8 + m.t); if (c) { const h0 = show.places[m.place].h[60]; board(c.t, x - 128, y0 + h0 * 0, z, 128, 160 + h0, 1); board(c.t, x + 128, y0, z, 128, 160 + h0, 1, true); } board(S.landmark, x + 60 * m.side, y0 - 4, z, 180, 320); gl.wob = 0; } }); }
  for (let i = Math.floor((me + 80) / 230); i < (me + 2600) / 230; i++) { const z = i * 230 - me, sd = i & 1 ? 1 : -1, pl = R.past[mod(i, R.past.length)], S = setOf(pl), q = S.props[Math.floor(hash(i, pl) * S.props.length)]; if (z < 95 || !q) continue; things.push({ z, f() { gl.wob = fogAt(z); const x = sd * (215 + 150 * hash(i, 8)), pf = Object.values(S.platforms)[0], y = -34 - 50 * hash(i, 9); if (pf) board(pf, x, y, z, pf.w / 2, 16); board(q.t, x, y - 1, z, q.ax, q.ay); gl.wob = 0; } }); }
  for (const b of R.beats) { const z = at(b) + Z0 - me; if (z > 95 && z < ZF) things.push({ z, f() { gl.wob = fogAt(z) * 0.7; const pl = R.past[mod(Math.floor((me + z) / TILE), R.past.length)], T = C.body[pl].fin[3]; for (const sd of [-1, 1]) board(T, sd * 119, -2, z, T.w / 2, T.h * 0.92, 1.5, sd < 0); gl.wob = 0; } }); }
  for (const n of show.picks) if (n.sec === s.i) { const z = at(n.t) + Z0 - me; if (z > Z0 - 4 && z < 1500) things.push({ z, f() { const T = sprites.note; board(T, n.lane * 72, n.up + 26, z, 6, 14, 1.3); } }); }
  for (const p of poses) things.push({ z: Z0 - 24 + 24 * s.order.indexOf(p.who), f() { const z = this.z, [X, Y, f] = P(p.lane * 72, 0, z), g = f, w = 20 * g * (1 - clamp(p.up / 160) * 0.5); gl.kind = 1; gl.quad(sprites.shade, X - w, Y - 4 * g, X + w, Y - 4 * g, X - w, Y + 4 * g, X + w, Y + 4 * g, 0, 0, 1, 1, 0.07, 0.04, 0.15, 0.55); gl.kind = 0; performer(p, X, Y - p.up * f, g, bank); } });
  // The road itself, far to near, in slices; anything beside it is drawn when its distance is reached.
  things.sort((a, b) => b.z - a.z); let q = 0; while (q < things.length && things[q].z > ZF) things[q++].f();
  { const T = C.head[3], z = ZF, src = C.R.head[3]; gl.wob = 0.45; board(T, 0, 40, z, src.neckX ?? T.w * 0.3, T.h / 2, 3.6, curve(me + z + 300) < curve(me + z)); gl.wob = 0; }
  const cut = []; for (let z = ZF; z > 92; ) { cut.push(z); const step = Math.max(7, z * 0.045), edge = Math.floor((me + z - 0.01) / TILE) * TILE - me; z = Math.max(z - step, edge < z - 0.5 ? edge : -1e9); }
  for (let i = 0; i + 1 < cut.length; i++) { const a = cut[i], b = cut[i + 1]; while (q < things.length && things[q].z > a && things[q].z > Z0 + 30) things[q++].f(); const id = Math.floor((me + (a + b) / 2) / TILE), T = road(R.past[mod(id, R.past.length)]), va = 1 - (me + a - id * TILE) / TILE, vb = 1 - (me + b - id * TILE) / TILE, l0 = P(-HALF, 0, a), r0 = P(HALF, 0, a), l1 = P(-HALF, 0, b), r1 = P(HALF, 0, b); gl.wob = fogAt(a) * 0.8; gl.quad(T, l0[0], l0[1], r0[0], r0[1], l1[0], l1[1] + 1, r1[0], r1[1] + 1, 0, clamp(va, 0.004, 0.996), 1, clamp(vb, 0.004, 0.996)); gl.wob = 0; }
  while (q < things.length) things[q++].f();
  // landings spark on the scales; wind shows how fast this is
  for (const e of k.recent) { const a = t - e.t; if (a > 0.45 || e.place !== s.place) continue; const [X, Y, f] = P(e.lane * 72, 0, Z0), col = actCol(e.who); gl.kind = 1; const r = (12 + a * 190) * f; gl.quad(sprites.ring, X - r, Y - r * 0.3, X + r, Y - r * 0.3, X - r, Y + r * 0.3, X + r, Y + r * 0.3, 0, 0, 1, 1, ...col, (1 - a / 0.45) * 0.9); for (let i = 0; i < 9; i++) { const h = hash(e.t * 991 | 0, i), an = -Math.PI * h, v = (70 + 120 * hash(i, 4)) * a, z = 4.5 * f * (1 - a / 0.45), sx = X + Math.cos(an) * v * f, sy = Y + (Math.sin(an) * v + 260 * a * a) * f; gl.quad(sprites.spark, sx - z, sy - z, sx + z, sy - z, sx - z, sy + z, sx + z, sy + z, 0, 0, 1, 1, ...(i % 2 ? col : [1, 1, 0.9]), 1); } gl.kind = 0; }
  const wc = k.light; for (let i = 0; i < 26; i++) { const an = hash(i, 1) * Math.PI * 2, ph = mod(hash(i, 2) + t * (0.7 + hash(i, 3)), 1), r0 = (0.45 + ph * ph * 0.7) * W * 0.62, r1 = r0 + (10 + 70 * ph) * S0, cx = W / 2, cy = hy, x0 = cx + Math.cos(an) * r0, y0 = cy + Math.sin(an) * r0 * 0.7, x1 = cx + Math.cos(an) * r1, y1 = cy + Math.sin(an) * r1 * 0.7, h = S0 * 0.7; gl.quad(gl.white, x0, y0 - h, x1, y1 - h, x0, y0 + h, x1, y1 + h, 0, 0, 1, 1, ...wc, 0.35 * ph * (0.4 + s.energy)); }
}
