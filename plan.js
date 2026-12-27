/* Plan engine. Pure functions only: same input, same plan. No DOM, no clock.
   ctx = { subjects, st, set }  subjects from data.js, st = progress, set = settings
   For adjust(): ctx also has tl (timed tasks), log (minutes ticked per day), base (agreed plan), since (first day of use), quiz (results). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Plan = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CA_MIN = 25, RECALL_MIN = 10, MIN_PIECE = 15, READ_MAX = 75, TEST_MIN = 90, MOCK_MIN = 180, MOCK_REVIEW = 95, REST_BEFORE_EXAM = 3;
  const PACE = { fast: 0.75, normal: 1, slow: 1.3 };
  const STEP = { watch: 'w', read: 'r', notes: 'n', quiz: 'q' };
  const RATE_MIN = 0.6, RATE_MAX = 1.8, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function defaults() {
    return {
      start: '2026-12-28', exam: '2027-06-06',
      days: [1, 2, 3, 4, 5], // 0 = Sunday
      m: { start: '06:30', min: 150 }, e: { start: '19:00', min: 150 },
      holidays: [
        { d: '2027-01-14', n: 'Uttarayan' }, { d: '2027-01-15', n: 'Vasi Uttarayan' },
        { d: '2027-01-26', n: 'Republic Day' }, { d: '2027-03-22', n: 'Dhuleti' }],
      order: ['polity', 'culture', 'history', 'geography', 'economy', 'environment', 'science', 'gma', 'gujarat'],
      pace: {}, highOnly: false, optional: false,
      lite: false,  // low priority chapters: one-liners and quiz only
      recall: false, recallFrom: null, // 10 minutes of old chapters at the start of the evening
      rate: null,   // measured speed: { all, k: {read: 1.3}, s: {history: 1.1} }
      extra: null   // one extra evening slot: { from, days, min }
    };
  }

  /* ---------- dates and times ---------- */
  const pad = n => String(n).padStart(2, '0');
  const toUTC = s => { const p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); };
  const fromUTC = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const addDays = (s, n) => fromUTC(toUTC(s) + n * 864e5);
  const diff = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
  const dow = s => new Date(toUTC(s)).getUTCDay();
  const hm = s => { const p = String(s).split(':'); return (+p[0]) * 60 + (+p[1] || 0); };
  const clock = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
  const r5 = n => Math.max(5, Math.round(n / 5) * 5);
  const lastStudyDay = set => addDays(set.exam, -REST_BEFORE_EXAM);
  const plainFree = (set, d) => d < set.start || (set.holidays || []).some(h => h.d === d) || !set.days.includes(dow(d));
  function freeReason(set, d) { // '' on a study day, else why it is free
    const h = (set.holidays || []).find(x => x.d === d);
    if (h) return h.n || 'Holiday';
    if (d < set.start) return 'before';
    if (!set.days.includes(dow(d))) return dow(d) === 0 || dow(d) === 6 ? 'Weekend' : 'Day off';
    if (d > lastStudyDay(set) && d <= set.exam) return d === set.exam ? 'Exam day' : 'Rest before the exam';
    return '';
  }
  function studyDaysBetween(set, a, b) { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) if (!plainFree(set, d)) n++; return n; }

  /* ---------- progress ---------- */
  function stepsOf(ch) {
    const s = [], t = ch.time || {};
    if (t.video > 0) s.push('w');
    if (t.read > 0) s.push('r');
    if (t.notes > 0) s.push('n');
    if (t.quiz > 0) s.push('q');
    return s;
  }
  const rec = (st, id) => (st.ch && st.ch[id]) || {};
  // Reading is kept as one field per part, e.g. { 'r1/2': time }, so two devices can each add a part.
  const parts = r => Object.keys(r).map(f => /^r(\d+)\/(\d+)$/.exec(f)).filter(Boolean).map(m => [(m[1] - 1) / m[2], m[1] / m[2], m[0], +m[2]]);
  function covered(r, a, b) { // share of [a,b] that is read
    let sum = 0, end = a;
    parts(r).sort((p, q) => p[0] - q[0]).forEach(x => { const lo = Math.max(end, x[0]), hi = Math.min(b, x[1]); if (hi > lo) { sum += hi - lo; end = hi; } });
    return b > a ? sum / (b - a) : 1;
  }
  function unread(r, a, b, n) { // take [a,b] out; what was read outside it stays
    parts(r).forEach(x => {
      if (x[1] <= a + 1e-6 || x[0] >= b - 1e-6) return;
      const t = r[x[2]], fine = x[3] * n; delete r[x[2]];
      for (let i = Math.round(x[0] * fine) + 1; i <= Math.round(x[1] * fine); i++) if (i / fine <= a + 1e-6 || (i - 1) / fine >= b - 1e-6) r['r' + i + '/' + fine] = t;
    });
  }
  const readAll = (r, t) => { parts(r).forEach(x => { delete r[x[2]]; }); if (t) r['r1/1'] = t; };
  const rawStep = (r, k) => k === 'r' ? covered(r, 0, 1) > 0.98 : !!r[k];
  function chapterDone(st, ch) {
    const r = rec(st, ch.id);
    if (r.d === 1 || (ch.done && r.d !== 0)) return true;
    const s = stepsOf(ch);
    return s.length > 0 && s.every(k => rawStep(r, k));
  }
  const stepDone = (st, ch, k) => chapterDone(st, ch) || rawStep(rec(st, ch.id), k);

  // All setters change st in place; the app keeps an undo copy.
  function own(st, id) { st.ch = st.ch || {}; return (st.ch[id] = Object.assign({}, st.ch[id])); }
  function setStep(st, ch, k, on, ts, set) {
    const wasDone = chapterDone(st, ch), r = own(st, ch.id);
    if (on) {
      if (k === 'r') readAll(r, ts || 1); else r[k] = ts || 1;
      if (isLite(set, ch) && r.n && r.q) r.d = 1; // short version of a low priority chapter is complete
      return;
    }
    if (wasDone) { stepsOf(ch).forEach(s => { if (s === 'r') readAll(r, 1); else r[s] = r[s] || 1; }); r.d = 0; }
    if (k === 'r') readAll(r, 0); else delete r[k];
  }
  function setChapter(st, ch, on) {
    const r = own(st, ch.id);
    if (on) r.d = 1; else { r.d = 0; readAll(r, 0); delete r.w; delete r.n; delete r.q; }
  }

  /* ---------- tasks ---------- */
  const isLite = (set, ch) => !!(set && set.lite && ch.pr === 'low');
  const paceOf = (set, sid, kind) => kind === 'watch' ? 1 : PACE[(set.pace || {})[sid]] || 1; // a video's running time does not depend on pace
  function rateOf(set, sid, kind) {
    const r = set.rate; if (!r || !STEP[kind]) return 1;
    return clamp(((r.k || {})[kind] || r.all || 1) * ((r.s || {})[sid] || 1), RATE_MIN, RATE_MAX);
  }
  function chapterTasks(ch, sid, st, set) {
    if (chapterDone(st, ch)) return [];
    const t = ch.time, r = rec(st, ch.id), out = [], lite = isLite(set, ch);
    const f = kind => paceOf(set, sid, kind) * rateOf(set, sid, kind);
    const add = (k, kind, min, more) => out.push(Object.assign({ id: ch.id + '|' + k, kind, sid, cid: ch.id, min }, more));
    stepsOf(ch).forEach(s => {
      if (s === 'w' && !r.w && !lite) add('w', 'watch', r5(t.video * f('watch')));
      if (s === 'r' && !lite) {
        const total = r5(t.read * f('read')), n = Math.ceil(total / READ_MAX), pages = (ch.read || []).reduce((a, x) => a + (+x.pages || 0), 0);
        let used = 0;
        for (let k = 1; k <= n; k++) {
          const min = k === n ? total - used : r5(total / n); used += min;
          const a = (k - 1) / n, b = k / n;
          if (covered(r, a, b) > 0.9) continue;
          const p1 = Math.floor(a * pages) + 1;
          add('r' + k + '/' + n, 'read', min, { k, n, pg: pages ? [p1, Math.max(p1, Math.floor(b * pages))] : null });
        }
      }
      if (s === 'n' && !r.n) add('n', 'notes', r5(t.notes * f('notes')));
      if (s === 'q' && !r.q) add('q', 'quiz', r5(t.quiz * f('quiz')));
    });
    return out;
  }
  function orderOf(ctx) {
    const ids = ctx.subjects.map(s => s.id), o = (ctx.set.order || []).filter((x, i, a) => ids.includes(x) && a.indexOf(x) === i);
    return o.concat(ids.filter(x => !o.includes(x)));
  }
  const inPlan = (set, st, ch) => chapterDone(st, ch) || ((!ch.opt || !!set.optional) && (!set.highOnly || ch.pr === 'high')); // ch.opt = not in the official syllabus
  function syllabusTasks(ctx) {
    const by = {}, out = [], x = ctx.st.x || {}; ctx.subjects.forEach(s => { by[s.id] = s; });
    orderOf(ctx).forEach(sid => {
      let hadWork = false;
      by[sid].chapters.forEach(ch => {
        if (!inPlan(ctx.set, ctx.st, ch)) return;
        if (!ch.done || rec(ctx.st, ch.id).d === 0) hadWork = true;
        out.push.apply(out, chapterTasks(ch, sid, ctx.st, ctx.set));
      });
      if (hadWork && !x[sid + ':test']) out.push({ id: sid + ':test', kind: 'subtest', sid, min: TEST_MIN });
    });
    return out;
  }
  const remOf = (st, t) => Math.max(5, t.min - ((st.tp || {})[t.id] || 0));
  const minutesLeft = ctx => syllabusTasks(ctx).reduce((a, t) => a + remOf(ctx.st, t), 0);
  function finalTasks(ctx, freeMin, recalled) { // after the syllabus: revision by weight, then mock day / revision day in turn
    const x = ctx.st.x || {}, by = {}, rev = [], out = [];
    ctx.subjects.forEach(s => { by[s.id] = s; });
    orderOf(ctx).forEach(sid => {
      const w = by[sid].weight || 10;
      if (!x['rev:' + sid + ':n']) rev.push({ id: 'rev:' + sid + ':n', kind: 'revn', sid, base: w * 5.5 });
      if (!x['rev:' + sid + ':q']) rev.push({ id: 'rev:' + sid + ':q', kind: 'revq', sid, base: w * 3.5 });
    });
    const need = rev.reduce((a, t) => a + t.base, 0), room = freeMin - 2 * (MOCK_MIN + MOCK_REVIEW);
    const f = need ? clamp(room / need, 0.3, 1) : 1;
    const lines = rev.filter(t => t.kind === 'revn').reduce((a, t) => a + t.base * f, 0), less = lines ? 1 - Math.min(0.6, (recalled || 0) / lines) : 1;
    rev.forEach(t => out.push({ id: t.id, kind: t.kind, sid: t.sid, min: Math.max(MIN_PIECE, r5(t.base * f * (t.kind === 'revn' ? less : 1))) }));
    for (let k = 1, n = 0; n < 40; k++) {
      if (!x['mock:' + k]) { out.push({ id: 'mock:' + k, kind: 'mock', no: k, min: MOCK_MIN, fresh: true }); n++; }
      if (!x['mockrev:' + k]) out.push({ id: 'mockrev:' + k, kind: 'mockrev', no: k, min: MOCK_REVIEW });
      if (!x['weak:' + k]) out.push({ id: 'weak:' + k, kind: 'weak', no: k, min: 150 });
      if (!x['mix:' + k]) out.push({ id: 'mix:' + k, kind: 'mix', no: k, min: 60 });
      if (!x['mist:' + k]) out.push({ id: 'mist:' + k, kind: 'mist', no: k, min: 65 });
    }
    return out;
  }

  /* ---------- timetable ---------- */
  function extraOn(set, d) { // the extra slot runs on the next N study days
    const x = set.extra; if (!x || !x.days || d < x.from || plainFree(set, d)) return 0;
    return studyDaysBetween(set, x.from, d) <= x.days ? x.min : 0;
  }
  function sessions(set, d, noRecall) { // learning time; current affairs has its own slot at the end of the day
    const m = { k: 'm', at: hm(set.m.start), min: +set.m.min || 0 }, e = { k: 'e', at: hm(set.e.start), min: +set.e.min || 0 };
    const last = e.min >= CA_MIN ? e : m, ex = d ? extraOn(set, d) : 0;
    const ca = { s: last.k, at: last.at + Math.max(0, last.min - CA_MIN) };
    last.min = Math.max(0, last.min - CA_MIN);
    if (ex) { if (last === e) { e.at -= ex; e.min += ex; } else { m.min += ex; ca.at += ex; } }
    let recall = null;
    if (set.recall && !noRecall && (!d || !set.recallFrom || d >= set.recallFrom)) {
      const h = e.min >= RECALL_MIN + MIN_PIECE ? e : m; if (h.min >= RECALL_MIN + MIN_PIECE) { recall = { s: h.k, at: h.at }; h.at += RECALL_MIN; h.min -= RECALL_MIN; }
    }
    return { list: [m, e].filter(s => s.min >= MIN_PIECE), ca, recall };
  }
  const learnPerDay = (set, d) => sessions(set, d).list.reduce((a, s) => a + s.min, 0);
  function caItem(d, set, free) { const c = sessions(set, d).ca; return { id: 'ca:' + d, kind: 'ca', d, min: CA_MIN, piece: CA_MIN, final: true, s: free ? 'f' : c.s, at: free ? null : c.at }; }
  const recallItem = (d, slot) => ({ id: 'rc:' + d, kind: 'recall', d, min: RECALL_MIN, piece: RECALL_MIN, final: true, s: slot.s, at: slot.at });
  const SIDE = { ca: 1, recall: 1, cards: 1 }; // daily habits: not part of the syllabus minutes
  const WHOLE = { notes: 1, quiz: 1, revq: 1 }; // not cut across two sessions
  const FINAL_ID = /^(rev|mock|mockrev|weak|mix|mist|fill|xq|xm|rc|lc):/;

  /* Build the plan day by day from `from`.
     opt.today = frozen list of `from`: it stays as it is, the rest starts the day after.
     opt.keep  = items of `from` to keep (done or running); the rest of that day is planned again around them. */
  function build(ctx, from, opt) {
    opt = opt || {};
    const set = ctx.set, st = ctx.st, push = st.push || {}, lastDay = lastStudyDay(set), cap = learnPerDay(set);
    let queue = syllabusTasks(ctx).map(t => ({ t, rem: remOf(st, t) }));
    const days = [], subj = {}, fixed = opt.today || opt.keep || [];
    let phase = 1, syllabusEnd = null, d = from;
    const touch = (sid, day, min) => { if (!sid) return; const s = subj[sid] || (subj[sid] = { id: sid, from: day, to: day, min: 0 }); s.to = day; s.min += min; };
    const usedUp = {}; // open fixed items: their minutes are already given
    fixed.forEach(it => {
      if (!FINAL_ID.test(it.id)) touch(it.sid, from, 0);
      if (itemDone(st, ctx, it)) return;
      usedUp[it.id] = (usedUp[it.id] || 0) + (it.final ? 1e9 : it.piece);
      const i = queue.findIndex(q => q.t.id === it.id); if (i < 0) return;
      if (it.final) queue.splice(i, 1); else queue[i].rem = Math.max(5, queue[i].rem - it.piece);
      touch(it.sid, from, it.piece);
    });
    if (!queue.length) syllabusEnd = fixed.some(it => !FINAL_ID.test(it.id) && !SIDE[it.kind]) ? from : addDays(from, -1);
    if (opt.today) { days.push({ d: from, free: freeReason(set, from), items: opt.today.slice() }); d = addDays(from, 1); }
    const startFinal = (day, left) => {
      phase = 2;
      const min = Math.max(0, studyDaysBetween(set, addDays(day, 1), lastDay)) * cap + left;
      const past = (ctx.recallMin || 0) + (set.recall ? RECALL_MIN * studyDaysBetween(set, from, day) : 0); // recall already covers part of the last revision
      queue = finalTasks(ctx, min, past).filter(t => !(usedUp[t.id] >= 1e9)).map(t => ({ t, rem: Math.max(5, remOf(st, t) - (usedUp[t.id] || 0)) }));
    };
    for (let guard = 0; guard < 900; guard++, d = addDays(d, 1)) {
      if (d >= set.exam && !(phase === 1 && queue.length)) break;
      if (phase === 1 && !queue.length) startFinal(d, cap);
      // after the last study day only an unfinished syllabus goes on (it is shown as a shortage)
      const free = plainFree(set, d) ? freeReason(set, d) : (d > lastDay && phase === 2 ? freeReason(set, d) || 'Rest' : '');
      const keep = opt.keep && d === from ? opt.keep : [], plan = free ? { list: [], recall: null } : sessions(set, d, d === from && opt.noRecall), ses = plan.list;
      const day = { d, free, items: keep.filter(i => !SIDE[i.kind] && (i.s === 'x' || i.s === 'f' || free)) };
      const again = it => { const old = keep.find(i => i.id === it.id); if (old && old.done) { it.done = old.done; if (old.dt) it.dt = old.dt; if (old.tl) it.tl = old.tl; } return it; };
      let dayUsed = 0;
      for (const s of ses) {
        let left = s.min, at = s.at, guard2 = 0;
        if (plan.recall && plan.recall.s === s.k) day.items.push(again(recallItem(d, plan.recall)));
        keep.filter(i => i.s === s.k && !SIDE[i.kind]).forEach(i => { day.items.push(Object.assign({}, i, { at })); left -= i.piece; at += i.piece; dayUsed += i.piece; });
        const put = (t, p, final, i, q) => {
          day.items.push(Object.assign({}, t, { piece: p, final, cont: q ? q.rem < t.min : false, s: s.k, at }));
          if (q && final) queue.splice(i, 1);
          if (phase === 1) touch(t.sid, d, p);
          left -= p; at += p; dayUsed += p;
        };
        while (left >= 5 && guard2++ < 60) {
          if (!queue.length && phase === 1) { if (!syllabusEnd) syllabusEnd = d; if (d <= lastDay) startFinal(d, left); else break; }
          const i = queue.findIndex(q => !(push[q.t.id] > d)); if (i < 0) break;
          const q = queue[i]; let p;
          if (q.t.fresh && dayUsed > 0) { // a mock starts in the morning; what is left of today goes to weak chapters
            if (left >= MIN_PIECE) put({ id: 'fill:' + d + s.k, kind: 'weak', min: left }, left, true);
            break;
          }
          if (q.rem <= left) p = q.rem;
          else if (left >= MIN_PIECE && (!WHOLE[q.t.kind] || left === s.min)) {
            p = Math.floor(left / 5) * 5; if (q.rem - p < MIN_PIECE) p = q.rem - MIN_PIECE;
            if (p < MIN_PIECE) break;
          } else break;
          const final = p === q.rem; put(q.t, p, final, i, q);
          if (!final) { q.rem -= p; break; }
        }
      }
      if (phase === 1 && !queue.length && !syllabusEnd) syllabusEnd = d;
      if (d < set.exam) day.items.push(again(caItem(d, set, !!free)));
      days.push(day);
    }
    const f = { subj, syllabusEnd, lastDay, spare: 0, short: 0 };
    if (syllabusEnd) {
      const base = syllabusEnd >= from ? syllabusEnd : addDays(from, -1);
      if (syllabusEnd <= lastDay) f.spare = studyDaysBetween(set, addDays(base, 1), lastDay);
      else f.short = studyDaysBetween(set, addDays(lastDay > from ? lastDay : addDays(from, -1), 1), syllabusEnd);
    } else f.short = 999;
    f.mocks = days.reduce((a, x) => a + x.items.filter(i => i.kind === 'mock' && !i.cont).length, 0);
    return { days, forecast: f };
  }

  function today(ctx, d, keep, noRecall) {
    const x = build(ctx, d, { keep, noRecall }).days[0];
    return x && x.d === d ? x : { d, free: freeReason(ctx.set, d) || 'Rest', items: d < ctx.set.exam ? [caItem(d, ctx.set, true)] : [] };
  }
  function next(ctx, d, items) { // the task to pull in when today's list is finished early
    const c = Object.assign({}, ctx, { set: Object.assign({}, ctx.set, { start: ctx.set.start > d ? d : ctx.set.start }) });
    for (const day of build(c, d, { today: items }).days.slice(1)) {
      const it = day.items.find(i => !SIDE[i.kind] && !((ctx.st.push || {})[i.id] > d));
      if (it) return Object.assign({}, it, { s: 'x', at: null });
    }
    return null;
  }

  /* Light evening: 15 min of news headlines and 10 min of cards. Open evening tasks leave the list; the plan picks them up on the next study day. */
  function light(ctx, d, items) {
    const at = hm(ctx.set.e.start), isOpen = i => !itemDone(ctx.st, ctx, i), out = items.filter(i => i.s !== 'e' || !isOpen(i));
    const cards = items.find(i => i.kind === 'recall' && i.s === 'e' && isOpen(i)), ca = items.find(i => i.kind === 'ca' && isOpen(i)); let t = at;
    const give = i => { out.push(i); t += i.piece; };
    if (ca) { const k = out.indexOf(ca); if (k >= 0) out.splice(k, 1); give(Object.assign({}, ca, { min: 15, piece: 15, at: t, light: 1 })); }
    if (cards) give(Object.assign({}, cards, { at: t })); else if (!items.some(i => i.kind === 'recall')) give({ id: 'lc:' + d, kind: 'cards', d, min: 10, piece: 10, final: true, s: 'e', at: t });
    return out;
  }

  /* ---------- ticking ---------- */
  function findCh(ctx, cid) { for (const s of ctx.subjects) { const c = s.chapters.find(c => c.id === cid); if (c) return c; } return null; }
  function taskDone(st, ctx, it) {
    if (it.cid) {
      const ch = findCh(ctx, it.cid); if (!ch || chapterDone(st, ch)) return true;
      const r = rec(st, it.cid);
      return it.kind === 'read' ? covered(r, (it.k - 1) / it.n, it.k / it.n) > 0.9 : !!r[STEP[it.kind]];
    }
    return !!(st.x || {})[it.id];
  }
  function itemDone(st, ctx, it) { return !!it.done || taskDone(st, ctx, it); }
  function tick(st, ctx, it, ts) {
    st.tp = Object.assign({}, st.tp); st.x = Object.assign({}, st.x); it.done = ts || 1;
    if (!it.final) { st.tp[it.id] = (st.tp[it.id] || 0) + it.piece; return; }
    delete st.tp[it.id];
    if (!it.cid) { st.x[it.id] = ts || 1; return; }
    const ch = findCh(ctx, it.cid); if (!ch) return;
    if (it.kind === 'read') own(st, it.cid)['r' + it.k + '/' + it.n] = ts || 1;
    else setStep(st, ch, STEP[it.kind], true, ts, ctx.set);
  }
  function untick(st, ctx, it) {
    st.tp = Object.assign({}, st.tp); st.x = Object.assign({}, st.x); delete it.done;
    if (taskDone(st, ctx, it)) clearTask(st, ctx, it);
    if (it.final) { if (it.min > it.piece) st.tp[it.id] = it.min - it.piece; return; }
    st.tp[it.id] = Math.max(0, (st.tp[it.id] || 0) - it.piece); if (!st.tp[it.id]) delete st.tp[it.id];
  }
  function clearTask(st, ctx, it) {
    if (!it.cid) { delete st.x[it.id]; return; }
    const ch = findCh(ctx, it.cid); if (!ch) return;
    if (it.kind !== 'read') { setStep(st, ch, STEP[it.kind], false); return; }
    if (chapterDone(st, ch)) { setStep(st, ch, 'r', false); st.ch[it.cid]['r1/1'] = 1; }
    unread(own(st, it.cid), (it.k - 1) / it.n, it.k / it.n, it.n);
  }

  /* ---------- auto adjust ---------- */
  function baseline(ctx, d) { // the agreed plan: learning minutes left at the start of each day
    const r = build(ctx, d), rem = {}; let left = minutesLeft(ctx);
    for (const day of r.days) {
      rem[day.d] = left;
      if (r.forecast.syllabusEnd && day.d > r.forecast.syllabusEnd) break;
      left -= day.items.filter(i => !SIDE[i.kind] && !FINAL_ID.test(i.id)).reduce((a, i) => a + i.piece, 0);
    }
    return { at: d, end: r.forecast.syllabusEnd, rem };
  }
  function drift(ctx, d) { // minutes behind (+) or ahead (-) of the agreed plan; 0 while today is still running to plan
    const b = ctx.base; if (!b || !b.rem || d < b.at) return 0;
    const at = day => { let x = day; for (let i = 0; i < 40; i++, x = addDays(x, 1)) if (b.rem[x] != null) return Math.max(0, b.rem[x]); return 0; };
    const now = minutesLeft(ctx), a = at(d), z = at(addDays(d, 1));
    return now > a ? now - a : now < z ? now - z : 0;
  }
  function speed(ctx, d) {
    const tl = (ctx.tl || []).filter(r => r.act > 0 && r.raw > 0 && STEP[r.kind]).sort((p, q) => q.t - p.t).slice(0, 15);
    const sum = (l, f) => l.reduce((a, r) => a + f(r), 0), plan = r => r.raw * paceOf(ctx.set, r.sid, r.kind);
    const round = v => Math.round(clamp(v, RATE_MIN, RATE_MAX) * 20) / 20, ratio = l => sum(l, r => r.act) / sum(l, plan);
    if (tl.length >= 5) {
      const all = ratio(tl), k = {}, s = {};
      Object.keys(STEP).forEach(x => { const l = tl.filter(r => r.kind === x); if (l.length >= 3) k[x] = round(ratio(l)); });
      [...new Set(tl.map(r => r.sid))].forEach(x => {
        const l = tl.filter(r => r.sid === x); if (l.length < 5) return;
        const v = round(sum(l, r => r.act) / sum(l, r => plan(r) * (k[r.kind] || clamp(all, RATE_MIN, RATE_MAX))));
        if (Math.abs(v - 1) > 0.06) s[x] = v; // only what the task type does not explain already
      });
      return { basis: 'timed', n: tl.length, all: round(all), k, s };
    }
    const days = []; for (let x = addDays(d, -1); x >= (ctx.since || d) && days.length < 7; x = addDays(x, -1)) if (!freeReason(ctx.set, x)) days.push(x);
    if (days.length >= 3) {
      const planned = sum(days, x => learnPerDay(ctx.set, x) - ((ctx.light || {})[x] ? (sessions(ctx.set, x).list.find(s => s.k === 'e') || { min: 0 }).min : 0)), done = sum(days, x => ((ctx.log || {})[x] || {}).raw || 0);
      return { basis: 'days', n: tl.length, days: days.length, planned, done, all: round(planned / Math.max(done, 1)), k: {}, s: {} };
    }
    return { basis: 'none', n: tl.length, days: days.length, all: 1, k: {}, s: {} };
  }
  const len = (min, day) => { // 315 -> "1 day 40 min" with a 275 minute study day
    min = Math.round(Math.abs(min) / 5) * 5; const n = Math.floor(min / day), m = min % day, h = Math.floor(m / 60), r = m % 60;
    return [n ? n + (n > 1 ? ' days' : ' day') : '', h ? h + ' h' : '', r || !(n || h) ? r + ' min' : ''].filter(Boolean).join(' ');
  };
  const KIND_WORD = { watch: 'videos', read: 'reading', notes: 'one-liners', quiz: 'quizzes' };

  /* Look at speed, compare the plan before and after, and pick tips. Changes nothing.
     items = today's list, active = id of the running task. */
  function adjust(ctx, d, items, active) {
    const sp = speed(ctx, d), late = drift(ctx, d), day = Math.max(30, learnPerDay(ctx.set)), old = ctx.set.rate || null;
    const before = build(ctx, d, { today: items }).forecast;
    let rate = old;
    if (sp.basis !== 'none') {
      const same = old && old.all === sp.all && JSON.stringify([old.k, old.s]) === JSON.stringify([sp.k, sp.s]);
      const flat = !old && Math.abs(sp.all - 1) < 0.1 && !Object.values(sp.k).concat(Object.values(sp.s)).some(v => Math.abs(v - 1) >= 0.1);
      if (!same && !flat) rate = { all: sp.all, k: sp.k, s: sp.s, basis: sp.basis, at: d };
    }
    const c2 = Object.assign({}, ctx, { set: Object.assign({}, ctx.set, { rate }) });
    const keep = items.filter(i => itemDone(ctx.st, ctx, i) || i.id === active || i.s === 'x');
    const after = build(c2, d, { keep }).forecast;
    const half = day / 2, slow = sp.basis !== 'none' && sp.all >= 1.1, quick = sp.basis !== 'none' && sp.all <= 0.9;
    let status = 'ontrack';
    if (sp.basis === 'none' && Math.abs(late) < half) status = 'little';
    else if (late >= half || (slow && late > -half)) status = 'slow';
    else if (late <= -half || quick) status = 'fast';
    const lines = [late >= 5 ? 'You are ' + len(late, day) + ' behind the plan.' : late <= -5 ? 'You are ' + len(late, day) + ' ahead of the plan.' : 'You are on the plan.'];
    if (sp.basis === 'timed') {
      const odd = Object.keys(sp.k).filter(k => Math.abs(sp.k[k] - 1) >= 0.1).sort((a, b) => Math.abs(sp.k[b] - 1) - Math.abs(sp.k[a] - 1));
      lines.push(odd.length ? 'You take about ' + sp.k[odd[0]] + 'x the planned time on ' + KIND_WORD[odd[0]] + '.' : Math.abs(sp.all - 1) >= 0.1 ? 'You take about ' + sp.all + 'x the planned time.' : 'Your task times match the plan.');
      lines.push('Measured from your last ' + sp.n + ' timed tasks.');
    } else if (sp.basis === 'days') {
      lines.push('In the last ' + sp.days + ' study days you finished ' + Math.round(sp.done * 100 / sp.planned) + '% of the study time.');
      lines.push('You have ' + sp.n + ' of the 5 timed tasks needed, so this uses planned and done minutes, not your real speed.');
    } else lines.push('Your speed is not known yet. It needs 5 tasks done with the timer, or 3 study days. You have ' + sp.n + ' timed ' + (sp.n === 1 ? 'task' : 'tasks') + '.');
    const tight = after.short > 0 || after.spare < 8;
    return {
      status, late, speed: sp, rate, before, after, lines, tight, changed: rate !== old || Math.abs(late) >= 5,
      tips: status === 'slow' || tight ? tips(c2, d, keep, sp, late, after, day) : [],
      offers: status === 'fast' ? offers(ctx, d, items) : []
    };
  }
  function tips(ctx, d, keep, sp, late, after, day) {
    const out = [], q = ctx.quiz || {}, tasks = syllabusTasks(ctx), first = tasks.find(t => t.cid), cid = first && first.cid;
    const gain = change => { const f = build(Object.assign({}, ctx, { set: Object.assign({}, ctx.set, change) }), d, { keep }).forecast; return Math.max(0, after.short - f.short + f.spare - after.spare); };
    const add = (id, text, label, more) => out.push(Object.assign({ id, text, label }, more));
    const dd = n => n + (n === 1 ? ' study day' : ' study days'), read = sp.k.read || (sp.basis === 'timed' ? sp.all : 0);
    if (after.short > 0 && !ctx.set.highOnly) { const g = gain({ highOnly: true }); if (g) add('high', 'The syllabus does not fit before the exam. High priority chapters only saves ' + dd(g) + '.', 'Study high priority only', { act: 'set', set: { highOnly: true }, gain: g }); }
    if (read >= 1.15 && cid) add('watch', 'Reading takes you ' + read + 'x the planned time. Watch the video first, then read only the parts named under "What to read".', 'Open the video', { act: 'open', cid, tab: 'w' });
    const low = [...new Set(tasks.filter(t => t.cid).map(t => t.cid))].map(id => findCh(ctx, id)).filter(c => c.pr === 'low');
    if (low.length && !ctx.set.lite) { const g = gain({ lite: true }), one = low.length === 1; if (g) add('lite', low.length + ' low priority ' + (one ? 'chapter is' : 'chapters are') + ' left. Do only the one-liners and the quiz for ' + (one ? 'it' : 'them') + ' and save ' + dd(g) + '.', 'Shorten low priority chapters', { act: 'set', set: { lite: true }, gain: g }); }
    if (!ctx.set.extra && (late >= 45 || after.short > 0)) { const n = clamp(Math.ceil(Math.max(late, after.short > 0 ? day : 0) / 45), 2, 15); add('extra', 'One extra 45 minute slot before the evening session for ' + n + ' study days gives you ' + len(n * 45, day) + ' more.', 'Add the extra slot', { act: 'extra', min: 45, days: n }); }
    if (cid && tasks.some(t => t.cid === cid && t.kind === 'notes') && (read >= 1.1 || late >= day / 2)) add('notes', 'Start the next chapter with its one-liners. You then know what to look for and can skip what you know.', 'Open the one-liners', { act: 'open', cid, tab: 'n' });
    if (sp.k.watch >= 1.15 && cid) add('fastvid', 'Videos take you ' + sp.k.watch + 'x their length. Play them at 1.25x speed and do not write notes: the one-liners are already here.', 'Open the video', { act: 'open', cid, tab: 'w' });
    if (q.open >= 5) add('mist', 'You have ' + q.open + ' saved mistakes. Practise only those instead of a full quiz.', 'Practise mistakes', { act: 'mistakes' });
    if (cid) add('ai', 'Let AI shorten the next chapter: a one page summary, or an explanation you can read in 5 minutes.', 'Use AI for this chapter', { act: 'ai', cid });
    if (sp.basis !== 'timed') { out.length = Math.min(out.length, 4); add('timer', 'Use "Start now" for your tasks. After 5 timed tasks this button can fit the plan to your real speed.', '', {}); }
    return out.slice(0, 5);
  }
  function offers(ctx, d, items) {
    const out = [], q = ctx.quiz || {}, nx = next(ctx, d, items), has = id => items.some(i => i.id === id);
    if (nx) out.push({ id: 'next', item: nx });
    const w = (q.weak || []).find(c => !has('xq:' + c + ':' + d));
    if (w) out.push({ id: 'weak', item: { id: 'xq:' + w + ':' + d, kind: 'xquiz', wcid: w, min: 15, piece: 15, final: true, s: 'x', at: null } });
    if (q.open >= 3 && !has('xm:' + d)) out.push({ id: 'mist', item: { id: 'xm:' + d, kind: 'mist', min: 20, piece: 20, final: true, s: 'x', at: null } });
    return out;
  }

  return { defaults, addDays, diff, dow, hm, clock, freeReason, lastStudyDay, stepsOf, stepDone, chapterDone, setStep, setChapter, chapterTasks, syllabusTasks, orderOf, inPlan, isLite, paceOf, rateOf, sessions, learnPerDay, extraOn, studyDaysBetween, build, today, next, light, tick, untick, taskDone, itemDone, covered, findCh, baseline, drift, speed, adjust, len, FINAL_ID, SIDE, STEP, CA_MIN, PACE };
});
