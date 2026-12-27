// Tests for daily recall. Run: node tools/test_recall.js
const assert = require('assert'), R = require('../recall.js'); let n = 0; const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const content = cid => ({ quiz: cid === 'm' ? [1, 2, 3, 4].map(i => ({ id: 'q' + i, q: {} })) : [], star: cid === 'a' ? [{ id: 'a-3', text: 'star' }] : [], lines: Array.from({ length: 12 }, (_, i) => ({ id: cid + '-' + i, text: 't' })) });
const find = (id, cid) => ({ id, cid, text: 't' }), fin = d => [{ cid: 'a', fin: d }];
test('a chapter finished on day 0 is due on day 3, or on the next day he opens the app', () => { assert(!R.any({}, fin('2026-12-28'), '2026-12-30')); assert(R.any({}, fin('2026-12-28'), '2026-12-31')); assert(R.any({}, fin('2026-12-28'), '2027-01-04')); });
test('three cards per chapter: starred first, then lines not shown yet; next steps after 10, 30, 60 days', () => {
  const card = {}, days = ['2026-12-31', '2027-01-07', '2027-01-27', '2027-02-26'], shown = [];
  days.forEach((d, i) => { assert(!R.any(card, fin('2026-12-28'), new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10)), 'not before ' + d); const l = R.pick(card, fin('2026-12-28'), d, content, find); assert.equal(l.length, 3, d); if (!i) assert.equal(l[0].id, 'a-3'); l.forEach(c => { shown.push(c.id); R.answer(card, c, true, d); }); });
  assert(!R.any(card, fin('2026-12-28'), '2028-01-01')); assert(new Set(shown).size >= 9);
});
test('a forgotten card returns after 1, 3 and 10 days', () => {
  const card = {}, c = R.pick(card, fin('2026-12-28'), '2026-12-31', content, find)[0]; R.answer(card, c, false, '2026-12-31'); const k = 'k:' + c.id; assert.equal(card[k].due, '2027-01-01');
  let b = R.pick(card, fin('2026-12-28'), '2027-01-01', content, find); assert.deepEqual(b.map(x => x.id), [c.id]); R.answer(card, b[0], true, '2027-01-01'); assert.equal(card[k].due, '2027-01-04'); b = R.pick(card, fin('2026-12-28'), '2027-01-04', content, find); R.answer(card, b[0], true, '2027-01-04'); assert.equal(card[k].due, '2027-01-14');
});
test('never more than 15 cards or 5 questions a day, also after missed weeks', () => {
  const ch = Array.from({ length: 30 }, (_, i) => ({ cid: i < 3 ? 'm' : 'c' + i, fin: '2026-12-28' })).filter((c, i) => i !== 1 && i !== 2), card = {}; let l = R.pick(card, ch, '2027-02-20', content, find); assert.equal(l.length, 15); assert(l.filter(c => c.q).length <= 5);
  l.slice(0, 7).forEach(c => R.answer(card, c, false, '2027-02-20')); assert.equal(R.pick(card, ch, '2027-02-20', content, find).length, 8);
});
test('chapters done before the plan come in one per day', () => {
  const ch = ['p', 'q', 'r'].map(cid => ({ cid, fin: null })), card = {}; const l = R.pick(card, ch, '2026-12-28', content, find); assert(l.length === 3 && l.every(c => c.cid === 'p')); l.forEach(c => R.answer(card, c, true, '2026-12-28', true)); assert.equal(R.pick(card, ch, '2026-12-28', content, find).length, 0); assert.equal(R.pick(card, ch, '2026-12-29', content, find)[0].cid, 'q');
});
test('nothing finished: no cards', () => { assert(!R.any({}, [], '2027-01-01')); assert.equal(R.pick({}, [], '2027-01-01', content, find).length, 0); });
console.log(n + ' tests passed');
