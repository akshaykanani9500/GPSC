/* Shares progress between two devices through a file in the student's own PRIVATE GitHub repo.
   Order of work: check the repo is private, pull, merge, push. Nothing newer is ever overwritten: GitHub refuses a push
   when the file changed in between, and then the whole round runs again. The token is only used in the request header. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./store.js')); else root.Sync = make(root.Store);
})(typeof self !== 'undefined' ? self : this, function (Store) {
  'use strict';
  const API = 'https://api.github.com', FILE = 'progress.json', TRIES = 3;
  const TEXT = {
    offline: 'No internet. Will sync when online.',
    token: 'GitHub did not accept the token. It is wrong or it has expired. Make a new token and paste it here.',
    repo: 'GitHub cannot find this repo with this token. Check the owner and repo name, and that the token was made for this repo.',
    public: 'This repo is public, so nothing was sent. Your progress must stay private. Change the repo to private, then try again.',
    rights: 'The token can read but not write. Make a new token with "Contents: Read and write".',
    limit: 'GitHub asked to wait. The app tries again later.',
    busy: 'GitHub does not answer properly now. The app tries again later.',
    broken: 'The saved file on GitHub cannot be read, so it was left as it is. Download a backup here, then delete progress.json in your repo and sync again.',
    race: 'The other device was saving at the same time. The app tries again soon.'
  };
  function fail(code) { const e = new Error(TEXT[code] || TEXT.busy); e.code = code; return e; }
  function encode(text) { const b = new TextEncoder().encode(text); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); }
  function decode(b64) { const s = atob(b64.replace(/\s/g, '')), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new TextDecoder().decode(b); }

  /* cfg() -> { owner, repo, token, last }, local() -> state now, apply(remote) merges it into the app */
  function create(o) {
    let running = null;
    async function req(path, opt) {
      const c = o.cfg(), h = { Authorization: 'Bearer ' + c.token, Accept: (opt && opt.accept) || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      let r;
      try { r = await o.fetch(API + '/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + path, { method: (opt && opt.method) || 'GET', headers: h, body: opt && opt.body, cache: 'no-store' }); }
      catch (e) { throw fail('offline'); }
      if (r.status === 401) throw fail('token');
      if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw fail('limit');
      if (r.status >= 500) throw fail('busy');
      return r;
    }
    async function check() {
      const r = await req(''); if (r.status === 404 || r.status === 403) throw fail('repo'); if (!r.ok) throw fail('busy');
      const j = await r.json(); if (j.private !== true) throw fail('public'); return j;
    }
    async function pull(file) { // { text, sha, state } or null when there is no file yet
      const r = await req('/contents/' + (file || FILE), { accept: 'application/vnd.github.object+json' });
      if (r.status === 404) return null; if (r.status === 403) throw fail('rights'); if (!r.ok) throw fail('busy');
      const j = await r.json(); let text;
      if (j.encoding === 'base64' && j.content) text = decode(j.content);
      else { const b = await req('/git/blobs/' + j.sha, { accept: 'application/vnd.github.raw+json' }); if (!b.ok) throw fail('busy'); text = await b.text(); } // over 1 MB
      let state; try { state = JSON.parse(text); } catch (e) { throw fail('broken'); }
      if (!state || (!file && (state.v !== 2 || !state.u))) throw fail('broken');
      return { text, sha: j.sha, state };
    }
    async function push(text, sha, file) { // true, or false when someone else saved first
      const r = await req('/contents/' + (file || FILE), { method: 'PUT', body: JSON.stringify(Object.assign({ message: 'Update progress', content: encode(text) }, sha ? { sha } : {})) });
      if (r.status === 409 || r.status === 422) return false;
      if (r.status === 403 || r.status === 404) throw fail('rights'); if (!r.ok) throw fail('busy');
      return true;
    }
    /* Previous papers: one file each, sent only when that paper changed. o.papers = { index, get, set, sent, keep } */
    async function papers() {
      const P = o.papers, idx = P.index(), sent = P.sent(), name = id => 'papers/' + id + '.json';
      for (const id in idx) {
        if (!/^[\w-]{1,60}$/.test(id)) continue; const mine = P.get(id), m = mine ? mine.m || 0 : 0;
        if (!mine || m < (idx[id].m || 0)) { const f = await pull(name(id)); if (f && f.state.id === id && Array.isArray(f.state.qs) && (f.state.m || 0) > m) { P.set(id, f.state); sent[id] = f.state.m; P.keep(sent); } }
        else if (sent[id] !== m) { const f = await pull(name(id)).catch(e => { if (e.code === 'broken') return null; throw e; }); if (await push(JSON.stringify(mine), f && f.sha, name(id))) { sent[id] = m; P.keep(sent); } }
      }
      for (const id in sent) if (!idx[id]) { const f = await pull(name(id)).catch(() => null); if (f) await req('/contents/' + name(id), { method: 'DELETE', body: JSON.stringify({ message: 'Remove a paper', sha: f.sha }) }); delete sent[id]; P.keep(sent); }
    }
    async function round() { const r = await main(); if (o.papers) await papers(); return r; }
    async function main() {
      await check();
      for (let i = 0; i < TRIES; i++) {
        const far = await pull(); if (far) await o.apply(far.state);
        const text = Store.forSync(o.local(), o.now());
        if (far && same(far.state, JSON.parse(text))) return { pushed: false, pulled: true };
        if (await push(text, far && far.sha)) return { pushed: true, pulled: !!far };
        if (o.wait) await o.wait(400 * (i + 1));
      }
      throw fail('race');
    }
    function same(a, b) { // equal content, whatever the order of keys
      const flat = (x, p, m) => { if (x && typeof x === 'object') Object.keys(x).forEach(k => flat(x[k], p + '\u0001' + k, m)); else if (x !== undefined) m.set(p, x); return m; };
      const x = flat(a, '', new Map()), y = flat(b, '', new Map()); if (x.size !== y.size) return false;
      for (const [k, v] of x) if (y.get(k) !== v) return false; return true;
    }
    const run = () => running || (running = round().finally(() => { running = null; })); // one at a time
    async function preview() { await check(); const far = await pull(); return far ? Store.summary(Store.normalize(far.state)) : null; }
    return { run, preview, check };
  }
  return { create, TEXT, FILE };
});
