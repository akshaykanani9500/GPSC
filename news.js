/* Current affairs: card deck, revisit pile, week and month in one lines, all days. Files in ca/ are made by a daily job. */
'use strict';
const NEWS = { idx: null, at: 0, old: false, bad: false, days: {}, weeks: {}, months: {} };
const RAW = 'https://raw.githubusercontent.com/akshaykanani9500/GPSC/main/'; // the repo itself: newer than the site while GitHub Pages is still building
async function getFrom(src, p) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 5000);
  try { const r = src === 'api' ? await gh('contents/' + p + '?ref=main', { accept: 'application/vnd.github.raw+json', cache: 'no-store' }) : await fetch((src === 'raw' ? RAW : '') + p, src === 'raw' ? { signal: stop.signal, cache: 'no-cache', referrerPolicy: 'no-referrer' } : { signal: stop.signal }); if (!r.ok) throw new Error('load'); const txt = await r.text(), j = JSON.parse(txt); if (src !== 'site' && window.caches) caches.open('gpsc2-news').then(c => c.put(new URL(p, location.href.split('#')[0]).href, new Response(txt, { headers: { 'Content-Type': 'application/json' } }))).catch(() => { }); return { j, old: !!r.headers.get('x-cached') }; }
  finally { clearTimeout(t); }
}
async function getIndex() { // the copy with the newest day
  const l = (await Promise.allSettled([getFrom('site', 'ca/index.json'), getFrom('raw', 'ca/index.json')].concat(NEWS.api ? [getFrom('api', 'ca/index.json')] : []))).map((x, i) => x.status === 'fulfilled' && x.value.j && Array.isArray(x.value.j.days) ? Object.assign(x.value, { src: ['site', 'raw', 'api'][i] }) : null).filter(Boolean);
  if (!l.length) throw new Error('load'); const top = x => x.j.days.reduce((m, y) => y.d > m ? y.d : m, '') + (x.j.updated || ''); l.sort((a, b) => a.old - b.old || (top(a) < top(b) ? 1 : top(a) > top(b) ? -1 : 0)); NEWS.src = l[0].src; return [l[0].j, l[0].old];
}
async function getJSON(p) { const o = NEWS.src === 'api' ? ['api', 'raw'] : NEWS.src === 'raw' ? ['raw', 'site'] : ['site', 'raw']; let r = null; try { r = await getFrom(o[0], p); } catch (e) { } if (!r || (r.old && navigator.onLine)) { try { r = await getFrom(o[1], p); } catch (e) { } } if (!r) throw new Error('load'); return [r.j, r.old]; }
const wait_ = {}; // one request per file at a time, then draw again
function fetchOnce(key, fn) { if (!wait_[key]) wait_[key] = fn().finally(() => { delete wait_[key]; if (route[0] === 'news' || route[0] === 'today') render(); }); return wait_[key]; }
function loadIndex(force) { if (NEWS.at && !force && Date.now() - NEWS.at < 6e5) return; fetchOnce('i', async () => { try { const [j, old] = await getIndex(); NEWS.idx = j; NEWS.old = old; NEWS.bad = false; } catch (e) { NEWS.bad = true; } NEWS.at = Date.now() - (NEWS.bad ? 54e4 : 0); if (NEWS.bad && !NEWS.retry) { NEWS.retry = 1; setTimeout(() => { if (NEWS.bad) loadIndex(true); }, 2500); } }); } // after a failure try again in a minute
const cut60 = t => { const w = String(t).split(/\s+/); if (w.length <= 65) return w.join(' '); const s = w.slice(0, 65).join(' '), k = s.lastIndexOf('. '); return k > 120 ? s.slice(0, k + 1) : w.slice(0, 60).join(' ') + '...'; };
const okDay = j => ({ d: j.d, items: (j.items || []).filter(i => i && i.id && i.t).map(i => Object.assign({}, i, { short: i.short || cut60([].concat(i.body || []).join(' ')), one: i.one || i.t, body: i.body ? [].concat(i.body) : [] })), quiz: (j.quiz || []).filter(q => q && q.q && Array.isArray(q.o) && q.o.length === 4 && q.a >= 0 && q.a < 4) });
const dayFile = d => NEWS.days[d] ? Promise.resolve(NEWS.days[d]) : getJSON('ca/' + d + '.json').then(([j]) => { NEWS.days[d] = okDay(j); return NEWS.days[d]; });
function needDay(d) { if (NEWS.days[d]) return NEWS.days[d]; if (NEWS.days[d] === undefined) fetchOnce('d' + d, async () => { try { await dayFile(d); } catch (e) { NEWS.days[d] = null; } }); return NEWS.days[d]; }
const lineOf = (i, d) => ({ id: i.id, d, one: i.one || i.t, cat: i.cat, reg: i.reg });
function needWeek(w) { // the file, or the same thing put together from the days
  if (NEWS.weeks[w.w] !== undefined) return NEWS.weeks[w.w];
  fetchOnce('w' + w.w, async () => { try { const [j] = await getJSON('ca/week-' + w.w + '.json'); NEWS.weeks[w.w] = j.days.map(x => ({ d: x.d, items: x.items })); } catch (e) { const l = await Promise.allSettled(NEWS.idx.days.filter(x => x.d >= w.from && x.d <= w.to).map(x => dayFile(x.d))); const ok = l.filter(x => x.value).map(x => ({ d: x.value.d, items: x.value.items.map(i => lineOf(i, x.value.d)) })).sort((a, b) => a.d < b.d ? -1 : 1); NEWS.weeks[w.w] = ok.length ? ok : null; } });
}
function needMonth(m) {
  if (NEWS.months[m] !== undefined) return NEWS.months[m];
  fetchOnce('m' + m, async () => { try { const [j] = await getJSON('ca/month-' + m + '.json'); NEWS.months[m] = j.cats; } catch (e) { const l = await Promise.allSettled(NEWS.idx.days.filter(x => x.d.startsWith(m)).map(x => dayFile(x.d))), by = {}; l.filter(x => x.value).forEach(x => x.value.items.forEach(i => { (by[i.cat] = by[i.cat] || []).push(lineOf(i, x.value.d)); })); NEWS.months[m] = Object.keys(by).length ? Object.keys(by).map(c => ({ cat: c, items: by[c] })) : null; } });
}
const monday = d => Plan.addDays(d, -((Plan.dow(d) + 6) % 7));
const weekList = () => { const i = NEWS.idx; if (!i) return []; if (i.weeks && i.weeks.length) return i.weeks.slice().sort((a, b) => a.from < b.from ? 1 : -1); const m = {}; i.days.forEach(x => { const f = monday(x.d); m[f] = { w: f, from: f, to: Plan.addDays(f, 6) }; }); return Object.values(m); };
const monthList = () => { const i = NEWS.idx; if (!i) return []; return (i.months && i.months.length ? i.months.map(x => x.m) : [...new Set(i.days.map(x => x.d.slice(0, 7)))]).sort().reverse(); };
const monthName = m => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+m.slice(5) - 1] + ' ' + m.slice(0, 4);
const newest = () => NEWS.idx && NEWS.idx.days.length ? NEWS.idx.days.reduce((a, b) => a.d > b.d ? a : b).d : null;
async function newsQuestions(n) { // for the mock: questions of the last weeks
  try { if (!NEWS.idx) { const [j] = await getIndex(); NEWS.idx = j; NEWS.at = Date.now(); } const l = await Promise.allSettled(NEWS.idx.days.slice(0, 40).map(x => dayFile(x.d))); return l.filter(x => x.value).flatMap(x => x.value.quiz).map(q => ({ q: q.q, o: q.o, a: q.a, e: q.e, cid: null, sid: 'ca', h: Store.qid(q) })); } catch (e) { return []; }
}

/* ---------- pages ---------- */
const TABS_N = [['', 'Today'], ['revisit', 'Revisit'], ['week', 'Week'], ['month', 'Month'], ['days', 'All']];
let again = null, openCard = false, nHide = false, nQ = '', nCat = '', nReg = '', lastSwipe = null, pile = null;
const stateOf = id => (S.caRead[id] || {}).s;
const tabsN = t => { const k = Object.values(S.caRead).filter(x => x.s === 'k').length; return '<div class="seg" role="tablist">' + TABS_N.map(([v, l]) => '<button role="tab" aria-selected="' + (v === t) + '" class="' + (v === t ? 'on' : '') + '" data-a="swap" data-to="news/' + (v || 'd') + '">' + l + (v === 'revisit' && k ? ' ' + k : '') + '</button>').join('') + '</div>'; };
const sunday = () => { const d = today(), w = weekList().find(x => d >= x.from && d <= x.to); return Plan.dow(d) === 0 && w && !S.x['week:' + w.w] ? w : null; };
function monthCard() { const d = today(), t = Plan.addDays(d, 1), m = d.slice(8) === '01' ? Plan.addDays(d, -1).slice(0, 7) : t.slice(8) === '01' ? d.slice(0, 7) : ''; return m && !S.x['month:' + m] && monthList().includes(m) ? m : ''; }
function weekRow() { // on Today: a line for the Sunday and month revision
  loadIndex(); if (!NEWS.idx) return ''; const w = sunday(), m = monthCard(), li = (t, s, to_) => '<a class="li" href="' + to_ + '"><span class="grow"><b>' + t + '</b><small>' + s + '</small></span>' + I.next + '</a>';
  return w || m ? '<div class="list">' + (w ? li('This week in one lines', (w.n ? plural(w.n, 'line') + ', ' : '') + 'day by day', to('news', 'week')) : '') + (m ? li(monthName(m) + ' in one lines', 'By category', to('news', 'month', m)) : '') + '</div>' : '';
}
VIEW.news = (tab, a, b) => {
  loadIndex(); const i = NEWS.idx;
  if (!i) return head('News') + (NEWS.bad ? note('', 'No news is saved on this device yet. Connect to the internet once. <button class="btn sm" data-a="newsTry">Try again</button>') : '<div class="skel" style="height:24rem"></div>');
  if (!i.days.length) return head('News') + getBox();
  if (tab === 'get') return getPage();
  if (tab == null && sunday()) tab = 'week';
  if (tab === 'week') return weekPage(a); if (tab === 'month') return monthPage(a); if (tab === 'days') return daysPage(); if (tab === 'heads') return headsPage(); if (tab === 'revisit') return revisitPage();
  return deckPage(tab === 'd' && a ? a : newest(), b);
};
A.newsTry = () => { NEWS.bad = false; loadIndex(true); render(); };
const stale = d => { const n = newest(); return d === n && n < today() ? getBox(n) : NEWS.old ? '<p class="quiet nq">Offline. Last updated: ' + day(isoOf(new Date(NEWS.idx.updated))) + '.</p>' : ''; };
const loadNote = x => x === null ? note('', 'These news cards are not saved on this device. Connect to the internet and open them again. <button class="btn sm" data-a="newsAgain">Try again</button>') : '<div class="skel" style="height:24rem"></div>';
A.newsAgain = () => { ['days', 'weeks', 'months'].forEach(k => { for (const x in NEWS[k]) if (NEWS[k][x] === null) delete NEWS[k][x]; }); render(); };

/* "Get today's news": starts the same job by hand. With a news key it is one tap, without it GitHub opens. */
const NK = 'gpsc_newskey', JOB = 'gpsc_newsjob', JOBPAGE = 'https://github.com/akshaykanani9500/GPSC/actions/workflows/daily-news.yml';
const newsKey = () => { try { return localStorage.getItem(NK) || ''; } catch (e) { return ''; } }, setLS = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { } };
const job = () => { try { const j = JSON.parse(localStorage.getItem(JOB) || 'null'); return j && j.d === today() ? j : null; } catch (e) { return null; } }, setJob = j => setLS(JOB, j && JSON.stringify(j));
function gh(p, o) { o = o || {}; const h = { Accept: o.accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, k = o.key || newsKey(); if (k) h.Authorization = 'Bearer ' + k; return fetch('https://api.github.com/repos/akshaykanani9500/GPSC/' + p, { method: o.body ? 'POST' : 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined, cache: 'no-store', referrerPolicy: 'no-referrer' }); }
function getBox(n) {
  const j = job(), old = n ? ' These cards are from ' + day(n, 'wd') + '.' : '';
  if (j && j.s === 'run') { watchJob(); return '<div class="card getb" role="status"><h2>Gemini is making today\'s news</h2><p class="muted">It takes about 3 to 5 minutes. You can go on studying, the cards open here by themselves.' + old + '</p><div class="getp"><i style="width:' + Math.min(95, Math.round((Date.now() - j.t) / 2400)) + '%"></i></div>' + (j.hand ? '<button class="btn sm" data-a="jobStop" style="margin-top:.8rem">I did not start it</button>' : '') + '</div>'; }
  return '<div class="card getb"><h2>Today\'s news is not here yet</h2><p class="muted">' + (j && j.s === 'bad' ? esc(j.m) : 'It normally comes by itself before 7 am.') + old + '</p><div class="btns" style="margin-top:.8rem"><button class="btn pri" data-a="getNews">' + I.spark + 'Get today\'s news</button><button class="btn" data-a="newsTry">Look again</button></div></div>';
}
A.getNews = async (d, el) => {
  if (!navigator.onLine) { toast('Connect to the internet first.'); return; }
  await indexNow(); if (newest() === today()) { toast('Today\'s news is here'); go('news'); return; }
  if (!newsKey()) { byHand(); return; }
  if (el) { el.disabled = true; el.textContent = 'Starting...'; }
  const m = await startJob(newsKey()); if (m) { setJob({ d: today(), t: Date.now(), s: 'bad', m }); } else setJob({ d: today(), t: Date.now(), s: 'run' }); render();
};
async function startJob(key) { // '' = started
  try { const r = await gh('actions/workflows/daily-news.yml/dispatches', { key, body: { ref: 'main' } }); if (r.ok) return ''; return r.status === 401 ? 'The news key is wrong or has expired. Make a new one in Menu, Daily news.' : r.status === 403 || r.status === 404 ? 'The news key may not start the job. It needs the repo GPSC and "Actions: Read and write".' : 'GitHub is busy. Try again in a minute.'; }
  catch (e) { return 'GitHub could not be reached. Check the internet and try again.'; }
}
function byHand() { sheet('Get today\'s news', '<p>Start it on GitHub, where you are signed in:</p><ol class="olist"><li>Tap <b>Open GitHub</b>.</li><li>Tap <b>Run workflow</b>, then the green <b>Run workflow</b> button.</li><li>Come back here. The cards come in 3 to 5 minutes.</li></ol><button class="btn pri full" data-a="handStart">' + I.out + 'Open GitHub</button><p class="sub" style="margin:1.25rem 0 .5rem">Do you want to start it with one tap next time?</p><button class="btn full" data-a="closeGo" data-to="news/get">Set up the one-tap button</button>'); }
A.handStart = () => { window.open(JOBPAGE, '_blank', 'noopener'); setJob({ d: today(), t: Date.now(), s: 'run', hand: 1 }); setTimeout(() => { closeSheet(); render(); }, 400); };
A.closeGo = d => { closeSheet(); setTimeout(() => go(...d.to.split('/')), 60); };
A.jobStop = () => { setJob(null); render(); };
async function indexNow() { NEWS.api = 1; NEWS.at = 0; delete NEWS.days[today()]; NEWS.weeks = {}; NEWS.months = {}; loadIndex(true); if (wait_.i) await wait_.i; }
let watch = 0;
function watchJob() { if (watch) return; watch = setInterval(lookJob, 20000); setTimeout(lookJob, 3000); }
async function lookJob() {
  const j = job(), stop = () => { clearInterval(watch); watch = 0; }; if (!j || j.s !== 'run') { stop(); return; } if (document.hidden || !navigator.onLine) return;
  try {
    const r = await gh('actions/workflows/daily-news.yml/runs?per_page=5'), l = r.ok ? ((await r.json()).workflow_runs || []) : [], mine = l.find(x => Date.parse(x.created_at) > j.t - 6e4);
    if (mine && mine.status === 'completed') {
      await indexNow(); stop();
      if (newest() === today()) { setJob(null); toast('Today\'s news is ready'); } else setJob({ d: today(), t: Date.now(), s: 'bad', m: 'Gemini could not finish the news this time. Try again in 10 minutes.' });
      if (route[0] === 'news') render(); return;
    }
  } catch (e) { }
  if (Date.now() - j.t > 15 * 6e4) { await indexNow(); stop(); setJob(newest() === today() ? null : { d: today(), t: Date.now(), s: 'bad', m: 'The news did not come. Try again.' }); }
  if (route[0] === 'news') render();
}
function getPage() {
  const k = newsKey(), n = newest(), here = n === today(), url = 'https://github.com/settings/personal-access-tokens/new?name=GPSC%20news%20button&description=Starts%20the%20daily%20news%20job&expires_in=366&actions=write';
  return topbar('Daily news', here ? 'Today\'s news is here' : 'Last news: ' + day(n, 'wd'), 'menu') + (here ? '<div class="card"><p>Gemini writes new cards every morning. If they are missing one day, a button to get them appears on the News page.</p></div>' : getBox(n)) +
    '<div class="card"><h2>One-tap button</h2>' + (k ? '<p class="muted" style="margin:.4rem 0 1rem">A news key is saved on this device. "Get today\'s news" starts Gemini directly.</p><button class="btn" data-a="nkOff">Remove the key from this device</button>' :
      '<p class="muted" style="margin:.4rem 0 1rem">Without a key the button opens GitHub and you tap Run workflow there. With a news key it is one tap. Do this once on each device.</p><h3>1. Make a key</h3><p class="muted" style="margin:.3rem 0 .6rem">Under "Repository access" choose "Only select repositories" and pick <b>GPSC</b>. "Actions" must be "Read and write". Then tap Generate token and copy it.</p><a class="btn sm" href="' + url + '" target="_blank" rel="noopener">' + I.out + 'Open the token page on GitHub</a><h3 style="margin:1.25rem 0 .5rem">2. Paste it here</h3><label class="f"><span>News key</span><span class="row" style="gap:.4rem"><input type="password" id="st" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_"><button class="btn sm" data-a="stShow">Show</button></span></label><button class="btn pri" data-a="nkSave">Save the key</button><p class="sub" style="margin-top:.9rem">This key can only start jobs of the GPSC repo. It stays on this device and is never in backups or in the shared file. It is not your Gemini key and not the Sync token.</p>') + '</div>';
}
A.nkSave = async (d, el) => {
  const t = $('#st').value.trim(); if (!/^(github_pat_|gh[a-z]_)\w{20,}$/.test(t)) { toast('This does not look like a GitHub token. It starts with github_pat_.', { long: 1 }); return; } el.disabled = true; el.textContent = 'Checking...';
  let ok = 0, m = 'GitHub could not be reached. Try again.'; try { const r = await gh('actions/workflows/daily-news.yml', { key: t }); ok = r.ok; if (!ok) m = r.status === 401 ? 'GitHub did not accept this key.' : 'This key cannot see the news job. Choose the repo GPSC and "Actions: Read and write".'; } catch (e) { }
  if (!ok) { el.disabled = false; el.textContent = 'Save the key'; toast(m, { long: 1 }); return; } setLS(NK, t); toast('Saved. The button now works with one tap.', { long: 1 }); render();
};
A.nkOff = () => { setLS(NK, ''); render(); toast('The key is removed from this device'); };

/* the deck: the top card can be dragged; right = read, left = revisit */
function deckPage(d, idx) {
  const f = needDay(d); if (!f) return head('News', day(d, 'long')) + tabsN(d === newest() ? '' : 'days') + loadNote(f);
  if (idx != null && (!again || again.d !== d || again.from !== idx)) again = { d, i: Math.max(0, Math.min(f.items.length - 1, +idx || 0)), from: idx };
  const re = again && again.d === d, l = re ? f.items.slice(again.i) : f.items.filter(i => !stateOf(i.id)), n = f.items.length, pos = re ? again.i + 1 : n - l.length + 1;
  return head('News', day(d, 'long')) + tabsN(d === newest() ? '' : 'days') + stale(d) + deck(l, Math.min(pos, n) + ' of ' + n, d, f);
}
function revisitPage() {
  const ids = Object.keys(S.caRead).filter(k => S.caRead[k].s === 'k').sort((a, b) => S.caRead[a].t - S.caRead[b].t); if (!pile || pile.t !== today()) pile = { t: today(), last: [] };
  const l = ids.filter(k => !pile.last.includes(k)).concat(pile.last.filter(k => ids.includes(k))).map(k => { const f = needDay(k.slice(0, 10)); return f ? f.items.find(i => i.id === k) : f; }), have = l.filter(Boolean);
  return head('News', 'Cards you kept to read again') + tabsN('revisit') + (!ids.length ? '<p class="empty">No card is waiting here. Swipe a card to the left to keep it.</p>' : !have.length ? loadNote(l.every(x => x === null) ? null : undefined) : deck(have, plural(ids.length, 'card'), '', null));
}
function deck(l, prog, d, f) {
  const c = l[0], u = l[1]; if (!c) return deckEnd(d, f);
  const list = f ? '<div class="list" style="margin-top:1rem">' + f.items.map((i, k) => '<a class="li' + (i.id === c.id ? ' cur' : '') + '" href="' + to('news', 'd', d, k) + '"><span class="grow"><b style="font-weight:' + (i.id === c.id ? 600 : 400) + '">' + esc(i.t) + '</b></span>' + (stateOf(i.id) === 'r' ? '<span class="tag">Read</span>' : stateOf(i.id) === 'k' ? '<span class="tag">Revisit</span>' : '') + '</a>').join('') + '</div>' : '';
  return '<div class="np"><div class="dk"><div class="deck" id="deck">' + (u ? card(u, 'under') : '') + card(c, 'top', openCard || (innerWidth >= 700 && innerWidth < 900)) + '</div><div class="deckbar"><button class="btn" data-a="swipe" data-v="k">' + I.back + 'Revisit</button><span class="muted num" style="align-self:center;white-space:nowrap">' + prog + '</span><button class="btn pri" data-a="swipe" data-v="r">Read' + I.next + '</button></div></div><aside class="side"><div class="card" style="margin:0">' + more(c) + '</div>' + list + '</aside></div>';
}
const card = (i, cls, open) => '<div class="nc ' + cls + (open ? ' open' : '') + '" data-keep="' + i.id + cls + (open ? 1 : 0) + '" data-id="' + i.id + '"' + (cls === 'under' ? ' aria-hidden="true"' : '') + '><div class="pic">' + (i.img && i.img.u && !badImg[i.img.u] ? '<img src="' + link(i.img.u) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' + (i.img.credit ? '<a class="cr" href="' + link(i.img.page || i.img.u) + '" target="_blank" rel="noopener">' + esc(i.img.credit) + (i.img.lic ? ', ' + esc(i.img.lic) : '') + '</a>' : '') : art(i.cat)) + '</div><div class="txt"><div class="row wrap" style="gap:.4rem"><span class="tag">' + esc(i.cat) + '</span>' + (i.reg && i.reg !== i.cat ? '<span class="tag">' + esc(i.reg) + '</span>' : '') + '<span class="muted" style="font-size:.8125rem">' + esc((i.src && i.src[0] || {}).n || '') + '</span></div><h2>' + esc(i.t) + '</h2>' + (i.upd ? '<p class="upd"><b>What changed:</b> ' + esc(i.upd) + '</p>' : '') + '<p>' + esc(i.short || (i.body || [])[0] || '') + '</p>' + (open ? '<div class="narrow">' + more(i) + '</div>' : '<p class="narrow tapme">Tap for exam facts</p>') + '</div><span class="stamp y">Read</span><span class="stamp k">Revisit</span></div>';
const more = i => '<h3 class="wide-only">Exam facts</h3><ul class="facts">' + (i.facts || []).map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' + (i.static ? '<h3 style="margin:1rem 0 .25rem">From the syllabus</h3><p>' + esc(i.static) + '</p>' : '') + (i.body && i.body.length && i.short ? '<details style="margin:1rem -1rem 0;border-top:1px solid var(--line)"><summary>Read more' + I.down + '</summary><div style="padding:0 1rem .5rem">' + i.body.map(p => '<p style="margin-bottom:.7rem">' + esc(p) + '</p>').join('') + '</div></details>' : '') + '<div class="btns fit" style="margin-top:1rem"><button class="btn sm" data-a="aiNews" data-id="' + i.id + '" data-w="news">' + I.spark + 'Explain</button><button class="btn sm" data-a="aiNews" data-id="' + i.id + '" data-w="link">' + I.spark + 'Link to syllabus</button></div>' + aiSaved(i.id) + '<p class="sub" style="margin-top:.9rem">Source: ' + (i.src || []).map(s => '<a href="' + link(s.u) + '" target="_blank" rel="noopener">' + esc(s.n) + '</a>').join(', ') + '</p>';
function deckEnd(d, f) {
  if (!f) return '<p class="empty">All kept cards are done.</p>'; const kept = f.items.filter(i => stateOf(i.id) === 'k').length, q = Object.values(S.att).filter(a => a.kind === 'ca' && a.day === d).sort((a, b) => b.t - a.t)[0];
  return '<div class="card" style="text-align:center;padding:2.25rem 1rem"><h2 style="font:700 1.375rem/1.3 var(--read)">All ' + f.items.length + ' cards done</h2><p class="muted" style="margin:.4rem 0 1.25rem">' + (kept ? plural(kept, 'card') + ' kept for revisit.' : 'No card kept for revisit.') + (q ? ' Quiz: ' + q.c + ' of ' + q.n + ' right.' : '') + '</p><div class="col" style="max-width:22rem;margin:0 auto">' + (f.quiz.length ? '<button class="btn pri" data-a="newsQuiz" data-d="' + d + '">' + (q ? 'Take the quiz again' : 'Quiz, ' + plural(f.quiz.length, 'question')) + '</button>' : '') + (kept ? '<button class="btn" data-a="swap" data-to="news/revisit">Open the revisit pile</button>' : '') + '<button class="btn" data-a="readAgain" data-d="' + d + '">Read all cards again</button><button class="btn" data-a="aiNewsQuiz" data-d="' + d + '">' + I.spark + 'Extra quiz with AI</button><button class="btn plain" data-a="go" data-to="today">Back to Today</button></div></div>' + aiQuizzes('ca:' + d);
}
A.readAgain = d => { again = { d: d.d, i: 0 }; render(); };
A.newsQuiz = d => { const f = NEWS.days[d.d]; startTest({ kind: 'ready', as: 'ca', day: d.d, title: 'Current affairs, ' + day(d.d, 'short'), qs: f.quiz.map(q => Object.assign({ sid: 'ca' }, q)) }); };
A.news7 = async () => { const l = await Promise.allSettled(NEWS.idx.days.slice(0, 7).map(x => dayFile(x.d))), qs = l.filter(x => x.value).flatMap(x => x.value.quiz.map(q => Object.assign({ sid: 'ca' }, q))); startTest({ kind: 'ready', as: 'ca', title: 'Current affairs, last 7 days', qs: shuffle(qs).slice(0, 20) }); };
const findNews = id => { const f = NEWS.days[id.slice(0, 10)]; return f && f.items.find(i => i.id === id); };
const badImg = {}; document.addEventListener('error', e => { const m = e.target; if (m.nodeName === 'IMG' && m.closest('.pic')) { badImg[m.getAttribute('src')] = 1; const c = findNews(m.closest('.nc').dataset.id); m.closest('.pic').innerHTML = art(c ? c.cat : ''); } }, true);

function settle(id, v) { // one card is decided
  const d = id.slice(0, 10), was = S.caRead[id] || null, rv = route[1] === 'revisit', ag = again && again.d === d && !rv ? Object.assign({}, again) : null; openCard = false;
  S.caRead[id] = { s: v, t: Date.now() }; if (rv && v === 'k') pile.last = pile.last.filter(x => x !== id).concat(id);
  const f = NEWS.days[d]; if (ag) { again.i++; again.from = undefined; if (again.i >= f.items.length) again = null; if (route[3] != null) { history.replaceState(history.state, '', to('news', 'd', d)); route = parse(); } } commit(); lastSwipe = { id, was, ag };
  const it = items().find(i => i.kind === 'ca' && !isDone(i)); if (f && !rv && d === newest() && it && f.items.every(i => stateOf(i.id))) { tick(it); if (undoLast) undoLast.also = unSwipe; } else { render(); toast(v === 'r' ? 'Read' : 'Kept for revisit', { btn: ['Undo', unSwipe] }); }
}
function unSwipe() { const u = lastSwipe; if (!u) return; lastSwipe = null; if (u.was) S.caRead[u.id] = u.was; else delete S.caRead[u.id]; again = u.ag; commit(); render(); }
A.swipe = d => { const c = $('#deck .top'); if (!c || c.dataset.go) return; fly(c, d.v); };
function fly(c, v) {
  c.dataset.go = 1; const id = c.dataset.id, end = () => settle(id, v), sign = v === 'r' ? 1 : -1; $('.stamp.' + (v === 'r' ? 'y' : 'k'), c).style.opacity = 1;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return end(); c.style.transition = 'transform .24s ease-in'; c.style.transform = 'translate3d(' + sign * (innerWidth * 0.75 + 200) + 'px,0,0) rotate(' + sign * 9 + 'deg)'; const u = $('#deck .under'); if (u) { u.style.transition = 'transform .24s,opacity .24s'; u.style.transform = 'none'; u.style.opacity = 1; } setTimeout(end, 230);
}
let dr = null, noClick = 0;
document.addEventListener('pointerdown', e => { const c = e.target.closest && e.target.closest('#deck .top'); if (!c || c.dataset.go || !e.isPrimary || e.clientX < 24 || e.clientX > innerWidth - 24) return; dr = { c, x: e.clientX, y: e.clientY, t: Date.now(), dx: 0, on: false, id: e.pointerId, link: e.target.closest('a,button,summary') }; });
document.addEventListener('pointermove', e => {
  if (!dr || e.pointerId !== dr.id) return; const dx = e.clientX - dr.x, dy = e.clientY - dr.y;
  if (!dr.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { dr = null; return; } if (Math.abs(dx) < 10) return; dr.on = true; dr.c.style.transition = 'none'; try { dr.c.setPointerCapture(dr.id); } catch (x) { } }
  dr.dx = dx; if (!dr.raf) dr.raf = requestAnimationFrame(() => { if (!dr) return; dr.raf = 0; dr.c.style.transform = 'translate3d(' + dr.dx + 'px,0,0) rotate(' + dr.dx / 40 + 'deg)'; $('.stamp.y', dr.c).style.opacity = Math.max(0, Math.min(1, dr.dx / 90)); $('.stamp.k', dr.c).style.opacity = Math.max(0, Math.min(1, -dr.dx / 90)); });
});
const drop = e => {
  if (!dr || e.pointerId !== dr.id) return; const g = dr; dr = null; cancelAnimationFrame(g.raf);
  if (g.on) { const v = Math.abs(g.dx) / Math.max(1, Date.now() - g.t); noClick = Date.now(); if (e.type === 'pointerup' && (Math.abs(g.dx) > 90 || (v > 0.5 && Math.abs(g.dx) > 35))) fly(g.c, g.dx > 0 ? 'r' : 'k'); else { g.c.style.transition = 'transform .2s'; g.c.style.transform = ''; $$('.stamp', g.c).forEach(s => { s.style.opacity = 0; }); } }
  else if (e.type === 'pointerup' && !g.link && Date.now() - g.t < 500 && !openCard && innerWidth < 900) { openCard = true; render(); }
};
document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop); document.addEventListener('click', e => { if (Date.now() - noClick < 350 && e.target.closest('#deck')) { e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('keydown', e => { if (route[0] !== 'news' || !$('#deck') || sheets.length || /INPUT|TEXTAREA/.test(e.target.nodeName)) return; if (e.key === 'ArrowRight') A.swipe({ v: 'r' }); if (e.key === 'ArrowLeft') A.swipe({ v: 'k' }); });
AFTER.news = () => { document.body.classList.toggle('deckon', !!$('#deck')); };

/* one lines */
const oneRow = i => { const on = !!S.caRead['one:' + i.id]; return '<div class="ol" style="padding-left:.25rem">' + bub(on, 'Revised', 'data-a="one" data-id="' + i.id + '"') + '<p>' + (nHide ? blanks(i.one) : esc(i.one)) + '</p><a class="ib" href="' + to('news', 'd', i.id.slice(0, 10), Math.max(0, i.id.split('-').pop() - 1)) + '" aria-label="Open the card">' + I.next + '</a></div>'; };
A.one = d => { const k = 'one:' + d.id; if (S.caRead[k]) delete S.caRead[k]; else S.caRead[k] = { t: Date.now() }; commit(); render(); };
const hideBtn = () => seg([['0', 'Show all'], ['1', 'Hide words']], nHide ? '1' : '0', 'nHide'); A.nHide = d => { nHide = d.v === '1'; render(); };
function weekPage(k) {
  const l = weekList(), w = l.find(x => x.w === k) || l[0]; if (!w) return head('News') + tabsN('week') + '<p class="empty">The first week is not complete yet.</p>'; const x = needWeek(w), i = l.indexOf(w), done = S.x['week:' + w.w];
  return head('News', i ? 'One week in one lines' : 'This week in one lines') + tabsN('week') + pager(day(w.from, 'short') + ' to ' + day(w.to, 'short'), l[i + 1] && 'news/week/' + l[i + 1].w, l[i - 1] && 'news/week/' + l[i - 1].w) + (x ? hideBtn() + x.map(y => '<div class="sec"><h2>' + day(y.d, 'wd') + '</h2></div><div class="list lines">' + y.items.map(oneRow).join('') + '</div>').join('') + '<div class="btns"><button class="btn ' + (done ? '' : 'pri') + '" data-a="oneDone" data-k="week:' + w.w + '">' + (done ? 'Revised. Mark as not done' : 'Week revised') + '</button><button class="btn" data-a="news7">Quiz on the last 7 days</button><button class="btn" data-a="swap" data-to="news/d">Go to today\'s cards</button></div>' : loadNote(x));
}
function monthPage(k) {
  const l = monthList(), m = l.includes(k) ? k : l[0], x = needMonth(m), i = l.indexOf(m), done = S.x['month:' + m];
  return head('News', 'The month in one lines, by category') + tabsN('month') + pager(monthName(m), l[i + 1] && 'news/month/' + l[i + 1], l[i - 1] && 'news/month/' + l[i - 1]) + (x ? hideBtn() + x.map((c, j) => '<details class="list"' + (j ? '' : ' open') + '><summary><span class="grow">' + esc(c.cat) + '</span><span class="muted" style="font-weight:400">' + c.items.length + '</span>' + I.down + '</summary><div class="lines">' + c.items.map(oneRow).join('') + '</div></details>').join('') + '<button class="btn full ' + (done ? '' : 'pri') + '" data-a="oneDone" data-k="month:' + m + '">' + (done ? 'Revised. Mark as not done' : 'Month revised') + '</button>' : loadNote(x));
}
const pager = (t, a, b) => '<div class="row" style="margin-bottom:.75rem"><button class="ib" data-a="swap" data-to="' + (a || '') + '" aria-label="Before"' + (a ? '' : ' disabled style="opacity:.25"') + '>' + I.back + '</button><h2 class="grow" style="text-align:center">' + t + '</h2><button class="ib" data-a="swap" data-to="' + (b || '') + '" aria-label="After"' + (b ? '' : ' disabled style="opacity:.25"') + '>' + I.next + '</button></div>';
A.oneDone = d => act(S.x[d.k] ? 'Marked as not done' : 'Revised', () => { if (S.x[d.k]) delete S.x[d.k]; else S.x[d.k] = Date.now(); });
function headsPage() { const d = newest(), f = needDay(d), it = items().find(i => i.kind === 'ca' && !isDone(i)); return topbar('Headlines and exam facts', day(d, 'wd'), 'today', chipT()) + (f ? f.items.map(i => '<div class="card"><h3>' + esc(i.t) + '</h3><ul class="facts" style="border:0;margin:.3rem 0 0;padding:0">' + (i.facts || []).map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>').join('') + (it ? '<button class="btn pri full" data-a="tickGo" data-k="' + at(it) + '">Done</button>' : '') : loadNote(f)); }
function daysPage() {
  const q = nQ.trim().toLowerCase(), on = q || nCat || nReg, all = on ? monthList().map(needMonth) : [], cats = ['Gujarat', 'Polity', 'Economy', 'Schemes', 'International', 'Science', 'Environment', 'Defence', 'Sports', 'Awards', 'Persons', 'Culture', 'Reports']; let body;
  if (on) { const l = all.filter(Boolean).flatMap(m => m.flatMap(c => c.items)).filter(i => (!nCat || i.cat === nCat) && (!nReg || i.reg === nReg) && (!q || i.one.toLowerCase().includes(q))).sort((a, b) => a.id < b.id ? 1 : -1); body = l.length ? '<p class="sub" style="margin-bottom:.5rem">' + plural(l.length, 'line') + '</p><div class="list">' + l.slice(0, 150).map(i => '<a class="li" href="' + to('news', 'd', i.id.slice(0, 10), i.id.split('-').pop() - 1) + '"><span class="grow"><b style="font-weight:400">' + esc(i.one) + '</b><small>' + day(i.id.slice(0, 10)) + ', ' + esc(i.cat) + '</small></span></a>').join('') + '</div>' : '<p class="empty">No news matches.</p>'; }
  else body = '<div class="cols">' + NEWS.idx.days.slice().sort((a, b) => a.d < b.d ? 1 : -1).map(x => { const r = Object.keys(S.caRead).filter(k => k.startsWith(x.d + '-') && S.caRead[k].s).length; return '<a class="card" style="display:block;color:inherit;text-decoration:none" href="' + to('news', 'd', x.d) + '"><div class="row"><h3 class="grow">' + day(x.d, 'wd') + '</h3>' + (r >= x.n ? '<span class="tag">Read</span>' : '<span class="tag high">' + (x.n - r) + ' unread</span>') + '</div><p class="sub" style="margin-top:.35rem">' + esc((x.heads || [])[0] || '') + '</p></a>'; }).join('') + '</div>';
  return head('News', 'Everything since the first day') + tabsN('days') + '<input type="search" data-in="nQ" value="' + esc(nQ) + '" placeholder="Search the one lines" aria-label="Search the one lines" style="margin-bottom:.6rem"><div class="two" style="margin-bottom:1rem">' + sel('nCat', nCat, [['', 'All categories']].concat(cats.map(c => [c, c])), 'aria-label="Category"') + sel('nReg', nReg, [['', 'All regions'], ['Gujarat', 'Gujarat'], ['India', 'India'], ['World', 'World']], 'aria-label="Region"') + '</div>' + body;
}
IN.nQ = v => { nQ = v; render(); }; IN.nCat = v => { nCat = v; render(); }; IN.nReg = v => { nReg = v; render(); };

/* drawn signs for news without a photo */
const ART = {
  Gujarat: ['#8A3B1E', '#E9A15B', '<path d="M60 150V92l28-22 28 22v58zM130 150V70l34-26 34 26v80zM212 150V92l28-22 28 22v58z"/><path d="M152 150v-34a12 12 0 0124 0v34z" fill="#8A3B1E"/>'],
  Polity: ['#22336F', '#B9C6F3', '<path d="M60 78L164 30l104 48zM72 86h184v10H72zM80 102h16v40H80zM116 102h16v40h-16zM156 102h16v40h-16zM196 102h16v40h-16zM232 102h16v40h-16zM66 148h196v12H66z"/>'],
  Economy: ['#1D5A3A', '#A9DCBB', '<path d="M70 110h34v46H70zM118 84h34v72h-34zM166 96h34v60h-34zM214 48h34v108h-34z"/>'],
  Schemes: ['#5A3A7E', '#D6BDF0', '<path d="M164 34c44 0 78 30 82 70H82c4-40 38-70 82-70zM160 104h8v42a14 14 0 01-28 0h8a6 6 0 0012 0z"/>'],
  International: ['#0F4F63', '#9AD6E4', '<circle cx="164" cy="94" r="60"/><path d="M104 94h120M164 34c-30 34-30 86 0 120M164 34c30 34 30 86 0 120M112 64h104M112 124h104" fill="none" stroke="#0F4F63" stroke-width="5"/>'],
  Science: ['#1B4B7A', '#A5CFF2', '<path d="M164 24c22 20 30 46 26 78h-52c-4-32 4-58 26-78zM132 88l-22 32 26-6zM196 88l22 32-26-6zM150 110h28l-14 44z"/><circle cx="164" cy="70" r="10" fill="#1B4B7A"/>'],
  Environment: ['#3E5A12', '#CBE08C', '<path d="M164 160V96M164 112c-40 4-62-20-62-58 40-2 62 20 62 58zM164 96c0-34 20-54 58-52 0 36-20 56-58 52z" stroke="#CBE08C" stroke-width="7"/>'],
  Defence: ['#37434F', '#C2CDD8', '<path d="M164 26l58 20v42c0 36-24 58-58 72-34-14-58-36-58-72V46z"/><path d="M164 58l9 20 22 2-17 14 6 22-20-12-20 12 6-22-17-14 22-2z" fill="#37434F"/>'],
  Sports: ['#7A2E12', '#F5B18C', '<path d="M122 34h84v30c0 28-18 48-42 48s-42-20-42-48zM156 110h16v26h-16zM134 136h60v16h-60z"/><path d="M122 44h-24c0 26 10 40 30 42M206 44h24c0 26-10 40-30 42" fill="none" stroke="#F5B18C" stroke-width="8"/>'],
  Awards: ['#6B4A00', '#F1D27A', '<path d="M136 96l-20 62 26-10 16 20 12-54zM192 96l20 62-26-10-16 20-12-54z"/><circle cx="164" cy="72" r="44"/><circle cx="164" cy="72" r="26" fill="#6B4A00"/>'],
  Persons: ['#4A3357', '#D9BFE6', '<circle cx="164" cy="66" r="32"/><path d="M96 160c4-34 32-52 68-52s64 18 68 52z"/>'],
  Culture: ['#7E2348', '#F0AFC8', '<path d="M164 30c10 18 10 30 0 42-10-12-10-24 0-42zM92 96h144c-4 34-32 54-72 54s-68-20-72-54zM104 78h120v10H104z"/>'],
  Reports: ['#23465A', '#B4D3E2', '<path d="M112 24h74l32 32v104H112z"/><path d="M132 74h64M132 96h64M132 118h40" stroke="#23465A" stroke-width="8"/>']
};
const art = cat => { const a = ART[cat] || ART.Reports; return '<svg class="art" viewBox="0 0 328 184" preserveAspectRatio="xMidYMid slice" style="background:' + a[0] + '" aria-hidden="true"><g fill="' + a[1] + '" stroke="none">' + a[2] + '</g></svg>'; };
