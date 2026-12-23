// MOSS: a gentle stone golem-bear. Pose-to-pose keys -> small 3D skeleton -> indexed pixel raster.
// Space: f = forward, u = up (0 is the ground), s = side (+ is toward the camera at rest). yaw turns forward toward camera.
import { hash, clamp, lerp, smooth, mod, TAU } from '../core/math.js';

/* ---------- pose vocabulary ----------
 hf hu: hips | lean: torso pitch | roll: sideways tilt | yaw | tw: shoulder twist | sq: torso stretch
 hdF hdU hdP hdY: head offset, pitch (+ is down), yaw
 nf nu ns / ff fu fs: near and far hand, relative to their shoulder, s is outward | nel fel: elbow swing (-1 back .. 1 front)
 ax au aa / bx bu ba: near and far foot: screen px, height, toe angle (+ is up) | sd: stance width
 fl: flower lean | lid: 0 open .. 1 shut | brow: -1 soft .. 1 set | smile 0..1 | grip: 0..1 hands on the rope | palm: 0..1 open hands | flat: 0..1 palms level, holding something up */
const F = ['hf', 'hu', 'lean', 'roll', 'yaw', 'tw', 'sq', 'hdF', 'hdU', 'hdP', 'hdY', 'nf', 'nu', 'ns', 'ff', 'fu', 'fs', 'nel', 'fel', 'ax', 'au', 'aa', 'bx', 'bu', 'ba', 'sd', 'fl', 'lid', 'brow', 'smile', 'grip', 'palm', 'flat'];
const N = F.length, REST = { hu: 10.8, lean: .06, yaw: .75, sq: 1, nf: 0, nu: -18.5, ns: 5, ff: 3, fu: -18, fs: 3.5, nel: -.6, fel: -.6, ax: -1, bx: 1, sd: 6.5, smile: .5 };
const P0 = F.map(k => REST[k] || 0), I = Object.fromEntries(F.map((k, i) => [k, i]));
const vec = (o, base = P0) => { const v = Float64Array.from(base); for (const k in o) { if (!(k in I)) throw new Error('moss: unknown channel ' + k); v[I[k]] = o[k]; } return v; };
/** Keys: [time, channels, ease?]. Channels carry over from the previous key. ease is applied on the way INTO the key. */
const keys = list => { let last = P0; return list.map(([t, o, e]) => ({ t, v: (last = vec(o, last)), e: e || 'io' })); };
const EASE = { io: smooth, out: u => 1 - (1 - u) ** 3, in: u => u * u * u, lin: u => u };
function play(K, t, o) {
  let i = 0; while (i < K.length - 1 && K[i + 1].t <= t) i++;
  const a = K[i], b = K[Math.min(i + 1, K.length - 1)], w = b.t > a.t ? EASE[b.e](clamp((t - a.t) / (b.t - a.t))) : 1;
  for (let k = 0; k < N; k++) o[k] = a.v[k] + (b.v[k] - a.v[k]) * w; return o;
}

const K = {
  jump: keys([[0, { hu: 9, sq: .92, lean: .28, nf: -7, nu: -14, ff: -6, fu: -14, ax: -2, bx: 3, brow: .6, hdP: -.15 }],
    [.16, { hu: 14.5, sq: 1.13, lean: .02, nf: 2, nu: 11, ns: 8, ff: 10, fu: 12, fs: 4, ax: -5, aa: -.9, bx: -1, ba: -.8, hdP: -.35, hdU: 1, fl: -.9, nel: .6, fel: .6 }, 'out'],
    [.55, { hu: 13, sq: 1.05, nf: 0, nu: 16, ns: 9, ff: 9, fu: 17, ax: 11, au: 6, aa: .2, bx: -9, bu: 1.5, ba: -1.1, fl: -.3 }],
    [1, { hu: 12, sq: .98, lean: .1, nf: 2, nu: 5, ns: 14, ff: 4, fu: 6, fs: 13, ax: 9, au: 5, aa: .2, bx: -7, bu: 3, ba: -.8, hdP: .05, hdU: 0, fl: .5, brow: 0 }]]),
  fall: keys([[0, { hu: 12, sq: .98, lean: .1, nf: 2, nu: 5, ns: 14, ff: 4, fu: 6, fs: 13, ax: 9, au: 5, aa: .2, bx: -7, bu: 3, ba: -.8, fl: .5, nel: .3, fel: .3 }],
    [.3, { hu: 12, sq: 1.03, lean: .2, nf: -1, nu: 13, ns: 12, ff: 2, fu: 14, fs: 11, ax: -8, au: 4, aa: -.6, bx: 10, bu: 4, ba: .5, hdP: .3, hdF: 1, fl: 1.1, brow: -.6, smile: .2 }],
    [1, { hu: 13.5, sq: 1.07, lean: .1, nu: 16, ns: 9, fu: 17, fs: 8, ax: -2, au: 1.5, aa: .35, bx: 5, bu: 1.5, ba: .3, sd: 7.5, hdP: .45 }]]),
  // seconds. Contact at 0, deepest at .1, the weight hangs there, then the hips lead the way up.
  land: keys([[0, { hu: 11.5, sq: 1.02, lean: .15, nf: 2, nu: 10, ns: 12, ff: 4, fu: 11, fs: 11, ax: 1, bx: 2, aa: .25, ba: .2, sd: 8, hdP: .1, fl: 1.1, brow: .3 }],
    [.045, { hu: 7, sq: .86, lean: .3, nf: 6, nu: -10, ns: 9, ff: 8, fu: -10, fs: 9, aa: 0, ba: 0, sd: 9, hdP: .2, lid: .6 }, 'lin'],
    [.1, { hu: 4.6, sq: .76, lean: .42, nf: 4, nu: -15.5, ns: 6, ff: 7, fu: -14.5, fs: 6, hdF: 1.5, hdU: -2.5, hdP: .5, fl: -1.2, lid: 1 }, 'out'],
    [.17, { hu: 5, sq: .79, hdU: -3, fl: -.6 }],
    [.32, { hu: 11.8, sq: 1.06, lean: .02, nf: 5, nu: -14, ns: 5, ff: 7, fu: -13, fs: 5, hdF: 0, hdU: 1, hdP: -.05, sd: 7.5, fl: .7, lid: 0, brow: 0, smile: .8 }],
    [.48, { hu: 10.2, sq: .98, lean: .08, nf: 1, nu: -18.8, ns: 2.5, ff: 2, fu: -18.4, fs: 2.5, hdU: 0, hdP: 0, sd: 7, fl: -.3, smile: .6 }], [.62, { ...REST }]]),
  glide: keys([[0, { hf: -8, hu: 15, lean: 1.12, yaw: .6, sq: 1.02, nf: -5, nu: 13, ns: 12, ff: 9, fu: 14, fs: 10, ax: -17, au: 22, aa: -1.9, bx: -13, bu: 19, ba: -1.8, hdP: -.95, hdU: 2, fl: 1.3, nel: 0, fel: 0, lid: .15, smile: 1, palm: 1 }], [1, {}]]),
  swing: keys([[0, { hu: 12.5, sq: 1.1, lean: .05, grip: 1, nel: -.5, fel: .6, ax: 1, au: 2, bx: 4, bu: 3, aa: -.5, ba: -.4, hdP: -.2, smile: .9 }], [1, {}]]),
  hang: keys([[0, { hu: 13, sq: 1.12, lean: 0, grip: 1, nel: -.4, fel: .5, ax: 0, au: 1, bx: 1, bu: 2.5, aa: -.75, ba: -.6, hdP: -.25, hdU: -1 }], [1, {}]]),
  grind: keys([[0, { hu: 7.2, lean: -.12, yaw: 1.15, tw: -.2, sq: .95, nf: -3, nu: -1, ns: 15, ff: 4, fu: 4, fs: 15, ax: -4, bx: 4, sd: 10, hdY: -.55, fl: 1.2, nel: 0, fel: 0, palm: 1, brow: .3, smile: .9 }], [1, {}]]),
  slide: keys([[0, { hf: -2, hu: 9, lean: -.1, ax: 6, bx: 9, aa: .4 }],
    [.12, { hf: -6, hu: 5, lean: -.62, yaw: .5, sq: .96, nf: -9, nu: -13, ns: 4, ff: 10, fu: 3, fs: 5, ax: 13, au: 0, aa: .9, bx: 10, bu: 5, ba: .7, sd: 5, hdP: .35, hdF: 1, fl: 1.3, brow: .5, smile: .8 }, 'out'], [1, {}]]),
  stompAir: keys([[0, { hu: 14, sq: 1.08, lean: -.2, nf: -3, nu: 17, ns: -9, ff: -3, fu: 17, fs: -10, nel: 0, fel: 0, ax: 13, au: 11, aa: .3, bx: 11, bu: 9, ba: .3, sd: 5, hdP: .3, fl: -.8, brow: 1, smile: 0 }],
    [.35, { hu: 15, sq: 1.14, lean: .04, nf: 1, nu: 19, ns: -10, ff: 1, fu: 19, fs: -11, ax: 0, au: 1, aa: .3, bx: 1, bu: 1, ba: .3, fl: 1.4, hdP: .5 }], [1, {}]]),
  // seconds. Fists and foot arrive on the event.
  stomp: keys([[0, { hu: 12, sq: 1.02, lean: .2, nf: 5, nu: 12, ns: 5, ff: 7, fu: 12, fs: 5, ax: 4, au: 4, sd: 8, brow: 1, smile: 0 }],
    [.035, { hu: 6, sq: .84, lean: .5, nf: 7, nu: -14, ns: 9, ff: 8, fu: -13, fs: 11, ax: -3, au: 0, bx: 4, sd: 11, hdF: 2, hdP: .3, fl: 1.4 }, 'lin'],
    [.09, { hu: 3.6, sq: .74, lean: .55, nu: -13.6, fu: -12.6, hdU: -3, hdP: .55, fl: -1.4, lid: .7 }, 'out'], [.24, { hu: 4.2, sq: .77, hdU: -3.4, fl: .5, lid: .4 }],
    [.42, { hu: 9.5, sq: 1.02, lean: .3, nf: 6, nu: -15, ns: 7, ff: 8, fu: -14, fs: 7, hdU: 0, hdP: .1, fl: .8, lid: 0, brow: .3 }],
    [.6, { hu: 11, sq: 1.03, lean: -.03, nf: 2, nu: -18, ns: 4, ff: 3, fu: -17.5, fs: 4, sd: 8, hdF: 0, hdP: -.08, fl: -.4, brow: 0, smile: .7 }], [.78, { ...REST }]]),
  spin: keys([[0, { nf: 0, nu: -3, ns: 15, ff: 0, fu: -3, fs: 15, nel: 0, fel: 0, ax: 0, bx: 0, sd: 4, palm: 1 }],
    [.18, { hu: 12.5, sq: 1.08, lean: 0, nu: 3, fu: 3, ns: 18, fs: 18, ax: 3, au: 8, aa: -.9, bx: 0, sd: 3, ba: -.5, lid: 1, smile: 1, hdP: -.15, hdU: 1 }, 'out'],
    [.55, { hu: 13, sq: 1.12, nf: 7, nu: 9, ns: 5, ff: 7, fu: 9, fs: 5, au: 9 }], [.85, { hu: 12, sq: 1.04, nf: 1, nu: 1, ns: 17, ff: 1, fu: 1, fs: 17, au: 4, ba: -.2 }],
    [1, { hu: 9.5, sq: .95, nu: -8, fu: -8, ns: 14, fs: 14, ax: -1, bx: 1, au: 0, aa: 0, ba: 0, sd: 7, lid: 0, hdP: 0, hdU: 0 }]]),
  dash: keys([[0, { hf: -4, hu: 8.5, lean: .5, nf: -10, nu: -9, ff: -8, fu: -8, ax: -12, aa: -.8, bx: 5, brow: 1, smile: .2 }],
    [.15, { hf: 0, hu: 8.6, lean: 1, yaw: .42, tw: .5, sq: 1.08, nf: -17, nu: 0, ns: 1, ff: 5, fu: -14, fs: 3, fel: -.4, ax: -20, au: 1, aa: -1, bx: 9, bu: 1, ba: .2, hdP: -.55, hdF: 1, hdU: 0, fl: 1.5 }, 'out'], [.8, { hu: 9, nf: -15, nu: 3 }],
    [1, { hf: -2, hu: 7.5, lean: .35, tw: 0, sq: .96, nf: -4, nu: -15, ff: 6, fu: -14, fs: 2, ax: -8, au: 0, aa: -.3, bx: 9, bu: 0, ba: .3, hdP: -.1 }]]),
  bounce: keys([[0, { hu: 5.5, sq: .8, lean: .2, nf: 3, nu: -14, ns: 7, ff: 5, fu: -13, fs: 7, sd: 8, hdU: -2, hdP: .2, lid: .7, fl: -1 }],
    [.12, { hu: 15, sq: 1.16, lean: 0, nf: 3, nu: 16, ns: 3, ff: 4, fu: 17, fs: 3, ax: -2, aa: -1, bx: 1, ba: -1, sd: 5, hdU: 1, hdP: -.4, lid: 0, smile: 1 }, 'out'],
    [.5, { hf: -3, hu: 12, sq: .98, lean: -.12, nf: 0, nu: 14, ns: 12, ff: 3, fu: 14, fs: 11, ax: 15, au: 12, aa: .7, bx: 17, bu: 9, ba: .6, sd: 5, hdU: 0, hdP: .1, lid: 1, fl: .6 }], [1, { hf: 0, hu: 12, lean: .1, nu: 5, fu: 6, ns: 14, fs: 14, ax: 9, au: 5, aa: .2, bx: -5, bu: 3, ba: -.4, sd: 6.5, lid: 0, fl: .8 }]]),
  ride: keys([[0, { hf: -1, hu: 10.4, lean: -.1, sq: 1.03, nf: 4, nu: -12, ns: 2, ff: 19, fu: 2, fs: -4, nel: -.9, fel: -.2, ax: -5, bx: 6, sd: 7, hdP: -.12, fl: .5, smile: .8 }], [1, {}]]),
  carry: keys([[0, { hu: 9.6, lean: 0, sq: .97, nf: 4, nu: 15.5, ns: .5, ff: 1, fu: 15.5, fs: 1, nel: -.2, fel: .3, sd: 7, hdU: -1.5, hdP: -.1, palm: 1, flat: 1, brow: .1, smile: .8 }], [1, {}]]),
  carried: keys([[0, { hf: -4, hu: 6, lean: -.75, yaw: .6, sq: .98, nf: -6, nu: 6, ns: 4, ff: -5, fu: 7, fs: 0, nel: .9, fel: .6, ax: 10, au: 9, aa: .7, bx: 13, bu: 5, ba: .6, sd: 4, hdP: .3, hdF: .5, lid: 1, smile: 1, fl: .6 }], [1, {}]]),
  throw: keys([[0, { hu: 6.5, lean: -.38, sq: .95, nf: -7, nu: 14, ns: 1, ff: -5, fu: 15, fs: 1, ax: -7, bx: 8, ba: .5, hdP: -.2, brow: 1, smile: .1, palm: 1, flat: 1, fl: -1 }],
    [.06, { hf: 1, hu: 12.5, lean: .15, sq: 1.12, nf: 9, nu: 14, ff: 12, fu: 15, aa: -.5, ba: 0, hdP: -.3, nel: .3, fel: .5, flat: .3, fl: -1.4 }, 'lin'],
    [.16, { hf: 4, hu: 9, lean: .55, sq: 1.04, nf: 15, nu: -6, ns: 3, ff: 18, fu: 2, ax: -10, aa: -.9, bx: 9, hdP: -.5, hdF: 1, flat: 0, fl: 1.3 }, 'out'],
    [.3, { hu: 8, lean: .6, sq: .98, nf: 9, nu: -13, ns: 0, ff: 12, fu: -11, palm: 0, fl: .4, brow: -.4, smile: .7 }],
    [.55, { hf: 0, hu: 10.8, lean: 0, sq: 1.03, nf: 3, nu: -17, ns: 3, ff: 5, fu: -16, fs: 3, ax: -3, aa: 0, bx: 3, hdP: -.35, hdF: 0, fl: -.4, smile: 1 }], [.75, { ...REST, hdP: -.15 }]]),
  thrown: keys([[0, { hu: 12, lean: .3, nf: 0, nu: -10, ns: 10, ff: 6, fu: 8, ax: -4, au: 3, bx: 3, bu: 5, brow: -1, smile: 0 }],
    [.2, { hf: -5, hu: 14, lean: 1.2, yaw: .4, sq: 1.1, nf: -13, nu: -4, ns: 6, ff: 20, fu: 4, fs: -2, fel: .2, ax: -21, au: 13, aa: -1.3, bx: -15, bu: 8, ba: -1, hdP: -.9, fl: 1.4, brow: -.6, smile: 1 }, 'out'], [.8, {}],
    [1, { hf: -2, hu: 12, lean: .5, sq: 1, nf: -2, nu: 6, ns: 12, ff: 8, fu: 6, fs: 8, ax: 4, au: 5, aa: .3, bx: -2, bu: 5, hdP: 0 }]]),
  catch: keys([[0, { hu: 11.5, lean: -.12, sq: 1.05, nf: 3, nu: 8, ns: 13, ff: 11, fu: 11, fs: 8, nel: -.5, fel: -.5, ax: -4, bx: 5, sd: 9, hdP: -.45, palm: 1, brow: -.4 }],
    [.06, { hf: -1, hu: 8.5, lean: .1, sq: .94, nf: 13, nu: -3, ns: -3, ff: 13, fu: -2, fs: -3, hdP: .1, lid: .6, fl: 1 }, 'lin'],
    [.14, { hf: -3, hu: 4.6, lean: .3, sq: .8, nu: -12, ns: -5, fu: -11, fs: -5, sd: 10, hdU: -2, hdP: .5, lid: 1, fl: -1.3 }, 'out'], [.26, { hu: 5, sq: .83, fl: .4 }],
    [.48, { hf: -1, hu: 10.8, lean: -.14, sq: 1.03, nf: 12, nu: -9.5, ns: -7, ff: 12, fu: -8.5, fs: -7, sd: 8, hdU: 0, hdP: .3, smile: 1 }], [1.2, { hu: 10.3, sq: 1, lean: -.08, lid: .4, fl: 0 }]]),
  cling: keys([[0, { hf: -3, hu: 9, lean: .1, yaw: .2, nf: 13, nu: 4, ff: 12, fu: 14 }],
    [.12, { hf: -4, hu: 10.5, lean: .22, yaw: .12, tw: .25, sq: 1.04, nf: 17, nu: -8, ns: 2, ff: 14, fu: 13, fs: 1, ax: 9, au: 2, aa: 1.1, bx: 10, bu: 8, ba: 1.1, sd: 5, hdY: .75, hdP: -.25, brow: .4, fl: -.6 }, 'out'], [1, {}]]),
  cheer: keys([[0, { hu: 7, sq: .87, lean: .12, nf: 3, nu: -11, ns: 7, ff: 5, fu: -10, fs: 7, nel: 0, fel: 0, sd: 7.5, hdU: -1, hdP: .15, fl: -.8, smile: 1 }],
    [.35, { hu: 13.5, sq: 1.13, lean: -.08, nf: 1, nu: 17, ns: 7, ff: 1, fu: 17, fs: 7, au: 2, bu: 2, aa: -.6, ba: -.6, hdU: 1, hdP: -.4, lid: 1, fl: .8 }, 'out'], [.6, { hu: 11, sq: 1, au: 0, bu: 0, aa: 0, ba: 0, nu: 14, fu: 14, ns: 10, fs: 10, hdU: 0, hdP: -.2 }], [1, { hu: 7, sq: .87, lean: .12, nf: 3, nu: -11, ns: 7, ff: 5, fu: -10, fs: 7, hdU: -1, hdP: .15, fl: -.8 }]]),
  sit: keys([[0, { hu: 9, lean: .25, nf: 0, nu: -15 }], [.3, { hf: -4, hu: 3.6, lean: .02, sq: .93, nf: 1, nu: -13.5, ns: 5, ff: 7, fu: -12.5, fs: 0, ax: 9, au: 0, aa: .95, bx: 12, ba: .95, sd: 7.5, hdP: -.05, lid: .3, smile: .9 }], [1, {}]]),
  look: keys([[0, {}], [.3, { hf: 2, hu: 11.2, lean: .24, sq: 1.05, tw: -.15, nf: -3, nu: -17, ns: 4, ff: 5, fu: 8.5, fs: -3, fel: .9, palm: 1, ax: -5, aa: -.4, bx: 5, hdF: 2, hdU: 1, hdP: -.1, brow: .2 }], [1, {}]]),
  bow: keys([[0, { hu: 11.5, sq: 1.06, lean: -.12, nf: 1, nu: 2, ns: 13, ff: 4, fu: 3, fs: 12, nel: 0, fel: 0, hdP: -.15 }],
    [.38, { hf: -5, hu: 8, sq: 1, lean: .95, yaw: .6, nf: -12, nu: 11, ns: 7, ff: 3, fu: -13, fs: -8, fel: .3, ax: -13, aa: -.5, bx: 5, hdU: -1, hdP: .65, lid: 1, smile: 1, palm: 1, fl: 1.2 }], [.7, { hu: 7.6, lean: 1, fl: .7 }], [1, { ...REST, lean: -.02, smile: 1, lid: 0 }]]),
};
const TUCK = vec({ hf: -1, hu: 12.5, lean: .5, sq: .82, nf: 7, nu: -10, ns: -3, ff: 7, fu: -10, fs: -2, ax: 5, au: 5, aa: .1, bx: 7, bu: 6, ba: .1, sd: 5, hdF: 1, hdU: -2, hdP: .7, lid: 1, brow: .5, smile: .8 });
const DUR = { land: .62, stomp: .78, throw: .75, catch: 1.2 };              // keyed in seconds, compressed when the move is shorter
const SETTLE = { slide: 1, cling: 1, sit: 1, look: 1 };                      // get into the pose quickly, then hold it alive
const GROUND = { idle: 1, run: 1, land: 1, grind: 1, ride: 1, carry: 1, look: 1, throw: 1, catch: 1, cheer: 1 };
// What the body does in the last .12 s before a move: [strength, pose]
const REACH = vec({ hu: 13, sq: 1.1, nf: 6, nu: 20, ff: 4, fu: 20, hdP: -.5, ns: 0, fs: 0 });
const ANTIC = {
  jump: [.9, K.jump[0].v], land: [.85, K.land[0].v], throw: [1, K.throw[0].v], catch: [1, K.catch[0].v], cling: [.8, K.cling[0].v], cheer: [.7, K.cheer[0].v], sit: [.6, K.sit[0].v], bow: [.8, K.bow[0].v], swing: [.9, REACH], hang: [.9, REACH], thrown: [.7, TUCK],
  bounce: [.8, vec({ hu: 12, sq: 1.06, nf: 2, nu: 2, ns: 13, ff: 3, fu: 3, fs: 13, aa: .3, ba: .3, hdP: .3 })],
  stomp: [1, vec({ hu: 12.5, sq: 1.1, lean: -.25, nf: -2, nu: 16, ns: 3, ff: 1, fu: 17, fs: 2, ax: 6, au: 9, aa: .3, bx: -2, hdP: .25, brow: 1, smile: 0, fl: -.8 })],
  dash: [.9, vec({ hf: -5, hu: 7, lean: -.3, sq: .93, nf: -8, nu: -11, ff: 4, fu: -9, nel: -1, ax: -8, bx: 5, ba: .5, hdP: .25, brow: 1 })],
  spin: [.85, vec({ hu: 7.5, lean: .1, yaw: .1, tw: .35, sq: .92, nf: 5, nu: -9, ns: -6, ff: -4, fu: -8, fs: 8, hdY: .5, smile: .8 })],
  slide: [.8, vec({ hu: 8.5, lean: -.28, ax: 7, aa: .6, nf: -6, nu: -10, ff: 7, fu: -4 })],
  run: [.5, vec({ hu: 9, hf: 2, lean: .32, nf: -4, nu: -16, ff: 7, fu: -14 })], carry: [.6, vec({ hu: 6, sq: .9, nf: 7, nu: 4, ff: 7, fu: 5, palm: 1 })],
  glide: [.7, vec({ hu: 13, lean: .5, nu: 10, ns: 14, fu: 11, fs: 14, palm: 1 })], carried: [.6, vec({ hu: 7, lean: -.3, nu: 3, fu: 3 })],
};

/* ---------- motion ---------- */
export const STRIDE = { run: 58, carry: 42 };                               // px of ground per full two-step cycle
const DUTY = { run: .37, carry: .54 };
/** One foot at phase q (0 is heel contact). Stance travels exactly at ground speed, so it cannot slide. */
function foot(q, L, duty, o, i, lift) {
  const A = L * duty / 2;
  if (q < duty) { const k = q / duty; o[i] = A - L * q; o[i + 1] = 0; o[i + 2] = k < .22 ? lerp(.42, 0, k / .22) : k > .72 ? lerp(0, -.7, (k - .72) / .28) : 0; }
  else { const k = (q - duty) / (1 - duty), e = k * k * (3 - 2 * k); o[i] = -A + 2 * A * e - Math.sin(Math.min(1, k * 2.4) * Math.PI) * 2.5; o[i + 1] = Math.sin(Math.PI * k ** .8) * lift; o[i + 2] = k < .5 ? lerp(-1.15, 0, k * 2) : lerp(0, .42, k * 2 - 1); }
}
function walk(o, s, kind) {
  const L = STRIDE[kind], d = DUTY[kind], ph = mod(s.stride / L, 1), run = kind === 'run', c = (x, l) => Math.cos(TAU * (x - l)), v = run ? clamp((s.vx - 60) / 160) : 0;
  foot(ph, L, d, o, I.ax, run ? 6.5 : 4); foot(mod(ph + .5, 1), L, d, o, I.bx, run ? 6.5 : 4);
  const dn = c(2 * ph, .17), low = c(2 * ph, .3);                            // body is lowest just after contact; head and arms arrive late
  o[I.hu] = (run ? 10.8 : 10) - dn * (run ? 2.1 : 1.3) + s.mood * .4; o[I.sq] -= dn * (run ? .055 : .035); o[I.hdU] -= low * (run ? 1.2 : .7); o[I.fl] = low * .9 + (run ? .6 : .1); o[I.roll] = c(ph, .15) * (run ? -.07 : -.06);
  if (!run) { o[I.nu] += low * -.8; o[I.fu] += low * -.8; return; }
  const n = -c(ph, .06), nl = -c(ph, .16);                                    // near arm opposes near leg, hand drags behind the elbow
  o[I.hf] = 1; o[I.lean] = .2 + v * .12; o[I.tw] = nl * -.2; o[I.yaw] = .75; o[I.hdP] = -.12 + low * .06; o[I.hdY] = -.16; o[I.sd] = 5;
  o[I.nf] = 1 + nl * 13; o[I.nu] = -16 + Math.max(0, nl) * 6.5 + Math.max(0, -nl) * 3 - dn; o[I.ns] = 2; o[I.nel] = -.8 + Math.max(0, -n) * .3;
  o[I.ff] = 2 - nl * 13; o[I.fu] = -16 + Math.max(0, -nl) * 6.5 + Math.max(0, nl) * 3 - dn; o[I.fs] = 2; o[I.fel] = -.8;
}
const mixTo = (o, v, w) => { for (let k = 0; k < N; k++) o[k] += (v[k] - o[k]) * w; };
const T0 = new Float64Array(N), T1 = new Float64Array(N);

/** Pose of `move` at elapsed a and progress u, before blending with its neighbours. */
function pose(move, s, a, u, left, o) {
  const D = Math.max(.05, a + left), t = s.t, lk = s.look, m = s.mood, S = Math.sin, br = S(t * 2.1), br2 = S(t * 2.1 - .9);
  if (move === 'stomp' && s.vy > 60) play(K.stompAir, u, o);
  else if (move === 'cheer') { const n = Math.max(1, Math.round(D * 1.9)); play(K.cheer, u >= 1 ? 1 : mod(u * n, 1), o); o[I.roll] += S(u * n * Math.PI) * .06; }
  else if (DUR[move]) play(K[move], a / Math.max(.55, Math.min(1, D / DUR[move])), o);
  else if (K[move]) play(K[move], SETTLE[move] ? clamp(a / Math.max(.6, Math.min(D, 1.2))) : u, o);
  else o.set(P0);
  switch (move) {
    case 'idle': { const g = S(t * .8), fl = mod(t, 7.3) - 4.4, admire = smooth(fl * 3) * smooth((2.2 - fl) * 3); // now and then it checks on the flower
      o[I.hu] += br * .45; o[I.sq] += br * .022; o[I.nu] += br2 * .7; o[I.fu] += br2 * .7; o[I.hf] += g * .9; o[I.roll] += g * .025; o[I.hdU] += br2 * .5; o[I.fl] += S(t * 2.6) * .35;
      o[I.hdY] += admire * .8; o[I.hdP] += admire * .18; o[I.smile] += admire * .5; o[I.hu] += m * Math.abs(S(t * 6)) * 1.5; break; }
    case 'run': walk(o, s, 'run'); break;
    case 'carry': if (s.vx > 8) walk(o, s, 'carry'); else { o[I.hu] += br * .4; o[I.nu] += br2 * .4; o[I.fu] += br2 * .4; } break;
    case 'fall': { const f = S(a * 21) * 1.6; o[I.nu] += f; o[I.fu] -= f; o[I.ax] += f * .7; o[I.bx] -= f * .7; break; }
    case 'glide': { const f = S(a * 5.2), l = S(a * 5.2 - .8) * 3; o[I.hu] += f * 1.4; o[I.nu] -= l; o[I.fu] -= l; o[I.lean] += clamp(s.vy / 500, -.3, .3); o[I.au] += S(a * 5.2 - 1.6) * 2; o[I.bu] += S(a * 5.2 - 2.2) * 2; o[I.fl] += S(a * 17) * .3; break; }
    case 'swing': { const r = Math.abs(s.rope), up = clamp(-s.vy / 160, -1, 1), g = clamp(Math.abs(s.vx) / 160); o[I.ax] += g * 9 + up * 3; o[I.bx] += g * 8 + up * 3; o[I.au] += g * 4 + r * 2; o[I.bu] += g * 6 + r * 2; o[I.aa] += g * .7; o[I.ba] += g * .7; o[I.lean] -= g * .28; o[I.fl] += g; break; }
    case 'hang': { const g = S(t * 2.4); o[I.ax] += g * 2.5; o[I.bx] += S(t * 2.4 - .5) * 2.5; o[I.lean] += g * .05; o[I.hdY] += .15; break; }
    case 'grind': { const g = S(a * 6.3), j = S(a * 41) * .5; o[I.nu] += g * 3.2; o[I.fu] -= g * 3.2; o[I.roll] += g * .07; o[I.hu] += j * .6; o[I.hdU] -= j * .6; o[I.fl] += j * .5; break; }
    case 'slide': o[I.hu] += S(a * 38) * .35; o[I.ff] += S(a * 9) * 1.2; o[I.fu] += S(a * 11); o[I.fl] += S(a * 19) * .25; break;
    case 'spin': { // on the ground a pirouette; when the engine adds rot it becomes a cannonball
      const w = smooth(Math.abs(s.rot) / .7), n = Math.max(1, Math.round(D * 2.1)), e = u < .5 ? 2 * u * u * .92 + u * .08 : 1 - (2 * (1 - u) * (1 - u) * .92 + (1 - u) * .08), y = mod(e * n * TAU + Math.PI, TAU) - Math.PI;
      o[I.yaw] += y; if (w) { mixTo(o, TUCK, w); o[I.yaw] = .75 + y * (1 - w); } break; }
    case 'dash': if (u < .8) { const f = S(a * 60) * .5; o[I.hu] += f * .5; o[I.nu] += f; } break;
    case 'ride': { const g = S(t * 2.2); o[I.fu] += S(t * 2.2 - .9) * 1.3; o[I.hu] += br * .4; o[I.roll] += g * .035; o[I.hf] += g * .8; o[I.lean] += clamp(s.vy / 700, -.15, .15); o[I.fl] += S(t * 9) * .15; break; }
    case 'carried': { const g = S(t * 5); o[I.au] += g * 1.6; o[I.bu] -= g * 1.6; o[I.hdP] += g * .08; o[I.fl] += g * .3; break; }
    case 'thrown': { const g = S(a * 24) * 1.5; o[I.au] += g; o[I.bu] -= g; o[I.fl] += S(a * 26) * .2; break; }
    case 'cling': { const g = smooth((a - .15) / .5); o[I.hu] -= g * .8; o[I.sq] += g * .03; o[I.bu] -= g; break; }
    case 'sit': { const w = smooth(a * 2.5), g = S(t * 3.1); o[I.hu] += br * .25 * w; o[I.sq] += br * .025 * w; o[I.aa] += g * .22 * w; o[I.ba] += S(t * 3.1 - .8) * .22 * w; o[I.hdU] += br2 * .4; o[I.fl] += S(t * 2.3) * .3; break; }
    case 'look': o[I.hu] += br * .4; o[I.fu] += br2 * .3; o[I.fl] += S(t * 2.6) * .3; break;
  }
  if (GROUND[move] && s.land > 0 && move !== 'land') { const l = s.land; o[I.hu] = Math.max(3.4, o[I.hu] - l * 3.4); o[I.sq] -= l * .13; o[I.hdU] -= l * 1.6; o[I.fl] -= l; }
  if (move === 'land' || move === 'bounce' || (move === 'stomp' && s.vy <= 60)) { const k = (1 - s.power) * .31; if (o[I.hu] < 10.5) o[I.hu] += (10.5 - o[I.hu]) * k; o[I.sq] += (1 - o[I.sq]) * k; } // small events dent it less
  if (o[I.lid] < .5) { if (move !== 'cling' && move !== 'spin') o[I.hdY] += clamp((.7 - lk.x) * .42, -.1, .75); o[I.hdP] += clamp(lk.y, -1, 1) * .28; }
  o[I.smile] += m * .4; return o;
}
function anticipate(o, move, next, left, D) {
  const A = ANTIC[next], lead = Math.min(.12, D * .5); if (!A || next === move || left >= lead || (next === 'run' && !GROUND[move])) return;
  mixTo(o, A[1], A[0] * smooth(1 - left / lead));
}
const FAST = { land: 1, stomp: 1, catch: 1, throw: 1, bounce: 1 };
function solve(s) {
  const D = Math.max(.05, s.a + s.left), o = pose(s.move, s, s.a, s.u, s.left, T0), B = Math.min(FAST[s.move] ? .08 : .12, D * .6); anticipate(o, s.move, s.next, s.left, D);
  if (s.prev && s.prev !== s.move && s.a < B) { // start from exactly where the previous move ended, its anticipation included
    const q = pose(s.prev, s.prev === 'stomp' ? { ...s, vy: s.move === 'land' ? 200 : 0 } : s, DUR[s.prev] || 1, 1, 0, T1); anticipate(q, s.prev, s.move, 0, 1);
    const k = s.a / B, w = FAST[s.move] ? 1 - (1 - k) * (1 - k) : smooth(k); q[I.yaw] = o[I.yaw] + mod(q[I.yaw] - o[I.yaw] + Math.PI, TAU) - Math.PI;
    for (let i = 0; i < N; i++) o[i] = q[i] + (o[i] - q[i]) * w;
  }
  o[I.fl] += Math.exp(-s.a * 5) * Math.sin(s.a * 23) * (.5 + s.power * .7);   // the flower keeps ringing after every change of move
  return o;
}

/** Height in px above the feet at which a carried partner's feet should rest, bob included. */
export function carryTop(s0) { const o = solve({ ...S0, ...s0, move: 'carry', look: s0.look || S0.look }); return o[I.hu] + (19 * o[I.sq] - 4) * Math.cos(o[I.lean]) + o[I.nu] + 6; }

/* ---------- raster ---------- */
const W = 112, CX = 56, GY = 83, buf = new Uint8Array(W * W);
const PAL = ['#000000', '#0a0d2b', '#141a5a', '#1c2a86', '#2443bb', '#3465e2', '#5a93fa', '#a5d0ff', '#143d3f', '#1f6644', '#46953a', '#8cc63f', '#d3ee6a', '#4a6cc4', '#86aeea', '#c3defb', '#f0f8ff', '#0a0d2b', '#ffffff', '#ff6fa3', '#ffc2d8', '#ffd447', '#3f8f3a', '#7a2b52'];
const INK = 1, LINE = 2, BL = 3, MO = 8, FA = 13, EYE = 17, WHITE = 18, PET = 19, PETL = 20, CORE = 21, STEM = 22, MOUTH = 23;
const PAL32 = new Uint32Array(PAL.map((h, i) => { const n = parseInt(h.slice(1), 16); return i ? (255 << 24 | (n & 255) << 16 | (n >> 8 & 255) << 8 | n >> 16) >>> 0 : 0; }));
let X0, Y0, X1, Y1, floor = W, image = null, img32 = null;
const grow = (x, y) => { if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y; };
const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x < 1 || y < 1 || x > W - 2 || y > W - 2 || y >= floor) return; buf[y * W + x] = c; grow(x, y); };
const over = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x > 0 && y > 0 && x < W - 1 && y < W - 1 && buf[y * W + x]) buf[y * W + x] = c; };
/** Five hard tones, key light upper right and in front. */
const tone = (x, y, z) => { const l = x * .5 - y * .74 + z * .42; return l > .84 ? 4 : l > .52 ? 3 : l > .08 ? 2 : l > -.38 ? 1 : 0; };
/** Capsule. fill 0 draws the separating line over what is behind it, 1 fills. dark lowers the tone; moss is the share of the length grown over. */
function cap(ax, ay, ar, bx, by, br, fill, dark = 0, moss = 0) {
  const dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy || 1e-6, R = Math.max(ar, br) + 1, x0 = Math.max(1, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(W - 2, Math.ceil(Math.max(ax, bx) + R)), y0 = Math.max(1, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(W - 2, floor - 1, Math.ceil(Math.max(ay, by) + R));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x - ax, py = y - ay, t = clamp((px * dx + py * dy) / dd), r = ar + (br - ar) * t, qx = px - dx * t, qy = py - dy * t, d = qx * qx + qy * qy, i = y * W + x;
    if (!fill) { if (d <= (r + 1) * (r + 1) && buf[i]) buf[i] = LINE; continue; }
    if (d > r * r) continue; const nx = qx / r, ny = qy / r, c = tone(nx, ny, Math.sqrt(1 - d / (r * r)));
    buf[i] = moss && -ny * .9 - nx * .45 - t * 1.6 + ((x * 5 + y * 3) % 7 < 3 ? .12 : 0) > 1 - moss ? MO + Math.max(1, c) : BL + Math.max(0, c - dark); grow(x, y);
  }
}
/** Rounded stone block, rotated by ang (0 is upright). fn(a, b, nx, ny, nz, tone) picks the colour; bump lets tufts break the edge. taper narrows the bottom. */
function block(cx, cy, rx, ry, ang, taper, fill, fn, bump) {
  const c = Math.cos(ang), s = Math.sin(ang), R = Math.ceil(Math.hypot(rx, ry)) + 2, x0 = Math.max(1, Math.floor(cx - R)), x1 = Math.min(W - 2, Math.ceil(cx + R)), y0 = Math.max(1, Math.floor(cy - R)), y1 = Math.min(W - 2, floor - 1, Math.ceil(cy + R));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x - cx, dy = y - cy, lx = dx * c + dy * s, ly = -dx * s + dy * c, w = rx * (1 - taper * (ly / ry + 1) * .5), i = y * W + x;
    if (!fill) { const a = lx / (w + 1), b = ly / (ry + 1); if (a * a * a * a + b * b * b * b <= 1 && buf[i]) buf[i] = LINE; continue; }
    const a = lx / w, b = ly / ry, q = a * a * a * a + b * b * b * b; if (q > 1 && !(bump && q < 1.75 && bump(a, b, q))) continue;
    const z = Math.sqrt(Math.sqrt(Math.max(0, 1 - q))); let nx = a * a * a + a * .3, ny = b * b * b + b * .3, nz = z * z * z + z * .3 + .02; const n = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= n; ny *= n; nz *= n;
    buf[i] = fn(a, b, nx, ny, nz, tone(nx * c - ny * s, nx * s + ny * c, nz)); grow(x, y);
  }
}

/* ---------- body ---------- */
/** Two-bone reach. Returns the middle joint; (pf, pu, ps) is the direction it bends. Bones stretch slightly rather than pop. */
function bend(a, b, L, pf, pu, ps) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(d[0], d[1], d[2]) || 1e-6, h = Math.sqrt(Math.max(0, L * L / 4 - n * n / 4)), k = (d[0] * pf + d[1] * pu + d[2] * ps) / (n * n), x = pf - d[0] * k, y = pu - d[1] * k, z = ps - d[2] * k, q = h / (Math.hypot(x, y, z) || 1);
  return [(a[0] + b[0]) / 2 + x * q, (a[1] + b[1]) / 2 + y * q, (a[2] + b[2]) / 2 + z * q];
}
const S0 = { move: 'idle', u: 0, a: 1, left: 1, next: '', prev: '', vx: 0, vy: 0, stride: 0, power: .5, land: 0, rope: 0, rot: 0, look: { x: 1, y: 0 }, t: 0, mood: .3 };
function draw(p, s0) {
  const s = { ...S0, ...s0 }; if (!s.look) s.look = S0.look;
  const o = solve(s), g = i => o[I[i]];
  buf.fill(0); X0 = Y0 = W; X1 = Y1 = 0;
  // whole-body rotation: about the middle for rot, about the feet for the rope
  const grip = g('grip'), body = s.rot - grip * s.rope, piv = grip > .01 && !s.rot ? 0 : 21, RC = Math.cos(body), RS = Math.sin(body); floor = Math.abs(body) < .02 && grip < .5 ? GY : W;
  const scr = (x, u) => [CX + x * RC + (u - piv) * RS, GY - piv + x * RS - (u - piv) * RC];
  const yaw = g('yaw'), cy = Math.cos(yaw), sy = Math.sin(yaw), tw = g('tw'), ty = yaw + tw, tc = Math.cos(ty), ts = Math.sin(ty), sq = g('sq'), wide = 1 / Math.sqrt(sq), lean = g('lean'), sl = Math.sin(lean), cl = Math.cos(lean), hf = g('hf') / .73, hu = g('hu'), roll = g('roll');
  const X = (f, z) => f * cy - z * sy, Z = (f, z) => f * sy + z * cy, len = 19 * sq, S = v => scr(X(v[0], v[2]), v[1]);
  const sh = (l, side) => [hf + sl * l - side * Math.sin(tw), hu + cl * l - side * roll, side * Math.cos(tw)], shN = sh(len - 4, 13.4 * wide), shF = sh(len - 3.6, -13.4 * wide);
  const hand = (sh, f, u, side, gu) => { const h = [lerp(sh[0] + f, 0, grip), lerp(sh[1] + u, gu, grip), lerp(sh[2] + side, 0, grip)]; if (!s.rot) h[1] = Math.max(4.6, h[1]);
    const d = Math.hypot(h[0] - sh[0], h[1] - sh[1], h[2] - sh[2]), m = grip > .5 ? 28 : 22.5; if (d > m) for (let i = 0; i < 3; i++) h[i] = sh[i] + (h[i] - sh[i]) * m / d; return h; };
  const hN = hand(shN, g('nf'), g('nu'), g('ns'), 50), hF = hand(shF, g('ff'), g('fu'), -g('fs'), 45), eN = bend(shN, hN, 22, g('nel'), -.25, .75), eF = bend(shF, hF, 22, g('fel'), -.25, -.75);
  const sd = g('sd'), fN = [g('ax') / .7317, g('au') + 3.1, sd], fF = [g('bx') / .7317, g('bu') + 3.1, -sd], hipN = [hf - sl, hu + 1, 5.6 * wide], hipF = [hf - sl, hu + 1, -5.6 * wide], kN = bend(hipN, fN, 12.5, 1, .2, .35), kF = bend(hipF, fF, 12.5, 1, .2, -.35);

  const leg = (h, k, f, ang, dark) => {
    const a = S(h), b = S(k), c = S(f), fx = clamp(cy / .73, -1, 1), an = -ang * (fx >= 0 ? 1 : -1) + body, ca = Math.cos(an), sa = Math.sin(an), hx = -2.2 * fx, tx = 3.6 * fx, e = Math.sign(fx || 1);
    const P = [[a[0], a[1], 5.6, b[0], b[1], 5], [b[0], b[1], 5, c[0], c[1], 4.1], [c[0] + hx * ca, c[1] + hx * sa + .2, 3.3, c[0] + tx * ca, c[1] + tx * sa + .2, 3.3]];
    for (const q of P) cap(...q, 0); for (const q of P) cap(...q, 1, dark);
    if (Math.abs(fx) > .4) for (const k of [2.2, .2]) { const lx = tx + k * e; over(c[0] + lx * ca - 1.6 * sa, c[1] + lx * sa + 1.6 * ca, LINE); } // toes
  };
  const bloom = () => flower(S(shN), tilt, clamp(g('fl') + .15, -1.5, 1.6));
  const palm = g('palm'), arm = (sh, e, h, dark, moss) => {
    const a = S(sh), b = S(e), c = S(h), ang0 = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.PI / 2, ang = ang0 + (mod(body + Math.PI - ang0 + Math.PI, TAU) - Math.PI) * g('flat'), flat = g('flat'), fx = 5.3 + palm * .6 + flat * .6, fy = 5 - palm * 1.1, ca = Math.cos(ang), sa = Math.sin(ang);
    cap(a[0], a[1], 5.7, b[0], b[1], 4.3, 0); cap(b[0], b[1], 4.3, c[0], c[1], 4, 0);
    const up = h[1] > sh[1] + 2, near = sh === shN && Z(sh[0], sh[2]) > -9, fore = () => cap(b[0], b[1], 4.2, c[0], c[1], 4, 1, dark); if (!up) fore(); cap(a[0], a[1], 5.7, b[0], b[1], 4.2, 1, dark, moss);
    if (near && up) bloom(); if (up) { cap(b[0], b[1], 4.2, c[0], c[1], 4, 0); fore(); cap(lerp(a[0], b[0], .6), lerp(a[1], b[1], .6), 4.7, b[0], b[1], 4.2, 1, dark); }
    block(c[0], c[1], fx, fy, ang, 0, 0); block(c[0], c[1], fx, fy, ang, 0, 1, (x, y, nx, ny, nz, t) => BL + Math.max(0, t - dark));
    for (const k of [-1.6, 1.7]) for (const j of [2.6, 3.6]) { const ly = j - palm * .8; over(c[0] + k * ca - ly * sa, c[1] + k * sa + ly * ca, LINE); } // knuckles
  };
  const b0 = scr(X(hf, 0), hu), b1 = scr(X(hf + sl * len, 0), hu + cl * len), tilt = Math.atan2(b1[0] - b0[0], b0[1] - b1[1]) + roll * sy;
  const halfW = Math.hypot(13.2 * ts, 9.4 * tc) * wide, halfH = Math.max(Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) / 2 + 2.4, 9.5), tcx = Math.round((b0[0] + b1[0]) / 2), tcy = Math.round((b0[1] + b1[1]) / 2 - .4);
  const torso = () => { block(tcx, tcy, halfW, halfH, tilt, .16, 0);
    block(tcx, tcy, halfW, halfH, tilt, .16, 1, (a, b, nx, ny, nz, t) => {
      const fw = nx * tc + nz * ts, w = a * 9 + ty * 6; if (-fw * .95 - ny * .62 - b * .34 + Math.sin(w * 1.25) * .13 + Math.sin(w * 2.9 + 1) * .1 > .2) return MO + Math.max(1, t);
      const u = (a - tc * .62) / (.16 + .42 * Math.max(0, ts)), v = (b - .22) / .56; return BL + (ts > .1 && u * u + v * v < 1 ? Math.min(3, t + 1) : t); // paler belly slab
    }, (a, b) => -a * tc - b * .8 > .55 && Math.sin(a * 7 + b * 9 + ty * 5) > .15); };

  const hs = S([hf + sl * (len + 1) + cl * (6.2 + g('hdF')), hu + cl * (len + 1) - sl * 6 + g('hdU') - 1.2, 0]); hs[0] = Math.round(hs[0]); hs[1] = Math.round(hs[1]);
  const hy = yaw + .42 + g('hdY') + tw * .5, hp = g('hdP'), ht = body + (hp * .55 + lean * .12) * clamp(cy * 1.3, -1, 1) + roll, hc = Math.cos(ht), hsn = Math.sin(ht), fc = Math.cos(hy), fs = Math.sin(hy);
  const face = (az, el, rx, ry) => { const q = hy + az, e = el - hp * .45, x = Math.cos(q) * Math.cos(e) * rx, y = -Math.sin(e) * ry; return [hs[0] + x * hc - y * hsn, hs[1] + x * hsn + y * hc, Math.sin(q) * Math.cos(e)]; };
  const head = () => {
    for (const side of [-1, 1]) { const q = hy + side * 1.5, x = Math.cos(q) * 6.2, y = -7.2 + hp * Math.sin(q) * 1.5, ex = hs[0] + x * hc - y * hsn, ey = hs[1] + x * hsn + y * hc; cap(ex, ey, 3.1, ex, ey, 3.1, 0); cap(ex, ey, 3.1, ex, ey, 3.1, 1, side < 0 ? 1 : 0); if (fs > -.2) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(ex - .4 + i, ey + j, side < 0 ? FA : FA + 1); }
    block(hs[0], hs[1], 8, 7, ht, -.06, 0);
    block(hs[0], hs[1], 8, 7, ht, -.06, 1, (a, b, nx, ny, nz, t) => { const zz = Math.sqrt(Math.max(0, 1 - a * a * .8)), f = a * fc + zz * fs, v = Math.abs(a * fs - zz * fc), w = b + hp * .3;
      if (f > .1 && v < .72 && w > -.5 && w < .8) return BL + Math.min(3, t + 1); return -f * .8 - b > .72 ? MO + Math.max(1, t) : BL + t; });
    if (fs < -.25) return;
    const m = face(0, -.42, 8.6, 6.4); for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) if (i * i * .72 + j * j * 1.15 <= 10.5) put(m[0] + i, m[1] + j, j > 1 ? FA + 1 : i > 1 || j < -1 ? FA + 3 : i < -2 ? FA + 1 : FA + 2);
    const nz = face(0, -.2, 9.2, 6.4); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1], [fc < -.1 ? -1 : fc < .3 ? 2 : 0, 0]]) put(nz[0] + i, nz[1] + j, EYE);
    const sm = g('smile'), mo = face(0, -.72, 9, 6.4); if (sm > .85) { put(mo[0] - 1, mo[1], MOUTH); put(mo[0], mo[1] + 1, MOUTH); put(mo[0] + 1, mo[1], MOUTH); } else if (sm > .3) { put(mo[0] - 1, mo[1] + 1, LINE); put(mo[0], mo[1] + 1, LINE); put(mo[0] + 1, mo[1], LINE); } else put(mo[0], mo[1], MOUTH);
    const bt = s.t * .37 + .31, bq = mod(bt, 1), blink = bq < .045 || (hash(Math.floor(bt), 5) > .6 && bq > .075 && bq < .11), lid = blink ? 1 : g('lid'), brow = g('brow');
    for (const side of [1, -1]) { const e = face(side * .53, .2, 7.4, 6.6); if (e[2] < -.12) continue; const x = Math.round(e[0] - .5), y = Math.round(e[1] - .8);
      if (lid > .8) { const up = sm > .7 ? 0 : 1; put(x - 1, y + 1, EYE); put(x, y + up, EYE); put(x + 1, y + up, EYE); put(x + 2, y + 1, EYE); }
      else { const top = lid > .35 ? 1 : 0; for (let j = top; j < 3; j++) { put(x, y + j, EYE); put(x + 1, y + j, EYE); } put(x + (s.look.x > -.2 ? 1 : 0), y + top + (s.look.y > .5 && !top ? 1 : 0), WHITE); }
      if (brow > .5) { put(x - 1, y - (side > 0 ? 2 : 1), LINE); put(x, y - 1, LINE); put(x + 1, y - (side < 0 ? 2 : 1), LINE); } else if (brow < -.3 && lid < .8) { put(x, y - 2, LINE); put(x + 1, y - 2, LINE); } }
  };
  // painter's order from real depth, so turning the body just works
  const arms = [[() => arm(shF, eF, hF, 1, .3), Z(shF[0] - hf, shF[2]) > 2 || Z(hF[0] - hf, hF[2]) > 8.5], [() => arm(shN, eN, hN, 0, 1.15), Z(hN[0], hN[2]) > -2 && Z(shN[0] - hf, shN[2]) > -7]];
  const legs = [[hipF, kF, fF, g('ba')], [hipN, kN, fN, g('aa')]], back = Math.sin(hy) < -.2; if (cy < 0) legs.reverse();
  for (const a of arms) if (!a[1]) a[0]();
  leg(...legs[0], 1); if (back) head(); leg(...legs[1], 0); torso(); if (!back) head();
  for (const a of arms) if (a[1]) a[0]();
  if (Z(shN[0], shN[2]) > -9 && hN[1] <= shN[1] + 2) bloom();
  flush(p);
}
const BLOOM = [[0, -1, PETL], [1, 0, PETL], [-1, 0, PET], [0, 1, PET], [1, -1, PETL], [-1, -1, PET], [1, 1, PET], [-1, 1, PET], [0, -2, PETL], [2, 0, PETL], [-2, 0, PET], [0, 2, PET], [0, 0, CORE]];
function flower(b, tilt, bend) {
  const a = tilt * .8 - bend * .75; let x = b[0] - 2 + Math.sin(tilt) * 5, y = b[1] - Math.cos(tilt) * 5;
  for (let i = 0; i < 5; i++) { const q = lerp(tilt * .8, a, i / 4); x += Math.sin(q); y -= Math.cos(q); put(x, y, STEM); }
  x = Math.round(x + Math.sin(a)); y = Math.round(y - Math.cos(a)); for (const [i, j, c] of BLOOM) put(x + i, y + j, c);
}
/** Outline and blit in one pass on our own buffer: same look as p.outline without reading the canvas back. */
function flush(p) {
  if (X1 < X0) return; X0--; Y0--; X1++; Y1++; if (!image) { image = p.g.createImageData(W, W); img32 = new Uint32Array(image.data.buffer); }
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const i = y * W + x; let c = buf[i]; if (!c && ((x > 0 && buf[i - 1]) || (x < W - 1 && buf[i + 1]) || (y > 0 && buf[i - W]) || (y < W - 1 && buf[i + W]))) c = INK; img32[i] = PAL32[c]; }
  p.g.putImageData(image, 0, 0, X0, Y0, X1 - X0 + 1, Y1 - Y0 + 1);
}

export default { id: 'moss', size: { w: 40, h: 40 }, colours: { main: '#3465e2', light: '#a5d0ff', dark: '#1c2a86', accent: '#8cc63f' }, draw };
