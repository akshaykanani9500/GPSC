/* Core: helpers, saved state, undo, pages, sheets. The other files share these names. */
'use strict';
const D = window.GPSC_DATA;
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const link = u => /^https?:\/\//i.test(String(u)) ? esc(u) : '#'; // only web addresses become links
const pad2 = n => String(n).padStart(2, '0');
const isoOf = t => t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
const today = () => isoOf(new Date());
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const day = (d, how) => { const p = d.split('-'), w = DAY[Plan.dow(d)], y = p[0] !== today().slice(0, 4) && how !== 'short' ? ' ' + p[0] : '', t = +p[2] + ' ' + MON[p[1] - 1]; return how === 'long' ? w + ', ' + t + y : how === 'wd' ? w.slice(0, 3) + ' ' + t : t + y; };
const mins = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '');
const hours = m => { const h = m / 60; return (h < 10 ? Math.round(h * 10) / 10 : Math.round(h)) + ' h'; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : day(isoOf(new Date(t))); };
const mmss = s => (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad2(Math.floor(s % 3600 / 60)) + ':' + pad2(Math.floor(s % 60));

const SUBJ = {}, CH = {}, ALL = [];
D.subjects.forEach(s => { SUBJ[s.id] = s; s.chapters.forEach((c, i) => { c.sid = s.id; c.i = i; CH[c.id] = c; ALL.push(c); }); }); SUBJ.ca = D.ca;
const chMin = c => Object.values(c.time).reduce((a, b) => a + b, 0), chPages = c => c.read.reduce((a, r) => a + (+r.pages || 0), 0);

const ico = d => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
const I = {
  today: ico('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="2.4" class="f"/>'),
  plan: ico('<path d="M5 5.5h9M5 12h14M5 18.5h6"/><circle cx="17.5" cy="5.5" r="2"/><circle cx="14.5" cy="18.5" r="2"/>'),
  book: ico('<path d="M12 6.5C10 5 7 4.6 3.5 4.8v13.5c3.5-.2 6.5.3 8.5 1.8 2-1.5 5-2 8.5-1.8V4.8C17 4.6 14 5 12 6.5zM12 6.5v13.6"/>'),
  news: ico('<path d="M4 5h13v13.5a1.5 1.5 0 003 0V9h-3M4 5v13a2 2 0 002 2h12.5M7.5 9h6M7.5 12.5h6M7.5 16h4"/>'),
  test: ico('<circle cx="6" cy="7" r="2.2"/><circle cx="6" cy="17" r="2.2" class="f"/><path d="M11.5 7H20M11.5 17H20M11.5 12H17"/>'),
  menu: ico('<circle cx="12" cy="5" r="1.4" class="f"/><circle cx="12" cy="12" r="1.4" class="f"/><circle cx="12" cy="19" r="1.4" class="f"/>'),
  back: ico('<path d="M14.5 5.5L8 12l6.5 6.5"/>'), next: ico('<path d="M9.5 5.5L16 12l-6.5 6.5"/>'), up: ico('<path d="M5.5 14.5L12 8l6.5 6.5"/>'), down: ico('<path d="M5.5 9.5L12 16l6.5-6.5"/>'),
  x: ico('<path d="M6 6l12 12M18 6L6 18"/>'), tick: ico('<path d="M5.5 12.5l4.2 4.2 8.8-9.4"/>'), play: ico('<path d="M8 5.5v13l10.5-6.5z" class="f"/>'), pause: ico('<path d="M8.5 6v12M15.5 6v12"/>'),
  star: ico('<path d="M12 4l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.8L8 13.8 3.8 9.9l5.7-.7z"/>'), out: ico('<path d="M13.5 4.5h6v6M19.5 4.5L11 13M17 14v5H5V7h5"/>'), spark: ico('<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9zM18.5 16.5v4M16.5 18.5h4"/>'),
  split: ico('<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M12.5 5v14"/>'), grid: ico([6, 12, 18].map(y => [6, 12, 18].map(x => '<circle cx="' + x + '" cy="' + y + '" r="1.8"/>').join('')).join('')),
  aa: ico('<path d="M3 18L8 6l5 12M4.7 14.5h6.6M15 18l3-7.5 3 7.5M16 15.8h4"/>'), sync: ico('<path d="M5 9.5A7.5 7.5 0 0118.5 8M19 4.5v4h-4M19 14.5A7.5 7.5 0 015.5 16M5 19.5v-4h4"/>'), adjust: ico('<path d="M4 7h8M17 7h3M4 17h3M12 17h8"/><circle cx="14.5" cy="7" r="2.3"/><circle cx="9.5" cy="17" r="2.3"/>'), search: ico('<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>'), pdf: ico('<path d="M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5M12 11v6M9.5 14.5L12 17l2.5-2.5"/>'), bin: ico('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7"/>'),
  again: ico('<path d="M5 12a7 7 0 107-7H7M10 2L7 5l3 3"/>'), clock: ico('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'), key: ico('<circle cx="8" cy="15" r="3.5"/><path d="M10.5 12.5L19 4M15.5 7.5L18 10"/>')
};

/* ---------- saved state ---------- */
const LS = 'gpsc_state_v2', OLD_LS = 'gpsc_state_v1';
const DEFAULTS = Object.assign(Plan.defaults(), { recall: true, hand: 'right', awake: true, guess: false, blank: true, lang: 'en' });
let S = Store.fresh(DEFAULTS), sig = {}, idb = null, pend = {}, saveBad = false;
const idbOpen = () => new Promise(res => { try { const r = indexedDB.open('gpsc-planner', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => res(null); } catch (e) { res(null); } });
const idbDo = (mode, fn) => new Promise(res => { if (!idb) return res(null); try { const tx = idb.transaction('kv', mode), q = fn(tx.objectStore('kv')); if (mode === 'readonly') { q.onsuccess = () => res(q.result === undefined ? null : q.result); q.onerror = () => res(null); } else { tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } } catch (e) { res(mode === 'readonly' ? null : false); } });
const idbGet = k => idbDo('readonly', s => s.get(k)), idbPut = (k, v) => idbDo('readwrite', s => s.put(v, k)), idbDel = k => idbDo('readwrite', s => s.delete(k)), idbRange = p => idbDo('readonly', s => s.getAll(IDBKeyRange.bound(p, p + '\uffff'))), idbKeys = p => idbDo('readonly', s => s.getAllKeys(IDBKeyRange.bound(p, p + '\uffff')));
const coreJSON = () => { const o = Object.assign({}, S, { pend }); Store.BIG.concat(Store.OWN).forEach(k => { delete o[k]; }); return JSON.stringify(o); };
const split1 = p => { const i = p.indexOf('/'); return i < 0 ? [p] : [p.slice(0, i), p.slice(i + 1)]; };

async function loadState() {
  idb = await idbOpen(); let a = null, b = null;
  try { a = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { }
  try { const t = await idbGet('v2:core'); b = t ? JSON.parse(t) : null; } catch (e) { }
  const one = a && b ? ((a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b) : a || b;
  if (one) {
    const left = one.pend || {}; delete one.pend; S = Store.normalize(one, DEFAULTS);
    for (const m of Store.BIG.concat(Store.OWN)) for (const r of (await idbRange('v2:' + m + '/')) || []) S[m][r.id] = r;
    for (const p in left) { const [m, id] = split1(p); if (left[p]) S[m][id] = left[p]; else delete S[m][id]; } pend = left;
    sig = Store.signature(S);
  } else {
    S = Store.fresh(DEFAULTS); sig = Store.signature(S); S.created = Date.now();
    let old = null; try { old = JSON.parse(localStorage.getItem(OLD_LS) || 'null'); } catch (e) { } // the first version keeps its own data; it is only read
    if (!old) { try { const t = await idbGet('state'); old = typeof t === 'string' ? JSON.parse(t) : t; } catch (e) { } }
    if (old) { const known = {}; ALL.forEach(c => { known[c.id] = 1; }); const m = Store.migrateV1(old, known, DEFAULTS); ['ch', 'notes', 'att', 'wrong', 'aiq'].forEach(k => { S[k] = m[k]; }); if (Object.keys(m.ch).length || Object.keys(m.notes).length || Object.keys(m.att).length) S.ui.fromOld = 1; if (old.settings && old.settings.dark) S.ui.theme = 'dark'; }
  }
  commit();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => { });
}
let soft = 0; const onCommit = [];
function commit() { // write everything that changed, now
  clearTimeout(soft); soft = 0;
  const [g, list] = Store.stamp(sig, S, Date.now()); sig = g;
  list.forEach(p => { const [m, id] = split1(p); if (Store.BIG.includes(m)) pend[p] = S[m][id] || null; });
  writeCore(); writeBig(); if (list.length) onCommit.forEach(f => f(list));
  return list;
}
function writeCore() {
  const t = coreJSON(); let ok = false; try { localStorage.setItem(LS, t); ok = true; } catch (e) { }
  idbPut('v2:core', t).then(ok2 => { if (!ok && !ok2) { if (!saveBad) toast('This device has no space to save. Download a backup from the menu.', { long: 1 }); saveBad = true; } else saveBad = false; });
}
function writeBig() { // large records go to their own keys; until that is confirmed a copy stays in the core
  const mine = Object.assign({}, pend); if (!Object.keys(mine).length) return;
  Promise.all(Object.keys(mine).map(p => mine[p] ? idbPut('v2:' + p, mine[p]) : idbDel('v2:' + p))).then(r => { if (!r.every(Boolean)) return; for (const p in mine) if (pend[p] === mine[p]) delete pend[p]; writeCore(); });
}
const later = () => { clearTimeout(soft); soft = setTimeout(commit, 400); }; // while typing
const flush = () => { if (soft) commit(); };
function take(other, opt) { // merge another copy of the progress into this one
  const was = S; S = Store.merge(S, other, opt); S.set = Object.assign({}, DEFAULTS, S.set); const g = Store.signature(S);
  new Set(Object.keys(g).concat(Object.keys(sig))).forEach(p => { if (g[p] !== sig[p]) { const [m, id] = split1(p); if (Store.BIG.includes(m)) pend[p] = S[m][id] || null; } });
  for (const id in was.pyq) if (!S.pyq[id]) pend['pyq/' + id] = null; // the paper was removed on the other device
  sig = g; writeCore(); writeBig();
}
function adoptDisk() { // another tab of this app may have saved in between
  try { const o = JSON.parse(localStorage.getItem(LS) || 'null'); if (o && o.updatedAt > S.updatedAt) { const big = o.pend || {}; delete o.pend; const f = Store.normalize(o); Store.BIG.concat(Store.OWN).forEach(m => { f[m] = Object.assign({}, S[m]); }); for (const p in big) { const [m, id] = split1(p); if (big[p]) f[m][id] = big[p]; } take(f); return true; } } catch (e) { } return false;
}
const backupData = () => ({ app: 'gpsc-planner', v: 2, made: new Date().toISOString(), state: Object.assign({}, S, { timer: null }) });
async function dailySnapshot() {
  const k = 'v2:snap-' + today(); if (!idb || await idbGet(k)) return; await idbPut(k, JSON.stringify(backupData()));
  const all = ((await idbKeys('v2:snap-')) || []).sort(); while (all.length > 10) await idbDel(all.shift());
}

/* ---------- undo: puts back only the records one action changed ---------- */
let undoLast = null;
function act(label, fn, opt) {
  flush(); const before = JSON.parse(coreJSON()); fn(); const list = commit();
  if (label && list.length) { undoLast = { before, list }; toast(label, Object.assign({ undo: 1 }, opt)); }
  render();
}
function undo() {
  const u = undoLast; undoLast = null; if (!u) return;
  u.list.forEach(p => {
    const [m, k] = split1(p); if (Store.BIG.includes(m)) return;
    if (m === 'ch') { const [id, f] = split1(k), o = u.before.ch[id] || {}, r = Object.assign({}, S.ch[id]); if (f in o) r[f] = o[f]; else delete r[f]; if (Object.keys(r).length) S.ch[id] = r; else delete S.ch[id]; }
    else if (k == null) S[m] = u.before[m]; else if (k in u.before[m]) S[m][k] = u.before[m][k]; else delete S[m][k];
  });
  S.timer = u.before.timer; if (u.also) u.also(); commit(); toast('Undone'); render();
}

/* ---------- small messages and sheets ---------- */
function toast(msg, o) {
  o = o || {}; const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = '<span>' + esc(msg) + '</span>' + (o.btn ? '<button class="t1">' + esc(o.btn[0]) + '</button>' : '') + (o.undo ? '<button data-a="undo">Undo</button>' : '');
  if (o.btn) $('.t1', el).onclick = () => { el.remove(); o.btn[1](); };
  $('#toasts').replaceChildren(el); setTimeout(() => el.remove(), o.undo || o.long || o.btn ? 7000 : 3000);
}
const sheets = [];
function sheet(title, html, o) { // Android Back closes it
  $('#toasts').replaceChildren();
  o = o || {}; const ov = document.createElement('div'); ov.className = 'over'; ov.focusBack = document.activeElement;
  ov.innerHTML = '<div class="sheet' + (o.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="sheet-h"><h2>' + esc(title) + '</h2><button class="ib" data-a="closeSheet" aria-label="Close">' + I.x + '</button></div><div class="sheet-b">' + html + '</div></div>';
  ov.done = o.onclose; ov.addEventListener('click', e => { if (e.target === ov) closeSheet(); }); $('#layer').appendChild(ov); sheets.push(ov); document.body.classList.add('locked');
  if (sheets.length === 1) { const push = () => { if (sheets.length && !(history.state && history.state.sheet)) history.pushState({ sheet: 1 }, ''); }; settling ? settling.then(push) : push(); } const f = $('.sheet', ov); f.tabIndex = -1; f.focus({ preventScroll: true }); return $('.sheet-b', ov);
}
function popOne() { const o = sheets.pop(); o.remove(); if (o.focusBack && o.focusBack.isConnected) o.focusBack.focus({ preventScroll: true }); if (!sheets.length) document.body.classList.remove('locked'); if (o.done) o.done(); }
function dropSheets() { while (sheets.length) popOne(); }
function closeSheet() { // the history step back finishes a little later; go() and swap() wait for it
  if (sheets.length > 1) { popOne(); return; } if (!sheets.length) return; const step = history.state && history.state.sheet; popOne(); if (!step) return;
  settling = new Promise(ok => { const end = () => { if (skipPop !== end) return; skipPop = null; settling = null; ok(); }; skipPop = end; setTimeout(end, 400); }); history.back();
}
let skipPop = null, settling = null;
function ask(title, text, buttons) { // buttons: [[label, value, class]]; Back gives null
  return new Promise(res => { let out = null; const b = sheet(title, '<p>' + text + '</p><div class="col">' + buttons.map((x, i) => '<button class="btn ' + (x[2] || '') + '" data-pick="' + i + '">' + esc(x[0]) + '</button>').join('') + '</div>', { onclose: () => res(out) }); b.addEventListener('click', e => { const k = e.target.closest('[data-pick]'); if (k) { out = buttons[k.dataset.pick][1]; closeSheet(); } }); });
}

/* ---------- pages ---------- */
const VIEW = {}, AFTER = {}, SCROLL = {}, A = {}, IN = {}, spots = {}; let route = [], shown = '', depth = 0, popped = false;
const parse = () => { const h = location.hash.replace(/^#\/?/, ''); return h ? h.split('/').map(decodeURIComponent) : ['today']; };
const to = (...p) => '#/' + p.map(encodeURIComponent).join('/');
function go(...p) {
  if (settling) { settling.then(() => go(...p)); return; }
  const h = to(...p); spots[shown] = scrollY;
  if (sheets.length) { dropSheets(); if (history.state && history.state.sheet) { history.replaceState(null, '', h); depth++; onRoute(); return; } }
  if (location.hash === h) onRoute(); else { depth++; history.pushState(null, '', h); onRoute(); }
}
function swap(...p) { if (settling) { settling.then(() => swap(...p)); return; } history.replaceState(history.state, '', to(...p)); onRoute(); } // same place in the history
addEventListener('popstate', () => { if (skipPop) { skipPop(); return; } if (sheets.length) { dropSheets(); return; } if (location.hash !== shown) { spots[shown] = scrollY; depth = Math.max(0, depth - 1); popped = true; onRoute(); } });
function onRoute() { const back = popped; popped = false; render(true); const f = SCROLL[route[0]]; scrollTo(0, back ? spots[shown] || 0 : (f && f(...route.slice(1))) || 0); }
A.back = d => { if (settling) { settling.then(() => A.back(d)); return; } if (depth > 0) history.back(); else swap(...(d.to || 'today').split('/')); };
const NAV = [['today', 'Today', 'today'], ['plan', 'Plan', 'plan'], ['syllabus', 'Syllabus', 'book'], ['news', 'News', 'news'], ['tests', 'Tests', 'test']];
const HOME = { today: 'today', recall: 'today', plan: 'plan', subject: 'plan', settings: 'menu', syllabus: 'syllabus', ch: 'syllabus', beside: 'syllabus', news: 'news', tests: 'tests', quiz: 'tests', result: 'tests', paper: 'tests', analysis: 'tests', menu: 'menu', ai: 'menu', sync: 'menu', exam: 'menu' };
const FOCUS = { ch: 1, quiz: 1, beside: 1, paper: 1, recall: 1 }; // pages with their own bottom bar on a phone
function render(fresh) {
  route = parse(); if (!VIEW[route[0]]) route = ['today'];
  if (!S.set.checked && !['sync', 'ai'].includes(route[0])) route = ['check']; // first: what is already done
  const v = route[0], main = $('#main'), key = location.hash, html = VIEW[v](...route.slice(1));
  document.body.className = 'v-' + v + (FOCUS[v] ? ' focus' : '') + (sheets.length ? ' locked' : '');
  if (fresh && shown !== key) main.innerHTML = html; else { const t = document.createElement('main'); t.innerHTML = html; morph(main, t); }
  shown = key;
  $$('#nav a').forEach(a => { const on = a.dataset.v === HOME[v]; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (AFTER[v]) AFTER[v](...route.slice(1)); timerBar();
}
/* Change only what differs, so videos keep playing, fields keep focus and nothing jumps. */
function morph(a, b) {
  const x = [...a.childNodes], y = [...b.childNodes];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i], q = y[i];
    if (!p) a.appendChild(q); else if (!q) p.remove();
    else if (p.nodeType !== q.nodeType || p.nodeName !== q.nodeName || (p.dataset && p.dataset.keep !== q.dataset.keep)) p.replaceWith(q);
    else if (p.nodeType === 3) { if (p.data !== q.data) p.data = q.data; }
    else if (p.nodeType === 1) {
      if (p.dataset.keep) continue;
      [...p.attributes].forEach(t => { if (!q.hasAttribute(t.name) && t.name !== 'open') p.removeAttribute(t.name); });
      [...q.attributes].forEach(t => { if (p.getAttribute(t.name) !== t.value && t.name !== 'open') p.setAttribute(t.name, t.value); });
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(p.nodeName) && p !== document.activeElement) { if (p.type === 'checkbox' || p.type === 'radio') p.checked = q.checked; else if (p.nodeName !== 'SELECT' && p.value !== q.value) p.value = q.value; }
      if (p.nodeName === 'TEXTAREA') continue;
      morph(p, q); if (p.nodeName === 'SELECT' && p !== document.activeElement) p.value = q.value;
    }
  }
}
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; const f = A[el.dataset.a]; if (f) { e.preventDefault(); f(el.dataset, el, e); } });
const onIn = e => { const el = e.target, f = el.dataset && IN[el.dataset.in], late = /^(checkbox|radio|date|time)$/.test(el.type) || el.nodeName === 'SELECT' || !!el.dataset.late; if (f && (e.type === 'change') === late) f(el.type === 'checkbox' ? el.checked : el.value, el.dataset, el); };
document.addEventListener('input', onIn); document.addEventListener('change', onIn);
A.undo = undo; A.closeSheet = closeSheet; A.go = d => go(...d.to.split('/')); A.swap = d => swap(...d.to.split('/'));

/* ---------- pieces used on many pages ---------- */
const head = (title, sub, more) => '<header class="head"><div class="grow"><h1>' + title + '</h1>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div>' + (more || '') + '<button class="ib" data-a="look" aria-label="Text size and colours">' + I.aa + '</button><button class="ib rail-hide" data-a="go" data-to="menu" aria-label="Menu">' + I.menu + '</button></header>';
const topbar = (title, sub, back, more) => '<header class="bar"><button class="ib" data-a="back" data-to="' + back + '" aria-label="Back">' + I.back + '</button><div class="grow"><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>' + (more || '') + '</header>';
const colour = sid => { const s = SUBJ[sid] || D.ca; return '--cl:' + s.color + ';--cd:' + s.dark; };
const bub = (on, label, attr, cls) => '<button class="bub ' + (on ? 'on ' : '') + (cls || '') + '" role="checkbox" aria-checked="' + !!on + '" aria-label="' + esc(label) + '" ' + (attr || '') + '><i>' + I.tick + '</i></button>';
const toggle = (on, name, label, more) => '<label class="tog"><span class="grow"><b>' + label + '</b>' + (more ? '<small>' + more + '</small>' : '') + '</span><input type="checkbox" data-in="' + name + '"' + (on ? ' checked' : '') + '><i></i></label>';
const note = (cls, html) => '<div class="note ' + cls + '">' + html + '</div>';
const seg = (list, now, a, k) => '<div class="seg" role="tablist">' + list.map(([v, l]) => '<button role="tab" aria-selected="' + (v === now) + '" class="' + (v === now ? 'on' : '') + '" data-a="' + a + '" data-' + (k || 'v') + '="' + v + '">' + l + '</button>').join('') + '</div>';
const askText = t => esc(/(^|\s)1\.\s[\s\S]*\s2\.\s/.test(t) && !t.includes('\n') ? t.replace(/\s+(?=[1-6]\.\s\S)/g, '\n').replace(/([.?:])\s+(?=(Which|How many|Select|Choose)\b[^\n]*$)/, '$1\n') : t); // numbered statements on their own lines
const PR = { high: 'High', medium: 'Medium', low: 'Low' };

/* ---------- chapter content, loaded per subject ---------- */
const BANK = {}, loading = {};
function bank(sid) {
  if (BANK[sid]) return Promise.resolve(BANK[sid]); if (loading[sid]) return loading[sid];
  return loading[sid] = fetch('content/' + sid + '.json?v=' + D.files[sid]).then(r => { if (!r.ok) throw new Error('load'); return r.json(); }).then(j => { const m = {}; j.chapters.forEach(c => { m[c.id] = c; c.quiz.forEach(q => { q.cid = c.id; q.h = Store.qid(q); }); }); BANK[sid] = m; return m; }).finally(() => { delete loading[sid]; });
}
const full = cid => (CH[cid] && BANK[CH[cid].sid] || {})[cid];
const bankBad = {};
const need = sid => { if (BANK[sid]) return true; if (!bankBad[sid]) bank(sid).then(() => render(), () => { bankBad[sid] = 1; render(); }); return false; };
const waiting = sid => bankBad[sid] ? note('', 'This subject is not saved on this device yet. Open it once with internet, then it also works offline. <button class="btn sm" data-a="retryBank" data-sid="' + sid + '">Try again</button>') : '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
A.retryBank = d => { delete bankBad[d.sid]; render(); };
