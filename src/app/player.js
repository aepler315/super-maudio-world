// The sound (decode, clock, transport) and the controls that drive it (pixel type, icons, buttons, the serpent seek bar).
import { px, mix, clamp, lerp } from '../art/px.js';

/* ------------------------------------------------------------------ errors and watchdogs */
export class UserError extends Error { constructor(title, body) { super(title); this.body = body; } }
export class Cancelled extends Error {}
/** Counts silence in ticks, so a busy main thread or a sleeping laptop is never mistaken for a hang. */
export function watchdog(ms, onQuiet) {
  let quiet = 0, last = performance.now();
  const id = setInterval(() => { const n = performance.now(); quiet += Math.min(n - last, 700); last = n; if (quiet >= ms) { clearInterval(id); onQuiet(); } }, 500);
  return { pet() { quiet = 0; }, stop() { clearInterval(id); } };
}

/* ------------------------------------------------------------------ decoding */
export const MAX_SECONDS = 20 * 60, MIN_SECONDS = 4;
const TOO_LONG = () => new UserError('That one is over 20 minutes', 'Twenty minutes is the longest journey the three can plan. Try a shorter song or a trimmed copy.');
const has = (bytes, text) => { const n = text.length, a = text.charCodeAt(0); outer: for (let i = bytes.indexOf(a); i >= 0 && i <= bytes.length - n; i = bytes.indexOf(a, i + 1)) { for (let k = 1; k < n; k++) if (bytes[i + k] !== text.charCodeAt(k)) continue outer; return true; } return false; };
/** After a failed decode, read the container to tell "no sound inside" from "cannot read this". */
async function whyNot(blob) {
  const SPAN = 6e6, head = new Uint8Array(await blob.slice(0, SPAN).arrayBuffer()), tail = blob.size > SPAN ? new Uint8Array(await blob.slice(-SPAN).arrayBuffer()) : head;
  const any = s => has(head, s) || has(tail, s), film = (has(head.subarray(0, 16), 'ftyp') && any('vide')) || (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && has(head, 'V_'));
  if (film && !['soun', 'A_OPUS', 'A_VORBIS', 'A_AAC', 'A_MPEG', 'A_PCM', 'A_FLAC'].some(any)) return new UserError('There is no sound in that file', 'It opened as a video with no audio track. Pick a file that has music in it.');
  return new UserError("That file can't be opened as music", 'MP3, WAV, FLAC, M4A, OGG and most videos with sound work well. If this is one of those, the file may be damaged.');
}
/** Seconds from the header, or 0 when unknown. Saves decoding a three hour file just to refuse it. */
function peekLength(blob) {
  return new Promise(done => {
    const a = new Audio(), url = URL.createObjectURL(blob), end = v => { clearTimeout(id); a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); URL.revokeObjectURL(url); done(v); }, id = setTimeout(() => end(0), 2500);
    a.preload = 'metadata'; a.onloadedmetadata = () => end(Number.isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(0); a.src = url;
  });
}
export async function decode(blob, rate) {
  if (!blob.size) throw new UserError('That file is empty', 'There are zero bytes in it. The copy or download may have stopped early.');
  if (blob.size > 1.6e9) throw new UserError('That file is too big to open here', 'Files up to 1.6 GB fit. An MP3 or M4A copy of the same song will work.');
  if (await peekLength(blob) > MAX_SECONDS * 1.4) throw TOO_LONG();
  let bytes; try { bytes = await blob.arrayBuffer(); } catch { throw new UserError("That file couldn't be read", 'It may have moved, or it may still be downloading from the cloud. Try choosing it again.'); }
  const Off = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  let buffer; try { buffer = await new Off(2, 1, rate).decodeAudioData(bytes); } catch { throw await whyNot(blob); }
  if (!buffer || !buffer.length || !buffer.numberOfChannels) throw new UserError('There is no sound in that file', 'It opened, and the audio track had nothing in it.');
  if (buffer.duration > MAX_SECONDS + 1) throw TOO_LONG();
  if (buffer.duration < MIN_SECONDS) throw new UserError('That one is very short', `The three need at least ${MIN_SECONDS} seconds to get going. Try a longer piece.`);
  return buffer;
}

/* ------------------------------------------------------------------ player */
export class Player {
  constructor(onChange = () => {}) { Object.assign(this, { onChange, ctx: null, buffer: null, src: null, voice: null, playing: false, ended: false, blocked: false, at: 0, t0: 0, est: 0, lastNow: 0, vol: 0.85, muted: false, moved: 0, seenClock: -1, tapNode: null }); }
  get dur() { return this.buffer ? this.buffer.duration : 0; }
  get rate() { return this.ctx ? this.ctx.sampleRate : 48000; }
  /** Call inside a click or key press. Never waits for anything. */
  wake() {
    try {
      if (!this.ctx || this.ctx.state === 'closed') this.build();
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      return true;
    } catch { this.ctx = null; return false; }
  }
  build() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext, ctx = new AC({ latencyHint: 'playback' });
    this.ctx = ctx; this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.vol ** 2; this.master.connect(ctx.destination); this.tapNode = null;
    ctx.onstatechange = () => { if (ctx === this.ctx) { this.lastNow = 0; this.onChange(); } };
  }
  setBuffer(buffer) { this.cut(); this.buffer = buffer; this.at = this.est = 0; this.playing = this.ended = this.blocked = false; this.onChange(); }
  /** Delay between the audio clock and the ear. The recorder takes sound straight from the clock, so while filming it is zero. */
  latency() { if (this.filming) return 0; const c = this.ctx, v = c ? c.outputLatency || c.baseLatency || 0 : 0; return Number.isFinite(v) ? clamp(v, 0, 0.6) : 0; }
  /** What the listener hears right now, in seconds. */
  time() {
    if (!this.playing) return this.at;
    if (!this.ctx || !this.src || this.ctx.state !== 'running') return Math.max(this.at, this.est);
    const now = performance.now(), raw = this.ctx.currentTime - this.latency() - this.t0;
    // The audio clock moves in steps. Glide along the wall clock and lean on the audio clock; jump if they disagree.
    const guess = this.lastNow ? this.est + (now - this.lastNow) / 1000 : raw, err = raw - guess;
    this.est = Math.abs(err) > 0.05 ? raw : guess + err * 0.06; this.lastNow = now;
    return clamp(Math.max(this.at, this.est), 0, this.dur);
  }
  cut() { const { src, voice, ctx } = this; this.src = this.voice = null; if (!src) return; src.onended = null; try { voice.gain.setTargetAtTime(0, ctx.currentTime, 0.004); src.stop(ctx.currentTime + 0.03); } catch {} setTimeout(() => { try { voice.disconnect(); } catch {} }, 120); }
  launch() {
    this.cut(); this.est = this.at; this.lastNow = 0; this.moved = performance.now(); this.seenClock = -1; if (!this.ctx) return;
    const c = this.ctx, src = c.createBufferSource(), voice = c.createGain(), when = c.currentTime + 0.03; src.buffer = this.buffer; src.connect(voice); voice.connect(this.master); if (this.tapNode) voice.connect(this.tapNode);
    voice.gain.setValueAtTime(this.at > 0.01 ? 0 : 1, when); voice.gain.linearRampToValueAtTime(1, when + 0.008);
    src.start(when, this.at); this.t0 = when - this.at; this.src = src; this.voice = voice;
    src.onended = () => { if (src === this.src) setTimeout(() => { if (src === this.src && this.playing) this.finish(); }, this.latency() * 1000); };
  }
  finish() { this.cut(); this.at = this.est = this.dur; this.playing = this.blocked = false; this.ended = true; this.onChange('end'); }
  play() { if (!this.buffer || this.playing) return; if (this.ended || this.at >= this.dur - 0.02) this.at = 0; this.ended = false; this.playing = true; if (!this.wake()) this.blocked = true; this.launch(); this.onChange(); }
  pause() { if (!this.playing) return; this.at = this.time(); this.playing = this.blocked = false; this.cut(); this.onChange(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(t) { if (!this.buffer) return; const go = this.playing || this.ended; this.at = this.est = clamp(t, 0, Math.max(0, this.dur - 0.01)); this.ended = false; if (go) { this.playing = true; this.wake(); this.launch(); } this.onChange('seek'); }
  setVolume(v) { this.vol = clamp(v); this.muted = false; this.applyVolume(); }
  toggleMute() { this.muted = !this.muted; this.applyVolume(); }
  applyVolume() { if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol ** 2, this.ctx.currentTime, 0.012); this.onChange(); }
  /** Stream of the song before the volume control, so a quiet room still makes a full recording. */
  tap() { this.wake(); if (!this.tapNode) { this.tapNode = this.ctx.createMediaStreamDestination(); if (this.voice) this.voice.connect(this.tapNode); } return this.tapNode.stream; }
  /** Call often. A clock that stands still for 1.4 s while playing means the speakers never started or were taken away. */
  watch() {
    if (!this.playing) return; const now = performance.now(), c = this.ctx ? this.ctx.currentTime : -1;
    if (c !== this.seenClock && this.ctx) { this.seenClock = c; this.moved = now; if (this.blocked && this.ctx.state === 'running') { this.blocked = false; this.onChange(); } }
    else if (!this.blocked && now - this.moved > 1400) { this.blocked = true; this.onChange(); }
  }
  /** The "click to start" press: resume, then rebuild the audio engine if it still will not move. */
  unblock() {
    this.wake(); if (!this.playing) return this.play(); if (!this.src) this.launch(); const before = this.ctx ? this.ctx.currentTime : -1;
    setTimeout(() => { if (!this.playing || !this.blocked || (this.ctx && this.ctx.currentTime !== before)) return; this.at = Math.max(this.at, this.est); this.cut(); try { this.ctx && this.ctx.close().catch(() => {}); } catch {} this.ctx = null; this.wake(); this.launch(); }, 700);
  }
}

/* ------------------------------------------------------------------ pixel lettering: first digit = top row, 7 rows above the baseline, 2 below */
const G = {
  A: '0.###./#...#/#...#/#####/#...#/#...#/#...#', B: '0####./#...#/#...#/####./#...#/#...#/####.', C: '0.####/#..../#..../#..../#..../#..../.####', D: '0####./#...#/#...#/#...#/#...#/#...#/####.', E: '0####/#.../#.../###./#.../#.../####', F: '0####/#.../#.../###./#.../#.../#...',
  G: '0.####/#..../#..../#..##/#...#/#...#/.###.', H: '0#...#/#...#/#...#/#####/#...#/#...#/#...#', I: '0###/.#./.#./.#./.#./.#./###', J: '0..##/...#/...#/...#/...#/#..#/.##.', K: '0#...#/#..#./#.#../##.../#.#../#..#./#...#', L: '0#.../#.../#.../#.../#.../#.../####', M: '0#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
  N: '0#...#/##..#/#.#.#/#.#.#/#..##/#...#/#...#', O: '0.###./#...#/#...#/#...#/#...#/#...#/.###.', P: '0####./#...#/#...#/####./#..../#..../#....', Q: '0.###./#...#/#...#/#...#/#.#.#/#..#./.##.#', R: '0####./#...#/#...#/####./#.#../#..#./#...#', S: '0.####/#..../#..../.###./....#/....#/####.', T: '0#####/..#../..#../..#../..#../..#../..#..',
  U: '0#...#/#...#/#...#/#...#/#...#/#...#/.###.', V: '0#...#/#...#/#...#/#...#/.#.#./.#.#./..#..', W: '0#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#', X: '0#...#/#...#/.#.#./..#../.#.#./#...#/#...#', Y: '0#...#/#...#/.#.#./..#../..#../..#../..#..', Z: '0#####/....#/...#./..#../.#.../#..../#####',
  a: '2.##./...#/.###/#..#/.###', b: '0#.../#.../###./#..#/#..#/#..#/###.', c: '2.##/#../#../#../.##', d: '0...#/...#/.###/#..#/#..#/#..#/.###', e: '2.##./#..#/####/#.../.###', f: '0.##/#../###/#../#../#../#..', g: '2.###/#..#/#..#/.###/...#/.##.', h: '0#.../#.../###./#..#/#..#/#..#/#..#', i: '0#/./#/#/#/#/#', j: '0.#/../.#/.#/.#/.#/.#/#.',
  k: '0#.../#.../#..#/#.#./##../#.#./#..#', l: '0#/#/#/#/#/#/#', m: '2####./#.#.#/#.#.#/#.#.#/#.#.#', n: '2###./#..#/#..#/#..#/#..#', o: '2.##./#..#/#..#/#..#/.##.', p: '2###./#..#/#..#/#..#/###./#.../#...', q: '2.###/#..#/#..#/#..#/.###/...#/...#', r: '2#.#/##./#../#../#..', s: '2.###/#.../.##./...#/###.', t: '0.#./.#./###/.#./.#./.#./.##',
  u: '2#..#/#..#/#..#/#..#/.###', v: '2#...#/#...#/.#.#./.#.#./..#..', w: '2#...#/#.#.#/#.#.#/#.#.#/.#.#.', x: '2#..#/#..#/.##./#..#/#..#', y: '2#..#/#..#/#..#/#..#/.###/...#/.##.', z: '2####/..#./.#../#.../####', '.': '6#', ',': '6.#/#.', "'": '0#/#', '?': '0.##./#..#/...#/..#./.#../..../.#..', '!': '0#/#/#/#/#/./#', '-': '4###',
};
export const textWidth = s => [...s].reduce((w, c) => w + (c === ' ' ? 3 : (G[c] || G['-']).slice(1).split('/')[0].length + 1), -1);
export function text(p, s, x, y, col, z = 1) { for (const c of s) { if (c === ' ') { x += 3 * z; continue; } const g = G[c] || G['-'], rows = g.slice(1).split('/'); rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '#') p.rect(x + i * z, y + (j + +g[0]) * z, z, z, col); }); x += (rows[0].length + 1) * z; } return p; }

/* ------------------------------------------------------------------ icons, 13 x 13. # cream, o accent */
const ICONS = {
  play: '............./...##......../...####....../...######..../...########../...#########./...#########./...########../...######..../...####....../...##......../............./.............',
  pause: '............./..####.####../..####.####../..####.####../..####.####../..####.####../..####.####../..####.####../..####.####../..####.####../..####.####../............./.............',
  restart: '............./............./.##......##../.##....####../.##..######../.##.#######../.##.#######../.##..######../.##....####../.##......##../............./............./.............',
  map: '............./.###.....###./.###.###.###./.###.###.#o#./.###.###.ooo./.###.##o.#o#./.##o.o##.###./.#o#.###.###./.###.###.###./.###.###.###./.....###...../............./.............',
  sound: '............./......#....../.....##...o../....###....o./.######..o.o./.######..o.o./.######..o.o./.######..o.o./....###....o./.....##...o../......#....../............./.............',
  mute: '............./......#....../.....##....../....###....../.######.o...o/.######..o.o./.######...o../.######..o.o./....###.o...o/.....##....../......#....../............./.............',
  record: '............./....#####..../..##.....##../..#..ooo..#../.#..ooooo..#./.#.ooooooo.#./.#.ooooooo.#./.#.ooooooo.#./.#..ooooo..#./..#..ooo..#../..##.....##../....#####..../.............',
  stop: '............./....#####..../..##.....##../..#.......#../.#..ooooo..#./.#..ooooo..#./.#..ooooo..#./.#..ooooo..#./.#..ooooo..#./..#.......#../..##.....##../....#####..../.............',
  save: '............./############./#..........#./#......oo..#./#......oo..#./#..#.......#./#.###..#...#./#########..#./###########../############./............./............./.............',
  open: '............./.####......../######......./##########.../##......##.../##..oooooooo./##.oooooooo../##.oooooooo../#.oooooooo.../#.oooooooo.../ooooooooo..../............./.............',
  full: '............./.####...####./.#.........#./.#.........#./.#..ooooo..#./....ooooo..../....ooooo..../....ooooo..../.#..ooooo..#./.#.........#./.#.........#./.####...####./.............',
};
export const INK = '#1b1238', CREAM = '#fff3d6';
export function icon(name, col = CREAM, accent = '#ff7a4d') { const p = px(13, 13); ICONS[name].split('/').forEach((r, y) => { for (let x = 0; x < 13; x++) if (r[x] === '#') p.dot(x, y, col); else if (r[x] === 'o') p.dot(x, y, accent); }); return p; }

/** Raised pixel plate: ink edge, lit top and right, shaded foot. */
export function plate(p, x, y, w, h, c, foot = 3) {
  p.rect(x + 2, y, w - 4, h, INK).rect(x, y + 2, w, h - 4, INK).rect(x + 1, y + 1, w - 2, h - 2, INK);
  p.rect(x + 2, y + 1, w - 4, h - 2, c.dark).rect(x + 1, y + 2, w - 2, h - 4, c.dark);
  p.rect(x + 2, y + 1, w - 4, h - 2 - foot, c.main).rect(x + 1, y + 2, w - 2, h - 4 - foot, c.main);
  p.rect(x + 3, y + 1, w - 5, 1, c.light).rect(x + w - 2, y + 2, 1, Math.max(1, h - 5 - foot), c.light); return p;
}
export const RED = { main: '#d93d2b', light: '#ff9a68', dark: '#8f1c3e' }, BLUE = { main: '#245a78', light: '#5fa9a6', dark: '#173a5a' }, SAND = { main: '#fbe3b0', light: '#fffaea', dark: '#d79a6c' };
/** Give a <button> a painted face. o = {label, z, c, col, shade, w, h, left, art: Px, foot}, sizes in art pixels. */
export function face(el, o) {
  const z = o.z || 1, tw = o.label ? textWidth(o.label) * z : 0, aw = o.art ? o.art.w + (o.label ? 7 : 0) : 0, w = o.w || tw + aw + 20, h = o.h || 9 * z + 15, foot = o.foot ?? 3, p = px(w, h);
  if (o.c) plate(p, 0, 0, w, h, o.c, foot); let x = o.left ?? Math.round((w - tw - aw) / 2); if (o.art) { p.draw(o.art, x, Math.round((h - (o.c ? foot : 0) - o.art.h) / 2)); x += aw; }
  if (o.label) { const y = Math.round((h - (o.c ? foot : 0) - 7 * z) / 2); if (o.shade) text(p, o.label, x, y + 1, o.shade, z); text(p, o.label, x, y, o.col || CREAM, z); }
  p.c.style.width = `calc(var(--u) * ${w}px)`; p.c.style.height = `calc(var(--u) * ${h}px)`; p.c.setAttribute('aria-hidden', 'true'); el.replaceChildren(p.c); return p;
}

/* ------------------------------------------------------------------ the serpent */
/** o = {head 0..1, colour(u), size(u) 0..1, joins:[u], phase, berry: u|null, alive} */
const PAD = 13;
export function serpent(p, o) {
  const { w, h } = p, pad = PAD, L = w - pad * 2, mid = (h >> 1) + 1, big = h * 0.29, hx = Math.round(pad + clamp(o.head) * L); p.g.clearRect(0, 0, w, h);
  const wave = x => Math.sin(x * 0.055 - o.phase) * Math.min(1.7, h * 0.07), rad = x => { const u = clamp((x - pad) / L), taper = clamp((x - pad + 2) / 16, 0.12); return (1.5 + o.size(u) * (big - 1.5)) * taper; }, bead = [0.62, 0.86, 1, 1.06, 1.06, 1, 0.84], at = x => bead[((x % 7) + 7) % 7];
  const joins = new Set((o.joins || []).map(u => Math.round(pad + u * L)));
  for (let x = w - pad; x > hx; x--) { // what is still to come: its shape, waiting in the dark
    const u = (x - pad) / L, c = o.colour(u), r = Math.max(0.6, (rad(x) - 0.6) * at(x)), a = Math.round(mid - r), b = Math.round(mid + r), j = joins.has(x), s = ((x % 7) + 7) % 7;
    p.rect(x, a, 1, b - a + 1, mix(c.main, INK, s === 0 ? 0.76 : 0.58)); if (s > 1 && s < 6) p.rect(x, a, 1, 1, mix(c.light, INK, 0.38)); if (j) p.rect(x, mid - Math.round(rad(x)) - 1, 1, Math.round(rad(x)) * 2 + 3, mix(c.accent, INK, 0.15));
  }
  for (let x = pad - 5; x <= hx; x++) { const r = rad(x) * at(x); p.rect(x, Math.round(mid + wave(x) - r) - 1, 1, Math.round(r * 2) + 3, INK); }
  for (let x = pad - 4; x <= hx; x++) {
    const c = o.colour(clamp((x - pad) / L)), seg = ((x % 7) + 7) % 7, r = rad(x) * at(x), y = mid + wave(x), a = Math.round(y - r), n = Math.max(1, Math.round(r * 2) + 1), lit = Math.max(1, Math.round(n * 0.26)), belly = n > 4 ? Math.max(1, Math.round(n * 0.3)) : 0;
    p.rect(x, a, 1, n, seg === 0 ? c.dark : c.main); if (seg !== 0) { p.rect(x, a, 1, lit, seg > 1 ? c.light : mix(c.light, c.main, 0.5)); if (belly) p.rect(x, a + n - belly, 1, belly, seg === 1 ? c.dark : mix(c.dark, c.main, 0.25)); if ((seg === 3 || seg === 4) && n > 9) p.rect(x, a + lit + 1, 1, 2, c.accent); }
    if (joins.has(x) || joins.has(x - 1)) p.rect(x, a - 1, 1, n + 2, c.accent);
  }
  if (o.berry != null) { const bx = Math.round(pad + o.berry * L); p.rect(bx - 1, mid - 3, 4, 6, INK).rect(bx - 2, mid - 2, 6, 4, INK).rect(bx - 1, mid - 2, 4, 4, '#ffd166').rect(bx + 1, mid - 2, 2, 1, '#fffbe0').rect(bx + 1, mid - 5, 1, 2, '#8fd08a'); }
  const c = o.colour(clamp(o.head)), y = Math.round(mid + wave(hx)), near = o.berry != null && o.berry > o.head && (o.berry - o.head) * L < 26;
  const X = hx - 4, horn = mix(c.accent, '#fff0c0', 0.35);
  p.poly([[X - 1, y - 6], [X - 7, y - 11], [X - 5, y - 3]], INK).poly([[X - 2, y - 6], [X - 5, y - 9], [X - 4, y - 4]], horn);
  p.oval(X + 1, y, 9, 9, INK).oval(X + 10, y + 3, 7, 6, INK).oval(X + 1, y, 8, 8, c.main).oval(X + 10, y + 3, 6, 5, c.main).oval(X, y + 5, 6, 3, c.dark).oval(X + 2, y - 5, 5, 2, c.light).oval(X + 11, y, 4, 1, c.light);
  p.rect(X + 2, y - 5, 7, 7, INK).rect(X + 3, y - 4, 5, 5, '#fffdf0').rect(X + 5, y - 3, 3, 3, INK).dot(X + 5, y - 3, '#ffffff').rect(X + 13, y + 1, 1, 1, INK);
  if (near) p.oval(X + 12, y + 6, 4, 2, '#5a1f4a'); else p.rect(X + 6, y + 5, 10, 1, INK).dot(X + 5, y + 4, INK);
  if (o.alive && !near && Math.sin(o.phase * 0.7) > 0.86) p.rect(X + 16, y + 6, 3, 1, '#ff6a8a').dot(X + 19, y + 5, '#ff6a8a').dot(X + 19, y + 7, '#ff6a8a');
}

/* ------------------------------------------------------------------ transport bar */
const PLAIN = { main: '#f08a4b', light: '#ffd08a', dark: '#a33a4e', accent: '#ffe9a8' };
/** el holds the markup from index.html; act = {toggle, restart, seek(t), map, mute, volume(v), record, save, open, full} */
export class Transport {
  constructor(el, player, act, calm) {
    Object.assign(this, { el, player, act, calm, show: null, hover: null, drag: null, key: '', u: 2 }); this.bar = el.querySelector('#seek'); this.vol = el.querySelector('#volume');
    this.b = {}; for (const n of ['play', 'restart', 'map', 'mute', 'record', 'save', 'open', 'full']) { const b = this.b[n] = el.querySelector(`#b-${n}`); b.addEventListener('click', e => { act[n === 'play' ? 'toggle' : n](); if (e.detail) b.blur(); }); }
    for (const n of ['restart', 'map', 'save', 'open', 'full']) face(this.b[n], { art: icon(n), w: 21, h: 21 });
    const at = e => { const r = this.bar.getBoundingClientRect(), pad = PAD * this.u; return clamp((e.clientX - r.left - pad) / Math.max(1, r.width - pad * 2)); };
    this.bar.addEventListener('pointermove', e => { this.hover = at(e); if (this.drag != null) this.drag = this.hover; });
    this.bar.addEventListener('pointerleave', () => { if (this.drag == null) this.hover = null; });
    this.bar.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); try { this.bar.setPointerCapture(e.pointerId); } catch {} this.drag = this.hover = at(e); });
    this.bar.addEventListener('pointerup', e => { if (this.drag == null) return; act.seek(this.drag * player.dur); this.drag = null; if (e.pointerType !== 'mouse') this.hover = null; });
    this.bar.addEventListener('pointercancel', () => { this.drag = this.hover = null; });
    const pick = e => { const r = this.vol.getBoundingClientRect(), i = 3 * this.u; act.volume(clamp((e.clientX - r.left - i) / (r.width - i * 2))); };
    this.vol.addEventListener('pointerdown', e => { e.preventDefault(); try { this.vol.setPointerCapture(e.pointerId); } catch {} this.volDrag = true; pick(e); }); this.vol.addEventListener('pointermove', e => { if (this.volDrag) pick(e); }); for (const n of ['pointerup', 'pointercancel']) this.vol.addEventListener(n, () => { this.volDrag = false; });
  }
  setShow(show) {
    this.show = show; this.key = ''; this.sec = -1; this.hover = this.drag = null; const s = show.sections || [], d = show.dur || 1, l = show.loud || [], top = l.reduce((a, b) => Math.max(a, b), 0) || 1, n = l.length || 1;
    const soft = Float32Array.from({ length: 240 }, (_, i) => { let a = 0, k = 0; for (let j = Math.floor((i - 1.5) / 240 * n); j < (i + 2.5) / 240 * n; j++) if (j >= 0 && j < n) { a += l[j] || 0; k++; } return k ? Math.pow(a / k / top, 0.9) : 0; }), low = Math.min(0.75, Math.min(...soft)); for (let i = 0; i < 240; i++) soft[i] = Math.pow(Math.max(0, (soft[i] - low * 0.8) / (1 - low * 0.8)), 0.85);
    this.size = u => { const v = clamp(u) * 239, i = Math.floor(v); return lerp(soft[i], soft[Math.min(239, i + 1)], v - i); };
    const cols = s.map(q => ({ ...PLAIN, ...q.colours })); this.colour = u => { const t = u * d; for (let i = s.length - 1; i > 0; i--) if (s[i].t0 <= t + 1e-6) return cols[i]; return cols[0] || PLAIN; };
    this.joins = s.slice(1).map(q => q.t0 / d);
  }
  resize(u) { this.u = u; const r = this.bar.getBoundingClientRect(), w = Math.max(60, Math.floor(r.width / u)), h = Math.max(20, Math.floor(r.height / u)); if (!this.p || this.p.w !== w || this.p.h !== h) { this.p = px(w, h); this.bar.replaceChildren(this.p.c); } this.key = ''; }
  sync(st) { // st = {map, recording}
    const p = this.player, set = (b, name, label) => { if (b._k !== name) { b._k = name; face(b, { art: icon(name), w: 21, h: 21 }); } if (b.title !== label) { b.title = label; b.setAttribute('aria-label', label); } };
    set(this.b.play, p.playing ? 'pause' : 'play', p.playing ? 'Pause (Space)' : p.ended ? 'Play again (Space)' : 'Play (Space)'); set(this.b.mute, p.muted || !p.vol ? 'mute' : 'sound', p.muted ? 'Sound on (X)' : 'Mute (X)'); set(this.b.record, st.recording ? 'stop' : 'record', st.recording ? 'Finish the recording (R)' : 'Record a video from the start (R)');
    this.b.map.setAttribute('aria-pressed', !!st.map); this.b.record.classList.toggle('on', !!st.recording); this.b.map.classList.toggle('on', !!st.map);
    const v = p.muted ? 0 : p.vol, k = Math.round(v * 24); if (this.vk !== k) { this.vk = k; const q = px(33, 21); for (let i = 0; i < 9; i++) q.rect(3 + i * 3, 13 - i, 2, 3 + i, i * 24 / 9 < k ? (i > 6 ? '#ff9a68' : CREAM) : '#584a78'); q.c.style.cssText = 'width:100%;height:100%'; this.vol.replaceChildren(q.c); this.vol.setAttribute('aria-valuenow', Math.round(v * 100)); }
  }
  paint(t) {
    if (!this.show || !this.p) return; const d = this.player.dur || 1, u = this.drag ?? t / d, phase = this.calm() ? 0 : Math.floor(performance.now() / 110) * 0.33, W = this.p.w, key = `${Math.round(u * (W - PAD * 2))}|${phase}|${this.hover == null ? '' : Math.round(this.hover * W)}`; if (key === this.key) return; this.key = key;
    serpent(this.p, { head: u, colour: this.colour, size: this.size, joins: this.joins, phase, berry: this.drag == null ? this.hover : null, alive: true });
    const s = Math.floor(t); if (s !== this.sec) { this.sec = s; const f = v => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`; this.bar.setAttribute('aria-valuemax', Math.round(d)); this.bar.setAttribute('aria-valuenow', s); this.bar.setAttribute('aria-valuetext', `${f(t)} of ${f(d)}`); }
  }
}
