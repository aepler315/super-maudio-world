// Window Row: a night city of stacked crooked rooftops whose windows are a score. Late in the song the houses turn out to have been listening.
import { px, hash, clamp, lerp, mix, rgb, hsl, bayer } from '../../art/px.js';

const TAU = Math.PI * 2, R_ = Math.round, F_ = Math.floor;
function turn(c, d) { const [r, g, b] = rgb(c).map(v => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, k = M - m; if (!k) return c; const s = l > .5 ? k / (2 - M - m) : k / (M + m); const h = M === r ? ((g - b) / k) % 6 : M === g ? (b - r) / k + 2 : (r - g) / k + 4; return hsl(h * 60 + d, s, l); }
const fogged = (R, fog, u) => R.map(c => mix(c, fog, u));

// ---------- general helpers ----------
/** Recolour a silhouette from its own shape: first step whose offset pixel is empty wins, so light hugs the upper right contour. */
function shade(p, base, steps) {
  const im = p.g.getImageData(0, 0, p.w, p.h), d = im.data, w = p.w, h = p.h, a = new Uint8Array(w * h), C = steps.map(s => rgb(s[2])), B = rgb(base);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 40 ? 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!a[i]) continue; let c = B; for (let k = 0; k < steps.length; k++) { const X = x + steps[k][0], Y = y + steps[k][1]; if (Y < 0 || (X >= 0 && X < w && Y < h && !a[Y * w + X])) { c = C[k]; break; } } d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
  p.g.putImageData(im, 0, 0); return p;
}
/** Stepped, dithered veil of one colour over what is already painted: none at y0, full amount from y1 down. */
function veil(p, y0, y1, col, amt, x0 = 0) {
  const [r, g, b] = rgb(col), n = 7; p.g.save(); p.g.globalCompositeOperation = 'source-atop'; p.g.fillStyle = `rgba(${r},${g},${b},${1 - Math.pow(1 - amt, 1 / n)})`;
  for (let y = Math.max(0, F_(y0)); y < p.h; y++) { const v = clamp((y - y0) / (y1 - y0)) * n, f = v - F_(v); for (let i = 0; i < F_(v); i++) p.g.fillRect(0, y, p.w, 1); if (f > 0) for (let q = 0; q < 4; q++) if (bayer(q, y) < f) for (let x = (((q - x0) % 4) + 4) % 4; x < p.w; x += 4) p.g.fillRect(x, y, 1, 1); }
  p.g.restore(); return p;
}
/** Dissolve the last n rows into nothing, so no layer ever shows a cut edge. */
function dissolve(p, n) { const im = p.g.getImageData(0, p.h - n, p.w, n), d = im.data; for (let y = 0; y < n; y++) for (let x = 0; x < p.w; x++) if (bayer(x, y) < (y + 1) / n) d[(y * p.w + x) * 4 + 3] = 0; p.g.putImageData(im, 0, p.h - n); return p; }
/** Bend a painted thing by shifting rows. f(height above base) -> px. */
function bend(p, base, f) { const q = px(p.w, p.h); let y = 0; while (y < p.h) { const s = R_(f(base - y)); let e = y + 1; while (e < p.h && R_(f(base - e)) === s) e++; q.g.drawImage(p.c, 0, y, p.w, e - y, s, y, p.w, e - y); y = e; } return q; }
const wrap = (p, src, x, y) => { for (const k of [-p.w, 0, p.w]) if (x + k < p.w && x + k + src.w > 0) p.draw(src, x + k, y); };
const thrice = (W, fn) => { fn(-W); fn(0); fn(W); };
/** Hanging line; returns the point at u. */
function sag(p, x0, y0, x1, y1, d, col) { const f = u => [lerp(x0, x1, u), lerp(y0, y1, u) + d * 4 * u * (1 - u)], n = Math.max(4, Math.abs(x1 - x0) >> 2), a = []; for (let i = 0; i <= n; i++) a.push(f(i / n)); p.curve(a, col); return f; }
function spr(rows, map, flipY = false) { const p = px(Math.max(...rows.map(r => r.length)), rows.length); rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (map[r[x]]) p.dot(x, flipY ? rows.length - 1 - y : y, map[r[x]]); }); return p; }

// ---------- architecture ----------
function tank(p, x, y, w, h, R, leg = h >> 1, ink = R[0]) { // x = centre, y = foot
  const l = R_(x - w / 2), t = y - leg - h, cap = R_(w * .42); p.line(l + 2, y, l + 3, y - leg, R[1]).line(l + w - 3, y, l + w - 4, y - leg, R[3]); if (leg > 7) p.line(l + 3, y - 1, l + w - 4, y - leg, R[1]).line(l + w - 4, y - 1, l + 3, y - leg, R[2]);
  p.rect(l - 1, y - leg - 1, w + 2, 2, ink); for (const [a, b, c] of [[0, .2, 1], [.2, .62, 2], [.62, .86, 3], [.86, 1, 4]]) p.rect(l + R_(a * w), t, R_(b * w) - R_(a * w), h - 1, R[c]);
  for (let j = 3; j < h - 2; j += Math.max(5, h >> 2)) p.rect(l, t + j, w, 1, R[1]).rect(l + R_(w * .62), t + j, w - R_(w * .62), 1, R[2]);
  p.poly([[l - 2, t + 1], [x, t - cap], [l + w + 2, t + 1]], R[2]).poly([[x, t - cap], [l + w + 2, t + 1], [x + w * .12, t + 1]], R[4]).rect(l - 2, t, w + 4, 1, R[1]).rect(x + 1, t, w / 2 + 1, 1, R[5]);
}
function aerial(p, x, y, h, c, c2 = c) { p.rect(x, y - h, 1, h, c); for (let i = 0; i < 3; i++) p.rect(x - 4 + i, y - h + 1 + i * 3, 9 - i * 2, 1, c2); }
function chimney(p, x, y, w, h, R) { const s = Math.max(1, w >> 2); p.rect(x, y - h, w, h, R[2]).rect(x + w - s, y - h, s, h, R[4]).rect(x - 1, y - h, w + 2, 2, R[3]).rect(x + (w >> 1), y - h, (w >> 1) + 1, 1, R[5]).rect(x + 1, y - h - 2, Math.max(1, w - 3), 2, R[1]); }
/** Speaker cone. The bowl is concave, so its lower left catches the moon. */
function cone(p, x, y, r, R, L, on = 0) {
  p.disc(x, y, r + 2, R[0]).disc(x, y, r + 1, R[2]); for (let i = 0; i < r * 5; i++) { const a = -Math.PI * .62 + i / (r * 5) * Math.PI * .84; p.dot(x + Math.cos(a) * (r + .6), y + Math.sin(a) * (r + .6), R[5]); }
  p.disc(x, y, r - .6, R[1]).disc(x, y, r - Math.max(1.6, r * .16), R[0]).disc(x - r * .07, y + r * .09, r * .72, on ? L[0] : R[1]).disc(x - r * .13, y + r * .15, r * .55, on > 1 ? L[1] : on ? mix(L[0], L[1], .45) : R[2]);
  p.disc(x, y, r * .34, R[0]).disc(x, y, r * .28, on ? L[2] : R[3]); if (r > 6) p.disc(x + r * .08, y - r * .08, r * .14, on ? L[4] : R[5]);
}
function rail(p, x, y, w, R, h = 8, step = 4) { for (let i = 1; i < w; i += step) p.rect(x + i, y - h, 1, h, R[2]); p.rect(x, y - h, w, 1, R[4]).rect(x + w - 1, y - h, 1, h, R[4]); }
function balcony(p, x, y, w, R, ink, deep = 5) { p.poly([[x + 5, y + 3], [x + 12, y + 3], [x + 12, y + 11]], R[1]).poly([[x + w - 5, y + 3], [x + w - 12, y + 3], [x + w - 12, y + 11]], R[2]); p.rect(x - 1, y - 1, w + 2, deep + 1, ink).rect(x, y, w, deep - 1, R[3]).rect(x, y, w, 1, R[5]).rect(x, y + deep - 2, w, 1, R[1]); rail(p, x, y, w, R); }
/** Hanging wash: shirt, sheet, trousers, socks. */
function wash(p, x, y, c, k, w = 9) {
  const d = mix(c, '#1c1048', .42), l = mix(c, '#fff2d0', .4);
  if (k === 0) p.poly([[x, y], [x + w, y], [x + w + 2, y + 4], [x + w - 1, y + 5], [x + w - 1, y + 13], [x + 1, y + 13], [x + 1, y + 5], [x - 2, y + 4]], c).rect(x + 1, y + 5, 2, 8, d).rect(x + w - 2, y + 1, 1, 11, l);
  else if (k === 1) p.rect(x, y, w, 15, c).rect(x, y, 2, 15, d).rect(x + w - 2, y, 1, 14, l).rect(x + w * .5, y + 2, 1, 11, d).rect(x + 1, y + 15, w - 2, 1, d);
  else if (k === 2) p.rect(x, y, w - 1, 6, c).rect(x, y + 6, 3, 9, d).rect(x + w - 4, y + 6, 3, 9, c).rect(x + w - 2, y + 6, 1, 8, l);
  else p.rect(x, y, 3, 8, c).rect(x, y + 6, 5, 3, c).rect(x, y, 1, 8, d).rect(x + 6, y, 3, 8, c).rect(x + 6, y + 6, 5, 3, c);
}
function horn(p, x, y, s, dir, R, L, on) { // listening trumpet
  for (let i = 0; i <= s; i++) { const u = i / s, r = 1.5 + u * u * s * .55, X = x + dir * i, Y = y - u * s * .35; p.rect(X, Y - r, 1, r * 2, R[2]).rect(X, Y - r, 1, Math.max(1, r * .7), dir > 0 ? R[4] : R[3]).rect(X, Y - r, 1, 1, R[5]); }
  const X = x + dir * s, Y = y - s * .35, r = 1.5 + s * .55; p.oval(X, Y, Math.max(2, s * .2), r + 1, R[4]).oval(X, Y, Math.max(1, s * .2 - 1), r - 1, on ? L[1] : R[0]).oval(X, Y + 1, Math.max(1, s * .1 - .5), r * .5, on ? L[3] : R[1]);
}
/** The face hidden in a facade: windows for eyes, a bay for a nose, an arcade for a mouth. */
function face(p, x, y, w, R, L, o = {}) {
  const r = w * .165, lx = x + w * .27, rx = x + w * .75, ey = y + r * 2.1, look = o.look ?? .3, S = o.seed || 0, lid = o.lid ?? .3, A = o.A || R;
  for (const [cx, s] of [[lx, 1], [rx, .94]]) { const q = r * s, H = R_(q * 1.2);
    p.disc(cx, ey - 1, q + 3, R[4]).rect(cx - q - 3, ey, q * 2 + 7, H + 3, R[4]).disc(cx, ey - 1, q + 1.6, R[0]).rect(cx - q - 1, ey, q * 2 + 3, H + 1, R[0]);
    p.disc(cx, ey - 1, q, L[3]).rect(cx - q, ey, q * 2 + 1, H, L[3]).rect(cx - q, ey + H - R_(q * .5), q * 2 + 1, R_(q * .5), L[2]).rect(cx, ey - q, 1, q + H, L[2]).rect(cx - q, ey + H * .3, q * 2, 1, L[2]);
    const ix = cx + look * q * .55, iy = ey + H * .28; p.disc(ix, iy, q * .56, R[0]).disc(ix, iy, q * .4, o.iris || R[1]).disc(ix, iy, q * .22, '#0b0620').rect(ix + q * .12, iy - q * .42, Math.max(1, q * .26), Math.max(1, q * .26), L[4]);
    const lh = R_((q + H) * lid); p.g.save(); p.g.beginPath(); p.g.rect(R_(cx - q - 1), R_(ey - q - 1), R_(q * 2 + 3), lh + 1); p.g.clip(); p.disc(cx, ey - 1, q, R[3]).rect(cx - q, ey, q * 2 + 1, H, R[3]); for (let j = 1; j < lh; j += 3) p.rect(cx - q, ey - q + j, q * 2 + 1, 1, R[2]); p.g.restore(); p.rect(cx - q, ey - q + lh, q * 2 + 1, 1, R[0]);
    p.rect(cx - q - 5, ey + H + 2, q * 2 + 11, 2, R[5]).rect(cx - q - 4, ey + H + 4, q * 2 + 9, 2, R[1]);
    const t = (cx === lx ? 1 : -1) * (o.brow ?? 2), by = ey - q - 7, n = q * 2 + 8, th = Math.max(3, r * .42); for (let i = 0; i < n; i++) { const yy = by + lerp(t, -t, i / n) - 2 * Math.sin(i / n * Math.PI); p.rect(cx - q - 4 + i, yy, 1, th, F_(i / 4) % 2 ? A[2] : A[4]).rect(cx - q - 4 + i, yy + th, 1, 1, R[0]).rect(cx - q - 4 + i, yy, 1, 1, A[5]); }
  }
  const nx = x + w * .51, nw = Math.max(2.5, w * .075), ny = ey + r * .2, nh = r * 2; p.poly([[nx - nw / 2, ny], [nx + nw / 2, ny], [nx + nw, ny + nh], [nx - nw, ny + nh]], R[3]).poly([[nx + nw / 4, ny], [nx + nw / 2, ny], [nx + nw, ny + nh], [nx + nw / 4, ny + nh]], R[5]).rect(nx - nw, ny + nh, nw * 2, 2, R[0]);
  const my = ey + r * 3.7, m = o.mouth ?? F_(hash(S, 3) * 3), mw = w * [.3, .15, .32][m], mh = r * [.9, 1.2, .55][m], cx = x + w * .5;
  p.oval(cx, my + mh * .4, mw + 3, mh + 3, R[4]).oval(cx, my + mh * .4, mw + 1, mh + 1, R[0]).oval(cx, my + mh * .75, mw * .72, mh * .5, L[0]).oval(cx, my + mh, mw * .45, mh * .24, L[1]);
  if (m !== 1) for (let i = -mw + 3; i < mw - 3; i += 5) p.rect(cx + i, my - mh * .4, 3, 3, L[3]); else p.oval(cx, my + mh * .7, mw * .5, mh * .5, L[1]).oval(cx, my + mh * .9, mw * .3, mh * .28, L[3]);
}
const WIN = [[2, 3, 5, 6], [4, 6, 9, 12], [6, 10, 13, 20]], PAD = 60, TOP = 110;
/** A crooked house: front in shade, right flank and right roof plane in moonlight. Its left foot is at (PAD, TOP + h). */
function house({ w, h, roof = 'flat', R, L, seed = 0, k = 1, lit = .3, side = R_(w * .24), T = R, tilt = 0, wob = 2, fa = null, top = null }) {
  const p = px(w + PAD * 2, h + TOP), x = PAD, y = TOP, fw = w - side, H = n => hash(seed, n), [ww, wh, gx, gy] = WIN[k], base = TOP + h;
  p.rect(x, y, fw, h, R[2]).rect(x + fw, y, side, h, R[3]).rect(x, y, 1 + (k > 0), h, R[1]); if (k) p.rect(x + fw, y, 1, h, R[4]).rect(x + w - 1, y, 1, h, R[4]);
  if (k) for (let i = 0; i < h * fw / 260; i++) p.rect(x + 3 + F_(hash(seed, i, 7) * (fw - 12)), y + F_(hash(seed, i, 8) * h / 4) * 4, 5 + hash(seed, i, 9) * 4, 2, mix(R[1], R[2], .45));
  // windows as a score: five floors to a stave, a phrase wandering across them, a rest floor between staves
  const y0 = 7 + (fa ? R_(w * 1.12) : 0), cols = F_((fw - 5) / gx), rows = F_((h - y0) / gy), ox = R_((fw - cols * gx + gx - ww) / 2);
  for (let j = 0; j < rows; j++) { const st = F_(j / 6), ln = j % 6; if (ln < 5 && k < 2) p.rect(x + 2, y + y0 + j * gy + wh + 1, fw - 3, 1, mix(R[2], R[3], .5));
    for (let i = 0; i < cols; i++) { const X = x + ox + i * gx, Y = y + y0 + j * gy, ph = seed * 1.7 + st * 2.1, want = clamp(R_(2 + 1.9 * Math.sin(i * (.55 + H(30) * .7) + ph) + (hash(seed, i, st + 40) - .5) * 1.4), 0, 4), hit = ln === want && hash(seed, i, st + 60) < lit * 2.9, party = hash(seed, j, 77) < lit * .16;
      if (ln === 5 && !party) { if (!i) p.rect(x, Y + 1, fw, 2, R[3]).rect(x + fw, Y + 1, side + 1, 2, R[4]).rect(x, Y + 3, fw, 1, R[1]); continue; }
      if (hit || party) { const c = L[hash(seed, i, j + 90) < .62 ? 3 : 2], bw = hit && k < 2 && i ? 2 : 0; p.rect(X - bw, Y, ww + bw, wh, c); if (k) p.rect(X, Y + wh - 2, ww, 2, L[2]).rect(X, Y + wh, ww + 1, 1, R[4]); if (k > 1) p.rect(X + (ww >> 1), Y, 1, wh, L[1]).rect(X, Y + 4, ww, 1, L[1]).rect(X - 1, Y - 1, ww + 2, 1, R[0]);
        if (hit && k < 2 && ln > 1) { const s = mix(R[2], L[2], .6); p.rect(X + ww, Y - gy * 1.5, 1, gy * 1.5 + 2, s); if (i % 2 === 0) p.rect(X + ww, Y - gy * 1.5, gx * .6, 1 + (k > 0), s); } }
      else { p.rect(X, Y, ww, wh, R[1]); if (k > 1) p.rect(X - 1, Y - 1, ww + 2, 1, R[0]).rect(X, Y + wh, ww + 1, 1, R[3]).rect(X + ww - 2, Y + 1, 1, 3, R[2]); } } }
  if (side > 9) for (let j = 1; j < rows; j += 2) if (hash(seed, j, 5) < .7) p.rect(x + fw + (side >> 1) - 1, y + y0 + j * gy, Math.max(2, ww - 1), wh, hash(seed, j, 6) < lit ? L[2] : R[2]);
  if (k < 2 && !fa && H(50) < .55 && h > 150) { const bw = R_(fw * .34), bx = x + R_(fw * (.12 + H(51) * .45)), by = y + y0 + gy * 3 + 1, bh = gy * (7 + F_(H(52) * 5)); p.rect(bx - 2, by + 3, 2, bh, R[1]).rect(bx, by, bw, bh, R[2]).rect(bx + bw - 3, by, 3, bh, R[4]).poly([[bx - 2, by + 1], [bx + 3, by - 5], [bx + bw - 3, by - 5], [bx + bw + 2, by + 1]], T[3]).rect(bx + bw * .5, by - 5, bw * .5 - 2, 1, T[5]).poly([[bx, by + bh], [bx + bw, by + bh], [bx + bw - 4, by + bh + 6], [bx + 4, by + bh + 6]], R[1]); for (let j = 1; j * gy < bh - 2; j++) p.rect(bx + 3, by + j * gy - wh + 1, bw - 9, wh, hash(seed, j, 53) < .2 + lit ? L[j % 3 ? 3 : 2] : R[1]); }
  p.rect(x, y, fw, 2 + k, R[1]); // eave shadow
  const cx = x + fw * .5, tiles = (a, b, l, r, c) => { for (let j = a; j < b; j += 4) { const u = (j - a) / (b - a); p.rect(l(u), j, r(u) - l(u), 1, c); } };
  if (roof === 'gable') { const rh = R_(fw * (.62 + H(1) * .3)), t = y - rh, ax = cx + (H(2) - .5) * 6; p.poly([[x - 3, y + 1], [ax, t], [x + fw + 3, y + 1]], R[2]).poly([[x + fw + 3, y + 1], [ax, t], [ax + side, t], [x + w + 4, y + 1]], T[4]); tiles(t + 4, y, u => lerp(ax, x + fw + 3, u * .94 + .06), u => lerp(ax + side, x + w + 4, u), T[3]); p.line(ax, t, x - 3, y, T[1], 2).line(ax, t, x + fw + 3, y, R[1]).rect(ax, t, side, 1, T[5]).disc(cx, y - rh * .34, Math.max(1.5, fw * .08), H(3) < .75 ? L[3] : R[0]); chimney(p, R_(ax + side * .5 + 3), R_(t + rh * .45), 4 + k * 2, R_(rh * .5), R); if (H(4) < .5) aerial(p, R_(ax), t, 10 + 5 * k, R[2]); }
  else if (roof === 'mansard') { const rh = R_(16 + fw * .3), i = R_(rh * .4), t = y - rh; p.poly([[x - 3, y], [x + i, t], [x + fw - 2, t], [x + fw + 3, y]], T[2]).poly([[x + fw + 3, y], [x + fw - 2, t], [x + w - i * .6, t], [x + w + 4, y]], T[4]); tiles(t + 3, y, u => lerp(x + i, x - 3, u), u => lerp(x + fw - 2, x + fw + 3, u), T[1]); tiles(t + 3, y, u => lerp(x + fw - 2, x + fw + 3, u), u => lerp(x + w - i * .6, x + w + 4, u), T[3]); p.rect(x + i, t, w - i * 1.6, 1, T[5]); const n = Math.max(1, F_(fw / (16 + 10 * k))); for (let q = 0; q < n; q++) { const X = R_(x + fw * (q + .5) / n + 2), dw = 5 + k * 3, dy = R_(y - rh * .62); p.poly([[X - dw / 2 - 2, dy], [X, dy - 5 - k * 2], [X + dw / 2 + 2, dy]], T[4]).rect(X - dw / 2, dy, dw, rh * .5, R[1]).rect(X - dw / 2 + 1, dy + 1, dw - 2, rh * .5 - 2, hash(seed, q, 21) < .6 ? L[3] : R[0]); } chimney(p, R_(x + fw * .75), t + 1, 5 + k * 2, 10 + k * 5, R); }
  else if (roof === 'spire') { const rh = R_(w * 1.45), t = y - rh, ax = x + w * .5 + (H(2) - .3) * 5; p.poly([[x - 3, y], [ax - 1, t], [ax + 1, t], [x + w + 3, y]], T[2]).poly([[ax, t], [ax + 1, t], [x + w + 3, y], [x + fw - 1, y]], T[4]); tiles(t + 6, y, u => lerp(ax, x - 3, u), u => lerp(ax, x + fw, u), T[1]); p.rect(x - 3, y, w + 6, 2, T[1]).rect(x + fw, y, side + 3, 1, T[5]).rect(ax, t - 9, 1, 10, T[3]).disc(ax, t - 4, 1.4, L[2]); }
  else if (roof === 'dome') { const r = w * .5, c = x + r; p.disc(c, y - r * .35, r + 1, T[2]).rect(c - r - 1, y - r * .35, w + 2, r * .4, T[2]).oval(c + r * .3, y - r * .5, r * .55, r * .72, T[4]).oval(c + r * .12, y - r * .42, r * .5, r * .7, T[3]).poly([[c - 5, y - r * 1.25], [c, y - r * 1.95], [c + 5, y - r * 1.25]], T[3]).rect(c, y - r * 1.95 - 7, 1, 8, T[3]).rect(x - 2, y - 1, w + 4, 3, R[1]).rect(x + fw * .6, y - 1, w * .6, 1, T[5]); }
  else if (roof === 'step') { for (let i = 3; i >= 0; i--) { const iw = fw * (1 - i * .24), hh = 6 + k * 3, Y = y - (i + 1) * hh; p.rect(cx + iw / 2, Y + 3, side, hh, T[3]).rect(cx + iw / 2, Y + 3, side, 1, T[5]).rect(cx - iw / 2, Y, iw, hh, R[2]).rect(cx - iw / 2, Y, iw, 1, R[4]).rect(cx + iw / 2 - 2, Y, 2, hh, R[4]); } p.disc(cx, y - 9 - k * 3, 2 + k * 1.5, L[3]); }
  else { const t = y - 3 - k; p.rect(x - 2, t, fw + 2, 4 + k, R[3]).rect(x + fw, t, side + 2, 4 + k, R[4]).rect(x - 2, t, w + 4, 1, R[5]).rect(x - 2, y + 1, fw + 2, 1, R[1]); const q = top || ['tank', 'hut', 'aerials', 'none'][F_(H(5) * 4)];
    if (q === 'tank') tank(p, R_(x + w * (.4 + H(6) * .25)), t, R_(clamp(w * .32, 9, 30)), R_(clamp(w * .3, 8, 28)), T, 5 + k * 4);
    if (q === 'hut') p.rect(x + w * .35, t - 9 - k * 4, w * .3, 9 + k * 4, R[2]).rect(x + w * .58, t - 9 - k * 4, w * .1, 9 + k * 4, R[4]).rect(x + w * .33, t - 10 - k * 4, w * .38, 2, R[5]).rect(x + w * .42, t - 6 - k * 2, 3 + k, 6 + k * 2, L[2]);
    if (q === 'aerials') { aerial(p, R_(x + w * .3), t, 14 + 8 * k, R[3]); aerial(p, R_(x + w * .42), t, 9 + 5 * k, R[2]); chimney(p, R_(x + w * .7), t, 5 + k, 8 + k * 4, R); } }
  if (fa) { const ear = clamp(w * .24, 10, 30); horn(p, x + 2, y + w * .5, ear, -1, T, L, 1); horn(p, x + w - 2, y + w * .5, ear, 1, T, L, 1); face(p, x + 2, y + w * .06, w - 5, R, L, { seed, ...fa }); }
  return bend(p, base, v => tilt * Math.pow(clamp(v / (h + 40), 0, 1.4), 1.7) + wob * Math.sin(v * .021 + seed));
}
const put = (p, x, y, s) => wrap(p, house(s), x - PAD, y - s.h - TOP); // y = canvas y of its foot
/** A street that has let go of the ground: lane, kerbs, lamps and cars on a ribbon. f(u) -> [x, y, breadth] */
function street(p, W, f, R, L, n, seed) {
  const at = []; for (let i = 0; i <= n; i++) { const [x, y, b] = f(i / n); at.push([R_(x), R_(y), Math.max(2, R_(b))]); }
  const all = (x, fn) => { for (const k of [-W, 0, W]) if (x + k > -14 && x + k < W + 14) fn(x + k); };
  at.forEach(([x, y, b], i) => all(x, X => p.rect(X, y + b, 2, 3 + F_(hash(F_(i / 9), seed) * 5), R[1]).rect(X, y + b, 2, 2, R[2])));
  at.forEach(([x, y, b]) => all(x, X => p.rect(X, y, 2, b, R[3]).rect(X, y, 2, 1, R[5]).rect(X, y + b - 1, 2, 1, R[4])));
  at.forEach(([x, y, b], i) => all(x, X => { if (b > 4 && i % 26 < 11) p.dot(X, y + (b >> 1), L[3]); if (i % 74 === 40) p.rect(X, y - 13, 1, 14, R[3]).rect(X - 4, y - 13, 5, 1, R[4]).rect(X - 5, y - 12, 3, 2, L[3]); if (i % 118 === 90 && b > 4) p.rect(X - 5, y - 2, 11, 4, R[2]).rect(X - 2, y - 5, 6, 3, R[2]).rect(X - 5, y - 2, 11, 1, R[5]).rect(X + 6, y, 2, 1, L[4]).rect(X - 6, y, 1, 1, '#ff6a6a').rect(X - 1, y - 4, 4, 2, L[2]); }));
}
/** Shaped cumulus from discs on a flat sill, lit from the upper right. */
function cloud(w, h, seed, cols) {
  const p = px(w, h), n = Math.max(5, F_(w / 20)), env = u => Math.pow(Math.sin(u * Math.PI), .7) * (.3 + .7 * Math.exp(-Math.pow((u - .4 - hash(seed, 1) * .2) / .2, 2)));
  for (let i = 0; i < n; i++) { const u = (i + .5) / n, e = env(u) * (.8 + .3 * hash(seed, i)), r = Math.max(3, h * (.1 + .16 * e)), Y = h - 3 - Math.max(r, (h - 6) * Math.min(1, e) - r), X = clamp(u * w, r + 1, w - r - 2); p.disc(X, Y, r, '#fff').poly([[X - r, Y], [X + r, Y], [X + r + 6, h - 3], [X - r - 6, h - 3]], '#fff'); }
  for (let j = 0; j < 5; j++) { const l = w * .07 * hash(seed, j, 3) + (5 - j) * 1.5, r = w * .07 * hash(seed, j, 4) + (5 - j) * 1.5; p.erase(0, h - 8 + j, R_(l), 1).erase(w - R_(r), h - 8 + j, w, 1); } p.erase(0, h - 3, R_(w * .16), 3).erase(R_(w * .8), h - 3, w, 3).rect(w * .16, h - 3, w * .64, 1, '#fff');
  shade(p, cols[0], [[1, -2, cols[3]], [3, -5, cols[2]], [7, -11, cols[1]]]); p.g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < n * 1.2; i++) { const u = .16 + .66 * hash(seed, i, 7), e = env(u), r = h * (.07 + .13 * e * hash(seed, i, 8)), X = u * w, Y = h - 3 - (h - 8) * e * (.25 + .4 * hash(seed, i, 9)) + r * .4; if (r < 4) continue; p.disc(X, Y, r, cols[2]).disc(X - 1.5, Y + 2.5, r, cols[1]).disc(X - 5, Y + 9, r + 2, cols[0]).rect(X - r - 4, Y + r * .4, r * 2 + 6, r, cols[0]); }
  p.g.globalCompositeOperation = 'source-over'; return p;
}
const streak = (p, x, y, w, c, c2) => thrice(p.w, k => p.rect(x + k, y, w, 2, c).rect(x + k + w * .12, y - 1, w * .6, 1, c2).rect(x + k + w * .2, y + 2, w * .5, 1, c).rect(x + k - w * .1, y + 1, w * .1, 1, c).rect(x + k + w, y, w * .14, 1, c2));

// ---------- sky ----------
const MOON = [612, 122, 48];
function moon(p, P, stage) {
  const [x, y, r] = MOON, M = P.moonR; const G = rgb(stage > 1 ? P.win[3] : P.light); // halo in dithered steps; the open window also throws a shaft of lamplight down over the town
  p.map((X, Y, a, b, c) => { const d = Math.hypot(X - x, Y - y) / r; let q = d < 3.4 ? Math.pow(1 - d / 3.4, 1.5) * 5 : 0; if (stage > 1 && Y > y) { const t = (Y - y) / 300, m = x - t * 210, wd = r * .8 + t * 120, e = 1 - Math.abs(X - m) / wd; if (e > 0) q += Math.min(1, e * 5) * 2.3 * (1 - t * .5); } if (q <= 0) return null; q = (F_(q) + (bayer(X, Y) < q - F_(q) ? 1 : 0)) * .085; return q ? [lerp(a, G[0], q), lerp(b, G[1], q), lerp(c, G[2], q), 255] : null; });
  if (stage < 2) { p.disc(x, y, r, M[2]).disc(x + 4, y - 4, r - 5, M[3]); for (const [a, b, q] of [[-18, 6, 11], [-2, 22, 7], [12, -14, 9], [-22, -16, 5], [24, 10, 5], [2, 2, 4]]) p.oval(x + a, y + b, q, q * .8, M[2]).oval(x + a - 1, y + b + 1, q - 2, q * .8 - 2, mix(M[1], M[2], .5)); if (stage) { p.g.globalAlpha = .55; p.rect(x - 1, y - r + 2, 2, r * 2 - 4, M[1]).rect(x - r + 2, y - 1, r * 2 - 4, 2, M[1]).ring(x, y, r - 4, M[1]); p.g.globalAlpha = 1; } return; }
  // the moon was somebody's window all along
  const q = r + 10; p.poly([[x - q + 4, y - q + 14], [x - q - 34, y - q - 2], [x - q - 34, y + q + 4], [x - q + 4, y + q - 14]], M[0]).poly([[x + q - 4, y - q + 14], [x + q + 30, y - q - 6], [x + q + 30, y + q + 8], [x + q - 4, y + q - 14]], M[1]);
  for (let j = 0; j < 11; j++) { const v = j / 10; p.line(x - q - 29, y - q + 8 + v * (q * 2 - 12), x - q - 2, y - q + 20 + v * (q * 2 - 40), mix(M[0], P.sky[1], .5)).line(x + q + 26, y - q + 4 + v * (q * 2 - 4), x + q, y - q + 20 + v * (q * 2 - 40), M[2]); }
  p.disc(x, y, q, P.ink).disc(x + 1, y - 1, q - 1, M[2]).disc(x, y, q - 5, M[0]).disc(x, y, r + 2, P.win[3]).disc(x + 6, y - 6, r - 7, P.win[4]);
  // the listener inside, chin on hand
  const s = P.sky[1]; p.g.save(); p.g.beginPath(); p.g.arc(x, y, r + 2, 0, TAU); p.g.clip(); p.oval(x, y + r * .8, r * .8, r * .3, P.win[2]).oval(x - 4, y + 44, 34, 22, s).limb(x - 6, y + 20, 5, x - 4, y + 34, 9, s).oval(x - 6, y + 4, 14, 17, s).disc(x - 8, y - 15, 9, s).limb(x + 20, y + 40, 6, x + 9, y + 15, 4, s).limb(x - 34, y - 34, 3, x - 40, y + 30, 11, P.rose[3]).limb(x + 36, y - 32, 3, x + 43, y + 30, 11, P.rose[4]).oval(x - 1, y + 3, 3, 2, P.win[4]); p.g.restore();
  p.rect(x - r - 14, y + r - 2, r * 2 + 28, 6, M[1]).rect(x - r - 14, y + r - 2, r * 2 + 28, 2, M[3]);
}
function sky(P, stage, seed) {
  const p = px(960, 540); P = { ...P, sky: P.skies[stage] }; p.bands(0, 0, 960, 336, P.sky); p.bands(0, 336, 960, 204, [mix(P.sky[4], P.sky[2], .35), mix(P.sky[3], P.mist[stage], .5), P.mist[stage], P.mist[stage]]);
  for (let i = 0; i < 150; i++) { const x = hash(i, 11, seed) * 960, y = Math.pow(hash(i, 12, seed), 1.6) * 230, d = Math.hypot(x - MOON[0], y - MOON[1]); if (d < 105) continue; const b = hash(i, 13); p.dot(x, y, mix(P.sky[2], P.light, .3 + b * .45)); if (b > .93) p.dot(x - 1, y, P.sky[3]).dot(x + 1, y, P.sky[3]).dot(x, y - 1, P.sky[3]).dot(x, y + 1, P.sky[3]); }
  if (stage > 0) for (let l = 0; l < 5; l++) for (let x = 0; x < 960; x += 2) { const y = 88 + l * (7 + 3 * Math.sin(x * .004)) + 46 * Math.sin(x * .0052 + .6) + 14 * Math.sin(x * .013); if (stage > 1 || bayer(x >> 1, 0) < .4) p.rect(x, y, 2, 1, mix(P.sky[1], P.sky[3], stage > 1 ? .8 : .5)); if (stage > 1 && (x + l * 74) % 150 === 0 && hash(x, l) < .8) p.oval(x, y, 3, 2, P.light).rect(x + 3, y - 15, 1, 15, P.light); }
  moon(p, P, stage);
  // the bay, with the moon broken up on it
  const hz = 336; p.rect(0, hz, 960, 1, mix(P.sky[5], P.light, .35)); for (let i = 0; i < 150; i++) { const y = hz + 3 + Math.pow(hash(i, 31), 1.5) * 100, w = 6 + (y - hz) * .5 * hash(i, 32); p.rect(hash(i, 33) * 960, y, w, 1, mix(P.sky[4], P.sky[hash(i, 34) < .5 ? 5 : 2], .3)); }
  for (let y = hz + 1; y < 470; y += 2) { const u = (y - hz) / 134, w = 10 + 40 * u; for (let k = 0; k < 3; k++) { const a = hash(y, k, 35) * 2 - 1, l = (3 + 14 * hash(y, k, 36)) * (.5 + u); p.rect(MOON[0] + a * w - l / 2, y, l, 1, k ? mix(P.sky[5], P.light, .55) : P.light); } }
  return p;
}

// ---------- parallax ----------
function layers(P, stage, seed) {
  const out = [], L = P.win, awake = stage === 2, S = seed % 97, v = awake;
  { // clouds: one great bank, long thin streaks, much empty air
    const p = px(1400, 330), C = P.cloud, D = [C[1], C[1], C[2], C[3]]; streak(p, 60, 70, 210, C[0], C[1]); streak(p, 180, 82, 120, C[0], C[1]); streak(p, 760, 120, 260, C[0], C[1]); streak(p, 900, 134, 130, C[1], C[2]); streak(p, 1180, 46, 150, C[0], C[1]);
    wrap(p, cloud(460, 164, 5, C), 330, 122); wrap(p, cloud(260, 74, 9, D), 640, 222); wrap(p, cloud(150, 40, 21, D), 250, 250); wrap(p, cloud(210, 62, 12, C), 1090, 196); wrap(p, cloud(130, 32, 15, D), 1250, 238); out.push({ c: p, depth: .03, y: -372, drift: 1.6 });
  }
  { // across the bay: headland, low skyline, long bridge
    const p = px(1280, 170), R = fogged(P.wall, P.haze, .74), y = 116, B = R[2], hill = (x0, w, h) => { for (let x = 0; x < w; x++) { const u = x / w, q = R_(h * Math.pow(Math.sin(u * Math.PI), 1.3) * (1 + .12 * Math.sin(u * 17))); for (const k of [-1280, 0, 1280]) p.rect(x0 + x + k, y - q, 1, q + 2, B).rect(x0 + x + k, y - q, 1, 1, R[4]); } };
    hill(960, 520, 46); hill(80, 230, 20);
    for (const [x, w, h] of [[1000, 20, 62], [1024, 14, 84], [1042, 24, 54], [1070, 16, 98], [1090, 28, 70], [1124, 13, 58], [1160, 30, 46], [1210, 18, 60], [40, 22, 42], [68, 14, 58], [90, 30, 30], [250, 26, 24], [292, 12, 36]]) { p.rect(x, y - h, w, h, B).rect(x + w * .7, y - h, w * .3, h, R[4]).rect(x, y - h, w, 1, R[5]); if (h > 57) p.rect(x + w / 2, y - h - 12, 1, 12, R[3]).rect(x + 3, y - h - 4, w - 6, 4, B); for (let j = 5; j < h - 4; j += 5) for (let i = 3; i < w - 3; i += 4) if (hash(x + i, j, S) < .2) p.rect(x + i, y - h + j, 2, 2, mix(L[3], P.haze, .35)); }
    const d = y - 17, cab = (a, b, ya, yb, s) => { const f = sag(p, a, ya, b, yb, s, R[3]); for (let i = 1; i < (b - a) / 12; i++) { const [cx, cy] = f(i * 12 / (b - a)); p.rect(cx, cy, 1, Math.max(0, d - cy), mix(R[3], P.haze, .5)); } }; p.rect(318, d, 650, 2, B).rect(318, d - 1, 650, 1, R[4]); cab(460, 805, d - 60, d - 60, 52); cab(330, 460, d - 2, d - 60, 14); cab(805, 950, d - 60, d - 2, 14);
    for (const x of [455, 800]) p.rect(x, d - 62, 4, 82, B).rect(x + 7, d - 62, 4, 82, R[4]).rect(x, d - 62, 11, 3, R[4]).rect(x, d - 34, 11, 2, B).rect(x - 5, y - 1, 22, 4, B).rect(x + 5, d - 66, 1, 3, L[3]); for (let x = 326; x < 960; x += 21) p.rect(x, d - 3, 1, 1, L[3]);
    for (let i = 0; i < 60; i++) { const x = hash(i, 2, S) * 1260; if (x < 320 || x > 960) p.rect(x, y + 2 + hash(i, 3) * 26, 4 + hash(i, 4) * 14, 1, mix(P.haze, L[2], .25)); }
    out.push({ c: p, depth: .07, y: -168 });
  }
  { // the hill of houses: one great heap, a long rest, one thin tower
    const W = 1600, p = px(W, 440), y = 350, a = fogged(P.wall, P.haze, .5), b = fogged(P.wall, P.haze, .4), c = fogged(P.wall, P.haze, .32), l = fogged(L, P.haze, .22), ta = fogged(P.rose, P.haze, .5), tb = fogged(P.rose, P.haze, .42), tc = fogged(P.teal, P.haze, .48), lit = [.2, .32, .34][stage];
    const row = (R, list) => { for (const [x, w, h, roof, T, k = 0, lean = 0, fa = 0] of list) put(p, x, y + 90, { w, h: h + 90, roof, R, T, L: l, k, lit, seed: x + S, tilt: v ? lean : lean * .12 + (hash(x, 3) - .5) * 7, wob: v ? 3 : 1.6, fa: v && fa ? { look: lean > 0 ? .7 : -.7, lid: .12 + hash(x, 9) * .3, A: tb, ...fa } : null, top: x === 150 ? 'tank' : null }); };
    row(a, [[96, 46, 172, 'spire', tc, 0, 20], [150, 92, 222, 'flat', ta, 0, 46, { mouth: 1 }], [352, 96, 206, 'mansard', tc, 0, -52, { mouth: 2 }], [262, 78, 258, 'gable', ta, 0, 8, { mouth: 0, look: .2 }], [462, 50, 160, 'dome', tc, 0, -30], [1098, 42, 214, 'spire', tc, 0, -40]]);
    if (v) { street(p, W, u => [430 + u * 760, 330 - 210 * Math.pow(u, 1.5) - 46 * Math.sin(u * 7), 6 + 5 * Math.abs(Math.cos(u * 5))], b, l, 1500, 3); street(p, W, u => [1130 + u * 560, 128 - 80 * Math.sin(u * 4.4) + 150 * u * u, 5 + 5 * Math.abs(Math.cos(u * 4 + 1))], b, l, 1100, 4); }
    row(b, [[40, 74, 92, 'gable', tb, 0, 8], [122, 70, 132, 'step', ta, 0, 12], [206, 88, 160, 'gable', tb, 0, 10], [306, 66, 136, 'flat', tc, 0, -6], [384, 88, 108, 'mansard', tb, 0, -14], [482, 78, 88, 'gable', ta, 0, -16], [1050, 60, 84, 'gable', tb, 0, 6], [1128, 70, 62, 'mansard', tc, 0, -6]]);
    p.rect(0, y + 24, W, 70, c[2]);
    row(c, [[-20, 100, 40, 'flat', tb], [86, 72, 66, 'gable', tc], [170, 84, 84, 'mansard', tb], [262, 70, 78, 'gable', tb], [340, 92, 62, 'step', tc], [440, 76, 46, 'gable', tb], [524, 100, 30, 'flat', tb], [630, 84, 12, 'gable', tc], [722, 66, -20, 'flat', tb], [790, 40, 26, 'spire', tc], [832, 120, -22, 'flat', tb], [944, 98, 6, 'mansard', tb], [1044, 84, 34, 'flat', tc], [1134, 90, 20, 'gable', tb], [1226, 64, -8, 'gable', tb], [1292, 150, -26, 'flat', tb], [1444, 58, 8, 'dome', tc], [1504, 78, -6, 'gable', tb]]);
    veil(p, 230, 420, mix(P.haze, P.mist[stage], .4), .7); out.push({ c: dissolve(p, 34), depth: .18, y: -350 });
  }
  { // tenements either side, and the elevated line between them
    const W = 1840, p = px(W, 430), y = 340, R = fogged(P.wall, P.haze2, .3), Q = fogged(P.wall, P.haze2, .2), T = fogged(P.rose, P.haze2, .34), G = fogged(P.teal, P.haze2, .38), l = fogged(L, P.haze2, .16), lit = [.12, .2, .24][stage], one = (x, w, h, roof, tilt, fa, o = {}) => put(p, x, y + 90, { w, h: h + 90, roof, R, T, L: l, k: 1, lit, seed: x + S, tilt: v ? tilt : tilt * .1, wob: 3, fa: v && fa ? { lid: .22, A: T, iris: G[2], ...fa } : null, ...o });
    const tr = x => { x = ((x % W) + W) % W; if (!v) return y - 84 - R_(3 * Math.sin(x / W * TAU * 2)); const u = clamp((x - 470) / 820), e = Math.sin(u * Math.PI); return y - 84 - 92 * e * e + 26 * Math.sin(u * TAU * 1.5) * e; };
    const line = () => { for (let k = 0; k < 13; k++) { const x = R_(k * W / 13 + hash(k, 8) * 40), t = R_(tr(x)); if (v && t < y - 112) continue; p.rect(x, t + 6, 4, 330, R[2]).rect(x + 4, t + 6, 1, 330, R[4]).rect(x + 22, t + 6, 3, 330, R[1]).line(x + 4, t + 40, x + 22, t + 8, R[2]).line(x + 4, t + 10, x + 22, t + 42, R[2]).poly([[x - 12, t + 7], [x + 36, t + 7], [x + 24, t + 14], [x, t + 14]], R[2]); }
      for (let x = 0; x < W; x++) { const t = tr(x); p.rect(x, t, 1, 2, R[4]).rect(x, t + 2, 1, 5, R[2]).rect(x, t + 7, 1, 1, R[1]); if (x % 6 < 2) p.rect(x, t + 3, 1, 2, R[1]); if (v && x % 9 < 2 && t < y - 110) p.rect(x, t + 8, 1, 3 + hash(x, 2) * 7, R[1]); }
      for (let c = 0; c < 4; c++) for (let i = 0; i < 58; i++) { const x = (v ? 690 : 640) + c * 61 + i, t = tr(x) - 21, e = i < 2 || i > 55; if (i === 57) p.rect(x, t + 13, 5, 3, R[1]); p.rect(x, t + (e ? 2 : 0), 1, 20 - (e ? 3 : 0), R[3]).rect(x, t + (e ? 2 : 0), 1, 2, T[4]).rect(x, t + 15, 1, 3, T[2]).rect(x, t + 18, 1, 2, R[0]); if (i > 4 && i < 54 && i % 10 > 2) p.rect(x, t + 5, 1, 7, l[i % 10 > 7 ? 2 : 3]); if (i % 10 === 5 && hash(c, i) < .55) p.rect(x - 1, t + 8, 3, 4, R[1]); } };
    one(100, 128, 150, 'flat', 40, null, { seed: 7, top: 'tank' }); one(1216, 104, 128, 'gable', -14, null); line();
    one(-60, 112, 118, 'mansard', 10, null, { T: G }); one(218, 126, 208, 'gable', 62, { mouth: 1, look: .8, brow: 3 }); one(1310, 140, 196, 'mansard', -74, { mouth: 0, look: -.8, lid: .35 }, { T: G }); one(1462, 96, 246, 'flat', -58, { mouth: 2, look: -.7, brow: -2 }, { top: 'tank' }); one(1570, 120, 104, 'gable', 8, null);
    one(346, 92, 62, 'step', 0, null, { R: Q }); one(440, 130, 12, 'flat', 0, null, { R: Q, top: 'aerials' }); for (const [x, w, h, f] of [[572, 96, -16, 'gable'], [670, 150, -30, 'flat'], [822, 110, -22, 'mansard'], [934, 140, -34, 'flat'], [1076, 118, -8, 'gable'], [1196, 120, 24, 'flat'], [1690, 100, 30, 'flat']]) one(x, w, h, f, 0, null, { R: Q, top: 'none' });
    veil(p, 220, 420, P.mist[stage], .72); out.push({ c: dissolve(p, 34), depth: .33, y: -340 });
  }
  { // the next roofs over: low, dark, quiet
    const W = 1400, p = px(W, 300), y = 140, R = fogged(P.wall, P.haze2, .1), T = fogged(P.rose, P.haze2, .16), G = fogged(P.teal, P.haze2, .2), l = fogged(L, P.haze2, .3);
    for (const [x, w, h, roof, o] of [[30, 130, 6, 'gable'], [165, 150, -14, 'flat', { top: 'none' }], [320, 96, -22, 'flat', { top: 'hut' }], [420, 210, -40, 'flat', { top: 'none' }], [760, 128, -12, 'mansard', { T: G }], [640, 124, -30, 'flat', { top: 'none' }], [890, 170, -36, 'flat', { top: 'aerials' }], [1064, 104, 16, 'step'], [1172, 120, -10, 'flat', { top: 'tank', T: G }], [1294, 138, -26, 'flat', { top: 'none' }]]) put(p, x, y + 90, { w, h: h + 90, roof, R, T, L: l, k: 1, lit: .1, seed: x + S, wob: 2, ...o });
    p.rect(0, y + 84, W, 90, R[2]); const g = sag(p, 150, y - 8, 330, y - 8, 14, R[4]); for (let i = 1; i < 9; i++) { const [a, b] = g(i / 9.4); wash(p, a - 4, b, fogged([P.rose[3], P.wall[4], P.teal[2]], P.haze2, .3)[i % 3], i * 5 % 3, 9); }
    veil(p, 120, 262, P.mist[stage], .9); out.push({ c: dissolve(p, 60), depth: .52, y: -108 });
  }
  return out;
}

// ---------- island ----------
function ground(p, { x0, w, top, h, bottom, P, stage, seed }) {
  const L = P.win, ink = P.ink, S = seed % 97, CW = 104, edge = k => k * CW + F_(hash(k, 41, S) * 30), hi = (a, b) => { let m = -1e9; for (let x = a; x <= b; x += 2) m = Math.max(m, h(x)); return m; }, Y = t => t + top;
  for (let k = F_(x0 / CW) - 2; k <= F_((x0 + w) / CW) + 1; k++) {
    const a = edge(k), b = edge(k + 1), bw = b - a, H = n => hash(k, n, S), R = [P.wall, P.plum, P.blue][F_(H(1) * 3)], fx = a + 7, fw = bw - 7, base = Y(-100), A = a - x0, B = b - x0, Fx = fx - x0; if (B < -40 || A > w + 40) continue;
    p.rect(A, base, bw, 460, ink).rect(A + 1, base, 5, 460, R[0]).rect(Fx, base, fw, 460, R[2]).rect(Fx, base, 3, 460, R[1]).rect(B - 9, base, 9, 460, R[3]).rect(B - 2, base, 2, 460, R[4]);
    for (let i = 0; i < 34; i++) { const bx = Fx + 5 + F_(hash(k, i, 50) * (fw - 26) / 2) * 2, by = Y(-88 + F_(hash(k, i, 51) * 84) * 4); p.rect(bx, by, 7, 3, R[1]).rect(bx, by, 6, 2, mix(R[1], R[2], .5)); if (i % 3 === 0) p.rect(bx + 8, by, 6, 3, mix(R[2], R[3], .4)); }
    const fam = F_(H(9) * 4), ww = fam === 2 ? 30 : 14, wh = fam === 2 ? 17 : 21, fl = [46, 50, 40, 46][fam], off = F_(H(2) * 24), n = fam === 2 ? 2 : fw > 104 ? (H(10) < .5 ? 3 : 4) : fw > 80 ? 3 : 2, stairs = H(3) < .3, gap = (fw - 12) / n, sign = !stairs && H(11) < .3, mouthy = f => stage === 2 && !stairs && (f + k) % 2 === 0;
    for (let f = -2; f < 6; f++) { const fy = 24 + off + f * fl, V = Y(fy); if (fy + 34 > hi(fx, b) + 16) p.rect(Fx, V + 31, fw, 3, R[3]).rect(Fx, V + 31, fw, 1, R[4]).rect(Fx, V + 34, fw - 9, 1, R[1]);
      for (let i = 0; i < n; i++) { const wx = R_(fx + 3 + gap * (i + .5) - ww / 2), X = wx - x0, id = k * 97 + f * 13 + i, r = hash(id, 60, S), T = P.rose, G = P.teal; if (fy < hi(wx - 3, wx + ww + 4) + 17) continue; const odd = hash(id, 66);
        if (fam !== 2 && odd < .1 && !mouthy(f)) { p.rect(X, V + 6, 14, 10, ink).rect(X + 1, V + 7, 12, 8, G[2]).rect(X + 1, V + 7, 12, 1, G[4]).disc(X + 6, V + 11, 3, G[1]).rect(X + 3, V + 16, 1, 9, R[1]); continue; } // a bricked-up bay with a fan box
        const arch = fam === 1, lit = r < [.36, .52, .6][stage]; if (arch) p.disc(X + 7, V + 3, 9, R[4]).rect(X - 2, V + 3, 18, 20, R[4]).disc(X + 7, V + 4, 8, ink).rect(X - 1, V + 4, 16, 18, ink); else p.rect(X - 2, V - 2, ww + 4, wh + 4, R[1]).rect(X - 1, V - 1, ww + 2, wh + 2, ink).rect(X - 2, V - 4, ww + 4, 2, R[3]);
        p.rect(X - 3, V + wh + 1, ww + 6, 3, R[4]).rect(X - 3, V + wh + 1, ww + 6, 1, R[5]).rect(X - 2, V + wh + 4, ww + 4, 1, R[0]);
        const eye = mouthy(f); if (eye) { const lh = 1 + F_(hash(k, f, 63) * 5), c = X + (ww >> 1); p.rect(X, V, ww, wh, L[3]).rect(X, V + wh - 7, ww, 7, L[2]).disc(c, V + 8, 5, R[0]).disc(c, V + 7, 3, G[2]).rect(c - 1, V + 5, 3, 4, ink).rect(c + 1, V + 4, 2, 2, L[4]).rect(X, V, ww, lh, R[3]).rect(X, V + lh, ww, 1, ink); }
        else if (lit) { const q = F_(hash(id, 61) * 6); p.rect(X, V, ww, wh, L[r < .2 ? 3 : 2]).rect(X, V, ww, 4, L[1]).rect(X + 3, V + 4, ww - 6, 8, L[r < .2 ? 4 : 3]);
          if (q === 0) p.rect(X, V, 3, wh, T[3]).rect(X + ww - 3, V, 3, wh, T[3]).rect(X + 2, V, 1, wh - 5, T[2]); if (q === 1) p.disc(X + 7, V + wh - 10, 3, P.plum[1]).rect(X + 3, V + wh - 7, 9, 7, P.plum[1]).rect(X + 9, V + wh - 12, 1, 3, T[4]); if (q === 2) p.rect(X + 5, V + wh - 5, 4, 5, T[2]).disc(X + 5, V + wh - 8, 2, G[2]).disc(X + 9, V + wh - 10, 2, G[3]); if (q === 3) p.poly([[X + 4, V + 6], [X + 10, V + 6], [X + 12, V + 10], [X + 2, V + 10]], T[3]).rect(X + 7, V + 10, 1, wh - 10, T[1]); if (fam === 2) { p.rect(X + 18, V + 6, 7, 5, P.blue[3]).rect(X + 18, V + 6, 7, 1, P.ink); if (q > 3) p.rect(X + 12, V + wh - 6, 14, 6, T[1]).rect(X + 12, V + wh - 7, 14, 1, R[1]).rect(X + 13, V + wh - 6, 12, 1, L[4]); } for (let j = 7; j < ww - 3; j += 7 + (fam === 2)) p.rect(X + j, V, 1, wh, L[0]); p.rect(X, V + (fam === 2 ? 4 : 9), ww, 1, L[0]); }
        else { p.rect(X, V, ww, wh, R[0]).poly([[X + ww - 1, V], [X + ww - 1, V + 9], [X + ww - 8, V]], R[1]); for (let j = 7; j < ww - 3; j += 7 + (fam === 2)) p.rect(X + j, V, 1, wh, R[2]); p.rect(X, V + (fam === 2 ? 4 : 9), ww, 1, R[2]); if (r > .82) for (let j = 1; j < wh; j += 3) p.rect(X, V + j, ww, 2, R[2]); }
        if (arch) p.poly([[X - 1, V - 2], [X + 4, V - 2], [X - 1, V + 3]], ink).poly([[X + 15, V - 2], [X + 10, V - 2], [X + 15, V + 3]], ink);
        if (fam === 3) for (const [a, c] of [[X - 6, 2], [X + ww + 1, 4]]) { p.rect(a, V - 1, 5, wh + 2, ink).rect(a, V, 4, wh, G[c]); for (let j = 2; j < wh; j += 3) p.rect(a, V + j, 4, 1, G[c - 1]); }
        if (!eye && hash(id, 62) < .12 + stage * .1) { p.rect(X - 2, V + wh - 3, ww + 4, 4, T[2]).rect(X - 2, V + wh - 3, ww + 4, 1, T[4]); for (let j = 0; j < ww / 2.6; j++) p.disc(X + j * 3 - 1, V + wh - 5 - (j * 7 % 3), 1.6, j % 2 ? G[3] : G[2]); p.dot(X + 3, V + wh - 8, T[5]).dot(X + 10, V + wh - 7, T[5]); } }
      if (stairs && fy > hi(fx, b) + 26) { const sx = Fx + 6, sw = fw - 20, d = (f + k) % 2 ? 1 : -1, q0 = d > 0 ? sx + 8 : sx + sw - 8, q1 = d > 0 ? sx + sw - 12 : sx + 12, G = P.teal; p.rect(sx - 1, V + 27, sw + 2, 4, ink).rect(sx, V + 27, sw, 1, G[4]).rect(sx, V + 28, sw, 2, G[1]); rail(p, sx, V + 27, sw, G, 9, 5); p.line(q0, V + 27, q1, V + fl + 27, ink, 4).line(q0, V + 26, q1, V + fl + 26, G[2], 2); for (let j = 0; j < 12; j++) p.rect(lerp(q0, q1, j / 12) - 1, V + 26 + j * fl / 12, 4, 1, G[4]); }
      else if (mouthy(f) && fy > hi(fx, b) + 17) { const mx = Fx + 3 + R_((fw - 12) / 2), my = V + fl - 9; p.oval(mx, my, 15, 6, R[4]).oval(mx, my, 13, 4, ink).oval(mx, my + 2, 9, 2, L[1]); for (let j = -10; j < 10; j += 5) p.rect(mx + j, my - 3, 3, 2, L[3]); } }
    if (sign) { const X = B - 15, V = Y(26 + F_(H(12) * 16)), c = stage || H(13) < .5; p.rect(X - 1, V - 1, 14, 44, ink).rect(X, V, 12, 42, R[0]).rect(X, V, 12, 1, P.rose[5]).rect(X + 11, V, 1, 42, P.rose[4]).rect(X - 3, V + 4, 3, 2, P.teal[3]).rect(X - 3, V + 36, 3, 2, P.teal[3]); const C = c ? P.rose[4] : R[3]; for (const [q, m] of [[12, 0], [32, 1]]) { p.oval(X + 4, V + q, 2, 1.5, m ? (c ? L[3] : R[4]) : C).rect(X + 6, V + q - 9, 1, 9, m ? (c ? L[3] : R[4]) : C).rect(X + 6, V + q - 9, 3, 2, m ? (c ? L[3] : R[4]) : C); } }
    p.rect(Fx + 1, base, 2, 460, P.teal[1]).rect(Fx + 2, base, 1, 460, P.teal[2]); for (let q = -80; q < 300; q += 37) p.rect(Fx, Y(q), 4, 2, P.teal[3]);
  }
  // wash strung across the alleys, over both houses
  for (let k = F_(x0 / CW) - 1; k <= F_((x0 + w) / CW) + 1; k++) { const a = edge(k), ly = 34 + F_(hash(k, 7, S) * 40); if (hash(k, 8, S) < .5 + stage * .15 && ly > hi(a - 26, a + 34) + 22) { const g = sag(p, a - 24 - x0, Y(ly), a + 32 - x0, Y(ly) + 3, 5, P.wall[5]); for (let i = 0; i < 4; i++) { const [q, r] = g((i + .5) / 4.3); wash(p, q - 4, r + 1, [P.rose[4], P.wall[5], P.teal[3], L[2]][(i + k) & 3], (i * 3 + k) & 3, 9); } } }
  veil(p, Y(70), Y(250), P.abyss, .74, x0);
  // cut to the walk line above, and to a broken masonry underside below
  const under = x => R_(bottom(x) / 5) * 5 + F_(hash(F_(x / 7), 71, S) * 3) * 5 - (hash(F_(x / 41), 72, S) < .3 ? 12 : 0);
  for (let i = 0; i < w; i++) { const x = x0 + i, u = under(x), t = R_(h(x)), ul = under(x - 1), ur = under(x + 1); p.erase(i, 0, 1, Y(t)); p.erase(i, Y(u), 1, p.h); { // coursed foundation stone
      const d = 4 + F_(hash(F_(x / 21), 73, S) * 3); for (let q = 0; q < d; q++) { const by = u - (q + 1) * 5, j = R_(by / 5), m = (((x + (j & 1) * 6) % 13) + 13) % 13, b = F_((x + (j & 1) * 6) / 13), c = hash(b, j, 74) < .3 ? P.plum[2] : P.wall[2]; if (by < t + 16) break; p.rect(i, Y(by), 1, 5, P.wall[1]); if (m) p.rect(i, Y(by), 1, 4, m === 12 ? P.wall[3] : c).rect(i, Y(by), 1, 1, P.wall[3]); if (q === d - 1) p.rect(i, Y(by) - 2, 1, 2, P.wall[4]); } p.rect(i, Y(u) - 2, 1, 1, P.wall[1]).rect(i, Y(u) - 1, 1, 1, ink); } if (ur < u - 1) p.rect(i, Y(ur), 1, u - ur, P.wall[3]); if (ul < u - 1) p.rect(i, Y(ul), 1, u - ul, ink); }
  for (let k = F_(x0 / 58) - 1; k <= F_((x0 + w) / 58) + 1; k++) { const x = k * 58 + F_(hash(k, 81, S) * 40), i = x - x0, q = F_(hash(k, 82, S) * 5), y = Y(under(x)) - 2, l = 8 + F_(hash(k, 83, S) * 20); if (q === 0) p.rect(i, y, 1, l, P.wall[3]).disc(i, y + l + 3, 4, ink).disc(i, y + l + 3, 3, L[2]).rect(i, y + l + 1, 2, 2, L[4]).rect(i - 3, y + l - 1, 7, 1, P.teal[3]); else if (q === 1) p.rect(i - 1, y, 5, l, ink).rect(i, y, 2, l, P.teal[1]).rect(i + 2, y, 1, l, P.teal[3]).rect(i - 2, y + l - 3, 7, 3, P.teal[1]); else if (q === 2) p.rect(i, y, 1, l + 5, P.wall[2]).rect(i - 4, y + l + 3, 9, 1, P.wall[3]).rect(i - 3, y + l, 7, 1, P.wall[3]).rect(i - 2, y + l - 3, 5, 1, P.wall[3]); }
  // the roof edge itself: bright lip, tile course, deep shadow
  for (let i = 0; i < w; i++) { const x = x0 + i, hx = R_(h(x)), y = Y(hx), m = ((x % 12) + 12) % 12, sc = m < 1 || m > 10 ? 9 : m < 3 || m > 8 ? 11 : 12, T = P.rose, dl = R_(h(x - 1)) - hx, dr = R_(h(x + 1)) - hx;
    p.rect(i, y, 1, 1, P.lip).rect(i, y + 1, 1, 1, T[5]).rect(i, y + 2, 1, 2, T[4]).rect(i, y + 4, 1, sc - 4, hash(F_(x / 12), 91, S) < .22 ? T[2] : T[3]).rect(i, y + sc, 1, 1, ink).rect(i, y + sc + 1, 1, 4, 'rgba(13,8,35,.55)'); if (m === 11) p.rect(i, y + 4, 1, sc - 4, T[1]); if (m === 9 || m === 10) p.rect(i, y + 4, 1, sc - 5, T[4]); if (m > 3 && m < 8) p.rect(i, y + sc - 1, 1, 1, T[2]);
    if (dr > 3) p.rect(i, y, 1, dr, T[5]); if (dl > 3) p.rect(i, y + 1, 1, dl, ink); const d3 = R_(h(x + 3)) - hx; if (d3 > 3 && dr <= 3) p.rect(i, y + 2, 1, d3, T[4]); }
}

// ---------- play plane ----------
function platform(w, { kind, stage, P }) {
  const p = px(w + 32, 96), R = P.wall, T = P.rose, L = P.win, G = P.teal, x = 16, y = 16;
  if (kind === 'slab') { // a carriage of the elevated line, running on nothing
    p.rect(x, y, w, 24, R[2]).rect(x, y, w, 1, P.lip).rect(x, y + 1, w, 3, T[4]).rect(x, y + 4, w, 1, T[2]).rect(x, y + 17, w, 5, T[3]).rect(x, y + 17, w, 1, T[5]).rect(x, y + 22, w, 2, T[1]).rect(x, y + 23, w, 1, P.lip);
    const n = Math.max(3, F_((w - 16) / 24)), g = (w - 12) / n; for (let i = 0; i < n; i++) { const a = R_(x + 6 + g * i + g / 2 - 8), door = i === (n >> 1); p.rect(a - 1, y + 5, 18, door ? 17 : 11, P.ink).rect(a, y + 6, 16, door ? 15 : 9, L[stage ? 3 : 2]).rect(a, y + 6, 16, 2, L[1]); if (door) p.rect(a + 7, y + 6, 2, 16, T[2]).rect(a, y + 15, 16, 6, T[2]).rect(a + 13, y + 15, 2, 6, T[4]); else if (stage === 2) p.disc(a + 8, y + 10, 4, P.ink).disc(a + 8, y + 10, 2, G[3]).rect(a + 9, y + 8, 2, 2, L[4]); else if (i % 2) p.disc(a + 6, y + 10, 2.4, R[0]).rect(a + 3, y + 12, 8, 3, R[0]); p.rect(a + 1, y + 7, 1, 6, L[4]); }
    return p.rect(x + w - 3, y + 1, 3, 22, T[5]).rect(x, y + 1, 3, 22, T[1]).outline(P.ink);
  }
  if (kind === 'bounce') { // shop awning on springs
    p.rect(x, y, w, 2, P.lip); for (let i = 0; i < w; i++) { const s = F_(i / 6) % 2, d = 12 + R_(3 * Math.sin((i % 6) / 6 * Math.PI)); p.rect(x + i, y + 2, 1, d, s ? T[3] : L[3]).rect(x + i, y + d - 3, 1, 5, s ? T[2] : L[2]).rect(x + i, y + 2, 1, 1, s ? T[5] : L[4]); } p.rect(x, y + 2, 2, 11, T[1]);
    for (const a of [x + 9, x + w - 13]) for (let j = 0; j < 6; j++) p.rect(a + (j % 2 ? 0 : 1), y + 17 + j * 2, 5, 1, j % 2 ? G[3] : G[4]); return p.rect(x + 4, y + 29, w - 8, 4, G[2]).rect(x + 4, y + 29, w - 8, 1, G[4]).outline(P.ink);
  }
  if (kind === 'perch') // chimney pot with a lamp under it
    return p.rect(x, y, w, 1, P.lip).rect(x, y + 1, w, 4, T[4]).rect(x, y + 5, w, 1, T[2]).rect(x + 3, y + 6, w - 6, 12, T[3]).rect(x + 3, y + 6, 4, 12, T[1]).rect(x + w - 7, y + 6, 4, 12, T[5]).rect(x + 2, y + 13, w - 4, 2, T[2]).rect(x + 6, y + 18, w - 12, 3, G[2]).rect(x + 12, y + 21, 2, 6, G[3]).rect(x + 8, y + 27, 10, 2, G[4]).disc(x + 12.5, y + 33, 5, L[2]).disc(x + 13.5, y + 32, 2.6, L[4]).outline(P.ink);
  // ledge: a balcony with string lights slung beneath
  p.rect(x, y, w, 1, P.lip).rect(x, y + 1, w, 3, T[4]).rect(x, y + 4, w, 4, T[3]).rect(x, y + 8, w, 1, T[1]); for (let i = 7; i < w; i += 13) p.rect(x + i, y + 4, 1, 4, T[1]).rect(x + i - 1, y + 4, 1, 3, T[4]); p.rect(x, y + 1, 2, 7, T[1]).rect(x + w - 2, y + 1, 2, 7, T[5]);
  for (const [a, d] of [[x + 6, 1], [x + w - 7, -1]]) { p.rect(a - (d < 0), y + 9, 2, 15, G[2]); for (let i = 0; i < 13; i++) p.rect(a + d * (2 + i), y + 21 - i, 2, 2, i % 3 ? G[2] : G[4]); p.disc(a + d * 4, y + 13, 2, G[3]); }
  p.outline(P.ink); const f = sag(p, x + 20, y + 10, x + w - 20, y + 10, 9, R[4]), n = Math.max(2, F_((w - 26) / 14)); for (let i = 0; i < n; i++) { const [a, b] = f((i + .5) / n), c = stage || i % 2 ? L[3] : R[3]; p.rect(a, b, 1, 2, P.ink).rect(a - 1, b + 2, 3, 4, i % 3 === 1 && stage ? T[4] : c).rect(a + 1, b + 2, 1, 2, L[4]); } return p;
}
function growth(stage, { P }) { // a stomped roof sprouts a house, a storey at a time
  const p = px(72, 176), T = P.rose, L = P.win, G = P.teal, Y = 160;
  if (!stage) { p.poly([[8, Y], [15, Y - 5], [21, Y - 3], [27, Y - 8], [31, Y - 2], [41, Y - 2], [46, Y - 9], [51, Y - 4], [58, Y - 6], [64, Y]], T[3]).poly([[46, Y - 9], [51, Y - 4], [49, Y]], T[5]).poly([[58, Y - 6], [64, Y], [56, Y]], T[5]).poly([[27, Y - 8], [31, Y - 2], [28, Y]], T[4]).outline(P.ink); return p.oval(36, Y - 1, 10, 1, L[2]).rect(30, Y - 2, 12, 1, L[3]); }
  for (let s = 0; s < stage; s++) { const last = s === stage - 1, o = last ? 0 : [-3, 3][s], yt = Y - s * 40 - 40, x = 20 + o, Q = [P.wall, P.plum, P.blue][s], cx = last ? 16 : x - 2, cw = last ? 40 : 36; p.rect(x, yt, 32, 40, Q[2]).rect(x, yt, 4, 40, Q[1]).rect(x + 25, yt, 7, 40, Q[3]).rect(x + 31, yt, 1, 40, Q[5]).rect(x + 5, yt + 35, 5, 2, Q[1]).rect(x + 17, yt + 36, 7, 2, Q[1]);
    const wx = x + 6, wy = yt + 13; p.disc(wx + 8, wy + 5, 8, Q[4]).rect(wx, wy + 5, 17, 15, Q[4]).disc(wx + 8, wy + 5, 6, P.ink).rect(wx + 2, wy + 5, 13, 13, P.ink).disc(wx + 8, wy + 6, 5, L[3]).rect(wx + 3, wy + 6, 11, 11, L[3]).rect(wx + 3, wy + 13, 11, 4, L[2]);
    if (stage === 3) p.disc(wx + 9, wy + 9, 4, Q[0]).disc(wx + 9, wy + 9, 2, G[3]).rect(wx + 10, wy + 7, 2, 2, L[4]).rect(wx + 3, wy + 1, 11, 3, Q[3]); else p.rect(wx + 8, wy, 1, 17, L[1]).rect(wx + 3, wy + 9, 11, 1, L[1]); p.rect(wx - 1, wy + 18, 20, 2, Q[5]);
    p.rect(cx, yt, cw, 1, P.lip).rect(cx, yt + 1, cw, 3, T[4]).rect(cx, yt + 4, cw, 4, T[3]); for (let i = 0; i < cw; i += 8) p.rect(cx + i, yt + 4, 1, 4, T[1]); p.rect(cx, yt + 8, cw, 1, P.ink); }
  p.poly([[8, Y], [15, Y - 6], [22, Y - 2], [26, Y]], T[3]).poly([[46, Y], [52, Y - 7], [57, Y - 3], [64, Y]], T[4]); if (stage > 1) horn(p, 50, Y - 52, 12, 1, G, L, 1); return p.outline(P.ink);
}
function tower({ P, stage }) { // three tanks on one straight ladder
  const p = px(56, 240), R = P.wall, T = P.rose, G = P.teal, L = P.win; p.line(12, 238, 42, 200, G[2], 3).line(42, 238, 12, 200, G[1], 3).rect(10, 196, 4, 44, G[2]).rect(40, 196, 4, 44, G[3]).rect(43, 196, 1, 44, G[5]).rect(10, 217, 34, 3, G[3]);
  for (const [y, h, w, Q] of [[140, 56, 40, T], [80, 54, 37, G], [32, 42, 33, T]]) { const x = 11; for (const [a, b, c] of [[0, .16, 1], [.16, .6, 2], [.6, .84, 3], [.84, 1, 4]]) p.rect(x + R_(a * w), y, R_(b * w) - R_(a * w), h, Q[c]); for (let i = 5; i < w; i += 6) p.rect(x + i, y, 1, h, Q[1]); for (const j of [5, h - 7]) p.rect(x, y + j, w, 2, R[1]).rect(x + w * .6, y + j, w * .4, 1, R[5]); p.rect(x, y - 4, w + 1, 4, R[3]).rect(x + 8, y - 4, w - 7, 1, R[5]).rect(x, y + h, w, 4, P.ink); if (stage === 2) { for (const e of [12, 27]) p.disc(x + e, y + 17, 6, P.ink).disc(x + e, y + 17, 5, L[3]).disc(x + e, y + 16, 2.6, P.ink).rect(x + e + 1, y + 14, 2, 2, L[4]); p.oval(x + 20, y + 32, 7, 4, P.ink).oval(x + 20, y + 33, 5, 2, L[1]); } else cone(p, x + 20, y + (h >> 1), 10, R, L, stage); }
  p.poly([[11, 28], [11, 22], [26, 4], [47, 28]], T[2]).poly([[26, 4], [47, 28], [32, 28]], T[4]).rect(26, 1, 1, 5, G[4]).rect(8, 2, 2, 238, G[3]).rect(8, 2, 1, 238, P.lip).rect(8, 2, 5, 2, G[4]); for (let y = 8; y < 238; y += 6) p.rect(10, y, 2, 1, G[4]); return p.outline(P.ink);
}
function landmark(state, { P }) {
  const p = px(360, 340), s = px(360, 340), R = P.wall, U = P.plum, T = P.rose, G = P.teal, L = P.win, ink = P.ink, by = 320, on = state, v = state > 1;
  const sec = (x, y, w, h, Q, sd = R_(w * .24)) => { s.rect(x - 1, y, w + 2, h, ink).rect(x, y, w - sd, h, Q[2]).rect(x, y, 4, h, Q[1]).rect(x + w - sd, y, sd, h, Q[3]).rect(x + w - sd, y, 1, h, Q[4]).rect(x + w - 2, y, 2, h, Q[5]); for (let i = 0; i < w * h / 240; i++) s.rect(x + 5 + hash(x + i, y, 1) * (w - sd - 14), y + F_(hash(i, y, 2) * h / 4) * 4, 7, 2, Q[1]); };
  const win = (x, y, lit) => { s.disc(x + 4, y + 3, 5, R[4]).rect(x - 1, y + 3, 11, 12, R[4]).disc(x + 4, y + 3, 4, ink).rect(x, y + 3, 9, 11, ink); if (lit) s.disc(x + 4, y + 4, 3, L[3]).rect(x + 1, y + 4, 7, 9, L[3]).rect(x + 1, y + 10, 7, 3, L[2]).rect(x + 4, y + 1, 1, 12, L[1]); else s.rect(x + 1, y + 4, 7, 9, R[1]).rect(x + 6, y + 4, 1, 6, R[2]); s.rect(x - 2, y + 14, 13, 2, R[5]); };
  const hs = (x, w, h, roof, tilt, Q, TT, fa) => p.draw(house({ w, h, roof, R: Q, T: TT, L, k: 2, lit: [.1, .22, .3][state], seed: x, tilt, wob: 1.5, fa }).outline(ink), x - PAD, by - h - TOP); // side houses at the foot
  hs(68, 66, v ? 100 : 78, 'gable', v ? 22 : 4, U, T, v ? { look: .6, mouth: 1 } : null); hs(232, 62, v ? 84 : 60, 'mansard', v ? -16 : -3, P.blue, G, v ? { look: -.6, mouth: 0 } : null);
  // the shaft is built upright on its own sheet, then given its lean
  sec(124, 250, 112, 70, R); s.rect(118, 304, 124, 16, R[3]).rect(118, 304, 124, 1, R[5]).rect(118, 311, 124, 1, R[1]).rect(112, 313, 136, 7, R[2]).rect(112, 313, 136, 1, R[4]);
  s.disc(170, 284, 17, R[4]).rect(153, 284, 35, 36, R[4]).disc(170, 284, 14, ink).rect(156, 284, 29, 36, ink).disc(170, 285, 12, L[on ? 2 : 0]).rect(158, 285, 25, 35, L[on ? 2 : 0]).rect(170, 272, 1, 48, ink).rect(158, 299, 25, 1, ink).disc(170, 285, 6, L[on ? 4 : 1]); win(132, 266, on); win(196, 266, on);
  sec(138, 186, 84, 64, U); cone(s, 172, 215, 24, R, L, on); balcony(s, 116, 248, 128, G, ink, 6);
  sec(144, 134, 72, 52, R); cone(s, 159, 150, 9, U, L, on); cone(s, 181, 150, 9, U, L, on); win(153, 163, 1); win(176, 163, on); balcony(s, 126, 184, 108, G, ink, 6);
  sec(148, v ? 58 : 88, 64, v ? 76 : 46, U); if (!v) cone(s, 174, 109, 17, R, L, on); balcony(s, 132, 132, 96, G, ink, 6); if (v) face(s, 146, 58, 62, U, L, { look: -.15, lid: .08, mouth: 1, brow: -3, A: T, iris: G[2] });
  if (!v) { // belfry: open arches and a bell that is a loudspeaker
    s.rect(150, 62, 60, 26, ink).rect(153, 64, 52, 24, L[on ? 1 : 0]).rect(152, 62, 6, 26, R[3]).rect(178, 62, 5, 26, R[3]).rect(200, 62, 8, 26, R[5]); for (const x of [168, 191]) s.poly([[x - 3, 65], [x + 3, 65], [x + 7, 82], [x - 7, 82]], L[2]).poly([[x, 65], [x + 3, 65], [x + 7, 82], [x + 2, 82]], L[4]).rect(x - 8, 82, 16, 2, L[3]).rect(x - 1, 84, 2, 2, ink); balcony(s, 140, 88, 80, T, ink, 5);
    s.poly([[142, 64], [178, 4], [182, 4], [218, 64]], ink).poly([[145, 63], [178, 6], [181, 6], [200, 63]], T[2]).poly([[180, 6], [181, 6], [215, 63], [196, 63]], T[4]); for (let j = 16; j < 62; j += 5) { const u = (j - 6) / 57; s.rect(lerp(179, 146, u), j, lerp(1, 51, u), 1, T[1]).rect(lerp(180, 197, u), j, lerp(1, 17, u), 1, T[3]); } s.rect(143, 62, 74, 2, T[1]).rect(196, 62, 21, 1, T[5]).disc(173, 46, 5, ink).disc(173, 46, 3.5, L[on ? 3 : 1]);
  } else { // the roof has unfolded into the bell of a horn
    const f = (a, b, c, o = 0) => { for (let y = 60; y > 20; y--) { const u = (60 - y) / 40, w = 30 - 9 * Math.sin(Math.min(1, u * 2.4) * Math.PI / 2) + 38 * u * u * u + o; s.rect(181 + a * w, y, (b - a) * w + 1, 1, c); } }; f(-1, 1, ink, 2); f(-1, 1, T[3]); f(-1, -.62, T[1]); f(-.62, -.3, T[2]); f(.3, .62, T[4]); f(.62, 1, T[5]); s.oval(181, 20, 62, 12, ink).oval(181, 20, 60, 10, T[5]).oval(181, 20, 55, 8, T[2]).oval(181, 22, 44, 6, L[1]).oval(181, 23, 32, 4, L[3]).oval(181, 24, 18, 2, L[4]); for (let i = -4; i < 5; i++) s.oval(181 + i * 12, 20 - R_(Math.sqrt(1 - i * i / 25) * 10), 2, 1, T[5]); }
  const box = (x, y, w, h, Q, d) => { s.rect(x - 1, y - h - 1, w + 2, h + 1, ink).rect(x, y - h, w, h, Q[2]).rect(x + w - 4, y - h, 4, h, Q[3]).rect(x, y - h, w, 1, Q[5]).rect(x, y - h, 2, h, Q[1]); const r = R_(w * .3); cone(s, x + w * .44, y - r - 3, r, R, L, on); if (h > w * 1.2) cone(s, x + w * .44, y - h + 6, Math.max(2, r * .5), R, L, on); if (d && on) horn(s, d > 0 ? x + w : x, y - h + 5, 11, d, G, L, 1); };
  box(119, 247, 18, 30, T, -1); box(222, 247, 20, 24, U, 1); box(226, 223, 14, 14, G, 0); box(128, 183, 14, 23, G, 0); box(217, 183, 15, 26, T, on > 1 ? 1 : 0); box(134, 131, 13, 18, T, 0); if (!v) box(213, 131, 13, 15, U, 0);
  if (on) for (const [a, b, c, d] of v ? [[130, 137, 224, 137]] : [[140, 90, 212, 90], [130, 137, 224, 137]]) { const f = sag(s, a, b, c, d, 6, R[5]); for (let i = 0; i < 7; i++) { const [x, y] = f((i + .5) / 7); s.rect(x - 1, y + 1, 3, 3, L[3]).rect(x, y + 1, 1, 1, L[4]); } }
  const lean = bend(s, by, q => v ? 7 * Math.sin(q * .021) : 3 * Math.sin(q * .02) + q * .012);
  if (v) { // the crown has opened: listening trumpets, and balconies that have let go
    for (const [a, l, Q] of [[-2.85, 118, G], [-2.35, 92, T], [-.8, 88, T], [-.3, 116, G]]) { const cx = 180, cy = 84, x1 = R_(cx + Math.cos(a) * l), y1 = R_(cy + Math.sin(a) * l * .62), d = x1 > cx ? 1 : -1; p.limb(cx, cy, 5, x1, y1, 4, ink).limb(cx, cy, 3.4, x1, y1, 2.6, G[2]).line(cx, cy - 2, x1, y1 - 2, G[4]); const q = px(100, 90); horn(q, 50, 60, 27, d, Q, L, 1); p.draw(q.outline(ink), x1 - 50, y1 - 60); }
    for (const [x, y, w, f] of [[22, 176, 46, 0], [292, 156, 44, 2], [304, 238, 36, 1], [12, 250, 36, 3]]) { const q = px(w + 8, 60); balcony(q, 4, 38, w, G, ink, 6); q.draw(aerialFolk(P, f), 4 + w / 2 - 9, 8); rail(q, 4, 38, w, G); p.draw(q.outline(ink), x, y).rect(x + 12, y + 46, 1, 6, P.wall[4]).rect(x + w - 6, y + 46, 1, 9, P.wall[4]); }
  }
  p.draw(lean, 0, 0);
  if (state === 1) for (const [a, b, c, d, e] of [[102, 226, 126, 246, 5], [234, 246, 282, 256, 7]]) { const f = sag(p, a, b, c, d, e, R[5]); for (let i = 0; i < 4; i++) { const [x, y] = f((i + .5) / 4); p.poly([[x - 3, y], [x + 4, y], [x, y + 7]], [T[4], L[3], G[3]][i % 3]); } }
  return p;
}

// ---------- props ----------
function props({ P, stage }) {
  const R = P.wall, U = P.plum, T = P.rose, G = P.teal, L = P.win, ink = P.ink, out = [], add = (w, h, fn, weight, layer = 'back', sway = 0, light = null, ol = ink) => { const p = px(w, h); fn(p, w, h - 1); if (ol) p.outline(ol); out.push({ c: p, ax: w >> 1, ay: h - 1, weight, layer, sway, light }); };
  add(74, 116, (p, w, h) => { tank(p, 37, h, 46, 42, T, 48, ink); p.line(18, h, 20, h - 48, G[3], 2).line(55, h, 53, h - 48, G[4], 2).rect(18, h - 24, 38, 2, G[2]); if (stage === 2) { for (const x of [31, 46]) p.disc(x, h - 72, 6, ink).disc(x, h - 72, 5, L[3]).disc(x + 1, h - 72, 2.5, ink).rect(x + 1, h - 75, 2, 2, L[4]); p.oval(39, h - 58, 5, 3, ink); } }, .5);
  add(132, 62, (p, w, h) => { for (const x of [5, 125]) p.rect(x, h - 58, 3, 58, G[2]).rect(x + 2, h - 58, 1, 58, G[4]).rect(x - 4, h - 56, 11, 2, G[4]); const f = sag(p, 8, h - 54, 125, h - 54, 8, R[5]); [[T[4], 0], [R[5], 1], [G[3], 2], [T[3], 3], [L[2], 1], [P.blue[4], 0], [T[5], 2]].forEach(([c, k], i) => { const [x, y] = f((i + .6) / 7.2); wash(p, x - 5, y + 1, c, k, 11); }); }, .9, 'back', .35);
  add(40, 58, (p, w, h) => { const c = (x, W, H) => { p.rect(x, h - H, W, H, T[2]).rect(x, h - H, 3, H, T[1]).rect(x + W - 3, h - H, 3, H, T[4]).rect(x - 1, h - H, W + 2, 4, T[3]).rect(x - 1, h - H, W + 2, 1, T[5]); for (let j = 8; j < H - 2; j += 7) p.rect(x + 3 + (j % 3) * 2, h - H + j, 5, 2, T[1]); }; c(6, 13, 46); c(20, 15, 34); p.rect(8, h - 52, 4, 6, G[2]).rect(13, h - 50, 4, 4, G[3]).rect(24, h - 41, 6, 7, G[2]).rect(29, h - 41, 1, 7, G[4]).rect(22, h - 42, 10, 1, G[4]); }, 1);
  add(48, 70, (p, w, h) => { p.rect(24, h - 66, 2, 66, G[2]).rect(25, h - 66, 1, 66, G[4]); for (const [y, l] of [[62, 38], [55, 30], [48, 22], [41, 14]]) p.rect(25 - l / 2, h - y, l, 1, G[4]).rect(25 - l / 2, h - y - 1, 1, 3, G[4]).rect(25 + l / 2, h - y - 1, 1, 3, G[5]); p.rect(12, h - 26, 1, 26, G[2]).ring(12, h - 30, 4, G[3]).line(25, h - 30, 38, h, G[2]); }, 1, 'back', .15);
  add(54, 52, (p, w, h) => { p.rect(6, h - 38, 28, 38, U[2]).rect(34, h - 38, 12, 38, U[3]).rect(6, h - 38, 3, 38, U[1]).poly([[2, h - 37], [8, h - 46], [44, h - 46], [51, h - 37]], T[3]).poly([[34, h - 46], [44, h - 46], [51, h - 37], [37, h - 37]], T[5]).rect(2, h - 37, 49, 2, T[1]).rect(13, h - 28, 15, 28, ink).rect(14, h - 27, 13, 27, L[2]).rect(16, h - 27, 9, 27, L[3]).rect(26, h - 13, 1, 3, ink).rect(12, h - 1, 17, 1, L[4]).rect(18, h - 34, 4, 3, L[4]); }, .8, 'back', 0, { x: 20, y: 34, r: 40, colour: L[2] });
  add(46, 30, (p, w, h) => { p.poly([[4, h], [10, h - 20], [34, h - 20], [42, h]], G[2]).poly([[8, h - 2], [12, h - 18], [22, h - 18], [22, h - 2]], L[2]).poly([[24, h - 2], [24, h - 18], [33, h - 18], [38, h - 2]], L[3]).rect(10, h - 21, 25, 2, G[4]).rect(8, h - 10, 32, 1, G[2]).rect(17, h - 18, 1, 16, G[2]).rect(30, h - 18, 1, 16, G[2]).rect(3, h - 2, 40, 2, G[3]); }, .9, 'back', 0, { x: 23, y: 18, r: 36, colour: L[3] });
  add(34, 40, (p, w, h) => { p.rect(15, h - 14, 3, 14, G[2]).rect(17, h - 14, 1, 14, G[4]).rect(10, h - 2, 13, 2, G[3]); for (let i = 0; i < 13; i++) p.oval(11 + i * .7, h - 27 + i * .75, 4 + i * .15, 12 - i * .8, i < 5 ? G[2] : G[1]); p.oval(10, h - 27, 5, 13, G[5]).oval(10, h - 27, 4, 12, G[3]).oval(9, h - 25, 2, 9, G[2]).line(10, h - 27, 2, h - 31, R[5]).disc(2, h - 31, 1.6, L[3]); }, .8);
  add(76, 78, (p, w, h) => { for (const x of [16, 56]) p.rect(x, h - 24, 3, 24, G[2]).rect(x + 2, h - 24, 1, 24, G[4]); p.rect(16, h - 10, 43, 2, G[2]).rect(4, h - 72, 68, 48, R[1]).rect(7, h - 69, 62, 42, P.blue[1]).rect(4, h - 72, 68, 2, R[5]).rect(70, h - 72, 2, 48, R[5]).rect(4, h - 26, 68, 2, R[3]); const c = stage ? L[3] : R[4]; for (let i = 0; i < 5; i++) p.rect(11, h - 61 + i * 6, 54, 1, stage ? T[3] : R[2]); for (const [x, y] of [[18, 43], [32, 49], [48, 40]]) p.oval(x, h - y, 4, 3, c).rect(x + 3, h - y - 17, 1, 17, c); p.rect(21, h - 60, 15, 3, c).rect(51, h - 57, 5, 2, c); for (const x of [16, 36, 56]) p.rect(x, h - 77, 1, 5, G[4]).rect(x - 2, h - 77, 5, 2, L[3]); }, .5, 'back', 0, stage ? { x: 38, y: 30, r: 50, colour: L[2] } : null);
  add(44, 34, (p, w, h) => { p.rect(4, h - 10, 36, 10, T[2]).rect(4, h - 10, 36, 2, T[4]).rect(36, h - 10, 4, 10, T[4]); for (let i = 0; i < 9; i++) { const x = 7 + i * 3.8, H = 8 + hash(i, 5) * 13; p.line(x, h - 10, x + (hash(i, 6) - .4) * 6, h - 10 - H, G[2]).disc(x + (hash(i, 6) - .4) * 6, h - 10 - H, 2 + hash(i, 7) * 1.5, i % 3 === 1 ? T[4] : G[3]).dot(x + (hash(i, 6) - .4) * 6 + 1, h - 12 - H, i % 3 === 1 ? T[5] : G[5]); } for (let i = 0; i < 8; i++) p.disc(7 + i * 4.2, h - 11 - (i * 5 % 4), 3, i % 2 ? G[2] : G[3]); }, .9, 'back', .3);
  add(34, 76, (p, w, h) => { p.rect(16, h - 66, 3, 66, G[2]).rect(18, h - 66, 1, 66, G[4]).rect(12, h - 4, 11, 4, G[2]).rect(12, h - 4, 11, 1, G[4]).rect(14, h - 40, 7, 2, G[3]).rect(9, h - 67, 17, 2, G[4]); for (const x of [9, 25]) p.rect(x, h - 65, 1, 3, G[3]).disc(x, h - 58, 4, L[2]).disc(x + 1, h - 59, 2, L[4]); p.poly([[10, h - 68], [17, h - 74], [25, h - 68]], G[3]); }, .7, 'back', 0, { x: 17, y: 17, r: 48, colour: L[3] });
  add(40, 46, (p, w, h) => { p.rect(15, h - 26, 9, 26, G[2]).rect(22, h - 26, 2, 26, G[4]).rect(12, h - 28, 15, 3, G[3]); p.disc(19, h - 34, 9, G[2]).disc(21, h - 36, 7, G[3]); for (let i = -7; i < 9; i += 3) p.line(19 + i, h - 41 + Math.abs(i) * .4, 19 + i * .7, h - 27, G[i > 2 ? 5 : 1]); p.rect(16, h - 44, 7, 2, G[4]); }, .6);
  add(52, 60, (p, w, h) => { p.rect(8, h - 14, 3, 14, T[1]).rect(38, h - 14, 3, 14, T[2]).rect(4, h - 44, 42, 30, T[3]).rect(4, h - 44, 3, 30, T[1]).rect(40, h - 44, 6, 30, T[4]).poly([[0, h - 43], [24, h - 57], [50, h - 43]], G[3]).poly([[24, h - 57], [50, h - 43], [36, h - 43]], G[4]).rect(2, h - 16, 48, 2, T[5]); for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) p.disc(12 + i * 11, h - 37 + j * 13, 4, ink).rect(8 + i * 11, h - 36 + j * 13, 9, 4, ink).rect(8 + i * 11, h - 32 + j * 13, 9, 1, T[5]); p.draw(spr(PIGEON[0], pigeonMap(P)).c, 24, h - 28); }, .5);
  const dark = mix(ink, P.wall[1], .35); add(120, 44, (p, w, h) => { p.rect(0, h - 26, w, 2, dark); for (let x = 4; x < w; x += 9) p.rect(x, h - 26, 1, 26, dark); p.rect(0, h - 3, w, 3, dark).rect(30, h - 40, 9, 40, dark).rect(27, h - 40, 15, 3, dark); for (let i = 0; i < 7; i++) p.disc(74 + i * 5, h - 8 - hash(i, 4) * 12, 5, dark); }, .3, 'front', 0, null, null);
  add(90, 50, (p, w, h) => { p.poly([[0, h], [40, h - 34], [90, h]], dark).rect(56, h - 42, 10, 40, dark).rect(54, h - 44, 14, 3, dark); aerial(p, 40, h - 33, 15, dark); }, .3, 'front', 0, null, null);
  return out;
}
function hook({ P }) { // laundry pulley on a paper lantern
  const p = px(40, 40), G = P.teal, L = P.win, T = P.rose; p.oval(20, 9, 9, 7, T[3]).oval(22, 8, 6, 6, T[4]).oval(23, 7, 3, 4, L[3]).rect(15, 1, 11, 2, G[4]).rect(15, 16, 11, 2, G[3]).rect(12, 9, 17, 1, T[2]).disc(20, 23, 6, G[3]).ring(20, 23, 5, G[5]).disc(20, 23, 2, P.ink); p.rect(19, 28, 3, 1, P.lip).ring(20, 31, 2, P.lip); return p.outline(P.ink);
}

// ---------- inhabitants ----------
const PIGEON = [['..........hhh...', '.........hhehh..', '.........hhhhoo.', '........nnhh....', '..bbbb.nngg.....', '.bbwwwbbggg.....', 'bbwwwwwbbgg.....', 'kkbwwwbwbgg.....', '.kkkbbbbgg......', '...kkbbgg.......', '......r.r.......', '.....rr.rr......'],
  ['...........hhh..', '..........hhehh.', '..........hhhhoo', '........nnnhh...', '..bbbb.nngg.....', '.bbwwwbbggg.....', 'bbwwwwwbbgg.....', 'kkbwwwbwbgg.....', '.kkkbbbbgg......', '...kkbbgg.......', '.....r...r......', '....rr..rr......']];
const FLY = [['....www.........', '....wwww........', '.....wwww..hhh..', '..k..wwwwwhhehh.', '.kkkbbwwbnnhhhoo', '..kkkbbbbggg....', '....kbbbggg.....', '......bbb.......', '................', '................'], ['................', '................', '...........hhh..', 'wwww.....hhhehh.', 'kwwwwwwbbnnhhhoo', '.kkkwwwbbggg....', '...kkbbbggg.....', '......bbb.......', '................', '................'], ['................', '................', '...........hhh..', '..k......hhhehh.', '.kkkbbbbbnnhhhoo', '..kkkwwwbggg....', '....wwwbbgg.....', '...wwww.b.......', '..wwww..........', '..www...........'], ['................', '................', '...........hhh..', '..k......hhhehh.', '.kkkbbwwbnnhhhoo', '..kkwwwwbggg....', '...wwwwbggg.....', '..www.bbb.......', '................', '................']];
const pigeonMap = P => ({ h: P.blue[3], e: P.lip, o: P.win[2], n: P.teal[4], b: P.wall[4], w: P.wall[5], g: P.plum[4], k: P.wall[2], r: P.rose[4] });
/** A tenant with a rooftop aerial for a head. Four dance frames. */
function aerialFolk(P, f) {
  const p = px(18, 32), G = P.teal, T = P.rose, L = P.win, s = [-1, 0, 1, 0][f], b = f & 1, y = 30 - b; p.line(7 + s, y - 6, 6 - (f === 0 ? 2 : 0), 30, P.ink, 2).line(11 + s, y - 6, 12 + (f === 2 ? 2 : 0), 30, P.ink, 2);
  p.poly([[5 + s, y - 17], [13 + s, y - 17], [15 + s, y - 5], [3 + s, y - 5]], T[3]).poly([[10 + s, y - 17], [13 + s, y - 17], [15 + s, y - 5], [11 + s, y - 5]], T[4]).rect(8 + s, y - 15, 1, 9, L[3]); const up = f === 1 || f === 2; p.line(5 + s, y - 15, 1, y - (up ? 21 : 9), T[2], 2).line(13 + s, y - 15, 16, y - (up ? 9 : 21), T[4], 2);
  const x = 9 + s; p.rect(x, y - 27, 1, 10, G[4]).rect(x - 5, y - 27 + (f === 0 ? 1 : 0), 11, 1, G[5]).rect(x - 4, y - 24, 9, 1, G[4]).rect(x - 2, y - 21, 6, 4, G[3]).rect(x - 1, y - 20, 1, 2, L[4]).rect(x + 2, y - 20, 1, 2, L[4]).rect(x - 5, y - 28, 1, 3, G[5]).rect(x + 5, y - 28, 1, 3, G[5]); return p.outline(P.ink);
}
function ghost(P, f) { // a sheet that never came in off the line
  const p = px(34, 40), c = mix(P.wall[5], '#fff6e6', .62), d = mix(c, P.wall[4], .55), l = '#fffaf0', a = f / 4 * TAU; for (let x = 0; x < 26; x++) { const u = x / 25, top = 5 + R_(3 * Math.pow(Math.abs(u - .5) * 2, 2) + Math.sin(a + u * 4)), bot = 29 + R_(3 * Math.sin(a + u * 11) + 2 * Math.sin(a * 1 + u * 4)), fold = Math.sin(a * .5 + u * 13); p.rect(4 + x, top, 1, bot - top, u < .2 ? d : u > .8 ? l : c); if (fold > .72) p.rect(4 + x, 21, 1, bot - 21, d); }
  p.oval(14, 14, 1.6, 3, P.ink).oval(22, 14, 1.6, 3, P.ink).oval(18, 21, 2, 1.6 + (f & 1), P.ink).rect(10, 19, 3, 1, P.rose[5]).rect(23, 19, 3, 1, P.rose[5]); for (const x of [6, 27]) p.rect(x, 3, 2, 6, P.win[2]).rect(x + 1, 3, 1, 6, P.win[4]); return p.outline(P.ink);
}
function moth(P, f) { const p = px(18, 15), L = P.win, T = P.rose, w = [7, 5, 2, 5][f], y = 7; for (const d of [-1, 1]) { p.poly([[9, y - 1], [9 + d * w, y - 6], [9 + d * (w + 1), y], [9 + d * 2, y + 3]], d > 0 ? L[4] : L[3]).poly([[9, y + 1], [9 + d * w * .8, y + 1], [9 + d * w * .6, y + 6]], L[2]); if (w > 3) p.rect(9 + d * w * .6, y - 3, 2, 2, T[3]); } p.rect(8, y - 3, 2, 8, T[2]).dot(7, y - 5, T[4]).dot(10, y - 5, T[4]); return p.outline(P.ink); }

export default {
  id: 'rooftops', name: 'Window Row', gravityWell: false, water: null, weather: { kind: 'dust', density: .22, colour: '#ffd98a', wind: 6 }, sun: { x: MOON[0] / 960, y: MOON[1] / 540, r: MOON[2] },
  fit: f => clamp(.24 + .26 * (1 - Math.min(1, Math.abs(f.density - .55) / .45)) + .24 * f.bass + .16 * f.pulse + .1 * f.drum + .08 * (f.mode || 0) - .16 * Math.max(0, f.bright - .7) - .12 * Math.max(0, .25 - f.energy) * 4),
  palette(v) {
    const d = (((v.key * 7) % 12) / 11 - .5) * 26 - (v.mode ? 7 : 0), t = c => turn(c, d), s = c => turn(c, d * .35), m = a => a.map(t), w = a => a.map(s);
    return { ink: t('#0e0826'), sky: m(['#17103f', '#281758', '#48247a', '#7a3a90', '#bb5a92', '#f0947f']), skies: [m(['#130f3a', '#221652', '#3c2272', '#663888', '#a0548e', '#dc8a86']), m(['#17103f', '#2b1859', '#50257c', '#873a90', '#cc5c8c', '#fb9f78']), m(['#180a42', '#43186e', '#862c8e', '#cc478c', '#ff8468', '#ffcf78'])], fog: t('#7d4690'), rim: '#ffd9b0', light: '#fff0c8', shadow: t('#241454'), abyss: t('#150b34'), accent: '#ffc94a', accent2: s('#e8606e'), mist: m(['#43236f', '#4b2677', '#5c2580']), haze: t('#8b4c98'), haze2: t('#5a3288'), lip: '#fff0cf',
      wall: m(['#150c35', '#241650', '#392370', '#553291', '#8052b0', '#c39ae0']), plum: m(['#1f0b34', '#3a144f', '#58206a', '#7d2f82', '#ad4e9c', '#ea98cc']), blue: m(['#0f0f38', '#1b2058', '#2b347c', '#4150a2', '#6c7ec8', '#aebdf0']),
      rose: w(['#2c0f36', '#55194c', '#862c5a', '#bd4766', '#e97a72', '#ffbd90']), teal: w(['#0d1c3c', '#173a58', '#23636f', '#389287', '#72c6a0', '#c8f0c0']), win: ['#6e2c55', '#c95a4a', '#ff9f43', '#ffd05a', '#fff3b4'], cloud: m(['#5a2c84', '#824096', '#bd6296', '#f7ae92']), moonR: [t('#6a3f8c'), '#c98a8c', '#f4cf9c', '#fff2cc'] };
  },
  sky, layers, ground, platform, growth, tower, landmark, props, hook,
  folk({ P }) { const m = pigeonMap(P), F = n => [0, 1, 2, 3].map(n); return [
    { frames: PIGEON.map(r => spr(r, m).outline(P.ink)), fps: 5, kind: 'walk', count: 9, y: [0, 0], depth: 1, react: 'scatter' }, { frames: FLY.map(r => spr(r, m).outline(P.ink)), fps: 10, kind: 'fly', count: 8, y: [-230, -110], depth: .7, react: 'scatter' },
    { frames: F(i => moth(P, i)), fps: 11, kind: 'fly', count: 7, y: [-150, -50], depth: .9, react: 'dance' }, { frames: F(i => aerialFolk(P, i)), fps: 6, kind: 'sit', count: 5, y: [0, 0], depth: .95, react: 'dance' }, { frames: F(i => ghost(P, i)), fps: 6, kind: 'fly', count: 2, y: [-190, -90], depth: .85, react: 'look' }]; },
};
