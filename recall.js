/* Daily recall: which cards of finished chapters are due today. Pure functions.
   S.card['c:<chapter>'] = { i: next step 0-3, due }   S.card['k:<card>'] = { cid, last, n: times shown, lap, due } */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Recall = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const GAPS = [3, 10, 30, 60], LAPS = [1, 3, 10], MAX = 15, MAX_QUIZ = 5, PER_CHAPTER = 3;
  const add = (d, n) => { const p = d.split('-'); const x = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 864e5); return x.toISOString().slice(0, 10); };

  /* chapters = [{ cid, fin }]  fin = day finished, or null for chapters that were done before the plan */
  function dueChapters(card, chapters, today) {
    const list = [], old = [];
    chapters.forEach(c => {
      const r = card['c:' + c.cid];
      if (r) { if (r.due && r.due <= today) list.push({ cid: c.cid, due: r.due }); }
      else if (c.fin) { const due = add(c.fin, GAPS[0]); if (due <= today) list.push({ cid: c.cid, due }); }
      else old.push(c.cid);
    });
    list.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
    const met = Object.keys(card).some(k => k.startsWith('c:') && card[k].in === today);
    return { list: list.map(x => x.cid), old: met ? null : old[0] || null }; // one old chapter comes in per day
  }
  const dueCards = (card, today) => Object.keys(card).filter(k => k.startsWith('k:') && card[k].due && card[k].due <= today && card[k].last !== today).sort((a, b) => card[a].due < card[b].due ? -1 : 1);
  function any(card, chapters, today) { const d = dueChapters(card, chapters, today); return !!(d.list.length || d.old || dueCards(card, today).length); }

  /* content(cid) = { quiz: [{id, q}] open mistakes, star: [{id, text}], lines: [{id, text}] } ; find(k) -> card or null */
  function pick(card, chapters, today, content, find) {
    const out = [], have = new Set(), done = Object.keys(card).filter(k => k.startsWith('k:') && card[k].last === today).length; let quiz = 0;
    const room = Math.max(0, MAX - done);
    const push = c => { if (out.length >= room || have.has(c.id) || (c.q && quiz >= MAX_QUIZ) || (card['k:' + c.id] || {}).last === today) return false; have.add(c.id); if (c.q) quiz++; out.push(c); return true; };
    const d = dueChapters(card, chapters, today), ok = new Set(chapters.map(c => c.cid));
    dueCards(card, today).forEach(k => { const c = ok.has(card[k].cid) && find(k.slice(2), card[k].cid); if (c) push(Object.assign({}, c, { back: 1 })); });
    d.list.concat(d.old ? [d.old] : []).forEach(cid => {
      const x = content(cid); if (!x) return; let n = 0;
      const fresh = x.lines.slice().sort((a, b) => ((card['k:' + a.id] || {}).n || 0) - ((card['k:' + b.id] || {}).n || 0));
      x.quiz.concat(x.star, fresh).forEach(c => { if (n < PER_CHAPTER && push(Object.assign({ cid }, c))) n++; });
    });
    return out;
  }
  function answer(card, c, knew, today, old) { // changes card in place
    const k = 'k:' + c.id, r = Object.assign({ cid: c.cid, n: 0 }, card[k]); r.last = today; r.n++; r.ok = knew ? 1 : 0;
    if (!knew) { r.lap = 0; r.due = add(today, LAPS[0]); }
    else if (r.lap != null && r.due) { r.lap++; if (r.lap < LAPS.length) r.due = add(today, LAPS[r.lap]); else { r.lap = null; r.due = null; } }
    card[k] = r;
    if (c.back) return;
    const ck = 'c:' + c.cid, h = card[ck]; if (h && h.last === today) return; // one step per day and chapter
    const i = (h ? h.i : 0) + 1; card[ck] = { i, last: today, due: i < GAPS.length ? add(today, GAPS[i] - GAPS[i - 1]) : null, in: h ? h.in : old ? today : undefined };
  }
  return { any, pick, answer, dueChapters, MAX, GAPS };
});
