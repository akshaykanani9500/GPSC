/* Scores and result analysis. Pure functions. Answers: 0-3 = option A-D, 4 = E (not attempted), -1 = left blank */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Results = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NEG = 0.3, r2 = n => Math.round(n * 100) / 100, pct = (a, b) => b ? Math.round(a * 100 / b) : 0;

  function score(qs, ans, blankCosts) { // blankCosts: the 200 question mock, where a blank also loses 0.3
    let c = 0, w = 0, s = 0, blank = 0, out = 0;
    qs.forEach((q, i) => { const a = ans[i]; if (q.x) { out++; return; } if (a === q.a) c++; else if (a >= 0 && a < 4) w++; else { s++; if (a !== 4) blank++; } });
    const n = qs.length - out, raw = c - NEG * (w + (blankCosts ? blank : 0));
    return { n: qs.length, c, w, s, blank, x: out, net: r2(out && n ? raw * qs.length / n : raw) }; // cancelled questions: their marks are spread over the rest
  }
  function qType(q) {
    const t = String(q.q || ''), o = (q.o || []).join(' ');
    if (/assertion|\breason\s*(\(|:)/i.test(t)) return 'Assertion and reason';
    if (/match|list[- ]?(i|1)\b|column|pairs?\b/i.test(t) && /(\d|[ivx]+)\s*[-–—:=]\s*|[a-d]\s*[-–—]\s*\d/i.test(t + ' ' + o)) return 'Match the pairs';
    if (/chronolog|correct (order|sequence)|arrange/i.test(t)) return 'Order in time';
    if (/statements?|(which|how many) of (the )?(above|following).*(correct|true|incorrect)/i.test(t) && /(^|\n|\s)\(?[1-3][.)]/.test(t)) return 'Statements';
    if (/(\d.*(%|₹|km|cm|days|years old|ratio))|next (number|term)|series/i.test(t) && /^\s*[₹\d.,:/ %-]+/.test((q.o || [''])[0])) return 'Calculation';
    return 'Direct fact';
  }
  function analyse(list, sidOf) { // list = attempts; sidOf(chapterId) -> subject id
    const atts = list.filter(a => a && a.n).sort((x, y) => x.t - y.t), full = atts.filter(a => a.qs && a.qs.length);
    const sub = {}, ch = {}, type = {}, slow = []; let q = 0, c = 0, w = 0, blankLoss = 0;
    const add = (m, k, ok, bad) => { const r = m[k] || (m[k] = { k, n: 0, c: 0, w: 0 }); r.n++; if (ok) r.c++; if (bad) r.w++; };
    atts.forEach(a => { q += a.n; c += a.c; w += a.w; if (a.kind === 'mock' && a.strict !== 0) blankLoss += a.blank || 0; });
    full.forEach(a => a.qs.forEach((x, i) => {
      if (x.x) return;
      const v = a.ans[i], ok = v === x.a, bad = !ok && v >= 0 && v < 4, sid = x.cid ? sidOf(x.cid) : x.sid || (a.kind === 'ca' ? 'ca' : null);
      if (sid) add(sub, sid, ok, bad);
      if (x.cid) (ch[x.cid] = ch[x.cid] || []).push([ok, bad]);
      if (x.q) add(type, qType(x), ok, bad);
      const sec = (a.sec || [])[i]; if (sec > 0 && x.q) slow.push({ sec, q: x, ok, att: a.id, i });
    }));
    const chapters = Object.keys(ch).map(k => { const l = ch[k].slice(-20), n = l.length, ok = l.filter(x => x[0]).length; return { k, n, c: ok, w: l.filter(x => x[1]).length, acc: pct(ok, n) }; });
    const fin = m => Object.values(m).map(r => Object.assign(r, { acc: pct(r.c, r.n), net: r2(r.c - NEG * r.w) })).sort((x, y) => x.acc - y.acc);
    const secs = slow.map(x => x.sec).sort((x, y) => x - y);
    return {
      tests: atts.length, q, c, w, acc: pct(c, q), lost: r2(NEG * (w + blankLoss)),
      trend: atts.filter(a => a.n >= 5).map(a => ({ id: a.id, t: a.t, title: a.title, net: Math.round(a.net * 1000 / a.n) / 10, acc: pct(a.c, a.n) })),
      subjects: fin(sub), types: fin(type), chapters,
      weak: chapters.filter(x => x.n >= 5 && x.acc < 60).sort((x, y) => x.acc - y.acc || y.n - x.n),
      slow: slow.sort((x, y) => y.sec - x.sec).slice(0, 5), median: secs.length ? secs[Math.floor(secs.length / 2)] : 0
    };
  }
  function guesses(list) { // guess practice: results by number of struck options (0, 1, 2+) and by feeling
    const g = [0, 1, 2].map(k => ({ k, n: 0, c: 0, killed: 0 })), f = {};
    list.filter(a => a.qs && a.strike).forEach(a => a.qs.forEach((q, i) => {
      const v = a.ans[i], st = a.strike[i] || [], r = g[Math.min(2, st.length)];
      if (st.includes(q.a)) r.killed++;
      if (v < 0 || v > 3) return; r.n++; if (v === q.a) r.c++;
      const s = (a.sure || {})[i]; if (s) { const x = f[s] || (f[s] = { n: 0, c: 0 }); x.n++; if (v === q.a) x.c++; }
    }));
    const per = x => x.n ? r2((x.c - NEG * (x.n - x.c)) / x.n) : 0; g.forEach(x => { x.per = per(x); }); Object.values(f).forEach(x => { x.per = per(x); });
    return { struck: g, felt: f };
  }
  return { NEG, score, qType, analyse, guesses, pct, r2 };
});
