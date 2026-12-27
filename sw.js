/* Service worker. App files: from the cache at once; a check in the background fetches the whole set and swaps it only when complete.
   Subject files: kept once loaded. News: network first (3 s), then the saved copy. Other sites (Google, GitHub, YouTube) are never touched. */
const SHELL = 'gpsc2-shell', SUBJECTS = 'gpsc2-content', NEWS = 'gpsc2-news';
const FILES = ['./', 'data.js', 'plan.js', 'store.js', 'results.js', 'recall.js', 'sync.js', 'ai.js', 'core.js', 'lists.js', 'study.js', 'tests.js', 'exam.js', 'news.js', 'assist.js', 'app.js', 'style.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'fonts/fira-400.woff', 'fonts/fira-500.woff', 'fonts/fira-600.woff', 'fonts/bitter.woff'];
const at = f => new URL(f, self.registration.scope).href, bare = u => { const x = new URL(u); x.search = ''; x.hash = ''; return x.href; };
async function fetchAll() { return Promise.all(FILES.map(async f => { const r = await fetch(at(f), { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return [at(f), r, await r.clone().text()]; })); }
self.addEventListener('install', e => e.waitUntil((async () => { const l = await fetchAll(), c = await caches.open(SHELL); await Promise.all(l.map(([u, r]) => c.put(u, r))); await self.skipWaiting(); })()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('gpsc-planner')) { // the cache of the first version: keep what the new app already loaded through it
    try { const c = await caches.open(k), sub = await caches.open(SUBJECTS), nw = await caches.open(NEWS); for (const q of await c.keys()) { const to = q.url.includes('/content/') ? sub : q.url.includes('/ca/') ? nw : null; if (to && !await to.match(q.url)) await to.put(to === nw ? bare(q.url) : q.url, await c.match(q)); } } catch (e) { }
    await caches.delete(k);
  }
  await self.clients.claim(); })()));
let last = 0;
const contentOf = t => { const m = /"files":(\{[^}]*\})/.exec(t), f = m ? JSON.parse(m[1]) : {}; return Object.keys(f).map(s => at('content/' + s + '.json') + '?v=' + f[s]); };
async function check() { // is there a newer set of app files?
  if (Date.now() - last < 6e4) return; last = Date.now();
  try {
    const l = await fetchAll(), c = await caches.open(SHELL), sub = await caches.open(SUBJECTS), want = contentOf(l.find(x => x[0] === at('data.js'))[2]); let changed = false;
    for (const [u, , t] of l) { const old = await c.match(u); if (!old || await old.text() !== t) { changed = true; break; } }
    for (const u of want) if (!await sub.match(u)) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u); await sub.put(u, r); } // subject files first, so the new version is complete offline
    if (changed) { await Promise.all(l.map(([u, r]) => c.put(u, r))); (await self.clients.matchAll()).forEach(x => x.postMessage('new-version')); return; }
    for (const k of await sub.keys()) if (k.url.includes('/content/') && !want.includes(k.url)) await sub.delete(k); // old subject files go only when nothing uses them
  } catch (e) { last = 0; }
}
self.addEventListener('message', e => { if (e.data === 'check') e.waitUntil(check()); });
const slow = ms => new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms));
async function news(req) {
  const c = await caches.open(NEWS), key = bare(req.url), net = fetch(req.url, { cache: 'no-cache' }).then(async r => { if (r.ok) await c.put(key, r.clone()); return r; }); net.catch(() => { });
  try { const r = await Promise.race([net, slow(3000)]); if (r.ok) return r; throw new Error('bad'); }
  catch (e) { const old = await c.match(key); if (!old) return net.catch(() => new Response('', { status: 504 })); const h = new Headers(old.headers); h.set('x-cached', '1'); return new Response(await old.blob(), { headers: h }); }
}
async function subject(req) { // the address has the version; without internet an older copy is better than nothing
  const c = await caches.open(SUBJECTS), hit = await c.match(req.url); if (hit) return hit;
  try { const r = await fetch(req.url); if (r.ok) { await c.put(req.url, r.clone()); return r; } } catch (e) { }
  return (await c.match(req.url, { ignoreSearch: true })) || new Response('', { status: 504 });
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), scope = self.registration.scope; if (e.request.method !== 'GET' || !u.href.startsWith(scope)) return; const p = u.href.slice(scope.length).split(/[?#]/)[0];
  if (p.startsWith('ca/')) return e.respondWith(news(e.request)); if (p.startsWith('content/')) return e.respondWith(subject(e.request));
  const name = p === '' || p === 'index.html' ? './' : p;
  if (FILES.includes(name)) return e.respondWith((async () => { const c = await caches.open(SHELL); return (await c.match(at(name))) || fetch(e.request); })());
  if (p.startsWith('vendor/')) e.respondWith((async () => { const c = await caches.open(SUBJECTS), h = await c.match(e.request); if (h) return h; const r = await fetch(e.request); if (r.ok) await c.put(e.request, r.clone()); return r; })());
});
