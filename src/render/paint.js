// Paints one stage of one place. Runs in a worker where possible; every result is a canvas or bitmap.
import { clamp, lerp } from '../core/math.js';
import { px } from '../art/px.js';
import { kitById } from '../world/kits/index.js';
import { terrainY } from '../plan/motion.js';

export const CHUNK = 256, TOP = 160, CH = 560;

/** Underside of the island. It thins toward its ends and toward the chasm, so every edge is a real cliff. */
export function undersideOf(pl) {
  const s = pl.seed % 1000, base = x => 168 + 46 * Math.sin(x * 0.0061 + s) + 22 * Math.sin(x * 0.019 + s * 2) + 9 * Math.sin(x * 0.053 + s);
  const c = pl.chasm;
  return x => {
    const e = Math.min(x - pl.x, pl.x + pl.W - x, c ? (x < (c.x0 + c.x1) / 2 ? c.x0 - x : x - c.x1) : 1e9);
    if (e <= 0) return terrainY(pl, x); // nothing here
    return terrainY(pl, x) + (base(x) - terrainY(pl, x)) * Math.sqrt(clamp(e / 190)) + 5;
  };
}

export async function paintPlace(pl, stage, emit) {
  const kit = kitById[pl.kit], P = kit.palette({ ...pl.pal, seed: pl.seed }), o = { stage, seed: pl.seed, P };
  const P2 = {}; for (const k in P) if (typeof P[k] === 'string' || Array.isArray(P[k])) P2[k] = P[k];
  await emit('info', { P: P2, sun: kit.sun, water: typeof kit.water === 'function' ? kit.water(P) : kit.water, weather: kit.weather });
  await emit('sky', kit.sky(P, stage, pl.seed).c);
  const L = kit.layers(P, stage, pl.seed); for (const [i, l] of L.entries()) await emit('layer', { i, c: l.c.c || l.c, depth: l.depth, y: l.y, drift: l.drift || 0 });
  const bottom = undersideOf(pl), h = x => terrainY(pl, x), n = Math.ceil(pl.W / CHUNK);
  for (let i = 0; i < n; i++) {
    const p = px(CHUNK, CH), x0 = pl.x + i * CHUNK; kit.ground(p, { x0, w: CHUNK, top: TOP, h, bottom, P, stage, seed: pl.seed });
    const a = pl.x, b = pl.x + pl.W, c = pl.chasm; // nothing may be left hanging outside the island
    if (x0 < a) p.erase(0, 0, a - x0, CH); if (x0 + CHUNK > b) p.erase(b - x0, 0, x0 + CHUNK - b, CH); if (c && c.x1 > x0 && c.x0 < x0 + CHUNK) p.erase(Math.max(0, c.x0 - x0), 0, Math.min(CHUNK, c.x1 - x0) - Math.max(0, c.x0 - x0), CH);
    await emit('chunk', { i, x0, c: p.c });
  }
  const seen = new Map(); for (const [i, q] of pl.platforms.entries()) { const key = q.kind + (q.x1 - q.x0) + '/' + (q.seed % 3); if (!seen.has(key)) { seen.set(key, 1); await emit('platform', { key, c: kit.platform(q.x1 - q.x0, { ...o, kind: q.kind, seed: pl.seed + (q.seed % 3) * 31 }).c }); } }
  for (let g = 0; g <= Math.min(3, pl.visits - 1); g++) for (let v = 0; v < 2; v++) if (pl.scars.length) await emit('growth', { g, v, c: kit.growth(g, { ...o, seed: pl.seed + v * 77 }).c });
  if (pl.tower) await emit('tower', kit.tower(o).c);
  await emit('landmark', kit.landmark(stage, o).c);
  for (const [i, q] of kit.props(o).entries()) await emit('prop', { i, c: q.c.c || q.c, ax: q.ax, ay: q.ay, weight: q.weight ?? 1, layer: q.layer, sway: q.sway || 0, light: q.light || null });
  await emit('hook', kit.hook(o).c);
  for (const [i, f] of kit.folk(o).entries()) for (const [j, c] of f.frames.entries()) await emit('folk', { i, j, c: c.c || c, fps: f.fps, kind: f.kind, count: f.count, y: f.y, depth: f.depth ?? 0.8, react: f.react });
  await emit('done', null);
}

/** Pool of painters. Falls back to painting here, a little at a time, if workers are not allowed. */
export function paintAll(jobs, onPart, onProgress, signal) {
  return new Promise((resolve, reject) => {
    let next = 0, done = 0, failed = false; const N = clamp((globalThis.navigator?.hardwareConcurrency || 4) - 2, 1, 5), ws = []; if (!jobs.length) return resolve();
    const finish = e => { if (failed) return; failed = !!e; ws.forEach(w => w.terminate()); e ? reject(e) : resolve(); };
    signal?.addEventListener('abort', () => finish(new DOMException('Cancelled', 'AbortError')));
    const local = async () => { while (next < jobs.length && !failed) { const j = jobs[next++]; try { await paintPlace(j.pl, j.stage, async (k, d) => { onPart(j, k, d); await new Promise(r => setTimeout(r)); }); onProgress(++done / jobs.length); } catch (e) { return finish(e); } } if (done === jobs.length) finish(); };
    const url = globalThis.__SMW_PAINTER__; let started = 0;
    try {
      for (let i = 0; i < Math.min(N, jobs.length); i++) {
        const w = url ? new Worker(url) : new Worker(new URL('./painter-worker.js', import.meta.url), { type: 'module' }); ws.push(w); let job = null, heard = false;
        const give = () => { if (next < jobs.length) { job = jobs[next++]; w.postMessage(job); } else { job = null; if (done === jobs.length) finish(); } };
        w.onmessage = ({ data: m }) => { if (failed) { m.d?.c?.close?.(); return; } if (m.ready) { heard = true; started++; return give(); } if (m.error) return finish(new Error(m.error)); onPart(job, m.k, m.d); if (m.k === 'done') { onProgress(++done / jobs.length); give(); } };
        w.onerror = e => { e.preventDefault?.(); if (heard) finish(new Error(e.message || 'Painter stopped')); else if (!started && ws.every(q => q === w || q.dead)) { w.dead = true; local(); } w.dead = true; };
      }
    } catch { ws.forEach(w => w.terminate()); ws.length = 0; local(); }
  });
}
