// LAST LIGHT ON THE ESTUARY: felt piano, a bowed/breathed voice, one low drone.
// Every sample is synthesised here. Usage: node compose/last-light-on-the-estuary.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SR = 44100, TAU = Math.PI * 2, here = dirname(fileURLToPath(import.meta.url));
const WAV = join(here, '../../tools/last-light-on-the-estuary.wav'), MP3 = join(here, '../demos/last-light-on-the-estuary.mp3');
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, u) => a + (b - a) * u;
const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
const hz = m => 440 * 2 ** ((m - 69) / 12), dB = x => 10 ** (x / 20);
let seed = 90210; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const bi = () => rnd() * 2 - 1;
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = s => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return 12 * (+m[3] + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };

// ------------------------------------------------------------------ time: bars of uneven length, no two beats alike
// [beats, bpm at the bar line, seconds of extra waiting on the last beat]
const BARS = [null,
  /* the theme, alone      */ [5, 70, 0], [5, 75, .15], [5, 78, 0], [6, 71, .7],
  /* the theme looks up    */ [5, 73, 0], [5, 80, 0], [5, 79, 0], [6, 70, .5],
  /* the voice answers     */ [4, 69, 0], [4, 73, 0], [4, 74, 0], [5, 68, .35],
  /* the tide              */ [4, 76, 0], [4, 83, 0], [4, 90, 0], [4, 98, 0], [3, 103, 0], [3, 108, 0], [3, 104, 0], [3, 100, 0], [3, 86, .3], [3, 66, 0],
  /* what is left          */ [6, 62, .2], [6, 68, .2], [5, 70, 0], [5, 64, .35], [6, 60, .2], [6, 62, 0], [6, 58, .3], [8, 54, 0]];
const LEAD = 0.9, HOLD = 1.55, SILENCE = 1.6, CLIMAX = 22;   // seconds
const grid = []; let clock = LEAD, stopT = 0, backT = 0;
for (let b = 1; b < BARS.length; b++) {
  const [n, q, wait] = BARS[b], q2 = BARS[b + 1]?.[1] ?? 44, row = [];
  if (b === CLIMAX + 1) { stopT = clock + HOLD; clock = stopT + 0.62 + SILENCE; backT = clock; }
  for (let h = 0; h < n * 2; h++) {                           // half-beat grid
    row.push(clock); const u = h / (n * 2), breath = 1 + 0.07 * Math.cos(u * TAU) - 0.02, lean = (h & 1 ? -1 : 1) * (0.018 + 0.03 * rnd());
    clock += 30 / lerp(q, q2, u) * breath * (1 + lean + 0.035 * bi()) + (h >= n * 2 - 2 ? wait / 2 : 0);
  }
  row.push(clock); grid[b] = row;
}
const at = (bar, beat) => { while (bar < BARS.length - 1 && beat >= BARS[bar][0]) beat -= BARS[bar++][0]; const r = grid[bar], x = clamp(beat * 2, 0, r.length - 1.001), i = Math.floor(x); return lerp(r[i], r[i + 1], x - i); };
const END = at(30, 5) + 13.5, N = Math.ceil((END + 0.3) * SR);

// ------------------------------------------------------------------ score helpers
const notes = [], pedal = [];
// Piano line: "A4:1:50" is pitch(+pitch):beats:velocity. "-" rests. Chords roll upward.
function P(bar, beat, str, o = {}) {
  let v = o.v ?? 45; for (const tok of str.trim().split(/\s+/)) {
    const [p, d, vel] = tok.split(':'); const len = +(d ?? 1); if (vel) v = +vel;
    if (p !== '-') { const ps = p.split('+'), roll = (o.roll ?? 0.022) * (0.7 + 0.6 * rnd()), late = (o.late ?? 0) + 0.009 * bi();
      ps.forEach((s, i) => notes.push({ m: midi(s), t: at(bar, beat) + late + i * roll, key: at(bar, beat + len * 0.97), v: clamp((v + 3.2 * bi() - (ps.length > 1 && i < ps.length - 1 ? 5 : 0)) / 100, .04, 1) })); }
    beat += len;
  }
}
const lift = (bar, ...beats) => { for (const b of beats) pedal.push(at(bar, b) + 0.05); };
const lines = [];
// Sustained line: "A3:2:40" pitch:beats:loudness at the start of the note.
function S(bar, beat, str, o = {}) {
  const L = { n: [], ...o }; let v = 30; for (const tok of str.trim().split(/\s+/)) { const [p, d, vel] = tok.split(':'); if (vel) v = +vel; L.n.push({ m: midi(p), a: at(bar, beat), v: v / 100 }); beat += +(d ?? 1); }
  L.end = at(bar, beat); L.last = (o.to ?? v) / 100; lines.push(L);
}

// ------------------------------------------------------------------ THE PIECE
// Cell: a fifth up, a step back, a fall. It never lands on D until bar 27.
const M = { late: 0.024 };
P(1, 0, 'A4:1:34 E5:1.5:47 D5:.5:37 B4:2:33', M);                 P(1, 1, 'G2+D3:.75:30 B3:3:24');
P(2, 0, 'A4:1:35 E5:1:48 D5:.5:38 F#5:.5:43 E5:2:40', M);          P(2, 1, 'F#2+C#3:.75:31 A3:1.25:24 E3:2:22');
P(3, 0, 'B4:1:38 F#5:1.5:54 E5:.5:44 D5:2:40', M);                 P(3, 1, 'E2+B2:.75:34 G3:1.25:27 F#3:2:23');
P(4, 0, 'C#5:.5:36 D5:.5:39 C#5:1:43 A4:.5:32 B4:3.5:37', M);       P(4, 1, 'A2+E3:1.5:30 G3:1:22 E3:1.5:19');
lift(1, 1); lift(2, 1); lift(3, 1); lift(4, 1);
P(5, 0, 'A4:1:37 E5:1.25:51 D5:.75:42 B4:.5:34 C#5:.5:36 D5:1:39', M); P(5, 1, 'B2+F#3:.75:34 D4:1.25:26 A3:2:23');
P(6, 0, 'A4:1:39 E5:.75:50 F#5:.25:48 A5:2:62 F#5:1:47', M);        P(6, 1, 'A2+F#3:.5:36 D4:1.5:28 E4:1:29 D4:1:25');
P(7, 0, 'G5:1:55 F#5:.5:49 E5:.16:44 F#5:.14:36 E5:.2:41 D5:1:44 B4:1:37 A4:1:34', M);   P(7, 0, 'G2+D3:.5:38 B3:1.5:29 F#2:1:31 C#3:.5:24 A3:1.5:24');
P(8, 0, 'G4:1:33 B4:1:36 F#5:.75:44 E5:3.25:41', M);                P(8, 0, 'E2+B2:.75:35 G3:1.25:25 A2+E3:1:30 G3:.5:20 D4:2.5:19');
lift(5, 1); lift(6, 1); lift(7, 0, 2); lift(8, 0, 2);
S(8, 2, 'B3:1.5:12 A3:4.5:39', { to: 10, air: 1, gain: .8, pan: -.16 });   // the voice wakes under the held E

// The voice takes the cell a register lower; the piano only comments.
S(9, 0, 'A3:1:27 E4:1.5:52 D4:.5:44 B3:1:36 A3:1:33 E4:.5:48 F#4:.5:54 A4:2:66 G4:1:60 F#4:.5:54 E4:.5:48 B3:2:36', { to: 20, air: .55, gain: 1, pan: -.16, lead: 1 });
S(12, 0, 'C#4:1:34 E4:1:46 C#4:3:42', { to: 12, air: .6, gain: .95, pan: -.16, lead: 1 });
P(9, 0, 'B2:.5:33 F#3:.5:24 C#4:.5:26 D4:.5:23 F#4:.5:22 -:.5 F#5:.5:33 C#6:.5:40');
P(10, 0, 'G2:.5:34 D3:.5:25 A3:.5:27 B3:.5:23 D4:1:22 D6:.5:41 C#6:.25:36 B5:.25:34');
P(11, 0, 'E2:.5:35 B2:.5:26 F#3:.5:27 G3:.5:24 B3:.5:23 D4:.5:23 G5:.5:35 F#5:.5:37');
P(12, 0, 'F#2:.5:33 C#3:.5:25 A3:.5:26 E4:1.5:24 B5:.5:33 A5:.5:36 E5:1:32');
lift(9, 0); lift(10, 0); lift(11, 0); lift(12, 0);

// The tide: over one low A the bass climbs by step and the cell's leap widens, 5th to 6th to 7th.
const arp = (bar, beats, div, ns, v0, v1, o = {}) => { const a = ns.split(' '), k = beats * div; for (let i = 0; i < k; i++) { const acc = i % div === 0 ? 4 : i % 2 ? -3 : 0; P(bar, i / div, `${a[i % a.length]}:${1.4 / div}:${lerp(v0, v1, i / k) + acc}`, o); } lift(bar, 0); };
arp(13, 4, 2, 'G2 D3 A3 B3 D4 B3 A3 D3', 33, 38);                    P(13, 0, 'A4:1:42 E5:1.5:56 D5:.5:47 B4:1:44', M);
arp(14, 4, 2, 'A2 E3 B3 D4 G4 D4 B3 E3', 38, 44);                    P(14, 0, 'B4:1:49 F#5:1.5:62 E5:.5:52 D5:1:50', M);
arp(15, 4, 3, 'B2 F#3 C#4 D4 F#4 D4 C#4 F#3 D4 F#4 C#4 D4', 41, 48);  P(15, 0, 'C#5:1:55 A5:1.5:69 G5:.5:58 F#5:1:57', M);
arp(16, 4, 3, 'C#3 G3 B3 E4 G4 E4 B3 G3 E4 B4 G4 E4', 46, 54);        P(16, 0, 'D5:1:61 B5:1.5:75 A5:.5:64 G5:1:63', M);
arp(17, 3, 4, 'D3 A3 D4 F#4 A4 F#4 D4 A3 F#4 D4 A3 D4', 30, 50);      P(17, 0, 'E5:.5:44 C#6:1.25:63 B5:.5:56 A5:.75:59', M);
arp(18, 3, 4, 'E3 B3 D4 G4 B4 G4 D4 B3 G4 D4 B3 D4', 55, 62);         P(18, 0, 'F#5:.5:70 F#5+D6:1:85 G5:.5:73 G5+E6:1:87', M);
arp(19, 3, 4, 'F2 C3 A3 E4 A4 E4 C4 A3 C4 E4 A4 C4', 61, 68);         P(19, 0, 'A5:.5:75 A5+E6:1.25:90 F5+D6:.5:80 E5+C6:.75:78', M);
arp(20, 3, 4, 'G2 D3 Bb3 E4 G4 E4 D4 Bb3 D4 E4 G4 D4', 66, 73);       P(20, 0, 'A5:.5:79 A5+E6:.75:93 G5+D6:.25:82 E5+C6:.5:84 D5+Bb5:.5:83 G5+D6:.5:88', M);
arp(21, 3, 4, 'A1 A2 G3 C#4 G4 Bb4 G4 E4 C#4 E4 G4 Bb4', 72, 86);      P(21, 0, 'A5:.5:84 A5+F6:1:96 G5+E6:.5:90 F5+D6:.5:90 E5+C#6:.5:93', M);
P(22, 0, 'Bb1+Bb2+F3:3:100', { roll: .012 }); P(22, 0, 'D4+A4+D5+A5+E6:3:100', { roll: .018, late: .03 });
P(22, .5, 'F4:.2:74 A4:.2:76 D5:.2:78 E5:.2:80 F4:.2:78 A4:.2:80 D5:.2:82 E5:.2:84 A5:.2:88 D6:.2:91 E6:.2:94 A6:.25:100'); P(22, 2, 'Bb1+F2:1:90'); lift(22, 0);
S(13, 0, 'G3:4:16 A3:4:28 B3:4:38 C#4:4:52 D4:3:38 E4:3:60 F4:3:72 G4:3:78 G4:3:86 F4:3:104', { to: 112, sec: 1, pan: .42, gain: .72 });
S(14, 0, 'B3:4:12 D4:4:34 E4:4:50 F#4:3:36 G4:3:60 A4:3:73 Bb4:3:80 Bb4:3:88 A4:3:104', { to: 112, sec: 1, pan: .2, gain: .68 });
S(15, 0, 'F#4:4:14 G4:4:46 A4:3:36 B4:3:60 C5:3:74 D5:3:80 C#5:3:90 D5:3:104', { to: 112, sec: 1, pan: -.34, gain: .66 });
S(21, 0, 'A2:3:60 Bb2:3:104', { to: 112, sec: 1, pan: .5, gain: .55 });
S(17, 0, 'E5:.5:24 C#6:1.25:48 B5:.5:52 A5:.75:52 F#5:.5:50 D6:1:64 G5:.5:60 E6:1:70 A5:.5:62 E6:1.25:78 D6:.5:76 C6:.75:74 A5:.5:74 E6:.75:86 D6:.25:82 C6:.5:80 Bb5:.5:80 D6:.5:84 A5:.5:84 F6:1:96 E6:.5:93 D6:.5:92 C#6:.5:95 D6:.5:100 E6:2.5:104', { to: 114, sec: 1, pan: -.12, gain: .68, lead: 1 });

// Silence. Then the same four notes, with the B-flat the storm left behind; the bass walks G F# E Eb D.
P(23, 0, 'A4:1.25:31 E5:1.75:44 D5:.75:35 Bb4:2.25:37', M);         P(23, 1.25, 'G2+D3:1:31 Bb3:3.5:25');
P(24, 0, 'A4:1:32 E5:1.25:44 D5:.5:35 F#5:.75:43 E5:2.5:39', M);     P(24, 1, 'F#2+D3:1:28 A3:1.5:21 E3:2.5:18');
P(25, 0, 'B4:1:34 F#5:1.5:48 E5:.75:39 D5:1.75:37', M);             P(25, 1, 'E2+B2:1:29 G3:3:21');
P(26, 0, 'A4:1:33 D5:1.5:44 C5:.5:36 Bb4:2:35', M);                 P(26, 1, 'Eb2+Bb2:1:30 G3:1:21 D4:2:19');
P(27, 0, 'A4:1:32 E5:1.75:46 D5:3.25:43', M);                       P(27, 2.75, 'D2+A2:1:31 F#3:2.25:23');
P(28, 1.5, 'G3:.75:23 Bb3:.75:25 D4:3:28'); P(28, 4.5, 'A3:1.5:17');
P(29, 1, 'A5:1.25:28 E6:1.75:33 D6:2:27', M); P(29, 4, 'D3+A3:2:18');
P(30, 1, 'A4:2:30 D5:4:31', M); P(30, 3, 'D2+D3:4:22', { late: -.03 });
lift(23, 1.25); lift(24, 1); lift(25, 1); lift(26, 1); lift(27, .02, 2.75); lift(28, 1.5, 4.5);
S(24, 3, 'A3:3:4 B3:5:32 Bb3:5:38 A3:3:36 F#4:3:44 G4:2:42 F4:.5:36 D4:1:32 Bb3:1:36 A3:4:34', { to: 0, air: .7, gain: 1.15, pan: -.16, lead: 1 });
notes.sort((a, b) => a.t - b.t); pedal.sort((a, b) => a - b);

// ------------------------------------------------------------------ buses
const bus = () => [new Float32Array(N), new Float32Array(N)];
const piano = bus(), voice = bus(), strings = bus(), low = bus();

// Felt piano: modal strings. Each partial is a pair of decaying rotators (fast vertical, slow horizontal) that beat; the felt sets brightness.
const board = f => { let g = 0; for (const [c, w, a] of [[98, .35, 2.2], [185, .28, 1.6], [330, .22, -1.4], [520, .3, 1.5], [1150, .3, -2], [1900, .35, 1.6], [3100, .4, -2.4]]) { const d = Math.log2(f / c) / w; g += a * Math.exp(-d * d); } return dB(g); };
const TMP = 16 * SR, nl = new Float32Array(TMP), nr = new Float32Array(TMP);
function strike({ m, t, key, v }) {
  const f0 = hz(m), i0 = Math.round(t * SR), up = pedal.find(p => p > t + 0.09 && p > key - 0.03) ?? 1e9, off = m > 90 ? 1e9 : Math.max(key, up);
  const cut = t > stopT ? 1e9 : stopT, T0 = clamp(19 * 2 ** (-(m - 40) / 20), 2, 20), B = 0.00028 * 2 ** ((m - 57) / 11), len = Math.min(TMP, N - i0, Math.ceil((Math.min(off + 1.1, cut + .9, t + T0) - t) * SR));
  if (len < 10) return; nl.fill(0, 0, len); nr.fill(0, 0, len);
  const bright = 420 + 5200 * v ** 1.7 + f0 * (.55 + .7 * v), level = 0.30 * v ** 1.55 * 2 ** (-(m - 60) / 60), pan = clamp((m - 64) / 66, -.26, .5), x0 = 0.118 + .01 * bi();
  for (let n = 1; n < 46; n++) {
    const f = n * f0 * Math.sqrt(1 + B * n * n); if (f > 11000) break;
    const a = level * (0.25 + Math.abs(Math.sin(Math.PI * n * x0)) * 1.4) / (n ** .72) * Math.exp(-(f - f0) / bright) * board(f) * (.82 + .36 * rnd()); if (a < 2.5e-6) continue;
    const T = T0 / (1 + .22 * (n - 1) + (f / 2700) ** 1.5), det = .00022 + .0003 * rnd();
    for (let s = 0; s < 2; s++) {
      const w = TAU * f * (1 + (s ? det : -det)) / SR, r = Math.exp(-6.9 / ((s ? T * 1.25 : T * .36) * SR)), g = a * (s ? .5 : .56), L = Math.min(len, Math.ceil(Math.log(3e-6 / g) / Math.log(r))); if (!(L > 0)) continue;
      const cr = Math.cos(w) * r, ci = Math.sin(w) * r, ph = Math.PI * bi(), pw = .9 * bi() * Math.min(1, f / 500), gl = Math.cos((pan + 1) * Math.PI / 4 + .1 * bi()) * 1.35, gr = Math.sin((pan + 1) * Math.PI / 4 + .1 * bi()) * 1.35, rc = gr * Math.cos(pw), rs = gr * Math.sin(pw);
      let x = g * Math.sin(ph), y = g * Math.cos(ph);
      for (let i = 0; i < L; i++) { nl[i] += x * gl; nr[i] += x * rc + y * rs; const q = x * cr + y * ci; y = y * cr - x * ci; x = q; }
    }
  }
  // hammer felt, key bed and case: noise into three short wooden modes
  const modes = [[92, .045, 1], [214, .028, .6], [610 + m * 6, .012, .34 + v * .3]].map(([f, d, g]) => { const r = Math.exp(-1 / (d * SR)), c = 2 * r * Math.cos(TAU * f / SR); return { c, r2: r * r, g: g * (1 - r) * 2.2, a: 0, b: 0 }; }), nk = Math.min(len, 9000), kv = .035 * (.25 + v), nd = .0035 + .004 * (1 - v), kp = pan * .4;
  for (let i = 0; i < nk; i++) { const e = Math.exp(-i / (nd * SR)) * bi(); let s = 0; for (const q of modes) { const y = q.g * e + q.c * q.a - q.r2 * q.b; q.b = q.a; q.a = y; s += y; } nl[i] += s * kv * (1 - kp); nr[i] += s * kv * (1 + kp); }
  const atk = (.0022 + .0065 * (1 - v)) * SR, io = (off - t) * SR, ic = (cut - t) * SR, rel = Math.exp(-1 / ((.09 + .10 * clamp((62 - m) / 30)) * SR)), rc = Math.exp(-1 / (.13 * SR)); let g = 1;
  const [L, R] = piano; for (let i = 0; i < len; i++) { if (i > io) g *= rel; if (i > ic) g *= rc; const e = (i < atk ? .5 - .5 * Math.cos(Math.PI * i / atk) : 1) * g * Math.min(1, (len - i) / 400); L[i0 + i] += nl[i] * e; R[i0 + i] += nr[i] * e; }
  if (off < cut && off < END - 9) { const j = Math.round(off * SR), ka = .0045 + .004 * rnd(); let q = 0, q2 = 0; for (let i = 0; i < 3500 && j + i < N; i++) { q += .05 * (bi() - q); q2 += .05 * (q - q2); const e = q2 * ka * Math.sin(Math.PI * i / 3500) * 4; L[j + i] += e; R[j + i] += e * .8; } }
}

// Resonator for bodies and breath (constant-peak band-pass).
class BP { constructor(f, q) { this.set(f, q); this.x1 = this.x2 = this.y1 = this.y2 = 0; } set(f, q) { const w = TAU * f / SR, al = Math.sin(w) / (2 * q), a = 1 + al; this.b = al / a; this.a1 = -2 * Math.cos(w) / a; this.a2 = (1 - al) / a; } p(x) { const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; return this.y1 = y; } }

// Bowed / breathed voice: anti-aliased stick-slip wave whose edge softens with bow speed, bow noise locked to the cycle, wooden body modes, late vibrato, real portamento.
function bow(L, player, out, count) {
  const { n: ev, end, last, lead = 0, air = .22, gain = 1, pan = 0, sec = 0 } = L, det = sec ? [0, 5.5, -6.5, 10][player] : 0, lag = sec ? .012 + .03 * rnd() * player : 0;
  const t0 = ev[0].a + lag, atk = sec ? 1.1 : .55, rel = last < .02 ? .25 : sec ? .4 : .75, i0 = Math.round((t0 - .02) * SR), i1 = Math.min(N, Math.round((end + rel) * SR)), hold = sec && end > at(22, 2) ? stopT : 1e9;
  const vr = 5.05 + .5 * rnd(), vp = rnd() * TAU, body = [[245, 2.2, sec ? .7 : .45], [430, 2.6, sec ? .8 : .42], [790, 2.4, sec ? .8 : 1.15], [1380, 2.6, sec ? .8 : 1.1], [2450, 2.2, .85], [3500, 2, .55]].map(([f, q, g]) => [new BP(f * (1 + .05 * bi()), q), g]), br = [new BP(900, 1.2), new BP(2700, 1.4)];
  const p = clamp(pan + (sec ? .16 * (player - 1) : 0), -.8, .8), gl = Math.cos((p + 1) * Math.PI / 4), gr = Math.sin((p + 1) * Math.PI / 4), wide = new Float32Array(1024), wd = 260 + 170 * player;
  let ph = rnd(), k = 0, lp = 0, lp2 = 0, dr = 0, dn = 0, trem = 0, f = hz(ev[0].m), amp = 0, mCur = ev[0].m, co = .1, br0 = 0;
  for (let i = i0, c = 0; i < i1; i++, c++) {
    const t = i / SR - lag;
    if (!(c & 31)) {
      while (k < ev.length - 1 && t >= ev[k + 1].a - .03) k++;
      const e = ev[k], nx = ev[k + 1], u = clamp((t - e.a) / ((nx?.a ?? end) - e.a)), long = (nx?.a ?? end) - e.a;
      mCur += (e.m - mCur) * (1 - Math.exp(-32 / SR / (lead && !sec ? .038 : .024)));
      dr += .02 * (bi() - dr); dn += .006 * (bi() - dn);
      const vib = smooth((t - e.a - .28) / .7) * (sec ? .13 : .17) * (.45 + e.v) * Math.sin(TAU * (vr + .5 * dn) * t + vp);
      f = hz(mCur + vib + det / 100 + dr * .25);
      const arc = 1 + (long > 1 ? .16 : .08) * Math.sin(Math.PI * u) * (sec ? .5 : 1), v = lerp(e.v, nx?.v ?? last, smooth(u)) * arc;
      const change = nx || u < 1 ? 1 - .2 * Math.exp(-Math.abs(t - e.a) / .045) * (k ? 1 : 0) : 1, target = v ** 1.45 * change * (1 + .5 * dn) * smooth((t - ev[0].a + .02) / atk) * (t > end ? smooth(1 - (t - end) / rel) : 1);
      amp = target; trem = v; co = 1 - Math.exp(-TAU * (700 + f * 1.3 + (sec ? 9000 : 6800) * v ** 1.45) / SR);
    }
    const inc = f / SR; ph += inc; if (ph >= 1) ph -= 1;
    let saw = 2 * ph - 1; if (ph < inc) { const q = ph / inc; saw -= q + q - q * q - 1; } else if (ph > 1 - inc) { const q = (ph - 1) / inc; saw -= q * q + q + q + 1; }
    const nz = bi(), src = saw * (1 - air * .45) + nz * (.05 + .16 * air) * (ph < .28 ? 1.5 : .5);
    lp += co * (src - lp); lp2 += co * (lp - lp2); let y = lp2 * (sec ? .26 : .17); for (const [q, g] of body) y += q.p(lp2) * g;
    br0 = br[0].p(nz) * .5 + br[1].p(nz) * .22;
    y = (y + br0 * air * (.5 + .4 * (1 - trem))) * amp * gain / Math.sqrt(count) * .34; if (t > hold) y *= Math.exp(-(t - hold) / .11);
    wide[c & 1023] = y; const w = wide[(c - wd) & 1023]; out[0][i] += (y * .86 + w * .3) * gl; out[1][i] += (y * .86 - w * .3) * gr;
  }
  if (!sec && air > .4) { const j = Math.round((t0 - .62) * SR), a = new BP(1500, .9), b = new BP(3300, 1.2); for (let i = 0; i < .6 * SR; i++) { const u = i / (.6 * SR), z = bi(), y = (a.p(z) + .5 * b.p(z)) * .03 * gain * u * u * smooth((1 - u) * 5); if (j + i >= 0) { out[0][j + i] += y * gl; out[1][j + i] += y * gr; } } }
}

// The drone: one bowed low string, partials breathing separately. Late arrival on A, slips to Bb at the top, comes home to D.
function drone(from, to, pitch, env) {
  const H = 18, st = Array.from({ length: H }, (_, h) => ({ a: (h === 0 ? .55 : h === 1 ? .8 : h === 2 ? .95 : 1.75 / (h + .6)) , r: .05 + .13 * rnd(), p: rnd() * TAU, q: rnd() * TAU, d: rnd() * .7 - .35, x: 0, y: 0 }));
  let ph = 0, z1 = 0, z2 = 0; const g = new Float32Array(H), dg = new Float32Array(H);
  for (let i = Math.round(from * SR), c = 0; i < Math.min(N, to * SR); i++, c++) {
    const t = i / SR; if (!(c & 63)) { const e = env(t); st.forEach((s, h) => { const tgt = e * s.a * (.62 + .38 * Math.sin(TAU * s.r * t + s.q)) * Math.exp(-h * (.24 - .17 * clamp(e))); dg[h] = (tgt - g[h]) / 64; }); }
    ph += hz(pitch(t)) / SR; if (ph > 4096) ph -= 4096; let l = 0, r = 0;
    for (let h = 0; h < H; h++) { g[h] += dg[h]; const w = TAU * ph * (h + 1) + st[h].p, s = Math.sin(w), q = h < 2 ? 0 : st[h].d; l += g[h] * s * (1 - q); r += g[h] * Math.sin(w + (h < 2 ? .15 : .8 * st[h].d * 3)) * (1 + q); }
    const nzb = bi(); z1 += .03 * (nzb - z1); z2 += .03 * (z1 - z2); const n = z2 * g[1] * 1.3 * (1 + .6 * Math.sin(TAU * ph)); low[0][i] += (l + n) * .085; low[1][i] += (r + n) * .085;
  }
}

// ------------------------------------------------------------------ hall: 4 input diffusers into an 8-line feedback delay network, plus early reflections
function hall(inL, inR, wetL, wetR, { t60 = 3.4, damp = 5200, pre = .028 }) {
  const len = [1433, 1601, 1867, 2053, 2251, 2399, 2687, 2939].map(x => Math.round(x * 1.42)), SZ = 8192, d = len.map(() => new Float32Array(SZ)), lpS = new Float64Array(8), hpS = new Float64Array(8), o = new Float64Array(8), gn = len.map(x => 10 ** (-3 * x / SR / t60));
  const ap = [[229, .7], [613, .68], [173, .65], [811, .6]].map(([n, g]) => ({ n, g, a: new Float32Array(n), b: new Float32Array(n), i: 0 })), pd = [new Float32Array(16384), new Float32Array(16384)], PS = 16383, pn = Math.round(pre * SR);
  const er = [[.0113, .5, .1], [.0191, .12, .46], [.0277, .38, .2], [.0371, .16, .36], [.0483, .26, .12], [.0617, .1, .24]].map(([t, l, r]) => [Math.round(t * SR), l, r]), c = 1 - Math.exp(-TAU * damp / SR), silA = Math.round((stopT + .62) * SR), silB = Math.round(backT * SR) - 2;
  for (let i = 0; i < N; i++) {
    if (i === silA) { for (const x of [...d, ...pd]) x.fill(0); lpS.fill(0); hpS.fill(0); for (const a of ap) { a.a.fill(0); a.b.fill(0); } } if (i > silA && i < silB) continue;
    const w = i & PS; pd[0][w] = inL[i]; pd[1][w] = inR[i]; let l = pd[0][(i - pn) & PS], r = pd[1][(i - pn) & PS], el = 0, erR = 0;
    for (const [n, a, b] of er) { const x = pd[0][(i - n) & PS], y = pd[1][(i - n - 37) & PS]; el += x * a + y * b * .5; erR += y * a + x * b * .5; }
    for (const a of ap) { const j = a.i, x = a.a[j], y = a.b[j], u = l + a.g * x, v = r + a.g * y; l = x - a.g * u; r = y - a.g * v; a.a[j] = u; a.b[j] = v; a.i = (j + 1) % a.n; }
    let sum = 0; for (let k = 0; k < 8; k++) { const m = len[k] + 9 * Math.sin(i * TAU * (.31 + k * .083) / SR + k), q = Math.floor(m), fr = m - q, x = d[k][(i - q) & 8191] * (1 - fr) + d[k][(i - q - 1) & 8191] * fr; lpS[k] += c * (x - lpS[k]); hpS[k] += .0045 * (lpS[k] - hpS[k]); o[k] = (lpS[k] - .35 * hpS[k]) * gn[k]; sum += o[k]; }
    sum *= .25; for (let k = 0; k < 8; k++) d[k][i & 8191] = o[(k + 1) & 7] - sum + (k & 1 ? r : l) * (k & 2 ? .5 : -.5);
    wetL[i] = (o[0] - o[2] + o[4] - o[6] + .3 * o[1]) * .62 + el * .55; wetR[i] = (o[1] - o[3] + o[5] - o[7] + .3 * o[0]) * .62 + erR * .55;
  }
}

// ------------------------------------------------------------------ render
const t00 = Date.now(), log = (...a) => console.log(((Date.now() - t00) / 1000).toFixed(1).padStart(5) + 's', ...a);
for (const n of notes) strike(n); log(notes.length, 'piano notes');
for (const L of lines) { const c = L.sec ? 3 : 1; for (let p = 0; p < c; p++) bow(L, p, L.sec ? strings : voice, c); } log(lines.length, 'sustained lines');
const dA = at(12, 1), dB1 = at(22, 0), dD = at(26, 4);
drone(dA, stopT + .8, t => lerp(33, 34, smooth((t - dB1 + .12) / .2)), t => (.20 + .24 * smooth((t - dA) / 5) + .70 * smooth((t - at(14, 0)) / (dB1 - at(14, 0))) ** 1.3) * smooth((t - dA) / 3) * (t > stopT ? Math.exp(-(t - stopT) / .11) : 1));
drone(dD, END, () => 26, t => .46 * smooth((t - dD) / 5.5) * (1 - smooth((t - at(29, 3)) / (END - 1.5 - at(29, 3)))) ** 1.4);
log('drone');

const mix = bus(), send = bus(), wet = bus(), MIX = [[piano, 1.0, .42], [voice, 1.15, .6], [strings, .92, .46], [low, .95, .14]];
for (const [b, g, s] of MIX) for (let c = 0; c < 2; c++) for (let i = 0; i < N; i++) { mix[c][i] += b[c][i] * g; send[c][i] += b[c][i] * s; }
hall(send[0], send[1], wet[0], wet[1], {}); log('hall');
// Room and instruments end together at the stop: 0.62 s of falling air, then true zero until the theme returns.
const a0 = stopT * SR, a1 = (stopT + .62) * SR, b0 = (backT - .03) * SR;
for (let i = 0; i < N; i++) { const g = i < a0 ? 1 : i < a1 ? (.5 + .5 * Math.cos(Math.PI * (i - a0) / (a1 - a0))) ** 1.6 : i < b0 ? 0 : 1, f = 1 - smooth((i / SR - (END - 9)) / 8.9); for (let c = 0; c < 2; c++) mix[c][i] = (mix[c][i] + wet[c][i]) * g * f; }

// ------------------------------------------------------------------ master: subsonic filter, glue compression, loudness, soft clip, look-ahead limiter
const hpc = Math.exp(-TAU * 24 / SR); for (const x of mix) for (let pass = 0; pass < 2; pass++) { let y = 0, p = 0; for (let i = 0; i < N; i++) { const v = x[i]; y = hpc * (y + v - p); p = v; x[i] = y; } }
function lufs(x) { const k = x.map(s => { let o = s; for (const [b0, b1, b2, a1, a2] of [[1.5308412300503478, -2.6509799951547297, 1.169079079921587, -1.6636551132560204, .7125954280732254], [1, -2, 1, -1.9891696736297957, .9891990357870394]]) { const r = new Float32Array(N); let p = 0, q = 0, u = 0, v = 0; for (let i = 0; i < N; i++) { const z = o[i], y = b0 * z + b1 * p + b2 * q - a1 * u - a2 * v; q = p; p = z; v = u; u = y; r[i] = y; } o = r; } return o; });
  const H = 4410, z = []; for (let i = 0; i + 4 * H < N; i += H) { let e = 0; for (const s of k) for (let j = i; j < i + 4 * H; j += 2) e += s[j] * s[j]; z.push(e / (2 * H)); } const L = e => -.691 + 10 * Math.log10(e + 1e-12), mean = a => a.reduce((p, q) => p + q, 0) / a.length, g1 = z.filter(e => L(e) > -70), th = L(mean(g1)) - 10; return L(mean(g1.filter(e => L(e) > th))); }
const TARGET = -17.5, gainTo = x => { const g = dB(TARGET - lufs(x)); for (const s of x) for (let i = 0; i < N; i++) s[i] *= g; };
gainTo(mix); { let env = 0; const at1 = 1 - Math.exp(-1 / (.03 * SR)), rl = 1 - Math.exp(-1 / (.45 * SR)); for (let i = 0; i < N; i++) { const e = (mix[0][i] ** 2 + mix[1][i] ** 2) * .5; env += (e > env ? at1 : rl) * (e - env); const l = 10 * Math.log10(env + 1e-9), over = l + 24, gr = over <= -4 ? 0 : over < 4 ? (over + 4) ** 2 / 16 : over, g = dB(-gr * .3); mix[0][i] *= g; mix[1][i] *= g; } }
gainTo(mix);
{ const ceil = dB(-1.6), LA = Math.round(.006 * SR), need = new Float32Array(N + LA); for (const s of mix) for (let i = 0; i < N; i++) { const a = Math.abs(s[i]), k = .62; s[i] = a < k ? s[i] : Math.sign(s[i]) * (k + (1.05 - k) * Math.tanh((a - k) / (1.05 - k))); }
  for (let i = 0; i < N; i++) need[i] = Math.min(1, ceil / (Math.max(Math.abs(mix[0][i]), Math.abs(mix[1][i])) + 1e-9)); let g = 1; const gs = new Float32Array(N), r = 1 - Math.exp(-1 / (.12 * SR)); const dq = []; let hd = 0;
  for (let i = 0; i < N + LA; i++) { while (dq.length > hd && need[dq[dq.length - 1]] >= (need[i] || 1)) dq.pop(); dq.push(i); if (dq[hd] < i - LA) hd++; if (i >= LA) { const m = need[dq[hd]] || 1; g = m < g ? m : g + r * (m - g); gs[i - LA] = g; } }
  let mn = 1; for (let i = 0; i < N; i++) { mn = Math.min(mn, gs[i]); mix[0][i] *= gs[i]; mix[1][i] *= gs[i]; } log('limiter max reduction', (20 * Math.log10(mn)).toFixed(1), 'dB'); }

const buf = Buffer.alloc(44 + N * 4); buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) for (let c = 0; c < 2; c++) { const x = mix[c][i] * 32767; buf.writeInt16LE(clamp(Math.round(Math.abs(x) < .3 ? 0 : x + (rnd() - rnd()) * .5), -32768, 32767), 44 + i * 4 + c * 2); }
mkdirSync(dirname(WAV), { recursive: true }); mkdirSync(dirname(MP3), { recursive: true }); writeFileSync(WAV, buf);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', WAV, '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=Last Light on the Estuary', MP3]);
log('done', (N / SR).toFixed(1) + ' s of music'); if (process.argv.includes('--times')) { console.log('bars', grid.map((r, i) => i + ':' + r?.[0].toFixed(1)).filter(Boolean).join(' ')); console.log('stop', stopT.toFixed(2), 'back', backT.toFixed(2)); }
if (process.argv.includes('--stems')) { for (const [n, b] of Object.entries({ piano, voice, strings, low, wet })) console.log(n.padEnd(8), grid.slice(1).map(r => { const a = Math.floor(r[0] * SR), z = Math.min(N, Math.floor(r[r.length - 1] * SR)); let e = 0; for (let i = a; i < z; i++) e += b[0][i] ** 2 + b[1][i] ** 2; return (10 * Math.log10(e / (z - a) / 2 + 1e-10)).toFixed(0); }).join(' ')); }
