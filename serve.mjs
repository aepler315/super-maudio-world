// Tiny static server for development. usage: node serve.mjs [port] [folder]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[3] || path.dirname(fileURLToPath(import.meta.url))), port = +(process.argv[2] || process.env.PORT || 5178);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', mp3: 'audio/mpeg', wav: 'audio/wav', png: 'image/png', svg: 'image/svg+xml', md: 'text/plain; charset=utf-8' };
http.createServer((q, r) => {
  const no = c => { r.writeHead(c, { 'content-type': 'text/plain' }); r.end(String(c)); };
  let u; try { u = decodeURIComponent(q.url.split('?')[0]); } catch { return no(400); }
  const f = path.join(root, u.endsWith('/') ? u + 'index.html' : u); if (f !== root && !f.startsWith(root + path.sep)) return no(403);
  fs.stat(f, (e, s) => { if (e || !s.isFile()) return no(404); r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'content-length': s.size, 'cache-control': 'no-store' }); if (q.method === 'HEAD') return r.end(); fs.createReadStream(f).on('error', () => r.destroy()).pipe(r); });
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try: node serve.mjs ${port + 1}` : e.message); process.exit(1); })
  .listen(port, '127.0.0.1', () => console.log(`Super Maudio World: http://localhost:${port}/`));
