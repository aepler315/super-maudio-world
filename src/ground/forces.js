// What the recording does to the ground. Turns the analysis into water, tide and blows, one value per step.
//   melody      where water rises: pitch slides the outlet along a seam, each note is a surge from it
//   bass        the level of the tide over the whole flat
//   percussion  a blow; the ground itself decides where it gives way (see water.js)
//   loudness    discharge. In silence the outlet stops, the tide falls and the ground dries.
// Each passage has its own seam, so a returning passage finds the channels it cut before.
import { clamp, hash } from '../core/math.js';

export const GW = 640, GH = 360, RATE = 60; // cells across and down, steps per second
const ASPECT = GW / GH;

/** Which way the land falls, from the balance of pitch classes round the circle of fifths. The frame is wide, so the fall stays within 40 degrees of its long side. */
function lie(A) {
  const chroma = Array(12).fill(0); for (const s of A.sections) s.chroma.forEach((c, k) => { chroma[k] += c * (s.t1 - s.t0) / A.dur; });
  let x = 0, y = 0; chroma.forEach((c, k) => { const an = Math.PI * 2 * (k * 7 % 12) / 12; x += c * Math.cos(an); y += c * Math.sin(an); });
  const r = Math.hypot(x, y) || 1, tilt = .7 * y / r, D = [Math.cos(tilt) * (x < 0 ? -1 : 1), Math.sin(tilt)];
  return { D, chroma, L: Math.abs(D[0]) * ASPECT / 2 + Math.abs(D[1]) / 2 };
}

/** Height of the ground before any weather: a shallow bay open downhill, with the unevenness of any natural surface. */
function bareGround({ D, chroma, L }, seed) {
  const lattice = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); k += seed; return (hash(i, j, k) * (1 - u) + hash(i + 1, j, k) * u) * (1 - v) + (hash(i, j + 1, k) * (1 - u) + hash(i + 1, j + 1, k) * u) * v - .5; };
  const out = new Float32Array(GW * GH), top = Math.max(...chroma) || 1;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const X = x / GH - ASPECT / 2, Y = y / GH - .5; let n = 0, am = 1, fr = 2.3; for (let k = 0; k < 7; k++) { n += lattice(X * fr + k * 7.3, Y * fr + k * 3.1, k) * am; am *= .5; fr *= 2.07; }
    const wx = X + lattice(X * 1.7, Y * 1.7, 20) * .5, wy = Y + lattice(X * 1.7, Y * 1.7, 21) * .5, u = wx * D[0] + wy * D[1], v = wy * D[0] - wx * D[1];
    let low = 0; for (let k = 0; k < 12; k++) low += (chroma[k] / top - .5) * Math.cos((1 + k % 4) * 1.9 * X + (1 + (k / 4 | 0)) * 2.3 * Y + k);
    out[y * GW + x] = 13 * (Math.hypot(Math.max(0, .6 * L - u), v * .8, .15) - .1) + 1.8 * n + .3 * low - 3.1;
  }
  return out;
}

/** Plain arrays only, so a worker can hand the result over. */
export function forcesOf(A) {
  const land = lie(A), { D, L } = land, { notes, bass, onsets, sections, dur } = A;
  const n = Math.ceil(dur * RATE) + 2, src = new Float32Array(n * 4), tide = new Float32Array(n), hits = new Float32Array(n * 2);
  const ms = notes.map(v => v.m).sort((a, b) => a - b), lo = ms[ms.length * .05 | 0], hi = ms[ms.length * .95 | 0];
  const CELL = .125, loud = new Float32Array(Math.ceil(dur / CELL) + 1); A.loud.forEach((v, f) => { const i = Math.min(loud.length - 1, Math.floor(f / A.fr / CELL)); if (v > loud[i]) loud[i] = Math.min(1, v); });
  const M = Math.abs(D[1]) * ASPECT / 2 + Math.abs(D[0]) / 2, up = (Math.abs(D[0]) > .35 ? -D[0] : -D[1]) > 0 ? 1 : -1; // higher notes lie further up the picture (or right, if the land falls down it)
  const outlet = (place, pitch) => { // seams lie across the slope, spread evenly over the land; pitch is the position along one
    const u = L * (-.78 + .56 * ((.35 + place * .7549) % 1)), v = M * 1.1 * ((.5 + place * .5698) % 1 - .5) + up * pitch * M * 1.15;
    return [clamp(u * D[0] - v * D[1] + ASPECT / 2, .12, ASPECT - .12) * GH, clamp(u * D[1] + v * D[0] + .5, .12, .88) * GH];
  };
  let ni = -1, bi = -1, si = 0, pos = null, run = 0, lev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE; while (ni + 1 < notes.length && notes[ni + 1].t <= t) ni++; while (bi + 1 < bass.length && bass[bi + 1].t <= t) bi++;
    const o = ni >= 0 ? notes[ni] : notes[0], b = bi >= 0 ? bass[bi] : null, vol = loud[Math.min(loud.length - 1, Math.floor(t / CELL))];
    const st = o ? Math.max(o.t, t - .5) : t; while (si < sections.length - 1 && sections[si].t1 <= st) si++; while (si > 0 && sections[si].t0 > st) si--;
    const want = outlet(sections[si] ? sections[si].place : 0, o ? clamp((o.m - lo) / (hi - lo || 1), -.1, 1.1) - .5 : 0);
    pos = pos ? pos.map((x, k) => x + (want[k] - x) * .3) : want;
    const age = ni >= 0 ? t - o.t : 0, on = ni >= 0 ? o.s * (age < o.d ? 1 : Math.exp(-(age - o.d) * 7)) * (.45 + 1.6 * Math.exp(-age * 9)) : 0;
    run += (on * (.35 + vol) - run) * .6;
    const ba = b ? t - b.t : 0, press = b ? b.s * Math.exp(-ba * 1.1 - Math.max(0, ba - b.d) * 2.5) * (1.25 - .5 * clamp((b.m - 28) / 32)) : 0;
    lev += Math.min(.02, (press - lev) * (press > lev ? .13 : .05)); // a sea cannot rise faster than this
    src.set([pos[0], pos[1], run * .06, .05 + (ni >= 0 ? .45 * o.s * Math.exp(-age * 9) : 0)], i * 4); tide[i] = -1.7 + 2.7 * lev + .4 * vol;
  }
  [onsets.kick, onsets.snare].forEach((list, k) => { for (const o of list) { const i = Math.min(n - 1, Math.max(0, Math.ceil(o.t * RATE))) * 2 + k; hits[i] = Math.max(hits[i], Math.min(1.2, Math.sqrt(o.s))); } });
  // A long recording works the ground more gently, so that every song ends with land still standing.
  return { dur, n, src, tide, hits, ground: bareGround(land, Math.abs(A.seed) % 9973), pace: clamp(Math.pow(150 / dur, .8), .22, 2.5), turns: sections.slice(1).map(s => s.t0) };
}
