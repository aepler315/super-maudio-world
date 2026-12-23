// Closed-form motion. A performer is a list of segments; position at any time is a pure function of them.
import { clamp, lerp, smooth, locate, TAU } from '../core/math.js';

export const BODY = {
  pip: { h: 30, w: 22, g: 1500, air: 0.74 },
  moss: { h: 40, w: 38, g: 1750, air: 0.6 },
  wren: { h: 52, w: 16, g: 900, air: 1.02 },
};
export const CAST = ['pip', 'moss', 'wren'];

export function terrainY(pl, x) { const q = clamp((x - pl.x) / 4, 0, pl.h.length - 1.001), i = q | 0; return lerp(pl.h[i], pl.h[i + 1], q - i); }
export function railY(r, x) { const q = clamp((x - r.x0) / r.dx, 0, r.y.length - 1.001), i = q | 0; return lerp(r.y[i], r.y[i + 1], q - i); }
/** Walkable surface including a toppled tower lying across its chasm. */
export function groundY(pl, x, t) { const y = terrainY(pl, x), w = pl.tower; return w && t > w.hit && x > w.x0 && x < w.x1 ? Math.min(y, w.y) : y; }

export function segX(s, t) {
  const d = s.t1 - s.t0, u = clamp((t - s.t0) / d), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * s.x0 + (u3 - 2 * u2 + u) * d * s.m0 + (-2 * u3 + 3 * u2) * s.x1 + (u3 - u2) * d * s.m1;
}
const glideShape = u => (u < 0.24 ? 1 - (1 - u / 0.24) ** 2 : 1 - ((u - 0.24) / 0.76) ** 1.7);

/** Position within one segment. show is needed for moves attached to something else. */
export function at(s, t, show) {
  const d = Math.max(1e-4, s.t1 - s.t0), a = clamp(t - s.t0, 0, d), u = a / d;
  let x = 0, y = 0, rope = 0, air = false, lane = 0, up = 0;
  switch (s.k) {
    case 'hop':
      x = segX(s, t);
      if (a < s.r) y = s.on ? groundY(show.places[s.place], x, t) : s.y0;
      else {
        const q = a - s.r, T = d - s.r, w = q / T; air = true;
        y = s.sy + (s.y1 - s.sy) * w - 0.5 * s.g * q * (T - q);
        if (s.dive) y -= s.dive * 4 * w * (1 - w); // hang, then drop hard
      }
      break;
    case 'glide': x = segX(s, t); y = lerp(s.y0, s.y1, smooth(u)) - s.lift * glideShape(u); air = true; break;
    case 'swing': { const th = -s.th * Math.cos(Math.PI * u); x = s.hx + s.L * Math.sin(th); y = s.hy + s.L * Math.cos(th) + (s.y1 - s.y0) * u; rope = th; air = true; break; }
    case 'grind': x = segX(s, t); y = railY(s.rail, x); break;
    case 'ride': {
      const p = refrainAt(show.refrain, t, s.back); x = p.x; y = p.y - p.r * 0.86; break;
    }
    case 'surf': { // on the Refrain's back, seen from behind: lane across, height above
      const p = refrainAt(show.refrain, t, s.back), q = clamp((a - s.r) / (d - s.r)); air = a > s.r; lane = lerp(s.l0, s.l1, air ? q : 0); up = s.up * 4 * q * (1 - q); x = p.x; y = p.y - p.r * 0.86 - up; break;
    }
    case 'mount': { const p = refrainAt(show.refrain, s.t1, s.back); x = lerp(s.x0, p.x, u); y = lerp(s.y0, p.y - p.r * 0.86, u) - s.lift * 4 * u * (1 - u); air = true; break; }
    case 'drop': { const p = refrainAt(show.refrain, s.t0, s.back); x = lerp(p.x, s.x1, 1 - (1 - u) ** 1.5); y = lerp(p.y - p.r * 0.86, s.y1, u * u) - s.lift * 4 * u * (1 - u); air = true; break; }
    default: x = lerp(s.x0, s.x1, smooth(u)); y = s.on ? groundY(show.places[s.place], x, t) : lerp(s.y0, s.y1, u);
  }
  return { x, y, a, u, d, rope, air, s, lane, up };
}
export { glideShape };

/** The Refrain: a body dragged along a precomputed head path. `back` = distance behind the head in px. */
export function refrainAt(R, t, back = 0) {
  const n = R.x.length, q = clamp(t * R.hz, 0, n - 1.001), i = q | 0, L = lerp(R.len[i], R.len[i + 1], q - i) - back;
  const r = refrainRadius(R, t, back);
  if (L <= 0) { const an = Math.atan2(R.y[1] - R.y[0], R.x[1] - R.x[0]); return { x: R.x[0] + L * Math.cos(an), y: R.y[0] + L * Math.sin(an), an, r }; }
  let a = 0, b = i + 1; while (b - a > 1) { const m = (a + b) >> 1; if (R.len[m] <= L) a = m; else b = m; }
  const f = (L - R.len[a]) / Math.max(1e-6, R.len[a + 1] - R.len[a]), x0 = R.x[a], y0 = R.y[a], x1 = R.x[a + 1], y1 = R.y[a + 1];
  return { x: lerp(x0, x1, f), y: lerp(y0, y1, f), an: Math.atan2(y1 - y0, x1 - x0), r };
}
export function refrainLength(R, t) { let L = 46; for (const g of R.grow) { if (t <= g.t) break; L += g.len * smooth((t - g.t) / 1.6); } return L; }
export function refrainRadius(R, t, back) {
  const L = refrainLength(R, t), w = clamp(back / L), base = 5 + 25 * Math.sqrt(clamp(L / R.full));
  return base * (0.72 + 0.4 * Math.sin(Math.min(1, w * 1.25) * Math.PI * 0.62)) * (1 - w * w * 0.82);
}

export function actor(show, who, t) { const S = show.cast[who], i = locate(S, t, 't0'), o = at(S[i], t, show); o.i = i; return o; }

/** Full animation state for a performer, or for an echo of one (pass its own segment list time). */
export function pose(show, who, t) {
  const S = show.cast[who], o = actor(show, who, t), s = o.s, a0 = Math.max(s.t0, t - 0.012), a1 = Math.min(s.t1, t + 0.012), p = at(s, a0, show), q = at(s, a1, show), dt = Math.max(1e-3, a1 - a0);
  const vx = (q.x - p.x) / dt, vy = (q.y - p.y) / dt, nx = S[o.i + 1], pv = S[o.i - 1];
  let move = s.anim || 'idle', a = o.a, u = o.u, rot = 0, running = false;
  if (s.k === 'surf') { const T = o.d - s.r; if (a < s.r) { move = 'grind'; u = a / s.r; } else { a -= s.r; u = a / T; if (move === 'spin') rot = TAU * smooth((u - 0.08) / 0.84); if (move === 'jump' && u > 0.56) move = 'fall'; } }
  if (s.k === 'hop') {
    const T = o.d - s.r;
    if (a < s.r) { running = true; move = Math.abs(vx) < 18 ? 'idle' : 'run'; u = a / s.r; }
    else { a -= s.r; u = a / T; if (move === 'jump' && u > 0.56) move = 'fall'; if (move === 'spin') rot = TAU * smooth((u - 0.08) / 0.84); if (move === 'stomp' && u < 0.4) move = 'jump'; }
  } else if (s.k === 'drop') { move = u < 0.25 ? 'jump' : who === 'wren' ? 'glide' : who === 'moss' ? 'stomp' : 'spin'; if (move === 'spin') rot = TAU * 2 * smooth((u - 0.25) / 0.75); }
  const impact = pv && pv.k !== 'ride' && s.k !== 'glide' ? (s.power || 0) * Math.exp(-o.a * 11) : 0;
  // A short beat of acting on the contact itself.
  if (running && s.fromTag === 'throw' && a < 0.3) { move = 'throw'; u = a / 0.3; }
  return {
    x: o.x, y: o.y, vx: Math.abs(vx), vy, move, u, a, lane: o.lane, up: o.up, left: Math.max(0, running ? s.r - a : s.t1 - t), rope: o.rope, rot, air: o.air,
    dir: s.k === 'surf' ? (s.l1 < s.l0 ? -1 : 1) : vx < -30 ? -1 : 1, stride: o.x, power: s.power || 0, land: impact, prev: pv ? pv.end || 'fall' : 'idle', next: running ? s.anim || 'jump' : nx ? nx.start || 'land' : 'idle', s, i: o.i,
  };
}
