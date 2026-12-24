// The application shell: title screen, opening songs, the loop, keys, recording.
import { clamp } from '../core/math.js'; import { Ground, NoGraphics } from '../ground/water.js';
import { Player, Transport, UserError, Cancelled, watchdog, decode, clock } from './player.js';
import { Recorder, download, fileName } from './recorder.js';

/* global __WORKER__, __DIST__ */
const DIST = typeof __DIST__ !== 'undefined', blobURL = s => URL.createObjectURL(new Blob([s], { type: 'text/javascript' })), $ = s => document.querySelector(s), app = $('#app');
const calmQuery = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => calmQuery.matches;
const DEMOS = [{ id: 'starling-parade', title: 'Starling Parade' }, { id: 'last-light-on-the-estuary', title: 'Last Light on the Estuary' }, { id: 'seventeen-hinges', title: 'Seventeen Hinges' }];

/* ================================================================== state */
const S = { mode: 'title', stage: null, canvas: null, title: '', end: 0, endOn: false, fade: null, dirty: true, wake: 0, slips: 0 };
const rec = new Recorder(), player = new Player(why => { S.dirty = true; if (why === 'end') { setEnd(true); if (rec.active) S.tail = performance.now() + 4000; else hint(); } refresh(); });
const act = {
  toggle() { if (S.mode !== 'show' || job) return; if (player.blocked) return player.unblock(); if (player.ended) setEnd(false); player.toggle(); if (rec.active) player.playing ? rec.resume() : rec.pause(); },
  restart() { if (rec.active) return say('A recording runs straight through. Press R to finish it.'); setEnd(false); player.seek(0); player.play(); },
  seek(t) { if (rec.active) return say('A recording runs straight through. Press R to finish it.'); if (player.ended) setEnd(false); player.seek(t); },
  end() { setEnd(!S.endOn); if (S.endOn) hint(); }, mute() { player.toggleMute(); }, volume(v) { player.setVolume(v); keep(); },
  record() { rec.active ? stopRecording() : startRecording(); }, save: saveArt, open: () => $('#file').click(),
  full() { document.fullscreenElement ? document.exitFullscreen() : app.requestFullscreen && app.requestFullscreen({ navigationUI: 'hide' }).catch(() => say('This browser keeps pages out of full screen.')); },
};
const bar = new Transport($('#bar'), player, act); let job = null, toastId = 0;
const keep = () => { try { localStorage.setItem('smw-volume', String(player.vol)); } catch {} };
const hint = () => { if (!rec.active) say('This is the land the whole song leaves. Click any part of it to hear the moment that shaped it.', 6000); };
/** Fade between the ground at this moment and the ground the whole song leaves. */
function setEnd(on) { S.endOn = on; S.fade = { from: S.end, to: on ? 1 : 0, at: performance.now(), ms: calm() ? 1 : on ? 1500 : 700 }; S.dirty = true; refresh(); }
function refresh() { bar.sync({ end: S.endOn, recording: rec.active }); app.dataset.end = S.endOn ? 'on' : 'off'; $('#start').hidden = !(S.mode === 'show' && player.blocked && !job); app.dataset.rec = rec.active ? 'on' : 'off'; if (!player.playing && !player.ended) wake(); }
function say(msg, ms = 3800) { const t = $('#toast'); clearTimeout(toastId); t.textContent = msg; t.classList.add('on'); toastId = setTimeout(() => t.classList.remove('on'), ms); }
function wake() { S.wake = performance.now(); app.classList.remove('idle'); }

/* ================================================================== opening a song */
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
class Job {
  constructor(name) { this.name = name; this.live = true; this.ends = []; this.stop = new Promise((_, no) => { this.fail = no; }); this.stop.catch(() => {}); }
  check() { if (!this.live) throw new Cancelled(); }
  cancel() { if (!this.live) return; this.live = false; this.fail(new Cancelled()); for (const f of this.ends.splice(0)) try { f(); } catch {} }
  /** Wait for work, but give way to Cancel and to a watchdog that work must pet at least every ms. */
  async wait(ms, err, work) { const dog = watchdog(ms, () => bark(err)); let bark; const late = new Promise((_, no) => { bark = no; }); late.catch(() => {}); try { const v = await Promise.race([work(() => dog.pet()), late, this.stop]); this.check(); return v; } finally { dog.stop(); } }
}
function listen(j, buffer, tell) {
  const channels = () => { const n = Math.min(2, buffer.numberOfChannels), half = buffer.duration > 480 ? 2 : 1; return Array.from({ length: n }, (_, c) => { const a = buffer.getChannelData(c); if (half === 1) return a.slice(); const o = new Float32Array(a.length >> 1); for (let i = 0; i < o.length; i++) o[i] = (a[2 * i] + a[2 * i + 1]) / 2; return o; }); }, rate = buffer.sampleRate / (buffer.duration > 480 ? 2 : 1);
  const here = async () => { const [{ analyse }, { forcesOf }] = await Promise.all([import('../audio/analyse.js'), import('../ground/forces.js')]); return forcesOf(await analyse(channels(), rate, p => { j.check(); tell({ p }); }, async () => { await breathe(); j.check(); })); };
  return new Promise((yes, no) => {
    let w, spoke = false; const fallback = () => { if (w) w.terminate(); if (j.live) here().then(yes, no); };
    try { w = DIST ? new Worker(S.workerURL ||= blobURL(__WORKER__)) : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch { return fallback(); }
    j.ends.push(() => w.terminate()); w.onmessage = ({ data }) => { spoke = true; if (data.forces) { w.terminate(); yes(data.forces); } else if (data.error) { w.terminate(); no(new Error(data.error)); } else tell(data); };
    w.onerror = e => { e.preventDefault(); if (spoke) { w.terminate(); no(new Error(e.message || 'worker stopped')); } else fallback(); }; w.onmessageerror = fallback;
    const ch = channels(); w.postMessage({ channels: ch, rate }, ch.map(a => a.buffer));
  });
}
const wentQuiet = what => new UserError(`${what} went quiet`, 'Nothing moved for a while, so it was stopped. Trying once more usually works.');
/** Throw a stage away and give its graphics memory back at once. */
function discard(stage, canvas) { try { stage && stage.dispose(); } catch {} if (!canvas) return; try { const g = canvas.getContext('webgl2'), x = g && g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch {} canvas.remove(); }
/** src = { title, get(): Promise<Blob> }. Every song, dropped, chosen or demo, comes through here. */
async function open(src) {
  player.wake(); if (rec.active) await stopRecording(); const again = job ? job.again : player.playing; if (job) job.cancel(); player.pause();
  const j = job = new Job(src.title); j.again = again; j.src = src; showLoading(src.title); refresh(); let canvas, stage;
  j.ends.push(() => { if (canvas && canvas !== S.canvas) discard(stage, canvas); });
  const tell = (a, b) => ({ p, label }) => { if (j === job && j.live) progress(a + (b - a) * clamp(p || 0), label); };
  try {
    progress(0, 'Opening the file'); const blob = await j.wait(45000, wentQuiet('Opening the file'), () => src.get()); progress(0.04, 'Unpacking the sound');
    const buffer = await j.wait(75000, wentQuiet('Unpacking the sound'), () => decode(blob, player.rate)), heard = tell(0.12, 0.45), ran = tell(0.45, 1); progress(0.12, 'Listening');
    const forces = await j.wait(25000, wentQuiet('Listening'), pet => listen(j, buffer, m => { pet(); heard(m); })); progress(0.45, 'Running the water'); await breathe(); j.check();
    canvas = document.createElement('canvas'); canvas.className = 'stage waiting'; $('#stages').append(canvas); stage = new Ground(canvas);
    await j.wait(40000, wentQuiet('Running the water'), pet => stage.load(forces, p => { j.check(); pet(); ran({ p }); }, breathe));
    stage.resize(innerWidth, innerHeight, devicePixelRatio || 1); stage.render(0, 0); j.check();
    const old = S.stage, oldCanvas = S.canvas; S.stage = stage; S.canvas = canvas; S.title = src.title; S.end = 0; S.fade = null; S.endOn = false; S.slips = 0; S.mode = app.dataset.mode = 'show'; j.live = false; job = null;
    canvas.classList.remove('waiting'); canvas.addEventListener('pointerup', onStage); canvas.addEventListener('webglcontextlost', () => { if (S.canvas === canvas) { player.pause(); showError(new UserError('The graphics card dropped the picture', 'This can happen after sleep or when memory runs short. Trying again rebuilds the same ground.'), src, false); } });
    player.setBuffer(buffer); bar.setSong(forces.turns, buffer.duration); document.title = `${src.title} · Super Maudio World`; hidePanel(); layout(); wake(); player.play();
    if (old) discard(old, oldCanvas);
  } catch (e) {
    if (j !== job) return; j.cancel(); job = null; if (e instanceof Cancelled) return backAgain(again);
    if (!(e instanceof UserError)) console.warn('Could not open the song:', e); const u = e instanceof UserError ? e : e instanceof NoGraphics ? new UserError('This browser cannot run the water', 'It needs WebGL 2 with graphics acceleration switched on. A current Chrome, Edge or Firefox on a computer usually has it.') : e && e.name === 'QuotaExceededError' || /memory|allocation/i.test(String(e)) ? new UserError('This song needs more memory than the browser has free', 'Closing a few tabs, or using a shorter song, will help.') : new UserError('Something slipped while opening that', 'Try it once more, or pick another song.');
    showError(u, src, again);
  }
}
function backAgain(again) { hidePanel(); layout(); if (S.mode === 'show' && again) player.play(); refresh(); S.dirty = true; }
function openFile(f) { if (f) open({ title: f.name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/_+/g, ' ').trim() || f.name, get: async () => f }); }
const fromScript = id => new Promise((yes, no) => { const s = document.createElement('script'), box = window.SMW_DEMOS = window.SMW_DEMOS || {}; s.src = `demos/${id}.js`; s.onload = () => { const b = box[id]; delete box[id]; s.remove(); if (!b) return no(new Error('empty demo')); const t = atob(b), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); yes(new Blob([a], { type: 'audio/mpeg' })); }; s.onerror = () => { s.remove(); no(new Error('no demo file')); }; document.head.append(s); });
const openDemo = d => open({ title: d.title, get: async () => { try { if (DIST) return await fromScript(d.id); const r = await fetch(`demos/${d.id}.mp3`); if (!r.ok) throw new Error(r.status); return await r.blob(); } catch { throw new UserError(`${d.title} didn't arrive`, 'The demo file should sit in the demos folder next to this page. Your own songs work without it.'); } } });

/* ================================================================== panel: progress and errors */
let done = 0;
function progress(p, label) { done = p === 0 ? 0 : Math.max(done, p); if (label) $('#p-label').textContent = label; const b = $('#p-bar'); b.style.setProperty('--p', done); b.setAttribute('aria-valuenow', Math.round(done * 100)); }
const showPanel = kind => { app.dataset.panel = kind; $('#panel').hidden = false; $('#p-bar').hidden = $('#p-label').hidden = kind !== 'loading'; $('#p-body').hidden = kind === 'loading'; $('#p-retry').hidden = $('#p-open').hidden = kind === 'loading'; };
function showLoading(name) { $('#p-title').textContent = name; $('#p-title').title = name; showPanel('loading'); $('#p-cancel').textContent = 'Cancel'; $('#p-cancel').onclick = cancel; $('#p-cancel').focus({ preventScroll: true }); }
function showError(e, src, again) {
  $('#p-title').textContent = e.message; $('#p-title').title = ''; $('#p-body').textContent = e.body || ''; showPanel('error'); $('#p-cancel').textContent = S.mode === 'show' ? 'Back to the song' : 'Back';
  $('#p-retry').onclick = () => open(src); $('#p-open').onclick = act.open; $('#p-cancel').onclick = () => backAgain(again); $('#p-open').focus({ preventScroll: true }); refresh();
}
function hidePanel() { $('#panel').hidden = true; app.dataset.panel = ''; if ($('#panel').contains(document.activeElement)) document.activeElement.blur(); }
function cancel() { if (!job) return; const j = job; job = null; j.cancel(); backAgain(j.again); }

/* ================================================================== recording and artwork */
async function startRecording() {
  if (S.mode !== 'show' || job) return; if (!Recorder.kinds().length) return say('This browser has no video recorder. Chrome, Edge or a recent Firefox can do it.', 6000);
  try {
    player.pause(); player.seek(0); player.pause(); player.ended = false; player.at = 0; setEnd(false); S.end = 0; S.fade = null; S.tail = 0; app.classList.add('filming'); player.filming = true; S.stage.resize(1920, 1080, 1); S.stage.render(0, 0);
    rec.start(S.canvas, player.tap(), () => { say('The recorder stopped early. What it caught is being saved.', 6000); stopRecording(); }); player.play(); say('Recording from the start. Press R to finish early.', 3200);
  } catch (e) { console.warn(e); await rec.stop(); app.classList.remove('filming'); player.filming = false; layout(); player.play(); say("The recorder wouldn't start in this browser. Chrome or Edge usually can.", 6000); }
  refresh();
}
async function stopRecording() {
  if (!rec.active) return; const name = S.title, out = rec.stop(); S.tail = 0; app.classList.remove('filming'); player.filming = false; layout(); refresh(); const v = await out; refresh();
  if (v) { download(v.blob, fileName(name, `Super Maudio World.${v.ext}`)); say('Your video is in Downloads.'); } else say('Nothing was recorded that time. Press R to try again.', 5000);
}
async function saveArt() {
  if (S.mode !== 'show' || job) return;
  try { const c = S.stage.picture(player.time(), S.endOn, 3840, 2160), b = await new Promise(r => c.toBlob(r, 'image/png')); if (!b) throw new Error('no image'); download(b, fileName(S.title, 'Super Maudio World.png')); say('The picture is in Downloads.'); } catch (e) { console.warn(e); say("The picture couldn't be saved. Freeing some memory and trying again may help.", 6000); } S.dirty = true;
}

/* ================================================================== pointer, keys, windows */
function onStage(e) {
  if (job || e.button || S.mode !== 'show' || !$('#panel').hidden) return; if (player.blocked) return player.unblock();
  if (S.endOn) { const r = S.canvas.getBoundingClientRect(), t = rec.active ? null : S.stage.momentAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (t != null) { setEnd(false); player.seek(t); player.play(); say(`This changed most around ${clock(t + 1.5)}.`); } else if (!rec.active) say('The song never reached that spot.'); return; }
  if (e.pointerType !== 'mouse' && S.hid) return; act.toggle();
}
addEventListener('pointermove', e => { if (e.movementX || e.movementY || e.pointerType !== 'mouse') wake(); }, { passive: true });
addEventListener('pointerdown', () => { S.hid = app.classList.contains('idle'); wake(); }, { capture: true, passive: true });
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const f = document.activeElement, k = e.key.length === 1 ? e.key.toLowerCase() : e.key, onButton = f && f.tagName === 'BUTTON', show = S.mode === 'show' && !job && $('#panel').hidden;
  if (k === 'Escape') { if (job) cancel(); else if (!$('#panel').hidden) $('#p-cancel').click(); else if (S.endOn && !player.ended) setEnd(false); return; }
  if (k === 'f' && !e.repeat) return act.full(); if (k === 'o' && !e.repeat) return act.open(); if (!show) return;
  if ((k === ' ' || k === 'Enter') && onButton) return wake(); if (f === $('#volume') && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); return act.volume(player.vol + (k === 'ArrowLeft' ? -0.05 : 0.05)); }
  const run = { ' ': act.toggle, ArrowLeft: () => act.seek(player.time() - 5), ArrowRight: () => act.seek(player.time() + 5), Home: () => act.seek(0), ArrowUp: () => act.volume(player.vol + 0.05), ArrowDown: () => act.volume(player.vol - 0.05), m: act.end, x: act.mute, s: act.save, r: act.record }[k];
  if (k === 'Tab') wake(); if (!run) return; e.preventDefault(); if (e.repeat && !k.startsWith('Arrow')) return; if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'x') wake(); run();
});
$('#file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; openFile(f); }); $('#start').addEventListener('click', () => player.unblock());
let drags = 0; const files = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files'), dropOff = () => { drags = 0; app.classList.remove('dropping'); };
addEventListener('dragenter', e => { if (files(e)) { e.preventDefault(); drags++; app.classList.add('dropping'); } }); addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }); addEventListener('dragleave', e => { if (files(e) && --drags <= 0) dropOff(); });
addEventListener('drop', e => { e.preventDefault(); dropOff(); const it = [...(e.dataTransfer.items || [])].find(i => i.kind === 'file'), entry = it && it.webkitGetAsEntry && it.webkitGetAsEntry(); if (entry && entry.isDirectory) return say('That is a folder. Drop one song from inside it.'); const l = [...e.dataTransfer.files], f = l.find(x => /^(audio|video)\//.test(x.type)) || l[0]; f ? openFile(f) : say('Drop a music file from your computer.'); });
addEventListener('beforeunload', e => { if (rec.active) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (rec.active && player.playing) { S.away = true; rec.pause(); player.pause(); } } else { S.dirty = true; player.lastNow = 0; if (S.away) { S.away = false; if (rec.active) { rec.resume(); player.play(); say('Welcome back. The recording waited for you.'); } } else if (player.playing) player.wake(); } });
document.addEventListener('fullscreenchange', () => { const n = document.fullscreenElement ? 'Leave full screen (F)' : 'Full screen (F)'; $('#b-full').title = n; $('#b-full').setAttribute('aria-label', n); });

function layout() { if (S.stage && !rec.active) S.stage.resize(innerWidth, innerHeight, devicePixelRatio || 1); S.dirty = true; }
let sizeId = 0; addEventListener('resize', () => { cancelAnimationFrame(sizeId); sizeId = requestAnimationFrame(layout); });

/* ================================================================== the loop */
function frame() {
  requestAnimationFrame(frame); if (S.mode !== 'show') return;
  player.watch(); if (S.fade) { const m = S.fade, q = clamp((performance.now() - m.at) / m.ms), v = q * q * (3 - 2 * q); S.end = m.from + (m.to - m.from) * v; S.dirty = true; if (q >= 1) S.fade = null; }
  const t = player.time(), busy = player.playing || rec.active; if (busy || S.dirty) { S.dirty = false; try { S.stage.render(t, S.end); S.slips = 0; } catch (e) { if (++S.slips === 1) console.error('render', e); if (S.slips === 90) say('The picture stumbled. Pressing Home or opening the song again should bring it back.', 7000); S.dirty = S.slips < 90; } }
  bar.paint(t); if (rec.active && S.tail && performance.now() > S.tail) stopRecording(); if ((player.playing || player.ended) && !job && bar.drag == null && performance.now() - S.wake > 2500) app.classList.add('idle');
}
function start() {
  try { const v = parseFloat(localStorage.getItem('smw-volume')); if (v >= 0 && v <= 1) player.vol = v; } catch {}
  $('#choose').onclick = act.open; for (const d of DEMOS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'demo'; b.textContent = d.title; b.onclick = () => openDemo(d); $('#demos').append(b); }
  refresh(); requestAnimationFrame(frame);
}
start();
