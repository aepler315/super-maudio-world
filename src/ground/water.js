// The ground. A height field of silt, a film of water, suspended sediment, seen from straight above.
// Water obeys the local-inertial shallow water equation. It lifts silt where it runs fast and drops it where it slows; steep
// banks slump. Nothing else shapes the land, and nothing is drawn on it. forces.js supplies the water, the tide and the blows.
// The state at step n depends only on the steps before it, so jumping to a moment replays from the nearest kept state and
// gives the same pixels as playing there.
import { clamp } from '../core/math.js';
import { GW, GH, RATE } from './forces.js';

const SUB = 4, FRAME = .9; // physics passes per step; share of the ground inside the picture
const REACH = [15, 7], SHAKE = [30, 21]; // kick, snare: width of bank it can break, radius of ground it shakes (cells)

const VERT = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0, 1); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D A, Q; // A: bed, water depth, suspended silt, moisture.  Q: discharge through the right and lower faces
const ivec2 N = ivec2(${GW}, ${GH});
vec4 a(ivec2 p){ return texelFetch(A, clamp(p, ivec2(0), N - 1), 0); }
float h1(ivec2 p){ uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u; h = (h ^ (h >> 13)) * 1274126177u; return float((h ^ (h >> 16)) & 65535u) / 65535.; }
float grain(vec2 u){ ivec2 i = ivec2(u); vec2 f = fract(u); f *= f * (3. - 2. * f); return mix(mix(h1(i), h1(i + ivec2(1, 0)), f.x), mix(h1(i + ivec2(0, 1)), h1(i + 1), f.x), f.y); }
`;
// Momentum: gravity pulls water down the surface slope, the bed's friction holds it back.
const FLOW = HEAD + `
out vec4 o;
vec2 f(ivec2 p){ return texelFetch(Q, clamp(p, ivec2(0), N - 1), 0).xy; }
float face(vec4 l, vec4 r, float q){
  float hl = l.x + l.y, hr = r.x + r.y, h = max(hl, hr) - max(l.x, r.x);
  if (h < 1e-3) return 0.;
  return (q + .2 * min(h, 1.6) * (hl - hr)) / (1.004 + .014 * abs(q) / pow(h, 2.333));
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = a(p); float eddy = .05 * smoothstep(.1, .8, c.y); vec2 q = f(p) * (1. - 4. * eddy) + eddy * (f(p + ivec2(1, 0)) + f(p - ivec2(1, 0)) + f(p + ivec2(0, 1)) + f(p - ivec2(0, 1))); // eddies share momentum sideways
  o = vec4(p.x < N.x - 1 ? face(c, a(p + ivec2(1, 0)), q.x) : 0., p.y < N.y - 1 ? face(c, a(p + ivec2(0, 1)), q.y) : 0., 0, 0);
}`;
// Mass: water and silt move with the discharge; the bed gives and takes.
const MASS = HEAD + `
uniform vec4 src;      // x, y, water per step, silt fraction
uniform float tide, rain, pace; // pace: how readily silt lifts and settles
uniform sampler2D H;   // where the ground gives way for a kick and a snare: x, y, bearing towards the river, river level
uniform vec2 hit;      // force of each
out vec4 o;
vec2 q(ivec2 p){ return p.x < 0 || p.y < 0 || p.x >= N.x || p.y >= N.y ? vec2(0) : texelFetch(Q, p, 0).xy; }
float room(ivec2 p, float d){ vec2 r = q(p); float l = q(p - ivec2(1, 0)).x, u = q(p - ivec2(0, 1)).y; return min(1., d / max(1e-9, max(r.x, 0.) + max(r.y, 0.) + max(-l, 0.) + max(-u, 0.))); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = a(p), n[4] = vec4[4](a(p + ivec2(1, 0)), a(p + ivec2(0, 1)), a(p - ivec2(1, 0)), a(p - ivec2(0, 1)));
  vec2 q0 = q(p); float f[4] = float[4](-q0.x, -q0.y, q(p - ivec2(1, 0)).x, q(p - ivec2(0, 1)).y); // inflow positive
  ivec2 dir[4] = ivec2[4](ivec2(1, 0), ivec2(0, 1), ivec2(-1, 0), ivec2(0, -1));
  float bed = c.x, d = c.y, s = c.z, own = room(p, c.y);
  vec2 v = vec2(f[2] - f[0], f[3] - f[1]) * .5 / max(c.y, .06);
  for (int i = 0; i < 4; i++) {
    vec4 e = n[i]; float w = f[i] * (f[i] > 0. ? room(p + dir[i], e.y) : own);
    d += w; s += w * (f[i] > 0. ? e.z / max(e.y, 1e-5) : c.z / max(c.y, 1e-5));
    float g = e.x - c.x, wet = step(.02, c.y + e.y);
    bed += .08 * sign(g) * max(abs(g) - mix(.6, .3, wet), 0.) + g * (.00005 + .0005 * wet) * min(pace, 1.); // banks slump, sooner when wet
    vec4 k = a(p + ivec2(i < 2 ? 1 : -1, i % 2 == 0 ? 1 : -1)); g = k.x - c.x; // and across the diagonals, or fans would grow square
    bed += .04 * sign(g) * max(abs(g) - 1.414 * mix(.6, .3, step(.02, c.y + k.y)), 0.);
  }
  d = max(d, 0.); s = clamp(s, 0., d * 1.2 + .02);
  float v2 = dot(v, v), cap = min(20. * max(v2 - .001, 0.), 1.1) * min(d, .8), x = cap - s;
  x = (x > 0. ? min(x * .012, .006) : x * .018) * pace;
  bed -= x; s += x;
  vec2 at = vec2(p) + .5, r = at - src.xy;
  float firm = .5 + mix(grain(at / 13.), grain(at / 5.), .4); // silt is not equally firm everywhere, so it yields unevenly
  float g = exp(-dot(r, r) * firm * firm / 90.) * src.z;
  d += g + rain; s += g * src.w;
  for (int i = 0; i < 2; i++) {
    float k = hit[i]; if (k <= 0.) continue;
    vec4 z = texelFetch(H, ivec2(i, 0), 0); if (z.x < 0.) continue;
    float R = i == 0 ? ${REACH[0]}. : ${REACH[1]}., S = i == 0 ? ${SHAKE[0]}. : ${SHAKE[1]}.;
    vec2 e = at - z.xy, n = vec2(cos(z.z), sin(z.z)); float a = dot(e, n), b = dot(e, vec2(-n.y, n.x)) + 5. * (firm - 1.);
    float notch = exp(-b * b / (R * .6)) * smoothstep(-R * 2.2, -R, a) * smoothstep(R * 1.4, R * .8, a);
    float dig = clamp(bed - (z.w - .45), 0., .8) * notch * min(k, 1.) * exp(-d * 2.) * min(pace, 1.);
    float m = exp(-dot(e, e) * firm * firm / (S * S)) * k;                       // the shaken ground
    float up = clamp(z.w + 2.4 * m - .55 - bed - d, 0., .4) * smoothstep(.12, .4, m); // pore water rises to a raised table
    bed -= dig; d += up; s += min(dig, .3 * d) * .6 + up * .05;
  }
  if (bed < tide) { d += .06 * (tide - bed - d); s *= .992; } // the sea keeps its level and carries silt away
  else if (rain == 0.) d = max(0., d - .0001 - .002 * exp(-d * 14.));
  o = vec4(bed, d, s, max(c.w * .999, smoothstep(.0, .05, d)));
}`;
// Where would a blow break the ground? Each cell offers its best bank; PICK keeps the best of all.
const BANK = HEAD + `
uniform float reach; out vec4 o;
void main(){
  float best = -1e3; o = vec4(-1, 0, 0, -1e3);
  for (int j = 0; j < 4; j++) {
    ivec2 p = ivec2(gl_FragCoord.xy) * 10 + ivec2(j % 2, j / 2) * 5 + 2; vec4 c = a(p);
    if (c.y > .05 || min(p.x, p.y) < 40 || p.x > N.x - 40 || p.y > N.y - 40) continue;
    for (int i = 0; i < 8; i++) {
      float an = float(i) * .7853982; vec2 n = vec2(cos(an), sin(an)) * reach; ivec2 w = p + ivec2(n);
      vec4 r = a(w), l = a(p - ivec2(n)); if (r.y < .1) continue;
      float run = length(texelFetch(Q, clamp(w, ivec2(0), N - 1), 0).xy);
      float score = clamp(r.x + r.y - l.x - l.y, -1.5, 1.5) + 2.5 * min(run / .08, 1.) - 2.2 * c.w; // drop across it, water running beside it, not already soaked
      if (score > best) { best = score; o = vec4(vec2(p) + .5, an, score); }
    }
  }
}`;
const PICK = HEAD + `
uniform sampler2D H; uniform float reach; out vec4 o;
void main(){
  vec4 b = vec4(-1, 0, 0, -1e3);
  for (int y = 0; y < ${GH / 10}; y++) for (int x = 0; x < ${GW / 10}; x++) { vec4 c = texelFetch(H, ivec2(x, y), 0); if (c.w > b.w) b = c; }
  vec4 r = a(ivec2(b.xy + vec2(cos(b.z), sin(b.z)) * reach)); o = vec4(b.xyz, r.x + r.y);
}`;
// The moment each spot changed most, checked once a second: x is the size of that change, y the step it happened at.
const WHEN = HEAD + `
uniform sampler2D H; uniform float now; out vec4 o; // Q holds the ground a second earlier, H the record so far
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 w = texelFetch(Q, p, 0), r = texelFetch(H, p, 0); float d = abs(texelFetch(A, p, 0).x - w.x);
  o = d > r.x ? vec4(d, now, 0, 0) : r;
}`;
// A survey photograph of the ground: silt that is dry or wet, water by its depth and load, one low light.
const VIEW = HEAD + `
uniform vec2 size, sun; uniform mat2 turn; uniform float scale, flip; out vec4 o;
vec4 smoothAt(vec2 u){ // bicubic B-spline, so the light sees ground and not grid cells
  u -= .5; vec2 i = floor(u), f = u - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, p0 = (i - .5 + w1 / g0) / vec2(N), p1 = (i + 1.5 + w3 / g1) / vec2(N);
  return (texture(A, p0) * g0.x + texture(A, vec2(p1.x, p0.y)) * g1.x) * g0.y + (texture(A, vec2(p0.x, p1.y)) * g0.x + texture(A, p1) * g1.x) * g1.y;
}
float tooth(vec2 u){ return grain(u * 3.1) * .6 + grain(u * 1.3 + 40.) * .4; } // the grain of the silt itself
void main(){
  vec2 px = vec2(gl_FragCoord.x, flip > 0. ? size.y - gl_FragCoord.y : gl_FragCoord.y) - size * .5, m = turn * px * scale, u = m + vec2(N) * .5, e = vec2(.75, 0);
  if (any(greaterThan(abs(m), vec2(N) * ${FRAME / 2}))) { o = vec4(.106, .102, .094, 1); return; }
  vec4 c = smoothAt(u), l = smoothAt(u - e), r = smoothAt(u + e), t = smoothAt(u - e.yx), b = smoothAt(u + e.yx);
  vec2 gb = vec2(r.x - l.x, b.x - t.x) / 1.5, gw = gb + vec2(r.y - l.y, b.y - t.y) / 1.5;
  float dryness = 1. - smoothstep(.05, 1., c.w), k = tooth(u);
  vec2 rough = vec2(tooth(u + vec2(.35, 0)) - k, tooth(u + vec2(0, .35)) - k) * mix(.08, .19, dryness);
  vec3 s = normalize(vec3(sun, .42));
  float lit = dot(normalize(vec3(-gb * .7 - rough, 1.)), s) / s.z, sheen = dot(normalize(vec3(-gw * 1.2, 1.)), s) / s.z;
  vec3 silt = mix(vec3(.37, .335, .29), vec3(.66, .61, .53), dryness) * (.95 + .1 * k);
  vec3 ground = silt * (.42 + .58 * lit);
  float depth = c.y, load = smoothstep(.08, .6, c.z / max(depth, .12)); sheen = mix(1., sheen, smoothstep(.1, .8, depth));
  vec3 water = mix(vec3(.25, .29, .285), vec3(.10, .145, .16), 1. - exp(-depth * .9));
  water = mix(water, vec3(.47, .44, .38), load * .55) * clamp(.65 + .35 * sheen, .7, 1.35);
  o = vec4(mix(ground, water, (1. - exp(-depth * 2.6)) * smoothstep(.0, .08, depth)), 1);
}`;

export class NoGraphics extends Error {}

export class Ground {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('OES_texture_float_linear')) throw new NoGraphics('WebGL2 with float textures is missing');
    this.canvas = canvas; this.fields = new Set(); gl.bindVertexArray(gl.createVertexArray());
    this.pr = {}; for (const [k, src] of Object.entries({ flow: FLOW, mass: MASS, bank: BANK, pick: PICK, when: WHEN, view: VIEW })) this.pr[k] = this.program(src);
  }
  program(src) {
    const gl = this.gl, p = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, src]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p); const o = { p }; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); o[n] = gl.getUniformLocation(p, n); }
    if (o.A) gl.uniform1i(o.A, 0); if (o.Q) gl.uniform1i(o.Q, 1); if (o.H) gl.uniform1i(o.H, 2); return o;
  }
  field(format = this.gl.RGBA32F, init = null, W = GW, H = GH) {
    const gl = this.gl, tx = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texStorage2D(gl.TEXTURE_2D, 1, format, W, H); if (init) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.FLOAT, init);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0); if (!init) gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    const f = { tx, fb }; this.fields.add(f); return f;
  }
  free(f) { this.gl.deleteTexture(f.tx); this.gl.deleteFramebuffer(f.fb); this.fields.delete(f); }
  bind(A = this.A[0], Q = this.Q[0], H = this.sites) { const gl = this.gl; [H, Q, A].forEach((f, i) => { gl.activeTexture(gl.TEXTURE2 - i); gl.bindTexture(gl.TEXTURE_2D, f.tx); }); }
  copy(from, to) { const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fb); gl.blitFramebuffer(0, 0, GW, GH, 0, 0, GW, GH, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  draw(to, w, h, x = 0, y = 0) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(x, y, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  /** Ask the ground, as it is now, where a kick (0) or a snare (1) breaks it. */
  breach(k) {
    const { gl, pr } = this; this.bind(); gl.useProgram(pr.bank.p); gl.uniform1f(pr.bank.reach, REACH[k]); this.draw(this.offers, GW / 10, GH / 10);
    this.bind(this.A[0], this.Q[0], this.offers); gl.useProgram(pr.pick.p); gl.uniform1f(pr.pick.reach, REACH[k]); this.draw(this.sites, 1, 1, k, 0);
  }
  step(src, tide, rain, k0, k1, pace) {
    const { gl, pr, A, Q } = this; if (k0) this.breach(0); if (k1) this.breach(1);
    for (let k = 0; k < SUB; k++) {
      this.bind(); gl.useProgram(pr.flow.p); this.draw(Q[1], GW, GH); Q.reverse();
      this.bind(); const u = pr.mass; gl.useProgram(u.p); gl.uniform4f(u.src, src[0], src[1], src[2], src[3]); gl.uniform1f(u.tide, tide); gl.uniform1f(u.rain, rain); gl.uniform1f(u.pace, pace); gl.uniform2f(u.hit, k ? 0 : k0, k ? 0 : k1); this.draw(A[1], GW, GH); A.reverse();
    }
  }
  advance() { const { src, tide, hits, pace } = this.F, i = this.now++; this.step(src.subarray(i * 4, i * 4 + 4), tide[i], 0, hits[i * 2], hits[i * 2 + 1], pace); }
  keep() { if (this.kept.has(this.now)) return; const s = [this.field(), this.field(this.gl.RG32F)]; this.copy(this.A[0], s[0]); this.copy(this.Q[0], s[1]); this.kept.set(this.now, s); }
  reach(goal) {
    let best = 0; for (const k of this.kept.keys()) if (k <= goal && k > best) best = k;
    if (this.now > goal || best > this.now) { const s = this.kept.get(best); this.copy(s[0], this.A[0]); this.copy(s[1], this.Q[0]); this.now = best; }
    while (this.now < goal) this.advance();
  }
  settle() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.A[0].fb); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, this.one ||= new Float32Array(4)); if (gl.isContextLost()) throw new Error('graphics were lost'); }

  /** Runs the whole song once, keeping states along the way, so that any moment is a short step from a kept one. */
  async load(F, tell = () => {}, breathe = async () => {}) {
    const gl = this.gl, init = new Float32Array(GW * GH * 4), RG = gl.RG32F; this.F = F; F.ground.forEach((v, i) => { init[i * 4] = v; });
    this.A = [this.field(gl.RGBA32F, init), this.field()]; this.Q = [this.field(RG), this.field(RG)]; this.offers = this.field(gl.RGBA32F, null, GW / 10, GH / 10); this.sites = this.field(gl.RGBA32F, null, 2, 1); this.kept = new Map(); this.now = 0;
    let batch = 40; const none = [0, 0, 0, 0], every = Math.max(8 * RATE, Math.ceil(F.n / 36)), total = F.n - 1, WET = 1500, AGE = WET + 700;
    const run = async (n, one, from, to) => { for (let i = 0; i < n;) { const t = performance.now(), end = Math.min(n, i + batch); while (i < end) one(i++); this.settle(); batch = clamp(Math.round(batch * clamp(40 / Math.max(4, performance.now() - t), .5, 1.6)), 4, 600); tell(from + (to - from) * i / n); await breathe(); } };
    await run(AGE, i => this.step(none, -1.4, i < WET && i % 300 < 170 ? .0004 : 0, 0, 0, 1.6), 0, .1); // rains fall on it long before the recording begins
    this.keep(); let was = this.field(), rec = [this.field(), this.field()]; this.copy(this.A[0], was);
    await run(total, () => {
      this.advance(); if (this.now % every === 0) this.keep();
      if (this.now % RATE === 0 || this.now === total) { gl.useProgram(this.pr.when.p); gl.uniform1f(this.pr.when.now, this.now); this.bind(this.A[0], was, rec[0]); this.draw(rec[1], GW, GH); rec.reverse(); this.copy(this.A[0], was); }
    }, .1, 1);
    this.when = new Float32Array(GW * GH * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, rec[0].fb); gl.readPixels(0, 0, GW, GH, gl.RGBA, gl.FLOAT, this.when); [was, ...rec].forEach(f => this.free(f));
    this.last = this.field(); this.copy(this.A[0], this.last);
  }

  /** How the ground sits in a window. A tall window turns it a quarter turn; seen from above, the ground has no top. */
  place(w, h) {
    const tall = h > w * 1.15, a = (tall ? h : w) / (GW * FRAME), b = (tall ? w : h) / (GH * FRAME), z = Math.min(Math.max(a, b), Math.min(a, b) * 1.18); // crop a little, then leave a margin
    return { scale: 1 / z, turn: tall ? [0, 1, -1, 0] : [1, 0, 0, 1] }; // columns: where screen x and screen y point on the ground
  }
  paint(field, to, w, h) {
    const { gl } = this, u = this.pr.view, { scale, turn } = this.place(w, h); this.bind(field); gl.useProgram(u.p); gl.uniform2f(u.size, w, h); gl.uniform1f(u.scale, scale); gl.uniformMatrix2fv(u.turn, false, turn); gl.uniform1f(u.flip, to ? 0 : 1);
    gl.uniform2f(u.sun, turn[0] * -.8 + turn[2] * -.55, turn[1] * -.8 + turn[3] * -.55); this.draw(to, w, h);
  }
  resize(w, h, dpr = 1) { const k = Math.min(dpr, 2560 / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)); if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; } }
  /** end: 0 shows the ground at time t, 1 the ground the whole song leaves, and between them one fades into the other. */
  render(t, end = 0) {
    const { gl, canvas: c } = this; if (end < 1) { this.reach(clamp(Math.floor(t * RATE + 1e-4) + 1, 0, this.F.n - 1)); this.paint(this.A[0], null, c.width, c.height); }
    if (end > 0) { if (end < 1) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, end); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); } this.paint(this.last, null, c.width, c.height); gl.disable(gl.BLEND); }
  }
  /** x, y in 0..1 of the window. Returns the time that shaped the ground there, or null where the song never reached. */
  momentAt(x, y) {
    const w = this.canvas.width, h = this.canvas.height, { scale, turn } = this.place(w, h), a = (x - .5) * w * scale, b = (y - .5) * h * scale, gx = Math.floor(turn[0] * a + turn[2] * b + GW / 2), gy = Math.floor(turn[1] * a + turn[3] * b + GH / 2);
    let best = .02, at = null; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const X = gx + i, Y = gy + j; if (X < 0 || Y < 0 || X >= GW || Y >= GH) continue; const k = (Y * GW + X) * 4, v = this.when[k] / (1 + (i * i + j * j) / 12); if (v > best) { best = v; at = this.when[k + 1]; } }
    return at == null ? null : Math.max(0, at / RATE - 1.5);
  }
  /** The ground as it is at time t (or as the song leaves it), painted at any size. */
  picture(t, end, w, h) {
    const gl = this.gl, big = Math.min(1, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) / Math.max(w, h)); w = Math.floor(w * big); h = Math.floor(h * big);
    const rb = gl.createRenderbuffer(), fb = gl.createFramebuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    if (!end) this.reach(clamp(Math.floor(t * RATE + 1e-4) + 1, 0, this.F.n - 1)); this.paint(end ? this.last : this.A[0], { fb }, w, h);
    const im = new ImageData(w, h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(im.data.buffer)); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb);
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(im, 0, 0); return c;
  }
  dispose() { for (const f of [...this.fields]) this.free(f); this.kept = null; }
}
