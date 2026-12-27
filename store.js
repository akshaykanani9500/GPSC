/* Saved state: shape, change stamps, merge of two devices, move from the old version. Pure functions, no browser APIs.
   The state is one JSON object. S.u holds the time each record last changed, e.g. S.u['notes/anc-ivc'] = 1766...;
   a stamp without a record means "deleted". merge(a, b) gives the same result in both directions. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Store = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // maps of small records; 'ch' is stamped field by field so that two devices can tick different steps of one chapter
  const MAPS = ['set', 'x', 'tp', 'push', 'notes', 'star', 'wrong', 'caRead', 'days', 'tl', 'began', 'open', 'card', 'place', 'paper'];
  // maps of large records, each saved under its own key; a changed record gets a new time in .m
  const BIG = ['att', 'aiq', 'ain'];
  const ONES = ['base', 'since'];
  const LOCAL = ['ui', 'backup', 'timer']; // only for this device

  function fresh(set) {
    const s = { v: 2, created: 0, updatedAt: 0, u: {}, ch: {}, timer: null, base: null, since: null, ui: { theme: 'auto', z: 1 }, backup: 0 };
    MAPS.concat(BIG).forEach(k => { s[k] = {}; });
    s.set = Object.assign({}, set); return s;
  }
  const isMap = x => !!x && typeof x === 'object' && !Array.isArray(x);
  function normalize(o, set) {
    const f = fresh(set); if (!isMap(o)) return f;
    const s = Object.assign({}, f, o);
    MAPS.concat(BIG, ['u', 'ch']).forEach(k => { if (!isMap(s[k])) s[k] = {}; });
    s.set = Object.assign({}, f.set, isMap(o.set) ? o.set : {}); s.ui = Object.assign({}, f.ui, isMap(o.ui) ? o.ui : {}); s.v = 2;
    return s;
  }
  function signature(s) {
    const g = {};
    for (const id in s.ch) for (const f in s.ch[id]) g['ch/' + id + '/' + f] = String(s.ch[id][f]);
    MAPS.forEach(m => { for (const k in s[m]) g[m + '/' + k] = JSON.stringify(s[m][k]); });
    BIG.forEach(m => { for (const k in s[m]) g[m + '/' + k] = s[m][k].t + '.' + (s[m][k].m || 0); });
    ONES.forEach(k => { g[k] = JSON.stringify(s[k] === undefined ? null : s[k]); });
    return g;
  }
  function stamp(prev, s, now) { // marks what changed since prev; returns [new signature, changed paths]
    const g = signature(s), list = [];
    for (const p in g) if (g[p] !== prev[p]) list.push(p);
    for (const p in prev) if (!(p in g)) list.push(p);
    now = Math.max(now, (s.updatedAt || 0) + 1); // stays in order even if this clock is a little behind the other device
    if (list.length) { list.forEach(p => { s.u[p] = now; }); s.updatedAt = now; }
    return [g, list];
  }

  /* One day's frozen list. The list re-planned more often wins, then the one made first. Ticks of both are kept. */
  function mergeDay(a, b) {
    const key = l => { const n = {}; return l.map(i => { n[i.id] = (n[i.id] || 0) + 1; return i.id + '#' + n[i.id]; }); };
    const ra = a.rev || 0, rb = b.rev || 0, fa = a.f || 0, fb = b.f || 0, ids = d => JSON.stringify(d.items.map(i => i.id));
    const first = ra !== rb ? ra > rb : fa !== fb ? fa < fb : ids(a) !== ids(b) ? ids(a) < ids(b) : JSON.stringify(a) <= JSON.stringify(b);
    const win = first ? a : b, lose = first ? b : a, lk = key(lose.items), wk = key(win.items);
    const items = win.items.map((i, n) => { const o = lose.items[lk.indexOf(wk[n])]; return o && (o.dt || 0) > (i.dt || 0) ? state(i, o) : i; });
    const extra = lose.items.filter((i, n) => !wk.includes(lk[n]) && !i.off && (i.done || (i.s === 'x' && ra === rb))).map(i => Object.assign({}, i, { s: 'x', at: null }));
    extra.sort((x, y) => (x.dt || 0) - (y.dt || 0) || (x.id < y.id ? -1 : 1));
    return Object.assign({}, win, { items: items.concat(extra) });
  }
  function state(i, o) { const r = Object.assign({}, i, { dt: o.dt }); ['done', 'off', 'tl'].forEach(k => { if (o[k]) r[k] = o[k]; else delete r[k]; }); return r; }

  /* opt.since = time of the last sync: a note changed on both devices after that keeps both texts */
  function merge(a, b, opt) {
    a = normalize(a); b = normalize(b); const since = (opt && opt.since) || 0;
    const out = fresh(), T = (s, p) => s.u[p] || 0, small = (x, y) => JSON.stringify(x) <= JSON.stringify(y);
    out.set = {}; LOCAL.forEach(k => { out[k] = a[k]; });
    const t0 = [a.created, b.created].filter(Boolean); out.created = t0.length ? Math.min.apply(null, t0) : 0;
    const pick = (p, x, y, inA, inB) => { const ta = T(a, p), tb = T(b, p); return ta !== tb ? ta > tb : inA && inB ? small(x, y) : !!inA; };
    const keys = (x, y) => new Set(Object.keys(x).concat(Object.keys(y)));
    keys(a.ch, b.ch).forEach(id => {
      const x = a.ch[id] || {}, y = b.ch[id] || {}, r = {};
      keys(x, y).forEach(f => { const w = pick('ch/' + id + '/' + f, x[f], y[f], f in x, f in y) ? x : y; if (f in w) r[f] = w[f]; });
      if (Object.keys(r).length) out.ch[id] = r;
    });
    MAPS.concat(BIG).forEach(m => keys(a[m], b[m]).forEach(k => {
      const p = m + '/' + k, x = a[m][k], y = b[m][k], inA = k in a[m], inB = k in b[m];
      if (inA && inB) {
        if (m === 'days') { out.days[k] = mergeDay(x, y); return; }
        if (m === 'began') { out.began[k] = x < y ? x : y; return; }
        if (m === 'att' && !x.qs !== !y.qs) { out.att[k] = x.qs ? x : y; return; } // one side holds only the summary
        if (m === 'notes' && since && x !== y && T(a, p) > since && T(b, p) > since && !x.includes(y) && !y.includes(x)) { const f = pick(p, x, y, 1, 1); out.notes[k] = (f ? y : x) + '\n\n' + (f ? x : y); out.u[p] = Math.max(T(a, p), T(b, p)) + 1; return; }
      }
      const w = pick(p, x, y, inA, inB) ? a : b; if (k in w[m]) out[m][k] = w[m][k];
    }));
    out.since = !a.since || !b.since ? a.since || b.since : a.since < b.since ? a.since : b.since;
    const x = a.base, y = b.base; // the agreed plan: re-planned more often wins, then the older one
    out.base = !x || !y ? x || y : (x.rev || 0) !== (y.rev || 0) ? ((x.rev || 0) > (y.rev || 0) ? x : y) : (x.made || 0) !== (y.made || 0) ? ((x.made || 0) < (y.made || 0) ? x : y) : small(x, y) ? x : y;
    [a, b].forEach(s => { for (const p in s.u) out.u[p] = Math.max(out.u[p] || 0, s.u[p]); });
    out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0); for (const p in out.u) out.updatedAt = Math.max(out.updatedAt, out.u[p]);
    return out;
  }

  const DAY = 864e5;
  function forSync(s, now) { // what goes into the shared file: no device settings, old tests only as a summary
    const o = Object.assign({}, s); LOCAL.forEach(k => { delete o[k]; });
    o.att = {}; for (const k in s.att) { const a = s.att[k]; o.att[k] = a.qs && now - a.t > 60 * DAY ? Object.assign({}, a, { qs: undefined, ans: undefined, sec: undefined }) : a; }
    return JSON.stringify(o);
  }
  function trimDays(s, today) { // old day lists keep only what the calendar shows
    for (const d in s.days) {
      const x = s.days[d]; if (x.slim || (Date.parse(today) - Date.parse(d)) / DAY < 14) continue;
      s.days[d] = Object.assign({}, x, { slim: 1, items: x.items.filter(i => !i.off).map(i => { const r = {}; ['id', 'kind', 'sid', 'cid', 'wcid', 'k', 'n', 'no', 'min', 'piece', 'final', 's', 'done', 'dt'].forEach(f => { if (i[f] != null) r[f] = i[f]; }); return r; }) });
    }
  }
  const count = o => Object.keys(o).length;
  const summary = s => ({ steps: Object.values(s.ch).reduce((n, r) => n + Object.keys(r).filter(k => k !== 'd' || r.d === 1).length, 0), tests: count(s.att), notes: Object.values(s.notes).filter(Boolean).length, mistakes: count(s.wrong), news: count(s.caRead), ai: count(s.ain) + count(s.aiq), at: s.updatedAt });

  /* ---------- questions ---------- */
  function qid(q) { let h = 5381; const s = String(q.q) + '|' + (q.o || []).slice().sort().join('|'); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

  /* ---------- from the first version of the app ---------- */
  function migrateV1(o, known, set) { // known = { chapterId: true }
    const s = fresh(set); if (!isMap(o)) return s;
    const conv = q => ({ q: q.q, o: q.options, a: q.answer, e: q.explanation || '', cid: known[q.cid] ? q.cid : null });
    for (const id in o.chap || {}) {
      const c = o.chap[id]; if (!known[id] || !c) continue; const r = {};
      if (c.video) r.w = c.video; if (c.read) r['r1/1'] = c.read; if (c.notes) r.n = c.notes; if (c.quiz) r.q = c.quiz; if (c.done) r.d = 1;
      if (Object.keys(r).length) s.ch[id] = r;
      if (c.note) s.notes[id] = String(c.note);
    }
    (Array.isArray(o.attempts) ? o.attempts : []).forEach(a => {
      if (!a || !a.id || !Array.isArray(a.qs) || !a.qs.length) return;
      s.att[a.id] = { id: a.id, t: a.ts, kind: a.kind === 'mock' ? 'mock' : a.kind === 'chapter' ? 'chapter' : 'mixed', title: a.title, cids: (a.ids || []).filter(x => known[x]), n: a.n, c: a.correct, w: a.wrong, s: a.skipped, blank: 0, net: a.net, dur: a.dur || 0, qs: a.qs.map(conv), ans: (a.ans || []).map(x => x < 0 ? 4 : x), sec: [], sure: a.conf || {} };
    });
    for (const k in o.wrong || {}) { const w = o.wrong[k]; if (!w || w.fixed || !Array.isArray(w.options)) continue; const q = conv(w); s.wrong[qid(q)] = Object.assign(q, { t: w.ts || 0, times: w.times || 1, ok: 0 }); }
    return s;
  }

  return { fresh, normalize, signature, stamp, merge, mergeDay, forSync, trimDays, summary, migrateV1, qid, MAPS, BIG, ONES, LOCAL };
});
