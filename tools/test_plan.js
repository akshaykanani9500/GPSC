// Tests for the plan engine. Run: node tools/test_plan.js
const assert = require('assert'), path = require('path');
const P = require('../plan.js');
let n = 0; const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const ch = (id, o) => Object.assign({ id, t: id, pr: 'high', done: false, read: [{ pages: 28 }], time: { video: 35, read: 110, notes: 15, quiz: 15 } }, o);
const mk = (o = {}) => ({
  subjects: o.subjects || [
    { id: 'polity', weight: 27, chapters: [ch('p1', { done: true }), ch('p2')] },
    { id: 'history', weight: 26, chapters: Array.from({ length: o.n || 6 }, (_, i) => ch('h' + i, i % 2 ? { pr: 'low' } : {})) },
    { id: 'gma', weight: 25, chapters: [ch('g1', { time: { video: 0, read: 200, notes: 20, quiz: 20 } })] }],
  st: Object.assign({ ch: {}, x: {}, tp: {}, push: {} }, o.st), set: Object.assign(P.defaults(), o.set)
});
const MON = '2026-12-28', clone = x => JSON.parse(JSON.stringify(x)), S = P.defaults();
const learn = d => d.items.filter(i => !P.SIDE[i.kind]);
const planned = r => { const got = {}; r.days.forEach(d => learn(d).forEach(i => { got[i.id] = (got[i.id] || 0) + i.piece; })); return got; };

test('chapter tasks come in order watch, read, notes, quiz and long reads are split', () => {
  const t = P.chapterTasks(ch('a'), 's', {}, S);
  assert.deepEqual(t.map(x => x.kind), ['watch', 'read', 'read', 'notes', 'quiz']);
  assert.deepEqual(t.filter(x => x.kind === 'read').map(x => [x.k, x.n, x.min, x.pg]), [[1, 2, 55, [1, 14]], [2, 2, 55, [15, 28]]]);
  assert(P.chapterTasks(ch('a', { time: { video: 0, read: 75, notes: 15, quiz: 15 } }), 's', {}, S).filter(x => x.kind === 'read').length === 1);
});
test('pace changes reading time but not the video', () => {
  const sum = (p, k) => P.chapterTasks(ch('a'), 's', {}, Object.assign({}, S, { pace: { s: p } })).filter(x => x.kind === k).reduce((a, x) => a + x.min, 0);
  assert.equal(sum('slow', 'read'), 145); assert.equal(sum('fast', 'read'), 85); assert.equal(sum('slow', 'watch'), 35);
});
test('done chapters give no tasks; one subject is finished before the next starts', () => {
  const t = P.syllabusTasks(mk()); assert(!t.some(x => x.cid === 'p1'));
  assert.deepEqual([...new Set(t.map(x => x.sid))], ['polity', 'history', 'gma']);
  const i = t.findIndex(x => x.id === 'polity:test'); assert(t[i - 1].sid === 'polity' && t[i + 1].sid === 'history');
});
test('sessions are never over-filled, clock times are right, no piece under 15 min', () => {
  P.build(mk({ n: 20 }), MON).days.forEach(d => {
    for (const [k, cap, at] of [['m', 150, 390], ['e', 125, 1140]]) {
      const l = learn(d).filter(i => i.s === k); assert(l.reduce((a, i) => a + i.piece, 0) <= cap, d.d);
      let t = at; l.forEach(i => { assert.equal(i.at, t); t += i.piece; assert(i.piece >= 15); });
    }
  });
});
test('every minute of every task is planned exactly once', () => {
  const c = mk({ n: 20 }), got = planned(P.build(c, MON)); P.syllabusTasks(c).forEach(t => assert.equal(got[t.id], t.min, t.id));
});
test('current affairs is on all 7 days, and is the only task on weekends and holidays', () => {
  const r = P.build(mk({ n: 20 }), MON);
  for (const d of r.days) {
    const ca = d.items.filter(i => i.kind === 'ca'); assert.equal(ca.length, 1, d.d); assert.equal(ca[0].id, 'ca:' + d.d);
    if (P.dow(d.d) === 0 || P.dow(d.d) === 6 || ['2027-01-14', '2027-01-15', '2027-01-26', '2027-03-22'].includes(d.d)) { assert.equal(d.items.length, 1, d.d); assert(d.free); assert.equal(ca[0].s, 'f'); }
  }
  const mon = r.days[0], last = mon.items[mon.items.length - 1];
  assert.equal(last.kind, 'ca'); assert.equal(P.clock(last.at), '21:05'); assert.equal(last.min, 25);
});
test('a missed current-affairs day does not roll over', () => {
  const r = P.build(mk(), '2027-01-02'); assert.deepEqual(r.days[0].items.map(i => i.id), ['ca:2027-01-02']);
  assert(r.days.every(d => d.items.filter(i => i.kind === 'ca').every(i => i.d === d.d)));
});
test('missed study work flows forward from today with nothing lost', () => {
  const c = mk(), ids = d => learn(P.today(c, d)).map(i => i.id); assert.deepEqual(ids(MON), ids('2026-12-31'));
});
test('before the start date: no study, only current affairs', () => {
  const d = P.today(mk(), '2026-12-27'); assert.equal(d.free, 'before'); assert.deepEqual(d.items.map(i => i.kind), ['ca']);
});
test('ticking and unticking, including a piece of a task', () => {
  const c = mk({ subjects: [{ id: 'history', weight: 26, chapters: [ch('h0', { time: { video: 0, read: 70, notes: 15, quiz: 15 } }), ch('h1', { time: { video: 90, read: 60, notes: 15, quiz: 15 } }), ch('h2')] }] });
  const day = P.today(c, MON), part = day.items.find(i => !i.final); assert(part && part.kind === 'watch');
  const before = clone(c.st); P.tick(c.st, c, part, 5); assert(P.itemDone(c.st, c, part)); assert.equal(c.st.tp[part.id], part.piece);
  assert(P.syllabusTasks(c).find(t => t.id === part.id), 'rest of the task is still open');
  P.untick(c.st, c, part); assert.deepEqual(c.st.tp, before.tp);
  const h0 = c.subjects[0].chapters[0], rd = day.items.find(i => i.kind === 'read'); P.tick(c.st, c, rd, 5); assert(P.stepDone(c.st, h0, 'r'));
  P.untick(c.st, c, rd); assert(!P.stepDone(c.st, h0, 'r'));
  P.setChapter(c.st, h0, true); rd.done = 1; P.untick(c.st, c, rd); assert(!P.stepDone(c.st, h0, 'r') && P.stepDone(c.st, h0, 'q'));
});
test('chapter turns done when all steps are done; a DONE chapter can be unticked', () => {
  const c = mk(), h = c.subjects[1].chapters[0]; ['w', 'r', 'n', 'q'].forEach(k => P.setStep(c.st, h, k, true, 1)); assert(P.chapterDone(c.st, h));
  P.setStep(c.st, h, 'q', false); assert(!P.chapterDone(c.st, h) && P.stepDone(c.st, h, 'r'));
  const p1 = c.subjects[0].chapters[0]; assert(P.chapterDone(c.st, p1)); P.setChapter(c.st, p1, false); assert(!P.chapterDone(c.st, p1));
  assert(P.syllabusTasks(c).some(t => t.cid === 'p1')); P.setChapter(c.st, p1, true); assert(P.chapterDone(c.st, p1));
});
test('read progress survives a pace change', () => {
  const c = mk(); c.st.ch.h0 = { 'r1/2': 1 };
  assert.equal(P.chapterTasks(c.subjects[1].chapters[0], 'history', c.st, S).filter(t => t.kind === 'read').length, 1);
  c.st.ch.h0 = { 'r1/1': 1 }; const t = { id: 'h0|r1/2', cid: 'h0', kind: 'read', k: 1, n: 2, min: 55, piece: 55, final: true }; assert(P.itemDone(c.st, c, t));
  P.untick(c.st, c, t); assert(!P.itemDone(c.st, c, t)); assert(P.itemDone(c.st, c, Object.assign({}, t, { k: 2 })));
});
test('frozen list: finishing or not finishing does not move tasks twice', () => {
  const c = mk({ n: 10 }), day = P.today(c, MON), r = P.build(c, MON, { today: day.items }), got = planned(r);
  P.syllabusTasks(c).forEach(t => assert.equal(got[t.id], t.min, t.id));
  learn(day).forEach(i => P.tick(c.st, c, i, 1));
  const r2 = P.build(c, MON, { today: day.items }); assert.equal(JSON.stringify(r2.days[1]), JSON.stringify(r.days[1])); assert.equal(r2.forecast.syllabusEnd, r.forecast.syllabusEnd);
});
test('re-planning today keeps done and running tasks and fills the rest', () => {
  const c = mk({ n: 10 }), day = P.today(c, MON); P.tick(c.st, c, day.items[0], 1); const run = day.items[1];
  c.set.order = ['gma', 'history', 'polity']; const d2 = P.today(c, MON, [day.items[0], run]);
  assert.equal(d2.items[0].id, day.items[0].id); assert.equal(d2.items[1].id, run.id); assert.equal(d2.items[2].sid, 'gma');
  assert(learn(d2).filter(i => i.s === 'm').reduce((a, i) => a + i.piece, 0) <= 150); assert.equal(d2.items.filter(i => i.id === run.id).length, 1);
});
test('pull in the next task gives new work, also on a free day', () => {
  const c = mk({ n: 10 }), day = P.today(c, MON), x = P.next(c, MON, day.items);
  assert(x && !day.items.some(i => i.id === x.id && i.final)); assert(P.next(c, '2027-01-02', P.today(c, '2027-01-02').items).kind === 'watch');
  assert(P.next(c, '2026-12-27', P.today(c, '2026-12-27').items));
});
test('not today: the task comes back first thing on the next study day', () => {
  const c = mk({ n: 10 }), first = P.today(c, MON).items[0]; c.st.push[first.id] = '2026-12-29';
  assert(!P.today(c, MON).items.some(i => i.id === first.id)); assert.equal(P.build(c, MON).days[1].items[0].id, first.id);
});
test('after the syllabus: revision by weight, then full mocks, ending 3 days before the exam', () => {
  const c = mk({ n: 20 }), r = P.build(c, MON), f = r.forecast; assert(f.spare > 0 && !f.short);
  const after = r.days.filter(d => d.d > f.syllabusEnd).flatMap(d => learn(d).map(i => [d.d, i]));
  assert(after.some(x => x[1].kind === 'revn') && f.mocks >= 2); assert(after.every(x => x[0] <= '2027-06-03'));
  r.days.forEach(d => { const i = d.items.findIndex(x => x.kind === 'mock' && !x.cont); assert(i <= 0, 'mock starts the day ' + d.d); });
  assert.equal(r.days[r.days.length - 1].d, '2027-06-05');
  const got = planned(r); assert(got['rev:polity:n'] > got['rev:gma:n'] && got['rev:gma:n'] > 0);
});
test('shortage is reported, and high-priority-only shortens the plan', () => {
  const c = mk({ n: 200 }), f = P.build(c, MON).forecast; assert(f.short > 0 && !f.spare);
  c.set.highOnly = true; assert(P.build(c, MON).forecast.syllabusEnd < f.syllabusEnd);
});
test('settings: subject order, hours, study days', () => {
  assert.equal(P.today(mk({ set: { order: ['gma', 'history', 'polity'] } }), MON).items[0].sid, 'gma');
  const r = P.build(mk({ n: 10, set: { m: { start: '05:00', min: 0 }, e: { start: '20:00', min: 60 } } }), MON); assert(r.forecast.syllabusEnd > '2027-01-20'); assert.equal(P.clock(r.days[0].items[0].at), '20:00');
  assert(P.today(mk({ set: { days: [1, 2, 3, 4, 5, 6] } }), '2027-01-02').items.length > 1);
});
test('chapters outside the official syllabus are planned only when switched on', () => {
  const c = mk(); c.subjects[1].chapters[0].opt = true; assert(!P.syllabusTasks(c).some(t => t.cid === 'h0')); c.set.optional = true; assert(P.syllabusTasks(c).some(t => t.cid === 'h0'));
});
test('low priority chapters can be shortened to one-liners and quiz', () => {
  const c = mk({ set: { lite: true } }), h1 = c.subjects[1].chapters[1]; const t = P.chapterTasks(h1, 'history', c.st, c.set); assert.deepEqual(t.map(x => x.kind), ['notes', 'quiz']);
  t.forEach(x => P.tick(c.st, c, Object.assign({ piece: x.min, final: true }, x), 1)); assert(P.chapterDone(c.st, h1));
});
test('extra slot: 45 min before the evening session on the chosen number of study days', () => {
  const c = mk({ n: 20, set: { extra: { from: MON, days: 6, min: 45 } } }), r = P.build(c, MON), ev = d => learn(r.days.find(x => x.d === d)).filter(i => i.s === 'e');
  assert.equal(ev(MON)[0].at, 18 * 60 + 15); assert(ev('2027-01-04')[0].at === 18 * 60 + 15); assert(ev('2027-01-05')[0].at === 19 * 60);
});
test('everything done, and days around the exam', () => {
  const c = mk(); c.subjects.forEach(s => { s.chapters.forEach(x => P.setChapter(c.st, x, true)); c.st.x[s.id + ':test'] = 1; });
  assert(P.today(c, '2027-05-03').items[0].kind === 'revn'); assert.equal(P.today(c, '2027-06-04').items.length, 1); assert.equal(P.today(c, '2027-06-06').items.length, 0); assert.equal(P.today(c, '2027-07-01').items.length, 0);
});

test('daily recall: 10 min at the start of the evening, same day length, a few days later finish, less final revision', () => {
  const c = mk({ n: 90 }), a = P.build(c, MON), c2 = mk({ n: 90, set: { recall: true, recallFrom: MON } }), b = P.build(c2, MON), day = b.days[0], ev = day.items.filter(i => i.s === 'e'), sum = l => l.reduce((x, i) => x + i.piece, 0);
  assert.equal(ev[0].kind, 'recall'); assert.equal(P.clock(ev[0].at), '19:00'); assert.equal(ev[1].at, 19 * 60 + 10); assert(sum(ev) <= 150 && ev[ev.length - 1].at === 21 * 60 + 5);
  b.days.forEach(d => { assert.equal(d.items.filter(i => i.kind === 'recall').length, d.free ? 0 : 1, d.d); }); assert(b.forecast.syllabusEnd >= a.forecast.syllabusEnd && P.diff(a.forecast.syllabusEnd, b.forecast.syllabusEnd) <= 7, a.forecast.syllabusEnd + ' ' + b.forecast.syllabusEnd);
  const rn = r => { const g = planned(r); return Object.keys(g).filter(k => /^rev:.*:n$/.test(k)).reduce((x, k) => x + g[k], 0); }; assert(rn(b) < rn(a) && rn(b) >= rn(a) * 0.35);
  const none = P.today(c2, MON, null, true); assert(!none.items.some(i => i.kind === 'recall') && none.items.find(i => i.s === 'e').at === 19 * 60, 'nothing due: normal task');
  c2.set.recall = false; assert.equal(JSON.stringify(P.build(c2, MON)), JSON.stringify(a)); assert(P.today(mk({ n: 9, set: { recall: true, e: { start: '19:00', min: 0 } } }), MON).items[0].kind === 'recall');
});
test('light evening: 25 minutes, nothing lost or doubled, next day starts with the moved task', () => {
  const c = mk({ n: 20 }), day = P.today(c, MON); day.items.filter(i => i.s === 'm').forEach(i => P.tick(c.st, c, i, 1)); const ev = day.items.filter(i => i.s === 'e'); P.tick(c.st, c, ev[0], 1);
  const l = P.light(c, MON, day.items), open = l.filter(i => !P.itemDone(c.st, c, i)); assert.equal(open.reduce((a, i) => a + i.piece, 0), 25); assert(l.some(i => i.id === ev[0].id)); assert.deepEqual(open.map(i => i.kind), ['ca', 'cards']);
  const r = P.build(c, MON, { today: l }), got = planned({ days: r.days.slice(1) }); P.syllabusTasks(c).forEach(t => assert.equal(got[t.id], t.min - (c.st.tp[t.id] || 0), t.id)); assert.equal(r.days[1].items[0].id, ev[1].id);
});

/* auto adjust: play some study days, then ask */
function play(c, days, share, actual) { // share of each day's list is ticked; a timed task takes actual(kind) x plan
  c.base = P.baseline(c, MON); c.since = MON; c.tl = []; c.log = {}; let d = MON, t = 1, left = days;
  for (; left > 0; d = P.addDays(d, 1)) {
    const l = learn(P.today(c, d)); if (l.length) left--;
    l.slice(0, Math.round(l.length * share)).forEach(i => {
      P.tick(c.st, c, i, t++); const raw = i.piece / P.paceOf(c.set, i.sid, i.kind) / P.rateOf(c.set, i.sid, i.kind);
      (c.log[d] = c.log[d] || { raw: 0 }).raw += i.piece; if (actual) c.tl.push({ t: t++, kind: i.kind, sid: i.sid, raw, act: raw * actual(i.kind) });
    });
  }
  while (P.freeReason(c.set, d)) d = P.addDays(d, 1);
  return [d, P.today(c, d).items];
}
test('adjust, slow: explains, stretches times, gives tips with effects, changes nothing itself', () => {
  const c = mk({ n: 20 }); const [d, items] = play(c, 5, 0.6, k => k === 'read' ? 1.4 : 1); c.quiz = { open: 9, weak: ['h0'] };
  const snap = JSON.stringify([c.st, c.set]), a = P.adjust(c, d, items); assert.equal(JSON.stringify([c.st, c.set]), snap);
  assert.equal(a.status, 'slow'); assert(a.late > 0 && /behind/.test(a.lines[0]) && /1\.4x.*reading/.test(a.lines[1]), a.lines.join(' '));
  assert.equal(a.speed.basis, 'timed'); assert.equal(a.rate.k.read, 1.4); assert(a.after.syllabusEnd > a.before.syllabusEnd && a.after.spare < a.before.spare);
  assert(a.tips.length >= 3 && a.tips.length <= 5); const l = a.tips.find(t => t.id === 'lite'); assert(l && l.gain > 0); assert(a.tips.find(t => t.id === 'watch')); assert.equal(a.offers.length, 0);
});
test('adjust, applied twice, does not add up', () => {
  const c = mk({ n: 20 }), [d, items] = play(c, 5, 0.6, k => k === 'read' ? 1.4 : 1), a = P.adjust(c, d, items); c.set.rate = a.rate; c.base = P.baseline(c, d);
  const b = P.adjust(c, d, P.today(c, d).items); assert.deepEqual(b.rate, a.rate); assert.equal(b.late, 0); assert.equal(b.changed, false);
});
test('adjust, fast: shorter times and offers from the same subject, a weak chapter, mistakes', () => {
  const c = mk({ n: 20 }); const [d, items] = play(c, 5, 1, () => 0.7); c.quiz = { open: 4, weak: ['h1'] };
  const a = P.adjust(c, d, items); assert.equal(a.status, 'fast'); assert(a.after.spare > a.before.spare); assert.deepEqual(a.offers.map(o => o.id), ['next', 'weak', 'mist']);
  assert.equal(a.offers[0].item.sid, 'history'); assert(a.offers.every(o => o.item.s === 'x'));
});
test('adjust, on track', () => {
  const c = mk({ n: 20 }), [d, items] = play(c, 5, 1, () => 1.02), a = P.adjust(c, d, items); assert.equal(a.status, 'ontrack'); assert.equal(a.late, 0); assert(/on the plan/.test(a.lines[0])); assert.equal(a.after.syllabusEnd, a.before.syllabusEnd); assert(!a.tips.length && !a.offers.length);
});
test('adjust, too little data: says what is missing and keeps the times', () => {
  const c = mk({ n: 20 }), [d, items] = play(c, 1, 1, null), a = P.adjust(c, d, items); assert.equal(a.status, 'little'); assert.equal(a.speed.basis, 'none'); assert.equal(a.rate, null); assert(/needs 5 tasks/.test(a.lines.join(' ')));
});
test('adjust, no timer: uses planned and done minutes of the last 7 study days and says so', () => {
  const c = mk({ n: 40 }), [d, items] = play(c, 8, 0.6, null), a = P.adjust(c, d, items); assert.equal(a.speed.basis, 'days'); assert.equal(a.speed.days, 7); assert.equal(a.status, 'slow'); assert(/not your real speed/.test(a.lines.join(' '))); assert(a.tips.some(t => t.id === 'timer')); assert(a.speed.all <= 1.8);
});
test('adjust, exam shortage: high priority only comes first with its effect in days', () => {
  const c = mk({ n: 200 }), [d, items] = play(c, 5, 0.6, () => 1.3), a = P.adjust(c, d, items); assert(a.after.short > 0 && a.tight); assert.equal(a.tips[0].id, 'high'); assert(a.tips[0].gain > 0);
});
test('speed is held between 0.6 and 1.8', () => {
  const c = mk({ n: 20 }), [d] = play(c, 5, 0.6, () => 5); assert.equal(P.speed(c, d).all, 1.8); c.tl.forEach(r => { r.act = 1; }); assert.equal(P.speed(c, d).all, 0.6);
});
test('length in words', () => { assert.equal(P.len(315, 275), '1 day 40 min'); assert.equal(P.len(-90, 275), '1 h 30 min'); assert.equal(P.len(550, 275), '2 days'); });
test('same input gives the same plan', () => { assert.equal(JSON.stringify(P.build(mk(), MON)), JSON.stringify(P.build(mk(), MON))); });
global.window = {}; try { require(path.join(__dirname, '..', 'data.js')); } catch (e) { }
const D = global.window.GPSC_DATA;
if (D && D.v === 2) test('real syllabus data makes a full plan', () => {
  const c = { subjects: D.subjects, st: { ch: {}, x: {}, tp: {}, push: {} }, set: P.defaults() }, t0 = Date.now(), r = P.build(c, MON), f = r.forecast, got = planned(r);
  P.syllabusTasks(c).forEach(t => assert.equal(got[t.id], t.min, t.id));
  D.syl.units.forEach(u => u.lines.forEach(l => { assert(l.ch.length, l.id); l.ch.forEach(id => assert(D.subjects.some(s => s.chapters.some(c => c.id === id)), id)); }));
  console.log('    ' + D.subjects.map(s => s.id + ' ' + (f.subj[s.id] ? f.subj[s.id].from + ' to ' + f.subj[s.id].to : 'done')).join('\n    '));
  console.log('    syllabus ends ' + f.syllabusEnd + ', spare days ' + f.spare + ', short ' + f.short + ', mocks ' + f.mocks + ', ' + (Date.now() - t0) + ' ms');
});
console.log(n + ' tests passed');
