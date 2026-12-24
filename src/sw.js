// Keeps a copy of the game in the browser, so it starts even when the connection hangs.
// The page itself: the newest one if it arrives within a few seconds, otherwise the copy.
// Everything in vendor/: always the copy. Those addresses carry a fingerprint, so a changed file has a new address.
// The leaderboard, the admin page and version.json are never touched.
const BOX = 'crosstalk', FILES = /*FILES*/[]/*END*/;
// reads the whole answer, and gives up when nothing arrives for a while
const get = async (url, quiet, total = 1e9) => {
  const c = new AbortController(), stop = () => c.abort(), end = setTimeout(stop, total); let t = setTimeout(stop, quiet);
  try {
    const r = await fetch(url, {signal: c.signal, cache: 'no-cache'}); if (!r.ok || r.redirected) throw r.status;
    const parts = [], rd = r.body.getReader();
    for (;;) { const x = await rd.read(); if (x.done) break; parts.push(x.value); clearTimeout(t); t = setTimeout(stop, quiet) }
    const h = new Headers({'content-type': r.headers.get('content-type') || 'application/octet-stream'});
    return new Response(new Blob(parts), {status: 200, headers: h});
  } finally { clearTimeout(t); clearTimeout(end) }
};
const keep = async (url, r) => {
  const box = await caches.open(BOX); await box.put(url, r.clone());
  const p = new URL(url, location).pathname; // drop older copies of the same file
  for (const k of await box.keys()) if (new URL(k.url).pathname === p && k.url !== new URL(url, location).href) await box.delete(k);
  return r;
};
const page = async () => {
  const old = await caches.match('/');
  try { return await keep('/', await get('/', old ? 2500 : 15000, old ? 4000 : 6e4)) } catch (e) { if (old) return old; return fetch('/') }
};
const file = async url => {
  const old = await caches.match(url); if (old) return old;
  for (let i = 0; i < 2; i++) try { return await keep(url, await get(url, 7000)) } catch (e) {}
  return fetch(url);
};
addEventListener('install', e => { skipWaiting(); e.waitUntil(Promise.allSettled(['/', ...FILES].map(async u => { if (!await caches.match(u)) await keep(u, await get(u, 15000)) }))) });
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') { if (u.pathname === '/' || u.pathname === '/index.html') e.respondWith(page()); return }
  if (u.pathname.startsWith('/vendor/')) e.respondWith(file(u.href));
});
