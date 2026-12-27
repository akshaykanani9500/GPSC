/* Saved state: shape, change stamps, merge of two devices, move from the old version. Pure functions, no browser APIs.
   The state is one JSON object. S.u holds the time each record last changed, e.g. S.u['notes/anc-ivc'] = 1766...;
   a stamp without a record means "deleted". merge(a, b) gives the same result in both directions. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Store = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // maps of small records; 'ch' is stamped field by field so that two devices can tick different steps of one chapter
  const MAPS = ['set', 'x', 'tp', 'push', 'notes', 'star', 'wrong', 'caRead', 'days', 'tl', 'began', 'open', 'card', 'place', 'paper', 'pyqi'];
  // maps of large records, each saved under its own key; a changed record gets a new time in .m
  const BIG = ['att', 'aiq', 'ain'];
  // questions of his own previous papers: not in the shared file, each paper has a file of its own (pyqi holds the list)
  const OWN = ['pyq'];
  const ONES = ['base', 'since'];
  const LOCAL = ['ui', 'backup', 'timer']; // only for this device

  function fresh(set) {
    const s = { v: 2, created: 0, updatedAt: 0, u: {}, ch: {}, timer: null, base: null, since: null, ui: { theme: 'auto', z: 1 }, backup: 0 };
    MAPS.concat(BIG, OWN).forEach(k => { s[k] = {}; });
    s.set = Object.assign({}, set); return s;
  }
  const isMap = x => !!x && typeof x === 'object' && !Array.isArray(x);
  function normalize(o, set) {
    const f = fresh(set); if (!isMap(o)) return f;
    const s = Object.assign({}, f, o);
    MAPS.concat(BIG, OWN, ['u', 'ch']).forEach(k => { if (!isMap(s[k])) s[k] = {}; });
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
    keys(a.pyq, b.pyq).forEach(k => { const x = a.pyq[k], y = b.pyq[k], w = !x || !y ? x || y : (x.m || 0) >= (y.m || 0) ? x : y; if (out.pyqi[k]) out.pyq[k] = w; }); // a paper that was taken off the list goes too
    out.since = !a.since || !b.since ? a.since || b.since : a.since < b.since ? a.since : b.since;
    const x = a.base, y = b.base; // the agreed plan: re-planned more often wins, then the older one
    out.base = !x || !y ? x || y : (x.rev || 0) !== (y.rev || 0) ? ((x.rev || 0) > (y.rev || 0) ? x : y) : (x.made || 0) !== (y.made || 0) ? ((x.made || 0) < (y.made || 0) ? x : y) : small(x, y) ? x : y;
    [a, b].forEach(s => { for (const p in s.u) out.u[p] = Math.max(out.u[p] || 0, s.u[p]); });
    out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0); for (const p in out.u) out.updatedAt = Math.max(out.updatedAt, out.u[p]);
    return out;
  }

  const DAY = 864e5;
  function forSync(s, now) { // what goes into the shared file: no device settings, old tests only as a summary
    const o = Object.assign({}, s); LOCAL.concat(OWN).forEach(k => { delete o[k]; });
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
  // new chapter <- old chapters it is made of. It is ticked only when every old part was done.
  const FROM = {
    'cul-guj-monuments': ['cul-guj-architecture'], 'cul-guj-literature2': ['cul-guj-literature'], 'cul-guj-pilgrimage': ['cul-guj-institutions-tourism'], 'cul-guj-fairs-food': ['cul-guj-folk-fairs', 'cul-fairs-festivals-india'],
    'cul-heritage-sites-institutions': ['cul-heritage-sites-institutions', 'cul-fairs-festivals-india'],
    'anc-jain-buddh': ['anc-mahajanapada-relig'], 'med-sultanate-admin': ['med-turks-sultanate'], 'med-mughal-admin': ['med-mughals'], 'mod-gg-viceroys': ['mod-british-expansion', 'mod-colonial-admin-economy'], 'guj-freedom2': ['guj-freedom'], 'pi-wars-emergency': ['pi-post-independence'],
    'geo-landforms-rocks': ['geo-interior-landforms'], 'geo-weather-worldclimate': ['geo-atmosphere-climate'], 'geo-ind-hazards': ['env-hazards'], 'geo-guj-population-agri': ['geo-guj-human-economic'],
    'eco-sectors': ['eco-basics'], 'eco-inflation': ['eco-money-banking'], 'eco-money': ['eco-money-banking'], 'eco-banking': ['eco-money-banking'], 'eco-reforms-1991': ['eco-planning-reforms'], 'eco-tax-gst': ['eco-public-finance'], 'eco-trade': ['eco-external'], 'eco-food-security': ['eco-agriculture'], 'eco-msme-investment': ['eco-industry'], 'eco-employment': ['eco-poverty-employment'], 'eco-guj-infra': ['eco-guj-industry'],
    'sci-motion-gravitation': ['sci-motion-gravitation', 'sci-work-energy-sound'], 'sci-light-electricity': ['sci-light', 'sci-electricity-magnetism', 'sci-heat-modern-physics'], 'sci-matter-atoms': ['sci-matter-atoms', 'sci-reactions-acids'], 'sci-metals-carbon': ['sci-metals-carbon', 'sci-periodic-everyday-chem'], 'sci-cell-genetics': ['sci-cell-tissues', 'sci-classification', 'sci-reproduction-genetics'], 'sci-institutions-gujarat': ['sci-institutions-gujarat', 'sci-space-gujarat'],
    'gma-number-system': ['gma-number-system', 'gma-simplification'], 'gma-ratio-ages': ['gma-ratio-proportion', 'gma-ages'], 'gma-averages-mixture': ['gma-averages', 'gma-mixture-alligation'], 'gma-profit-interest': ['gma-profit-loss', 'gma-si-ci'], 'gma-speed-distance': ['gma-tsd'], 'gma-mensuration': ['gma-mensuration-2d', 'gma-mensuration-3d'], 'gma-algebra-probability': ['gma-algebra', 'gma-pnc-probability'],
    'gma-series': ['gma-series', 'gma-analogy-classification'], 'gma-coding-decoding': ['gma-coding-decoding', 'gma-math-operations-inequality'], 'gma-relations-direction': ['gma-blood-relations', 'gma-direction', 'gma-ranking-order'], 'gma-clocks-calendars': ['gma-clocks', 'gma-calendars'], 'gma-seating-puzzles': ['gma-seating', 'gma-puzzles'], 'gma-syllogism-venn': ['gma-syllogism', 'gma-venn'], 'gma-cubes-nonverbal': ['gma-cubes-dice', 'gma-nonverbal'],
    'gk-guj-districts': ['gk-guj-profile'], 'gk-guj-awards-firsts': ['gk-guj-personalities-awards']
  };
  const NOTES_TO = { 'pol-schemes': 'pol-schemes-central', 'eco-survey-budget-latest': 'eco-survey-latest', 'env-renewable': 'sci-energy' }; // only the notes move: these are to be read again
  function migrateV1(o, known, set) { // known = { chapterId: title }; the old data itself is not changed
    const s = fresh(set); if (!isMap(o)) return s;
    const chap = isMap(o.chap) ? o.chap : {}, home = {}; for (const n in FROM) if (known[n]) FROM[n].forEach(p => { if (!home[p]) home[p] = n; });
    const now = id => known[id] ? id : known[home[id]] ? home[id] : known[NOTES_TO[id]] ? NOTES_TO[id] : null, loose = [];
    const conv = q => ({ q: String(q.q), o: q.options, a: q.answer, e: q.explanation || '', cid: now(q.cid) }), whole = q => q && q.q && Array.isArray(q.options) && q.options.length === 4 && q.answer >= 0 && q.answer < 4;
    for (const id in known) {
      const l = (FROM[id] || [id]).map(p => chap[p] || {}), r = {}, all = f => l.every(c => c.done || c[f]), t = f => Math.max.apply(null, l.map(c => +c[f] || +c.done || 1));
      if (all('video')) r.w = t('video'); if (all('read')) r['r1/1'] = t('read'); if (all('notes')) r.n = t('notes'); if (all('quiz')) r.q = t('quiz'); if (l.every(c => c.done)) r.d = 1;
      if (Object.keys(r).length) s.ch[id] = r;
    }
    const join = (id, t) => { s.notes[id] = s.notes[id] ? s.notes[id] + '\n\n' + t : t; };
    for (const id in chap) if (chap[id] && chap[id].note) { const n = now(id); if (n) join(n, String(chap[id].note)); else loose.push(String(chap[id].note)); }
    for (const d in isMap(o.dayNotes) ? o.dayNotes : {}) if (o.dayNotes[d]) loose.push(d + ': ' + o.dayNotes[d]);
    for (const d in isMap(o.custom) ? o.custom : {}) (Array.isArray(o.custom[d]) ? o.custom[d] : []).forEach(c => { if (c && c.t) loose.push(d + (c.done ? ', done: ' : ', my task: ') + c.t); });
    if (loose.length) s.notes['old:notes'] = loose.join('\n');
    (Array.isArray(o.attempts) ? o.attempts : []).forEach(a => {
      if (!a || !a.id || !Array.isArray(a.qs) || !a.qs.length) return;
      s.att[a.id] = { id: a.id, t: a.ts, kind: a.kind === 'mock' ? 'mock' : a.kind === 'chapter' ? 'chapter' : 'mixed', title: a.title, cids: [...new Set((a.ids || []).map(now).filter(Boolean))], n: a.n, c: a.correct, w: a.wrong, s: a.skipped, blank: 0, net: a.net, dur: a.dur || 0, qs: a.qs.map(conv), ans: (a.ans || []).map(x => x < 0 ? 4 : x), sec: [], sure: a.conf || {} };
    });
    (Array.isArray(o.saved) ? o.saved : []).forEach(z => { const qs = z && Array.isArray(z.qs) ? z.qs.filter(whole).map(conv).map(q => Object.assign(q, { h: qid(q) })) : []; if (qs.length && z.id) s.aiq[z.id] = { id: z.id, t: z.ts || 0, key: 'old', title: String(z.title || 'Saved test'), qs }; });
    for (const k in isMap(o.wrong) ? o.wrong : {}) { const w = o.wrong[k]; if (w && !w.fixed && whole(w)) { const q = conv(w), h = qid(q); s.wrong[h] = Object.assign(q, { h, t: w.ts || 0, times: w.times || 1, ok: 0 }); } }
    return clean(s);
  }

  /* Data from a file or from the repo is not trusted: numbers must be numbers, names of records must be plain. */
  function clean(s) {
    const id = /^[\w:.|\/#-]{1,90}$/, date = /^\d{4}-\d\d-\d\d$/, num = v => isFinite(+v) ? +v : 0;
    MAPS.concat(BIG, ['ch']).forEach(m => { if (m !== 'set') for (const k in s[m]) if (!id.test(k)) delete s[m][k]; });
    BIG.forEach(m => { for (const k in s[m]) { const r = s[m][k]; if (!isMap(r)) { delete s[m][k]; continue; } r.id = k; r.t = num(r.t); if (r.m != null) r.m = num(r.m); if (m === 'att') { ['n', 'c', 'w', 's', 'blank', 'net', 'dur', 'x'].forEach(f => { if (r[f] != null) r[f] = num(r[f]); }); r.cids = Array.isArray(r.cids) ? r.cids : []; } if (r.pid != null && !id.test(r.pid)) delete r.pid; if (r.day != null && !date.test(r.day)) delete r.day; if (r.h && !id.test(r.h)) delete r.h; } });
    for (const k in s.pyq) { const p = s.pyq[k]; if (!id.test(k) || !isMap(p) || !Array.isArray(p.qs)) { delete s.pyq[k]; continue; } p.id = k; p.m = num(p.m); p.qs = p.qs.filter(q => isMap(q) && Array.isArray(q.o)).map(q => Object.assign(q, { n: num(q.n), a: q.a == null ? null : num(q.a), cid: q.cid && id.test(q.cid) ? q.cid : null })); }
    for (const k in s.open) { const q = s.open[k]; if (!isMap(q) || !Array.isArray(q.qs) || !Array.isArray(q.ans)) { delete s.open[k]; continue; } q.id = k; ['t', 'cur', 'el', 'limit'].forEach(f => { q[f] = num(q[f]); }); }
    for (const d in s.days) if (!date.test(d) || !isMap(s.days[d]) || !Array.isArray(s.days[d].items)) delete s.days[d]; else s.days[d].items = s.days[d].items.filter(i => isMap(i) && id.test(i.id)).map(i => Object.assign(i, { piece: num(i.piece), min: num(i.min) }));
    const t = s.set, hm = x => isMap(x) && /^\d\d:\d\d$/.test(x.start) && isFinite(+x.min); ['exam', 'start', 'checked', 'recallFrom'].forEach(k => { if (t[k] && !date.test(t[k])) delete t[k]; }); ['m', 'e'].forEach(k => { if (t[k] && !hm(t[k])) delete t[k]; });
    if (t.holidays) t.holidays = Array.isArray(t.holidays) ? t.holidays.filter(h => h && date.test(h.d)) : []; if (t.days && !(Array.isArray(t.days) && t.days.every(n => n >= 0 && n < 7))) delete t.days; if (t.order && !Array.isArray(t.order)) delete t.order;
    return s;
  }

  return { fresh, normalize, signature, stamp, merge, mergeDay, forSync, trimDays, summary, migrateV1, clean, FROM, qid, MAPS, BIG, OWN, ONES, LOCAL };
});
