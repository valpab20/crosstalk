// node build.mjs           builds the website into dist/
// node build.mjs --single  builds one file that loads three.js and the fonts from the web, into dist-single/
// node build.mjs --version | --notes   prints the current version or its patch notes
import {createHash} from 'node:crypto';
import {readFileSync as read, writeFileSync as write, cpSync, rmSync, mkdirSync} from 'node:fs';
const at = p => new URL(p, import.meta.url), patches = JSON.parse(read(at('src/patches.json'), 'utf8')), now = patches[0];
const stop = t => { console.error('Build stopped: ' + t); process.exit(1) }, num = v => v.split('.').map(Number);
for (const [i, p] of patches.entries()) {
  if (!/^\d+\.\d+\.\d+$/.test(p.v)) stop(`"${p.v}" is not a version like 0.2.1`);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(p.at) || !p.en?.length || !p.de?.length) stop(`patch ${p.v} needs "at" (date and time in UTC, like 2026-12-23T22:31Z) and notes in en and de`);
  const o = patches[i + 1]; if (o) { const a = num(p.v), b = num(o.v), k = a.findIndex((x, j) => x !== b[j]); if (k < 0 || a[k] < b[k]) stop(`${p.v} has to be higher than ${o.v}. The newest patch goes first`) }
}
const arg = process.argv[2];
if (arg === '--version') { console.log(now.v); process.exit() }
if (arg === '--notes') { console.log(now.en.map(t => '- ' + t).join('\n')); process.exit() }
const single = arg === '--single', out = single ? 'dist-single/' : 'dist/';
const print = f => createHash('sha256').update(read(at(f))).digest('hex').slice(0, 10);
let page = read(at('src/index.html'), 'utf8');
const swap = (from, to) => { if (page.split(from).length !== 2) stop('marker not found: ' + from); page = page.split(from).join(to) };
swap('/*PATCHES*/[]/*END*/', JSON.stringify(patches).replace(/</g, '\\u003c'));
swap('/*SITE*/false/*END*/', String(!single));
// a typing mistake or a name used twice would leave every player with a room that never starts
for (const [, code] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) try { new Function(code) } catch (e) { stop('the game code is broken: ' + e.message) }
rmSync(at(out), {recursive: true, force: true}); mkdirSync(at(out));
if (!single) {
  page = page.replaceAll('https://cdn.jsdelivr.net/npm/three@0.147.0/', 'vendor/three/')
    .replace(/<script src="(vendor\/[^"]+\.js)"/g, (_, f) => `<script src="${f}?h=${print(f)}"`) // the address changes only when the file does
    .replace(/<link[^>]*fonts\.googleapis[^>]*>/, '<link rel="stylesheet" href="vendor/fonts/fonts.css">')
    .replace(/<meta name="claude:search"[^>]*>\n?/, '')
    .replace('<title>Crosstalk prototype</title>', `<title>Crosstalk</title>
<meta name="description" content="An incremental game about messy cables. Cross them, mix their data, and never tidy up.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%230e0c1f'/%3E%3Cpath d='M4 9C16 9 16 23 28 23' stroke='%235ef2c0' stroke-width='4' fill='none'/%3E%3Cpath d='M4 23C16 23 16 9 28 9' stroke='%23ff7ab8' stroke-width='4' fill='none'/%3E%3C/svg%3E">`);
  if (/https:\/\/(cdn|fonts)\./.test(page)) stop('something is still loaded from another site');
  cpSync(at('vendor'), at(out + 'vendor'), {recursive: true});
  mkdirSync(at(out + 'admin')); cpSync(at('src/admin.html'), at(out + 'admin/index.html'));
  write(at(out + 'version.json'), JSON.stringify({v: now.v}));
  write(at(out + '.nojekyll'), '');
  const files = [...page.matchAll(/<script src="(vendor[^"]+)"/g)].map(m => '/' + m[1]), fonts = [...read(at('vendor/fonts/fonts.css'), 'utf8').matchAll(/url\(["']?([^"')]+)/g)].map(m => '/vendor/fonts/' + m[1].replace(/^\.\//, '')).filter(f => !/-ext-/.test(f));
  const sw = read(at('src/sw.js'), 'utf8').split('/*FILES*/[]/*END*/'); if (sw.length !== 2 || files.length < 9) stop('sw.js needs the list of files');
  write(at(out + 'sw.js'), sw.join(JSON.stringify([...files, '/vendor/fonts/fonts.css', ...fonts])));
}
write(at(out + 'index.html'), page);
console.log(`Crosstalk ${now.v} is in ${out}`);
