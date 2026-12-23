// A small WebGL2 sprite engine. Texels stay crisp at any zoom or rotation: linear filtering is sharpened to one screen pixel at texel seams.
const VS = `#version 300 es
in vec2 p; in vec2 uv; in vec4 c; in vec4 m; uniform vec2 res; out vec2 v; out vec4 vc; flat out vec4 vm;
void main(){ v=uv; vc=c; vm=m; gl_Position=vec4(p.x/res.x*2.-1., 1.-p.y/res.y*2., 0., 1.); }`;
// m: x = kind (0 sprite, 1 flat silhouette, 2 lit performer, 3 water mirror), y = dissolve 0..1, z = dissolve slant, w = spare
const FS = `#version 300 es
precision highp float; in vec2 v; in vec4 vc; flat in vec4 vm; out vec4 o; uniform sampler2D tex; uniform vec3 rim, fog; uniform vec2 rimDir; uniform float cell; uniform vec2 res; uniform float time;
float bay(ivec2 q){ q&=3; int i=q.y*4+q.x; int b[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(b[i])+.5)/16.; }
vec4 crisp(vec2 uv){ vec2 s=vec2(textureSize(tex,0)), q=uv*s, f=fwidth(q); if(max(f.x,f.y)>1.) return texture(tex,uv); vec2 e=floor(q+.5); q=e+clamp((q-e)/max(f,1e-4),-.5,.5); return textureLod(tex,q/s,0.); }
void main(){
  if(vm.y>0.){ vec2 g=floor(gl_FragCoord.xy/cell); float x=gl_FragCoord.x/res.x, w=vm.y*1.7-.35, e=(vm.z>0.?1.-x:x)+.10*sin(g.y*.09+g.x*.013); if(e*.99+ (bay(ivec2(g))-.5)*.34 < 1.-w) discard; }
  vec2 u=v; if(vm.x>2.5) u.x+=sin(floor(gl_FragCoord.y/cell)*.55+time*2.2)*.0022*(1.+vm.w*4.);
  vec4 t=crisp(u); if(vm.x>.5&&vm.x<1.5){ o=vec4(vc.rgb*t.a,t.a)*vc.a; return; }
  if(vm.x>1.5&&vm.x<2.5){ vec2 s=1./vec2(textureSize(tex,0)); float a=textureLod(tex,(floor(v/s)+.5)*s+rimDir*s,0.).a; if(t.a>.5&&a<.5) t.rgb=mix(t.rgb,rim,.86); }
  if(vm.x<.5&&vm.w>0.) t.rgb=mix(t.rgb,fog*t.a,vm.w);
  o=t*vec4(vc.rgb,1.)*vc.a;
}`;
const POST_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D tex; uniform vec2 res; uniform float sat, flash, cell, lens, dark; uniform vec3 flashC, tone; uniform vec2 focus;
void main(){ vec2 u=v; vec2 d=(u-focus)*vec2(res.x/res.y,1.); float r=length(d); u+=(u-focus)*lens*(.16-r*r*.32); vec3 c=texture(tex,clamp(u,vec2(.0005),vec2(.9995))).rgb;
 float l=dot(c,vec3(.27,.6,.13)); c=mix(mix(vec3(l),tone*(.35+l*.9),.55),c,sat); c*=1.-dark*smoothstep(.35,1.05,r); c=mix(c,flashC,flash); o=vec4(c,1.); }`;

export class GL {
  constructor(canvas) {
    const g = (this.g = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    if (!g) throw new Error('This browser has no WebGL 2, which the performance needs.');
    this.canvas = canvas; this.max = 2400; this.stride = 12; this.buf = new Float32Array(this.max * 4 * this.stride); this.n = 0; this.draws = 0;
    this.p = this.prog(VS, FS, ['p', 'uv', 'c', 'm']); this.q = this.prog(`#version 300 es
in vec2 p; out vec2 v; void main(){ v=p; gl_Position=vec4(p*2.-1.,0.,1.); }`, POST_FS, ['p']);
    this.vao = g.createVertexArray(); g.bindVertexArray(this.vao); this.vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, this.vb); g.bufferData(g.ARRAY_BUFFER, this.buf.byteLength, g.DYNAMIC_DRAW);
    [2, 2, 4, 4].reduce((o, k, i) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, k, g.FLOAT, false, this.stride * 4, o * 4); return o + k; }, 0);
    const ix = new Uint16Array(this.max * 6); for (let i = 0; i < this.max; i++) ix.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, ix, g.STATIC_DRAW);
    this.vao2 = g.createVertexArray(); g.bindVertexArray(this.vao2); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.disable(g.DEPTH_TEST); g.enable(g.BLEND); this.fb = null; this.kind = 0; this.dis = 0; this.slant = 0; this.wob = 0; this.white = this.raw(new Uint8Array([255, 255, 255, 255]), 1, 1); this.add = false; this.live = new Set();
  }
  prog(vs, fs, at) { const g = this.g, p = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) { const h = g.createShader(k); g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS)) throw new Error('Shader: ' + g.getShaderInfoLog(h)); g.attachShader(p, h); } at.forEach((a, i) => g.bindAttribLocation(p, i, a)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error('Shader link: ' + g.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i < n; i++) { const q = g.getActiveUniform(p, i); u[q.name] = g.getUniformLocation(p, q.name); } return { p, u }; }
  raw(d, w, h) { const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, d); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); return { t, w, h }; }
  /** Upload a canvas or bitmap. repeat tiles in x; mip is for things seen from far away. */
  tex(src, { repeat = false, mip = false, into = null } = {}) {
    const g = this.g, s = src.c || src; this.flush(); const t = into ? into.t : g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); if (into) g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, s); else g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, s); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (into) return into; if (mip) g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, mip ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, repeat ? g.REPEAT : g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    const o = { t, w: s.width, h: s.height }; this.live.add(o); return o;
  }
  free(o) { if (o && this.live.delete(o)) this.g.deleteTexture(o.t); }
  resize(w, h) { const g = this.g; if (this.w === w && this.h === h) return; this.w = this.canvas.width = w; this.h = this.canvas.height = h; for (const k of ['A', 'B']) { if (this[k]) { g.deleteTexture(this[k].t); g.deleteFramebuffer(this[k].f); } const t = this.raw(null, w, h); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t.t, 0); this[k] = { ...t, f }; } }
  begin(cell, rim, time) { const g = this.g; this.cell = cell; this.draws = 0; g.bindFramebuffer(g.FRAMEBUFFER, this.A.f); g.viewport(0, 0, this.w, this.h); g.useProgram(this.p.p); const u = this.p.u; g.uniform2f(u.res, this.w, this.h); g.uniform1f(u.cell, cell); g.uniform3fv(u.rim, rim); g.uniform2f(u.rimDir, 1, -1); g.uniform1f(u.time, time); g.uniform1i(u.tex, 0); this.kind = this.dis = this.slant = this.wob = 0; this.add = false; g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); this.cur = null; g.clearColor(0.05, 0.05, 0.12, 1); g.clear(g.COLOR_BUFFER_BIT); }
  setFog(c) { this.flush(); this.g.useProgram(this.p.p); this.g.uniform3fv(this.p.u.fog, c); }
  setRim(c, dx = 1, dy = -1) { this.flush(); this.g.useProgram(this.p.p); this.g.uniform3fv(this.p.u.rim, c); this.g.uniform2f(this.p.u.rimDir, dx, dy); }
  blend(add) { if (add === this.add) return; this.flush(); this.add = add; const g = this.g; if (add) g.blendFunc(g.ONE, g.ONE); else g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); }
  flush() { if (!this.n) return; const g = this.g; g.bindVertexArray(this.vao); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.cur.t); g.bindBuffer(g.ARRAY_BUFFER, this.vb); g.bufferSubData(g.ARRAY_BUFFER, 0, this.buf, 0, this.n * 4 * this.stride); g.drawElements(g.TRIANGLES, this.n * 6, g.UNSIGNED_SHORT, 0); this.n = 0; this.draws++; }
  /** Quad from four screen-space corners: top-left, top-right, bottom-left, bottom-right. */
  quad(t, x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, r = 1, gg = 1, b = 1, a = 1) {
    if (t !== this.cur || this.n >= this.max) { this.flush(); this.cur = t; } const B = this.buf, P = [x0, y0, u0, v0, x1, y1, u1, v0, x2, y2, u0, v1, x3, y3, u1, v1]; let o = this.n * 4 * this.stride;
    for (let i = 0; i < 4; i++) { B[o++] = P[i * 4]; B[o++] = P[i * 4 + 1]; B[o++] = P[i * 4 + 2]; B[o++] = P[i * 4 + 3]; B[o++] = r; B[o++] = gg; B[o++] = b; B[o++] = a; B[o++] = this.kind; B[o++] = this.dis; B[o++] = this.slant; B[o++] = this.wob; } this.n++;
  }
  /** Copy what has been drawn so far, for reflections. */
  snapshot() { this.flush(); const g = this.g; g.bindFramebuffer(g.READ_FRAMEBUFFER, this.A.f); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, this.B.f); g.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, g.COLOR_BUFFER_BIT, g.NEAREST); g.bindFramebuffer(g.FRAMEBUFFER, this.A.f); return this.B; }
  end(o) { this.flush(); const g = this.g; g.bindFramebuffer(g.FRAMEBUFFER, null); g.useProgram(this.q.p); g.disable(g.BLEND); const u = this.q.u; g.uniform2f(u.res, this.w, this.h); for (const k of ['sat', 'flash', 'lens', 'dark']) g.uniform1f(u[k], o[k]); g.uniform1f(u.cell, this.cell); g.uniform3fv(u.flashC, o.flashC); g.uniform3fv(u.tone, o.tone); g.uniform2f(u.focus, o.fx, 1 - o.fy); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.A.t); g.bindVertexArray(this.vao2); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); g.enable(g.BLEND); }
}
