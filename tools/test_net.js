// Tests for sync (mocked GitHub) and AI (mocked Gemini). Run: node tools/test_net.js
const assert = require('assert'), St = require('../store.js'), Sy = require('../sync.js'), A = require('../ai.js');
let n = 0; const tests = [], test = (name, fn) => tests.push([name, fn]); const clone = x => JSON.parse(JSON.stringify(x));
const res = (status, body, h) => ({ ok: status >= 200 && status < 300, status, headers: { get: k => (h || {})[k] || null }, json: async () => { if (typeof body === 'string') return JSON.parse(body); return clone(body); }, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });

function hub(o) { // small GitHub
  const g = Object.assign({ private: true, token: 'tok', write: true, file: null, sha: 0, log: [], big: false, online: true, before: null }, o);
  g.fetch = async (url, q) => {
    if (!g.online) throw new TypeError('Failed to fetch'); g.log.push(q.method + ' ' + url); assert(!url.includes(g.token) && !(q.body || '').includes(g.token), 'token never in address or file');
    if (q.headers.Authorization !== 'Bearer ' + g.token) return res(401, {}); const path = url.replace('https://api.github.com/repos/me/gpsc-progress', '');
    if (path === url) return res(404, {}); if (path === '') return res(200, { private: g.private });
    if (path.startsWith('/git/blobs/')) return res(200, g.file);
    if (q.method === 'GET') { if (g.file == null) return res(404, {}); return res(200, g.big ? { sha: 's' + g.sha, encoding: 'none', content: '' } : { sha: 's' + g.sha, encoding: 'base64', content: Buffer.from(g.file).toString('base64').replace(/(.{60})/g, '$1\n') }); }
    if (!g.write) return res(403, {}); const b = JSON.parse(q.body); if (g.before) { const f = g.before; g.before = null; f(); }
    if (g.file != null && b.sha !== 's' + g.sha) return res(409, {}); g.file = Buffer.from(b.content, 'base64').toString(); g.sha++; return res(200, {});
  }; return g;
}
function device(g, cfg) {
  const d = { s: St.fresh({ lite: false }), t: 1000, last: 0 }; d.g = St.signature(d.s); d.edit = (t, fn) => { d.t = t; fn(d.s); d.g = St.stamp(d.g, d.s, t)[0]; };
  d.sync = Sy.create({ fetch: (u, q) => g.fetch(u, q), cfg: () => Object.assign({ owner: 'me', repo: 'gpsc-progress', token: 'tok' }, cfg), local: () => d.s, apply: far => { d.s = St.merge(d.s, far, { since: d.last }); d.g = St.signature(d.s); }, now: () => d.t, wait: async () => { } });
  d.go = async () => { const r = await d.sync.run(); d.last = d.s.updatedAt; return r; }; return d;
}
const code = async p => { try { await p; } catch (e) { return e.code; } return 'none'; };

test('two devices edit offline, then both sync: nothing is lost', async () => {
  const g = hub(), a = device(g), b = device(g); a.edit(10, s => { s.ch.x = { w: 10 }; s.notes.x = 'ગુજરાત note'; }); await a.go(); await b.go(); assert.equal(b.s.notes.x, 'ગુજરાત note');
  a.edit(20, s => { s.ch.x['r1/2'] = 20; s.att.a1 = { id: 'a1', t: 20, n: 10, qs: [], ans: [] }; }); b.edit(30, s => { s.ch.x['r2/2'] = 30; s.star.k = { t: 30 }; delete s.ch.x.w; });
  await a.go(); await b.go(); await a.go(); for (const d of [a, b]) { assert.deepEqual(d.s.ch.x, { 'r1/2': 20, 'r2/2': 30 }); assert(d.s.att.a1 && d.s.star.k); }
  assert.equal((await b.go()).pushed, false, 'no empty commits');
});
test('conflict: the file changes between pull and push', async () => {
  const g = hub(), a = device(g), b = device(g); a.edit(10, s => { s.x.a = 1; }); await a.go(); b.edit(20, s => { s.x.b = 1; }); a.edit(25, s => { s.x.c = 1; });
  g.before = () => { const f = JSON.parse(g.file), m = St.merge(b.s, f); g.file = St.forSync(m, 1); g.sha++; }; await a.go(); assert.deepEqual(Object.keys(JSON.parse(g.file).x).sort(), ['a', 'b', 'c']); assert.deepEqual(Object.keys(a.s.x).sort(), ['a', 'b', 'c']);
});
test('always in conflict: gives up after 3 tries and keeps local data', async () => { const g = hub(), f = g.fetch; let puts = 0; g.fetch = async (u, q) => q.method === 'PUT' ? (puts++, res(409, {})) : f(u, q); const d = device(g); d.edit(5, s => { s.x.q = 1; }); assert.equal(await code(d.go()), 'race'); assert.equal(puts, 3); assert(d.s.x.q); });
test('wrong or expired token, unknown repo, read-only token', async () => {
  const g = hub(), a = device(g, { token: 'old' }); a.edit(1, s => { s.x.a = 1; }); assert.equal(await code(a.go()), 'token'); assert.equal(await code(device(g, { repo: 'nope' }).go()), 'repo');
  g.write = false; const b = device(g); b.edit(1, s => { s.x.a = 1; }); assert.equal(await code(b.go()), 'rights'); assert.equal(g.file, null);
});
test('public repo: nothing is sent', async () => { const g = hub({ private: false }), a = device(g); a.edit(1, s => { s.x.a = 1; }); assert.equal(await code(a.go()), 'public'); assert(!g.log.some(x => x.startsWith('PUT'))); });
test('offline, then online', async () => { const g = hub({ online: false }), a = device(g); a.edit(1, s => { s.x.a = 1; }); assert.equal(await code(a.go()), 'offline'); g.online = true; await a.go(); assert(JSON.parse(g.file).x.a); });
test('file over 1 MB is read through the raw blob', async () => { const g = hub({ big: true }), a = device(g), b = device(g); a.edit(1, s => { s.x.a = 1; }); await a.go(); await b.go(); assert(b.s.x.a); assert(g.log.some(x => x.includes('/git/blobs/'))); });
test('unreadable file is never overwritten', async () => { const g = hub({ file: '{"v":2,"u"' }), a = device(g); a.edit(1, s => { s.x.a = 1; }); assert.equal(await code(a.go()), 'broken'); assert.equal(g.file, '{"v":2,"u"'); });
test('second device: preview before the first merge; device settings stay', async () => {
  const g = hub(), a = device(g), b = device(g); assert.equal(await a.sync.preview(), null); a.edit(1, s => { s.ch.x = { w: 1, n: 1 }; s.ui.theme = 'dark'; s.set.lite = true; }); await a.go(); const p = await b.sync.preview(); assert.equal(p.steps, 2); assert(!b.s.ch.x);
  b.s.ui.theme = 'light'; await b.go(); assert.equal(b.s.ui.theme, 'light'); assert.equal(b.s.set.lite, true); assert(!g.file.includes('theme'));
});

/* ---- Gemini ---- */
const mem = o => ({ d: Object.assign({}, o), getItem(k) { return k in this.d ? this.d[k] : null; }, setItem(k, v) { this.d[k] = v; }, removeItem(k) { delete this.d[k]; } });
const MODELS = { models: ['gemini-9-flash', 'gemini-8-flash-lite', 'gemini-9-pro', 'gemini-9-flash-image'].map(x => ({ name: 'models/' + x, supportedGenerationMethods: ['generateContent'] })) };
const say = t => res(200, { candidates: [{ content: { parts: [{ thought: true, text: 'hmm' }, { text: t }] } }] });
const bad = { error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }, quota = (day, s) => res(429, { error: { message: 'quota', details: [{ violations: [{ quotaId: day ? 'RequestsPerDayPerModel' : 'RequestsPerMinute' }] }, { retryDelay: (s || 7) + 's' }] } });
function gem(answer, keys) { const log = [], sleeps = [], store = mem(), ai = A.create({ store, now: () => 1e12, sleep: async ms => { sleeps.push(ms); }, fetch: async (u, q) => { const key = q.headers['x-goog-api-key']; assert(!u.includes(key) || key.length < 3); if (u.includes('/models?')) return key === 'BAD' ? res(400, bad) : res(200, MODELS); const m = /models\/([^:]+):/.exec(u)[1]; log.push(key + ' ' + m); return answer(m, key, log.length); } }); (keys || ['K1']).forEach(k => ai.add(k)); return { ai, log, sleeps, store }; }

test('AI: picks the newest Flash from the live list; thoughts are dropped', async () => { const g = gem(() => say('hello'), ['KEY-ONE']); const r = await g.ai.ask({ prompt: 'x' }); assert.deepEqual([r.text, r.model], ['hello', 'gemini-9-flash']); assert.deepEqual(g.ai.models(), ['gemini-9-flash', 'gemini-8-flash-lite', 'gemini-9-pro']); });
test('AI: no key; the key of the old version is taken over', async () => { const g = gem(() => say('x'), []); assert.equal(await code(g.ai.ask({ prompt: 'x' })), 'noKey'); const s = mem({ gpsc_ai_key: 'OLD' }), a = A.create({ store: s }); assert.equal(a.keys()[0].key, 'OLD'); assert.equal(s.d.gpsc_ai_key, 'OLD', 'the first version keeps its key'); a.remove(a.keys()[0].id); assert.equal(a.keys().length, 0); });
test('AI: a bad key is marked and the next key is used', async () => { const g = gem((m, k) => k === 'BAD' ? res(400, bad) : say('ok'), ['BAD', 'K2']); assert.equal((await g.ai.ask({ prompt: 'x' })).text, 'ok'); assert(g.ai.keys()[0].bad); assert.equal(await code(gem(() => res(400, bad)).ai.ask({ prompt: 'x' })), 'badKey'); });
test('AI: minute limit waits once and stays on the same key', async () => { const g = gem((m, k, i) => i === 1 ? quota(0) : say('ok'), ['K1', 'K2']); await g.ai.ask({ prompt: 'x' }); assert.deepEqual(g.sleeps, [7000]); assert(g.log.every(x => x.startsWith('K1'))); const h = gem(() => quota(0), ['K1', 'K2']); assert.equal(await code(h.ai.ask({ prompt: 'x' })), 'minute'); assert.equal(h.log.length, 2); });
test('AI: day limit tries one more model, then the next key; a used up key rests', async () => { const g = gem((m, k) => k === 'K1' ? quota(1) : say('ok'), ['K1', 'K2']); await g.ai.ask({ prompt: 'x' }); assert.equal(g.log.length, 3); const h = gem(() => quota(1)); assert.equal(await code(h.ai.ask({ prompt: 'x' })), 'day'); assert.equal(h.log.length, 2); assert.equal(await code(h.ai.ask({ prompt: 'x' })), 'day'); assert.equal(h.log.length, 2); });
test('AI: retired model falls back; busy server; offline', async () => {
  const g = gem(m => m === 'gemini-old' ? res(404, {}) : say('ok')); g.ai.setModel('gemini-old'); assert.equal((await g.ai.ask({ prompt: 'x' })).model, 'gemini-9-flash');
  const b = gem(() => res(503, {})); assert.equal(await code(b.ai.ask({ prompt: 'x' })), 'busy'); assert(b.log.length <= 5); const o = A.create({ store: mem(), now: () => 1, fetch: async () => { throw new TypeError('x'); } }); o.add('K'); assert.equal(await code(o.ask({ prompt: 'x' })), 'offline');
});
const Q = (i, o) => Object.assign({ q: 'Question ' + i, options: ['Alpha ' + i, 'Bravo ' + i, 'Carol ' + i, 'Delta ' + i], right: 'Bravo ' + i, explanation: 'Because.' }, o);
test('AI quiz: bad questions are thrown out, answers spread, no longest-option pattern', async () => {
  const l = Array.from({ length: 12 }, (_, i) => Q(i)); l.push(Q(50, { options: ['a', 'a', 'b', 'c'] }), Q(51, { right: 'nothing' }), Q(52, { options: ['x', 'y', 'z', 'All of the above'] }), Q(3), Q(53, { explanation: '' }), Q(54, { explanation: 'See option B' }));
  for (let i = 60; i < 72; i++) l.push(Q(i, { options: ['a' + i, 'b' + i, 'c' + i, 'a very long and exact right option ' + i], right: 'a very long and exact right option ' + i }));
  const g = gem(() => say('```json\n' + JSON.stringify({ questions: l }) + '\n```')), r = await g.ai.quiz({ prompt: A.P.quiz('x'), n: 12 }); assert.equal(r.length, 12); r.forEach(q => { assert.equal(new Set(q.o).size, 4); assert(/Bravo/.test(q.o[q.a])); });
  const pos = [0, 0, 0, 0]; r.forEach(q => pos[q.a]++); assert.deepEqual(pos, [3, 3, 3, 3]);
});
test('AI quiz: broken JSON is repaired or asked once more; never usable gives a plain message', async () => {
  const cut = JSON.stringify({ questions: Array.from({ length: 8 }, (_, i) => Q(i)) }).slice(0, -40), g = gem(() => say(cut)); assert((await g.ai.quiz({ prompt: A.P.quiz('x'), n: 8 })).length >= 7);
  const h = gem((m, k, i) => say(i === 1 ? 'sorry {' : JSON.stringify([Q(1), Q(2), Q(3), Q(4), Q(5)]))); assert.equal((await h.ai.quiz({ prompt: A.P.quiz('x'), n: 5 })).length, 5); const z = gem(() => say('no')); assert.equal(await code(z.ai.quiz({ prompt: A.P.quiz('x'), n: 5 })), 'format'); assert.equal(z.log.length, 2);
});
(async () => { for (const [name, fn] of tests) { await fn(); n++; console.log('ok  ' + name); } console.log(n + ' tests passed'); })().catch(e => { console.error(e); process.exit(1); });
