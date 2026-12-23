// PIP: vermilion teardrop with two ears as long as its body. Impatient, brilliant, hates waiting.
// 1. key poses and moves -> 2. blend, anticipation, inertia -> 3. typed-array raster (one putImageData, no readback).
// Root space: feet centre (0,0), x right, y down. Angles: 0 = up, positive = clockwise (forward).
import { clamp, lerp, smooth, mod, hash } from '../core/math.js';
const PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max;

/* ---------------------------------------------------------------- 1. poses */
// x,y hip | ta torso angle, tl length, tw width | ha head angle, hx,hy head offset, fl facing of the face (-1..1)
// nx,ny,na near foot; fx,fy,fa far foot; kn knee side | ax,ay near hand, bx,by far hand (from the shoulder); en elbow side
// ea,ec near ear angle and curl; ga,gc far ear; el,ew ear length and width; ef flutter; sp far ear slides to the tail (spin)
// op eye open, br brow, sm smile, mo mouth, lx,ly pupils, lk how much s.look matters | rot, pv pivot height | gr rope grip
const STAND = {
  x: 0, y: -9.5, ta: .05, tl: 1, tw: 1, ha: 0, hx: 0, hy: 0, fl: 1, nx: -2.6, ny: 0, na: 0, fx: 2.6, fy: 0, fa: 0, kn: 1,
  ax: -3, ay: 7, bx: 4, by: 6.5, en: -1, ea: -.5, ec: -.5, ga: .15, gc: .35, el: 1, ew: 1, ef: 0, sp: 0,
  op: 1, br: .15, sm: .3, mo: 0, lx: .2, ly: 0, lk: .8, rot: 0, pv: 0, gr: 0,
};
const KEYS = Object.keys(STAND), NK = KEYS.length;
const P = (o, base = STAND) => Object.assign({}, base, o);
const mixP = (a, b, u) => { if (u <= 0) return P({}, a); if (u >= 1) return P({}, b); const r = {}; for (let i = 0; i < NK; i++) { const k = KEYS[i]; r[k] = a[k] + (b[k] - a[k]) * u; } return r; };
const NEG = ['x', 'ta', 'ha', 'hx', 'nx', 'fx', 'ax', 'bx', 'ea', 'ec', 'ga', 'gc', 'rot', 'lx', 'kn', 'en', 'fl'];
const flip = p => { const r = P({}, p); for (const k of NEG) r[k] = -r[k]; return r; };
const outQ = u => { u = 1 - clamp(u); return 1 - u * u * u; }, inQ = u => { u = clamp(u); return u * u; };
const back = u => { u = clamp(u) - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; };
/** Key-pose timeline: [time, pose, ease INTO it]. */
function seq(u, k) {
  if (u <= k[0][0]) return P({}, k[0][1]);
  for (let i = 1; i < k.length; i++) if (u <= k[i][0]) return mixP(k[i - 1][1], k[i][1], (k[i][2] || smooth)((u - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  return P({}, k[k.length - 1][1]);
}

const COIL = P({ x: -1.5, y: -5.2, ta: .75, tl: .82, tw: 1.18, ha: -.1, hx: 1, hy: 1, nx: -4, fx: 4, ax: -8, ay: 1, bx: -5, by: 4, ea: -1.95, ec: -.5, ga: -1.6, gc: -.5, el: .92, op: .7, br: 1, lx: .8, lk: .4 });
const SQUASH = P({ y: -4.2, ta: .3, tl: .62, tw: 1.42, hy: 2.2, nx: -6, fx: 6, ax: -9, ay: 2, bx: 9, by: 2, ea: -1.9, ec: .5, ga: 1.7, gc: -.5, el: .9, op: .3, br: .6, sm: 0, lk: 0 });
const RISE = P({ x: 1, y: -14, ta: .3, tl: 1.2, tw: .88, ha: -.25, nx: -6, ny: -1, na: 1.1, fx: 6, fy: -9, fa: .3, ax: -9, ay: 4, bx: 10, by: -11, ea: -2.35, ec: -.45, ga: -2.05, gc: -.6, el: 1.05, br: .5, sm: .8, mo: .3, lx: .5, ly: -.7, lk: .4, pv: -15 });
const APEX = P({ y: -12.5, ta: .12, nx: -6.5, ny: -4, na: .7, fx: 6, fy: -6, fa: .1, ax: -10, ay: 0, bx: 11, by: -1, ea: -1.35, ec: .6, ga: .9, gc: -.5, sm: .6, op: 1.1, lx: .4, ly: .1, pv: -14 });
const DROP = P({ y: -12, ta: .22, tl: .98, ha: .15, nx: -8, ny: -4, na: .5, fx: 7, fy: -2, fa: -.2, ax: -11, ay: -4, bx: 12, by: -4, en: 1, ea: -.4, ec: .12, ga: .32, gc: -.1, el: 1.08, ew: .9, ef: .1, op: 1.2, br: -.3, sm: 0, mo: .4, lx: .4, ly: 1, lk: .3, pv: -14 });
const REACH = P({ y: -11.5, ta: .15, tl: 1.12, tw: .93, nx: -3, ny: -.5, na: .25, fx: 4, fa: -.1, ax: -11, ay: -2, bx: 12, by: -2, en: 1, ea: -.22, ec: .1, ga: .3, gc: -.1, el: 1.12, ew: .85, br: .4, ly: .9, lk: 0, pv: -14 });
const BALL = P({ x: -2, y: -12, ta: 1.15, tl: .5, tw: 1.3, ha: .7, hx: -1.5, hy: 3, nx: 3, ny: -5, na: .6, fx: 4.5, fy: -8, fa: .4, ax: 4, ay: 5, bx: 5, by: 2, ea: -.7, ec: .5, ga: -.7 + PI, gc: .5, el: .98, ew: 1.1, sp: 1, op: .5, br: 1, sm: .7, lk: 0, pv: -15 });
const BURST = P({ y: -11.5, ta: .1, tl: 1.12, nx: -6, ny: -3, na: .5, fx: 6, fy: -4, ax: -11, ay: -4, bx: 12, by: -4, en: 1, ea: -1.4, ec: -.4, ga: 1.3, gc: .4, br: .6, sm: 1, mo: .6, pv: -12.5 });
const DART = P({ x: -3, y: -8.5, ta: 1.32, tl: 1.45, tw: .8, ha: -.32, hx: 1.5, hy: -.5, nx: -13.5, ny: -4, na: 1.3, fx: -11, fy: -7, fa: 1.2, ax: -10, ay: 2.5, bx: -8, by: -2, en: 1, ea: -1.62, ec: .03, ga: -1.3, gc: -.12, el: 1.25, ew: .72, ef: .05, op: .6, br: 1, sm: .5, lx: 1, lk: 0, pv: -8 });
const BRAKE = P({ x: -3.5, y: -7, ta: -.45, tw: 1.1, ha: .3, hx: 1, nx: 1.5, na: -.25, fx: 8, fa: -.35, ax: -11, ay: -3, bx: 11, by: -2, en: 1, ea: -.9, ec: .8, ga: -.6, gc: .9, br: .6, sm: .7 });
const NAIL = P({ y: -10.8, ta: 0, tl: 1.3, tw: .8, ha: .15, hy: -.5, nx: -1.6, na: .15, fx: 1.9, fa: .15, ax: -9, ay: -11, bx: 10, by: -11, en: 1, ea: -.1, ec: 0, ga: .12, gc: 0, el: 1.26, ew: .74, ef: .06, op: .7, br: 1, sm: -.2, mo: .7, ly: 1, lk: 0, pv: -14 });
const TUCK = P({ y: -17, ta: .75, tl: .62, tw: 1.3, hy: 2.4, nx: 1, ny: -12, fx: 6, fy: -13, ax: -10, ay: -7, bx: 10, by: -8, en: 1, ea: -1.2, ec: 1, ga: 1, gc: -.9, op: .7, br: 1, ly: 1, lk: 0, pv: -14 });
const PANCAKE = P({ y: -3.6, tl: .5, tw: 1.55, hy: 2.6, nx: -7, fx: 7, ea: -1.75, ga: 1.75, op: .2 }, SQUASH), PANCAKE2 = P({ ea: -1.5, ec: .8, ga: 1.5, gc: -.8 }, PANCAKE);
const ROCKET = P({ y: -13, ta: .04, tl: 1.42, tw: .76, nx: -1.6, na: 1.3, fx: 1.6, fy: -.6, fa: 1.3, ax: -7, ay: -13, bx: 8, by: -14, en: 1, ea: -2.7, ec: -.2, ga: 2.7, gc: .2, el: 1.1, ew: .8, op: 1.2, sm: 1, mo: .8, ly: -1, lk: 0, pv: -14 });
const STAR = P({ y: -13, tl: 1.08, nx: -9, ny: -4, na: .5, fx: 9, fy: -4.5, fa: -.5, ax: -11, ay: -6, bx: 12, by: -6, en: 1, ea: -.95, ec: -.7, ga: .95, gc: .7, el: 1.08, ew: 1.1, op: .45, br: -.5, sm: 1, mo: 1, lk: 0, pv: -14 });
const WIND = P({ x: -4, y: -7.5, ta: -.62, tl: 1.05, tw: 1.08, ha: .4, nx: -6, fx: 6.5, fy: -4.5, fa: -.5, ax: -11, ay: -6, bx: -5, by: -15, en: 1, ea: .15, ec: .8, ga: .5, gc: .7, op: .7, br: 1, lx: .9, lk: .3 });
const HURL = P({ x: 3, y: -8, ta: .55, tl: 1.2, tw: .92, ha: -.2, nx: -7.5, ny: -2, na: .9, fx: 8, ax: 15, ay: -4, bx: 14, by: -8, en: 1, ea: -1.45, ec: -.35, ga: -1.15, gc: -.35, el: 1.08, br: 1, op: 1.1, mo: .9, sm: .6, lx: 1, lk: .3 });
const BOWED = P({ x: -4, y: -9.4, ta: 1.36, tl: 1.12, tw: .95, ha: .3, hy: 1, nx: -5.5, fx: 5, fa: -.4, ax: -9, ay: -10, bx: -1, by: 7, en: 1, ea: 2.15, ec: -.35, ga: 1.85, gc: -.2, op: .1, br: 0, sm: .9, lk: 0 });

const CYC = 46, ST = .36;               // run: px per full cycle, stance share
function foot(ph) {                      // [x, y, angle]; the planted foot travels exactly with the ground
  ph = mod(ph, 1); const reach = CYC * ST / 2;
  if (ph < ST) { const v = ph / ST, r = max(0, v - .62) / .38, s = max(0, .18 - v) / .18; return [reach - ph * CYC, -2.6 * r * r, r * .9 - s * .4]; }
  const v = (ph - ST) / (1 - ST);
  return [lerp(-reach, reach, smooth(v)) - sin(v * PI) * 1.5, -2.6 * (1 - v) * (1 - v) - sin(min(1, v * 1.08) * PI) * 7.2, v < .15 ? lerp(.9, 1.45, v / .15) : lerp(1.45, -.4, smooth((v - .15) / .8))];
}
function run(c) {
  const p = mod(c.stride / CYC, 1), n = foot(p), f = foot(p + .5), b = cos(TAU * (2 * p - .2)), sw = cos(TAU * p), v = clamp((c.vx - 40) / 160), big = .75 + .25 * c.power;
  return P({
    x: -.5, y: -9.8 + 1.9 * b, ta: .2 + .2 * v - .05 * b, tl: 1 - .07 * b, tw: 1 + .07 * b, ha: -.12 + .05 * b, hx: .5, nx: n[0], ny: n[1], na: n[2], fx: f[0], fy: f[1], fa: f[2],
    ax: -1 - 9.5 * sw * big, ay: 5 - 2 * abs(sw) - (sw < 0 ? -3.5 * sw : 0), bx: 1.5 + 9.5 * sw * big, by: 5 - 2 * abs(sw) - (sw > 0 ? 3.5 * sw : 0),
    ea: -1.05 - .4 * v + .16 * b, ec: -.35 - .35 * b, ga: -.72 - .4 * v + .16 * b, gc: -.3 - .35 * b, ef: .05, br: .6, sm: .35 + .5 * c.mood, mo: .35 * c.mood, lx: .7, lk: .5,
  });
}
const lookAt = (p, c, w = 1) => { p.lx = lerp(p.lx, c.lookx, .8 * w); p.ly = lerp(p.ly, c.looky, .8 * w); p.ha += c.looky * .22 * w; if (c.lookx < -.1) p.fl *= 1 + smooth((w - .4) * 3) * clamp((c.lookx + .1) * 3.2, -1.9, 0); };

const MOVES = {
  run,
  idle(c) {                              // waiting is torture: foot tap, weight shift, a hard look back at whoever is late
    const w = smooth(sin(c.t * 1.7) * 1.5 + .5), T = mod(c.t * 2.9, 1), tap = T < .55 ? sin(T / .55 * PI) : 0, q = mod(c.t, 5.2), turned = smooth((q - 3.1) / .14) * (1 - smooth((q - 4.2) / .14)), br = sin(c.t * 3.4), fk = mod(c.t * .73, 1);
    const p = P({ x: lerp(-1.3, .4, w), y: -9.3 + br * .3 - tap * .25, ta: -.1 + .05 * w, tl: 1 + br * .025, ha: .06 - tap * .05, nx: -3, fx: 5.5, fy: -.7 * tap, fa: -.95 * tap, ax: 3.6, ay: 2.2, bx: 5, by: 4, ea: -.62 - .1 * w + tap * .05, ec: -.75 + br * .1, ga: .1 + .1 * tap, gc: .5 - .15 * br, op: .78, br: .8, sm: -.35 + .7 * c.mood, lx: .5 });
    p.fl = lerp(1, -.85, turned); p.lx = lerp(p.lx, -.6, turned); p.lk *= 1 - turned; p.ea += turned * .5; p.ga += turned * .5; if (fk < .1) p.ga += sin(fk * 20 * PI) * .4; return p;
  },
  look(c) {                              // hand to the brow, both ears aimed like antennae
    const e = back(c.a / min(.26, c.D * .5)), s = sin(c.t * 2.1), up = c.looky;
    return mixP(COIL, P({ x: 1.5, y: -9.6, ta: .34, tl: 1.1, tw: .94, hx: 1.6, ha: -.05 + up * .35, nx: -5, na: .55, ny: -1, fx: 4, ax: -8.5, ay: 2, bx: 14, by: -10.5, ea: .62 + s * .05 + up * .3, ec: .55, ga: 1.02 + up * .3, gc: .4 + s * .08, el: 1.04, op: 1.25, br: -.2, sm: .1, lx: 1, ly: up }), .35 + .65 * e);
  },
  jump(c) {
    const k = outQ(c.a / min(.12, c.D * .35)), top = smooth((c.vy + 150) / 170), s = 1 + .1 * c.power * (1 - top); let p = mixP(RISE, APEX, top); p.tl *= lerp(1.12, 1, k) * s; p.y += (1 - k) * 1.5; p.el *= s;
    return c.vy > 20 ? mixP(p, MOVES.fall(c), smooth((c.vy - 20) / 200)) : p;
  },
  fall(c) {                              // ears are the parachute; arms windmill; then legs reach for the ground
    const d = smooth((c.vy - 20) / 260), w = c.t * 21, p = mixP(APEX, DROP, d); p.ay += sin(w) * 2.6 * d; p.ax += cos(w) * 1.3 * d; p.by += sin(w + 2) * 2.6 * d; p.nx += sin(w * .7) * 1.2 * d; p.fx -= sin(w * .7) * 1.2 * d;
    return GROUND[c.next] ? mixP(p, REACH, smooth(1 - c.left / .16) * .85) : p;
  },
  land(c) {                              // contact, squash, overshoot, settle; ears arrive last
    const T = min(1, .36 / c.D), w = c.power * .3, S = P({ tl: .62 - .1 * w, tw: 1.42 + .2 * w }, SQUASH);
    return seq(c.u, [[0, P({ y: -9, tl: 1.05, nx: -4, fx: 5, ax: -9, ay: -2, bx: 9, by: -3, en: 1, ea: -.4, ga: .5, op: .8 })], [.16 * T, S, outQ], [.3 * T, S], [.58 * T, P({ y: -10.6, ta: -.03, tl: 1.13, tw: .92, nx: -4.5, fx: 4.5, ax: -7, ay: 4, bx: 7, by: 3, ea: -.75, ec: -.7, ga: .7, gc: .7, sm: .8, br: .4 })], [T, P({ nx: -3.5, fx: 3.5, ax: -4, ay: 6, bx: 5, by: 6, sm: .6, br: .5, lx: .6 })]]);
  },
  glide(c) {                             // the ears are the wing
    const f = sin(c.t * 7.5), o = outQ(c.a / .22), v = clamp(c.vy / 200, -.5, .6);
    return P({ x: -1.5, y: -13.5 + f * .8, ta: .62 - v * .3, tl: 1.12, tw: .9, ha: -.35, nx: -13, ny: -7 + f * .8, na: 1.1, fx: -10.5, fy: -4.5 + f * 1.2, fa: 1.2, kn: -1, ax: -6, ay: 6, bx: 1, by: 8, ea: -1.62 + f * .17 + v * .4, ec: .5 - f * .55, ga: 1.42 - f * .17 - v * .4, gc: -.35 + f * .5, el: 1.08 * lerp(.8, 1, o), ew: 1.32, op: .85, sm: .8, lx: .7, ly: .2, pv: -14 });
  },
  swing(c) {                             // one long bow: legs pump through the arc, chest leads at the bottom
    const r = c.rope, k = clamp((c.vx * cos(r) - c.vy * sin(r)) / 200, -1, 1);
    return P({ x: -.5 + 2 * k, y: -18.5, ta: -.16 * k, tl: 1.28, tw: .85, ha: .1 + .2 * k + r * .45, hx: 3.6, hy: 3.5, nx: 7 * k - 3.5, ny: -8 - 2 * abs(k), na: .9 - .9 * k, fx: 9 * k + 2, fy: -9 - 5 * abs(k), fa: .4 - .8 * k, ea: -2.5 + .7 * abs(k) + r, ec: -.15, ga: -2.2 + .8 * abs(k) + r, gc: -.2, ef: .05, br: .4, sm: 1, mo: .5, lx: .8, ly: .3, lk: .4, rot: -r, gr: 1 });
  },
  hang(c) {                              // dead weight, bored: ears and legs plumb, one lazy scissor kick
    const s = sin(c.t * 2.6), s2 = sin(c.t * 2.6 - .8);
    return P({ x: s * .5, y: -17.5, ta: -.05 * s, tl: 1.3, tw: .84, ha: .12, hx: 2.4, hy: 4.5, nx: -2.4 - s2 * 2, ny: -5.8, na: .75, fx: 2 + s2 * 2, fy: -6.3, fa: .75, ea: -2.95 + s2 * .08, ec: .2 + s2 * .15, ga: 2.65 + s2 * .08, gc: .3, el: .96, op: .7, br: .2, sm: -.1, lx: .3, ly: -.6, rot: -c.rope, gr: 1 });
  },
  grind(c) {                             // sideways surf, low, one arm spearing forward, ears as banners
    const j = sin(c.t * 34) * .35, w = sin(c.t * 5.5), e = back(c.a / min(.2, c.D * .4));
    return P({ x: -1.5 + w * .5, y: lerp(-4.6, -6.6, e) + j * .5, ta: -.42 + w * .1, tl: 1.02, tw: 1.08, ha: .32, hx: 1.5, nx: -9, fx: 8.5, ax: -12, ay: -4 - w * 1.5, bx: 14, by: -.5 + w, en: 1, ea: -1.5 + w * .08, ec: .22, ga: -1.08 + w * .08, gc: -.12, ef: .15, el: 1.05, op: .85, br: .9, sm: 1, mo: .3 + .5 * c.power, lx: .9, lk: .3 });
  },
  slide(c) {                             // baseball slide, popping up early if a run follows
    const e = outQ(c.a / min(.12, c.D * .4)), w = sin(c.t * 30) * .25, gu = c.next === 'run' ? smooth(1 - c.left / .12) : 0;
    return mixP(COIL, P({ x: -3.5, y: -4.3 + w * .4, ta: -.95, tl: 1.02, ha: .6, hx: 1.5, hy: .5, nx: 4.5, ny: -.3, na: .2, fx: 10.5, fy: -2.4, fa: -.75, ax: -6, ay: 6, bx: 12, by: -4, en: 1, ea: -1.2, ec: .3, ga: -.72, gc: .3, ef: .13, op: .8, br: .8, sm: .8, lx: .9, lk: .2 }), max(.25, e) * (1 - .75 * gu));
  },
  stomp(c) {                             // tuck, hang, then a nail driven straight down
    const T = min(.3, .13 / c.D);
    return seq(c.u, [[0, P({ y: -15, ta: .5, tl: .72, tw: 1.2, ny: -10, fy: -11, ea: -1.5, ec: .8, op: 1 }, TUCK)], [T, TUCK], [T + .12, P({ y: -10.6, tl: 1.26, el: 1.22 }, NAIL), inQ], [1, NAIL]]);
  },
  spin(c) {                              // coil, buzzsaw (whole turns only), snap open
    const n = max(1, Math.round(c.D / .24)), q = mixP(BALL, BURST, smooth(1 - c.left / min(.12, c.D * .3)) * .9); q.rot = n * TAU * (.55 * c.u + .45 * smooth(c.u)); return q;
  },
  dash(c) {                              // a dart: almost no height, everything trails; heels in for the stop
    const T = min(.25, .06 / c.D), p = seq(c.u, [[0, P({ tl: 1.6, x: -1, el: 1.3 }, DART)], [T, DART, outQ], [1, P({ y: -8, ta: 1.2, tl: 1.2, tw: .9, nx: -11, fx: -8, fy: -5, el: 1.1 }, DART)]]); p.ny += sin(c.t * 40) * .5;
    return LEAP[c.next] ? p : mixP(p, BRAKE, smooth(1 - c.left / min(.12, c.D * .35)));
  },
  bounce(c) {                            // pancake, rocket, star, gather
    const T = min(1, .55 / c.D); return seq(c.u, [[0, P({ y: -9 }, DROP)], [.1 * T, PANCAKE, outQ], [.17 * T, PANCAKE2], [.34 * T, ROCKET, outQ], [.62 * T, STAR, outQ], [T, APEX]]);
  },
  ride(c) {                              // hands behind the head, hips loose: far too comfortable
    const s = sin(c.t * 3.1), s2 = sin(c.t * 3.1 - .7);
    return P({ x: -.6 + s * .9, y: -8.6 + s2 * .4, ta: -.4 + s * .06, ha: .2 - s * .05, hx: -.4, nx: -5.2, fx: 7.5, ax: -8.5, ay: -7, bx: -3, by: -8, en: 1, ea: -1.2 + s2 * .1, ec: -1 + s2 * .2, ga: -.75 + s2 * .1, gc: -1.1 + s2 * .2, ef: .06, op: .55, br: .2, sm: .9, lx: .6, lk: .5 });
  },
  carry(c) {                             // overhead, elbows locked, ears pressed flat by the load
    const s = sin(c.t * 9) * .3, p = P({ y: -8.2 + s * .3, ta: .06, tl: .92, tw: 1.14, ha: -.05, hy: 1.6, nx: -4.6, fx: 4.6, ax: -6.6, ay: -14, bx: 7, by: -14.5, en: 1, ea: -1.75 + s * .1, ec: -1, ga: 1.75, gc: 1, el: .95, op: .6, br: .8, sm: -.6, mo: .2, ly: -.5, lk: .3 }), m = smooth((c.vx - 15) / 30);
    if (m > 0) { const r = run(c); for (const k of ['nx', 'ny', 'na', 'fx', 'fy', 'fa']) p[k] = lerp(p[k], r[k], m); p.y = lerp(p.y, r.y + .8, m); p.ta = lerp(p.ta, .16, m); p.ga -= .35 * m; } return p;
  },
  carried(c) {                           // reclining on a partner as if it had been booked
    const s = sin(c.t * 2.8);
    return P({ x: 3, y: -5, ta: -1.05, tl: 1.12, ha: .3, hx: -.5, hy: -1, nx: 12.5, ny: -5.5 + s * .3, na: -1, fx: 11, fy: -2.5, fa: -1.2, ax: -7, ay: -5, bx: 5, by: 2, en: 1, ea: -1.5 + s * .06, ec: -1.2 + s * .1, ga: -1.05 + s * .06, gc: -1.2, op: .45, sm: 1, lx: .5, pv: -6 });
  },
  throw(c) {                             // windup, release at 38%, follow-through off the front foot
    return seq(c.u, [[0, P({ y: -8, ax: -7, ay: -12, bx: 6, by: -12, en: 1 })], [.24, WIND], [.32, WIND], [.38, HURL, inQ], [.48, P({ x: 4 }, HURL)], [.66, P({ x: 4, y: -6.4, ta: 1, tl: 1.05, tw: 1, ax: 3, ay: 8, bx: 5, by: 8, nx: -7, ny: -4, na: 1.2, ea: -.5, ec: 1.3, ga: -.1, gc: 1.3, mo: .5, op: 1 }, HURL), outQ], [1, P({ y: -9.6, ta: -.08, nx: -3.5, fx: 3.5, ax: -6.5, ay: 3.5, bx: 2, by: 5, ea: -.7, ec: -.7, sm: .9, br: .5, lx: .8 })]]);
  },
  thrown(c) {                            // both fists first, body an arrow along the velocity
    const an = clamp(Math.atan2(max(60, c.vx), -c.vy), .35, 2.3), w = sin(c.t * 26), s = outQ(c.a / .1), tuck = c.next === 'land' || c.next === 'catch' ? smooth(1 - c.left / .16) * .55 : 0;
    return mixP(P({ y: -13.5, ta: 0, tl: lerp(1.5, 1.22, s), tw: .84, ha: -1.15, hx: 1, nx: -1.5, ny: -2 + w * .4, na: 1.6, fx: 2, fy: -3.4 - w * .4, fa: 1.6, ax: -5, ay: 7, bx: 3, by: -19, en: 1, ea: -2.45 + w * .04, ec: -.3, ga: -2.0, gc: -.4, el: 1.1, ew: .85, ef: .08, op: 1.2, br: .1, sm: 1, mo: .9, lx: .9, lk: .2, rot: an, pv: -14 }), APEX, tuck);
  },
  catch(c) {                             // arms wide, take it, sink, present
    const w = sin(c.t * 24) * (1 - smooth(c.u * 2.5)), T = min(1, .6 / c.D), O = P({ x: 1, y: -9.5, ta: .12, tl: 1.1, nx: -6, fx: 6, ax: 12, ay: 0 + w, bx: 13, by: -8 + w, en: -1, ea: -.75, ec: .2, ga: .8, gc: -.2, op: 1.3, br: -.6, mo: .7, lx: .9, ly: -.9 });
    return seq(c.u, [[0, P({ x: -1, y: -8.6, ta: -.1, tl: 1, ax: 9, bx: 11, mo: .5 }, O)], [.24 * T, O], [.42 * T, P({ x: -3.5, y: -4.6, ta: -.42, tl: .78, tw: 1.3, hy: 1, nx: -8, fx: 6.5, fa: -.35, ax: 9, ay: .5, bx: 9, by: -3, ea: .3, ec: 1, ga: .8, gc: .9, op: .2, br: .8, sm: 0 }), outQ], [T, P({ x: -1, y: -8.8, ta: -.16, nx: -5, fx: 4.5, ax: 8, ay: 1, bx: 9, by: -2, ea: -.7, ec: -.5, ga: .5, gc: .5, sm: .9, br: .3 })]]);
  },
  cling(c) {                             // wall at x = +9; coiled spring, already looking for the next thing
    const e = back(c.a / min(.18, c.D * .5)), s = sin(c.t * 17) * .3, p = P({ x: lerp(1.5, -1.5, e), y: -9.5 + s * .3, ta: -.12, tl: .95, tw: 1.08, hx: -1.5, fl: lerp(1, -1, smooth((c.a - .04) / .09)), nx: 7, ny: -2.5, na: -1.5, fx: 7, fy: -11, fa: -1.5, ax: -8, ay: 4, bx: 8, by: -7, en: 1, ea: -1.05, ec: -.8, ga: -.5, gc: -.7, br: .8, sm: .6, lx: -.8, ly: -.2, lk: 0, pv: -10 });
    return mixP(p, P({ x: 2.2, y: -8, ta: -.35, tl: .8, tw: 1.22, ax: -4, ay: 6, bx: 6, by: 1, ea: .5, ec: .5, ga: .9, gc: .4, br: 1, op: .7 }, p), smooth(1 - c.left / min(.13, c.D * .4)));
  },
  cheer(c) {                             // two-foot hops, whole body a Y
    const T = mod(c.a * 2.6 + .12, 1), air = T > .3 ? sin((T - .3) / .7 * PI) : 0, sq = T < .3 ? sin(T / .3 * PI) : 0, h = 7 * air * (.7 + .3 * c.mood), k = mod(c.a * 2.6 + .12, 2) < 1 ? 1 : -1, fl = sin(c.t * 24) * air;
    return P({ y: -9.8 - h + sq * 4, ta: .1 * k * air, tl: 1 + .16 * air - .25 * sq, tw: 1 - .1 * air + .25 * sq, ha: -.1, hy: sq, nx: -3.5 - air, ny: -h * 1.1, na: .5 * air, fx: 3.5 + 2.5 * air, fy: -h * 1.35, fa: -.35 * air, ax: -10.5 + 4 * sq, ay: -9.5 + 12 * sq + fl, bx: 12.5 - 4 * sq, by: -9.5 + 12 * sq - fl, en: 1, ea: -.62 - .5 * sq, ec: lerp(-.5, .35, air), ga: .62 + .5 * sq, gc: lerp(.5, -.35, air), op: .4, br: -.5, sm: 1, mo: 1, lk: .3, pv: -14 });
  },
  sit(c) {                               // propped on both arms, one foot conducting
    const s = sin(c.t * 5.4), q = sin(c.t * 1.5);
    return P({ x: -3.5, y: lerp(-7, -4.6, smooth(c.a / min(.25, c.D * .5))), ta: -.36 + q * .03, ha: .22, hx: .5, nx: 4.5, fx: 10.5, fy: -1.4, fa: -.9 + s * .35, ax: -7, ay: 9, bx: -2, by: 9.5, en: 1, ea: -1.35 + q * .06, ec: -.95, ga: -.25 + q * .06, gc: -.95, op: .75, br: .1, sm: .5, lx: .4 });
  },
  bow(c) {                               // sweep, hold it one beat too long, pop up for the applause
    return seq(c.u, [[0, STAND], [.16, P({ y: -10.2, ta: -.25, tl: 1.12, ha: -.1, ax: -11, ay: -5, bx: 12, by: -5, en: 1, ea: -.8, ga: .5, sm: .8, op: .9 })], [.36, BOWED], [.72, P({ ta: 1.45, ax: -10, ay: -9 }, BOWED)], [.86, P({ y: -10.5, ta: -.12, tl: 1.16, tw: .92, nx: -4, fx: 4, ax: -11, ay: -7, bx: 12, by: -7, en: 1, ga: .5, gc: .5, op: 1.1, sm: 1, mo: .9 })], [1, P({ nx: -4, fx: 4, ax: -11, ay: -1, bx: 12, by: -2, en: 1, ea: -.75, ec: -.6, ga: .7, gc: .6, op: .5, br: -.4, sm: 1, mo: .6 })]]);
  },
};
const GROUND = { idle: 1, run: 1, land: 1, grind: 1, slide: 1, ride: 1, carry: 1, look: 1, sit: 1, cheer: 1, bow: 1, catch: 1, throw: 1 };
const LEAP = { jump: 1, dash: 1, spin: 1, stomp: .8, bounce: .8, glide: .7, swing: .8, hang: .7, cling: .8, thrown: .6, slide: .6, grind: .7 };

/* ------------------------------------------------ 2. anticipation, blends, inertia */
function posed(move, c) {
  let p = (MOVES[move] || MOVES.idle)(c); const n = c.next, w = n && n !== move ? smooth(1 - c.left / min(.12, c.D * .45)) : 0;
  if (w > 0 && move !== 'spin') {
    if (GROUND[move]) { if (LEAP[n] && move !== 'cheer') { const q = P({ rot: p.rot }, COIL); if (move === 'run' || move === 'carry') for (const k of ['nx', 'ny', 'na', 'fx', 'fy', 'fa']) q[k] = p[k]; p = mixP(p, q, w * .85 * LEAP[n]); } }
    else if (n === 'cling') p = mixP(p, P({ bx: 10, by: -4, fx: 7, fy: -8, fa: -1, ta: -.1, lx: 1, op: 1.1 }, p), w * .8);
    else if (n === 'swing' || n === 'hang') p = mixP(p, P({ ax: 2, ay: -11, bx: 4, by: -12, en: 1, ly: -1, op: 1.1 }, p), w * .9);
  }
  if (c.land > 0 && GROUND[move] && move !== 'land') { const l = c.land; p.y = min(-3.6, p.y + 4 * l); p.tl *= 1 - .3 * l; p.tw *= 1 + .3 * l; p.hy += l; }
  return p;
}
const NOM = { fall: 300, jump: 0, stomp: 420, bounce: -60, glide: 60, thrown: 40 }, QUICK = { fall: 1, stomp: 1, dash: 1, bounce: 1, land: 1, thrown: 1 };
const GRAV = 700, BALLISTIC = { jump: 1, fall: 1 }; // the past had a different vy: ears lag through the apex too
/** Final pose at (now - d) seconds. d > 0 is how ears and satchel see the past. */
function at(s, d = 0) {
  const a = s.a - d, D = max(.02, s.a + s.left), vx = s.vx || 0, look = s.look;
  const c = { a: max(0, a), u: clamp(a / D), left: D - max(0, a), D, next: s.next, vx, vy: (s.vy || 0) - (BALLISTIC[s.move] ? GRAV * d : 0), stride: (s.stride || 0) - vx * d, t: s.t - d, power: s.power || 0, land: s.land || 0, rope: s.rope || 0, mood: s.mood || 0, lookx: look ? look.x : 1, looky: look ? look.y : 0 };
  let q = posed(s.move, c); if (q.lk) lookAt(q, c, q.lk);
  const B = min(QUICK[s.move] ? .08 : .11, D * .6);
  if (a < B && s.prev && s.prev !== s.move) {
    const e = { ...c, a: .5 + min(0, a), u: clamp(1 + 2 * min(0, a)), left: max(0, -a), D: .5, next: s.move, vy: (NOM[s.prev] ?? 0) + (BALLISTIC[s.prev] ? GRAV * min(0, a) : 0), land: 0 };
    let o = posed(s.prev, e); if (o.lk) lookAt(o, c, o.lk); if (s.prevFlip ?? (s.prev === 'cling' && vx > 0)) o = flip(o); if (s.prev === 'spin') o.rot -= 2 * TAU;
    const r = q.rot, w = a <= 0 ? 0 : outQ(a / B) * .6 + smooth(a / B) * .4; q = mixP(o, q, w); if (s.move === 'spin') q.rot = r + o.rot * (1 - w);
  }
  const floor = -4.9 * q.tw - .4 + abs(q.rot) * 9 + max(0, -q.pv) * .3; if (q.y > floor) q.y = floor; q.rot += s.rot || 0; return q;
}
function turn(q, o) { if (!q.rot) return o; const c = cos(q.rot), s = sin(q.rot), x = o[0], y = o[1] - q.pv; o[0] = x * c - y * s; o[1] = q.pv + x * s + y * c; return o; }
function skull(q) { const L = 8 * q.tl, k = q.ta * .5 + q.ha * .3; return turn(q, [q.x + sin(q.ta) * L + sin(k) * 5.6 + q.hx, q.y - cos(q.ta) * L - cos(k) * 5.6 + q.hy]); }

/* ---------------------------------------------------------------- 3. raster */
const W = 112, OX = 56, OY = 84, buf = new Uint8Array(W * W), LX = .58, LY = -.81;
let x0 = W, x1 = 0, y0 = W, y1 = 0;
const COL = ['#000000', '#1c1030', '#741c40', '#b42a38', '#e8452c', '#ff7038', '#ffb066', '#c78a80', '#f4d2a2', '#fff3d2', '#2c2050', '#4a3a80', '#7a68b4', '#0e4a5c', '#18908c', '#74e0c0', '#120c26', '#2e2a5e', '#fff8e0', '#ffc65c', '#8c2440', '#c8323c', '#561436', '#e88a68', '#a84a50', '#c9a694', '#a698dc'];
const INK = 1, V = [2, 3, 4, 5, 6], CR = [7, 8, 9], TL = [13, 14, 15], VIS = 16, VI2 = 17, EYE = 18, EY2 = 19, FV = [22, 20, 21], INN = 23, INF = 24, FTIP = 25, BODY = [3, 4, 5], SOCK = [10, 11, 12], FSOCK = [1, 10, 11], HAND = [11, 12, 26], FHAND = [10, 11, 12];
const PAL = Uint32Array.from(COL, (h, i) => { const n = parseInt(h.slice(1), 16); return i ? ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0 : 0; });
const grow = (l, t, r, b) => { if (l < x0) x0 = l; if (r > x1) x1 = r; if (t < y0) y0 = t; if (b > y1) y1 = b; };
const lo = v => max(1, Math.floor(v)), hi = v => min(W - 2, Math.ceil(v));
/** Tapered capsule with three tone form light. e = seam colour painted only over existing pixels. */
function cap(ax, ay, ra, bx, by, rb, c, e = 0) {
  const m = max(ra, rb) + 1, l = lo(min(ax, bx) - m), r = hi(max(ax, bx) + m), t = lo(min(ay, by) - m), b = hi(max(ay, by) + m), dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy || 1; grow(l, t, r, b);
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) {
    let u = ((x - ax) * dx + (y - ay) * dy) / q; u = u < 0 ? 0 : u > 1 ? 1 : u; const ex = x - ax - dx * u, ey = y - ay - dy * u, R = ra + (rb - ra) * u, d = Math.sqrt(ex * ex + ey * ey) - R, i = y * W + x;
    if (d <= .12) { const n = (ex * LX + ey * LY) / (R + .5); buf[i] = n > .42 ? c[2] : n < -.36 ? c[0] : c[1]; } else if (e && d <= 1.02 && buf[i]) buf[i] = e;
  }
}
function torso(ax, ay, ra, bx, by, rb) { // teardrop with a cream belly on the facing side
  const m = max(ra, rb) + 1, l = lo(min(ax, bx) - m), r = hi(max(ax, bx) + m), t = lo(min(ay, by) - m), b = hi(max(ay, by) + m), dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy || 1, L = Math.sqrt(q), rx = -dy / L, ry = dx / L; grow(l, t, r, b);
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) {
    const u = clamp(((x - ax) * dx + (y - ay) * dy) / q), ex = x - ax - dx * u, ey = y - ay - dy * u, R = ra + (rb - ra) * smooth(u), d = Math.sqrt(ex * ex + ey * ey) - R, i = y * W + x;
    if (d <= .1) { const n = (ex * LX + ey * LY) / R, v = (ex * rx + ey * ry) / R; buf[i] = v > .12 && u < .93 ? (n < -.2 ? CR[0] : n > .35 ? CR[2] : CR[1]) : n < -.62 ? V[0] : n < -.15 ? V[1] : n > .55 ? V[3] : V[2]; } else if (d <= 1 && buf[i]) buf[i] = V[0];
  }
}
const EN = 6, ex_ = new Float32Array(EN + 1), ey_ = new Float32Array(EN + 1), EW = [1.7, 2.7, 3.7, 4.3, 4.1, 2.7, .5], own = new Uint8Array(W * W);
function ear(px, py, ang, len, wid, far) { // paddle-shaped sail: narrow root, broad past the middle, pale tip
  ex_[0] = px; ey_[0] = py; const st = len / EN; let l = px, r = px, t = py, b = py;
  for (let i = 0; i < EN; i++) { const X = ex_[i + 1] = ex_[i] + sin(ang[i]) * st, Y = ey_[i + 1] = ey_[i] - cos(ang[i]) * st; l = min(l, X); r = max(r, X); t = min(t, Y); b = max(b, Y); }
  l = lo(l - 6); r = hi(r + 6); t = lo(t - 6); b = hi(b + 6); grow(l, t, r, b);
  for (let k = 0; k < EN; k++) {
    const ax = ex_[k], ay = ey_[k], dx = ex_[k + 1] - ax, dy = ey_[k + 1] - ay, q = dx * dx + dy * dy || 1, L = Math.sqrt(q), rx = -dy / L, ry = dx / L, wa = EW[k] * wid, wb = EW[k + 1] * wid, m = max(wa, wb) + 1.2, sl = rx * LX + ry * LY;
    for (let y = lo(min(ay, ay + dy) - m), Y1 = hi(max(ay, ay + dy) + m); y <= Y1; y++) for (let x = lo(min(ax, ax + dx) - m), X1 = hi(max(ax, ax + dx) + m); x <= X1; x++) {
      const raw = ((x - ax) * dx + (y - ay) * dy) / q, i = y * W + x; if (raw < -.05 && own[i]) continue;
      const u = clamp(raw), ex = x - ax - dx * u, ey = y - ay - dy * u, R = wa + (wb - wa) * u, d = Math.sqrt(ex * ex + ey * ey) - R;
      if (d <= .1) { const T = (k + u) / EN, v = (ex * rx + ey * ry) / (R + .4), n = v * sl; own[i] = 1; buf[i] = T > .83 ? (far ? FTIP : n < -.25 ? CR[1] : CR[2]) : abs(v) < .4 && T > .14 && T < .74 ? (far ? INF : INN) : far ? (n > .3 ? FV[2] : FV[1]) : n > .34 ? V[3] : n < -.34 ? V[1] : V[2]; } else if (!far && d <= 1 && buf[i] && !own[i]) buf[i] = V[0];
    }
  }
  for (let y = t; y <= b; y++) own.fill(0, y * W + l, y * W + r + 1);
}
function limb(ax, ay, bx, by, l, sg, r0, r1, c0, c1, e, fl = 999) { // two-bone IK; stretches when asked past its length
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || .01, h = d < 2 * l ? Math.sqrt(l * l - d * d / 4) * sg : 0, kx = ax + dx / 2 + dy / d * h, ky = min(fl, ay + dy / 2 - dx / d * h); cap(ax, ay, r0, kx, ky, r0, c0, e); cap(kx, ky, r1, bx, by, r1, c1, e);
}
function head(cx, cy, an, q, blink) {
  an = Math.round(an / (PI / 16)) * (PI / 16); const c = cos(an), sn = sin(an), fl = q.fl, RX = 7.1, RY = 6.3, vx = 2.5 * fl, vw = 5.3, vh = 2.7 + .35 * clamp(q.op - 1, 0, .4), mx = 4.6 * fl, sg = fl < 0 ? -1 : 1, mo = q.mo, l = lo(cx - 10), r = hi(cx + 10), t = lo(cy - 10), b = hi(cy + 10); grow(l, t, r, b);
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) {
    const wx = x - cx, wy = y - cy, X = wx * c + wy * sn, Y = -wx * sn + wy * c, i = y * W + x, e1 = (X * X) / (RX * RX) + (Y * Y) / (RY * RY), m1 = ((X - mx) * (X - mx)) / 13 + ((Y - 3) * (Y - 3)) / (7.6 + mo * 3);
    if (e1 > 1.03 && m1 > 1) { if (buf[i] && (e1 < 1.32 || m1 < 1.7)) buf[i] = V[0]; continue; }
    const n = (wx * LX + wy * LY) / 6.6; let k = n < -.62 ? V[1] : n > .62 ? V[4] : n > .22 ? V[3] : V[2];
    if (m1 <= 1 || ((X - 2.6 * fl) ** 2) / 24 + ((Y - 4) ** 2) / 6 < 1) k = n < -.45 ? CR[0] : Y > 4.6 ? CR[1] : CR[2];
    const ax = abs(X - vx) / vw, ay = (Y + .7 - (X - vx) * sg * .1 * q.br) / vh; if (ax * ax * ax + abs(ay * ay * ay) < 1) k = ay < -.45 && (X - vx) * sg > 1 ? VI2 : VIS;
    buf[i] = k;
  }
  const put = (X, Y, k) => { const x = Math.round(cx + X * c - Y * sn), y = Math.round(cy + X * sn + Y * c); if (x > 0 && y > 0 && x < W - 1 && y < W - 1) buf[y * W + x] = k; };
  put(mx + 3.2 * sg * abs(fl), 1.9, INK); const M = mx - sg;
  if (mo > .25) { const h = mo > .65 ? 2 : 1; for (let j = 0; j <= h; j++) for (let i = -1; i <= 1; i++) if (j < 2 || !i) put(M + i, 3.6 + j, j === 2 ? V[2] : V[0]); } else { put(M - 1, 4 - (q.sm > .55 ? 1 : 0), V[0]); put(M, 4, V[0]); put(M + 1, 4 - (q.sm > .2 ? 1 : 0) + (q.sm < -.2 ? 1 : 0), V[0]); }
  // two lamps inside the visor, moving with attention
  const op = q.op * (1 - blink), gx = Math.round(q.lx * 1.15), gy = Math.round(clamp(q.ly, -1, 1) * .8), hap = q.sm > .7 && q.op < .5 && !blink;
  for (let e = 0; e < 2; e++) {
    const X = Math.round(vx + (e ? 1.6 : -3) + gx * .9), Y = -1 + gy; if (hap) { put(X - .5, Y + 1, EYE); put(X + .5, Y, EYE); put(X + 1.5, Y + 1, EYE); continue; } if (op < .25) { put(X, 0, EY2); put(X + 1, 0, EY2); continue; }
    const h = op > 1.12 ? 4 : op > .6 ? 3 : 2, top = h === 4 ? -2 : h === 3 ? -1 : 0; for (let j = 0; j < h; j++) for (let i = 0; i < 2; i++) if (!(j === 0 && q.br > .5 && h > 2 && (e ? i === 0 : i === 1) === sg > 0)) put(X + i, Y + top + j, j === h - 1 ? EY2 : EYE);
  }
}
let im = null, u32 = null;
const LAG = [0, .03, .06, .095], NE = new Float32Array(EN), FE = new Float32Array(EN);
function draw(p, s) {
  if (!im) { im = p.g.createImageData(W, W); u32 = new Uint32Array(im.data.buffer); }
  const Q = LAG.map(d => at(s, d)), hs = Q.map(skull), q = Q[0]; x0 = y0 = W; x1 = y1 = 0;
  const rot = q.rot, L = 8 * q.tl, ut = q.ta, c0 = cos(ut), s0 = sin(ut), A = [q.x, q.y], N = [q.x + s0 * L, q.y - c0 * L], S = [q.x + s0 * (L - 1.6), q.y - c0 * (L - 1.6)];
  const F = [q.nx - 1.4, q.ny - 1.5], G = [q.fx - 1.4, q.fy - 1.5], H = [S[0] + q.ax, S[1] + q.ay], J = [S[0] + q.bx, S[1] + q.by], hipN = [q.x - 1.4, q.y + 1.5], hipF = [q.x + 1.6, q.y + 1.5], shN = [S[0] - 1.2 * c0, S[1] - 1.2 * s0], shF = [S[0] + 1.6 * c0, S[1] + 1.6 * s0];
  if (q.gr) { H[0] = lerp(H[0], -1, q.gr); H[1] = lerp(H[1], -37.5, q.gr); J[0] = lerp(J[0], 1, q.gr); J[1] = lerp(J[1], -40.5, q.gr); }
  const tail = [q.x - 3, q.y + 2]; for (const v of [A, N, F, G, H, J, hipN, hipF, shN, shF, tail]) { turn(q, v); v[0] += OX; v[1] += OY; }
  // Ear roots on the skull; each joint samples an older pose, plus drag from where the head just was.
  const hx = Math.round(OX + hs[0][0]), hy = Math.round(OY + hs[0][1]), an = ut * .35 + q.ha + rot, ca = cos(an), sa = sin(an), fl = q.fl, sg = q.sp > .5 ? .35 : 1;
  const vx = clamp((hs[0][0] - hs[3][0]) / LAG[3], -160, 160), vy = clamp((hs[0][1] - hs[3][1]) / LAG[3], -160, 160);
  for (let k = 0; k < EN; k++) {
    const e = k / (EN - 1), f = e * 3, i = min(2, f | 0), w = f - i, a = Q[i], b = Q[i + 1], g = .0042 * e * sg, fx = q.ef * e * 2.2;
    const z = lerp(a.ea + a.ec * e + a.rot, b.ea + b.ec * e + b.rot, w) + fx * sin(s.t * 31 - k * 1.25), y = lerp(a.ga + a.gc * e + a.rot, b.ga + b.gc * e + b.rot, w) + fx * sin(s.t * 31 - k * 1.25 + 1.7);
    NE[k] = Math.atan2(sin(z) - vx * g, cos(z) + vy * g); FE[k] = Math.atan2(sin(y) - vx * g, cos(y) + vy * g);
  }
  const wide = 1 + .06 * (s.mood || 0), ut2 = ut + rot, c2 = cos(ut2), s2 = sin(ut2);
  ear(lerp(hx + 1.6 * fl * ca + 5 * sa, tail[0], q.sp), lerp(hy + 1.6 * fl * sa - 5 * ca, tail[1], q.sp), FE, 28 * q.el, .92 * q.ew * wide, true);
  limb(shF[0], shF[1], J[0], J[1], 5.8, q.en, 1.1, 1.1, FV, FV, 0); cap(J[0], J[1], 1.7, J[0], J[1], 1.7, FHAND, 0);
  const leg = (h, f, a, u, k, e) => { limb(h[0], h[1], f[0], f[1], 5.4, q.kn, 1.7, 1.25, u, k, e, abs(rot) < .4 ? OY - 2.9 : 999); const w = a + rot; cap(f[0], f[1], 1.35, f[0] + cos(w) * 3.6, f[1] + sin(w) * 3.6, 1.35, k, 0); };
  leg(hipF, G, q.fa, FV, FSOCK, 0);
  torso(A[0] + s2 * .5, A[1] - c2 * .5, 5.1 * q.tw, N[0], N[1], 3 * q.tw);
  leg(hipN, F, q.na, BODY, SOCK, V[0]);
  { // satchel on its strap, a beat behind the hip
    const h = turn(Q[2], [Q[2].x, Q[2].y]), bx = A[0] - 4.4 * c2 + s2 + clamp((h[0] + OX - A[0]) * .5, -2, 2), by = A[1] - 4.4 * s2 - c2 * .5 + clamp((h[1] + OY - A[1]) * .5, -2.5, 2.5), ex = N[0] + 1.5 * c2, ey = N[1] + 1.5 * s2 + 1.5;
    for (let i = 0; i <= 7; i++) { const j = Math.round(lerp(by, ey, i / 7)) * W + Math.round(lerp(bx, ex, i / 7)); if (buf[j]) buf[j] = TL[0]; }
    const X = Math.round(bx), Y = Math.round(by); grow(X - 3, Y - 2, X + 2, Y + 3);
    for (let j = -2; j <= 3; j++) for (let i = -3; i <= 2; i++) { const o = i === -3 || i === 2 || j === -2 || j === 3, k = (Y + j) * W + X + i; if (o) { if (buf[k] && !((i === -3 || i === 2) && (j === -2 || j === 3))) buf[k] = V[0]; } else buf[k] = j === -1 ? TL[2] : j === 0 ? (i === -1 ? EY2 : TL[1]) : j === 1 ? TL[1] : TL[0]; }
  }
  const bt = mod(s.t + 1.1, 2.7), bl = hash(Math.floor((s.t + 1.1) / 2.7), 77) * 1.9, bk = bt > bl && bt < bl + .13 && s.move !== 'dash' ? 1 : 0;
  const arm = () => { limb(shN[0], shN[1], H[0], H[1], 5.8, q.en, 1.3, 1.2, BODY, BODY, V[0]); cap(H[0], H[1], 1.9, H[0], H[1], 1.9, HAND, V[0]); };
  if (q.gr > .5) arm(); head(hx, hy, an, q, bk); ear(hx - 3 * fl * ca + 4.6 * sa, hy - 3 * fl * sa - 4.6 * ca, NE, 30 * q.el, q.ew * wide, false); if (q.gr <= .5) arm();
  // resolve: palette + one pixel ink contour
  x0 = max(1, x0 - 1); y0 = max(1, y0 - 1); x1 = min(W - 2, x1 + 1); y1 = min(W - 2, y1 + 1); const w = x1 - x0 + 1;
  for (let y = y0; y <= y1; y++) for (let i = y * W + x0, z = i + w; i < z; i++) { const v = buf[i]; u32[i] = v ? PAL[v] : buf[i - 1] || buf[i + 1] || buf[i - W] || buf[i + W] ? PAL[INK] : 0; }
  p.g.putImageData(im, 0, 0, x0, y0, w, y1 - y0 + 1); for (let y = y0; y <= y1; y++) buf.fill(0, y * W + x0, y * W + x1 + 1);
}
export const rig = { at, foot, moves: Object.keys(MOVES), KEYS, cycle: CYC };
export default { id: 'pip', size: { w: 16, h: 30 }, colours: { main: '#e8452c', light: '#ffb066', dark: '#741c40', accent: '#18908c' }, draw };
