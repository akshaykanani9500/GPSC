// Tests for saved state, merge, move from v1, scores. Run: node tools/test_store.js
const assert = require('assert'), St = require('../store.js'), R = require('../results.js');
let n = 0; const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const clone = x => JSON.parse(JSON.stringify(x)), both = (a, b, o) => { const m = St.merge(a, b, o), k = St.merge(b, a, o); const c = x => { x = clone(x); delete x.ui; delete x.timer; delete x.backup; return x; }; const srt = x => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, srt(x[k])])) : x; assert.deepEqual(srt(c(m)), srt(c(k)), 'same result in both directions'); return m; };
class Dev { constructor(s) { this.s = clone(s); this.g = St.signature(this.s); } edit(t, fn) { fn(this.s); [this.g, this.last] = St.stamp(this.g, this.s, t); return this; } }
const start = () => { const d = new Dev(St.fresh({ start: 'x', lite: false })); return d.edit(1, s => { s.ch.a = { w: 1 }; s.notes.a = 'one'; }).s; };

test('stamp marks changed, new and deleted records only', () => {
  const d = new Dev(St.fresh({ k: 1 })); d.edit(10, s => { s.ch.a = { w: 1 }; s.x.t = 1; }); assert.deepEqual(d.last.sort(), ['ch/a/w', 'x/t']); assert(!d.s.u['set/k'], 'default settings are not stamped');
  d.edit(20, s => { s.ch.a = { w: 1, n: 2 }; delete s.x.t; }); assert.deepEqual(d.last.sort(), ['ch/a/n', 'x/t']); assert.equal(d.s.u['x/t'], 20); d.edit(30, () => { }); assert.equal(d.last.length, 0); assert.equal(d.s.updatedAt, 20);
  d.edit(5, s => { s.x.z = 1; }); assert.equal(d.s.u['x/z'], 21, 'time never runs backwards');
});
test('two devices tick different steps and parts of the same chapter: all are kept', () => {
  const s = start(), a = new Dev(s).edit(10, s => { s.ch.a['r1/2'] = 10; }), b = new Dev(s).edit(20, s => { s.ch.a['r2/2'] = 20; s.ch.a.n = 20; });
  assert.deepEqual(both(a.s, b.s).ch.a, { w: 1, 'r1/2': 10, 'r2/2': 20, n: 20 });
});
test('newest record wins; settings merge one by one; nothing else is lost', () => {
  const s = start(), a = new Dev(s).edit(10, s => { s.set.start = 'a'; s.att.t1 = { id: 't1', t: 10, n: 5 }; s.notes.a = 'from a'; }), b = new Dev(s).edit(20, s => { s.set.lite = true; s.notes.a = 'from b'; s.att.t2 = { id: 't2', t: 20, n: 6 }; s.star.k = { t: 1 }; });
  const m = both(a.s, b.s); assert.deepEqual([m.set.start, m.set.lite, m.notes.a, Object.keys(m.att).length, !!m.star.k], ['a', true, 'from b', 2, true]);
});
test('a fresh second device does not reset settings or the plan', () => {
  const a = new Dev(St.fresh({ start: '1', lite: false })).edit(10, s => { s.set.lite = true; s.since = '2026-12-28'; s.base = { rev: 0, made: 10 }; }), b = new Dev(St.fresh({ start: '1', lite: false })).edit(99, s => { s.since = '2027-01-05'; s.base = { rev: 0, made: 99 }; });
  const m = both(a.s, b.s); assert.equal(m.set.lite, true); assert.equal(m.since, '2026-12-28'); assert.equal(m.base.made, 10);
});
test('undo and delete travel as a mark, unless the record changed later on the other side', () => {
  const s = start(), a = new Dev(s).edit(10, s => { delete s.ch.a.w; delete s.notes.a; }), same = new Dev(s); const m = both(a.s, same.s); assert(!m.ch.a && !m.notes.a);
  const b = new Dev(s).edit(20, s => { s.notes.a = 'later'; }); assert.equal(both(a.s, b.s).notes.a, 'later');
});
test('a note written on both devices since the last sync keeps both texts', () => {
  const s = start(), a = new Dev(s).edit(10, s => { s.notes.a = 'phone text'; }), b = new Dev(s).edit(20, s => { s.notes.a = 'tablet text'; }), m = both(a.s, b.s, { since: 5 });
  assert(m.notes.a.includes('phone text') && m.notes.a.includes('tablet text')); assert.equal(St.merge(m, b.s, { since: 25 }).notes.a, m.notes.a);
});
test('today\'s list: earliest one wins, ticks of both are kept, pulled-in tasks too', () => {
  const day = (f, ids) => ({ d: 'x', rev: 0, f, items: ids.map(id => ({ id, piece: 30, s: 'm' })) }), a = day(100, ['1', '2', '3']), b = day(200, ['2', '3', '4']);
  Object.assign(a.items[0], { done: 5, dt: 5 }); Object.assign(b.items[0], { done: 6, dt: 6 }); Object.assign(b.items[2], { done: 7, dt: 7 }); b.items.push({ id: 'xq:1', s: 'x', piece: 15 });
  for (const m of [St.mergeDay(a, b), St.mergeDay(b, a)]) { assert.deepEqual(m.items.map(i => i.id), ['1', '2', '3', 'xq:1', '4']); assert.deepEqual(m.items.map(i => !!i.done), [true, true, false, false, true]); }
  const un = clone(b); delete un.items[0].done; un.items[0].dt = 9; assert(!St.mergeDay(St.mergeDay(a, b), un).items[1].done, 'a later untick counts');
  assert.equal(St.mergeDay(a, Object.assign(clone(b), { rev: 1 })).items[0].id, '2', 'a re-planned list wins');
});
test('merge again changes nothing; merging with an empty state changes nothing', () => {
  const s = start(), a = new Dev(s).edit(10, s => { s.x.q = 1; }).s, b = new Dev(s).edit(20, s => { s.x.r = 1; }).s, m = St.merge(a, b); assert.deepEqual(St.merge(m, b), m); assert.deepEqual(St.merge(m, a), m); assert.deepEqual(St.merge(m, St.fresh()).ch, m.ch);
});
test('shared file has no device settings; tests older than 60 days go as a summary and come back whole', () => {
  const s = start(); s.att.o = { id: 'o', t: 1, n: 1, qs: [{ q: 'q' }], ans: [0] }; s.timer = { id: 1 }; const f = JSON.parse(St.forSync(s, 61 * 864e5 + 2)); assert(!f.ui && !('timer' in f) && !('backup' in f)); assert(!f.att.o.qs && f.att.o.n === 1); assert(both(s, f).att.o.qs);
});
test('move from v1: chapter steps, notes, tests and mistakes; unknown chapters are left out', () => {
  const v1 = { chap: { a: { read: 5, video: 6, note: 'my note' }, b: { done: 7 }, gone: { done: 1 } }, attempts: [{ id: 'q1', ts: 9, kind: 'chapter', title: 'T', ids: ['a'], n: 1, correct: 0, wrong: 1, skipped: 0, net: -0.3, conf: { 0: 'sure' }, qs: [{ q: 'x?', options: ['1', '2', '3', '4'], answer: 1, cid: 'a' }], ans: [0] }], wrong: { k: { q: 'x?', options: ['1', '2', '3', '4'], answer: 1, times: 2 } } };
  const s = St.migrateV1(v1, { a: 1, b: 1 }); assert.deepEqual(s.ch.a, { w: 6, 'r1/1': 5 }); assert.equal(s.ch.b.d, 1); assert(!s.ch.gone); assert.equal(s.notes.a, 'my note'); assert.equal(s.att.q1.qs[0].o.length, 4); assert.equal(s.att.q1.sure[0], 'sure'); assert.equal(Object.keys(s.wrong).length, 1);
  assert.doesNotThrow(() => St.migrateV1(null, {}));
});
test('move from v1: merged chapters need all old parts, split chapters take the tick, notes always move', () => {
  const known = { 'gma-profit-interest': 'x', 'gma-seating-puzzles': 'x', 'eco-money': 'x', 'eco-banking': 'x', 'pol-schemes-central': 'x', 'sci-matter-atoms': 'x' };
  const v1 = { chap: { 'gma-profit-loss': { done: 5, note: 'pl note' }, 'gma-si-ci': { done: 6, note: 'si note' }, 'gma-seating': { done: 7 }, 'eco-money-banking': { read: 9, note: 'bank' }, 'pol-schemes': { done: 3, note: 'scheme note' }, 'sci-matter-atoms': { done: 4 }, 'ca-misc': { note: 'loose' } }, dayNotes: { '2026-12-01': 'day note' }, custom: { '2026-12-02': [{ id: 1, t: 'my own task' }] }, saved: [{ id: 'z1', ts: 5, title: 'S', qs: [{ q: 'a?', options: ['1', '2', '3', '4'], answer: 2, cid: 'gma-si-ci' }] }], wrong: {} };
  const was = JSON.stringify(v1), s = St.migrateV1(v1, known); assert.equal(JSON.stringify(v1), was, 'old data is only read');
  assert.equal(s.ch['gma-profit-interest'].d, 1); assert(!s.ch['gma-seating-puzzles'], 'half of a merged chapter is not a tick'); assert(!s.ch['sci-matter-atoms']); assert.equal(s.ch['eco-money']['r1/1'], 9); assert.equal(s.ch['eco-banking']['r1/1'], 9); assert(!s.ch['pol-schemes-central'], 'recent schemes stay open');
  assert(/pl note[^]*si note/.test(s.notes['gma-profit-interest'])); assert.equal(s.notes['pol-schemes-central'], 'scheme note'); ['loose', 'day note', 'my own task'].forEach(x => assert(s.notes['old:notes'].includes(x))); assert.equal(s.aiq.z1.qs[0].cid, 'gma-profit-interest');
});
test('data from a file is cleaned', () => {
  const s = St.normalize({ att: { a: { t: 1, net: '<img>', n: '5', c: 2 }, '"><b': { t: 1 } }, set: { exam: '"><script>', start: '2026-12-28', holidays: [{ d: '<b>' }] }, days: { '2026-12-28': { items: [{ id: '"x', piece: 1 }, { id: 'a|w', piece: '<b>' }] } } }); St.clean(s);
  assert.deepEqual([s.att.a.net, s.att.a.n, Object.keys(s.att).length], [0, 5, 1]); assert(!s.set.exam && !s.set.holidays.length); assert.deepEqual(s.days['2026-12-28'].items, [{ id: 'a|w', piece: 0, min: 0 }]);
});
test('score: 100 right, 50 wrong, 20 blank, 30 E', () => {
  const qs = Array.from({ length: 200 }, () => ({ a: 0 })), ans = qs.map((_, i) => i < 100 ? 0 : i < 150 ? 1 : i < 170 ? -1 : 4); assert.equal(R.score(qs, ans, true).net, 79); assert.equal(R.score(qs, ans, false).net, 85);
});
test('score: 17 cancelled and 183 right gives 200', () => { const qs = Array.from({ length: 200 }, (_, i) => i < 17 ? { x: 1 } : { a: 2 }); assert.equal(R.score(qs, qs.map(() => 2), true).net, 200); });
test('question types', () => {
  const o = ['a', 'b', 'c', 'd'];
  assert.equal(R.qType({ q: 'Assertion (A): x. Reason (R): y', o }), 'Assertion and reason'); assert.equal(R.qType({ q: 'Consider the statements:\n1. x\n2. y\nWhich is correct?', o }), 'Statements');
  assert.equal(R.qType({ q: 'Match the following: A. Dholavira', o: ['A-1, B-2', 'A-2, B-1', 'x', 'y'] }), 'Match the pairs'); assert.equal(R.qType({ q: 'Arrange in chronological order', o }), 'Order in time'); assert.equal(R.qType({ q: 'Who built the Rani ki Vav?', o }), 'Direct fact');
});
test('analysis: subjects, weak chapters, marks lost, guesses', () => {
  const qs = Array.from({ length: 10 }, (_, i) => ({ q: 'Q' + i, o: ['a', 'b', 'c', 'd'], a: 0, cid: i < 5 ? 'x' : 'y' }));
  const at = { id: 1, t: 1, n: 10, c: 6, w: 3, net: 5.1, kind: 'mixed', qs, ans: [0, 1, 1, 1, 4, 0, 0, 0, 0, 0], sec: [9, 80], strike: { 0: [1], 1: [0, 2] } }, r = R.analyse([at], c => 'sub-' + c);
  assert.equal(r.lost, 0.9); assert.deepEqual(r.weak.map(w => w.k), ['x']); assert.equal(r.subjects[0].k, 'sub-x'); assert.equal(r.slow[0].sec, 80); assert.equal(R.analyse([], () => 1).tests, 0);
  const g = R.guesses([at]).struck; assert.deepEqual(g.map(x => [x.n, x.c, x.killed]), [[7, 5, 0], [1, 1, 0], [1, 0, 1]]);
});
console.log(n + ' tests passed');
