/* Study pages: Today, Plan, Settings, Syllabus, Chapter, Beside the PDF, Recall, Review. Also the task timer. */
'use strict';
/* ---------- the day ---------- */
const lineId = t => Store.qid({ q: t });
const finishedOn = c => { const r = S.ch[c.id] || {}, t = Math.max(0, ...Object.values(r).filter(v => v > 1e6)); return t ? isoOf(new Date(t)) : null; };
const doneChapters = () => ALL.filter(c => Plan.chapterDone(S, c));
const recallList = () => doneChapters().map(c => ({ cid: c.id, fin: finishedOn(c) }));
const recallDue = () => Recall.any(S.card, recallList(), today());
const sidOf = cid => CH[cid] ? CH[cid].sid : null;
let statKey = '', statNow = null;
function stats() { const l = Object.values(S.att), k = l.length + '|' + l.reduce((a, x) => Math.max(a, x.t || 0), 0); if (k !== statKey) { statKey = k; statNow = Results.analyse(l, sidOf); } return statNow; }
function ctx() {
  const log = {}, light = {}; let recallMin = 0;
  Object.values(S.tl).forEach(r => { if (r.p) (log[r.d] = log[r.d] || { raw: 0 }).raw += r.p; if (r.kind === 'recall') recallMin += 10; });
  Object.values(S.days).forEach(x => { if (x.light) light[x.d] = 1; });
  return { subjects: D.subjects, st: S, set: S.set, tl: Object.values(S.tl), log, light, recallMin, base: S.base, since: S.since, quiz: { open: Object.keys(S.wrong).length, weak: stats().weak.map(w => w.k).filter(k => CH[k]) } };
}
const setBase = (c, d, items) => { S.base = Object.assign(Plan.baseline(c, d, items), { rev: S.base ? (S.base.rev || 0) + 1 : 0, made: Date.now() }); };
function ensureDay() { // today's list is fixed when the app is first opened that day
  const d = today(); if (!S.since) S.since = d;
  if (!S.days[d]) {
    const c = ctx(), r = Plan.today(c, d, null, !recallDue()); S.days[d] = { d, rev: 0, f: Date.now(), items: r.items };
    if (!S.base) setBase(c, d, r.items); Store.trimDays(S, d); commit(); dailySnapshot();
  }
  return S.days[d];
}
const items = () => ensureDay().items.filter(i => !i.off);
const isDone = i => Plan.itemDone(S, ctxLite, i), ctxLite = { subjects: D.subjects, get set() { return S.set; } };
function replanToday(sameGoal) { // after a change of settings: done and running tasks stay
  const c = ctx(), d = today(), old = ensureDay(), run = S.timer && S.timer.d === d ? S.timer.iid : '', cur = items();
  const keep = cur.filter(i => isDone(i) || i.id === run || i.s === 'x');
  let list = Plan.today(c, d, keep, !recallDue()).items; if (old.light) list = Plan.light(c, d, list);
  S.days[d] = Object.assign({}, old, { rev: (old.rev || 0) + 1, f: Date.now(), items: list }); if (!sameGoal) setBase(c, d, list);
}
let planMemo = null; onCommit.push(() => { planMemo = null; });
const wholePlan = () => planMemo && planMemo.d === today() ? planMemo.r : (planMemo = { d: today(), r: Plan.build(ctx(), today(), { today: items() }) }).r;

/* ---------- words for tasks ---------- */
const sName = sid => SUBJ[sid] ? SUBJ[sid].short : '';
function say(i) { // [what to do, about what]
  const c = CH[i.cid || i.wcid], t = c ? c.t : '';
  switch (i.kind) {
    case 'watch': return ['Watch', t]; case 'notes': return ['One-liners', t]; case 'quiz': return ['Quiz', t];
    case 'read': return ['Read' + (i.n > 1 ? ', part ' + i.k + ' of ' + i.n : ''), t];
    case 'ca': return ['Current affairs', i.light ? 'Headlines and exam facts' : 'Today\'s news cards'];
    case 'recall': return ['Recall', 'Cards from finished chapters']; case 'cards': return ['Cards', 'Short revision'];
    case 'subtest': return [sName(i.sid) + ' revision', 'All one-liners, then a 30-question test']; case 'revn': return ['Last revision', SUBJ[i.sid].name + ', one-liners']; case 'revq': return ['Mixed quiz', SUBJ[i.sid].name];
    case 'mock': return [S.paper[i.id] ? 'Past paper' : 'Full mock ' + i.no, S.paper[i.id] ? S.paper[i.id].name : '200 questions, 3 hours']; case 'mockrev': return ['Check the mock', 'Mistakes and blanks']; case 'weak': return ['Weak chapters', 'One-liners of your weakest chapters'];
    case 'mix': return ['Mixed quiz', '50 questions, all subjects']; case 'mist': return ['Mistakes', 'Practise saved mistakes']; case 'xquiz': return ['Extra quiz', t]; default: return ['Task', t];
  }
}
const pagesOf = i => i.pg && i.n > 1 ? 'pages about ' + i.pg[0] + ' to ' + i.pg[1] : '';
const partOf = i => !i.final ? 'first ' + i.piece + ' of ' + i.min + ' min' : i.piece < i.min ? 'last ' + i.piece + ' min' : '';
function openItem(i) {
  const tab = { watch: 'w', read: 'r', notes: 'n', quiz: 'q' }[i.kind];
  if (tab) return go('ch', i.cid, tab); if (i.kind === 'ca') return i.light ? go('news', 'heads') : go('news'); if (i.kind === 'recall' || i.kind === 'cards') return go('recall');
  if (i.kind === 'subtest' || i.kind === 'revn') return go('review', i.sid); if (i.kind === 'weak') return go('review', 'weak');
  if (i.kind === 'mock') return S.paper[i.id] ? go('paper', S.paper[i.id].pid) : go('tests', 'mock'); if (i.kind === 'mockrev') { const m = Object.values(S.att).filter(a => a.kind === 'mock' || a.kind === 'paper').sort((a, b) => b.t - a.t)[0]; return m ? go('result', m.id) : go('tests', 'mock'); }
  if (i.kind === 'revq') return startTest({ kind: 'subject', sid: i.sid, n: 40 }); if (i.kind === 'mix') return startTest({ kind: 'mixed', n: 50 }); if (i.kind === 'mist') return startTest({ kind: 'mistakes', n: 30 }); if (i.kind === 'xquiz') return startTest({ kind: 'chapter', cid: i.wcid });
}

/* ---------- done and undone ---------- */
const find = key => ensureDay().items[+key];
const at = i => ensureDay().items.indexOf(i);
function record(i, act_, d) { const k = uid(), pace = Plan.paceOf(S.set, i.sid, i.kind), rate = Plan.rateOf(S.set, i.sid, i.kind); S.tl[k] = { t: Date.now(), d: d || today(), id: i.id, kind: i.kind, sid: i.sid || null, p: Plan.SIDE[i.kind] || i.s === 'x' && !i.cid ? 0 : i.piece / rate, raw: i.piece / rate / pace, act: act_ || 0 }; return k; }
function tick(i, minutes) {
  if (isDone(i)) return; const T = running(i); let m = minutes;
  if (T && m == null) { m = Math.max(1, Math.round(elapsed(T) / 6e4)); if (tooLong(T)) { still(); return; } }
  const name = say(i)[0]; let key;
  act(m ? 'Done. ' + m + ' min recorded' : name + ' done', () => { const x = find(at(i)); Plan.tick(S, ctxLite, x, Date.now()); x.dt = Date.now(); key = x.tl = record(x, m); if (x.sid && !S.began[x.sid]) S.began[x.sid] = today(); if (T) S.timer = null; }, m ? { btn: ['Change', () => fixMinutes(key)] } : {});
}
function untick(i) { act('Marked as not done', () => { const x = find(at(i)); if (x.tl) delete S.tl[x.tl]; delete x.tl; Plan.untick(S, ctxLite, x); x.dt = Date.now(); }); }
A.tick = d => { const i = find(d.k); isDone(i) ? untick(i) : tick(i); };
A.open = d => openItem(find(d.k));
function fixMinutes(key) {
  const r = S.tl[key]; if (!r) return;
  sheet('How long did it take?', '<label class="f"><span>Minutes</span><input type="number" inputmode="numeric" min="1" max="600" id="fixm" value="' + r.act + '"></label><p class="muted">Auto adjust uses these minutes to measure your speed.</p><div class="btns"><button class="btn pri" data-a="saveMin" data-k="' + key + '">Save</button></div>');
}
A.saveMin = d => { const v = Math.round(+$('#fixm').value); closeSheet(); if (v > 0 && v <= 600 && S.tl[d.k]) act(null, () => { S.tl[d.k] = Object.assign({}, S.tl[d.k], { act: v }); }); };
function stepItem(cid, k) { return items().find(i => i.cid === cid && Plan.STEP[i.kind] === k && !isDone(i)); }
function stepDone(cid, k) { // from the chapter page: the same task on Today is ticked too
  const i = stepItem(cid, k), c = CH[cid]; if (i) { tick(i); return; }
  const T = S.timer && S.timer.cid === cid && Plan.STEP[S.timer.kind] === k ? S.timer : null, m = T ? Math.max(1, Math.round(elapsed(T) / 6e4)) : 0; if (T && tooLong(T)) { still(); return; }
  act({ w: 'Watched', r: 'Read', n: 'One-liners done', q: 'Quiz done' }[k] + (m ? '. ' + m + ' min recorded' : ''), () => { Plan.setStep(S, c, k, true, Date.now(), S.set); record({ id: cid + '|' + k, kind: { w: 'watch', r: 'read', n: 'notes', q: 'quiz' }[k], sid: c.sid, cid, piece: c.time[{ w: 'video', r: 'read', n: 'notes', q: 'quiz' }[k]] }, m); if (T) S.timer = null; if (!S.began[c.sid]) S.began[c.sid] = today(); });
}
function stepOff(cid, k) { act('Marked as not done', () => { ensureDay().items.forEach(x => { if (x.cid === cid && Plan.STEP[x.kind] === k && x.done) { if (x.tl) delete S.tl[x.tl]; delete x.tl; delete x.done; x.dt = Date.now(); } }); Plan.setStep(S, CH[cid], k, false); for (const t in S.tp) if (t.startsWith(cid + '|' + k)) delete S.tp[t]; }); }
A.chapter = d => { const c = CH[d.id], on = !Plan.chapterDone(S, c); act(on ? 'Chapter done' : 'Chapter is open again', () => { Plan.setChapter(S, c, on); if (on) { S.ch[c.id].d = 1; S.ch[c.id].n = S.ch[c.id].n || Date.now(); } else ensureDay().items.forEach(x => { if (x.cid === c.id) { delete x.done; x.dt = Date.now(); } }); }); };

/* ---------- timer: counts from the saved start time, also when the app is closed ---------- */
const elapsed = T => T.acc + (T.run ? Math.max(0, Date.now() - T.run) : 0);
const running = i => S.timer && S.timer.d === today() && S.timer.iid === i.id ? S.timer : null;
const tooLong = T => !T.ok && elapsed(T) > Math.max(60, 2 * T.plan) * 6e4;
function startTimer(i) { const [a, b] = say(i); act(null, () => { S.timer = { iid: i.id, d: today(), plan: i.piece, kind: i.kind, cid: i.cid || null, title: a + (b ? ': ' + b : ''), acc: 0, run: Date.now() }; }); }
function pauseTimer() { const T = S.timer; if (!T) return; if (T.run) { T.acc = elapsed(T); T.run = null; } else T.run = Date.now(); commit(); render(); }
/* The timer ran far too long, or since an earlier day: ask once. The minutes go to the day the timer began, and the bar goes away. */
function finishTimer(m) {
  const T = S.timer; if (!T) return; let key;
  act(m ? 'Done. ' + m + ' min recorded' : 'Timer removed', () => {
    const x = m && S.days[T.d] && S.days[T.d].items.find(i => i.id === T.iid && !i.off && !i.done);
    if (x) { Plan.tick(S, ctxLite, x, Date.now()); x.dt = Date.now(); key = x.tl = record(x, m, T.d); if (x.sid && !S.began[x.sid]) S.began[x.sid] = T.d; }
    else if (m) key = record({ id: T.iid, kind: T.kind, sid: sidOf(T.cid), cid: T.cid, piece: T.plan, s: 'x' }, m, T.d);
    S.timer = null; if (x && T.d !== today()) replanToday(true);
  }, m ? { btn: ['Change', () => fixMinutes(key)] } : {});
}
function still() {
  const T = S.timer; if (!T || still.on) return; still.on = 1; const old = T.d !== today(), m = Math.max(1, Math.round(elapsed(T) / 6e4));
  ask('Still studying?', esc(T.title) + (old ? ' was started on ' + day(T.d, 'wd') + ' and the timer shows ' : ' has been running for ') + mins(m) + '. It was planned for ' + mins(T.plan) + '.', [['Yes, still studying', 'yes', old ? '' : 'pri'], ['Stop at the planned time, ' + mins(T.plan), 'plan', old ? 'pri' : ''], ['Enter minutes', 'own'], ['Not done, cancel the timer', 'no']]).then(v => {
    still.on = 0; if (!S.timer) return;
    if (v === 'yes') { S.timer.ok = 1; if (old && items().some(i => i.id === T.iid)) S.timer.d = today(); commit(); render(); }
    else if (v === 'plan') finishTimer(T.plan); else if (v === 'no') finishTimer(0);
    else if (v === 'own') { const go_ = () => { const b = sheet('How many minutes?', '<label class="f"><span>Minutes you really studied</span><input type="number" inputmode="numeric" id="ownm" min="1" max="600" value="' + T.plan + '"></label><button class="btn pri full" id="owns">Save</button>'); $('#owns', b).onclick = () => { const x = Math.min(600, Math.max(1, Math.round(+$('#ownm', b).value) || T.plan)); closeSheet(); finishTimer(x); }; }; settling ? settling.then(go_) : go_(); }
    else still.wait = Date.now() + 6e5; // closed without an answer: ask again in 10 minutes
  });
}
function checkTimer() {
  const T = S.timer; if (!T || sheets.length || document.visibilityState !== 'visible' || route[0] === 'quiz' || Date.now() < (still.wait || 0)) return;
  if (T.run && tooLong(T)) { still(); return; } if (T.d === today() || T.ok) return;
  if (items().some(i => i.id === T.iid && !isDone(i))) { T.d = today(); commit(); render(); } else still(); // the same task is on today's list again: go on
}
A.start = d => { const i = find(d.k); const T = running(i); if (!T) startTimer(i); else if (!T.run) pauseTimer(); openItem(i); };
A.pause = pauseTimer;
A.stopTimer = () => { act('Timer cancelled', () => { S.timer = null; }); };
const clockOf = T => '<span data-clock>' + mmss(elapsed(T) / 1000) + '</span>';
const chipT = () => S.timer ? '<button class="tm" data-a="pause" aria-label="' + (S.timer.run ? 'Pause' : 'Go on') + '">' + (S.timer.run ? I.pause : I.play) + clockOf(S.timer) + '</button>' : '';
function timerBar() {
  const on = S.timer && !FOCUS[route[0]] && !(route[0] === 'today'); document.body.classList.toggle('timing', !!on);
  const h = on ? '<div class="tb"><button class="go" data-a="timerOpen">' + esc(S.timer.title) + '</button><b class="num">' + clockOf(S.timer) + '</b><button class="ib" data-a="pause" aria-label="' + (S.timer.run ? 'Pause' : 'Go on') + '">' + (S.timer.run ? I.pause : I.play) + '</button><button class="ib" data-a="stopTimer" aria-label="Cancel the timer">' + I.x + '</button></div>' : '';
  const b = $('#tbar'); if (b.dataset.h !== (on ? S.timer.iid + !!S.timer.run : '')) { b.innerHTML = h; b.dataset.h = on ? S.timer.iid + !!S.timer.run : ''; } awake();
}
A.timerOpen = () => { const i = items().find(x => x.id === S.timer.iid); i ? openItem(i) : go('today'); };
setInterval(() => { const T = S.timer; if (!T) return; if (T.run) $$('[data-clock]').forEach(e => { e.textContent = mmss(elapsed(T) / 1000); }); checkTimer(); }, 1000);
let lock = null; // keep the screen on while a timer or a test runs
async function awake() {
  const want = S.set.awake && document.visibilityState === 'visible' && ((S.timer && S.timer.run) || EX.id || PY.pid || (route[0] === 'quiz' || (route[0] === 'paper' && route[2] === 'sheet')));
  try { if (want && !lock && navigator.wakeLock) { lock = 1; lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!want && lock && lock !== 1) { const l = lock; lock = null; await l.release(); } } catch (e) { lock = null; }
}

/* ---------- Today ---------- */
const row = i => { const k = at(i), on = isDone(i), [a, b] = say(i), more = [pagesOf(i), partOf(i)].filter(Boolean).join(', '); return '<div class="task' + (on ? ' done' : '') + '">' + bub(on, a + ' ' + b, 'data-a="tick" data-k="' + k + '"') + '<button class="li" data-a="open" data-k="' + k + '"><span class="grow"><b>' + esc(a) + '</b><small>' + esc(b) + (more ? '<br>' + more : '') + '</small></span><span class="mn r">' + (i.at != null ? Plan.clock(i.at) + '<br>' : '') + i.piece + ' min</span></button></div>'; };
const block = (title, l, key) => l.length ? '<div class="sec"><h2>' + title + '</h2>' + (key ? '<button class="ib menu-b" data-a="dayMenu" data-s="' + key + '" aria-label="Change this list">' + I.menu + '</button>' : '') + '</div><div class="list">' + l.map(row).join('') + '</div>' : '';
function subjectNow() { const l = items().filter(i => i.sid && !Plan.FINAL_ID.test(i.id)), i = l.find(x => !isDone(x)) || l[0]; if (i) return i.sid; const d = wholePlan().days.find(x => x.d > today() && x.items.some(i => i.sid)); return d ? d.items.find(i => i.sid).sid : null; }
function dotsOf(sid) { return '<div class="dots" style="' + colour(sid) + '" aria-hidden="true">' + SUBJ[sid].chapters.map(c => { const n = Plan.stepsOf(c), k = n.filter(x => Plan.stepDone(S, c, x)).length; return '<i class="' + (Plan.chapterDone(S, c) ? 'on' : k ? 'half' : '') + '"></i>'; }).join('') + '</div>'; }
function subjectCard(sid) {
  const l = SUBJ[sid].chapters, n = l.filter(c => Plan.chapterDone(S, c)).length, f = wholePlan().forecast.subj[sid];
  return '<a class="card" style="display:block;color:inherit;text-decoration:none" href="' + to('subject', sid) + '"><div class="row" style="margin-bottom:.6rem"><h2 class="grow">' + SUBJ[sid].name + '</h2><span class="muted">' + n + ' of ' + l.length + ' chapters</span></div>' + dotsOf(sid) + (f ? '<p class="sub" style="margin-top:.6rem">Ends about ' + day(f.to) + '</p>' : '') + '</a>';
}
function resumeQuiz() { return Object.values(S.open).filter(q => q.ans.some(a => a >= 0) && q.later !== today()).sort((a, b) => b.t - a.t)[0]; }
A.laterQ = d => { S.open[d.id].later = today(); commit(); render(); toast('It waits under Tests'); };
function mainCard(l) {
  const q = resumeQuiz(), T = S.timer && S.timer.d === today() ? l.find(i => i.id === S.timer.iid && !isDone(i)) : null, i = T || l.find(x => !isDone(x));
  if (q) return '<section class="now"><p>Continue</p><h2>' + esc(q.title) + '</h2><p>' + (q.paper ? 'Row ' : 'Question ') + (q.cur + 1) + ' of ' + q.qs.length + '</p><div class="btns"><button class="btn pri" data-a="resume" data-id="' + q.id + '">Continue</button><button class="btn" data-a="laterQ" data-id="' + q.id + '">Later</button></div></section>';
  if (!i) return '<section class="now"><h2>' + (l.length ? 'Today\'s list is finished' : 'Nothing planned today') + '</h2><p>' + (l.some(x => !Plan.SIDE[x.kind]) ? 'The rest of the day is free.' : 'The plan goes on with the next study day.') + '</p><div class="btns"><button class="btn" data-a="pull">Pull in the next task</button></div></section>';
  const [a, b] = say(i), pl = i.cid && S.place[i.cid], pg = i.kind === 'read' && pl && pl.pg ? 'You stopped at page ' + esc(pl.pg) : '', info = [i.at != null && !T ? Plan.clock(i.at) + ' to ' + Plan.clock(i.at + i.piece) : '', mins(i.piece), pagesOf(i), partOf(i)].filter(Boolean).join(', ');
  return '<section class="now"><p>' + (T ? 'Continue: ' : i.sid ? sName(i.sid) + ': ' : '') + esc(a) + '</p><h2>' + esc(b || a) + '</h2><p>' + (pg || info) + '</p>' + (T ? '<p class="clock">' + clockOf(T) + '</p>' : '') +
    '<div class="btns"><button class="btn pri" data-a="start" data-k="' + at(i) + '">' + (T ? 'Open' : I.play + 'Start now') + '</button>' + (T ? '<button class="btn" data-a="pause">' + (T && S.timer.run ? 'Pause' : 'Go on') + '</button><button class="btn" data-a="tick" data-k="' + at(i) + '">Done</button><button class="btn" data-a="stopTimer">Cancel timer</button>' : Plan.SIDE[i.kind] ? '' : '<button class="btn" data-a="notToday" data-k="' + at(i) + '">Not today</button>') + '</div></section>';
}
VIEW.today = () => {
  const dd = ensureDay(), l = items(), d = today(), free = Plan.freeReason(S.set, d), left = Plan.diff(d, S.set.exam), sid = subjectNow(), sec = k => l.filter(i => i.s === k), open = l.filter(i => !isDone(i));
  const sub = left > 0 ? left + ' days to the assumed exam date' : left === 0 ? 'Exam day. All the best.' : 'The exam date in the app is over. <a href="' + to('settings') + '">Set the new date</a>';
  const why = free === 'before' ? 'Your plan starts on ' + day(S.set.start, 'wd') + '. Until then there is only current affairs.' : free ? (free === 'Weekend' ? 'Weekend' : esc(free)) + ': only current affairs today. The rest of the day is free.' : '';
  const canPull = l.length && !open.length ? '' : free && left > 0 ? '<div class="btns fit"><button class="btn plain" data-a="pull">Do one study task anyway</button></div>' : '';
  return head(day(d, 'long'), sub) + quietLine() + '<div class="tday"><div>' + mainCard(l) + (why ? '<p class="quiet">' + why + '</p>' : '') + weekRow() + '</div><div class="lists">' + block('Morning', sec('m'), 'm') + (dd.light ? '<p class="quiet">Light evening<button class="btn plain" data-a="unLight">Undo</button></p>' : '') + block('Evening', sec('e'), 'e') + block(free ? 'Today' : 'Any time', sec('f')) + block('Extra', sec('x')) + canPull + '</div><div>' + (sid ? subjectCard(sid) : '') + '<button class="btn full" data-a="adjust">' + I.adjust + 'Auto adjust</button><p class="sub" style="margin:.5rem 0 1rem;text-align:center">Fits the plan to your real speed.</p></div></div>';
};
function quietLine() { // at most one line; a stopped sync counts as no safe copy
  const bad = syBad(), last = S.backup || S.created, due = Date.now() - last >= 7 * 864e5 && S.ui.laterBackup !== today() && Object.keys(S.tl).length, b = 'Last backup: ' + (S.backup ? day(isoOf(new Date(S.backup))) : 'none yet') + '.';
  if (bad) return '<p class="quiet wrap"><span class="grow">Sync has stopped: ' + esc(bad) + '.' + (due ? ' ' + b : '') + '</span><button class="btn plain" data-a="go" data-to="sync">Open Sync</button>' + (due ? '<button class="btn plain" data-a="backup">Back up now</button>' : '') + '</p>';
  return syncOn() || !due ? '' : '<p class="quiet wrap"><span class="grow">' + b + '</span><button class="btn plain" data-a="backup">Back up now</button><button class="btn plain" data-a="laterBackup">Later</button></p>';
}
A.laterBackup = () => { S.ui.laterBackup = today(); commit(); render(); };
A.pull = () => { const n = Plan.next(ctx(), today(), items()); if (!n) { toast('There is no task left to pull in.'); return; } act('Added: ' + say(n)[0], () => { ensureDay().items.push(Object.assign(n, { dt: Date.now() })); }); };
A.notToday = d => { const i = find(d.k); if (sheets.length) closeSheet(); act('Moved to the next study day', () => { const x = find(d.k); x.off = 1; x.dt = Date.now(); if (!/^x[qm]:/.test(i.id)) S.push[i.id] = Plan.addDays(today(), 1); if (running(i)) S.timer = null; }); };
A.dayMenu = d => {
  const l = items().filter(i => i.s === d.s && !isDone(i) && !Plan.SIDE[i.kind]), now = new Date(), dd = ensureDay(), canLight = d.s === 'e' && !dd.light && now.getHours() >= 12 && items().some(i => i.s === 'e' && !isDone(i));
  sheet(d.s === 'm' ? 'Morning' : 'Evening', (canLight ? '<button class="btn full" data-a="light" style="margin-bottom:.4rem">Light evening (25 min)</button><p class="sub" style="margin-bottom:1rem">15 min of news and 10 min of cards. The other tasks move to the next study day.</p>' : '') + (l.length ? '<h3 style="margin-bottom:.5rem">Move one task to the next study day</h3><div class="list">' + l.map(i => '<div class="li"><span class="grow"><b>' + esc(say(i)[0]) + '</b><small>' + esc(say(i)[1]) + '</small></span><button class="btn sm" data-a="notToday" data-k="' + at(i) + '">Not today</button></div>').join('') + '</div>' : '<p class="muted">No open task to move here.</p>'));
};
A.light = () => {
  if (S.timer && items().some(i => i.id === S.timer.iid && i.s === 'e')) { closeSheet(); toast('Stop the running task first.'); return; }
  closeSheet(); const was = wholePlan().forecast.syllabusEnd; act(null, () => { const x = ensureDay(); S.days[today()] = Object.assign({}, x, { light: JSON.stringify(x.items), rev: (x.rev || 0) + 1, items: Plan.light(ctx(), today(), x.items) }); });
  const now = wholePlan().forecast.syllabusEnd; toast('Moved to the next study day. Syllabus ' + (was === now ? 'still ends ' + day(now) : 'ends ' + day(now) + ', was ' + day(was)), { long: 1 });
};
A.unLight = () => act('Full evening is back', () => { const x = ensureDay(), old = JSON.parse(x.light); old.forEach(o => { const n = x.items.find(i => i.id === o.id && i.kind !== 'ca'); if (n && (n.dt || 0) > (o.dt || 0)) Object.assign(o, { done: n.done, dt: n.dt, tl: n.tl }); if (o.kind === 'ca' && S.x[o.id]) o.done = S.x[o.id]; }); const y = Object.assign({}, x, { items: old, rev: x.rev + 1 }); delete y.light; S.days[today()] = y; });

/* ---------- Plan ---------- */
let calM = null;
VIEW.plan = () => {
  const r = wholePlan(), f = r.forecast, cur = subjectNow(), order = Plan.orderOf(ctxLite), d = today(), out = S.set.highOnly ? ALL.filter(c => !c.opt && !Plan.inPlan(S.set, S, c)).length : 0;
  const tl = order.map(sid => { const s = SUBJ[sid], x = f.subj[sid], left = s.chapters.filter(c => !Plan.chapterDone(S, c) && Plan.inPlan(S.set, S, c)), m = x ? x.min : 0; return '<a class="tl' + (sid === cur ? ' cur' : '') + '" style="' + colour(sid) + ';text-decoration:none" href="' + to('subject', sid) + '"><span class="dot"></span><b>' + s.name + '</b><small>' + (x && left.length ? day(S.began[sid] || x.from, 'short') + ' to ' + day(x.to, 'short') : left.length ? 'Not in the plan yet' : 'Done') + '</small><span class="r">' + (left.length ? hours(m) + '<br><small>' + plural(left.length, 'chapter') + '</small>' : I.tick) + '</span></a>'; }).join('');
  const warn = f.short ? note('bad', '<p>The syllabus does not fit before the exam. It is ' + plural(Math.min(f.short, 400), 'study day') + ' too long.</p>' + (S.set.highOnly ? '' : '<button class="btn sm" data-a="highOnly" style="margin-top:.6rem">High priority chapters only</button>')) : f.spare < 8 ? note('warn', 'Only ' + plural(f.spare, 'study day') + ' left for last revision and mocks. 10 or more is better.') : '';
  return head('Plan', 'One subject at a time') + '<div class="card big3"><div><b>' + (f.syllabusEnd ? day(f.syllabusEnd) : 'Not reached') + '</b><small>Whole syllabus ends</small></div><div><b>' + (f.short ? plural(Math.min(f.short, 400), 'day') + ' short' : plural(f.spare, 'study day')) + '</b><small>' + (f.short ? 'before the exam' : 'left for revision and ' + plural(f.mocks, 'mock')) + '</small></div><div><b>' + day(S.set.exam) + '</b><small>Exam, assumed. GPSC has not announced the 2027 date.</small></div></div>' + warn + (out ? note('', plural(out, 'chapter') + ' of medium and low priority left out. <button class="btn sm" data-a="allCh">Take them back</button>') : '') +
    '<div class="btns" style="margin-bottom:1.25rem"><button class="btn" data-a="adjust">' + I.adjust + 'Auto adjust</button><button class="btn" data-a="go" data-to="settings">Change plan</button></div><div class="cols"><div><div class="sec"><h2>Subjects</h2></div><div class="list">' + tl + '<div class="tl" style="--c:var(--soft)"><span class="dot"></span><b>Last revision and mocks</b><small>' + (f.syllabusEnd && !f.short ? 'after ' + day(f.syllabusEnd, 'short') + ', up to ' + day(f.lastDay, 'short') : 'No time for it now') + '</small><span></span></div></div></div><div>' + calendar(r) + '</div></div>';
};
function calendar(r) {
  const d = today(), m = calM || d.slice(0, 7), first = m + '-01', pad = (Plan.dow(first) + 6) % 7, by = {}; r.days.forEach(x => { by[x.d] = x; }); const p = m.split('-'), n = new Date(+p[0], +p[1], 0).getDate(); let h = '';
  for (let i = 1; i <= n; i++) {
    const x = m + '-' + pad2(i), y = by[x], past = S.days[x] && x < d ? S.days[x].items : null, l = (past || (y ? y.items : [])).filter(z => !z.off), s = l.find(z => z.sid), st = l.some(z => !Plan.SIDE[z.kind]);
    h += '<button class="' + (st ? '' : 'free ') + (x === d ? 'tod' : '') + '" data-a="dayPlan" data-d="' + x + '" style="' + (s ? colour(s.sid) : st ? '--c:var(--soft)' : '') + '" aria-label="' + day(x, 'long') + (s ? ', ' + sName(s.sid) : '') + '">' + i + '<i class="' + (st ? '' : 'no') + '"></i></button>';
  }
  return '<div class="sec"><h2>' + MON[p[1] - 1] + ' ' + p[0] + '</h2><div class="row" style="gap:0"><button class="ib" data-a="calGo" data-n="-1" aria-label="Month before">' + I.back + '</button><button class="ib" data-a="calGo" data-n="1" aria-label="Next month">' + I.next + '</button></div></div><div class="card cal">' + ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => '<span>' + x + '</span>').join('') + '<span></span>'.repeat(pad) + h + '</div>';
}
A.calGo = d => { const p = (calM || today().slice(0, 7)).split('-'), t = new Date(+p[0], p[1] - 1 + +d.n, 1); calM = t.getFullYear() + '-' + pad2(t.getMonth() + 1); render(); };
const planRow = i => { const [a, b] = say(i); return '<div class="li"' + (i.sid ? ' style="' + colour(i.sid) + '"' : '') + '><span class="dot"' + (i.sid ? '' : ' style="background:var(--line)"') + '></span><span class="grow"><b>' + esc(a) + '</b><small>' + esc(b) + '</small></span><span class="muted num r">' + (i.at != null ? Plan.clock(i.at) + '<br>' : '') + i.piece + ' min</span></div>'; };
A.dayPlan = d => {
  const x = d.d, t = today(), past = x < t, dd = S.days[x], l = past ? (dd ? dd.items.filter(i => !i.off && i.done) : []) : (wholePlan().days.find(y => y.d === x) || { items: [] }).items.filter(i => !i.off), m = l.reduce((a, i) => a + i.piece, 0), free = Plan.freeReason(S.set, x);
  sheet(day(x, 'long'), '<p class="muted">' + (past ? (m ? 'Done: ' + mins(m) : 'Nothing was ticked on this day.') : (free && free !== 'before' ? esc(free) + '. ' : '') + (m ? mins(m) + ' planned.' : 'Nothing planned.')) + '</p>' + (l.length ? '<div class="list">' + l.map(planRow).join('') + '</div>' : ''));
};
VIEW.subject = sid => {
  const s = SUBJ[sid]; if (!s || sid === 'ca') return VIEW.plan(); const days = wholePlan().days.map(x => [x, x.items.filter(i => i.sid === sid && !Plan.FINAL_ID.test(i.id) && !i.off)]).filter(x => x[1].length);
  return topbar(s.name, '', 'plan') + '<p class="muted" style="margin-bottom:1rem">' + esc(s.tip) + '</p><div class="card">' + dotsOf(sid) + '<p class="sub" style="margin-top:.6rem">' + s.chapters.filter(c => Plan.chapterDone(S, c)).length + ' of ' + s.chapters.length + ' chapters done. About ' + s.weight + ' of 200 questions come from here.</p></div><div class="btns" style="margin-bottom:1rem"><button class="btn" data-a="go" data-to="syllabus/' + sid + '">All chapters</button><button class="btn" data-a="go" data-to="review/' + sid + '">Revise one-liners</button></div>' + (days.length ? '<div class="cols">' + days.map(([x, l]) => '<div><div class="sec"><h2>' + day(x.d, 'wd') + '</h2><span class="muted">' + mins(l.reduce((a, i) => a + i.piece, 0)) + '</span></div><div class="list">' + l.map(planRow).join('') + '</div></div>').join('') + '</div>' : note('ok', 'Nothing left to plan in this subject.'));
};

/* ---------- settings of the plan ---------- */
const setPlan = (patch, label) => act(label || 'Plan changed', () => { Object.assign(S.set, patch); replanToday(); });
A.highOnly = () => setPlan({ highOnly: true }, 'Only high priority chapters now'); A.allCh = () => setPlan({ highOnly: false }, 'All chapters are back');
const sel = (name, now, list, more) => '<select data-in="' + name + '" ' + (more || '') + '>' + list.map(([v, l]) => '<option value="' + v + '"' + (String(v) === String(now) ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
const LEN = [0, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 210, 240, 270, 300].map(m => [m, m ? mins(m) : 'No session']);
VIEW.settings = () => {
  const s = S.set, o = Plan.orderOf(ctxLite), f = wholePlan().forecast, ex = s.extra && Plan.extraOn(s, today()) ? s.extra : null, wd = [[1, 'M'], [2, 'T'], [3, 'W'], [4, 'T'], [5, 'F'], [6, 'S'], [0, 'S']];
  return topbar('Settings', f.syllabusEnd ? 'Syllabus ends ' + day(f.syllabusEnd) : '', 'plan') + '<div class="cols"><div><div class="sec"><h2>Exam and study days</h2></div><div class="card"><label class="f"><span>Exam date (assumed: GPSC has not announced the 2027 date)</span><input type="date" data-in="exam" value="' + s.exam + '" min="' + today() + '"></label><label class="f"><span>Plan starts on</span><input type="date" data-in="startD" value="' + s.start + '"></label><p style="font-weight:500;margin-bottom:.4rem;font-size:.9375rem">Study days</p><div class="daysel">' + wd.map(([n, l]) => '<button class="' + (s.days.includes(n) ? 'on' : '') + '" data-a="wd" data-n="' + n + '" aria-pressed="' + s.days.includes(n) + '" aria-label="' + DAY[n] + '">' + l + '</button>').join('') + '</div></div>' +
    '<div class="sec"><h2>Hours</h2></div><div class="card"><div class="two"><label class="f"><span>Morning from</span><input type="time" data-in="ses" data-s="m" value="' + s.m.start + '"></label><label class="f"><span>Length</span>' + sel('sesLen', s.m.min, LEN, 'data-s="m"') + '</label><label class="f"><span>Evening from</span><input type="time" data-in="ses" data-s="e" value="' + s.e.start + '"></label><label class="f"><span>Length</span>' + sel('sesLen', s.e.min, LEN, 'data-s="e"') + '</label></div><p class="sub">The last 25 minutes of each study day are for current affairs. On free days it is the only task.</p>' + (ex ? '<p style="margin-top:.75rem">Extra slot of ' + ex.min + ' min is on for ' + ex.days + ' study days. <button class="btn sm" data-a="noExtra">Remove it</button></p>' : '') + '</div>' +
    '<div class="sec"><h2>Holidays</h2></div><div class="list">' + s.holidays.slice().sort((a, b) => a.d < b.d ? -1 : 1).map(h => '<div class="li"><span class="grow"><b>' + esc(h.n || 'Holiday') + '</b><small>' + day(h.d, 'wd') + '</small></span><button class="ib" data-a="delHol" data-d="' + h.d + '" aria-label="Remove ' + esc(h.n) + '">' + I.x + '</button></div>').join('') + '<button class="li" data-a="addHol"><b style="color:var(--pri)">Add a holiday</b></button></div></div>' +
    '<div><div class="sec"><h2>Order and pace of subjects</h2></div><div class="list">' + o.map((sid, i) => '<div class="li" style="' + colour(sid) + ';padding-right:.25rem"><span class="dot"></span><b class="grow">' + SUBJ[sid].short + '</b><span style="width:6.2rem">' + sel('pace', (s.pace || {})[sid] || 'normal', [['fast', 'Fast'], ['normal', 'Normal'], ['slow', 'Slow']], 'data-sid="' + sid + '" aria-label="Pace of ' + SUBJ[sid].short + '"') + '</span><span class="row" style="gap:0"><button class="ib" data-a="move" data-sid="' + sid + '" data-n="-1" aria-label="Move ' + SUBJ[sid].short + ' up"' + (i ? '' : ' disabled style="opacity:.25"') + '>' + I.up + '</button><button class="ib" data-a="move" data-sid="' + sid + '" data-n="1" aria-label="Move ' + SUBJ[sid].short + ' down"' + (i < o.length - 1 ? '' : ' disabled style="opacity:.25"') + '>' + I.down + '</button></span></div>').join('') + '</div><p class="sub" style="margin:-.5rem 0 1rem">Fast is 0.75 of the reading time, Slow is 1.3. Video time stays the same.</p>' +
    '<div class="sec"><h2>What to study</h2></div><div class="list">' + toggle(s.highOnly, 'highOnly', 'High priority chapters only', 'Leaves out medium and low priority') + toggle(s.lite, 'lite', 'Short version of low priority chapters', 'Only one-liners and quiz') + (ALL.some(c => c.opt) ? toggle(s.optional, 'optional', 'Chapters outside the official syllabus', ALL.filter(c => c.opt).map(c => esc(c.t)).join(', ')) : '') + toggle(s.recall, 'recallOn', 'Daily recall, 10 minutes', 'Cards from finished chapters at the start of the evening') + '</div><div class="sec"><h2>Tests and screen</h2></div><div class="list">' + (STAGE2 ? toggle(s.guess, 'guess', 'Guess practice', 'Strike out options and mark Sure, 50-50 or Guess in mocks and mixed tests') : '') + (navigator.wakeLock ? toggle(s.awake, 'awake', 'Keep the screen on', 'While a timer or a test runs') : '') + '<div class="li"><b class="grow" style="font-weight:500">Hand for the Next button</b><span style="width:7rem">' + sel('hand', s.hand, [['right', 'Right'], ['left', 'Left']]) + '</span></div>' + (Math.min(screen.width, screen.height) >= 600 ? '<button class="li" data-a="splitHelp"><span class="grow"><b style="font-weight:500">Read beside the PDF</b><small>How to split the screen</small></span>' + I.next + '</button>' : '') + '</div></div></div>';
};
IN.exam = v => { if (v && v > S.set.start) setPlan({ exam: v }, 'Exam date changed'); else { toast('The exam must be after the start of the plan.'); render(); } };
IN.startD = v => { if (v && v < S.set.exam) setPlan({ start: v }, 'Start date changed'); else { toast('The plan must start before the exam.'); render(); } };
A.wd = d => { const n = +d.n, l = S.set.days.includes(n) ? S.set.days.filter(x => x !== n) : S.set.days.concat(n).sort(); if (!l.length) { toast('Keep at least one study day.'); return; } setPlan({ days: l }, 'Study days changed'); };
IN.ses = (v, d) => { if (!v) return; const o = Object.assign({}, S.set[d.s], { start: v }), a = d.s === 'm' ? o : S.set.m, b = d.s === 'e' ? o : S.set.e; if (a.min && b.min && Plan.hm(a.start) + a.min > Plan.hm(b.start)) { toast('Morning and evening overlap. Change the length or the time.'); render(); return; } setPlan({ [d.s]: o }, 'Time changed'); };
IN.sesLen = (v, d) => { const o = Object.assign({}, S.set[d.s], { min: +v }), a = d.s === 'm' ? o : S.set.m, b = d.s === 'e' ? o : S.set.e; if (a.min + b.min < 60) { toast('Plan at least one hour a day.'); render(); return; } if (a.min && b.min && Plan.hm(a.start) + a.min > Plan.hm(b.start)) { toast('Morning and evening overlap. Change the time first.'); render(); return; } setPlan({ [d.s]: o }, 'Hours changed'); };
A.noExtra = () => setPlan({ extra: null }, 'Extra slot removed');
A.delHol = d => setPlan({ holidays: S.set.holidays.filter(h => h.d !== d.d) }, 'Holiday removed');
A.addHol = () => sheet('Add a holiday', '<label class="f"><span>Date</span><input type="date" id="hd" value="' + Plan.addDays(today(), 1) + '"></label><label class="f"><span>Name</span><input type="text" id="hn" maxlength="40" placeholder="Family function"></label><button class="btn pri full" data-a="saveHol">Add holiday</button>');
A.saveHol = () => { const d = $('#hd').value, n = $('#hn').value.trim() || 'Holiday'; if (!d) return; closeSheet(); setPlan({ holidays: S.set.holidays.filter(h => h.d !== d).concat({ d, n }) }, 'Holiday added'); };
A.move = d => { const o = Plan.orderOf(ctxLite), i = o.indexOf(d.sid), j = i + +d.n; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setPlan({ order: o }, 'Order changed'); };
IN.pace = (v, d) => setPlan({ pace: Object.assign({}, S.set.pace, { [d.sid]: v }) }, 'Pace changed');
IN.highOnly = v => setPlan({ highOnly: v }); IN.lite = v => setPlan({ lite: v }); IN.optional = v => setPlan({ optional: v }); IN.recallOn = v => setPlan({ recall: v, recallFrom: v ? today() : null }, v ? 'Daily recall is on' : 'Daily recall is off');
const quiet = k => v => { S.set[k] = v; commit(); render(); }; IN.guess = quiet('guess'); IN.awake = quiet('awake'); IN.hand = quiet('hand');

/* ---------- Syllabus ---------- */
let find_ = '', filt = 'all';
const chRow = (c, cur) => { const on = Plan.chapterDone(S, c), n = Plan.stepsOf(c).filter(k => Plan.stepDone(S, c, k)).length; return '<div class="task' + (on ? ' done' : '') + '">' + bub(on, 'Chapter done: ' + c.t, 'data-a="chapter" data-id="' + c.id + '"') + '<a class="li' + (cur ? ' cur' : '') + '" href="' + to('ch', c.id) + '"' + (cur ? ' aria-current="page"' : '') + '><span class="grow"><b>' + esc(c.t) + '</b><small>' + mins(chMin(c)) + ', ' + chPages(c) + ' pages' + (on || !n ? '' : ', ' + n + ' of ' + Plan.stepsOf(c).length + ' steps') + '</small></span>' + (c.opt ? '<span class="tag">Optional</span>' : c.pr === 'high' ? '<span class="tag high">High</span>' : '') + '</a></div>'; };
function groups(l) { const g = []; l.forEach(c => { let x = g.find(y => y[0] === c.group); if (!x) g.push(x = [c.group, []]); x[1].push(c); }); return g; }
VIEW.syllabus = sid => {
  const q = find_.trim().toLowerCase(), ok = c => (filt === 'all' || (filt === 'left' ? !Plan.chapterDone(S, c) : filt === 'done' ? Plan.chapterDone(S, c) : c.pr === 'high')) && (!q || (c.t + ' ' + c.sub.join(' ') + ' ' + c.group).toLowerCase().includes(q)), done = doneChapters().length;
  const body = Plan.orderOf(ctxLite).map(id => { const s = SUBJ[id], l = s.chapters.filter(ok), left = s.chapters.filter(c => !Plan.chapterDone(S, c)).reduce((a, c) => a + chMin(c), 0); if (!l.length) return ''; const n = s.chapters.filter(c => Plan.chapterDone(S, c)).length;
    return '<details class="list" id="s-' + id + '"' + (q || sid === id ? ' open' : '') + '><summary style="' + colour(id) + '"><span class="dot"></span><span class="grow">' + s.name + '<small style="display:block;font-weight:400">' + n + ' of ' + s.chapters.length + ' done' + (left ? ', ' + hours(left) + ' left' : '') + '</small></span>' + I.down + '</summary>' + groups(l).map(([g, x]) => '<div><h3 style="padding:.9rem 1rem .2rem">' + esc(g) + '</h3>' + x.map(c => chRow(c)).join('') + '</div>').join('') + '</details>'; }).join('');
  return head('Syllabus', done + ' of ' + ALL.length + ' chapters done') + sylSeg('syllabus') + '<label style="display:block;margin-bottom:.75rem"><input type="search" data-in="find" value="' + esc(find_) + '" placeholder="Search chapters and topics" aria-label="Search chapters and topics"></label>' + seg([['all', 'All'], ['left', 'Left'], ['done', 'Done'], ['high', 'High priority']], filt, 'filt') + '<button class="btn full" data-a="ckEdit" style="margin-bottom:1rem">Edit what is done</button>' + (body ? '<div class="syl">' + body + '</div>' : '<p class="empty">No chapter matches. Try a shorter word or another filter.</p>');
};
AFTER.syllabus = sid => { if (sid && !AFTER.syllabus.seen) { const e = $('#s-' + sid); if (e) { e.open = true; setTimeout(() => e.scrollIntoView({ block: 'start' }), 0); } } AFTER.syllabus.seen = sid; if (find_) $$('.syl details').forEach(e => { e.open = true; }); };
IN.find = v => { find_ = v; render(); }; A.filt = d => { filt = d.v; render(); };

/* ---------- Chapter ---------- */
const TAB = { w: 'Watch', r: 'Read', n: 'One-liners', q: 'Quiz' }, tabsOf = c => { const s = Plan.stepsOf(c); return s.length ? s : ['r']; };
const placeOf = cid => S.place[cid] || {};
const setPlace = (cid, x) => { S.place[cid] = Object.assign({}, S.place[cid], x, { t: Date.now() }); };
const nextTab = c => { const p = placeOf(c.id).tab, l = tabsOf(c); return p && l.includes(p) && !Plan.stepDone(S, c, p) ? p : l.find(k => !Plan.stepDone(S, c, k)) || l[0]; };
let vidOn = '', nMode = 'list', starOnly = false, cardI = 0;
VIEW.ch = (cid, tab) => {
  const c = CH[cid]; if (!c) return topbar('Chapter', '', 'syllabus') + '<p class="empty">This chapter is not in the syllabus any more.</p>';
  const s = SUBJ[c.sid], l = tabsOf(c); if (!l.includes(tab)) tab = nextTab(c); VIEW.ch.tab = tab; const pre = s.chapters[c.i - 1], nxt = s.chapters[c.i + 1], on = Plan.stepDone(S, c, tab), it = stepItem(cid, tab), after = l[l.indexOf(tab) + 1];
  const lab = on ? (after ? 'Go to ' + TAB[after] : nxt ? 'Next chapter' : 'Back to Today') : tab === 'q' ? 'Start the quiz' : (it && it.kind === 'read' && it.n > 1 ? 'Part ' + it.k + ' is read' : { w: 'Watched', r: 'Read it', n: 'I know these' }[tab]) + (it && !it.final ? ' for today' : '');
  return topbar(s.name, 'Chapter ' + (c.i + 1) + ' of ' + s.chapters.length, 'syllabus', chipT()) + '<div class="pane" style="' + colour(c.sid) + '"><aside class="side list" aria-label="Chapters of ' + s.name + '">' + s.chapters.map(x => chRow(x, x.id === cid)).join('') + '</aside><article><h1>' + esc(c.t) + '</h1><p class="sub" style="margin:.4rem 0 .75rem">' + mins(chMin(c)) + ' in all, ' + chPages(c) + ' pages <span class="tag ' + c.pr + '">' + PR[c.pr] + ' priority</span></p>' +
    '<div class="steps" role="tablist">' + l.map((k, i) => { const d = Plan.stepDone(S, c, k); return '<button role="tab" aria-selected="' + (k === tab) + '" class="' + (k === tab ? 'on' : '') + '" data-a="tab" data-id="' + cid + '" data-t="' + k + '"><i class="' + (d ? 'on' : '') + '">' + (d ? I.tick : i + 1) + '</i>' + TAB[k] + '</button>'; }).join('') + '</div>' + l.map(k => '<section' + (k === tab ? '' : ' hidden') + ' data-tab="' + k + '">' + PANEL[k](c, k === tab) + '</section>').join('') +
    aiRow(c, tab) + '<div class="sec"><h2>My notes</h2></div><textarea data-in="note" data-id="' + cid + '" placeholder="Write what you want to remember" aria-label="My notes">' + esc(S.notes[cid] || '') + '</textarea><div class="btns" style="margin:1.25rem 0">' + (on ? '<button class="btn sm" data-a="stepOff" data-id="' + cid + '" data-t="' + tab + '">Mark ' + TAB[tab] + ' as not done</button>' : '') + (pre ? '<a class="btn sm" href="' + to('ch', pre.id) + '">' + I.back + 'Previous chapter</a>' : '') + (nxt ? '<a class="btn sm" href="' + to('ch', nxt.id) + '">Next chapter' + I.next + '</a>' : '') + '</div></article></div>' +
    '<div class="act">' + (tab === 'q' && !on ? '<button class="btn" data-a="stepDone" data-id="' + cid + '" data-t="q">Mark done</button>' : '') + '<button class="btn pri" data-a="' + (on ? 'onward' : tab === 'q' ? 'chQuiz' : 'stepDone') + '" data-id="' + cid + '" data-t="' + tab + '">' + lab + '</button></div>';
};
const min_ = m => m ? m + ' min' : '';
const PANEL = {
  w(c) {
    const v = c.vid[0], id = v && (/[?&]v=([\w-]{11})/.exec(v.u) || [])[1], find = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(c.ytq);
    return (id ? '<div class="vid" data-keep="v' + id + (vidOn === id ? '1' : '0') + '">' + (vidOn === id ? '<iframe src="https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0" title="' + esc(v.t) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>' : '<button data-a="play" data-id="' + id + '"><i>' + I.play + '</i>Play here</button>') + '</div><h3>' + esc(v.t) + '</h3><p class="sub" style="margin:.2rem 0 .75rem">' + [esc(v.ch), esc(v.lang), min_(v.min) + (v.mk === 'estimate' ? ' (estimated)' : '')].filter(Boolean).join(', ') + '</p>' : note('', v ? esc(v.t) : 'No single video covers this chapter well. Search YouTube and pick one of 20 to 40 minutes.')) +
      '<div class="btns" style="margin-bottom:1rem">' + (v ? '<a class="btn sm" href="' + link(v.u) + '" target="_blank" rel="noopener">' + I.out + 'Open in YouTube</a>' : '') + '<a class="btn sm" href="' + esc(find) + '" target="_blank" rel="noopener">' + I.search + 'Search YouTube</a></div>' + c.vid.slice(1).map(x => '<a class="li card" href="' + link(x.u) + '" target="_blank" rel="noopener"><span class="grow"><b>' + esc(x.t) + '</b><small>' + [esc(x.ch), esc(x.lang), min_(x.min)].filter(Boolean).join(', ') + '</small></span>' + I.out + '</a>').join('') + '<div class="card"><h3 style="margin-bottom:.4rem">Topics to cover</h3><ul class="subs">' + c.sub.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
  },
  r(c) {
    const it = stepItem(c.id, 'r');
    return (it && it.n > 1 ? note('ok', 'Today: part ' + it.k + ' of ' + it.n + (it.pg ? ', pages about ' + it.pg[0] + ' to ' + it.pg[1] : '') + ', ' + mins(it.piece)) : '') + (c.how ? '<div class="card"><h3 style="margin-bottom:.35rem">How to read</h3><p>' + esc(c.how) + '</p></div>' : '') +
      c.read.map((r, i) => '<div class="card src"><h3>' + (c.read.length > 1 ? (i + 1) + '. ' : '') + esc(r.n) + '</h3><p><b style="font-weight:500">What to read:</b> ' + esc(r.what || 'All of it.') + '</p><p class="sub">' + (r.pages ? r.pages + ' pages, ' + (r.pc === 'counted' ? 'counted' : 'estimated') + ', about ' + mins(Math.max(5, Math.round(c.time.read * r.pages / Math.max(1, chPages(c)) / 5) * 5)) : '') + (r.tag ? ' <span class="tag">' + esc(r.tag) + '</span>' : '') + '</p><div class="btns"><a class="btn pri sm" href="' + link(r.u) + '" target="_blank" rel="noopener">' + I.out + 'Open</a>' + (STAGE2 && Math.min(screen.width, screen.height) >= 600 ? '<button class="btn sm" data-a="beside" data-id="' + c.id + '">' + I.split + 'Read beside PDF</button>' : '') + '</div></div>').join('') + pageBox(c.id);
  },
  n(c) {
    const f = full(c.id); if (!f) return need(c.sid) ? '' : waiting(c.sid);
    const key = t => c.id + ':' + lineId(t), all = f.notes.map(t => [t, key(t)]), l = starOnly ? all.filter(x => S.star[x[1]]) : all, st = all.filter(x => S.star[x[1]]).length; cardI = Math.min(cardI, Math.max(0, l.length - 1));
    const star = k => '<button class="ib star ' + (S.star[k] ? 'on' : '') + '" data-a="star" data-k="' + k + '" data-id="' + c.id + '" aria-label="Star" aria-pressed="' + !!S.star[k] + '">' + I.star + '</button>';
    const body = !l.length ? '<p class="empty">No starred lines here yet. Tap the star next to a line.</p>' : nMode === 'card' ? '<div class="card" style="padding:0"><div class="flash" data-a="reveal" id="fc" data-n="' + cardI + '"><p>' + blanks(l[cardI][0]) + '</p></div><div class="row" style="border-top:1px solid var(--line);padding:.25rem">' + '<button class="ib" data-a="card" data-n="-1" aria-label="Card before"' + (cardI ? '' : ' disabled style="opacity:.25"') + '>' + I.back + '</button><span class="grow muted" style="text-align:center">' + (cardI + 1) + ' of ' + l.length + '</span>' + star(l[cardI][1]) + '<button class="ib" data-a="card" data-n="1" aria-label="Next card"' + (cardI < l.length - 1 ? '' : ' disabled style="opacity:.25"') + '>' + I.next + '</button></div></div><p class="sub" style="margin-bottom:1rem">Tap the card to show the hidden words.</p>' : '<div class="list lines">' + l.map(([t, k]) => '<div class="ol"><p>' + (nMode === 'hide' ? blanks(t) : esc(t)) + '</p>' + star(k) + '</div>').join('') + '</div>';
    return seg([['list', 'List'], ['hide', 'Hide words'], ['card', 'Cards']], nMode, 'nMode') + (st || starOnly ? '<button class="chip ' + (starOnly ? 'on' : '') + '" data-a="starOnly" style="margin-bottom:.75rem">Starred only (' + st + ')</button>' : '') + body + (f.traps.length ? '<div class="sec"><h2>Easy to mix up</h2></div>' + f.traps.map(t => '<p class="trap">' + esc(t) + '</p>').join('') : '');
  },
  q(c) {
    const l = Object.values(S.att).filter(a => a.kind === 'chapter' && a.cids[0] === c.id).sort((a, b) => b.t - a.t), o = Object.values(S.open).find(q => q.kind === 'chapter' && q.cids[0] === c.id), w = Object.values(S.wrong).filter(q => q.cid === c.id).length;
    return '<div class="card"><h3>' + plural(c.nq, 'question') + ' on this chapter</h3><p class="muted" style="margin:.35rem 0 .9rem">GPSC style. Right +1, wrong -0.3, E costs nothing.</p><div class="btns">' + (o ? '<button class="btn pri" data-a="resume" data-id="' + o.id + '">Continue at question ' + (o.cur + 1) + '</button>' : '<button class="btn pri" data-a="chQuiz" data-id="' + c.id + '">Start the quiz</button>') + (w ? '<button class="btn" data-a="mistakes" data-cid="' + c.id + '">Practise ' + plural(w, 'mistake') + '</button>' : '') + '</div></div>' + pyqCard(c.id) + (l.length ? '<div class="sec"><h2>Your results</h2></div><div class="list">' + l.slice(0, 5).map(attRow).join('') + '</div>' : '') + aiQuizzes(c.id);
  }
};
const pageBox = cid => '<label class="card row"><span class="grow"><b style="font-weight:500">Stopped at page</b><small style="display:block">Shown on Today when you come back</small></span><input type="text" inputmode="numeric" maxlength="6" style="width:5.5rem" data-in="stopped" data-id="' + cid + '" value="' + esc(placeOf(cid).pg || '') + '"></label>';
IN.stopped = (v, d) => { setPlace(d.id, { pg: v.trim().slice(0, 6) }); later(); };
IN.note = (v, d) => { if (v) S.notes[d.id] = v; else delete S.notes[d.id]; later(); };
A.tab = d => { setPlace(d.id, { tab: d.t }); commit(); const y = scrollY; history.replaceState(history.state, '', to('ch', d.id, d.t)); render(); const e = $('.steps'); if (e && y > e.offsetTop) scrollTo(0, Math.max(0, e.offsetTop - 60)); };
A.play = d => { vidOn = d.id; render(); };
A.nMode = d => { nMode = d.v; cardI = 0; render(); }; A.starOnly = () => { starOnly = !starOnly; cardI = 0; render(); }; A.card = d => { cardI += +d.n; $$('.hid.open').forEach(e => e.classList.remove('open')); render(); };
A.star = d => { if (S.star[d.k]) delete S.star[d.k]; else S.star[d.k] = { t: Date.now(), cid: d.id }; commit(); render(); };
A.word = (d, el) => el.classList.toggle('open');
A.reveal = (d, el) => { const l = $$('.hid', el), open = l.every(x => x.classList.contains('open')); l.forEach(x => x.classList.toggle('open', !open)); };
A.stepDone = d => { const c = CH[d.id], part = stepItem(d.id, d.t); stepDone(d.id, d.t); if (part && Plan.stepDone(S, c, d.t) === false) return; const l = tabsOf(c), n = l[l.indexOf(d.t) + 1]; if (n && !sheets.length) A.tab({ id: d.id, t: n }); };
A.stepOff = d => stepOff(d.id, d.t);
A.onward = d => { const c = CH[d.id], l = tabsOf(c), n = l[l.indexOf(d.t) + 1], x = SUBJ[c.sid].chapters[c.i + 1]; if (n) A.tab({ id: d.id, t: n }); else if (x) go('ch', x.id); else go('today'); };
A.chQuiz = d => startTest({ kind: 'chapter', cid: d.id });
SCROLL.ch = (cid, tab) => { const p = placeOf(cid); return p.y && (!tab || p.tab === tab) ? p.y : 0; };
let scT = 0; addEventListener('scroll', () => { if (route[0] !== 'ch' || !CH[route[1]]) return; clearTimeout(scT); scT = setTimeout(() => { if (route[0] === 'ch' && CH[route[1]]) { setPlace(route[1], { y: Math.round(scrollY), tab: VIEW.ch.tab }); commit(); } }, 700); }, { passive: true });

/* hide the words a question would ask for: numbers first, then names */
function blanks(t) {
  const m = [], add = (re, w) => { let x; while ((x = re.exec(t))) if (x.index > 0 || w) m.push([x.index, x[0].length, w]); };
  add(/(?:Rs\.? ?)?\d[\d,.]*(?:[-–/]\d+)*(?:\s?(?:%|per cent|lakh crore|crore|lakh|km|MW|GW|BC|BCE|CE|AD)(?![a-z]))?/g, 1); add(/[A-Z][\w'’-]+(?:\s(?:of |ki |ka |e )?[A-Z][\w'’.-]+)*/g, 0);
  const pick = []; m.filter(x => !(x[2] === 0 && /[.:]\s*$/.test(t.slice(0, x[0])))).sort((a, b) => b[2] - a[2] || b[1] - a[1]).forEach(x => { if (pick.length < 3 && !pick.some(y => x[0] < y[0] + y[1] && y[0] < x[0] + x[1])) pick.push(x); });
  if (!pick.length) { const w = t.lastIndexOf(' ', t.length - 6); pick.push([w + 1, t.length - w - 1]); }
  let out = '', p = 0; pick.sort((a, b) => a[0] - b[0]).forEach(x => { out += esc(t.slice(p, x[0])) + '<span class="hid" role="button" tabindex="0" data-a="word">' + esc(t.slice(x[0], x[0] + x[1])) + '</span>'; p = x[0] + x[1]; }); return out + esc(t.slice(p));
}
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('hid')) { e.preventDefault(); e.target.click(); } });

/* ---------- beside the PDF: only what is needed, for half a screen ---------- */
A.beside = d => { if (S.ui.split) { go('beside', d.id); return; } S.ui.split = 1; commit(); splitHelp(d.id); };
function splitHelp(cid) { sheet('Use half the screen', '<ol class="subs" style="margin-bottom:1rem"><li>Open the PDF with the Open button. It opens in Chrome or your PDF app.</li><li>Open recent apps, tap the icon above the PDF and choose "Split screen".</li><li>Choose this app for the other half and drag the line until the PDF is wide enough.</li></ol>' + (cid ? '<button class="btn pri full" data-a="go" data-to="beside/' + cid + '">Open the narrow view</button>' : '')); }
A.splitHelp = () => splitHelp('');
VIEW.beside = cid => {
  const c = CH[cid]; if (!c) return VIEW.syllabus(); const it = stepItem(cid, 'r'), T = S.timer && S.timer.cid === cid ? S.timer : null, on = Plan.stepDone(S, c, 'r');
  return '<div class="row"><h1 class="grow">' + esc(c.t) + '</h1><button class="btn sm" data-a="back" data-to="ch/' + cid + '/r">Exit</button></div><div class="row"><span class="clock grow">' + (T ? clockOf(T) : '00:00') + '</span><button class="btn sm" data-a="' + (T ? 'pause' : 'besideStart') + '" data-id="' + cid + '">' + (T && T.run ? I.pause + 'Pause' : I.play + (T ? 'Go on' : 'Start')) + '</button></div><div><b>' + (it && it.pg && it.n > 1 ? 'Part ' + it.k + ' of ' + it.n + ', pages about ' + it.pg[0] + ' to ' + it.pg[1] : chPages(c) + ' pages') + '</b>' + c.read.map(r => '<p class="sub" style="margin-top:.25rem">' + esc(r.what || r.n) + '</p>').join('') + '</div><label class="row"><span class="grow" style="font-weight:500">Stopped at page</span><input type="text" inputmode="numeric" maxlength="6" style="width:5.5rem" data-in="stopped" data-id="' + cid + '" value="' + esc(placeOf(cid).pg || '') + '"></label><textarea data-in="note" data-id="' + cid + '" placeholder="Quick note, saved in this chapter" aria-label="Quick note">' + esc(S.notes[cid] || '') + '</textarea><button class="btn pri full" data-a="besideDone" data-id="' + cid + '"' + (on ? ' disabled' : '') + '>' + (on ? 'Read' : it && it.n > 1 ? 'Part ' + it.k + ' is read' : 'Done') + '</button>';
};
A.besideStart = d => { startTimer(stepItem(d.id, 'r') || { id: d.id + '|r1/1', kind: 'read', cid: d.id, piece: CH[d.id].time.read }); };
A.besideDone = d => stepDone(d.id, 'r');

/* ---------- recall ---------- */
let rc = null;
VIEW.recall = () => {
  const l = recallList(), d = today(), sids = [...new Set(l.map(x => CH[x.cid].sid))]; if (!sids.every(s => BANK[s] || bankBad[s])) { sids.forEach(need); return topbar('Recall', '', 'today') + waiting(''); }
  if (!rc || rc.d !== d || rc.stop) {
    const content = cid => { const f = full(cid); if (!f) return null; const card = t => ({ id: cid + ':' + lineId(t), text: t }); return { quiz: Object.values(S.wrong).filter(q => q.cid === cid).map(q => ({ id: Store.qid(q), q })), star: f.notes.filter(t => S.star[cid + ':' + lineId(t)]).map(card), lines: f.notes.concat(f.traps).map(card) }; };
    const lookup = (id, cid) => { const f = full(cid), w = S.wrong[id]; if (w) return { id, cid, q: w }; const t = f && f.notes.concat(f.traps).find(x => cid + ':' + lineId(x) === id); return t ? { id, cid, text: t } : null; };
    let list = Recall.pick(S.card, l, d, content, lookup), extra = false; if (!list.length) { const cur = subjectNow(), c = cur && SUBJ[cur].chapters.find(x => S.ch[x.id]) || (cur && SUBJ[cur].chapters[0]), f = c && full(c.id); if (c && !f && !bankBad[c.sid]) { need(c.sid); return topbar('Recall', '', 'today') + waiting(c.sid); } if (f) { list = f.notes.slice(0, 10).map(t => ({ id: c.id + ':' + lineId(t), cid: c.id, text: t })); extra = true; } }
    rc = { d, list, i: 0, knew: 0, pick: null, extra };
  }
  const n = rc.list.length, it = items().find(i => (i.kind === 'recall' || i.kind === 'cards') && !isDone(i)); if (!n) return topbar('Recall', '', 'today') + '<p class="empty">Cards appear here when you finish your first chapters.</p>';
  if (rc.i >= n) return topbar('Recall', '', 'today') + '<div class="card" style="text-align:center;padding:2rem 1rem"><p class="score">' + rc.knew + ' of ' + n + '</p><p class="muted" style="margin:.5rem 0 1.25rem">known. The others come back tomorrow, then after 3 and 10 days.</p>' + (it ? '<button class="btn pri" data-a="tickGo" data-k="' + at(it) + '">Mark as done</button>' : '<button class="btn pri" data-a="go" data-to="today">Back to Today</button>') + '</div>';
  const c = rc.list[rc.i], q = c.q;
  return topbar('Recall', (rc.i + 1) + ' of ' + n + ', ' + esc(CH[c.cid].t), 'today', chipT()) + (q ? '<p class="qt">' + askText(q.q) + '</p><div class="opts" style="margin:0">' + q.o.map((o, i) => '<button class="opt ' + (rc.pick == null ? '' : i === q.a ? 'right' : i === rc.pick ? 'wrong' : '') + '" data-a="rcPick" data-n="' + i + '"' + (rc.pick == null ? '' : ' disabled') + '><i>' + 'ABCD'[i] + '</i><span>' + esc(o) + '</span></button>').join('') + '</div>' + (rc.pick == null ? '' : '<p class="exp">' + esc(q.e) + '</p>') : '<div class="card"><div class="flash" data-a="reveal" data-n="' + rc.i + '"><p>' + blanks(c.text) + '</p></div></div><p class="sub">Tap the card to check, then say if you knew it.</p>') +
    '<div class="act">' + (q ? (rc.pick == null ? '<button class="btn" data-a="rcAns" data-v="0">I do not know</button>' : '<button class="btn pri" data-a="rcAns" data-v="' + (rc.pick === q.a ? 1 : 0) + '">Next</button>') : '<button class="btn" data-a="rcAns" data-v="0">Forgot</button><button class="btn pri" data-a="rcAns" data-v="1">Knew</button>') + '</div>';
};
A.rcPick = d => { rc.pick = +d.n; render(); };
A.rcAns = d => { const c = rc.list[rc.i], v = d.v === '1'; if (!rc.extra) Recall.answer(S.card, c, v, today(), !finishedOn(CH[c.cid])); if (v) rc.knew++; rc.i++; rc.pick = null; $$('.hid.open').forEach(e => e.classList.remove('open')); commit(); render(); scrollTo(0, 0); };
A.tickGo = d => { tick(find(d.k)); go('today'); };

/* ---------- all one-liners of a subject, or of weak chapters ---------- */
VIEW.review = sid => {
  const weak = sid === 'weak', w = weak ? stats().weak.map(x => CH[x.k]).filter(Boolean).slice(0, 8) : null, l = weak ? (w.length ? w : ALL.filter(c => Plan.chapterDone(S, c) && c.pr === 'high').slice(0, 8)) : (SUBJ[sid] ? SUBJ[sid].chapters : []), sids = [...new Set(l.map(c => c.sid))]; if (!l.length) return topbar('Revision', '', 'today') + '<p class="empty">Weak chapters show up after a few quizzes.</p>';
  if (!sids.every(s => need(s))) return topbar('Revision', '', 'today') + waiting(sids.find(s => bankBad[s]) || sids[0]);
  return topbar(weak ? 'Weak chapters' : esc(SUBJ[sid].name), 'One-liners', 'today', chipT()) + seg([['list', 'List'], ['hide', 'Hide words']], nMode === 'card' ? 'hide' : nMode, 'nMode') + l.map((c, i) => '<details class="list"' + (i ? '' : ' open') + '><summary><span class="grow">' + esc(c.t) + '</span>' + I.down + '</summary><div class="lines">' + full(c.id).notes.map(t => '<div class="ol"><p>' + (nMode === 'list' ? esc(t) : blanks(t)) + '</p></div>').join('') + full(c.id).traps.map(t => '<div class="ol"><p class="trap" style="margin:0">' + esc(t) + '</p></div>').join('') + '</div></details>').join('') + '<div class="act"><button class="btn pri" data-a="reviewTest" data-sid="' + sid + '">' + (weak ? 'Quiz on these chapters' : 'Start the 30-question test') + '</button></div>';
}; HOME.review = 'today'; FOCUS.review = 1;
A.reviewTest = d => d.sid === 'weak' ? startTest({ kind: 'weak', n: 30 }) : startTest({ kind: 'subject', sid: d.sid, n: 30 });
