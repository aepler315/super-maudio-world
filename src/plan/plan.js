// From analysis to a complete performance: places, history, three choreographies, the Refrain and the camera.
import { clamp, lerp, smooth, hash, locate, quantile, mod } from '../core/math.js';
import { BODY, CAST, terrainY, railY, groundY, segX, glideShape, at, actor } from './motion.js';
import { buildPlaces, planRefrain, overChasm, growthStage, locateNum } from './world.js';
import { planCamera } from './camera.js';

export async function planShow(A, progress = () => {}, breathe = async () => {}) {
  const show = { dur: A.dur, seed: A.seed, silent: A.silent, ending: A.ending, climax: A.climax, key: A.key, mode: A.mode, meter: A.meter, period: A.period, pulse: A.pulse, metric: A.metric, places: [], sections: [], cast: { pip: [], moss: [], wren: [] }, events: [], hits: A.hits, silences: A.silences, character: A.character };
  const bt = A.beats, bpos = t => { const i = locateNum(bt, t); return i + clamp((t - bt[i]) / Math.max(0.05, (bt[i + 1] ?? bt[i] + A.period) - bt[i])); };
  show.beats = Float32Array.from(bt.filter(b => b >= 0 && b <= A.dur));
  show.env = A.loud; show.fr = A.fr;
  show.loud = Float32Array.from({ length: 1200 }, (_, i) => { const a = Math.floor((i / 1200) * A.loud.length), b = Math.max(a + 1, Math.floor(((i + 1) / 1200) * A.loud.length)); let m = 0; for (let f = a; f < b; f++) m = Math.max(m, A.loud[f] || 0); return Math.min(1, m); });
  buildPlaces(show, A, bpos);

  /* Time to distance. The same beat of the same passage is always the same spot on the map. */
  const HZ = 60, NT = Math.ceil(A.dur * HZ) + 2, X = new Float32Array(NT);
  A.sections.forEach((s, i) => {
    const pl = show.places[s.place], a = Math.floor(s.t0 * HZ), b = Math.min(NT, Math.ceil(s.t1 * HZ) + 1), b0 = bpos(s.t0), n = b - a, raw = new Float32Array(n), pre = new Float64Array(n + 1), w = A.metric ? 26 : 4;
    for (let j = 0; j < n; j++) { const t = Math.min(s.t1, (a + j) / HZ), q = A.metric ? bpos(t) - b0 : (t - s.t0) / A.period; raw[j] = pl.in + clamp(q, 0, pl.beats) * pl.unit; pre[j + 1] = pre[j] + raw[j]; }
    for (let j = 0; j < n; j++) { const k = Math.min(w, j, n - 1 - j); X[a + j] = (pre[j + k + 1] - pre[j - k]) / (2 * k + 1); }
    if (i === A.sections.length - 1) for (let j = b; j < NT; j++) X[j] = X[b - 1];
    const D = A.sections[i + 1] ? clamp(A.period * (A.period < 0.42 ? 4 : 3), 1.15, Math.min(2.3, Math.max(0.5, (s.t1 - s.t0) * 0.34))) : 0;
    show.sections.push({ ...s, i, D, dep: s.t1 - D, x0: pl.in, kit: pl.kit, name: pl.name, colours: pl.colours, sets: [], star: null });
  });
  show.X = X;
  // At a boundary two places share an instant, so positions are always asked for on behalf of a section.
  const Xt = t => { const q = clamp(t * HZ, 0, NT - 1.001), i = q | 0, d = X[i + 1] - X[i]; return Math.abs(d) > 60 ? X[i] : X[i] + d * (q - i); };
  pickRide(show, A);
  { const s = show.sections[show.sections.length - 1], e = Math.max(s.t0 + 0.5, Math.min(A.dur - 0.05, A.ending.t || A.dur)), lead = Math.min(6, (e - s.t0) * 0.45); show.finale = { t: e, t0: e - lead, x: Xt(e), w: A.ending.type === 'fade' ? 0.8 : 1.25, type: A.ending.type }; }
  planRefrain(show, A, Xt);

  /* Choreography in song order, so each visit inherits what the last one left. */
  for (const s of show.sections) { castRoles(show, A, s); choreograph(show, A, s, Xt); progress(0.05 + (0.75 * (s.i + 1)) / show.sections.length, `Rehearsing passage ${s.i + 1} of ${show.sections.length}`); await breathe(); }
  for (const s of show.sections) if (s.ride) s.ride = rideMarks(show, A, s);
  for (const w of CAST) joinJourneys(show.cast[w]);
  collectEvents(show, A);
  progress(0.88, 'Placing the camera'); await breathe();
  show.cam = planCamera(show);
  progress(1, 'Ready'); return show;
}

/** One passage may be travelled facing forward, along the Refrain's back, past everything visited so far. */
function pickRide(show, A) {
  let b = null; for (const s of show.sections) { const T = s.t1 - s.t0; if (s.i < 2 || !s.D || T < 6.5 || T > 30 || A.dur < 45) continue; const before = show.climax.t - s.t1, v = (s.visits === 1 ? 1.1 : s.last ? 0.2 : -0.6) + s.rise * 0.8 + (before > -1 && before < 40 ? 0.9 : 0) + s.energy * 0.5 - Math.max(0, T - 18) * 0.08; if (!b || v > b.v) b = { v, s }; }
  if (b && b.v > 0.5) b.s.ride = true;
}
function rideMarks(show, A, s) {
  const seen = []; for (const q of show.sections) if (q.i < s.i && !seen.includes(q.place)) seen.push(q.place);
  const pool = [...A.onsets.kick, ...A.onsets.snare, ...A.notes].filter(o => o.t > s.t0 + 0.9 && o.t < s.dep - 0.2).sort((a, b) => b.s - a.s), at = []; for (const o of pool) if (at.every(q => Math.abs(q - o.t) > 1.15)) at.push(o.t);
  return { speed: 430 + 330 * s.energy, marks: at.sort((a, b) => a - b).map((t, i) => ({ t, place: seen[i % seen.length], side: i % 2 ? -1 : 1 })), past: show.sections.filter(q => q.i < s.i).map(q => q.place), beats: Array.from(show.beats).filter(b => b > s.t0 - 1 && b < s.t1 + 6) };
}
function surf(show, A, s) {
  const lanes = {}; s.order.forEach((w, i) => (lanes[w] = i - 1));
  const all = s.order.flatMap(w => nodesFor(A, s, w, []).filter(n => n.t < s.dep - 0.35 && n.t > s.t0 + 0.55).map(n => ({ ...n, w }))).sort((a, b) => a.t - b.t), last = {}; for (const w of CAST) last[w] = s.t0;
  const push = (w, n, l1) => { const d = n.t - last[w], T = Math.min(d, BODY[w].air * (w === 'wren' ? 1 : 0.85)); show.cast[w].push({ k: 'surf', t0: last[w], t1: n.t, r: d - T, l0: lanes[w], l1, up: (BODY[w].g * T * T) / 8 * 0.8, back: 60 + s.order.indexOf(w) * 44, place: s.place, power: 0.6, hit: n.s, to: 'refrain', anim: w === 'wren' && T > 0.9 ? 'glide' : w === 'pip' && T > 0.45 ? 'spin' : w === 'moss' && n.s > 0.6 ? 'stomp' : 'jump', start: 'grind', end: 'fall', x1: 0, y1: 0 }); lanes[w] = l1; last[w] = n.t; };
  for (const n of all) { const free = [-1, 0, 1].filter(l => l !== lanes[n.w] && CAST.every(q => q === n.w || lanes[q] !== l)), opt = free.length ? free : [-1, 0, 1].filter(l => Math.abs(l - lanes[n.w]) === 1); push(n.w, n, opt[Math.floor(hash((n.t * 997) | 0, 5) * opt.length)]); }
  for (const w of CAST) show.cast[w].push({ k: 'surf', t0: last[w], t1: s.dep, r: s.dep - last[w], l0: lanes[w], l1: lanes[w], up: 0, back: 60 + s.order.indexOf(w) * 44, place: s.place, power: 0.5, hit: 0.3, to: 'refrain', tag: 'depart', anim: 'grind', start: 'grind', end: 'grind', x1: 0, y1: 0 });
}

/* ================= who carries what ================= */
function castRoles(show, A, s) {
  const inn = a => a.filter(o => o.t >= s.t0 + 0.12 && o.t < (s.D ? s.dep : A.dur) - 0.1), v = s.voice, On = A.onsets, st = {};
  const mix = (...l) => l.flatMap(([a, w, src]) => inn(a).map(o => ({ t: o.t, s: o.s * w * (o.c === undefined ? 1 : 0.35 + 0.65 * o.c), m: o.m, src }))).sort((a, b) => a.t - b.t);
  const ms = inn(A.notes).map(n => n.m).sort((a, b) => a - b), lo = ms[Math.floor(ms.length * 0.34)] ?? 55, hi = ms[Math.floor(ms.length * 0.67)] ?? 67, solo = v.drum < 0.24 || s.tonal > 0.86;
  if (solo) { // no kit to follow: the ensemble divides the keyboard by register
    st.moss = mix([A.bass, 1, 'bass'], [A.notes.filter(n => n.m <= lo), 0.8, 'low']); st.pip = mix([A.notes.filter(n => n.m > lo && n.m < hi), 1, 'mid']); st.wren = mix([A.notes.filter(n => n.m >= hi), 1.1, 'lead'], [A.notes, 0.35, 'lead']);
  } else { st.pip = mix([On.snare, 1, 'snare'], [On.hat, 0.45, 'hat'], [On.kick, 0.4, 'kick']); st.moss = mix([On.kick, 1, 'kick'], [A.bass, 0.75, 'bass']); st.wren = mix([A.notes, 1, 'lead'], [On.snare, 0.2, 'snare']); }
  const typ = k => Math.max(0.12, A.sections.reduce((a, q) => a + q.voice[k] * (q.t1 - q.t0), 0) / A.dur), rel = k => 0.45 * v[k] + 0.55 * Math.min(1.8, v[k] / typ(k)) * 0.6, // prominence against this song's own habit
    w = { pip: solo ? rel('lead') * 0.6 : rel('drum'), moss: rel('bass') * 0.92, wren: rel('lead') * 1.05 }, prev = show.sections[s.i - 1], before = show.sections.filter(q => q.place === s.place && q.visit < s.visit).pop();
  if (prev) w[prev.lead] *= 0.8; if (before) w[before.lead] *= 0.9; // the spotlight moves on unless the music insists
  s.order = CAST.slice().sort((a, b) => w[b] - w[a]); s.lead = s.order[0]; s.solo = solo; s.streams = st;
  s.hush = s.energy < 0.42 && s.density < 3.4; s.rest = s.hush && s.t1 - s.t0 > 8 ? s.order[2] : null;
}

function nodesFor(A, s, who, forced) {
  const gap = { pip: lerp(0.5, 0.25, s.energy), moss: lerp(0.95, 0.46, s.energy), wren: lerp(1.5, 0.74, s.energy) }[who] * (s.lead === who ? 0.86 : 1.12), out = [];
  const beatW = o => { if (!A.metric) return 1; const i = locateNum(A.beats, o.t + 0.03); return Math.abs(A.beats[i] - o.t) < 0.05 ? (mod(i - A.phase, A.meter) === 0 ? 1.45 : 1.18) : 0.92; };
  const pool = s.streams[who].filter(o => o.s > 0.1 && !forced.some(f => Math.abs(f.t - o.t) < (f.lock || 0.3) || (f.busy && o.t > f.busy[0] && o.t < f.busy[1]))).map(o => ({ ...o, w: o.s * beatW(o) })).sort((a, b) => b.w - a.w);
  for (const o of pool) if (out.every(q => Math.abs(q.t - o.t) >= gap)) out.push(o);
  out.push(...forced); out.sort((a, b) => a.t - b.t);
  // Melody sets altitude relative to its own neighbourhood.
  const ms = A.notes; for (const o of out) { if (o.m === undefined) o.m = ms.length ? ms[locate(ms, o.t)].m : 60; const near = ms.filter(n => Math.abs(n.t - o.t) < 6).map(n => n.m), a = quantile(near, 0.15), b = quantile(near, 0.88); o.high = near.length > 3 && b - a > 1 ? clamp((o.m - a) / (b - a)) : 0.4; }
  return out;
}

/* ================= surfaces ================= */
function surfacesAt(pl, s, who, t, x, slack) {
  const out = [];
  if (!overChasm(pl, x, t)) { const crossing = pl.chasm && x > pl.chasm.x0 && x < pl.chasm.x1; out.push({ kind: 'ground', x, y: groundY(pl, x, t), on: 1, l: -1e9, r: 1e9, old: crossing ? 1 : 0 }); }
  for (const p of pl.platforms) { const m = p.kind === 'perch' ? 6 : 9; if (x < p.x0 - slack || x > p.x1 + slack || (who === 'moss' && p.kind === 'perch')) continue; out.push({ kind: p.kind, ref: p, x: clamp(x, p.x0 + m, p.x1 - m), y: p.y, l: p.x0 + 3, r: p.x1 - 3 }); }
  for (const c of pl.scars) { const st = growthStage(c, s.visit); if (!st || Math.abs(x - c.x) > slack + 18) continue; out.push({ kind: 'growth', ref: c, x: clamp(x, c.x - 13, c.x + 13), y: c.y - 40 * st, l: c.x - 19, r: c.x + 19, old: 1 }); }
  if (who !== 'moss') for (const r of pl.rails) if (r.visit < s.visit && x > r.x0 + 6 && x < r.x1 - 6) out.push({ kind: 'rail', ref: r, x, y: railY(r, x), l: r.x0, r: r.x1, old: 1 });
  return out;
}

/* ================= choreography ================= */
function choreograph(show, A, s, Xt) {
  if (s.ride) { surf(show, A, s); return transit(show, s, show.sections[s.i + 1]); }
  const pl = show.places[s.place], next = show.sections[s.i + 1], T = s.t1 - s.t0, end = next ? s.dep : show.finale.t, forced = { pip: [], moss: [], wren: [] };
  const slot = [46, -44, -116], off = (who, t) => { const k = s.order.indexOf(who), swap = T > 9 ? smooth(((t - s.t0) / T - 0.46) * 7) : 0; return lerp(slot[k], slot[[1, 0, 2][k]], swap) + 16 * Math.sin(t * 0.9 + k * 2.1); };
  const strong = [...A.onsets.kick, ...A.onsets.snare, ...A.notes.map(n => ({ t: n.t, s: n.s * 0.85 }))].filter(o => o.t > s.t0 + 1 && o.t < end - 0.5).sort((a, b) => a.t - b.t);
  const pickHit = (a, b) => { let m = null; for (const o of strong) if (o.t >= a && o.t <= b) { const i = locateNum(A.beats, o.t + 0.03), on = A.metric && Math.abs(A.beats[i] - o.t) < 0.05, v = o.s * (on ? (mod(i - A.phase, A.meter) === 0 ? 1.6 : 1.25) : 1); if (!m || v > m.v) m = { ...o, v }; } return m; };
  const tw = pl.tower;
  if (tw && tw.fall === Infinity) { // topple the tower: the consequence outlives the visit
    let tc = Infinity; for (let t = s.t0; t < end; t += 0.05) if (Xt(t) > pl.chasm.x0 - 90) { tc = t; break; }
    const returns = s.visit < s.visits - 1, h = tc < end ? (returns ? pickHit(tc + 1.3, tc + 3) : pickHit(tc - 2.2, tc - 0.75)) : null;
    if (h && h.t < end - 0.8) {
      const crash = strong.find(o => o.t > h.t + 0.45 && o.t < h.t + 0.95 && o.s > 0.3); tw.fall = h.t; tw.hit = crash ? crash.t : h.t + 0.62;
      if (!returns) forced.moss.push({ t: h.t, s: 1, fx: tw.x - 26, ground: 1, tag: 'topple' }); s.sets.push({ k: 'topple', t: h.t, x: tw.x });
    }
  }
  // Set pieces: planned meetings on the strongest accents, never the same kind twice running.
  const kinds = s.hush ? ['perch', 'handoff'] : ['toss', 'unison', 'handoff', 'toss', 'leapfrog'], nSets = clamp(Math.round(T / (s.hush ? 12 : 6.5)), T > 5 ? 1 : 0, 4); let last = '';
  for (let i = 0; i < nSets; i++) {
    const h = pickHit(s.t0 + ((T - s.D) * (i + 0.35)) / nSets, Math.min(s.t0 + ((T - s.D) * (i + 0.95)) / nSets, end - 0.7)); if (!h) continue;
    let k = kinds[(i + s.visit * 2 + s.i + Math.floor(hash(pl.seed, i) * 3)) % kinds.length]; if (k === last) k = kinds[(kinds.indexOf(k) + 1) % kinds.length]; if (s.last && s.visits > 1 && i === nSets - 1) k = 'unison';
    const gx = Xt(h.t); if (s.sets.some(q => Math.abs(q.t - h.t) < 2.4) || overChasm(pl, gx, h.t, 150)) continue; last = k;
    if (k === 'unison') { CAST.forEach(w => forced[w].push({ t: h.t, s: 1, fx: gx + [40, -14, -66][s.order.indexOf(w)], ground: 1, lock: 0.42, tag: 'unison' })); s.sets.push({ k, t: h.t, x: gx }); }
    else if (k === 'toss' || k === 'leapfrog') { // Moss throws a partner; the flight lasts exactly as long as the music gives it
      const who = k === 'toss' ? s.order.find(w => w !== 'moss') : 'pip', land = pickHit(h.t + 0.85, h.t + (who === 'wren' ? 1.75 : 1.3)); if (!land || land.t > end - 0.35 || overChasm(pl, Xt(land.t) + 58, land.t, 40)) continue;
      forced.moss.push({ t: h.t, s: 0.9, fx: gx + 6, ground: 1, lock: 0.5, tag: 'throw' });
      forced[who].push({ t: h.t, s: 1, fx: gx + 8, fy: -44, lock: 0.3, tag: 'thrown' }, { t: land.t, s: 1, fx: Xt(land.t) + 58, ground: 1, lock: 0.3, busy: [h.t, land.t], tag: 'arrive' }); s.sets.push({ k: 'toss', t: h.t, t1: land.t, who, x: gx });
    } else if (k === 'handoff') { const [a, b] = s.order; forced[a].push({ t: h.t, s: 0.9, fx: gx + 13, ground: 1, tag: 'meet' }); forced[b].push({ t: h.t, s: 0.9, fx: gx - 13, ground: 1, tag: 'meet' }); s.sets.push({ k, t: h.t, x: gx, a, b }); }
    else s.sets.push({ k, t: h.t, x: gx });
  }
  for (const w of CAST) forced[w].sort((a, b) => a.t - b.t);
  const done = []; for (const who of s.order) { show.cast[who].push(...planPart(show, A, s, pl, who, Xt, off, forced[who], done, end)); done.push(who); }
  if (!next) for (const w of CAST) { // after the last sound they stay, and do what this ending asks for
    const S = show.cast[w], l = S[S.length - 1], soft = A.ending.type === 'fade' || A.ending.type === 'silence', rest = (t0, t1, anim) => t1 - t0 > 0.03 && S.push({ k: 'idle', t0, t1, x0: l.x1, x1: l.x1, y0: l.y1, y1: l.y1, on: 1, place: pl.id, anim, power: 0.8, hit: 0, tag: 'after', start: 'idle', end: 'idle' }), a = end, m = Math.min(A.dur, a + 1.7);
    if (soft) rest(a, A.dur, w === 'wren' ? 'look' : 'sit'); else { rest(a, m, 'cheer'); rest(m, A.dur, w === 'moss' ? 'sit' : 'bow'); }
  }
  leaveMarks(show, A, s, pl);
  if (next) transit(show, s, next);
}

const VMAX = { pip: 520, moss: 380, wren: 430 };
/** Beam search over the whole passage: every contact is tried on every reachable surface with every legal move. */
function planPart(show, A, s, pl, who, Xt, off, forced, done, end, cross = 0) {
  let xs = clamp(Xt(s.t0 + 0.02) + off(who, s.t0), pl.x + 30, pl.x + pl.W - 30), lastX = clamp(s.D ? Xt(end - 0.02) + off(who, end) : show.finale.x + [0, -58, 58][s.order.indexOf(who)], pl.x + 60, pl.x + pl.W - 40), others = done.map(w => t => actor(show, w, t));
  const dry = (x, t) => (overChasm(pl, x, t, 14) ? (x < (pl.chasm.x0 + pl.chasm.x1) / 2 ? pl.chasm.x0 - 24 - s.order.indexOf(who) * 34 : pl.chasm.x1 + 24 + s.order.indexOf(who) * 34) : x); xs = dry(xs, s.t0); lastX = dry(lastX, end);
  let nodes = who === s.rest ? restNodes(s, forced, end) : nodesFor(A, s, who, forced);
  nodes = nodes.filter(n => n.t < end - 0.24 && n.t > s.t0 + 0.2); nodes.push({ t: end, s: s.D ? 0.7 : 0.4, ground: 1, fx: lastX, high: 0, tag: s.D ? 'depart' : 'final' });
  if (cross) { // nothing in the music carried them over the gap, so they take a run at it and land on the nearest note
    let tc = 0; for (let t = s.t0 + 0.9; t < end - 0.3; t += 0.02) if (Xt(t) + off(who, t) > pl.chasm.x1) { tc = t; break; }
    if (tc) { const near = s.streams[who].filter(o => Math.abs(o.t - tc) < 1 && o.t < end - 0.3 && o.t > s.t0 + 0.9).sort((a, b) => Math.abs(a.t - tc) - Math.abs(b.t - tc))[0], tl = near ? near.t : tc, a = BODY[who].air; nodes = nodes.filter(n => n.t < tl - a - 0.24 || n.t > tl + 0.24); nodes.push({ t: tl - a, s: 0.3, fx: pl.chasm.x0 - 12, ground: 1, high: 0.2, tag: 'edge' }, { t: tl, s: 0.8, fx: pl.chasm.x1 + 12, ground: 1, high: 0.4, tag: 'over' }); nodes.sort((x, y) => x.t - y.t); }
  }
  let beam = [{ x: xs, y: groundY(pl, xs, s.t0), surf: { kind: 'ground', on: 1, l: -1e9, r: 1e9 }, cost: 0, prev: null, seg: null, anim: '', sw: 0 }];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], ta = i ? nodes[i - 1].t : s.t0, dt = Math.max(0.05, n.t - ta), base = clamp(n.fx ?? Xt(n.t) + off(who, n.t), pl.x + 24, pl.x + pl.W - 24), cand = [];
    if (n.fy !== undefined) cand.push({ kind: 'air', x: base, y: groundY(pl, base, n.t) + n.fy, l: base - 2, r: base + 2 });
    else for (const dx of n.fx !== undefined ? [0] : [0, 38, -38]) for (const c of surfacesAt(pl, s, who, n.t, base + dx, n.fx !== undefined ? 0 : 40)) if (!(n.ground && c.kind !== 'ground') && !cand.some(q => q.kind === c.kind && q.ref === c.ref && Math.abs(q.x - c.x) < 14)) cand.push(c);
    if (pl.chasm && !cand.some(c => c.kind === 'ground')) for (const near of [pl.chasm.x0 - 14, pl.chasm.x1 + 14]) cand.push({ kind: 'ground', on: 1, x: near, y: terrainY(pl, near), l: -1e9, r: 1e9, pen: Math.abs(near - base) * 0.05 });
    const crowd = others.map(f => f(n.t)), nextB = [], want = { pip: 0.32 + 0.3 * Math.sin(n.t * 1.7), moss: 0.04, wren: 0.25 + 0.75 * n.high }[who] * 165;
    for (const c of cand) {
      let bc = Math.abs(terrainY(pl, c.x) - c.y - want) * (who === 'moss' ? 0.03 : 0.018) - (c.old ? 2.4 : 0) - (c.kind === 'bounce' ? 0.8 : 0) + (c.pen || 0), top = null;
      if (!n.tag) for (const q of crowd) { const d = Math.hypot(q.x - c.x, (q.y - c.y) * 0.8); if (d < 30) bc += (30 - d) * 0.16; }
      for (const p of beam) for (const m of moves(p, c, n, dt, ta, who, pl, s)) {
        const v = p.cost + bc + m.cost + (m.seg.anim === p.anim && m.seg.k !== 'hop' && m.seg.k !== 'grind' ? 1.4 : 0) + (p.prev && m.seg.anim === p.prev.anim && m.seg.anim !== 'jump' ? 0.5 : 0) + (p.surf.ref && p.surf.ref === c.ref && c.kind !== 'rail' ? 0.9 : 0) + Math.max(0, Math.abs(c.x - p.x) / dt - VMAX[who]) * 0.05;
        if (!top || v < top.cost) top = { x: c.x, y: c.y, surf: c, cost: v, prev: p, seg: m.seg, anim: m.seg.anim, sw: p.sw + (m.seg.k === 'swing' ? 1 : 0), node: n };
      }
      if (top) nextB.push(top);
    }
    if (!nextB.length) {
      if (!cross && pl.chasm) return planPart(show, A, s, pl, who, Xt, off, forced, done, end, 1);
      const p = beam[0], c = cand[0], T = Math.min(dt, BODY[who].air); nextB.push({ x: c.x, y: c.y, surf: c, cost: p.cost + 20, prev: p, anim: 'jump', sw: p.sw, node: n, seg: { t0: ta, t1: n.t, x0: p.x, y0: p.y, x1: c.x, y1: c.y, place: pl.id, power: 0.5, hit: Math.min(1, n.s), to: c.kind, from: p.surf.kind, tag: n.tag, on: p.surf.on || 0, m0: 0, m1: 0, k: 'hop', r: dt - T, g: BODY[who].g, sy: p.y, anim: 'jump', dive: 0, start: 'run', end: 'fall' } });
    }
    nextB.sort((a, b) => a.cost - b.cost); beam = nextB.slice(0, 16);
  }
  const segs = []; for (let z = beam[0]; z && z.seg; z = z.prev) segs.unshift({ ...z.seg });
  // Match speeds across contacts so momentum carries through.
  const v = g => (g.x1 - g.x0) / (g.t1 - g.t0); segs.forEach((g, i) => { const b = segs[i + 1]; if (!i) g.m0 = v(g); g.m1 = b ? clamp((b.x1 - g.x0) / (b.t1 - g.t0), Math.min(v(g), v(b)), Math.max(v(g), v(b))) : v(g); if (b) b.m0 = g.m1; });
  for (const g of segs) {
    if (g.k === 'hop') { const lx = segX(g, g.t0 + g.r); g.sy = g.on ? groundY(pl, lx, g.t0 + g.r) : g.y0; }
    if (g.k === 'swing' && !pl.hooks.some(h => Math.abs(h.x - g.hx) < 3 && Math.abs(h.y - g.hy) < 3)) pl.hooks.push({ x: g.hx, y: g.hy, visit: s.visit, t: g.t0 });
  }
  return segs;
}
function restNodes(s, forced, end) { const out = [...forced]; for (let t = s.t0 + 3.2; t < end - 1.5; t += 3.6) if (forced.every(f => Math.abs(f.t - t) > 1.4)) out.push({ t, s: 0.2 }); for (const o of out) o.high ??= 0.2; return out.sort((a, b) => a.t - b.t); }

/** Every way of getting from one contact to the next that obeys this performer's limits. */
function moves(p, c, n, dt, ta, who, pl, s) {
  const B = BODY[who], out = [], from = p.surf, dx = c.x - p.x, dy = c.y - p.y, thrown = p.node?.tag === 'thrown', bounce = from.kind === 'bounce', airborne = from.kind === 'air';
  const base = { t0: ta, t1: n.t, x0: p.x, y0: p.y, x1: c.x, y1: c.y, place: pl.id, power: p.node ? Math.min(1, p.node.s) : 0.6, hit: Math.min(1, n.s), to: c.kind, from: from.kind, tag: n.tag, fromTag: p.node?.tag, on: from.on || 0, m0: 0, m1: 0 };
  const under = (xx, yy, tt, m) => !overChasm(pl, xx, tt, 0) && yy > groundY(pl, xx, tt) + m;
  const airs = airborne ? [dt] : [...new Set([bounce ? B.air * 1.3 : B.air, B.air * 0.68, B.air * 0.45].map(v => Math.min(dt, v)))];
  for (const T of airs) {
    const r = dt - T, lx = p.x + (dx * r) / dt; if (r > 0.02) {
      if (from.kind === 'rail' || (!from.on && (lx < from.l || lx > from.r))) continue;
      if (from.on && pl.chasm) { let bad = false; for (let q = 0; q <= 4; q++) if (overChasm(pl, lerp(p.x, lx, q / 4), ta + (r * q) / 4, 2)) bad = true; if (bad) continue; }
    }
    const g = thrown ? Math.min(B.g, 1520 / (T * T)) : airborne ? Math.min(B.g, 960 / (T * T)) : B.g, ly = from.on ? groundY(pl, lx, ta + r) : p.y, d2 = c.y - ly, v0 = d2 / T - (g * T) / 2, up = v0 < 0 ? (v0 * v0) / (2 * g) : 0, cap = ((B.g * B.air * B.air) / 8) * (thrown ? 3 : bounce ? 1.9 : 1.25);
    let cost = v0 > 40 ? v0 * 0.02 : 0; if (up > cap) cost += 6 + (up - cap) * 0.2;
    for (let q = 1; q < 8; q++) { const w = q / 8, yy = ly + d2 * w - 0.5 * g * T * T * w * (1 - w), xx = p.x + (dx * (r + T * w)) / dt; if (under(xx, yy, ta + r + T * w, 3)) cost += 5; for (const f of pl.platforms) if (f.kind === 'slab' && xx > f.x0 && xx < f.x1 && yy - B.h < f.y + 24 && yy > f.y + 3) cost += 2.5; }
    let anim = 'jump', dive = 0; const big = n.s > 0.62;
    if (thrown) anim = 'spin'; else if (who === 'moss') { if (T > 0.36 && (big || n.tag === 'topple' || n.tag === 'unison')) { anim = 'stomp'; dive = 10; } } else if (who === 'pip') { if (T > 0.42 && (up > 40 || d2 > 34) && hash((n.t * 1000) | 0, 3) < 0.55) anim = 'spin'; else if (T < 0.34 && Math.abs(dx) / dt > 250) anim = 'dash'; }
    if (T < 0.17 && r < 0.02) cost += 1.2; cost += Math.abs(T - clamp(dt, 0.3, B.air * 0.9)) * 0.8 + (r > 1.6 ? 1.6 : 0);
    out.push({ cost, seg: { ...base, k: 'hop', r, g, sy: ly, anim, dive, start: r > 0.05 ? 'run' : anim, end: 'fall' } });
  }
  if (who === 'wren' && dt > 0.82 && dt < 3.4 && (!airborne || thrown)) {
    const lift = clamp(44 + 46 * dt + 60 * n.high, 60, 170); let cost = 0.4 + Math.abs(dt - 1.5) * 0.3; for (let q = 1; q < 8; q++) { const w = q / 8; if (under(p.x + dx * w, p.y + dy * smooth(w) - lift * glideShape(w), ta + dt * w, 2)) cost += 5; }
    out.push({ cost, seg: { ...base, k: 'glide', lift, anim: 'glide', start: 'jump', end: 'glide' } });
  }
  // Pendulum: half a period equals the musical interval, so the length of the note is the length of the rope.
  if (who !== 'moss' && dt > 0.78 && dt < 1.75 && p.sw < 4 && Math.abs(dy) < 26 && dx > 90 && !airborne) {
    const L = 1500 * (dt / Math.PI) ** 2, sn = dx / (2 * L);
    if (sn > 0.3 && sn < 0.87) { const th = Math.asin(sn), hx = (p.x + c.x) / 2, hy = p.y - L * Math.cos(th); let ok = L * Math.cos(th) > B.h + 30; for (let q = 1; q < 8 && ok; q++) { const a = -th * Math.cos((Math.PI * q) / 8); if (under(hx + L * Math.sin(a), hy + L * Math.cos(a) + (dy * q) / 8, ta, 2)) ok = false; } if (ok) out.push({ cost: (overChasm(pl, hx, n.t, 30) ? -9 : -2.2) + p.sw * 1.2, seg: { ...base, k: 'swing', hx, hy, L, th, anim: 'swing', start: 'swing', end: 'swing' } }); }
  }
  if (c.kind === 'rail' && from.ref === c.ref && dx > 10) out.push({ cost: -3.2, seg: { ...base, k: 'grind', rail: c.ref, anim: 'grind', start: 'grind', end: 'grind' } });
  if (Math.abs(dx) < 20 && dt > 1.2 && from.kind === c.kind && !airborne) out.push({ cost: 0.4, seg: { ...base, k: 'idle', anim: s.hush ? 'sit' : 'look', start: 'idle', end: 'idle' } });
  return out;
}

/* ================= history ================= */
function leaveMarks(show, A, s, pl) {
  const seg = w => show.cast[w].filter(g => g.t0 >= s.t0 - 0.01 && g.t1 <= s.t1 + 0.01);
  if (s.visit < s.visits - 1) {
    // Moss's heaviest landings crack the ground. Each crack is a place where something will grow.
    let k = 0; for (const g of seg('moss').filter(g => g.k === 'hop' && g.to === 'ground' && g.hit > 0.42 && g.tag !== 'depart').sort((a, b) => b.hit - a.hit)) {
      if (k >= 7) break; const x = Math.round(g.x1), y = Math.round(terrainY(pl, x));
      if (pl.scars.some(q => Math.abs(q.x - x) < 120) || (pl.chasm && x > pl.chasm.x0 - 70 && x < pl.chasm.x1 + 50) || pl.platforms.some(q => x > q.x0 - 30 && x < q.x1 + 30 && y - q.y < 170)) continue;
      pl.scars.push({ x, y, t: g.t1, visit: s.visit, s: g.hit, seed: (hash(pl.seed, x) * 1e6) | 0 }); k++;
    }
    // Long airborne lines harden into rails.
    let m = 0; for (const [g, by] of [...seg('wren').map(g => [g, 'wren']), ...seg('pip').map(g => [g, 'pip'])].filter(([g]) => (g.k === 'glide' || g.k === 'swing' || g.fromTag === 'thrown') && g.x1 - g.x0 > 130).sort((a, b) => b[0].x1 - b[0].x0 - a[0].x1 + a[0].x0)) {
      if (m >= 4) break; if (pl.rails.some(r => g.x0 < r.x1 + 30 && g.x1 > r.x0 - 30)) continue;
      const n = 24, x0 = g.x0 + 8, x1 = g.x1 - 8, y = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { const want = lerp(x0, x1, i / n); let a = g.t0, b = g.t1; for (let q = 0; q < 18; q++) { const c = (a + b) / 2; if (at(g, c, show).x < want) a = c; else b = c; } y[i] = at(g, a, show).y; }
      pl.rails.push({ x0, x1, dx: (x1 - x0) / n, y, visit: s.visit, t0: g.t0, t: g.t1, by }); m++;
    }
  }
  // A star thrown here comes down in a later, different place, on that place's strongest accent.
  const g = seg('moss').filter(q => q.tag === 'throw' || q.hit > 0.6).pop(), later = show.sections.filter(q => q.i > s.i + 1 && q.place !== s.place && !q.star && !q.ride).sort((a, b) => b.energy - a.energy)[0];
  if (g && later) { const h = [...A.onsets.kick, ...A.onsets.snare, ...A.notes].filter(o => o.t > later.t0 + 1.2 && o.t < (later.D ? later.dep : later.t1) - 1).sort((a, b) => b.s - a.s)[0]; if (h) later.star = { t: h.t, from: s.place, sec: s.i, x0: g.x1, y0: g.y1, t0: g.t1 }; }
}

/* ================= journeys ================= */
function transit(show, s) {
  const D = s.D, tm = s.dep + Math.min(0.42, D * 0.3), td = s.t1 - Math.min(0.52, D * 0.34);
  for (const w of CAST) { const S = show.cast[w], l = S[S.length - 1], o = { place: s.place, back: 60 + s.order.indexOf(w) * 44, power: 0.7, hit: 0.8 }, on = !!s.ride, stay = !!show.sections[s.i + 1].ride;
    S.push(...[{ ...o, k: 'mount', t0: s.dep, t1: tm, x0: l.x1, y0: l.y1, lift: 46, start: 'jump', end: 'fall', anim: 'jump' }, { ...o, k: 'ride', t0: tm, t1: td, anim: 'ride', start: 'ride', end: 'ride' }, { ...o, k: 'drop', t0: td, t1: s.t1, x1: 0, y1: 0, lift: 34, place: show.sections[s.i + 1].place, start: 'jump', end: 'fall', anim: 'stomp' }].filter(g => !(on && g.k === 'mount') && !(stay && g.k === 'drop')).map(g => (g.k === 'ride' ? { ...g, t0: on ? s.dep : g.t0, t1: stay ? s.t1 : g.t1 } : g))); }
}
function joinJourneys(S) { S.forEach((g, i) => { const n = S[i + 1]; if (g.k === 'drop' && n) { g.x1 = n.x0; g.y1 = n.y0; } }); }

/* ================= everything that flashes, rings or shatters ================= */
function collectEvents(show, A) {
  const E = show.events, rep = { landings: 0, swings: 0, grinds: 0, glides: 0, tosses: 0, reused: 0 };
  for (const w of CAST) for (const g of show.cast[w]) {
    if (g.k === 'ride' || g.k === 'mount' || g.tag === 'after' || g.tag === 'depart') continue; const l = at(g, g.t1, show);
    E.push({ t: g.t1, x: l.x, y: l.y, who: w, k: g.k === 'drop' ? 'arrive' : g.anim === 'stomp' ? 'stomp' : 'land', s: g.hit || 0.5, on: g.to, tag: g.tag, place: g.place, lane: g.l1 });
    if (g.k === 'grind') for (let t = g.t0; t < g.t1; t += 0.05) { const q = at(g, t, show); E.push({ t, x: q.x, y: q.y, who: w, k: 'grit', s: 0.3, place: g.place }); }
    rep.landings++; if (g.k === 'swing') rep.swings++; if (g.k === 'grind') rep.grinds++; if (g.k === 'glide') rep.glides++; if (g.fromTag === 'thrown') rep.tosses++; if (g.to === 'growth' || g.to === 'rail') rep.reused++;
  }
  E.sort((a, b) => a.t - b.t); show.report = rep;
  // Onsets nobody landed on become notes hanging in the air, exactly on somebody's path.
  const used = E.map(e => e.t), near = t => { const i = locateNum(used, t); return Math.min(Math.abs(used[i] - t), Math.abs((used[i + 1] ?? 1e9) - t)); }; let lt = -1; show.picks = [];
  for (const o of [...A.notes.map(n => ({ ...n, w: 'wren' })), ...A.onsets.snare.map(n => ({ ...n, w: 'pip' }))].sort((a, b) => a.t - b.t)) {
    if (o.s < 0.3 || near(o.t) < 0.09 || o.t - lt < 0.14) continue; const s = show.sections[locate(show.sections, o.t, 't0')]; if (o.t > (s.D ? s.dep : show.finale.t)) continue; const p = actor(show, o.w, o.t); if (!p.air) continue;
    show.picks.push({ t: o.t, x: p.x, y: p.y - BODY[o.w].h * 0.6, w: o.w, m: o.m || 60, s: o.s, sec: s.i, lane: p.lane, up: p.up }); lt = o.t;
  }
}
