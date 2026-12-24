// The sound (decode, clock, player) and the controls that drive it.
import { clamp } from '../core/math.js';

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
const TOO_LONG = () => new UserError('That one is over 20 minutes', 'Twenty minutes is the limit. Try a shorter song or a trimmed copy.');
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
  if (buffer.duration < MIN_SECONDS) throw new UserError('That one is very short', `It takes at least ${MIN_SECONDS} seconds of sound to move the ground. Try a longer piece.`);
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

/* ------------------------------------------------------------------ controls */
const ICONS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>', pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/>', restart: '<path d="M6 5v14M19 5.5v13L9 12z"/>',
  end: '<path d="M3 8c4 0 4 3 8 3s4-4 10-4M3 13c4 0 5 3 9 3s4-3 9-3M3 18.5c3 0 4 1.5 7 1.5"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>', mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
  record: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4" fill="currentColor"/>', stop: '<circle cx="12" cy="12" r="8"/><path d="M9 9h6v6H9z" fill="currentColor"/>',
  save: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M4.5 20h15"/>', open: '<path d="M3.5 19V5.5H9l2 2.5h9.5v11z"/>', full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;
export const clock = v => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;

/** act = { toggle, restart, end, mute, record, save, open, full, seek(t), volume(v) } */
export class Transport {
  constructor(el, player, act) {
    Object.assign(this, { player, hover: null, drag: null, key: '' }); const $ = s => el.querySelector(s); this.bar = $('#seek'); this.vol = $('#volume'); this.time = $('#time'); this.tip = $('#tip'); this.ticks = $('#ticks');
    this.b = {}; for (const n of ['play', 'restart', 'end', 'mute', 'record', 'save', 'open', 'full']) { const b = this.b[n] = $(`#b-${n}`); b.innerHTML = icon(n === 'mute' ? 'sound' : n); b.addEventListener('click', e => { act[n === 'play' ? 'toggle' : n](); if (e.detail) b.blur(); }); }
    const at = (box, e) => { const r = box.getBoundingClientRect(); return clamp((e.clientX - r.left) / Math.max(1, r.width)); }, hold = (box, e) => { e.preventDefault(); try { box.setPointerCapture(e.pointerId); } catch {} };
    this.bar.addEventListener('pointermove', e => { this.hover = at(this.bar, e); if (this.drag != null) this.drag = this.hover; });
    this.bar.addEventListener('pointerleave', () => { if (this.drag == null) this.hover = null; });
    this.bar.addEventListener('pointerdown', e => { if (e.button) return; hold(this.bar, e); this.drag = this.hover = at(this.bar, e); });
    this.bar.addEventListener('pointerup', e => { if (this.drag == null) return; act.seek(this.drag * player.dur); this.drag = null; if (e.pointerType !== 'mouse') this.hover = null; });
    this.bar.addEventListener('pointercancel', () => { this.drag = this.hover = null; });
    this.vol.addEventListener('pointerdown', e => { hold(this.vol, e); this.volDrag = true; act.volume(at(this.vol, e)); }); this.vol.addEventListener('pointermove', e => { if (this.volDrag) act.volume(at(this.vol, e)); }); for (const n of ['pointerup', 'pointercancel']) this.vol.addEventListener(n, () => { this.volDrag = false; });
  }
  /** turns: the times where one passage gives way to the next. */
  setSong(turns, dur) { this.key = ''; this.sec = -1; this.hover = this.drag = null; this.ticks.replaceChildren(...turns.map(t => { const i = document.createElement('i'); i.style.left = `${t / dur * 100}%`; return i; })); }
  sync(st) { // st = { end, recording }
    const p = this.player, set = (b, name, label) => { if (b._k !== name) { b._k = name; b.innerHTML = icon(name); } if (b.title !== label) { b.title = label; b.setAttribute('aria-label', label); } };
    set(this.b.play, p.playing ? 'pause' : 'play', p.playing ? 'Pause (Space)' : p.ended ? 'Play again (Space)' : 'Play (Space)'); set(this.b.mute, p.muted || !p.vol ? 'mute' : 'sound', p.muted ? 'Sound on (X)' : 'Mute (X)'); set(this.b.record, st.recording ? 'stop' : 'record', st.recording ? 'Finish the recording (R)' : 'Record a video from the start (R)');
    this.b.end.setAttribute('aria-pressed', !!st.end); this.b.record.classList.toggle('on', !!st.recording); this.b.end.classList.toggle('on', !!st.end);
    const v = p.muted ? 0 : p.vol; this.vol.style.setProperty('--v', v); this.vol.setAttribute('aria-valuenow', Math.round(v * 100));
  }
  paint(t) {
    const d = this.player.dur || 1, u = this.drag ?? clamp(t / d), key = `${u.toFixed(4)}|${this.hover}`; if (key === this.key) return; this.key = key; this.bar.style.setProperty('--p', u);
    this.tip.hidden = this.hover == null; if (this.hover != null) { this.tip.style.left = `${this.hover * 100}%`; this.tip.textContent = clock(this.hover * d); }
    const s = Math.floor(u * d); if (s !== this.sec) { this.sec = s; this.time.textContent = `${clock(s)} / ${clock(d)}`; this.bar.setAttribute('aria-valuemax', Math.round(d)); this.bar.setAttribute('aria-valuenow', s); this.bar.setAttribute('aria-valuetext', `${clock(s)} of ${clock(d)}`); }
  }
}
