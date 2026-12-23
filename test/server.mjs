// node test/server.mjs [port]: the built game plus the leaderboard with a pretend database, for trying things out locally
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const port = +(process.argv[2] || 8124), mem = {h: {}, z: {}, n: {}};
const run = ([c, k, ...a]) => {
  const h = mem.h[k] ??= {}, z = mem.z[k] ??= {}, by = () => Object.entries(z).sort((x, y) => y[1] - x[1]).map(x => x[0]);
  switch (c) {
    case 'INCR': return mem.n[k] = (mem.n[k] || 0) + 1;
    case 'EXPIRE': return 1;
    case 'HMGET': return a.map(f => h[f] ?? null);
    case 'HGET': return h[a[0]] ?? null;
    case 'HSET': h[a[0]] = a[1]; return 1;
    case 'HSETNX': if (a[0] in h) return 0; h[a[0]] = a[1]; return 1;
    case 'HDEL': delete h[a[0]]; return 1;
    case 'ZADD': z[a[1]] = +a[0]; return 1;
    case 'ZREM': delete z[a[0]]; return 1;
    case 'ZREVRANK': return by().indexOf(a[0]);
    case 'ZRANGE': return by().slice(+a[0], +a[1] + 1);
  }
};
if (!process.env.NO_DB) { process.env.KV_REST_API_URL = `http://127.0.0.1:${port}/db`; process.env.KV_REST_API_TOKEN = 'x' }
const api = await import('../api/scores.mjs');
const text = async q => { const l = []; for await (const c of q) l.push(c); return Buffer.concat(l) };
createServer(async (q, s) => {
  const p = new URL(q.url, 'http://x').pathname;
  if (p === '/db/pipeline') return s.end(JSON.stringify(JSON.parse(await text(q)).map(c => ({result: run(c)}))));
  if (p === '/api/scores') { const r = await api[q.method](new Request('http://x' + q.url, {method: q.method, headers: {'x-forwarded-for': q.headers['x-ip'] || '1.1.1.1'}, ...(q.method === 'GET' ? {} : {body: await text(q)})})); s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text()) }
  try { const f = p === '/' ? '/index.html' : p, d = await readFile(new URL('../dist' + f, import.meta.url)); s.setHeader('content-type', {html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2'}[f.split('.').pop()] || 'text/plain'); s.end(d) } catch { s.writeHead(404).end() }
}).listen(port, '127.0.0.1');
