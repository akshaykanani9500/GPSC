/* Exams written by Gemini, and the questions of his own previous papers, chapter by chapter. */
'use strict';
/* ---------- make an exam ---------- */
const XT = { fact: ['Direct facts', 'direct facts'], state: ['Statements', '"which statements are correct" with numbered statements'], match: ['Match the pairs', 'match the pairs'], reason: ['Assertion and reason', 'assertion and reason'], order: ['Order in time', 'order in time'] };
const XL = { easy: 'easy, basic facts', mix: '30% easy, 50% medium, 20% hard', hard: 'hard, as in the most difficult GPSC papers' };
let xf = { all: true, cids: {}, n: 50, level: 'mix', time: 'exam', types: ['fact', 'state', 'match', 'reason', 'order'] };
const EX = { id: '', stop: null, say: '', err: '' };
const exams = () => Object.values(S.aiq).filter(r => r.key === 'exam').sort((a, b) => b.t - a.t);
const xLeft = r => (r.todo || []).reduce((a, b) => a + b.reduce((x, y) => x + y[1], 0), 0);
VIEW.exammake = () => {
  const on = Object.keys(xf.cids).filter(k => xf.cids[k]).length, l = exams();
  return topbar('Make an exam with Gemini', '', 'tests') + (l.length ? '<div class="sec"><h2>Your exams</h2></div>' + l.map(examCard).join('') : '') + '<div class="sec"><h2>New exam</h2></div><div class="card"><h3 style="margin-bottom:.6rem">What to ask</h3>' + seg([['1', 'Whole syllabus'], ['0', 'I choose']], xf.all ? '1' : '0', 'xAll') + (xf.all ? '<p class="muted" style="margin-bottom:1rem">Every subject by its weight in the GPSC paper, with current affairs.</p>' : '<button class="btn full" data-a="xPick" style="margin-bottom:1rem">' + (on ? plural(on, 'chapter') + ' chosen. Change' : 'Choose subjects or chapters') + '</button>') +
    '<div class="two"><label class="f"><span>Questions</span>' + sel('xn', xf.n, [10, 20, 30, 50, 100, 150, 200].map(n => [n, n])) + '</label><label class="f"><span>Level</span>' + sel('xlevel', xf.level, [['easy', 'Easy'], ['mix', 'As in GPSC'], ['hard', 'Hard']]) + '</label><label class="f"><span>Time</span>' + sel('xtime', xf.time, [['exam', 'Exam speed'], ['slow', 'Slower, 75 s'], ['none', 'No limit']]) + '</label><label class="f"><span>Language</span>' + sel('lang', S.set.lang, LANGS) + '</label></div><h3 style="margin-bottom:.6rem">Question types</h3><div class="btns fit" style="margin-bottom:1.1rem">' + Object.keys(XT).map(k => '<button class="chip ' + (xf.types.includes(k) ? 'on' : '') + '" aria-pressed="' + xf.types.includes(k) + '" data-a="xType" data-k="' + k + '">' + XT[k][0] + '</button>').join('') + '</div><button class="btn pri full" data-a="xMake"' + (!xf.all && !on ? ' disabled' : '') + '>' + I.spark + 'Make the exam</button></div><p class="sub">Gemini writes about 10 questions at a time, then checks the answers a second time. You can start after the first 10. Keep the app open while it writes. Marked "AI" in your results, because AI can be wrong. The built-in mock needs no key.</p>';
}; HOME.exammake = 'tests';
const examCard = r => {
  const run = EX.id === r.id, left = xLeft(r), op = Object.values(S.open).find(q => q.exam === r.id);
  return '<div class="card"><h3>' + esc(r.title) + '</h3><p class="muted" style="margin:.2rem 0 .6rem"><span class="tag high">AI</span> ' + (left ? r.qs.length + ' of ' + r.want + ' ready' : plural(r.qs.length, 'question') + ' ready') + ', ' + ago(r.t) + '</p>' + (left ? '<div class="meter" role="img" aria-label="' + r.qs.length + ' of ' + r.want + '" style="margin-bottom:.75rem"><i style="width:' + Math.min(100, r.qs.length * 100 / r.want) + '%"></i></div>' : '') + (run ? '<p class="row" style="margin-bottom:.75rem"><span class="spin"></span><span>' + esc(EX.say || 'Gemini is writing') + '</span></p>' : EX.err && left && EX.last === r.id ? note('bad', esc(EX.err)) : '') +
    '<div class="btns">' + (r.qs.length ? '<button class="btn pri" data-a="xStart" data-id="' + r.id + '">' + (op ? 'Continue' : 'Start') + '</button>' : '') + (run ? '<button class="btn" data-a="xStop">Stop writing</button>' : left ? '<button class="btn" data-a="xGo" data-id="' + r.id + '">Write the rest</button>' : '') + (run ? '' : '<button class="btn" data-a="xDel" data-id="' + r.id + '">Delete</button>') + '</div></div>';
};
A.xAll = d => { xf.all = d.v === '1'; render(); }; IN.xn = v => { xf.n = +v; }; IN.xlevel = v => { xf.level = v; }; IN.xtime = v => { xf.time = v; };
A.xType = d => { const l = xf.types.includes(d.k) ? xf.types.filter(x => x !== d.k) : xf.types.concat(d.k); if (!l.length) { toast('Keep at least one type.'); return; } xf.types = l; render(); };
const pickHtml = () => D.subjects.map(s => { const n = s.chapters.filter(c => xf.cids[c.id]).length; return '<details class="list" data-sid="' + s.id + '"><summary style="' + colour(s.id) + '"><span class="dot"></span><span class="grow">' + s.name + (n ? '<small style="display:block;font-weight:400">' + n + ' chosen</small>' : '') + '</span>' + I.down + '</summary><div class="li"><button class="btn sm full" data-a="xSub" data-sid="' + s.id + '">' + (n === s.chapters.length ? 'Clear' : 'Whole subject') + '</button></div>' + s.chapters.map(c => '<button class="li ck" role="checkbox" aria-checked="' + !!xf.cids[c.id] + '" data-a="xCh" data-id="' + c.id + '"><span class="bub ' + (xf.cids[c.id] ? 'on' : '') + '"><i>' + I.tick + '</i></span><span class="grow">' + esc(c.t) + '</span></button>').join('') + '</details>'; }).join('') + '<button class="btn pri full" data-a="closeSheet">Done</button>';
A.xPick = () => sheet('Choose chapters', pickHtml(), { onclose: () => render() });
const repick = () => { const b = $('.sheet-b'), t = document.createElement('div'); t.className = 'sheet-b'; t.innerHTML = pickHtml(); morph(b, t); };
A.xCh = d => { xf.cids[d.id] = !xf.cids[d.id]; repick(); }; A.xSub = d => { const l = SUBJ[d.sid].chapters, on = !l.every(c => xf.cids[c.id]); l.forEach(c => { xf.cids[c.id] = on; }); repick(); };

function planExam() { // how many from which chapter, cut into batches of about 10
  const W = { high: 3, medium: 2, low: 1 }, want = {}, put = (list, n) => { // weights: random draw without too many from one chapter
    let left = n; while (left > 0) { const l = list.map(c => [c, (W[c.pr] || 2) / (1 + (want[c.id] || 0) * 1.5) * (0.6 + Math.random())]).sort((a, b) => b[1] - a[1]); l.slice(0, Math.min(left, Math.max(1, Math.ceil(list.length / 2)))).forEach(([c]) => { want[c.id] = (want[c.id] || 0) + 1; left--; }); }
  };
  if (xf.all) { const parts = D.subjects.map(s => [s.chapters.filter(c => !c.opt), s.weight]).concat([[[{ id: 'ca', pr: 'high' }], NEWS.idx ? D.ca.weight : 0]]), sum = parts.reduce((a, p) => a + p[1], 0); let used = 0; const n = parts.map(p => { const x = Math.floor(xf.n * p[1] / sum); used += x; return x; }); parts.map((p, i) => [xf.n * p[1] / sum % 1, i]).sort((a, b) => b[0] - a[0]).slice(0, xf.n - used).forEach(x => n[x[1]]++); parts.forEach((p, i) => { if (n[i]) put(p[0], n[i]); }); }
  else put(ALL.filter(c => xf.cids[c.id]), xf.n);
  const todo = []; let cur = [], k = 0; shuffle(Object.keys(want)).forEach(id => { let n = want[id]; while (n > 0) { const x = Math.min(n, 10 - k); cur.push([id, x]); k += x; n -= x; if (k === 10) { todo.push(cur); cur = []; k = 0; } } }); if (cur.length) todo.push(cur); return todo;
}
A.xMake = () => {
  if (needKey()) return; if (EX.id) { toast('One exam is being written now.'); return; }
  const id = uid(), ch = Object.keys(xf.cids).filter(k => xf.cids[k]), sids = [...new Set(ch.map(k => CH[k].sid))], name = xf.all ? 'Whole syllabus' : ch.length === 1 ? CH[ch[0]].t : sids.map(sName).slice(0, 3).join(', ') + (sids.length > 3 ? ' and more' : '');
  S.aiq[id] = { id, t: Date.now(), m: Date.now(), key: 'exam', title: name + ', ' + xf.n + ' questions', qs: [], want: xf.n, todo: planExam(), extra: 0, spec: { level: xf.level, types: xf.types.slice(), time: xf.time, lang: S.set.lang } }; commit(); render(); scrollTo(0, 0); writeExam(id);
};
A.xGo = d => { if (needKey()) return; if (EX.id) { toast('One exam is being written now.'); return; } writeExam(d.id); }; A.xStop = () => { if (EX.stop) EX.stop.abort(); };
A.xDel = d => ask('Delete this exam?', 'Its questions are deleted. Results you already have stay.', [['Delete', 1, 'bad'], ['Keep', 0]]).then(v => { if (v) { delete S.aiq[d.id]; commit(); render(); } });
A.xStart = d => {
  const r = S.aiq[d.id], op = Object.values(S.open).find(q => q.exam === r.id); if (op) { go('quiz', op.id); return; }
  startTest({ kind: 'ready', as: 'ai', title: r.title, qs: r.qs, exam: r.id, cids: [], limit: r.spec.time === 'none' ? 0 : Math.max(5, Math.round((xLeft(r) && EX.id === r.id ? r.want : r.qs.length) * (r.spec.time === 'slow' ? 75 : 54) / 60)) });
};
const LANGQ = { en: 'Write in simple English.', gu: 'Write the questions and options in simple Gujarati (Gujarati script), names and terms also in English in brackets.', mix: 'Write the questions in Gujarati script with common English words, as students in Gujarat speak.' };
const wordSet = t => new Set(plain(t).replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(w => w.length > 3));
const near = (a, b) => { let n = 0; a.forEach(w => { if (b.has(w)) n++; }); return a.size > 3 && n / (a.size + b.size - n) > 0.75; };
const examNow = () => { if (['exammake', 'tests'].includes(route[0]) && !sheets.length) render(); };
async function writeExam(id) {
  EX.id = EX.last = id; EX.err = ''; EX.say = ''; EX.stop = new AbortController(); awake(); examNow(); const rec = () => S.aiq[id];
  try {
    while (rec() && xLeft(rec())) {
      const r = rec(), b = r.todo[0], list = []; EX.say = 'Gemini is writing question ' + (r.qs.length + 1) + ' and the next ones'; examNow();
      for (const [cid, n] of b) { if (cid === 'ca') { const days = NEWS.idx ? NEWS.idx.days.slice(0, 15).map(x => x.d) : [], l = (await Promise.allSettled(shuffle(days).slice(0, 4).map(dayFile))).filter(x => x.value).flatMap(x => x.value.items); list.push({ id: cid, n, subject: 'Current affairs', t: 'News of the last weeks. Use only these facts', notes: shuffle(l).slice(0, 14).map(i => i.one + ' (' + (i.facts || []).join('; ') + ')') }); } else { const c = await aboutCh(cid); list.push({ id: cid, n, subject: c.subject, t: c.t, sub: c.sub, notes: shuffle(c.notes).slice(0, 8) }); } }
      const old = r.qs.concat(b.flatMap(([c]) => (full(c) || { quiz: [] }).quiz), exams().filter(x => x.id !== id).flatMap(x => x.qs.filter(q => b.some(([c]) => c === q.cid)))), sets = old.map(q => wordSet(q.q));
      const got = await ai.batch({ prompt: AI.P.exam({ list: list.map((c, i) => Object.assign({}, c, { n: c.n + (i < 2 ? 1 : 0) })), types: r.spec.types.map(t => XT[t][1]), level: XL[r.spec.level], lang: LANGQ[r.spec.lang] || LANGQ.en, old: old.slice(-30).map(q => q.q) }), system: 'You set questions for the GPSC preliminary exam. ' + D.exam.context + ' Use only facts you are sure about.', known: q => { const w = wordSet(q.q); return sets.some(s => near(w, s)); }, signal: EX.stop.signal, onState: t => { EX.say = t; examNow(); } });
      const x = rec(); if (!x) break; const add = got.map(q => { const c = list[(q.c || 1) - 1] || list[0], z = { q: q.q, o: q.o, a: q.a, e: q.e, cid: c.id === 'ca' ? null : c.id }; if (c.id === 'ca') z.sid = 'ca'; z.h = Store.qid(z); return z; }).slice(0, Math.max(0, Math.min(b.reduce((a, y) => a + y[1], 0), x.want - x.qs.length))), need_ = b.reduce((a, y) => a + y[1], 0) - add.length;
      const todo = x.todo.slice(1); if (need_ > 0 && x.extra < 2 + x.want / 10) { const miss = []; let k = need_; shuffle(b).forEach(([c, n]) => { if (k > 0) { const m = Math.min(n, k); miss.push([c, m]); k -= m; } }); const last = todo[todo.length - 1]; if (last && last.late && last.reduce((a, y) => a + y[1], 0) + need_ <= 10) miss.forEach(y => last.push(y)); else { miss.late = 1; todo.push(miss); } }
      S.aiq[id] = Object.assign({}, x, { m: Date.now(), qs: x.qs.concat(add), todo, extra: x.extra + (need_ > 0 ? 1 : 0) }); const op = Object.values(S.open).find(q => q.exam === id); if (op) { op.qs = op.qs.concat(add); op.ans = op.ans.concat(add.map(() => -1)); op.sec = op.sec.concat(add.map(() => 0)); }
      commit(); if (op && route[0] === 'quiz' && route[1] === op.id) render(); else examNow();
    }
    const r = rec(); if (r && r.todo) { S.aiq[id] = Object.assign({}, r, { m: Date.now(), todo: [], want: r.qs.length }); commit(); if (route[0] !== 'quiz') toast('The exam is ready: ' + plural(r.qs.length, 'question'), { long: 1 }); }
  } catch (e) { if (e.name !== 'AbortError') EX.err = (e.code ? e.message : 'Something went wrong.') + ' What is ready is saved. Tap "Write the rest" later.'; }
  EX.id = ''; EX.stop = null; awake(); examNow();
}

/* ---------- previous papers: questions read from his own PDF ---------- */
const PY = { pid: '', say: '', err: '', stop: null, done: 0 };
let pyMemo = null; const pyKey = () => Object.values(S.pyq).map(p => p.id + (p.m || 0)).join();
function pyqs() { // every usable question of all papers
  const k = pyKey(); if (pyMemo && pyMemo.k === k) return pyMemo.l; const l = [];
  Object.values(S.pyq).sort((a, b) => (b.year || 0) - (a.year || 0)).forEach(p => p.qs.forEach(q => { if (usableQ(q)) l.push({ q: q.q, o: q.o, a: q.a, e: 'GPSC ' + (p.year || p.name) + ', question ' + q.n + '. Answer from the key you added.', cid: CH[q.cid] ? q.cid : null, y: p.year || p.name, h: Store.qid(q) }); }));
  pyMemo = { k, l }; return l;
}
const usableQ = q => !q.bad && !q.pic && !q.x && !q.off && q.o.length === 4 && q.a >= 0 && q.a < 4 && q.a !== null;
const toCheck = q => !q.x && !q.off && (q.bad || q.pic || q.a == null || !CH[q.cid]);
function savePyq(p) { p = Object.assign({}, p, { m: Date.now() }); S.pyq[p.id] = p; S.pyqi[p.id] = { m: p.m, name: p.name, n: p.qs.length }; pend['pyq/' + p.id] = p; commit(); }
const yearsOf = l => [...new Set(l.map(q => q.y))];
const pyqCard = cid => { const l = pyqs().filter(q => q.cid === cid); return l.length ? '<div class="card"><h3>Previous year questions (' + l.length + ')</h3><p class="muted" style="margin:.35rem 0 .9rem">Asked in ' + yearsOf(l).map(y => esc(y) + ' (' + l.filter(q => q.y === y).length + ')').join(', ') + '</p><button class="btn full" data-a="pyqCh" data-id="' + cid + '">Practise these</button></div>' : ''; };
const askPyq = (l, title, cids) => l.length ? startTest({ kind: 'ready', as: 'pyq', title, qs: l, cids: cids || [] }) : toast('No previous year question here yet.');
A.pyqCh = d => askPyq(pyqs().filter(q => q.cid === d.id), 'Previous years: ' + CH[d.id].t, [d.id]);
let py = { y: '', s: '', c: '', n: 30 };
const pyPick = () => pyqs().filter(q => (!py.y || String(q.y) === py.y) && (!py.s || (q.cid && CH[q.cid].sid === py.s)) && (!py.c || q.cid === py.c));
VIEW.pyq = () => { const l = pyqs(), f = pyPick(), chs = py.s ? SUBJ[py.s].chapters.filter(c => l.some(q => q.cid === c.id)) : []; return topbar('Previous year questions', l.length ? plural(l.length, 'question') + ' from your papers' : '', 'tests') + (!l.length ? '<div class="card"><h3>No questions yet</h3><p class="muted" style="margin:.4rem 0 1rem">Add a GPSC paper as PDF. Gemini reads the questions and sorts them into your chapters. They stay in your private storage.</p><button class="btn pri full" data-a="go" data-to="paper">Open previous papers</button></div>' : '<div class="card"><div class="two"><label class="f"><span>Year</span>' + sel('pyY', py.y, [['', 'All years']].concat(yearsOf(l).map(y => [esc(y), esc(y)]))) + '</label><label class="f"><span>Subject</span>' + sel('pyS', py.s, [['', 'All subjects']].concat(D.subjects.filter(s => l.some(q => q.cid && CH[q.cid].sid === s.id)).map(s => [s.id, s.short]))) + '</label>' + (py.s ? '<label class="f"><span>Chapter</span>' + sel('pyC', py.c, [['', 'All chapters']].concat(chs.map(c => [c.id, esc(c.t)]))) + '</label>' : '') + '<label class="f"><span>Questions</span>' + sel('pyN', py.n, [[10, 10], [30, 30], [50, 50], [100, 100], [999, 'All']]) + '</label></div><button class="btn pri full" data-a="pyGo"' + (f.length ? '' : ' disabled') + '>Practise ' + plural(Math.min(py.n, f.length), 'question') + '</button></div><button class="btn full" data-a="go" data-to="paper">Previous papers</button>'); }; HOME.pyq = 'tests';
IN.pyY = v => { py.y = v; render(); }; IN.pyS = v => { py.s = v; py.c = ''; render(); }; IN.pyC = v => { py.c = v; render(); }; IN.pyN = v => { py.n = +v; render(); };
A.pyGo = () => askPyq(fresh_(pyPick(), py.n), 'Previous years' + (py.y ? ' ' + py.y : '') + (py.s ? ', ' + sName(py.s) : ''), py.c ? [py.c] : []);

/* on the page of one paper */
function paperRead(p) {
  const r = S.pyq[p.pid], run = PY.pid === p.pid, idx = S.pyqi[p.pid], n = p.n || 200, got = r ? r.got || [] : [], left = Math.ceil(n / 20) - got.length;
  if (idx && !r) return '<div class="card"><h3>Questions of this paper</h3><p class="muted" style="margin-top:.4rem">They are on your other device. They come with the next sync.</p></div>';
  const chk = r ? r.qs.filter(toCheck).length : 0, use = r ? r.qs.filter(usableQ).length : 0;
  return '<div class="card"><h3>Questions, chapter by chapter</h3>' + (r && r.qs.length ? '<p class="muted" style="margin:.35rem 0 .9rem">' + r.qs.length + ' of ' + n + ' read, ' + use + ' ready to practise' + (chk ? ', ' + chk + ' to check' : '') + '.</p><div class="btns">' + (use ? '<button class="btn pri" data-a="pyPaper" data-pid="' + p.pid + '">Practise</button>' : '') + '<a class="btn" href="' + to('pyqcheck', p.pid) + '">Check the questions</a></div>' : '<p class="muted" style="margin:.35rem 0 .9rem">Give the paper as PDF. Gemini copies the questions and sorts them into your chapters. They are saved only on your devices and in your private repo.</p>') +
    (run ? '<p class="row" style="margin-top:1rem"><span class="spin"></span><span class="grow">' + esc(PY.say) + '</span></p><button class="btn full" data-a="pyStop" style="margin-top:.75rem">Stop</button>' : (PY.err && PY.last === p.pid ? '<div style="margin-top:1rem">' + note('bad', esc(PY.err)) + '</div>' : '') + (left > 0 || !r ? '<label class="btn full" style="margin-top:.75rem">' + (got.length ? 'Read the rest: choose the paper PDF' : 'Choose the paper PDF') + '<input type="file" class="file" accept="application/pdf" data-in="pyPdf" data-late="1" data-pid="' + p.pid + '"></label>' : '') + (r ? '<label class="btn full" style="margin-top:.75rem">Choose the answer key PDF<input type="file" class="file" accept="application/pdf" data-in="pyKeyPdf" data-late="1" data-pid="' + p.pid + '"></label><a class="btn full" style="margin-top:.75rem" href="' + to('paper', p.pid, 'key') + '">Type or paste the key</a><p class="sub" style="margin-top:.6rem">Paper and key must be of the same series (A, B, C or D).</p>' : '')) + (r && !run ? '<button class="btn plain full" data-a="pyDel" data-pid="' + p.pid + '" style="color:var(--bad)">Delete these questions</button>' : '') + '</div>';
}
A.pyPaper = d => { const p = S.pyq[d.pid]; askPyq(pyqs().filter(q => q.y === (p.year || p.name)), 'GPSC ' + (p.year || p.name)); };
A.pyDel = d => ask('Delete the questions of this paper?', 'They are deleted here and in your private repo. Your results stay.', [['Delete', 1, 'bad'], ['Keep', 0]]).then(v => { if (v) { delete S.pyq[d.pid]; delete S.pyqi[d.pid]; pend['pyq/' + d.pid] = null; commit(); render(); } });
A.pyStop = () => { if (PY.stop) PY.stop.abort(); };
const pyNow = () => { if (route[0] === 'paper' && !sheets.length) render(); };
const pdfOk = f => { if (!f) return false; if (!/pdf$/i.test(f.type || f.name)) { toast('Choose a PDF file.'); return false; } if (f.size > 50e6) { toast('This PDF is over 50 MB. Use a smaller copy.', { long: 1 }); return false; } return true; };
async function pyWork(pid, fn) { if (PY.pid) { toast('One PDF is being read now.'); return; } PY.pid = PY.last = pid; PY.err = ''; PY.say = 'Sending the PDF to Gemini'; PY.stop = new AbortController(); awake(); pyNow(); try { await fn(PY.stop.signal, t => { PY.say = t; pyNow(); }); } catch (e) { if (e.name !== 'AbortError') PY.err = (e.code ? e.message : 'Something went wrong.') + ' What was read is saved.'; } PY.pid = ''; PY.stop = null; awake(); pyNow(); }
IN.pyPdf = (v, d, el) => {
  const f = el.files[0], p = paperOf(d.pid); el.value = ''; if (!pdfOk(f) || needKey()) return; if (!S.paper[d.pid]) setPaper(d.pid, {});
  pyWork(d.pid, async (signal, say_) => {
    const up = await ai.upload(f, { signal }), n = p.n || 200, ch = ALL.filter(c => !c.opt), ids = ch.map(c => c.id), titles = ch.map(c => sName(c.sid) + ': ' + c.t), y = (/(20\d\d)/.exec(p.name) || [])[1];
    for (let a = 1; a <= n; a += 20) {
      const b = Math.min(n, a + 19), old = S.pyq[d.pid] || { id: d.pid, name: p.name, year: y ? +y : null, qs: [], got: [] }; if ((old.got || []).includes(a)) continue; const t = 'Reading questions ' + a + ' to ' + b + ' of ' + n; say_(t);
      let l = []; for (let k = 0; k < 2 && !l.length; k++) l = AI.cleanPaper((await ai.patient({ prompt: AI.P.paper(a, b, titles), parts: [up.part], only: up.only, json: true, signal, onState: x => say_(x || t) })).text, ids, a, b);
      const cur = S.pyq[d.pid] || old, key = (paperOf(d.pid) || {}).key; if (!l.length && a === 1) throw Object.assign(new Error('No questions were found in this PDF. Is it the question paper?'), { code: 'format' });
      l.forEach(q => { if (key) keyInto(q, key[q.n - 1]); }); savePyq(Object.assign({}, cur, { got: (cur.got || []).concat(a), qs: cur.qs.filter(q => !l.some(x => x.n === q.n)).concat(l).sort((x, z) => x.n - z.n) })); pyNow();
    }
    toast('The paper is read. Now add the answer key.', { long: 1 });
  });
};
function keyInto(q, k) { if (k === 'X') { q.x = 1; q.a = null; } else if (/^[A-D]$/.test(k || '')) { q.a = 'ABCD'.indexOf(k); delete q.x; } return q; }
function keyToPyq(pid) { const p = S.pyq[pid], k = (S.paper[pid] || {}).key; if (p && k) savePyq(Object.assign({}, p, { qs: p.qs.map(q => keyInto(Object.assign({}, q), k[q.n - 1])) })); } // used by the typed key as well
IN.pyKeyPdf = (v, d, el) => {
  const f = el.files[0], p = paperOf(d.pid), n = p.n || 200; el.value = ''; if (!pdfOk(f) || needKey()) return;
  pyWork(d.pid, async (signal, say_) => {
    const up = await ai.upload(f, { signal }); say_('Reading the answer key'); const k = AI.cleanKey((await ai.patient({ prompt: AI.P.key, parts: [up.part], only: up.only, json: true, signal, onState: x => say_(x || 'Reading the answer key') })).text), m = Object.keys(k).filter(x => +x <= n).length;
    if (!m) throw Object.assign(new Error('No answers were found in this PDF.'), { code: 'format' }); const old = [...(p.key || '-'.repeat(n))]; for (let i = 0; i < n; i++) if (k[i + 1]) old[i] = k[i + 1];
    setPaper(d.pid, { key: old.join('') }); scorePaper(d.pid); keyToPyq(d.pid); commit(); toast(m + ' of ' + n + ' answers read. Compare a few with the PDF.', { long: 1 });
  });
};

/* quick check of what was read */
let pcF = 'todo';
VIEW.pyqcheck = pid => {
  const p = S.pyq[pid]; if (!p) return topbar('Check the questions', '', 'paper') + '<p class="empty">No questions are saved for this paper.</p>'; const todo = p.qs.filter(toCheck), l = pcF === 'todo' ? todo : p.qs, opts = c => '<option value="">Choose the chapter</option>' + D.subjects.map(s => '<optgroup label="' + esc(s.name) + '">' + s.chapters.map(x => '<option value="' + x.id + '"' + (x.id === c ? ' selected' : '') + '>' + esc(x.t) + '</option>').join('') + '</optgroup>').join('');
  return topbar('Check the questions', esc(p.name), 'paper/' + pid) + seg([['todo', 'To check (' + todo.length + ')'], ['all', 'All (' + p.qs.length + ')']], pcF, 'pcF') + (l.length ? l.map(q => { const why = [q.bad && 'Text or options not clear', q.pic && 'Needs a picture', q.x && 'Cancelled by GPSC', !q.x && q.a == null && 'No answer in the key', !CH[q.cid] && 'No chapter', q.off && 'Left out'].filter(Boolean); return '<details class="list" id="q' + q.n + '"><summary><span class="tag' + (toCheck(q) ? ' high' : '') + '">' + q.n + '</span><span class="grow" style="font-weight:500;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">' + esc(q.q || 'Not readable') + '</span>' + I.down + '</summary><div style="padding:.5rem 1rem 1rem">' + (why.length ? '<p class="muted" style="margin-bottom:.6rem">' + why.join('. ') + '.</p>' : '') + '<p class="qt" style="font-size:1rem">' + askText(q.q) + '</p>' + (q.g ? '<p class="muted" style="margin-bottom:.75rem">' + esc(q.g) + '</p>' : '') + '<div class="col" style="gap:.5rem;margin-bottom:1rem">' + q.o.map((o, i) => '<div class="opt ' + (i === q.a ? 'right' : '') + '"><i>' + 'ABCD'[i] + '</i><span>' + esc(o) + '</span></div>').join('') + '</div><label class="f"><span>Chapter</span><select data-in="pqC" data-pid="' + pid + '" data-n="' + q.n + '">' + opts(q.cid) + '</select></label>' + (q.o.length === 4 ? '<label class="f"><span>Right answer</span>' + sel('pqA', q.x ? 'X' : q.a == null ? '' : q.a, [['', 'Not known'], [0, 'A'], [1, 'B'], [2, 'C'], [3, 'D'], ['X', 'Cancelled']], 'data-pid="' + pid + '" data-n="' + q.n + '"') + '</label>' : '') + '<div class="btns">' + ((q.bad && q.o.length === 4) || q.pic ? '<button class="btn sm" data-a="pqOk" data-pid="' + pid + '" data-n="' + q.n + '">It is fine, use it</button>' : '') + '<button class="btn sm" data-a="pqOff" data-pid="' + pid + '" data-n="' + q.n + '">' + (q.off ? 'Take it back' : 'Leave it out') + '</button></div></div></details>'; }).join('') : '<p class="empty">Nothing to check.</p>');
}; HOME.pyqcheck = 'tests';
A.pcF = d => { pcF = d.v; render(); };
const setQ = (d, x) => { const p = S.pyq[d.pid]; savePyq(Object.assign({}, p, { qs: p.qs.map(q => q.n === +d.n ? Object.assign({}, q, x) : q) })); render(); };
IN.pqC = (v, d) => setQ(d, { cid: v || null }); IN.pqA = (v, d) => setQ(d, v === 'X' ? { x: 1, a: null } : { x: 0, a: v === '' ? null : +v });
A.pqOk = d => setQ(d, { bad: 0, pic: 0 }); A.pqOff = d => { const q = S.pyq[d.pid].qs.find(q => q.n === +d.n); setQ(d, { off: q.off ? 0 : 1 }); };

/* for the analysis page: how many questions came from where, year by year */
function pyqTable() {
  const all = Object.values(S.pyq).filter(p => p.qs.length).sort((a, b) => (b.year || 0) - (a.year || 0)).slice(0, 5); if (!all.length) return '';
  const cnt = (p, f) => p.qs.filter(q => CH[q.cid] && f(CH[q.cid])).length, rows = D.subjects.map(s => [s.short, all.map(p => cnt(p, c => c.sid === s.id))]).filter(r => r[1].some(Boolean)), top = {}; all.forEach(p => p.qs.forEach(q => { if (CH[q.cid]) top[q.cid] = (top[q.cid] || 0) + 1; }));
  return '<div class="card"><h3 style="margin-bottom:.4rem">Previous papers: questions by subject</h3><div style="overflow-x:auto"><table><thead><tr><th></th>' + all.map(p => '<th class="r">' + esc(p.year || p.name.slice(0, 10)) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr><td>' + r[0] + '</td>' + r[1].map(n => '<td class="r num">' + n + '</td>').join('') + '</tr>').join('') + '</tbody></table></div><h3 style="margin:1rem 0 .3rem">Asked most often</h3>' + Object.keys(top).sort((a, b) => top[b] - top[a]).slice(0, 6).map(c => '<a class="li" style="padding-inline:0" href="' + to('ch', c, 'q') + '"><span class="grow">' + esc(CH[c].t) + '</span><b class="num">' + top[c] + '</b></a>').join('') + '</div>';
}
