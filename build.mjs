// Makes dist/, which works by double-clicking dist/index.html. usage: npm run build
import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(root, ...p), out = at('dist');
const base = { bundle: true, write: false, format: 'iife', target: ['chrome100', 'firefox100', 'safari15.4'], minify: true, legalComments: 'none', charset: 'utf8', logLevel: 'warning' };
const js = async (entry, define = {}) => (await build({ ...base, entryPoints: [at(entry)], define })).outputFiles[0].text;
/** Text inside an inline <script> must never contain a closing tag or open an HTML comment. */
const inline = s => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

const worker = await js('src/app/worker.js');
const painter = await js('src/render/painter-worker.js');
const main = await js('src/app/main.js', { __DIST__: 'true', __WORKER__: JSON.stringify(worker), __PAINTER__: JSON.stringify(painter), 'import.meta.url': '""' });
const css = (await build({ ...base, format: undefined, entryPoints: [at('src/app/style.css')] })).outputFiles[0].text;

let html = fs.readFileSync(at('index.html'), 'utf8');
const swap = (from, to) => { if (!html.includes(from)) throw new Error(`index.html no longer contains ${from}`); html = html.replace(from, () => to); };
swap('<link rel="stylesheet" href="src/app/style.css">', `<style>${css.trim()}</style>`);
swap('<script type="module" src="src/app/main.js"></script>', `<script>${inline(main).trim()}</script>`);

fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'demos'), { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
const kb = n => `${Math.round(n / 1024)} KB`; console.log(`dist/index.html  ${kb(Buffer.byteLength(html))}`);
const songs = fs.existsSync(at('demos')) ? fs.readdirSync(at('demos')).filter(f => f.endsWith('.mp3')) : [];
for (const f of songs) {
  const id = f.slice(0, -4), text = `(window.SMW_DEMOS=window.SMW_DEMOS||{})[${JSON.stringify(id)}]="${fs.readFileSync(at('demos', f)).toString('base64')}";`;
  fs.writeFileSync(path.join(out, 'demos', `${id}.js`), text); console.log(`dist/demos/${id}.js  ${kb(text.length)}`);
}
for (const id of ['starling-parade', 'last-light-on-the-estuary', 'seventeen-hinges']) if (!songs.includes(`${id}.mp3`)) console.warn(`Missing demos/${id}.mp3. Its button will show a message.`);
