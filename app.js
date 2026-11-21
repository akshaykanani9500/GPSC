/* GPSC Prelims Planner — app logic. Vanilla JS, no build step.
   Data: window.GPSC_DATA (data.js). State is saved on this device (IndexedDB + localStorage). */
(function () {
'use strict';
const D = window.GPSC_DATA;
const APP_VERSION = D.meta.version;
const LS_KEY = 'gpsc_state_v1', LS_AIKEY = 'gpsc_ai_key', LS_MODEL = 'gpsc_ai_model';

/* ---------------- utils ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const isoOf = dt => dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return isoOf(d); };
const todayISO = () => isoOf(new Date());
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtDate = (s, long) => { const d = parseISO(s); return (long ? WD[d.getDay()] + ', ' : '') + d.getDate() + ' ' + MON[d.getMonth()] + (long ? ' ' + d.getFullYear() : ''); };
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round2 = n => Math.round(n * 100) / 100;
const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
const ICON = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  yt: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.5v5l4.5-2.5z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 21V5"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/></svg>',
  pdf: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M12 12v6M9 15l3 3 3-3"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v9a2 2 0 002 2h3"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
  paste: '<svg viewBox="0 0 24 24"><path d="M9 3h6v4H9zM7 5H5v16h14V5h-2"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/></svg>'
};

/* --------------- data indexes --------------- */
const SUBJ = {}, CH = {}, CH_ORDER = [];
D.subjects.forEach(s => { SUBJ[s.id] = s; s.chapters.forEach(c => { c.subject = s.id; CH[c.id] = c; CH_ORDER.push(c.id); }); });
const DAYS = D.days, DAY = {}; DAYS.forEach((d, i) => { d.i = i; DAY[d.d] = d; });
const FIRST = DAYS[0].d, LAST = DAYS[DAYS.length - 1].d;
const CH_DATES = {}; // chapter -> first planned learning date
DAYS.forEach(d => d.blocks.forEach(b => { if ((b.k === 'read' || b.k === 'gma') && b.ch) b.ch.forEach(id => { (CH_DATES[id] = CH_DATES[id] || []).push(d.d); }); }));
const PR_W = { high: 3, medium: 2, low: 1 };
const PR_N = { high: 15, medium: 10, low: 8 };
const NEG = (D.exam && D.exam.neg) || 0.3;

/* ---------------- state + storage ---------------- */
function freshState() {
  return { v: 1, created: Date.now(), updatedAt: 0, settings: { dark: false, onboarded: false, rememberKey: true, lang: 'English' },
    blocks: {}, chap: {}, dayNotes: {}, attempts: [], wrong: {}, saved: [], chat: [], activeQuiz: null, pending: null, moved: {}, custom: {} };
}
let S = freshState();
let idb = null;
function idbOpen() {
  return new Promise(res => {
    try {
      const r = indexedDB.open('gpsc-planner', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { idb = r.result; res(idb); };
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
function idbGet(k) { return new Promise(res => { if (!idb) return res(null); try { const t = idb.transaction('kv', 'readonly').objectStore('kv').get(k); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); } catch (e) { res(null); } }); }
function idbPut(k, v) { return new Promise(res => { if (!idb) return res(false); try { const tx = idb.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(true); tx.onerror = () => res(false); } catch (e) { res(false); } }); }
function idbKeys() { return new Promise(res => { if (!idb) return res([]); try { const t = idb.transaction('kv', 'readonly').objectStore('kv').getAllKeys(); t.onsuccess = () => res(t.result || []); t.onerror = () => res([]); } catch (e) { res([]); } }); }
function idbDel(k) { return new Promise(res => { if (!idb) return res(); try { const tx = idb.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = () => res(); tx.onerror = () => res(); } catch (e) { res(); } }); }
function normalize(o) {
  const f = freshState();
  if (!o || typeof o !== 'object') return f;
  for (const k in f) if (o[k] === undefined) o[k] = f[k];
  o.settings = Object.assign(f.settings, o.settings || {});
  if (!Array.isArray(o.attempts)) o.attempts = [];
  if (!Array.isArray(o.saved)) o.saved = [];
  if (!Array.isArray(o.chat)) o.chat = [];
  if (!o.moved || typeof o.moved !== 'object') o.moved = {};
  if (!o.custom || typeof o.custom !== 'object') o.custom = {};
  return o;
}
async function loadState() {
  await idbOpen();
  let a = null, b = null;
  try { const t = localStorage.getItem(LS_KEY); if (t) a = JSON.parse(t); } catch (e) { }
  try { const t = await idbGet('state'); if (t) b = typeof t === 'string' ? JSON.parse(t) : t; } catch (e) { }
  const pick = (a && b) ? ((a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b) : (a || b);
  S = normalize(pick);
}
let saveTimer = null, saveFailNotified = false;
function save() { S.updatedAt = Date.now(); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); }
async function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  const str = JSON.stringify(S);
  let ok1 = false, ok2 = false;
  try { localStorage.setItem(LS_KEY, str); ok1 = true; } catch (e) { }
  ok2 = await idbPut('state', str);
  if (!ok1 && !ok2 && !saveFailNotified) { saveFailNotified = true; toast('Could not save on this device. Please download a backup from the ⋮ menu.', 'err', 8000); }
  dailySnapshot(str);
}
let snapDone = '';
async function dailySnapshot(str) {
  const t = todayISO(); if (snapDone === t || !idb) return;
  const k = 'snap-' + t; const ex = await idbGet(k);
  if (!ex) await idbPut(k, str);
  snapDone = t;
  const keys = (await idbKeys()).filter(x => String(x).startsWith('snap-')).sort();
  while (keys.length > 14) await idbDel(keys.shift());
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) flush(); });
window.addEventListener('pagehide', () => { if (saveTimer) flush(); });

/* undo: snapshot only the slices an action touches */
const undoStack = [];
function act(label, slices, fn, opts = {}) {
  const snap = {};
  slices.forEach(k => { snap[k] = Array.isArray(S[k]) ? S[k].slice() : (S[k] && typeof S[k] === 'object' ? JSON.parse(JSON.stringify(S[k])) : S[k]); });
  fn();
  undoStack.push({ label, snap });
  if (undoStack.length > 40) undoStack.shift();
  save();
  if (!opts.silent) toast(label, '', 3500, true);
}
function undo() {
  document.querySelectorAll('#toasts .has-undo').forEach(t => t.remove());
  const u = undoStack.pop();
  if (!u) { toast('Nothing to undo'); return; }
  Object.assign(S, u.snap); save(); render(); toast('Undone: ' + u.label, 'ok');
}

/* ---------------- toast / sheets / dialogs ---------------- */
function toast(msg, type = '', ms = 3000, withUndo = false) {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = '<span class="grow">' + esc(msg) + '</span>' + (withUndo ? '<button>Undo</button>' : '');
  const box = $('#toasts');
  if (withUndo) { box.querySelectorAll('.toast.has-undo').forEach(t => t.remove()); el.classList.add('has-undo'); el.querySelector('button').onclick = () => { el.remove(); undo(); }; }
  while (box.children.length >= 2) box.firstChild.remove();
  box.appendChild(el);
  setTimeout(() => el.remove(), ms);
}
const sheets = [];
function openSheet(title, html, opts = {}) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = '<div class="sheet" role="dialog" aria-label="' + esc(title) + '"><div class="grab"></div><div class="sheet-h"><h2>' + esc(title) + '</h2><button class="icon-btn" data-close aria-label="Close">' + ICON.close + '</button></div><div class="sheet-b">' + html + '</div></div>';
  ov.addEventListener('click', e => { if (e.target === ov && !opts.modal) closeSheet(ov); if (e.target.closest('[data-close]')) closeSheet(ov); });
  $('#layer').appendChild(ov);
  sheets.push(ov);
  ensureGuard();
  document.body.style.overflow = 'hidden';
  if (opts.onOpen) opts.onOpen(ov);
  return ov;
}
function ensureGuard() { try { if (!(history.state && history.state.gpscGuard)) history.pushState({ gpscGuard: 1 }, ''); } catch (e) { } }
function closeSheet(ov) {
  ov = ov || sheets[sheets.length - 1]; if (!ov) return;
  const i = sheets.indexOf(ov); if (i >= 0) sheets.splice(i, 1);
  ov.classList.add('closing'); setTimeout(() => ov.remove(), 180);
  if (!sheets.length) document.body.style.overflow = '';
}
function closeAllSheets() { while (sheets.length) closeSheet(sheets[sheets.length - 1]); }
function confirmBox(title, msg, okText = 'Yes', danger = false) {
  return new Promise(res => {
    const ov = openSheet(title, '<p>' + msg + '</p><div class="btns" style="margin-top:14px"><button class="btn grow" data-r="0">Cancel</button><button class="btn grow ' + (danger ? 'danger' : 'pri') + '" data-r="1">' + esc(okText) + '</button></div>', { modal: true });
    ov.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { closeSheet(ov); res(b.dataset.r === '1'); } else if (e.target.closest('[data-close]')) res(false); });
  });
}
async function copyText(t, okMsg = 'Copied') {
  try { await navigator.clipboard.writeText(t); toast(okMsg, 'ok'); return true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-1000px';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { }
    ta.remove();
    if (ok) { toast(okMsg, 'ok'); return true; }
    openSheet('Copy this text', '<p class="small muted">Long-press inside the box → Select all → Copy.</p><textarea class="input" style="min-height:260px">' + esc(t) + '</textarea>');
    return false;
  }
}
function downloadFile(name, content, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ---------------- AI (Gemini) ---------------- */
const AI = {
  key() { try { return (localStorage.getItem(LS_AIKEY) || sessionStorage.getItem(LS_AIKEY) || '').trim(); } catch (e) { return ''; } },
  setKey(k, remember) {
    try { localStorage.removeItem(LS_AIKEY); sessionStorage.removeItem(LS_AIKEY); } catch (e) { }
    if (!k) return;
    try { (remember ? localStorage : sessionStorage).setItem(LS_AIKEY, k.trim()); } catch (e) { }
  },
  model() { try { return localStorage.getItem(LS_MODEL) || ''; } catch (e) { return ''; } },
  setModel(m) { try { localStorage.setItem(LS_MODEL, m); } catch (e) { } },
  candidates() {
    const pref = this.model();
    return [pref].concat(D.ai.models).filter((v, i, a) => v && a.indexOf(v) === i);
  },
  friendly(status, msg) {
    const m = (msg || '').toLowerCase();
    if (status === 400 && (m.includes('api key') || m.includes('api_key'))) return 'Your API key is not valid. Open the AI key button (top-right) and paste the key again.';
    if (status === 403) return 'This API key is not allowed to use Gemini (403). Create a new key at aistudio.google.com/apikey.';
    if (status === 429 || m.includes('quota') || m.includes('exhausted')) return 'Free Gemini limit reached for now. Wait a minute and try again, or use "Copy for Claude".';
    if (status === 503 || status === 500 || m.includes('overloaded') || m.includes('unavailable')) return 'Gemini is busy right now. Try again in a minute, or use "Copy for Claude".';
    if (status === 0) return 'No internet connection, or the request was blocked. Check your internet.';
    return 'AI error: ' + (msg || ('HTTP ' + status));
  },
  async call(prompt, opt = {}) {
    const key = this.key();
    if (!key) { const e = new Error('No AI key added yet. Tap "Add AI key" at the top-right, or use "Copy for Claude".'); e.noKey = true; throw e; }
    const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: opt.temperature == null ? 0.7 : opt.temperature } };
    if (opt.system) body.systemInstruction = { parts: [{ text: opt.system }] };
    if (opt.json) body.generationConfig.responseMimeType = 'application/json';
    if (opt.history) body.contents = opt.history.concat(body.contents);
    if (opt.grounding) body.tools = [{ google_search: {} }];
    let lastErr = null;
    for (const model of this.candidates()) {
      for (let attempt = 0; attempt < 2; attempt++) {
        let res, data;
        if (/^gemini-3/.test(model) && !opt.noThinkCfg) body.generationConfig.thinkingConfig = { thinkingLevel: 'low' }; else delete body.generationConfig.thinkingConfig;
        body.generationConfig.maxOutputTokens = opt.maxTokens || 32768;
        try {
          res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: opt.signal
          });
          data = await res.json().catch(() => ({}));
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          lastErr = new Error(this.friendly(0, e.message)); break;
        }
        if (res.ok) {
          const cand = data.candidates && data.candidates[0];
          const text = cand && cand.content && cand.content.parts ? cand.content.parts.map(p => p.text || '').join('') : '';
          if (text) { if (this.model() !== model) this.setModel(model); return text; }
          lastErr = new Error('The AI returned an empty answer' + (cand && cand.finishReason ? ' (' + cand.finishReason + ')' : '') + '. Please try again.');
          break;
        }
        const msg = (data.error && data.error.message) || res.statusText;
        if (res.status === 400 && opt.grounding && /tool|search|grounding/i.test(msg)) { delete body.tools; opt.grounding = false; continue; }
        if (res.status === 400 && !opt.noThinkCfg && /thinking/i.test(msg)) { opt.noThinkCfg = true; continue; }
        if (res.status === 400 && opt.json && /response_?mime|mime/i.test(msg)) { delete body.generationConfig.responseMimeType; opt.json = false; continue; }
        if (res.status === 400 && /api key|api_key/i.test(msg)) throw new Error(this.friendly(400, msg));
        if (res.status === 403) throw new Error(this.friendly(403, msg));
        lastErr = new Error(this.friendly(res.status, msg));
        if (res.status === 404) break; // model not available → next model
        if ((res.status === 429 || res.status === 503 || res.status === 500) && attempt === 0) { await new Promise(r => setTimeout(r, 2500)); continue; }
        break;
      }
    }
    throw lastErr || new Error('AI request failed.');
  },
  async detect(key) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(this.friendly(r.status, data.error && data.error.message));
    const names = (data.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', ''));
    const ok = D.ai.models.filter(m => names.includes(m));
    const extra = names.filter(n => /^gemini-[\d.]+-flash(-lite)?$/.test(n) && !ok.includes(n)).sort().reverse();
    return ok.concat(extra);
  }
};

/* ---------------- prompts (work in Gemini AND when pasted into Claude) ---------------- */
const P = {
  examLine() { return D.exam.prompt_context; },
  chapterLines(ids) {
    return ids.map((id, i) => { const c = CH[id], s = SUBJ[c.subject]; return (i + 1) + '. [' + s.name + '] ' + c.t + (c.sub && c.sub.length ? ' — subtopics: ' + c.sub.join('; ') : '') + (c.ncert && c.ncert.length ? ' (source: ' + c.ncert.map(n => n.l).join(', ') + ')' : ''); }).join('\n');
  },
  quiz(spec) {
    const lines = [];
    lines.push('You are an expert question setter for the GPSC (Gujarat Public Service Commission) Class 1-2 PRELIMINARY exam.');
    lines.push(this.examLine());
    lines.push('');
    lines.push('TASK: Write exactly ' + spec.n + ' NEW multiple-choice questions in ENGLISH' + (spec.part ? ' (this is part ' + spec.part + ' of a longer test; do not repeat common textbook one-liners)' : '') + '.');
    if (spec.ids && spec.ids.length) {
      lines.push('Cover ONLY these chapters' + (spec.alloc ? ', with this many questions from each' : '') + ':');
      lines.push(spec.ids.map((id, i) => { const c = CH[id], s = SUBJ[c.subject]; return (i + 1) + '. [' + s.name + '] ' + c.t + (spec.alloc ? ' → ' + spec.alloc[id] + ' questions' : '') + (c.sub && c.sub.length ? ' — subtopics: ' + c.sub.join('; ') : ''); }).join('\n'));
    }
    if (spec.topic) lines.push('Topic: ' + spec.topic);
    if (spec.extra) lines.push(spec.extra);
    lines.push('');
    lines.push('RULES:');
    lines.push('- GPSC style: mix of direct factual, statement-based ("Which of the statements given above is/are correct?"), match-the-following, chronology/sequence, assertion-reason and odd-one-out. At least 30% statement-based.');
    lines.push('- Difficulty mix: ' + (spec.difficulty || '30% easy, 50% medium, 20% hard') + '. Ask what GPSC actually asks; prefer NCERT-level facts and Gujarat-specific angles where the topic allows.');
    lines.push('- Exactly 4 options per question. Exactly one correct option. Options must not contain "A)" or "(a)" prefixes.');
    lines.push('- NO answer patterns: spread the correct answer evenly over positions 1, 2, 3 and 4 (about equal counts), and never the same position more than twice in a row.');
    lines.push('- All 4 options must be similar in length, detail and style. The correct option must NOT be the longest or most detailed one more often than the wrong options; make distractors equally specific and plausible (same category: all years, all rulers, all rivers, etc.).');
    lines.push('- Do not use "All of the above" or "None of the above". Do not make the answer guessable from wording alone.');
    lines.push('- Only use facts you are sure about (as per NCERT / official government sources). Avoid questions on events after your knowledge cut-off unless they are well established.');
    lines.push('- "explanation": 1-3 short sentences explaining why the answer is correct (and why a tempting option is wrong).');
    lines.push('- "subtopic": a short label (2-5 words) for the concept tested. "chapter": copy the chapter title exactly as given above.');
    lines.push('');
    lines.push('OUTPUT FORMAT: Reply with ONLY one ```json code block and nothing else (no intro, no notes). Use this exact structure:');
    lines.push('```json\n{"title":"' + (spec.title || 'GPSC Quiz').replace(/"/g, "'") + '","questions":[{"q":"Question text","options":["option 1","option 2","option 3","option 4"],"answer":2,"explanation":"Why option 2 is correct","subtopic":"Short concept label","chapter":"Chapter title","difficulty":"easy|medium|hard"}]}\n```');
    lines.push('"answer" is the 1-based number (1-4) of the correct option. Make sure the JSON is valid (double quotes, no trailing commas) and contains exactly ' + spec.n + ' questions.');
    return lines.join('\n');
  },
  evaluate(at) {
    const wrong = [], right = [];
    (at.qs || []).forEach((q, i) => { const a = at.ans[i]; const line = '- [' + (q.chapter || '') + ' / ' + (q.subtopic || '') + '] ' + q.q.slice(0, 160).replace(/\n/g, ' ') + ' | correct: ' + q.options[q.answer] + (a >= 0 ? ' | I chose: ' + q.options[a] : ' | I skipped'); if (a !== q.answer) wrong.push(line); else right.push('- ' + (q.subtopic || q.chapter)); });
    return ['You are my GPSC Class 1-2 Prelims mentor. ' + this.examLine(),
      'I just took: "' + at.title + '". Score: ' + at.correct + ' correct, ' + at.wrong + ' wrong, ' + at.skipped + ' skipped out of ' + at.n + '. Net marks with ' + NEG + ' negative marking per wrong answer: ' + at.net + '.',
      'Questions I got wrong or skipped:', wrong.join('\n') || '(none)',
      'Concepts I got right:', right.slice(0, 40).join('\n') || '(none)',
      '', 'Please give me, in simple English, using short headings and bullet points:',
      '1. A 2-line verdict on this result (be honest, but encouraging).',
      '2. My 3-5 weakest concepts and WHY I probably got them wrong (concept gap / confusion between similar facts / guessing).',
      '3. For each weak concept: the exact fact to remember in one line, and where to revise it (NCERT class + chapter, or official source).',
      '4. 5 memory tricks or one-line flashcards.',
      '5. A 3-day mini revision plan (max 45 minutes per day) to fix these gaps.',
      'Keep the whole answer under 450 words. Mark anything you are not fully sure about with (verify).'].join('\n');
  },
  notes(id) {
    const c = CH[id], s = SUBJ[c.subject];
    return ['You are a GPSC Class 1-2 Prelims teacher. ' + this.examLine(),
      'Make crisp, exam-oriented revision notes for the chapter "' + c.t + '" (subject: ' + s.name + ').',
      c.sub && c.sub.length ? 'Cover these subtopics: ' + c.sub.join('; ') + '.' : '',
      c.ncert && c.ncert.length ? 'Base it on: ' + c.ncert.map(n => n.l).join(', ') + '.' : '',
      'Format: short headings, bullet points, 1 comparison table if useful, key dates/numbers in bold, a "Gujarat connection" section if relevant, and finally "10 facts most likely to be asked in GPSC prelims". Simple English. Max 600 words. Mark anything you are not 100% sure of with (verify).'].filter(Boolean).join('\n');
  },
  explain(id) {
    const c = CH[id];
    return ['Explain "' + c.t + '" to a GPSC Prelims aspirant who studied PCB (biology) in class 12 and finds maths a little hard. ' + this.examLine(),
      'Use very simple English, an everyday analogy, and 2 solved examples' + (c.subject === 'gma' ? ' with step-by-step working and a shortcut trick' : '') + '. End with 3 practice questions (answers at the end). Max 450 words.'].join('\n');
  },
  videos(id) {
    const c = CH[id], s = SUBJ[c.subject];
    return ['Find 3-5 of the best FREE YouTube videos in ENGLISH (or Hindi if English is not available) to learn "' + c.t + '" (' + s.name + ') for the GPSC / UPSC prelims exam' + (c.sub && c.sub.length ? ', covering: ' + c.sub.slice(0, 6).join('; ') : '') + '.',
      'Prefer well-known exam channels (e.g. ' + (c.yt && c.yt.ch && c.yt.ch.length ? c.yt.ch.join(', ') : 'Study IQ, Drishti IAS English, Sleepy Classes, OnlyIAS') + '), single videos of 15-60 minutes, recent and clear.',
      'Reply with ONLY a ```json block: {"videos":[{"title":"","channel":"","url":"https://www.youtube.com/watch?v=...","minutes":0,"why":"one line"}]}. Only include URLs you actually found; if unsure about a URL, leave url empty and give the exact title + channel.'].join('\n');
  },
  coach(ctx, question) {
    return ['You are the friendly AI study coach inside a GPSC Class 1-2 Prelims planner website. The student is an English-medium aspirant with a medical/PCB background (maths is her weaker area). ' + this.examLine(),
      'Today is ' + fmtDate(todayISO(), true) + '.', ctx,
      'The website has these screens: Today (daily plan with checkboxes), Plan (calendar 22 Nov 2026 - 1 Jun 2027), Syllabus (subjects → chapters → free sources), Tests (AI quizzes, PDF tests, mocks, mistake practice), Progress (scores, weak areas, mistake bank).',
      'When it helps the student, you may add navigation buttons on their own line using EXACTLY these codes: [[go:today]] [[go:plan]] [[go:syllabus]] [[go:tests]] [[go:progress]] [[day:YYYY-MM-DD]] [[chapter:CHAPTER_ID]] [[quiz:CHAPTER_ID]]. Chapter IDs are listed in the context. Only use IDs from the context.',
      'Answer simply and briefly (max 220 words unless she asks for detail). Use bullet points. Be warm and practical. If a fact may be outdated or uncertain, say so.',
      '', 'Student: ' + question].join('\n');
  }
};

/* robust parser for AI quiz text (Gemini JSON or Claude ```json blocks) */
function repairJSON(s) {
  // escape raw control chars inside strings, drop // and /* */ comments outside strings, drop trailing commas
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) { out += ch; esc = false; continue; }
      if (ch === '\\') { out += ch; esc = true; continue; }
      if (ch === '"') { inStr = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') continue;
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch; continue;
    }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; out += '\n'; continue; }
    if (ch === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2); if (i < 0) break; i++; continue; }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}
function salvageQuestions(s) {
  // truncated reply: keep every complete {...} question object
  const res = []; let depth = 0, start = -1, inStr = false, esc = false;
  const k = s.search(/"questions"\s*:\s*\[/); const from = k >= 0 ? s.indexOf('[', k) + 1 : 0;
  for (let i = from; i < s.length; i++) {
    const ch = s[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') { depth--; if (depth === 0 && start >= 0) { try { const o = JSON.parse(repairJSON(s.slice(start, i + 1))); if (o && (o.options || o.choices)) res.push(o); } catch (e) { } start = -1; } }
  }
  return res;
}
function extractJSON(text) {
  if (!text) return null;
  const raw = String(text).replace(/^﻿/, '').replace(/[​-‍ ]/g, ' ');
  const curlyFix = t => t.replace(/[“”„‟]/g, '"').replace(/[‘’]/g, "'");
  const blocks = []; const re = /```[ \t]*(?:json|JSON)?[ \t]*\n?([\s\S]*?)```/g; let m;
  while ((m = re.exec(raw))) blocks.push(m[1]);
  const lastFence = raw.lastIndexOf('```');
  if (!blocks.length && lastFence >= 0) blocks.push(raw.slice(lastFence + 3).replace(/^\s*json/i, ''));
  const cands = blocks.length ? blocks : [raw];
  const out = [];
  const tryParse = x => { try { return JSON.parse(x); } catch (e) { return undefined; } };
  for (const c0 of cands) {
    let v;
    for (const c of [c0, curlyFix(c0)]) {
      const starts = []; for (let i = 0; i < c.length && starts.length < 6; i++) if (c[i] === '{' || c[i] === '[') starts.push(i);
      for (const i of starts) {
        const close = c[i] === '{' ? '}' : ']'; const j = c.lastIndexOf(close); if (j <= i) continue;
        const s = c.slice(i, j + 1);
        v = tryParse(s); if (v === undefined) v = tryParse(repairJSON(s));
        if (v !== undefined && typeof v === 'object') break; v = undefined;
      }
      if (v !== undefined) break;
    }
    if (v === undefined) { const sv = salvageQuestions(curlyFix(c0)); if (sv.length) v = { questions: sv }; }
    if (v !== undefined) out.push(v);
  }
  return out;
}
function parseMarkdownQuiz(text) {
  // fallback when the AI ignored the JSON format: "Q1. ...", "A) ...", "Answer: B — explanation"
  const lines = String(text).replace(/\r/g, '').split('\n');
  const out = []; let cur = null;
  const strip = s => s.replace(/\*\*|__/g, '').trim();
  const flush = () => { if (cur && cur.options.length === 4 && cur.answer >= 0) out.push(cur); cur = null; };
  for (let raw of lines) {
    const l = strip(raw); if (!l) continue;
    let m;
    if ((m = l.match(/^(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.):]\s*(.+)$/i)) && (!cur || cur.options.length === 4)) { flush(); cur = { q: m[2], options: [], answer: -1, explanation: '' }; continue; }
    if (!cur) continue;
    if ((m = l.match(/^\(?([a-dA-D])[).]\s+(.+)$/)) && cur.options.length < 4 && 'abcd'.indexOf(m[1].toLowerCase()) === cur.options.length) { cur.options.push(m[2].trim()); continue; }
    if ((m = l.match(/^(?:correct\s+)?answer\s*[:\-]\s*\(?([a-dA-D1-4])\)?\s*[—–\-:.]?\s*(.*)$/i))) { cur.answer = /\d/.test(m[1]) ? Number(m[1]) - 1 : 'abcd'.indexOf(m[1].toLowerCase()); if (m[2]) cur.explanation = m[2].replace(/^[\s)—–\-:.]+/, ''); continue; }
    if ((m = l.match(/^explanation\s*[:\-]\s*(.+)$/i))) { cur.explanation = (cur.explanation ? cur.explanation + ' ' : '') + m[1]; continue; }
    if (cur.options.length === 0) cur.q += '\n' + l; else if (cur.answer >= 0) cur.explanation = (cur.explanation ? cur.explanation + ' ' : '') + l;
  }
  flush();
  return out;
}
function parseQuiz(text) {
  let found = extractJSON(text) || [];
  if (!found.length) { const md = parseMarkdownQuiz(text); if (md.length) found = [{ questions: md.map(q => ({ q: q.q, options: q.options, answer_index: q.answer, explanation: q.explanation })) }]; }
  let qs = [], title = '';
  found.forEach(v => {
    const arr = Array.isArray(v) ? v : (v.questions || v.quiz || v.items || (v.data && v.data.questions) || []);
    if (!title && v && v.title) title = v.title;
    if (Array.isArray(arr)) qs = qs.concat(arr);
  });
  const L = { a: 0, b: 1, c: 2, d: 3 };
  const ansOf = q => [q.answer, q.correct_answer, q.correctAnswer, q.answer_option, q.correct_option, q.correct, q.correctOption].find(x => x != null);
  // a batch that uses 0 and never 4 as numeric answers is 0-based
  const nums = qs.filter(q => q && typeof ansOf(q) === 'number').map(ansOf);
  const zeroBased = nums.includes(0) && !nums.includes(4);
  const clean = [];
  qs.forEach(q => {
    if (!q || typeof q !== 'object') return;
    const text = q.q || q.question || q.questionText || q.stem;
    let opts = q.options || q.choices || q.option;
    if (opts && !Array.isArray(opts) && typeof opts === 'object') opts = ['a', 'b', 'c', 'd'].map(k => opts[k] || opts[k.toUpperCase()]).filter(Boolean);
    if (!text || !Array.isArray(opts) || opts.length < 4) return;
    opts = opts.slice(0, 4).map(o => String(o).trim());
    const lab = i => new RegExp('^\\(?(?:' + 'abcd'[i] + '|' + 'ABCD'[i] + '|' + (i + 1) + ')[).]\\s+');
    if (opts.every((o, i) => lab(i).test(o))) opts = opts.map((o, i) => o.replace(lab(i), '').trim());
    let idx = -1;
    if (q.answer_index != null && typeof q.answer_index === 'number' && q.answer == null) idx = q.answer_index;
    else {
      const a = ansOf(q);
      if (typeof a === 'number') idx = zeroBased ? a : a - 1;
      else if (typeof a === 'string') {
        const s = a.trim();
        idx = opts.findIndex(o => o.toLowerCase() === s.toLowerCase());
        if (idx < 0) {
          if (/^[0-4]$/.test(s)) idx = zeroBased ? Number(s) : Number(s) - 1;
          else { const mm = s.match(/^(?:option\s*)?\(?([a-dA-D1-4])\)?(?:[).:\s]|$)/i); if (mm) idx = /\d/.test(mm[1]) ? Number(mm[1]) - 1 : L[mm[1].toLowerCase()]; }
        }
      }
    }
    if (!(idx >= 0 && idx <= 3)) return;
    clean.push({ q: String(text).trim(), options: opts, answer: idx, explanation: String(q.explanation || q.reason || q.solution || '').trim(), subtopic: String(q.subtopic || q.topic || '').trim(), chapter: String(q.chapter || '').trim(), difficulty: String(q.difficulty || '').toLowerCase() });
  });
  return { title, questions: clean };
}
function matchChapter(name, ids) {
  if (!name) return ids && ids.length === 1 ? ids[0] : '';
  const n = name.toLowerCase();
  const pool = ids && ids.length ? ids : CH_ORDER;
  let best = '', bs = 0;
  pool.forEach(id => { const t = CH[id].t.toLowerCase(); if (t === n) { best = id; bs = 99; } else if (bs < 99) { const w = n.split(/\W+/).filter(x => x.length > 3); const sc = w.filter(x => t.includes(x)).length; if (sc > bs) { bs = sc; best = id; } } });
  return best || (ids && ids.length ? ids[0] : '');
}

/* ---------------- quiz spec helpers ---------------- */
function allocQuestions(ids, total) {
  const w = ids.map(id => PR_W[CH[id].pr] || 2); const sw = w.reduce((a, b) => a + b, 0) || 1;
  const alloc = {}; let used = 0;
  ids.forEach((id, i) => { alloc[id] = Math.max(1, Math.floor(total * w[i] / sw)); used += alloc[id]; });
  let i = 0; while (used < total) { alloc[ids[i % ids.length]]++; used++; i++; }
  while (used > total) { const k = ids.find(id => alloc[id] > 1); if (!k) break; alloc[k]--; used--; }
  return alloc;
}
function largestRemainder(weights, total) { // integer split summing exactly to total
  const sw = weights.reduce((a, b) => a + b, 0) || 1; const raw = weights.map(w => total * w / sw); const base = raw.map(Math.floor);
  const left = total - base.reduce((a, b) => a + b, 0);
  raw.map((x, i) => [x - base[i], i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => base[i]++);
  return base;
}
function defaultN(ids) { if (ids.length === 1) return PR_N[CH[ids[0]].pr] || 10; return clamp(ids.reduce((a, id) => a + (PR_N[CH[id].pr] || 10), 0), 10, 50); }
function makeSpec(kind, ids, n, title, extra) {
  ids = (ids || []).filter(id => CH[id]);
  n = n || (ids.length ? defaultN(ids) : 25);
  title = title || (ids.length === 1 ? CH[ids[0]].t : (kind === 'weekly' ? 'Weekly test' : kind === 'mock' ? 'Full mock' : 'Mixed quiz'));
  return { kind, ids, n, title, extra: extra || '' };
}
function specParts(spec) {
  // split big tests into AI-friendly batches of <=25
  const BATCH = 40;
  if (spec.n <= BATCH + 5) return [Object.assign({}, spec, { alloc: spec.ids.length > 1 ? allocQuestions(spec.ids, spec.n) : null })];
  const alloc = spec.ids.length ? allocQuestions(spec.ids, spec.n) : null;
  const parts = []; let cur = { ids: [], n: 0, alloc: {} };
  if (alloc) {
    // greedy fill batches by chapter
    spec.ids.forEach(id => {
      let left = alloc[id];
      while (left > 0) {
        const room = BATCH - cur.n; const take = Math.min(room, left);
        cur.ids.push(id); cur.alloc[id] = (cur.alloc[id] || 0) + take; cur.n += take; left -= take;
        if (cur.n >= BATCH) { parts.push(cur); cur = { ids: [], n: 0, alloc: {} }; }
      }
    });
    if (cur.n) parts.push(cur);
  } else { let left = spec.n; while (left > 0) { const t = Math.min(BATCH, left); parts.push({ ids: [], n: t, alloc: null }); left -= t; } }
  return parts.map((p, i) => Object.assign({}, spec, { ids: p.ids, n: p.n, alloc: p.alloc && p.ids.length > 1 ? p.alloc : null, part: (i + 1) + '/' + parts.length }));
}

/* ---------------- progress helpers ---------------- */
const bkey = (d, id) => d + '|' + id;
const isDone = (d, id) => !!S.blocks[bkey(d, id)];
const movedTo = (d, id) => (S.moved || {})[bkey(d, id)];
function movedIn(date) {
  const out = [];
  Object.entries(S.moved || {}).forEach(([k, to]) => { if (to !== date) return; const [d, id] = k.split('|'); const day = DAY[d]; const b = day && day.blocks.find(x => x.id === id); if (b) out.push({ d, b, moved: true }); });
  return out.sort((a, b) => a.d < b.d ? -1 : 1);
}
function effBlocks(day) { return day.blocks.filter(b => !movedTo(day.d, b.id)).map(b => ({ d: day.d, b, moved: false })).concat(movedIn(day.d)); }
function dayProgress(day) {
  const bl = effBlocks(day).filter(x => x.b.k !== 'rest'); if (!bl.length) return null;
  const done = bl.filter(x => isDone(x.d, x.b.id)).length; return { done, total: bl.length, p: pct(done, bl.length) };
}
function chapState(id) { return S.chap[id] || {}; }
function chapDone(id) { const c = S.chap[id]; return !!(c && c.done); }
function backlog(upto) {
  const out = []; const t = upto || todayISO();
  for (const day of DAYS) { if (day.d >= t) break; effBlocks(day).forEach(x => { if (!isDone(x.d, x.b.id) && ['read', 'gma', 'test', 'mock', 'pyq'].includes(x.b.k)) out.push({ d: x.d, b: x.b, on: day.d }); }); }
  return out;
}
function streak() {
  let n = 0; let d = todayISO(); if (!DAY[d]) return 0;
  const todayP = dayProgress(DAY[d]); if (!todayP || todayP.done === 0) d = addDays(d, -1);
  while (DAY[d]) { const day = DAY[d]; const p = dayProgress(day); if (day.type === 'rest' || !p) { d = addDays(d, -1); continue; } if (p.done >= Math.ceil(p.total * 0.5)) { n++; d = addDays(d, -1); } else break; }
  return n;
}
function quizStats() {
  const bySub = {}, byCh = {}, bySt = {};
  S.attempts.forEach(a => { if (!a.qs) return; a.qs.forEach((q, i) => {
    const ok = a.ans[i] === q.answer, sk = a.ans[i] < 0;
    const cid = q.cid || ''; const sid = cid && CH[cid] ? CH[cid].subject : (q.sid || '');
    const add = (o, k) => { if (!k) return; o[k] = o[k] || { n: 0, c: 0, w: 0, s: 0 }; o[k].n++; if (ok) o[k].c++; else if (sk) o[k].s++; else o[k].w++; };
    add(bySub, sid); add(byCh, cid); add(bySt, (cid || '?') + '::' + (q.subtopic || 'general'));
  }); });
  return { bySub, byCh, bySt };
}
function weakList(limit = 12) {
  const { byCh, bySt } = quizStats();
  const out = [];
  Object.entries(byCh).forEach(([id, v]) => { if (CH[id] && v.n >= 4) { const acc = pct(v.c, v.n); if (acc < 65) out.push({ type: 'chapter', id, acc, n: v.n, label: CH[id].t }); } });
  Object.entries(bySt).forEach(([k, v]) => { const [cid, st] = k.split('::'); if (v.n >= 3 && st !== 'general') { const acc = pct(v.c, v.n); if (acc < 50) out.push({ type: 'subtopic', id: cid, acc, n: v.n, label: st + (CH[cid] ? ' — ' + CH[cid].t : '') }); } });
  return out.sort((a, b) => a.acc - b.acc || b.n - a.n).slice(0, limit);
}

/* ---------------- routing ---------------- */
let view = 'today', curDate = null, sylOpen = {}, sylQuery = '', planMonth = null, testsTab = 'new', progTab = 'overview';
function go(v, arg) {
  closeAllSheets();
  reviewing = null;
  if (v === 'day') { view = 'today'; curDate = arg; }
  else if (v === 'chapter') { view = 'syllabus'; const c = CH[arg]; if (c) { sylOpen[c.subject] = true; sylOpen['c:' + arg] = true; setTimeout(() => { const el = document.getElementById('ch-' + arg); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60); } }
  else view = v;
  if (view !== 'today') ensureGuard();
  smoothRender(); if (v !== 'chapter') window.scrollTo(0, 0);
}
function smoothRender() { if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) { try { document.startViewTransition(() => render()); return; } catch (e) { } } render(); }
function render() {
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === (view === 'quiz' ? 'tests' : view)));
  document.documentElement.classList.toggle('dark', !!S.settings.dark);
  $('#fab').classList.toggle('hidden', view === 'quiz');
  $('#nav').classList.toggle('hidden', view === 'quiz');
  updateAiPill();
  const m = $('#main');
  const fn = { today: vToday, plan: vPlan, syllabus: vSyllabus, tests: vTests, progress: vProgress, quiz: vQuiz }[view] || vToday;
  m.innerHTML = '<div class="view">' + fn() + '</div>';
  if (view === 'quiz') afterQuizRender();
}
function updateAiPill() {
  const on = !!AI.key();
  $('#aiDot').classList.toggle('on', on);
  $('#aiPillText').textContent = on ? 'AI on' : 'Add AI key';
  const t = todayISO(); const left = daysBetween(t, LAST);
  $('#topSub').textContent = left >= 0 ? (left + ' days left · plan ends 1 Jun 2027') : 'Plan complete';
}

/* ---------------- source rendering ---------------- */
const CH_LANG = {}; (D.channels || []).forEach(c => { CH_LANG[c.n.toLowerCase()] = c.lang || ''; });
const chLang = n => { const l = CH_LANG[String(n).toLowerCase()] || ''; return l && !/^english/i.test(l) ? l.split(/[\/ ]/)[0] : ''; };
const ytSearch = q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
function srcList(c, which) {
  let h = '';
  if (!which || which === 'read') {
    (c.ncert || []).forEach(n => { h += '<a class="src" href="' + esc(n.u || 'https://ncert.nic.in/textbook.php') + '" target="_blank" rel="noopener"><span class="tag">NCERT</span><span>' + esc(n.l) + '</span></a>'; });
    (c.other || []).forEach(o => { h += '<a class="src" href="' + esc(o.u || '#') + '" target="_blank" rel="noopener"><span class="tag">' + esc(o.tag || 'FREE') + '</span><span>' + esc(o.n) + (o.w ? ' <span class="muted small">— ' + esc(o.w) + '</span>' : '') + '</span></a>'; });
  }
  if (!which || which === 'video') {
    const q = (c.yt && c.yt.q) || ('GPSC ' + c.t);
    h += '<a class="src yt" href="' + ytSearch(q) + '" target="_blank" rel="noopener"><span class="tag">YOUTUBE</span><span>Search: "' + esc(q) + '"</span></a>';
    ((c.yt && c.yt.ch) || []).slice(0, 3).forEach(ch => { const lg = chLang(ch); h += '<a class="src yt" href="' + ytSearch(ch + ' ' + c.t) + '" target="_blank" rel="noopener"><span class="tag">CHANNEL</span><span>' + esc(ch) + ' — ' + esc(c.t) + (lg ? ' <span class="chip warn" style="padding:1px 6px">in ' + esc(lg) + '</span>' : '') + '</span></a>'; });
  }
  return '<div class="srcs">' + h + '</div>';
}
function modeChip(c) { const m = c.mode || 'NCERT'; const cls = m === 'NCERT' ? 'ok' : m === 'NCERT+YouTube' ? 'pri' : 'warn'; return '<span class="chip ' + cls + '">' + esc(m) + '</span>'; }
function prChip(c) { const cls = c.pr === 'high' ? 'bad' : c.pr === 'medium' ? 'warn' : ''; return '<span class="chip ' + cls + '">' + esc((c.pr || 'medium')) + ' priority</span>'; }
function quizBtns(ids, label, n) {
  const j = esc(ids.join(',')); const nn = n ? ' data-n="' + n + '"' : '';
  return '<div class="acts"><button class="btn sm pri" data-act="quizStart" data-ids="' + j + '"' + nn + '>' + ICON.play + (label || 'Take quiz here') + '</button><button class="btn sm" data-act="quizPdf" data-ids="' + j + '"' + nn + '>' + ICON.pdf + 'PDF</button><button class="btn sm" data-act="quizClaude" data-ids="' + j + '"' + nn + '>' + ICON.copy + 'Copy for Claude</button></div>';
}

/* ---------------- TODAY ---------------- */
const KIND = { setup: ['Setup', 'pri'], recall: ['Recall', ''], read: ['Read', 'pri'], video: ['Watch', 'bad'], notes: ['Notes', ''], quiz: ['AI quiz', 'ok'], gma: ['Maths & reasoning', 'warn'], ca: ['Current affairs', 'rest'], revise: ['Revision', 'pri'], test: ['Test', 'warn'], review: ['Review', ''], pyq: ['PYQ paper', 'warn'], mock: ['Mock test', 'bad'], rest: ['Rest', 'rest'], catchup: ['Catch-up', ''], light: ['Light', 'rest'] };
function vToday() {
  const t = todayISO();
  if (!curDate) curDate = DAY[t] ? t : (t < FIRST ? FIRST : LAST);
  const day = DAY[curDate];
  const prev = DAY[addDays(curDate, -1)], next = DAY[addDays(curDate, 1)];
  let h = '<div class="datebar"><button class="icon-btn" data-act="dayNav" data-d="' + (prev ? prev.d : '') + '" ' + (prev ? '' : 'disabled') + ' aria-label="Previous day">' + ICON.left + '</button>' +
    '<div class="mid"><b>' + (curDate === t ? 'Today · ' : '') + fmtDate(curDate, true) + '</b><span>Week ' + day.w + ' · ' + esc(D.phases[day.ph].name) + '</span></div>' +
    '<button class="icon-btn" data-act="dayNav" data-d="' + (next ? next.d : '') + '" ' + (next ? '' : 'disabled') + ' aria-label="Next day">' + ICON.right + '</button></div>';
  h += '<div class="btns" style="margin:-4px 0 10px;justify-content:center;align-items:center">' + (curDate !== t && DAY[t] ? '<button class="btn sm" data-act="dayNav" data-d="' + t + '">Jump to today</button>' : '') + '<input class="btn sm" type="date" aria-label="Pick a date" min="' + FIRST + '" max="' + LAST + '" value="' + curDate + '" data-act-change="pickDate" style="max-width:170px"></div>';
  if (t < FIRST && curDate === FIRST) h += '<div class="notice info">The plan starts on ' + fmtDate(FIRST, true) + '. You can look around and set things up today.</div>';
  if (S.activeQuiz && !S.activeQuiz.submitted) h += '<div class="notice warn row between"><span>Unfinished test: <b>' + esc(S.activeQuiz.title) + '</b></span><button class="btn sm pri" data-act="resumeQuiz">Resume</button></div>';
  if (!S.settings.onboarded) h += '<div class="card" style="border-color:var(--pri)"><h3>👋 Welcome! Start here</h3><p class="small muted" style="margin:0 0 10px">3 quick steps: add your free Gemini key, add this site to your home screen, and check tomorrow\'s plan.</p><button class="btn pri block" data-act="onboard">Show me how (1 minute)</button></div>';
  const p = dayProgress(day);
  const eff = effBlocks(day);
  h += '<div class="card"><div class="row"><div class="grow"><div class="row wrap" style="gap:6px;margin-bottom:6px">' + (D.phases[day.ph] ? '<span class="chip pri">Phase ' + day.ph + '</span>' : '') + '<span class="chip ' + (day.type === 'rest' ? 'rest' : day.type === 'test' || day.type === 'mock' ? 'warn' : '') + '">' + esc(day.tag || day.type) + '</span>' + (day.hours ? '<span class="chip">' + day.hours + ' h planned</span>' : '') + '</div><h2 style="margin:0">' + esc(day.label) + '</h2>' + (day.note ? '<p class="small muted" style="margin:6px 0 0">' + esc(day.note) + '</p>' : '') + '</div>' +
    (p ? '<div class="ring" id="dayRing" style="--p:' + p.p + '"><div>' + p.p + '%</div></div>' : '') + '</div>' +
    (p ? '<div class="btns" style="margin-top:10px"><button class="btn sm ghost" data-act="dayOpts" data-d="' + day.d + '">⇄ Move tasks / buffer day</button></div>' : '') + '</div>';
  if (curDate === t) {
    const bl = backlog(t);
    if (bl.length) h += '<details class="card"><summary class="row between"><span>⏳ ' + bl.length + ' unfinished task' + (bl.length > 1 ? 's' : '') + ' from earlier days</span><span class="chip warn">Catch up</span></summary><p class="small muted">No stress — tick them here when done, or bring them into today.</p><button class="btn sm pri" data-act="pullBacklog" style="margin-bottom:6px">Do them today</button>' +
      bl.slice(0, 30).map(x => '<div class="row" style="padding:6px 0;border-top:1px solid var(--line)"><button class="chk" data-act="tick" data-d="' + x.d + '" data-b="' + x.b.id + '">' + ICON.check + '</button><div class="grow small"><b>' + esc(x.b.t) + '</b><br><span class="muted">' + fmtDate(x.d, true) + '</span></div><button class="btn sm ghost" data-act="bMove" data-key="' + bkey(x.d, x.b.id) + '" data-on="' + x.on + '">Move</button></div>').join('') + (bl.length > 30 ? '<p class="tiny muted">+' + (bl.length - 30) + ' more</p>' : '') + '</details>';
  }
  const nextUp = eff.find(x => x.b.k !== 'rest' && !isDone(x.d, x.b.id));
  if (!openInit[day.d]) { openInit[day.d] = true; if (nextUp) openBlk[bkey(nextUp.d, nextUp.b.id)] = true; }
  h += '<div class="card blocks">' + (eff.length ? eff.map(x => blockHTML(day, x.b, x.d, x.moved, !!nextUp && nextUp.b === x.b && nextUp.d === x.d)).join('') : '<div class="empty">All tasks of this day were moved. Enjoy the free time, or use the optional extras below.</div>') + '</div>';
  if (curDate === t && p && p.done === p.total) h += '<div class="notice ok">🎉 All done for today! Rest, or get ahead using the options below.</div>';
  const nd = DAY[addDays(day.d, 1)];
  if (curDate === t && nd) {
    const ahead = effBlocks(nd).filter(x => ['read', 'gma', 'test', 'quiz', 'revise', 'pyq'].includes(x.b.k) && !isDone(x.d, x.b.id));
    if (ahead.length) h += '<details class="card"><summary class="row between"><span>⏩ Finished early? Do tomorrow\'s work now</span><span class="chip ok">Optional</span></summary><p class="small muted">Bring any of tomorrow\'s tasks into today. Tomorrow becomes lighter.</p>' + ahead.map(x => '<div class="row" style="padding:7px 0;border-top:1px solid var(--line)"><div class="grow small"><b>' + esc(x.b.t) + '</b><br><span class="muted">' + esc((KIND[x.b.k] || [x.b.k])[0]) + ' · ' + fmtDate(nd.d, true) + '</span></div><button class="btn sm pri" data-act="moveTo" data-key="' + bkey(x.d, x.b.id) + '" data-to="' + t + '">Do today</button></div>').join('') + '<button class="btn sm ghost" style="margin-top:6px" data-act="dayNav" data-d="' + nd.d + '">Open tomorrow</button></details>';
  }
  h += extrasHTML(day);
  h += '<div class="card"><h3>My notes for this day</h3><textarea class="input" placeholder="Anything to remember — doubts, page numbers, what to revise…" data-act-input="dayNote" data-d="' + day.d + '">' + esc(S.dayNotes[day.d] || '') + '</textarea><p class="tiny muted" style="margin:6px 0 0">Saved automatically on this device.</p></div>';
  return h;
}
const openBlk = {}, openInit = {};
function weekChapters(date) { const [a] = weekRange(date); return CH_ORDER.filter(id => CH_DATES[id] && CH_DATES[id].some(x => x >= addDays(a, -7) && x <= date)).filter(id => CH[id].subject !== 'gma'); }
function extrasHTML(day) {
  const list = (S.custom[day.d] || []);
  const wk = weekChapters(day.d);
  return '<details class="card"' + (list.length ? ' open' : '') + '><summary class="row between"><span>✨ Optional extras</span><span class="chip">not counted</span></summary><p class="small muted">Only if you feel like it — these never count against your progress.</p>' +
    '<div class="btns">' + (wk.length ? '<button class="btn sm" data-act="quizStart" data-ids="' + wk.slice(-8).join(',') + '" data-n="15" data-kind="mixed" data-title="Bonus test: recent chapters">' + ICON.play + 'Bonus 15-Q test</button>' : '') + '<button class="btn sm" data-act="mistakes">Practise mistakes</button><button class="btn sm" data-act="nav" data-v="tests">Any test</button></div>' +
    '<div style="margin-top:10px">' + list.map(c => '<div class="row" style="padding:6px 0;border-top:1px solid var(--line)"><button class="chk' + (c.done ? ' on' : '') + '" data-act="cTick" data-d="' + day.d + '" data-id="' + c.id + '" aria-label="Done">' + ICON.check + '</button><div class="grow small' + (c.done ? ' muted' : '') + '" style="' + (c.done ? 'text-decoration:line-through' : '') + '">' + esc(c.t) + '</div><button class="btn sm ghost" data-act="cDel" data-d="' + day.d + '" data-id="' + c.id + '" aria-label="Delete">✕</button></div>').join('') + '</div>' +
    '<div class="row" style="gap:8px;margin-top:8px"><input class="input" id="cIn" placeholder="Add my own task (e.g. revise Gir facts)" maxlength="140"><button class="btn pri" data-act="cAdd" data-d="' + day.d + '">Add</button></div></details>';
}
function blockHTML(day, b, origin, moved, isNext) {
  origin = origin || day.d;
  const done = isDone(origin, b.id);
  const [kn, kc] = KIND[b.k] || [b.k, ''];
  let body = '';
  if (b.note) body += '<div class="small muted" style="margin-top:3px">' + esc(b.note) + '</div>';
  const ids = (b.ch || []).filter(id => CH[id]);
  if (b.k === 'read' && ids.length) {
    ids.forEach(id => { const c = CH[id]; body += '<div class="row wrap" style="gap:5px;margin-top:6px">' + modeChip(c) + prChip(c) + (c.sub && c.sub.length ? '' : '') + '</div>' + (c.sub && c.sub.length ? '<div class="small muted" style="margin-top:5px">Cover: ' + esc(c.sub.join(' · ')) + '</div>' : '') + srcList(c, 'read') + '<div class="acts"><button class="btn sm" data-act="chapter" data-id="' + id + '">' + ICON.book + 'Chapter page</button><button class="btn sm" data-act="aiNotes" data-id="' + id + '">' + ICON.spark + 'AI notes</button><button class="btn sm" data-act="aiExplain" data-id="' + id + '">Explain simply</button></div>'; });
  } else if (b.k === 'video' && ids.length) {
    ids.forEach(id => { body += srcList(CH[id], 'video') + '<div class="acts"><button class="btn sm" data-act="aiVideos" data-id="' + id + '">' + ICON.spark + 'AI: find best videos</button></div>'; });
  } else if (b.k === 'notes' && ids.length) {
    body += '<div class="acts">' + ids.map(id => '<button class="btn sm" data-act="chNote" data-id="' + id + '">' + ICON.note + 'My notes: ' + esc(short(CH[id].t)) + '</button>').join('') + '<button class="btn sm" data-act="aiNotes" data-id="' + ids[0] + '">' + ICON.spark + 'Compare with AI notes</button></div>';
  } else if (b.k === 'quiz' && ids.length) {
    const qn = b.n || Math.min(20, defaultN(ids));
    body += '<div class="small muted" style="margin-top:4px">' + ids.map(id => esc(CH[id].t)).join(' + ') + ' · ' + qn + ' questions, split by weightage (high-priority chapters get more)</div>' + quizBtns(ids, '', qn);
  } else if (b.k === 'gma' && ids.length) {
    const c = CH[ids[0]];
    body += srcList(c, null) + '<div class="acts"><button class="btn sm" data-act="aiExplain" data-id="' + c.id + '">' + ICON.spark + 'Explain with tricks</button><button class="btn sm pri" data-act="quizStart" data-ids="' + c.id + '" data-n="15">' + ICON.play + 'Practice 15 Qs</button><button class="btn sm" data-act="quizClaude" data-ids="' + c.id + '" data-n="15">' + ICON.copy + 'Copy for Claude</button></div>';
  } else if (b.k === 'revise') {
    if (ids.length) body += '<div class="srcs">' + ids.map(id => '<div class="src" style="align-items:center"><span class="grow">' + esc(CH[id].t) + '<br><span class="tiny muted">' + esc(SUBJ[CH[id].subject].name) + (CH_DATES[id] ? ' · learnt ' + fmtDate(CH_DATES[id][0]) : '') + '</span></span><button class="btn sm" data-act="chNote" data-id="' + id + '">Notes</button><button class="btn sm" data-act="quizStart" data-ids="' + id + '" data-n="5">5-Q</button></div>').join('') + '</div>';
    else body += '<div class="small muted" style="margin-top:4px">Nothing due today — revise your mistake bank instead.</div>';
    body += '<div class="acts"><button class="btn sm" data-act="mistakes">Practise my mistakes (no AI needed)</button></div>';
  } else if (b.k === 'ca') {
    body += '<div class="srcs">' + D.ca.slice(0, 4).map(s => '<a class="src" href="' + esc(s.u) + '" target="_blank" rel="noopener"><span class="tag">FREE</span><span>' + esc(s.n) + (s.w ? ' <span class="muted small">— ' + esc(s.w) + '</span>' : '') + '</span></a>').join('') + '</div><div class="acts"><button class="btn sm" data-act="caQuiz">' + ICON.spark + 'AI current-affairs quiz</button></div>';
  } else if (b.k === 'test' || b.k === 'mock') {
    const n = b.n || 50;
    body += '<div class="acts"><button class="btn sm pri" data-act="quizStart" data-ids="' + esc(ids.join(',')) + '" data-n="' + n + '" data-kind="' + (b.k === 'mock' ? 'mock' : 'weekly') + '" data-title="' + esc(b.t) + '"' + (b.paper ? ' data-paper="' + esc(b.paper) + '"' : '') + '>' + ICON.play + 'Start ' + n + '-Q test</button><button class="btn sm" data-act="quizPdf" data-ids="' + esc(ids.join(',')) + '" data-n="' + n + '" data-kind="' + (b.k === 'mock' ? 'mock' : 'weekly') + '" data-title="' + esc(b.t) + '"' + (b.paper ? ' data-paper="' + esc(b.paper) + '"' : '') + '>' + ICON.pdf + 'PDF</button><button class="btn sm" data-act="quizClaude" data-ids="' + esc(ids.join(',')) + '" data-n="' + n + '" data-kind="' + (b.k === 'mock' ? 'mock' : 'weekly') + '" data-title="' + esc(b.t) + '"' + (b.paper ? ' data-paper="' + esc(b.paper) + '"' : '') + '>' + ICON.copy + 'Copy for Claude</button><button class="btn sm" data-act="logScore" data-title="' + esc(b.t) + '" data-n="' + n + '">Log a paper score</button></div>';
  } else if (b.k === 'pyq') {
    body += '<div class="srcs">' + D.pyq.slice(0, 2).map(s => '<a class="src" href="' + esc(s.u) + '" target="_blank" rel="noopener"><span class="tag">OFFICIAL</span><span>' + esc(s.n) + '</span></a>').join('') + '</div><div class="acts"><button class="btn sm pri" data-act="logScore" data-title="' + esc(b.t) + '" data-n="' + (b.n || 200) + '">Log my score</button></div>';
  } else if (b.k === 'setup') {
    if (b.link) body += '<div class="srcs"><a class="src" href="' + esc(b.link.u) + '" target="_blank" rel="noopener"><span class="tag">OPEN</span><span>' + esc(b.link.n) + '</span></a></div>';
    if (b.action) body += '<div class="acts"><button class="btn sm pri" data-act="' + esc(b.action) + '">' + esc(b.actionLabel || 'Open') + '</button></div>';
  } else if (b.k === 'review') {
    body += '<div class="acts"><button class="btn sm" data-act="weeklyReview">' + ICON.spark + 'My weekly review</button><button class="btn sm" data-act="mistakes">Practise mistakes</button></div>';
  } else if (b.k === 'catchup') {
    body += '<div class="acts"><button class="btn sm" data-act="dayNav" data-d="' + todayISO() + '">See unfinished tasks</button></div>';
  }
  if (b.k === 'rest') return '<div class="block"><div class="bhead"><div class="tcol">' + (b.s ? esc(b.s) : '') + '</div><div class="bbody"><div class="kind" style="color:var(--rest)">Rest</div><div class="btitle">' + esc(b.t) + '</div>' + (b.note ? '<div class="small muted">' + esc(b.note) + '</div>' : '') + '</div></div></div>';
  const key = bkey(origin, b.id); const open = !!openBlk[key];
  const head = '<div class="bhead" data-act="bToggle" data-key="' + key + '"><div class="tcol">' + (moved ? '<span class="chip ok" style="padding:1px 6px">Moved</span>' : esc(b.s || '') + (b.e ? '<br>–' + esc(b.e) : '')) + '</div><div class="bbody"><div class="kind" style="color:var(--' + (kc || 'muted') + ')">' + esc(kn) + (isNext && !done ? ' <span class="chip pri nextup" style="padding:1px 7px;margin-left:4px">Next up</span>' : '') + '</div><div class="btitle">' + esc(b.t) + '</div>' + (moved ? '<div class="tiny muted">from ' + fmtDate(origin, true) + '</div>' : '') + '</div><span class="chev" aria-hidden="true">▾</span><button class="chk' + (done ? ' on' : '') + '" data-act="tick" data-d="' + origin + '" data-b="' + b.id + '" aria-label="Mark done">' + ICON.check + '</button></div>';
  const foot = '<div class="acts"><button class="btn sm ghost" data-act="bMove" data-key="' + key + '" data-on="' + day.d + '">⇄ Move to another day</button></div>';
  return '<div class="block' + (done ? ' done' : '') + (open ? ' open' : '') + '" data-key="' + key + '">' + head + '<div class="bdetail"><div><div class="bdin">' + body + foot + '</div></div></div></div>';
}
const short = t => t.length > 26 ? t.slice(0, 24) + '…' : t;

/* ---------------- PLAN ---------------- */
function vPlan() {
  const t = todayISO();
  const months = []; DAYS.forEach(d => { const k = d.d.slice(0, 7); if (!months.includes(k)) months.push(k); });
  if (!planMonth) planMonth = months.includes(t.slice(0, 7)) ? t.slice(0, 7) : months[0];
  let h = '<h1>Your 6-month plan</h1><p class="sub">22 Nov 2026 → 1 Jun 2027 · tap any day to open it</p>';
  h += '<div class="card"><h3>Phases</h3>' + Object.keys(D.phases).map(k => { const ph = D.phases[k]; const ds = DAYS.filter(d => String(d.ph) === k); if (!ds.length) return ''; const done = ds.reduce((a, d) => { const p = dayProgress(d); return a + (p ? p.done : 0); }, 0), tot = ds.reduce((a, d) => { const p = dayProgress(d); return a + (p ? p.total : 0); }, 0); const now = t >= ds[0].d && t <= ds[ds.length - 1].d; return '<div style="padding:8px 0;border-top:1px solid var(--line)"><div class="row between"><b class="small">' + (now ? '▶ ' : '') + 'Phase ' + k + ': ' + esc(ph.name) + '</b><span class="tiny muted">' + fmtDate(ds[0].d) + ' – ' + fmtDate(ds[ds.length - 1].d) + '</span></div><div class="tiny muted" style="margin:2px 0 5px">' + esc(ph.desc) + '</div><div class="bar"><i style="width:' + pct(done, tot) + '%"></i></div></div>'; }).join('') + '</div>';
  h += '<div class="seg">' + months.map(m => '<button class="' + (m === planMonth ? 'on' : '') + '" data-act="planMonth" data-m="' + m + '">' + MON[Number(m.slice(5)) - 1] + ' ' + m.slice(2, 4) + '</button>').join('') + '</div>';
  const first = parseISO(planMonth + '-01'); const startPad = (first.getDay() + 6) % 7; // Monday-first
  const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  let g = '<div class="cal">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => '<div class="hd">' + x + '</div>').join('');
  for (let i = 0; i < startPad; i++) g += '<div class="cday blank"></div>';
  for (let dn = 1; dn <= dim; dn++) {
    const iso = planMonth + '-' + pad(dn); const day = DAY[iso];
    if (!day) { g += '<div class="cday" style="opacity:.35"><b>' + dn + '</b></div>'; continue; }
    const p = dayProgress(day);
    const cls = ['cday']; if (iso === t) cls.push('today'); if (day.type === 'rest') cls.push('rest'); else if (day.type === 'test' || day.type === 'mock' || day.type === 'pyq') cls.push('test'); if (p && p.p === 100) cls.push('full');
    g += '<div class="' + cls.join(' ') + '" data-act="dayNav" data-d="' + iso + '"><b>' + dn + '</b><span class="ct">' + esc(day.short || '') + '</span>' + (p ? '<span class="pb"><i style="width:' + p.p + '%"></i></span>' : '<span></span>') + '</div>';
  }
  g += '</div><div class="legend"><span class="chip ok">All done</span><span class="chip warn">Test / mock</span><span class="chip rest">Rest / holiday</span><span class="chip" style="outline:2px solid var(--pri)">Today</span></div>';
  h += '<div class="card">' + g + '</div>';
  // week list
  const wk = {}; DAYS.filter(d => d.d.slice(0, 7) === planMonth).forEach(d => { (wk[d.w] = wk[d.w] || []).push(d); });
  h += Object.keys(wk).map(w => '<div class="card"><h3>Week ' + w + '</h3>' + wk[w].map(d => { const p = dayProgress(d); return '<div class="row" style="padding:7px 0;border-top:1px solid var(--line);cursor:pointer" data-act="dayNav" data-d="' + d.d + '"><div style="width:62px" class="small"><b>' + WD[parseISO(d.d).getDay()] + '</b> ' + parseISO(d.d).getDate() + '</div><div class="grow small">' + esc(d.label) + '</div>' + (p ? '<span class="chip ' + (p.p === 100 ? 'ok' : '') + '">' + p.p + '%</span>' : '<span class="chip rest">Rest</span>') + '</div>'; }).join('') + '</div>').join('');
  return h;
}

/* ---------------- SYLLABUS ---------------- */
function vSyllabus() {
  const total = CH_ORDER.length, done = CH_ORDER.filter(chapDone).length;
  let h = '<h1>Syllabus & sources</h1><p class="sub">' + D.subjects.length + ' subjects · ' + total + ' chapters · ' + done + ' completed. Every source here is free.</p>';
  h += '<div class="card"><div class="row wrap" style="gap:6px"><span class="chip ok">NCERT</span><span class="small muted">NCERT alone is enough</span></div><div class="row wrap" style="gap:6px;margin-top:6px"><span class="chip pri">NCERT+YouTube</span><span class="small muted">read NCERT, then watch one video</span></div><div class="row wrap" style="gap:6px;margin-top:6px"><span class="chip warn">YouTube/Other</span><span class="small muted">NCERT does not cover it — use the listed free source</span></div></div>';
  h += '<div class="search"><input class="input" type="search" placeholder="Search a chapter or topic (e.g. Dholavira, GST, syllogism)" value="' + esc(sylQuery) + '" data-act-input="sylSearch"></div>';
  return h + '<div id="sylList">' + sylListHTML() + '</div>';
}
function sylListHTML() {
  let h = '';
  const q = sylQuery.trim().toLowerCase();
  D.subjects.forEach(s => {
    const chs = s.chapters.filter(c => !q || (c.t + ' ' + (c.sub || []).join(' ') + ' ' + (c.unit || '')).toLowerCase().includes(q));
    if (q && !chs.length) return;
    const dn = s.chapters.filter(c => chapDone(c.id)).length;
    const open = q || sylOpen[s.id];
    h += '<div class="card"><div class="subj" data-act="sylToggle" data-id="' + s.id + '"><div class="sicon" style="background:' + esc(s.color) + '">' + esc(s.short) + '</div><div class="grow"><b>' + esc(s.name) + '</b><div class="tiny muted">' + esc(s.paper) + (s.weight ? ' · ~' + esc(s.weight) + ' Qs per paper' : '') + ' · ' + dn + '/' + s.chapters.length + ' done</div><div class="bar" style="margin-top:6px"><i style="width:' + pct(dn, s.chapters.length) + '%;background:' + esc(s.color) + '"></i></div></div><span class="muted">' + (open ? '▾' : '▸') + '</span></div>';
    if (open) {
      h += '<div style="margin-top:10px">' + (s.tip ? '<div class="notice info small">' + esc(s.tip) + '</div>' : '');
      let lastUnit = '';
      chs.forEach(c => { if (c.unit && c.unit !== lastUnit) { lastUnit = c.unit; h += '<div class="kind muted" style="margin:10px 0 2px">' + esc(c.unit) + '</div>'; } h += chapterHTML(c); });
      h += '<div class="acts"><button class="btn sm" data-act="quizStart" data-ids="' + esc(s.chapters.filter(c => chapDone(c.id)).map(c => c.id).join(',') || s.chapters.map(c => c.id).join(',')) + '" data-n="25" data-title="' + esc(s.name) + ' — subject test">' + ICON.play + 'Subject test (25 Qs)</button></div></div>';
    }
    h += '</div>';
  });
  return h || '<div class="card empty">Nothing found for "' + esc(sylQuery) + '".</div>';
}
function chapterHTML(c) {
  const st = chapState(c.id); const open = sylOpen['c:' + c.id];
  const dates = CH_DATES[c.id];
  const steps = ['read', 'video', 'notes', 'quiz', 'done'];
  const lab = { read: 'Read', video: 'Video', notes: 'Notes', quiz: 'Quiz', done: '✓ Done' };
  let h = '<div class="chap" id="ch-' + c.id + '"><div class="chap-h" data-act="chToggle" data-id="' + c.id + '"><div class="grow"><b style="font-size:15px' + (st.done ? ';color:var(--ok)' : '') + '">' + esc(c.t) + '</b><div class="row wrap" style="gap:5px;margin-top:4px">' + modeChip(c) + prChip(c) + (dates ? '<span class="chip">📅 ' + fmtDate(dates[0]) + (dates.length > 1 ? ' +' + (dates.length - 1) : '') + '</span>' : '') + (c.h ? '<span class="chip">~' + c.h + ' h</span>' : '') + '</div></div><span class="muted">' + (open ? '▾' : '▸') + '</span></div>';
  h += '<div class="steps">' + steps.map(k => '<button class="step' + (st[k] ? ' on' : '') + '" data-act="chStep" data-id="' + c.id + '" data-k="' + k + '">' + lab[k] + '</button>').join('') + '</div>';
  if (open) {
    if (c.sub && c.sub.length) h += '<div class="small" style="margin-top:8px"><b>Subtopics:</b> ' + esc(c.sub.join(' · ')) + '</div>';
    if (c.why) h += '<div class="small muted" style="margin-top:4px">' + esc(c.why) + '</div>';
    h += srcList(c);
    h += quizBtns([c.id]);
    h += '<div class="acts"><button class="btn sm" data-act="aiNotes" data-id="' + c.id + '">' + ICON.spark + 'AI notes</button><button class="btn sm" data-act="aiExplain" data-id="' + c.id + '">Explain simply</button><button class="btn sm" data-act="aiVideos" data-id="' + c.id + '">AI: best videos</button><button class="btn sm" data-act="chNote" data-id="' + c.id + '">' + ICON.note + 'My notes</button>' + (dates ? '<button class="btn sm" data-act="dayNav" data-d="' + dates[0] + '">Open planned day</button>' : '') + '</div>';
    const s = quizStats().byCh[c.id]; if (s) h += '<div class="small muted" style="margin-top:6px">Quiz record: ' + s.c + '/' + s.n + ' correct (' + pct(s.c, s.n) + '%)</div>';
  }
  return h + '</div>';
}

/* ---------------- TESTS ---------------- */
let builder = { kind: 'chapter', subject: '', ids: [], n: 10, title: '' };
function vTests() {
  let h = '<h1>Tests & quizzes</h1><p class="sub">AI makes GPSC-style questions. Take them here (scores are saved), download a PDF, or copy the prompt into Claude.</p>';
  h += '<div class="seg">' + [['new', 'New'], ['paste', 'Paste'], ['saved', 'Saved' + (S.saved.length ? ' ' + S.saved.length : '')], ['history', 'History' + (S.attempts.length ? ' ' + S.attempts.length : '')]].map(([k, l]) => '<button class="' + (testsTab === k ? 'on' : '') + '" data-act="testsTab" data-k="' + k + '">' + l + '</button>').join('') + '</div>';
  if (S.activeQuiz) h += '<div class="notice warn row between"><span>You have an unfinished test: <b>' + esc(S.activeQuiz.title) + '</b></span><button class="btn sm pri" data-act="resumeQuiz">Resume</button></div>';
  if (testsTab === 'new') h += testBuilderHTML();
  else if (testsTab === 'paste') h += pasteHTML();
  else if (testsTab === 'saved') h += savedHTML();
  else h += historyHTML();
  return h;
}
function testBuilderHTML() {
  const kinds = [['chapter', 'One chapter'], ['subject', 'Whole subject'], ['custom', 'Pick chapters'], ['mock', 'Full mock (GPSC pattern)'], ['mistakes', 'My mistakes (no AI)'], ['ca', 'Current affairs'], ['manual', 'Log a paper score']];
  let h = '<div class="card"><label class="lbl">Type of test</label><select class="input" data-act-change="bKind">' + kinds.map(([k, l]) => '<option value="' + k + '"' + (builder.kind === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  const subjOpts = '<option value="">Choose subject…</option>' + D.subjects.map(s => '<option value="' + s.id + '"' + (builder.subject === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('');
  if (builder.kind === 'chapter' || builder.kind === 'subject' || builder.kind === 'custom') {
    h += '<label class="lbl">Subject</label><select class="input" data-act-change="bSubject">' + subjOpts + '</select>';
    if (builder.subject) {
      const s = SUBJ[builder.subject];
      if (builder.kind === 'chapter') h += '<label class="lbl">Chapter</label><select class="input" data-act-change="bChapter"><option value="">Choose chapter…</option>' + s.chapters.map(c => '<option value="' + c.id + '"' + (builder.ids[0] === c.id ? ' selected' : '') + '>' + (chapDone(c.id) ? '✓ ' : '') + esc(c.t) + '</option>').join('') + '</select>';
      if (builder.kind === 'custom') h += '<label class="lbl">Tick chapters (from any subject — switch subject above to add more)</label><div style="max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:4px 10px">' + s.chapters.map(c => '<label class="row small" style="padding:7px 0;border-bottom:1px solid var(--line)"><input type="checkbox" data-act-change="bPick" value="' + c.id + '"' + (builder.ids.includes(c.id) ? ' checked' : '') + ' style="width:20px;height:20px"><span class="grow">' + esc(c.t) + '</span></label>').join('') + '</div><p class="tiny muted">' + builder.ids.length + ' chapter(s) selected' + (builder.ids.length ? ': ' + esc(builder.ids.map(id => short(CH[id].t)).join(', ')) : '') + '</p>';
    }
  }
  if (builder.kind === 'mock') h += '<label class="lbl">Paper</label><select class="input" data-act-change="bPaper">' + D.exam.papers.map(p => '<option' + (builder.paper === p.id ? ' selected' : '') + ' value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('') + '</select><p class="tiny muted">Questions are spread across subjects using GPSC previous-year weightage. Big tests are made in parts of 40 questions (fewer AI calls).</p>';
  if (builder.kind === 'manual') {
    return h + '<label class="lbl">Test name</label><input class="input" id="mTitle" placeholder="e.g. GPSC 2024 GS-1 official paper"><div class="row" style="gap:8px"><div class="grow"><label class="lbl">Total Qs</label><input class="input" id="mN" type="number" inputmode="numeric" value="200"></div><div class="grow"><label class="lbl">Correct</label><input class="input" id="mC" type="number" inputmode="numeric"></div><div class="grow"><label class="lbl">Wrong</label><input class="input" id="mW" type="number" inputmode="numeric"></div></div><button class="btn pri block" style="margin-top:12px" data-act="saveManual">Save score</button></div>';
  }
  if (builder.kind === 'mistakes') { const n = Object.values(S.wrong).filter(w => !w.fixed).length; return h + '<p class="small muted">' + n + ' questions in your mistake bank. These are questions you got wrong earlier — no AI or internet needed.</p><button class="btn pri block" data-act="mistakes"' + (n ? '' : ' disabled') + '>Practise mistakes</button></div>'; }
  const ids = builderIds();
  const n = builder.kind === 'mock' ? (builder.n || 100) : (builder.n || (ids.length ? defaultN(ids) : 10));
  h += '<label class="lbl">Number of questions: <b id="bNval">' + n + '</b></label><input type="range" min="5" max="' + (builder.kind === 'mock' ? 200 : 100) + '" step="5" value="' + n + '" data-act-input="bN" style="width:100%">';
  h += '<p class="tiny muted">' + (ids.length ? 'Suggested by weightage: ' + (builder.kind === 'mock' ? 100 : defaultN(ids)) + '. High-priority chapters get more questions.' : '') + '</p>';
  const ready = builder.kind === 'mock' || builder.kind === 'ca' || ids.length;
  h += '<div class="btns" style="margin-top:6px"><button class="btn pri grow" data-act="bGo" data-mode="take"' + (ready ? '' : ' disabled') + '>' + ICON.play + 'Take test here</button><button class="btn grow" data-act="bGo" data-mode="pdf"' + (ready ? '' : ' disabled') + '>' + ICON.pdf + 'Make PDF</button></div><button class="btn block" style="margin-top:8px" data-act="bGo" data-mode="claude"' + (ready ? '' : ' disabled') + '>' + ICON.copy + 'Copy prompt for Claude (if Gemini fails)</button></div>';
  h += '<div class="card"><h3>Exam pattern (prelims)</h3>' + D.exam.summary.map(x => '<div class="kv"><span class="muted">' + esc(x[0]) + '</span><b style="text-align:right">' + esc(x[1]) + '</b></div>').join('') + '<div class="srcs" style="margin-top:10px">' + D.pyq.map(s => '<a class="src" href="' + esc(s.u) + '" target="_blank" rel="noopener"><span class="tag">PYQ</span><span>' + esc(s.n) + (s.w ? ' <span class="muted small">— ' + esc(s.w) + '</span>' : '') + '</span></a>').join('') + '</div></div>';
  return h;
}
function builderIds() {
  if (builder.kind === 'chapter') return builder.ids.slice(0, 1);
  if (builder.kind === 'subject') return builder.subject ? SUBJ[builder.subject].chapters.map(c => c.id) : [];
  if (builder.kind === 'custom') return builder.ids.slice();
  if (builder.kind === 'mock') { const p = D.exam.papers.find(x => x.id === (builder.paper || D.exam.papers[0].id)); return p ? p.subjects.flatMap(sid => SUBJ[sid] ? SUBJ[sid].chapters.map(c => c.id) : []) : []; }
  return [];
}
function builderSpec() {
  const ids = builderIds();
  if (builder.kind === 'ca') return { kind: 'ca', ids: [], n: builder.n || 20, title: 'Current affairs quiz', topic: 'Current affairs relevant to GPSC prelims: national, international and Gujarat (government schemes, appointments, awards, sports, science & tech, environment, economy, places in news) from the last 12 months', extra: 'Prefer facts that are well established. Include at least 30% Gujarat-related questions.', grounding: true };
  if (builder.kind === 'mock') {
    const p = D.exam.papers.find(x => x.id === (builder.paper || D.exam.papers[0].id)) || D.exam.papers[0];
    const n = builder.n || 100;
    const subj = p.subjects.filter(sid => SUBJ[sid]);
    const k = largestRemainder(subj.map(sid => Number(SUBJ[sid].weight) || 10), n);
    const alloc = {}, ids2 = [];
    subj.forEach((sid, si) => {
      const chs = SUBJ[sid].chapters; // random jitter so every mock samples different chapters
      largestRemainder(chs.map(c => (PR_W[c.pr] || 2) * (0.6 + 0.8 * Math.random())), k[si]).forEach((v, i) => { if (v) { alloc[chs[i].id] = v; ids2.push(chs[i].id); } });
    });
    return { kind: 'mock', ids: ids2, n, title: 'Mock — ' + p.name, fixedAlloc: alloc };
  }
  const n = builder.n || (ids.length ? defaultN(ids) : 10);
  const s = makeSpec(builder.kind, ids, n, builder.kind === 'subject' && builder.subject ? SUBJ[builder.subject].name + ' — subject test' : '');
  return s;
}
function pasteHTML() {
  return '<div class="card"><h3>Paste Claude\'s reply</h3><ol class="small" style="padding-left:18px;margin:0 0 10px"><li>Tap <b>Copy for Claude</b> on any quiz button.</li><li>Open <a href="https://claude.ai/new" target="_blank" rel="noopener">claude.ai</a>, paste, send.</li><li>When Claude finishes, tap its <b>Copy</b> button (below the answer).</li><li>Come back here, paste below, tap <b>Load quiz</b>.</li></ol>' +
    '<textarea class="input" id="pasteBox" style="min-height:180px" placeholder="Paste Claude\'s full reply here (the ```json block)…"></textarea>' +
    '<div class="btns" style="margin-top:8px"><button class="btn sm" data-act="pasteClip">' + ICON.paste + 'Paste from clipboard</button><label class="btn sm">Upload .txt / .json<input type="file" accept=".txt,.json,.md,text/plain,application/json" data-act-change="pasteFile" style="display:none"></label></div>' +
    '<div class="btns" style="margin-top:10px"><button class="btn pri grow" data-act="pasteLoad" data-mode="take">' + ICON.play + 'Load & take quiz</button><button class="btn grow" data-act="pasteLoad" data-mode="save">Save for later</button><button class="btn grow" data-act="pasteLoad" data-mode="pdf">' + ICON.pdf + 'PDF</button></div>' +
    (pending && pending.parts ? '<div class="notice info" style="margin-top:12px">Building: <b>' + esc(pending.title) + '</b> — ' + pending.qs.length + ' of ' + pending.n + ' questions collected (' + pending.got + '/' + pending.parts.length + ' parts). Copy the next part, paste Claude\'s reply above and tap Load.<div class="btns" style="margin-top:8px">' + pending.parts.map((pp, i) => '<button class="btn sm' + (i === pending.got ? ' pri' : '') + '" data-act="pendingCopy" data-i="' + i + '">' + ICON.copy + 'Copy part ' + (i + 1) + (i < pending.got ? ' ✓' : '') + '</button>').join('') + '<a class="btn sm" href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude ↗</a></div><div class="btns" style="margin-top:8px"><button class="btn sm" data-act="pendingStart"' + (pending.qs.length ? '' : ' disabled') + '>Start with what I have</button><button class="btn sm ghost" data-act="pendingClear">Cancel</button></div></div>' : '') + '</div>';
}
function savedHTML() {
  if (!S.saved.length) return '<div class="card empty">No saved tests yet. Generated tests you don\'t take right away are kept here (you can also re-download the PDF).</div>';
  return S.saved.slice().reverse().map(z => '<div class="card"><div class="row between"><div class="grow"><b>' + esc(z.title) + '</b><div class="tiny muted">' + z.qs.length + ' questions · made ' + fmtDate(isoOf(new Date(z.ts)), true) + '</div></div></div><div class="acts"><button class="btn sm pri" data-act="savedTake" data-id="' + z.id + '">' + ICON.play + 'Take</button><button class="btn sm" data-act="savedPdf" data-id="' + z.id + '">' + ICON.pdf + 'PDF</button><button class="btn sm danger" data-act="savedDel" data-id="' + z.id + '">Delete</button></div></div>').join('');
}
function historyHTML() {
  if (!S.attempts.length) return '<div class="card empty">No test taken yet. Your scores will be listed here.</div>';
  return '<div class="card"><table class="t"><tr><th>Date</th><th>Test</th><th>Score</th><th></th></tr>' + S.attempts.slice().reverse().map(a => '<tr><td class="small">' + fmtDate(a.date) + '</td><td class="small">' + esc(a.title) + '<br><span class="tiny muted">' + a.correct + '✓ ' + a.wrong + '✗ ' + a.skipped + ' skip</span></td><td><b>' + a.net + '</b><span class="tiny muted">/' + a.max + '</span><br><span class="tiny muted">' + pct(a.correct, a.n) + '%</span></td><td>' + (a.qs ? '<button class="btn sm" data-act="review" data-id="' + a.id + '">Review</button>' : '') + '<button class="btn sm ghost" data-act="attDel" data-id="' + a.id + '" aria-label="Delete">✕</button></td></tr>').join('') + '</table></div>';
}

/* ---------------- quiz generation flow ---------------- */
let pending = null; // multi-part Claude collection
function specFromEl(el) {
  const ids = (el.dataset.ids || '').split(',').filter(id => CH[id]);
  const kind = el.dataset.kind || (ids.length > 1 ? 'mixed' : 'chapter');
  if (el.dataset.paper) { const keep = builder; builder = { kind: 'mock', paper: el.dataset.paper, n: Number(el.dataset.n) || 100, ids: [] }; const s = builderSpec(); builder = keep; s.title = el.dataset.title || s.title; return s; }
  return makeSpec(kind, ids, Number(el.dataset.n) || 0, el.dataset.title || '');
}
function quizSpecMeta(spec) { return { kind: spec.kind, ids: spec.ids, title: spec.title }; }
async function generate(spec, mode) {
  const parts = spec.fixedAlloc ? splitFixed(spec) : specParts(spec);
  if (!AI.key()) { return claudeFlow(spec, parts, mode, true); }
  const ov = openSheet('Making your test…', '<div class="row"><span class="spin"></span><span id="genMsg">Asking Gemini for ' + spec.n + ' GPSC-style questions…</span></div><p class="small muted" style="margin-top:10px">This usually takes 10–40 seconds' + (parts.length > 1 ? ' per part (' + parts.length + ' parts)' : '') + '. Keep this screen open.</p><button class="btn block" data-close style="margin-top:8px">Cancel</button>', { modal: true });
  const ctrl = new AbortController(); let cancelled = false;
  ov.addEventListener('click', e => { if (e.target.closest('[data-close]')) { cancelled = true; ctrl.abort(); } });
  let qs = [];
  try {
    for (let i = 0; i < parts.length; i++) {
      if (cancelled) return;
      const m = $('#genMsg', ov); if (m) m.textContent = parts.length > 1 ? 'Making part ' + (i + 1) + ' of ' + parts.length + ' (' + qs.length + ' questions ready)…' : 'Asking Gemini for ' + spec.n + ' GPSC-style questions…';
      let got = [];
      for (let tries = 0; tries < 2 && got.length < Math.ceil(parts[i].n * 0.6); tries++) {
        const text = await AI.call(P.quiz(parts[i]), { json: !parts[i].grounding, temperature: 0.8, signal: ctrl.signal, grounding: !!parts[i].grounding });
        got = parseQuiz(text).questions;
      }
      if (!got.length) throw new Error('Gemini did not return usable questions. Try again, or use "Copy for Claude".');
      qs = qs.concat(tagQs(got.slice(0, parts[i].n), parts[i].ids));
    }
  } catch (e) {
    if (cancelled || e.name === 'AbortError') return;
    closeSheet(ov);
    if (qs.length >= 5) { toast('Only part of the test could be made (' + qs.length + ' Qs). ' + e.message, 'err', 7000); }
    else { aiErrorSheet(e, spec, parts, mode); return; }
  }
  if (cancelled) return;
  closeSheet(ov);
  deliver({ id: uid(), ts: Date.now(), title: spec.title, kind: spec.kind, ids: spec.ids, src: 'gemini', qs }, mode);
}
function splitFixed(spec) {
  // spec.fixedAlloc: {chapterId: count}; split into parts of <=25 preserving allocation
  const parts = []; let cur = { ids: [], n: 0, alloc: {} };
  spec.ids.forEach(id => { let left = spec.fixedAlloc[id]; while (left > 0) { const take = Math.min(40 - cur.n, left); cur.ids.push(id); cur.alloc[id] = (cur.alloc[id] || 0) + take; cur.n += take; left -= take; if (cur.n >= 40) { parts.push(cur); cur = { ids: [], n: 0, alloc: {} }; } } });
  if (cur.n) parts.push(cur);
  return parts.map((p, i) => Object.assign({}, spec, { ids: p.ids, n: p.n, alloc: p.alloc, part: (i + 1) + '/' + parts.length }));
}
function tagQs(qs, ids) { return qs.map(q => Object.assign(q, { cid: matchChapter(q.chapter, ids) })); }
function aiErrorSheet(e, spec, parts, mode) {
  const ov = openSheet('AI could not make the test', '<div class="notice bad">' + esc(e.message) + '</div><p class="small">No problem — you can make the same test with Claude (free at claude.ai):</p><button class="btn pri block" data-x="claude">' + ICON.copy + 'Use Claude instead</button><button class="btn block" style="margin-top:8px" data-x="retry">Try Gemini again</button><button class="btn block ghost" style="margin-top:8px" data-x="key">Check my AI key</button>');
  ov.addEventListener('click', ev => { const b = ev.target.closest('[data-x]'); if (!b) return; closeSheet(ov); if (b.dataset.x === 'claude') claudeFlow(spec, parts, mode); else if (b.dataset.x === 'retry') generate(spec, mode); else openAiSettings(); });
}
function claudeFlow(spec, parts, mode, noKey) {
  pending = { id: uid(), title: spec.title, kind: spec.kind, ids: spec.ids, n: spec.n, parts: parts.map(p => ({ ids: p.ids, n: p.n, prompt: P.quiz(p) })), got: 0, qs: [], mode: mode === 'claude' ? 'take' : mode };
  S.pending = pending; save();
  const ov = openSheet('Make this test with Claude', (noKey ? '<div class="notice info">No Gemini key added yet, so we\'ll use Claude. (You can add a free Gemini key any time from the top-right button.)</div>' : '') +
    '<p class="small"><b>' + esc(spec.title) + '</b> · ' + spec.n + ' questions' + (parts.length > 1 ? ' · in ' + parts.length + ' parts (copy each part, one at a time)' : '') + '</p>' +
    '<ol class="small" style="padding-left:18px"><li>Tap <b>Copy prompt' + (parts.length > 1 ? ' — part 1' : '') + '</b>.</li><li>Tap <b>Open Claude</b>, paste it and send.</li><li>Copy Claude\'s whole reply, come back, paste in the box below.</li></ol>' +
    '<div class="btns">' + parts.map((p, i) => '<button class="btn sm' + (i === 0 ? ' pri' : '') + '" data-cp="' + i + '">' + ICON.copy + 'Copy prompt' + (parts.length > 1 ? ' — part ' + (i + 1) : '') + '</button>').join('') + '<a class="btn sm" href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude ↗</a></div>' +
    '<label class="lbl">Paste Claude\'s reply' + (parts.length > 1 ? ' (one part at a time)' : '') + '</label><textarea class="input" id="cPaste" placeholder="Paste here…"></textarea><div class="btns" style="margin-top:8px"><button class="btn sm" data-cpaste>' + ICON.paste + 'Paste from clipboard</button></div><div id="cStat" class="small muted" style="margin-top:6px"></div><button class="btn pri block" style="margin-top:10px" data-cload>Add this reply</button>' +
    '<details style="margin-top:12px"><summary class="small muted">See the prompt text</summary><pre class="code">' + esc(pending.parts[0].prompt) + '</pre></details>');
  const stat = () => { const s = $('#cStat', ov); if (s) s.textContent = pending ? pending.qs.length + ' of ' + pending.n + ' questions collected.' : ''; };
  stat();
  ov.addEventListener('click', async e => {
    const cp = e.target.closest('[data-cp]'); if (cp) { copyText(pending.parts[Number(cp.dataset.cp)].prompt, 'Prompt copied — now paste it in Claude'); cp.classList.add('ok'); return; }
    if (e.target.closest('[data-cpaste]')) { try { $('#cPaste', ov).value = await navigator.clipboard.readText(); } catch (er) { toast('Long-press the box and choose Paste.'); } return; }
    if (e.target.closest('[data-cload]')) {
      const r = parseQuiz($('#cPaste', ov).value);
      if (!r.questions.length) { toast('Could not find questions in that text. Copy Claude\'s whole reply and try again.', 'err', 5000); return; }
      pending.qs = pending.qs.concat(tagQs(r.questions, pending.ids)); pending.got++; S.pending = pending; save();
      $('#cPaste', ov).value = ''; stat();
      if (pending.qs.length >= pending.n * 0.95 || pending.got >= pending.parts.length) { closeSheet(ov); finishPending(); }
      else toast('Part added. Now copy the next part prompt.', 'ok');
    }
  });
}
function finishPending() {
  if (!pending || !pending.qs.length) return;
  const z = { id: pending.id, ts: Date.now(), title: pending.title, kind: pending.kind, ids: pending.ids, src: 'claude', qs: pending.qs };
  const mode = pending.mode; pending = null; S.pending = null; save(); deliver(z, mode);
}
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// options that refer to other options ("All of the above", "Both A and B") must keep their order
const POS_DEP = /\b(all|none|both|neither)\b[^.]{0,25}\b(above|these|of them|options?)\b|\b(both|either|neither)\s+\(?[a-d]\)?\s+(and|or|nor)\s+\(?[a-d]\)?(\s|$)|^\s*(all|none) of (the )?(above|these)\s*$/i;
function balanceQuiz(qs) {
  // spread correct answers evenly over A-D whatever position the AI chose, so "always B" patterns can't be exploited
  const movable = qs.map((q, i) => (q.options.length === 4 && !q.options.some(o => POS_DEP.test(o))) ? i : -1).filter(i => i >= 0);
  const targets = shuffleArr(movable.map((_, k) => k % 4));
  movable.forEach((qi, k) => {
    const q = qs[qi]; const right = q.options[q.answer]; const others = shuffleArr(q.options.filter((_, j) => j !== q.answer));
    const t = targets[k]; const opts = []; let oi = 0;
    for (let j = 0; j < 4; j++) opts.push(j === t ? right : others[oi++]);
    qs[qi] = Object.assign({}, q, { options: opts, answer: t });
  });
  return qs;
}
function deliver(z, mode) {
  if (z.src === 'gemini' || z.src === 'claude') z.qs = balanceQuiz(z.qs);
  if (mode === 'pdf') { saveGenerated(z); makePdf(z); return; }
  if (mode === 'save') { saveGenerated(z); toast('Saved in Tests → Saved', 'ok'); render(); return; }
  startQuiz(z);
}
function saveGenerated(z) { if (!S.saved.find(x => x.id === z.id)) { S.saved.push(z); if (S.saved.length > 40) S.saved.shift(); save(); } }

/* ---------------- quiz player ---------------- */
async function startQuiz(z) {
  const old = S.activeQuiz;
  if (old && !old.submitted && old.id !== z.id && old.ans.some(a => a >= 0)) {
    closeAllSheets();
    if (!await confirmBox('You have an unfinished test', '"' + esc(old.title) + '" is half done (' + old.ans.filter(a => a >= 0).length + ' answered). Starting a new test will delete it.', 'Delete it & start new', true)) { if (!z.local) saveGenerated(z); toast('New test kept in Tests → Saved', 'ok'); render(); return; }
  }
  reviewing = null; ensureGuard();
  S.activeQuiz = { id: z.id, title: z.title, kind: z.kind, ids: z.ids || [], src: z.src, qs: z.qs, ans: z.qs.map(() => -1), mark: {}, cur: 0, start: Date.now(), elapsed: 0, submitted: false, local: !!z.local };
  save(); view = 'quiz'; closeAllSheets(); render(); window.scrollTo(0, 0);
}
let qTimer = null;
function vQuiz() {
  const A = S.activeQuiz; if (!A) { view = 'tests'; return vTests(); }
  if (A.submitted) return quizResultHTML(A);
  const q = A.qs[A.cur]; const n = A.qs.length;
  let h = '<div class="row between" style="margin-bottom:8px"><button class="btn sm" data-act="quizExit">' + ICON.left + 'Save & exit</button><span class="chip" id="qClock">⏱ 00:00</span><button class="btn sm ok" data-act="quizSubmit">Submit</button></div>';
  h += '<div class="small muted" style="margin-bottom:4px">' + esc(A.title) + '</div><div class="bar" style="margin-bottom:12px"><i style="width:' + pct(A.ans.filter(x => x >= 0).length, n) + '%"></i></div>';
  h += '<div class="card qcard"><div class="row between small muted" style="margin-bottom:6px"><span>Question ' + (A.cur + 1) + ' of ' + n + '</span><span>' + esc(q.subtopic || '') + '</span></div><div class="qtext">' + esc(q.q) + '</div>' +
    q.options.map((o, i) => '<button class="opt' + (A.ans[A.cur] === i ? ' sel' : '') + '" data-act="qPick" data-i="' + i + '"><span class="l">' + 'ABCD'[i] + '</span><span>' + esc(o) + '</span></button>').join('') +
    (A.ans[A.cur] >= 0 ? '<div class="row wrap tiny" style="gap:5px;margin:4px 0 2px"><span class="muted">How sure?</span>' + [['sure', 'Sure'], ['half', '50-50'], ['guess', 'Guess']].map(([k, l]) => '<button class="step' + ((A.conf || {})[A.cur] === k ? ' on' : '') + '" data-act="qConf" data-k="' + k + '">' + l + '</button>').join('') + '</div>' : '') +
    '<div class="btns" style="margin-top:6px"><button class="btn sm" data-act="qMark">' + (A.mark[A.cur] ? '★ Marked' : '☆ Mark for review') + '</button>' + (A.ans[A.cur] >= 0 ? '<button class="btn sm ghost" data-act="qClear">Clear answer</button>' : '') + '</div></div>';
  h += '<div class="btns"><button class="btn grow" data-act="qGo" data-i="' + (A.cur - 1) + '"' + (A.cur ? '' : ' disabled') + '>' + ICON.left + 'Previous</button><button class="btn pri grow" data-act="qGo" data-i="' + (A.cur + 1) + '"' + (A.cur < n - 1 ? '' : ' disabled') + '>' + (A.ans[A.cur] >= 0 ? 'Next' : 'Skip') + ICON.right + '</button></div>';
  h += '<div class="card" style="margin-top:12px"><div class="small muted" style="margin-bottom:8px">Tap a number to jump · ' + A.ans.filter(x => x >= 0).length + ' answered · ' + Object.keys(A.mark).filter(k => A.mark[k]).length + ' marked</div><div class="pal">' + A.qs.map((_, i) => '<button class="' + (A.ans[i] >= 0 ? 'a ' : '') + (A.mark[i] ? 'm ' : '') + (i === A.cur ? 'cur' : '') + '" data-act="qGo" data-i="' + i + '">' + (i + 1) + '</button>').join('') + '</div></div>';
  h += '<div class="notice info small">GPSC marking: +1 correct, −' + NEG + ' wrong, 0 skipped here. In the real exam a BLANK answer is also penalised — always shade option <b>E (Not attempted)</b> for questions you skip.</div>';
  return h;
}
function afterQuizRender() {
  clearInterval(qTimer);
  const A = S.activeQuiz; if (!A || A.submitted) return;
  const base = A.elapsed, t0 = Date.now();
  const tick = () => { const el = $('#qClock'); if (!el) { clearInterval(qTimer); return; } const s = Math.floor((base + Date.now() - t0) / 1000); el.textContent = '⏱ ' + pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
  tick(); qTimer = setInterval(tick, 1000);
  A._t0 = t0; A._base = base;
}
function quizElapsed() { const A = S.activeQuiz; if (!A || A._t0 == null) return A ? A.elapsed : 0; return A._base + (Date.now() - A._t0); }
function syncElapsed() { const A = S.activeQuiz; if (A && !A.submitted) { A.elapsed = quizElapsed(); A._t0 = Date.now(); A._base = A.elapsed; } }
function submitQuiz() {
  const A = S.activeQuiz; syncElapsed();
  let c = 0, w = 0, s = 0; A.qs.forEach((q, i) => { if (A.ans[i] < 0) s++; else if (A.ans[i] === q.answer) c++; else w++; });
  const net = round2(c - w * NEG);
  const at = { id: uid(), ts: Date.now(), date: todayISO(), kind: A.kind, title: A.title, ids: A.ids, src: A.src, n: A.qs.length, correct: c, wrong: w, skipped: s, net, max: A.qs.length, dur: Math.round(A.elapsed / 1000), qs: A.qs.map(q => ({ q: q.q, options: q.options, answer: q.answer, explanation: q.explanation, subtopic: q.subtopic, chapter: q.chapter, cid: q.cid })), ans: A.ans.slice(), conf: Object.assign({}, A.conf || {}), tags: {} };
  act('Test submitted — score saved', ['attempts', 'wrong', 'chap', 'activeQuiz'], () => {
    S.attempts.push(at);
    at.qs.forEach((q, i) => {
      const k = hashQ(q.q);
      if (at.ans[i] !== q.answer) { const ex = S.wrong[k]; S.wrong[k] = Object.assign({}, q, { ts: Date.now(), times: (ex ? ex.times : 0) + 1, fixed: false, streak: 0 }); }
      else if (S.wrong[k]) { const wv = Object.assign({}, S.wrong[k]); wv.streak = (wv.streak || 0) + 1; if (wv.streak >= 2) wv.fixed = true; S.wrong[k] = wv; }
    });
    if (A.kind === 'chapter' && A.ids && A.ids.length === 1 && !A.local) { const id = A.ids[0]; S.chap[id] = Object.assign({}, S.chap[id] || {}, { quiz: Date.now() }); }
    if (A.kind === 'mixed' && !A.local) A.ids.forEach(id => { S.chap[id] = Object.assign({}, S.chap[id] || {}, { quiz: Date.now() }); });
    A.submitted = true; A.attemptId = at.id;
  }, { silent: true });
  // drop from saved list if it came from there
  const si = S.saved.findIndex(x => x.id === A.id); if (si >= 0) { S.saved.splice(si, 1); save(); }
  clearInterval(qTimer); render(); window.scrollTo(0, 0);
}
function hashQ(s) { let h = 0; s = s.slice(0, 200); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'q' + (h >>> 0).toString(36); }
function quizResultHTML(A) {
  const at = S.attempts.find(x => x.id === A.attemptId) || A;
  return resultBody(at, true);
}
function resultBody(at, live) {
  const acc = pct(at.correct, at.n);
  const verdict = acc >= 80 ? ['Excellent! Move on to the next chapter.', 'ok'] : acc >= 60 ? ['Good. Re-read the wrong ones tonight and re-quiz in 3 days.', 'warn'] : ['Needs revision. Re-read this chapter on the weekend and take the quiz again.', 'bad'];
  let h = '<div class="row between" style="margin-bottom:8px"><button class="btn sm" data-act="' + (live ? 'quizDone' : 'closeReview') + '">' + ICON.left + (live ? 'Done' : 'Back') + '</button><b class="small">' + esc(at.title) + '</b><span></span></div>';
  h += '<div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><div class="stat"><b>' + at.net + '</b><span>Net / ' + at.max + '</span></div><div class="stat"><b style="color:var(--ok)">' + at.correct + '</b><span>Correct</span></div><div class="stat"><b style="color:var(--bad)">' + at.wrong + '</b><span>Wrong</span></div><div class="stat"><b>' + at.skipped + '</b><span>Skipped</span></div><div class="stat"><b>' + acc + '%</b><span>Accuracy</span></div>' + (at.dur ? '<div class="stat"><b>' + Math.round(at.dur / 60) + 'm</b><span>Time</span></div>' : '') + '</div><div class="notice ' + verdict[1] + '" style="margin:12px 0 0">' + verdict[0] + '</div></div>';
  if (at.conf && Object.keys(at.conf).length) { const cs = { sure: [0, 0], half: [0, 0], guess: [0, 0] }; Object.entries(at.conf).forEach(([i, k]) => { if (cs[k] && at.ans[i] >= 0) { cs[k][1]++; if (at.ans[i] === at.qs[i].answer) cs[k][0]++; } }); h += '<div class="card"><h3>Your confidence vs. result</h3>' + [['sure', 'When sure'], ['half', 'When 50-50'], ['guess', 'When guessing']].filter(([k]) => cs[k][1]).map(([k, l]) => { const net = round2(cs[k][0] - (cs[k][1] - cs[k][0]) * NEG); return '<div class="kv"><span>' + l + '</span><span>' + cs[k][0] + '/' + cs[k][1] + ' right · net <b style="color:var(--' + (net >= 0 ? 'ok' : 'bad') + ')">' + (net > 0 ? '+' : '') + net + '</b></span></div>'; }).join('') + '<p class="tiny muted" style="margin:6px 0 0">If your guesses give negative net marks, leave such questions (mark E) in the real exam.</p></div>'; }
  h += '<div class="btns" style="margin-bottom:12px"><button class="btn pri grow" data-act="aiEval" data-id="' + at.id + '">' + ICON.spark + 'AI: analyse my mistakes</button><button class="btn grow" data-act="attPdf" data-id="' + at.id + '">' + ICON.pdf + 'PDF with answers</button></div>';
  if (at.wrong + at.skipped > 0) h += '<button class="btn block" style="margin-bottom:12px" data-act="retryWrong" data-id="' + at.id + '">Retry only wrong & skipped (' + (at.wrong + at.skipped) + ')</button>';
  h += (at.qs || []).map((q, i) => {
    const a = at.ans[i]; const ok = a === q.answer;
    return '<div class="card"><div class="row between small" style="margin-bottom:6px"><b style="color:var(--' + (ok ? 'ok' : a < 0 ? 'muted' : 'bad') + ')">' + (i + 1) + '. ' + (ok ? 'Correct' : a < 0 ? 'Skipped' : 'Wrong') + '</b><span class="muted">' + esc(q.subtopic || '') + '</span></div><div class="qtext" style="font-size:15px">' + esc(q.q) + '</div>' +
      q.options.map((o, j) => '<div class="opt ' + (j === q.answer ? 'right' : (j === a ? 'wrong' : '')) + '" style="cursor:default"><span class="l">' + 'ABCD'[j] + '</span><span>' + esc(o) + '</span></div>').join('') +
      (q.explanation ? '<div class="exp">💡 ' + esc(q.explanation) + '</div>' : '') +
      (!ok && a >= 0 ? '<div class="row wrap tiny" style="gap:5px;margin-top:8px"><span class="muted">Why wrong?</span>' + ['Concept', 'Silly', 'Guess', 'Forgot'].map(tg => '<button class="step' + (at.tags && at.tags[i] === tg ? ' on' : '') + '" data-act="tagMistake" data-id="' + at.id + '" data-i="' + i + '" data-t="' + tg + '">' + tg + '</button>').join('') + '</div>' : '') + '</div>';
  }).join('');
  return h;
}

/* ---------------- PDF ---------------- */
function canSharePdf(blob, name) { try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([blob], name, { type: 'application/pdf' })] })); } catch (e) { return false; } }
let jsPdfLoading = null;
function loadJsPdf() {
  if (window.jspdf) return Promise.resolve(window.jspdf);
  if (jsPdfLoading) return jsPdfLoading;
  jsPdfLoading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = D.ai.jspdf; s.onload = () => res(window.jspdf); s.onerror = () => { jsPdfLoading = null; rej(new Error('Could not load the PDF tool. Check internet.')); }; document.head.appendChild(s); });
  return jsPdfLoading;
}
const pdfText = s => String(s == null ? '' : s).replace(/[‘’′]/g, "'").replace(/[“”″]/g, '"').replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/₹/g, 'Rs.').replace(/→/g, '->').replace(/[×]/g, 'x').replace(/[÷]/g, '/').replace(/[≤]/g, '<=').replace(/[≥]/g, '>=').replace(/[√]/g, 'sqrt').replace(/[²]/g, '^2').replace(/[³]/g, '^3').replace(/[π]/g, 'pi').replace(/[^\x09\x0a\x0d\x20-\x7e -ÿ]+/g, '[?]');
async function makePdf(z, withAnswersOnly) {
  try {
    toast('Preparing PDF…');
    const { jsPDF } = await loadJsPdf();
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 15, CW = W - 2 * M; let y = M;
    const need = h => { if (y + h > 297 - M) { doc.addPage(); y = M; } };
    const write = (txt, size, style, indent = 0, gap = 1.5) => { doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size); const lines = doc.splitTextToSize(pdfText(txt), CW - indent); lines.forEach(l => { need(size * 0.42 + 0.6); doc.text(l, M + indent, y); y += size * 0.42 + 0.6; }); y += gap; };
    write('GPSC Class 1-2 Prelims Practice', 9, 'normal', 0, 0.5);
    write(z.title, 15, 'bold', 0, 1);
    write(z.qs.length + ' questions  |  +1 correct, -' + NEG + ' wrong, 0 for (E) not attempted  |  Suggested time: ' + Math.round(z.qs.length * 0.9) + ' min  |  Date: ________  Score: ______', 9, 'normal', 0, 4);
    if (!withAnswersOnly) {
      z.qs.forEach((q, i) => { need(30); write((i + 1) + '. ' + q.q, 11, 'bold', 0, 1); q.options.forEach((o, j) => write('(' + 'abcd'[j] + ') ' + o, 10.5, 'normal', 5, 0.3)); y += 3; });
      doc.addPage(); y = M;
      write('Answer sheet (fill while attempting)', 12, 'bold', 0, 2);
      const rows = Math.ceil(z.qs.length / 4);
      for (let r = 0; r < rows; r++) { need(7); let line = ''; for (let c = 0; c < 4; c++) { const k = r + c * rows; if (k < z.qs.length) line += (String(k + 1).padStart(3, ' ') + '.  ( a )( b )( c )( d )( e )    '); } doc.setFont('courier', 'normal'); doc.setFontSize(9); doc.text(line, M, y); y += 6.5; }
      doc.addPage(); y = M;
    }
    write('Answer key & explanations', 13, 'bold', 0, 2);
    z.qs.forEach((q, i) => { need(14); const yours = z.ans ? (z.ans[i] >= 0 ? ' | You: (' + 'abcd'[z.ans[i]] + ')' : ' | You: skipped') : ''; write((i + 1) + '. (' + 'abcd'[q.answer] + ') ' + q.options[q.answer] + yours, 10, 'bold', 0, 0.3); if (q.explanation) write(q.explanation, 9.5, 'normal', 4, 2); else y += 1.5; });
    const name = 'GPSC_' + z.title.replace(/[^\w]+/g, '_').slice(0, 50) + '_' + todayISO() + '.pdf';
    const blob = doc.output('blob');
    downloadFile(name, blob, 'application/pdf');
    openSheet('PDF ready', '<p class="small">Your PDF <b>' + esc(name) + '</b> has been downloaded (check your Downloads / Files app).</p><p class="small muted">Page 1+: questions · then an answer sheet · last pages: answer key with explanations. After you finish on paper, use <b>Tests → New test → Log a paper score</b> to save your marks.</p><div class="btns">' + (canSharePdf(blob, name) ? '<button class="btn pri grow" data-x="share">Share / Save to Files</button>' : '') + '<button class="btn grow" data-x="open">Open PDF</button><button class="btn grow" data-x="again">Download again</button><button class="btn grow" data-close>OK</button></div><p class="tiny muted">Didn\'t see the file? Tap "Open PDF" and use your browser\'s Share/Download button.</p>', {
      onOpen: ov => ov.addEventListener('click', e => { if (e.target.closest('[data-x="share"]')) { const f = new File([blob], name, { type: 'application/pdf' }); navigator.share({ files: [f], title: name }).catch(() => { }); } if (e.target.closest('[data-x="again"]')) downloadFile(name, blob, 'application/pdf'); if (e.target.closest('[data-x="open"]')) { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } })
    });
  } catch (e) { toast(e.message || 'PDF failed', 'err', 6000); }
}

/* ---------------- AI text sheets (notes / explain / videos / eval) ---------------- */
function mdLite(t) {
  // minimal markdown → HTML (safe)
  const lines = esc(t).split('\n'); let out = '', inList = false, inTable = false;
  const inline = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  lines.forEach(l => {
    if (/^\s*\|.*\|\s*$/.test(l)) { if (/^\s*\|[\s:-]+\|/.test(l.replace(/[^|:\- ]/g, '')) && /-{2,}/.test(l)) return; if (!inTable) { out += '<table class="t">'; inTable = true; } out += '<tr>' + l.trim().slice(1, -1).split('|').map(c => '<td>' + inline(c.trim()) + '</td>').join('') + '</tr>'; return; }
    if (inTable) { out += '</table>'; inTable = false; }
    if (/^\s*[-*•]\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) { if (!inList) { out += '<ul style="padding-left:20px;margin:6px 0">'; inList = true; } out += '<li>' + inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, '')) + '</li>'; return; }
    if (inList) { out += '</ul>'; inList = false; }
    if (/^#{1,6}\s/.test(l)) { out += '<h3 style="margin:12px 0 4px">' + inline(l.replace(/^#+\s/, '')) + '</h3>'; return; }
    if (!l.trim()) { out += '<div style="height:6px"></div>'; return; }
    out += '<p style="margin:4px 0">' + inline(l) + '</p>';
  });
  if (inList) out += '</ul>'; if (inTable) out += '</table>';
  return out;
}
async function aiTextSheet(title, prompt, opts = {}) {
  const ov = openSheet(title, '<div id="aiOut"><div class="row"><span class="spin"></span><span>Thinking…</span></div></div>');
  const out = $('#aiOut', ov);
  const claudeBtns = '<div class="btns" style="margin-top:12px"><button class="btn sm" data-cp>' + ICON.copy + 'Copy prompt for Claude</button><a class="btn sm" href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude ↗</a></div>';
  ov.addEventListener('click', e => { if (e.target.closest('[data-cp]')) copyText(prompt, 'Prompt copied — paste it in Claude'); if (e.target.closest('[data-copyout]')) copyText(ov._text || ''); if (e.target.closest('[data-savenote]') && opts.chapter) { const c = opts.chapter; act('AI notes saved to chapter', ['chap'], () => { const cur = S.chap[c] || {}; S.chap[c] = Object.assign({}, cur, { note: ((cur.note || '') + (cur.note ? '\n\n' : '') + '— AI notes (' + fmtDate(todayISO()) + ') —\n' + ov._text).slice(0, 20000) }); }); } });
  if (!AI.key()) { out.innerHTML = '<div class="notice info">Add your free Gemini key (top-right) to get this instantly — or copy the prompt and paste it in Claude.</div>' + claudeBtns; return; }
  try {
    let text = await AI.call(prompt, { temperature: 0.5, grounding: !!opts.grounding });
    ov._text = text;
    if (opts.render) out.innerHTML = opts.render(text) + claudeBtns;
    else out.innerHTML = '<div style="font-size:15px">' + mdLite(text) + '</div><div class="btns" style="margin-top:12px"><button class="btn sm" data-copyout>' + ICON.copy + 'Copy text</button>' + (opts.chapter ? '<button class="btn sm" data-savenote>' + ICON.note + 'Save to my chapter notes</button>' : '') + '</div><p class="tiny muted">AI can make mistakes — check important facts in NCERT/official sources.</p>' + claudeBtns;
  } catch (e) { out.innerHTML = '<div class="notice bad">' + esc(e.message) + '</div>' + claudeBtns; }
}
function renderVideos(text) {
  const arr = (extractJSON(text) || []).map(v => v.videos || v).flat().filter(v => v && (v.title || v.url));
  if (!arr.length) return '<div style="font-size:15px">' + mdLite(text) + '</div>';
  return '<div class="srcs">' + arr.slice(0, 6).map(v => { const okUrl = /^https:\/\/(www\.|m\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{6,}/.test(v.url || ''); const u = okUrl ? v.url : ytSearch((v.title || '') + ' ' + (v.channel || '')); return '<a class="src yt" href="' + esc(u) + '" target="_blank" rel="noopener"><span class="tag">' + (okUrl ? 'VIDEO' : 'SEARCH') + '</span><span><b>' + esc(v.title || 'Video') + '</b><br><span class="small muted">' + esc(v.channel || '') + (v.minutes ? ' · ' + esc(v.minutes) + ' min' : '') + (v.why ? ' — ' + esc(v.why) : '') + '</span></span></a>'; }).join('') + '</div><p class="tiny muted">Links found by Gemini with Google Search. If a link fails, the "SEARCH" button opens YouTube search instead.</p>';
}

/* ---------------- chat (Ask AI) ---------------- */
function chatContext() {
  const t = todayISO(); const d = DAY[t] || DAY[curDate] || DAYS[0];
  const p = dayProgress(d);
  const bl = backlog(t);
  const wk = weakList(6);
  const doneCh = CH_ORDER.filter(chapDone).length;
  const lastAt = S.attempts.slice(-5).map(a => a.title + ': ' + a.correct + '/' + a.n + ' (net ' + a.net + ')').join('; ');
  const todayChs = [...new Set(d.blocks.flatMap(b => b.ch || []))].filter(id => CH[id]);
  return 'CONTEXT (from the website):\n- Plan day: ' + fmtDate(d.d, true) + ', week ' + d.w + ', ' + D.phases[d.ph].name + ', "' + d.label + '"' + (p ? ', ' + p.done + '/' + p.total + ' tasks done' : '') +
    '\n- Today\'s blocks: ' + d.blocks.map(b => b.s + ' ' + b.t).join(' | ') +
    '\n- Chapters today (id → title): ' + todayChs.map(id => id + ' → ' + CH[id].t).join('; ') +
    '\n- Unfinished tasks from earlier days: ' + bl.length + (bl.length ? ' (e.g. ' + bl.slice(0, 4).map(x => x.b.t).join('; ') + ')' : '') +
    '\n- Chapters completed: ' + doneCh + ' of ' + CH_ORDER.length +
    '\n- Last tests: ' + (lastAt || 'none yet') +
    '\n- Weak areas: ' + (wk.map(w => w.label + ' (' + w.acc + '%, id ' + w.id + ')').join('; ') || 'not enough data yet') +
    '\n- Mistake bank: ' + Object.values(S.wrong).filter(w => !w.fixed).length + ' open questions' +
    '\n- Subjects (id: name): ' + D.subjects.map(s => s.id + ': ' + s.name).join('; ');
}
function chatHTML() {
  const msgs = S.chat.length ? S.chat.map(m => '<div class="msg ' + (m.r === 'u' ? 'u' : 'a') + '">' + (m.r === 'u' ? esc(m.t) : chatRender(m.t)) + '</div>').join('') : '<div class="msg a">Hi! I\'m your study coach 🙂 Ask me anything — what to study now, explain a topic, make a revision plan, or how to use this website.</div>';
  return '<div class="msgs" id="msgs">' + msgs + '</div><div class="row wrap" style="gap:6px;margin-bottom:8px">' + ['What should I do now?', 'Explain today\'s topic simply', 'I missed some days — make a catch-up plan', 'Where am I weak?', 'How do I use this website?'].map(q => '<button class="btn sm" data-q="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div><div class="row" style="gap:8px;align-items:flex-end"><textarea class="input" id="chatIn" style="min-height:48px;height:48px" placeholder="Type your question…"></textarea><button class="btn pri" id="chatSend">Send</button></div><div class="btns" style="margin-top:8px"><button class="btn sm ghost" id="chatClaude">' + ICON.copy + 'Ask Claude instead (copy)</button><button class="btn sm ghost" id="chatClear">Clear chat</button></div>';
}
function chatRender(t) {
  let html = mdLite(t.replace(/^[ \t]*(\[\[[^\]]+\]\][ \t]*)+$/gm, '').replace(/\[\[[^\]]+\]\]/g, '').replace(/\n{3,}/g, '\n\n').trim());
  const acts = []; const re = /\[\[(go|day|chapter|quiz):([^\]]+)\]\]/g; let m;
  while ((m = re.exec(t))) {
    const [, k, v] = m;
    if (k === 'go' && ['today', 'plan', 'syllabus', 'tests', 'progress'].includes(v)) acts.push('<button class="btn sm" data-act="nav" data-v="' + v + '">Open ' + v + '</button>');
    if (k === 'day' && DAY[v]) acts.push('<button class="btn sm" data-act="dayNav" data-d="' + v + '">Open ' + fmtDate(v) + '</button>');
    if (k === 'chapter' && CH[v]) acts.push('<button class="btn sm" data-act="chapter" data-id="' + v + '">' + esc(short(CH[v].t)) + '</button>');
    if (k === 'quiz' && CH[v]) acts.push('<button class="btn sm pri" data-act="quizStart" data-ids="' + v + '">Quiz: ' + esc(short(CH[v].t)) + '</button>');
  }
  return html + (acts.length ? '<div class="acts">' + [...new Set(acts)].join('') + '</div>' : '');
}
function openChat() {
  const ov = openSheet('Ask AI · study coach', chatHTML());
  const scroll = () => { const s = ov.querySelector('.sheet'); s.scrollTop = s.scrollHeight; };
  scroll();
  const send = async q => {
    q = (q || '').trim(); if (!q) return;
    S.chat.push({ r: 'u', t: q }); if (S.chat.length > 40) S.chat = S.chat.slice(-40); save();
    $('#msgs', ov).insertAdjacentHTML('beforeend', '<div class="msg u">' + esc(q) + '</div><div class="msg a" id="pendingMsg"><span class="spin"></span></div>'); scroll();
    $('#chatIn', ov).value = '';
    const prompt = P.coach(chatContext(), q);
    if (!AI.key()) { $('#pendingMsg', ov).outerHTML = '<div class="msg a">I need a Gemini key to answer here. Tap <b>Add AI key</b> (top-right) — or tap "Ask Claude instead" below to copy this question with your study context into Claude.</div>'; S.chat.pop(); save(); return; }
    try {
      const hist = S.chat.slice(-9, -1).map(m => ({ role: m.r === 'u' ? 'user' : 'model', parts: [{ text: m.t }] }));
      const text = await AI.call(prompt, { temperature: 0.6, history: hist });
      S.chat.push({ r: 'a', t: text }); save();
      $('#pendingMsg', ov).outerHTML = '<div class="msg a">' + chatRender(text) + '</div>';
    } catch (e) { $('#pendingMsg', ov).outerHTML = '<div class="msg a" style="color:var(--bad)">' + esc(e.message) + '</div>'; }
    scroll();
  };
  ov.addEventListener('click', e => {
    const q = e.target.closest('[data-q]'); if (q) send(q.dataset.q);
    if (e.target.closest('#chatSend')) send($('#chatIn', ov).value);
    if (e.target.closest('#chatClaude')) { const v = $('#chatIn', ov).value.trim() || 'What should I do now, based on my progress?'; copyText(P.coach(chatContext(), v), 'Copied with your study context — paste it in Claude'); }
    if (e.target.closest('#chatClear')) act('Chat cleared', ['chat'], () => { S.chat = []; closeSheet(ov); openChat(); });
  });
  $('#chatIn', ov).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.target.value); } });
}

/* ---------------- PROGRESS ---------------- */
function vProgress() {
  const t = todayISO();
  const doneCh = CH_ORDER.filter(chapDone).length;
  const upto = DAYS.filter(d => d.d <= t);
  let pd = 0, pt = 0; upto.forEach(d => { const p = dayProgress(d); if (p) { pd += p.done; pt += p.total; } });
  const bl = backlog(t).length;
  let h = '<h1>Progress</h1><p class="sub">Your record — everything is saved on this phone/tablet.</p>';
  h += '<div class="seg">' + [['overview', 'Overview'], ['weak', 'Weak areas'], ['mistakes', 'Mistakes'], ['week', 'Weekly review']].map(([k, l]) => '<button class="' + (progTab === k ? 'on' : '') + '" data-act="progTab" data-k="' + k + '">' + l + '</button>').join('') + '</div>';
  if (progTab === 'overview') {
    h += '<div class="card"><div class="row wrap" style="gap:8px"><div class="stat"><b>' + streak() + '🔥</b><span>Day streak</span></div><div class="stat"><b>' + pct(pd, pt) + '%</b><span>Plan done till today</span></div><div class="stat"><b>' + doneCh + '/' + CH_ORDER.length + '</b><span>Chapters</span></div><div class="stat"><b>' + S.attempts.length + '</b><span>Tests taken</span></div><div class="stat"><b style="color:var(--' + (bl ? 'warn' : 'ok') + ')">' + bl + '</b><span>Pending tasks</span></div></div></div>';
    h += '<div class="card"><h3>Score trend (accuracy %)</h3>' + trendChart() + '</div>';
    const { bySub } = quizStats();
    h += '<div class="card"><h3>Subjects</h3><table class="t"><tr><th>Subject</th><th>Chapters</th><th>Quiz accuracy</th></tr>' + D.subjects.map(s => { const dn = s.chapters.filter(c => chapDone(c.id)).length; const q = bySub[s.id]; const acc = q ? pct(q.c, q.n) : null; return '<tr><td class="small"><span class="chip" style="background:' + esc(s.color) + ';color:#fff;border:0">' + esc(s.short) + '</span> ' + esc(s.name) + '</td><td class="small">' + dn + '/' + s.chapters.length + '<div class="bar" style="margin-top:4px"><i style="width:' + pct(dn, s.chapters.length) + '%;background:' + esc(s.color) + '"></i></div></td><td class="small">' + (acc == null ? '<span class="muted">—</span>' : '<b style="color:var(--' + (acc >= 70 ? 'ok' : acc >= 50 ? 'warn' : 'bad') + ')">' + acc + '%</b> <span class="tiny muted">(' + q.n + ' Qs)</span>') + '</td></tr>'; }).join('') + '</table></div>';
    h += '<div class="card"><div class="row between"><h3 style="margin:0">Recent tests</h3><button class="btn sm" data-act="nav" data-v="tests" data-tab="history">All</button></div>' + (S.attempts.length ? S.attempts.slice(-5).reverse().map(a => '<div class="kv"><span class="small">' + esc(a.title) + '<br><span class="tiny muted">' + fmtDate(a.date, true) + '</span></span><b>' + a.net + '/' + a.max + '</b></div>').join('') : '<div class="empty">No tests yet.</div>') + '</div>';
  } else if (progTab === 'weak') {
    const wk = weakList(20);
    h += '<div class="card"><h3>Where you are lagging</h3><p class="small muted">Chapters below 65% and concepts below 50% accuracy (needs a few quiz answers to show up).</p>' + (wk.length ? wk.map(w => '<div class="kv" style="align-items:center"><span class="small grow">' + esc(w.label) + '<br><span class="tiny muted">' + w.acc + '% of ' + w.n + ' questions · ' + w.type + '</span></span><span class="btns"><button class="btn sm" data-act="chapter" data-id="' + w.id + '">Revise</button><button class="btn sm pri" data-act="quizStart" data-ids="' + w.id + '" data-n="10"' + (w.type === 'subtopic' ? ' data-focus="' + esc(w.label.split(' — ')[0]) + '"' : '') + '>Quiz</button></span></div>').join('') : '<div class="empty">Not enough quiz data yet. Take a few chapter quizzes and this list will fill itself.</div>') + '</div>';
    const behind = D.subjects.map(s => { const due = s.chapters.filter(c => CH_DATES[c.id] && CH_DATES[c.id][0] < t); const nd = due.filter(c => !chapDone(c.id)); return { s, due: due.length, nd }; }).filter(x => x.nd.length);
    h += '<div class="card"><h3>Behind schedule</h3>' + (behind.length ? behind.map(x => '<div style="padding:7px 0;border-top:1px solid var(--line)"><b class="small">' + esc(x.s.name) + '</b> <span class="chip warn">' + x.nd.length + ' not marked done</span><div class="tiny muted" style="margin-top:3px">' + x.nd.slice(0, 6).map(c => esc(c.t)).join(' · ') + '</div></div>').join('') + '<p class="tiny muted">Tip: mark a chapter "✓ Done" in Syllabus after reading + quiz.</p>' : '<div class="empty">You are on schedule. 🎉</div>') + '</div>';
  } else if (progTab === 'mistakes') {
    const open = Object.entries(S.wrong).filter(([, w]) => !w.fixed), fixed = Object.values(S.wrong).filter(w => w.fixed).length;
    h += '<div class="card"><div class="row between"><div><h3 style="margin:0">Mistake bank</h3><div class="small muted">' + open.length + ' to fix · ' + fixed + ' fixed (answered right twice)</div></div><button class="btn pri sm" data-act="mistakes"' + (open.length ? '' : ' disabled') + '>Practise</button></div></div>';
    h += open.slice().sort((a, b) => b[1].ts - a[1].ts).slice(0, 60).map(([k, w]) => '<div class="card small"><b>' + esc(w.q) + '</b><div style="margin-top:6px;color:var(--ok)">✓ ' + esc(w.options[w.answer]) + '</div>' + (w.explanation ? '<div class="exp">' + esc(w.explanation) + '</div>' : '') + '<div class="row between tiny muted" style="margin-top:6px"><span>' + esc(w.chapter || '') + ' · wrong ' + w.times + '×</span><button class="btn sm ghost" data-act="wrongFix" data-k="' + k + '">Mark fixed</button></div></div>').join('');
  } else {
    h += weeklyReviewHTML();
  }
  h += '<div class="card"><h3>Your data is safe</h3><p class="small muted" style="margin:0 0 8px">Saved automatically on this device (2 copies + daily snapshots). Download a backup every Sunday — it takes 2 seconds.</p><div class="btns"><button class="btn sm pri" data-act="backup">Download backup</button><button class="btn sm" data-act="restore">Restore</button></div></div>';
  return h;
}
function trendChart() {
  const a = S.attempts.filter(x => x.n >= 5).slice(-20);
  if (a.length < 2) return '<div class="empty">Take at least 2 tests to see your trend.</div>';
  const W = 320, H = 140, P = 24;
  const pts = a.map((x, i) => [P + i * (W - 2 * P) / (a.length - 1), H - P - (pct(x.correct, x.n) / 100) * (H - 2 * P)]);
  const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const g = [0, 50, 100].map(v => { const yy = H - P - v / 100 * (H - 2 * P); return '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)"/><text x="2" y="' + (yy + 4) + '" font-size="9" fill="var(--muted)">' + v + '%</text>'; }).join('');
  return '<svg class="svgchart" viewBox="0 0 ' + W + ' ' + H + '">' + g + '<path d="' + path + '" fill="none" stroke="var(--pri)" stroke-width="2.5" stroke-linejoin="round"/>' + pts.map((p, i) => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" fill="var(--pri)"><title>' + esc(a[i].title) + ': ' + pct(a[i].correct, a[i].n) + '%</title></circle>').join('') + '</svg><p class="tiny muted">Last ' + a.length + ' tests. Hold a dot to see the test name.</p>';
}
function weekRange(iso) { const d = parseISO(iso); const off = (d.getDay() + 6) % 7; const mon = addDays(iso, -off); return [mon, addDays(mon, 6)]; }
function weeklyReviewHTML() {
  const [a, b] = weekRange(todayISO());
  const ds = DAYS.filter(d => d.d >= a && d.d <= b);
  let done = 0, tot = 0; ds.forEach(d => { const p = dayProgress(d); if (p) { done += p.done; tot += p.total; } });
  const at = S.attempts.filter(x => x.date >= a && x.date <= b);
  const c = at.reduce((s, x) => s + x.correct, 0), n = at.reduce((s, x) => s + x.n, 0);
  const chs = [...new Set(ds.flatMap(d => d.blocks.filter(bk => bk.k === 'read').flatMap(bk => bk.ch || [])))].filter(id => CH[id]);
  return '<div class="card"><h3>This week (' + fmtDate(a) + ' – ' + fmtDate(b) + ')</h3><div class="row wrap" style="gap:8px"><div class="stat"><b>' + pct(done, tot) + '%</b><span>Tasks done</span></div><div class="stat"><b>' + at.length + '</b><span>Tests</span></div><div class="stat"><b>' + (n ? pct(c, n) + '%' : '—') + '</b><span>Accuracy</span></div><div class="stat"><b>' + chs.filter(chapDone).length + '/' + chs.length + '</b><span>Chapters</span></div></div>' +
    '<p class="small" style="margin:12px 0 6px"><b>Chapters this week:</b></p><div class="tiny muted">' + (chs.map(id => (chapDone(id) ? '✓ ' : '○ ') + esc(CH[id].t)).join('<br>') || '—') + '</div>' +
    '<div class="btns" style="margin-top:12px"><button class="btn pri grow" data-act="weeklyReview">' + ICON.spark + 'AI weekly review & next-week plan</button>' + (chs.length ? '<button class="btn grow" data-act="quizStart" data-ids="' + chs.join(',') + '" data-n="30" data-kind="weekly" data-title="Weekly revision test">' + ICON.play + '30-Q revision test</button>' : '') + '</div></div>';
}
function weeklyPrompt() {
  const [a, b] = weekRange(todayISO());
  const ds = DAYS.filter(d => d.d >= a && d.d <= b);
  const lines = ds.map(d => { const p = dayProgress(d); return '- ' + fmtDate(d.d, true) + ': ' + d.label + (p ? ' — ' + p.done + '/' + p.total + ' tasks done' : ' (rest)'); });
  const at = S.attempts.filter(x => x.date >= a && x.date <= b).map(x => '- ' + x.title + ': ' + x.correct + '/' + x.n + ' (net ' + x.net + ')');
  const nextW = DAYS.filter(d => d.d > b && d.d <= addDays(b, 7)).map(d => '- ' + fmtDate(d.d, true) + ': ' + d.label);
  return ['You are my GPSC Class 1-2 Prelims mentor. ' + P.examLine(), 'Here is my week (' + fmtDate(a) + ' to ' + fmtDate(b) + '):', lines.join('\n'), 'Tests this week:', at.join('\n') || '(none)', 'My weak areas so far: ' + (weakList(8).map(w => w.label + ' ' + w.acc + '%').join('; ') || 'not enough data'), 'Next week\'s plan:', nextW.join('\n'),
    '', 'Give me (simple English, bullets, under 400 words): 1) an honest 3-line review of my week, 2) the top 5 things to revise this Sunday/at night (with exact chapter names), 3) how to fit any unfinished work into next week WITHOUT going over 6.5 hours/day, 4) one motivating line.'].join('\n');
}

/* ---------------- settings / menu / onboarding ---------------- */
function openAiSettings() {
  const key = AI.key();
  const ov = openSheet('AI settings', '<p class="small muted" style="margin-top:0">Paste a free <b>Google Gemini API key</b>. It stays only on this device and is used only to talk to Google Gemini. It is never put in backups.</p>' +
    '<label class="lbl">Gemini API key</label><div class="row" style="gap:8px"><input class="input" id="kIn" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza…" value="' + esc(key) + '"><button class="btn sm" id="kShow">Show</button></div>' +
    '<label class="lbl">Model</label><select class="input" id="kModel">' + AI.candidates().map(m => '<option' + (m === (AI.model() || D.ai.models[0]) ? ' selected' : '') + '>' + esc(m) + '</option>').join('') + '</select>' +
    '<div class="row between" style="margin-top:12px"><span class="small">Remember key on this device</span><button class="toggle' + (S.settings.rememberKey ? ' on' : '') + '" id="kRem" aria-label="Remember key"></button></div>' +
    '<div id="kStat" class="small" style="margin-top:10px"></div>' +
    '<div class="btns" style="margin-top:12px"><button class="btn grow" id="kTest">Test & auto-pick model</button><button class="btn pri grow" id="kSave">Save</button></div><button class="btn block ghost danger" id="kDel" style="margin-top:8px">Remove key</button>' +
    '<details class="card" style="margin-top:14px"><summary>How to get a free Gemini key (2 minutes)</summary><ol class="small" style="padding-left:18px"><li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> and sign in with Google.</li><li>Tap <b>Create API key</b> (accept the terms if asked).</li><li>Tap the copy icon next to the key (it starts with <b>AIza</b>).</li><li>Come back here, paste it above, tap <b>Test</b>, then <b>Save</b>.</li></ol><p class="tiny muted">The free tier has a daily limit. If you hit it, use the "Copy for Claude" buttons — everything still works.</p></details>');
  let rem = S.settings.rememberKey;
  const stat = (m, cls) => { $('#kStat', ov).innerHTML = '<div class="notice ' + cls + '" style="margin:0">' + m + '</div>'; };
  ov.addEventListener('click', async e => {
    if (e.target.closest('#kShow')) { const i = $('#kIn', ov); i.type = i.type === 'password' ? 'text' : 'password'; }
    if (e.target.closest('#kRem')) { rem = !rem; e.target.closest('#kRem').classList.toggle('on', rem); }
    if (e.target.closest('#kTest')) {
      const k = $('#kIn', ov).value.trim(); if (!k) { stat('Paste your key first.', 'warn'); return; }
      stat('<span class="spin"></span> Checking your key…', 'info');
      try {
        const ms = await AI.detect(k);
        if (!ms.length) { stat('Key works, but no supported Gemini model was found for it.', 'warn'); return; }
        const sel = $('#kModel', ov); sel.innerHTML = ms.map(m => '<option>' + esc(m) + '</option>').join(''); sel.value = ms[0];
        AI.setKey(k, rem); AI.setModel(ms[0]); S.settings.rememberKey = rem; save(); updateAiPill();
        stat('✅ Connected! Using <b>' + esc(ms[0]) + '</b>. Key saved.', 'ok');
      } catch (er) { stat(esc(er.message), 'bad'); }
    }
    if (e.target.closest('#kSave')) { const k = $('#kIn', ov).value.trim(); AI.setKey(k, rem); AI.setModel($('#kModel', ov).value); S.settings.rememberKey = rem; save(); updateAiPill(); closeSheet(ov); toast(k ? 'AI key saved' : 'AI key removed', 'ok'); }
    if (e.target.closest('#kDel')) { AI.setKey(''); updateAiPill(); closeSheet(ov); toast('AI key removed from this device'); }
  });
}
function openMenu() {
  const ov = openSheet('Menu', [
    ['undo', ICON.undo + 'Undo last change'], ['help', '❓ How to use this website'], ['install', '📲 Add to home screen'], ['dark', (S.settings.dark ? '☀️ Light mode' : '🌙 Dark mode')],
    ['backup', '💾 Download backup file'], ['restore', '♻️ Restore from backup'], ['snapshots', '🗂️ Automatic daily snapshots'], ['sources', '📚 All free sources & YouTube channels'], ['about', 'ℹ️ About this plan'], ['reset', '⚠️ Reset everything']
  ].map(([k, l]) => '<button class="btn block" style="justify-content:flex-start;margin-bottom:8px' + (k === 'reset' ? ';color:var(--bad)' : '') + '" data-m="' + k + '">' + l + '</button>').join('') + '<p class="tiny muted">Version ' + esc(APP_VERSION) + ' · data saved on this device</p>');
  ov.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const k = b.dataset.m; closeSheet(ov); menuAction(k); });
}
async function menuAction(k) {
  if (k === 'undo') undo();
  if (k === 'help') openHelp();
  if (k === 'install') openInstall();
  if (k === 'dark') { S.settings.dark = !S.settings.dark; save(); render(); }
  if (k === 'backup') doBackup();
  if (k === 'restore') openRestore();
  if (k === 'snapshots') openSnapshots();
  if (k === 'sources') openSources();
  if (k === 'about') openAbout();
  if (k === 'reset') {
    const ov = openSheet('Reset everything?', '<div class="notice bad">This deletes all ticks, notes and test scores on this device. A backup file will be downloaded first.</div><label class="lbl">Type RESET to confirm</label><input class="input" id="rIn" autocapitalize="characters"><button class="btn danger block" style="margin-top:10px" id="rGo">Delete my data</button>');
    ov.addEventListener('click', async e => { if (e.target.closest('#rGo')) { if ($('#rIn', ov).value.trim().toUpperCase() !== 'RESET') { toast('Type RESET first'); return; } doBackup(); const keep = S.settings; act('Everything reset', Object.keys(freshState()), () => { const f = freshState(); Object.assign(S, f); S.settings.onboarded = true; S.settings.dark = keep.dark; }); closeSheet(ov); render(); } });
  }
}
function doBackup() {
  const data = JSON.stringify({ app: 'gpsc-planner', version: APP_VERSION, exported: new Date().toISOString(), state: S });
  downloadFile('GPSC_backup_' + todayISO() + '.json', data, 'application/json');
  S.settings.lastBackup = Date.now(); save();
  toast('Backup downloaded — keep it in Google Drive / WhatsApp to yourself', 'ok', 5000);
}
function importState(text) {
  let o = null; try { o = JSON.parse(text); } catch (e) { const f = extractJSON(text); o = f && f[0]; }
  const st = o && (o.state || (o.blocks ? o : null));
  if (!st || typeof st !== 'object' || !st.blocks) { toast('That is not a GPSC planner backup file.', 'err', 5000); return false; }
  act('Backup restored', Object.keys(freshState()), () => { const n = normalize(st); Object.keys(n).forEach(k => { S[k] = n[k]; }); });
  render(); return true;
}
function openRestore() {
  const ov = openSheet('Restore from backup', '<p class="small muted">Choose the GPSC_backup_….json file you downloaded earlier. Your current data is replaced (you can Undo right after).</p><label class="btn pri block">Choose backup file<input type="file" accept=".json,application/json,text/plain" id="rFile" style="display:none"></label><label class="lbl">…or paste the backup text</label><textarea class="input" id="rText"></textarea><button class="btn block" style="margin-top:8px" id="rPaste">Restore from text</button>');
  ov.addEventListener('change', async e => { if (e.target.id === 'rFile' && e.target.files[0]) { const t = await e.target.files[0].text(); if (importState(t)) closeSheet(ov); } });
  ov.addEventListener('click', e => { if (e.target.closest('#rPaste')) { if (importState($('#rText', ov).value)) closeSheet(ov); } });
}
async function openSnapshots() {
  const keys = (await idbKeys()).filter(k => String(k).startsWith('snap-')).sort().reverse();
  const ov = openSheet('Daily snapshots', '<p class="small muted">The app quietly keeps a copy of your data each day (last 14 days) on this device. Restore one if something went wrong.</p>' + (keys.length ? keys.map(k => '<div class="kv"><span>' + fmtDate(k.slice(5), true) + '</span><button class="btn sm" data-k="' + esc(k) + '">Restore</button></div>').join('') : '<div class="empty">No snapshots yet (one is made automatically today).</div>'));
  ov.addEventListener('click', async e => { const b = e.target.closest('[data-k]'); if (!b) return; const v = await idbGet(b.dataset.k); if (v && await confirmBox('Restore snapshot?', 'Replace current data with the snapshot from ' + fmtDate(b.dataset.k.slice(5), true) + '? You can Undo right after.', 'Restore')) { if (importState(typeof v === 'string' ? v : JSON.stringify(v))) closeAllSheets(); } });
}
function openSources() {
  openSheet('Free sources & channels', '<h3>YouTube channels (free)</h3>' + D.channels.map(c => '<a class="src yt" style="margin-bottom:6px" href="' + esc(c.u || ytSearch(c.n)) + '" target="_blank" rel="noopener"><span class="tag">YT</span><span><b>' + esc(c.n) + '</b>' + (c.lang ? ' <span class="tiny muted">· ' + esc(c.lang) + '</span>' : '') + '<br><span class="small muted">' + esc(c.best || '') + '</span></span></a>').join('') +
    '<h3 style="margin-top:14px">Books & official sites</h3>' + D.general.map(c => '<a class="src" style="margin-bottom:6px" href="' + esc(c.u) + '" target="_blank" rel="noopener"><span class="tag">FREE</span><span><b>' + esc(c.n) + '</b><br><span class="small muted">' + esc(c.w || '') + '</span></span></a>').join('') +
    '<h3 style="margin-top:14px">Current affairs</h3>' + D.ca.map(c => '<a class="src" style="margin-bottom:6px" href="' + esc(c.u) + '" target="_blank" rel="noopener"><span class="tag">CA</span><span><b>' + esc(c.n) + '</b><br><span class="small muted">' + esc(c.w || '') + '</span></span></a>').join(''));
}
function openAbout() {
  openSheet('About this plan', '<div class="small">' + D.about.map(p => '<p>' + esc(p) + '</p>').join('') + '</div><h3>Exam pattern</h3>' + D.exam.summary.map(x => '<div class="kv small"><span class="muted">' + esc(x[0]) + '</span><b style="text-align:right">' + esc(x[1]) + '</b></div>').join('') + '<h3 style="margin-top:12px">Daily timetable</h3>' + D.timetable.map(x => '<div class="kv small"><span class="muted">' + esc(x[0]) + '</span><span style="text-align:right">' + esc(x[1]) + '</span></div>').join(''));
}
function openHelp() {
  openSheet('How to use', D.help.map(sec => '<div class="card"><h3>' + esc(sec.h) + '</h3><ul class="small" style="padding-left:18px;margin:0">' + sec.p.map(x => '<li style="margin-bottom:4px">' + esc(x) + '</li>').join('') + '</ul></div>').join(''));
}
function openInstall() {
  openSheet('Add to home screen', '<p class="small">Adding the website to your home screen makes it open like an app <b>and protects your saved data</b> (especially on iPhone/iPad).</p><div class="card"><h3>Android (Chrome)</h3><ol class="small" style="padding-left:18px;margin:0"><li>Tap the ⋮ menu (top-right of Chrome).</li><li>Tap <b>Add to Home screen</b> or <b>Install app</b>.</li><li>Tap <b>Install / Add</b>.</li></ol></div><div class="card"><h3>iPhone / iPad (Safari)</h3><ol class="small" style="padding-left:18px;margin:0"><li>Open the site in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (square with arrow).</li><li>Scroll and tap <b>Add to Home Screen</b> → <b>Add</b>.</li><li>From now on, always open it from the home-screen icon.</li></ol></div>' + (deferredInstall ? '<button class="btn pri block" id="instNow">Install now</button>' : ''), { onOpen: ov => ov.addEventListener('click', async e => { if (e.target.closest('#instNow') && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; closeSheet(ov); } }) });
}
function openOnboarding() {
  const ov = openSheet('Welcome 👋', '<p class="small">This website is your complete GPSC Prelims plan from <b>22 Nov 2026 to 1 Jun 2027</b>. Everything you tick and every test score is saved on this device.</p>' +
    '<div class="card"><b>Step 1 — Add the free AI key</b><p class="small muted" style="margin:4px 0 8px">Needed for one-tap quizzes. Takes 2 minutes.</p><button class="btn sm pri" data-o="key">Add AI key</button></div>' +
    '<div class="card"><b>Step 2 — Add to home screen</b><p class="small muted" style="margin:4px 0 8px">Opens like an app and keeps your data safe.</p><button class="btn sm" data-o="install">Show me how</button></div>' +
    '<div class="card"><b>Step 3 — Follow "Today"</b><p class="small muted" style="margin:4px 0 0">Each day shows what to read, which video to watch, and when to take the quiz. Tick ✓ each block when done. Made a mistake? Tap <b>Undo</b>.</p></div>' +
    '<button class="btn pri block" data-o="done">Got it — let\'s start</button>');
  ov.addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; if (b.dataset.o === 'key') openAiSettings(); if (b.dataset.o === 'install') openInstall(); if (b.dataset.o === 'done') { S.settings.onboarded = true; save(); closeSheet(ov); render(); requestPersist(); } });
}
async function requestPersist() { try { if (navigator.storage && navigator.storage.persist) { const p = await navigator.storage.persisted(); if (!p) await navigator.storage.persist(); } } catch (e) { } }
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });

/* ---------------- chapter notes ---------------- */
function openChNote(id) {
  const c = CH[id];
  const ov = openSheet('My notes', '<p class="small"><b>' + esc(c.t) + '</b></p><textarea class="input" id="nTxt" style="min-height:260px" placeholder="Write your one-page notes: key facts, dates, lists, tables…">' + esc(chapState(id).note || '') + '</textarea><p class="tiny muted">Saved automatically while you type.</p><div class="btns"><button class="btn sm" data-x="ai">' + ICON.spark + 'Get AI notes</button><button class="btn sm" data-x="copy">' + ICON.copy + 'Copy</button><button class="btn sm pri" data-close>Done</button></div>');
  const ta = $('#nTxt', ov); let tmr;
  ta.addEventListener('input', () => { S.chap[id] = Object.assign({}, S.chap[id] || {}, { note: ta.value, notes: ta.value.trim() ? (S.chap[id] && S.chap[id].notes) || Date.now() : (S.chap[id] && S.chap[id].notes) }); save(); });
  ov.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'ai') aiTextSheet('AI notes · ' + short(c.t), P.notes(id), { chapter: id }); if (b.dataset.x === 'copy') copyText(ta.value); });
}

/* ---------------- event delegation ---------------- */
const H = {
  nav: el => { if (el.dataset.tab) testsTab = el.dataset.tab; go(el.dataset.v); },
  dayNav: el => { if (el.dataset.d) go('day', el.dataset.d); },
  chapter: el => go('chapter', el.dataset.id),
  tick: el => {
    const k = bkey(el.dataset.d, el.dataset.b); const on = !S.blocks[k];
    const day = DAY[el.dataset.d]; const b = day && day.blocks.find(x => x.id === el.dataset.b);
    act(on ? 'Marked done ✓' : 'Unmarked', ['blocks', 'chap'], () => {
      if (on) S.blocks[k] = Date.now(); else delete S.blocks[k];
      if (on && b && b.ch) { const map = { read: 'read', video: 'video', notes: 'notes', quiz: 'quiz' }; if (map[b.k]) b.ch.forEach(id => { if (CH[id]) S.chap[id] = Object.assign({}, S.chap[id] || {}, { [map[b.k]]: S.chap[id] && S.chap[id][map[b.k]] || Date.now() }); }); if (b.k === 'gma' && Array.isArray(b.last)) b.last.forEach(id => { if (CH[id]) S.chap[id] = Object.assign({}, S.chap[id] || {}, { read: Date.now(), done: S.chap[id] && S.chap[id].done || Date.now() }); }); }
      if (on && b && b.ch && (b.k === 'notes' || b.k === 'quiz')) b.ch.forEach(id => { const st = S.chap[id] || {}; if (st.read && (st.quiz || b.k === 'quiz') && !st.done && isLastPart(id, day.d)) S.chap[id] = Object.assign({}, st, { done: Date.now() }); });
    });
    try { if (on && navigator.vibrate) navigator.vibrate(12); } catch (e) { }
    const blk = el.closest('.block[data-key]');
    if (view === 'today' && blk && DAY[curDate]) { // update in place: no page jump
      blk.classList.toggle('done', on); el.classList.toggle('on', on);
      if (on) { el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 320); }
      const pr = dayProgress(DAY[curDate]); const ring = $('#dayRing'); if (ring && pr) { ring.style.setProperty('--p', pr.p); ring.firstElementChild.textContent = pr.p + '%'; }
      if (on) {
        openBlk[blk.dataset.key] = false; blk.classList.remove('open');
        document.querySelectorAll('.blocks .nextup').forEach(c => c.remove());
        const nxt = [...document.querySelectorAll('.blocks .block[data-key]')].find(x => !x.classList.contains('done'));
        if (nxt) { openBlk[nxt.dataset.key] = true; nxt.classList.add('open'); const kd = nxt.querySelector('.kind'); if (kd) kd.insertAdjacentHTML('beforeend', ' <span class="chip pri nextup" style="padding:1px 7px;margin-left:4px">Next up</span>'); }
        else if (pr && pr.done === pr.total) setTimeout(rerenderKeepScroll, 350);
      }
      return;
    }
    rerenderKeepScroll();
  },
  bToggle: el => { const k = el.dataset.key; const blk = el.closest('.block'); openBlk[k] = !openBlk[k]; if (blk) blk.classList.toggle('open', !!openBlk[k]); },
  bMove: el => openMoveSheet([el.dataset.key], el.dataset.on),
  moveTo: el => { doMove([el.dataset.key], el.dataset.to); },
  dayOpts: el => openDayOpts(el.dataset.d),
  pullBacklog: () => { const t = todayISO(); doMove(backlog(t).map(x => bkey(x.d, x.b.id)), t); },
  cAdd: el => { const inp = $('#cIn'); const v = (inp && inp.value || '').trim(); if (!v) { toast('Type a task first'); return; } act('Task added', ['custom'], () => { S.custom[el.dataset.d] = (S.custom[el.dataset.d] || []).concat([{ id: uid(), t: v, done: false }]); }, { silent: true }); rerenderKeepScroll(); },
  cTick: el => { act('Updated', ['custom'], () => { S.custom[el.dataset.d] = (S.custom[el.dataset.d] || []).map(c => c.id === el.dataset.id ? Object.assign({}, c, { done: !c.done }) : c); }, { silent: true }); rerenderKeepScroll(); },
  cDel: el => { act('Task deleted', ['custom'], () => { S.custom[el.dataset.d] = (S.custom[el.dataset.d] || []).filter(c => c.id !== el.dataset.id); }); rerenderKeepScroll(); },
  chStep: el => { const id = el.dataset.id, k = el.dataset.k; const on = !(S.chap[id] && S.chap[id][k]); act((on ? '' : 'Unmarked: ') + ({ read: 'Read', video: 'Video', notes: 'Notes', quiz: 'Quiz', done: 'Chapter done' }[k]) + (on ? ' ✓' : ''), ['chap'], () => { const st = Object.assign({}, S.chap[id] || {}); if (on) st[k] = Date.now(); else delete st[k]; S.chap[id] = st; }); rerenderKeepScroll(); },
  chToggle: el => { const k = 'c:' + el.dataset.id; sylOpen[k] = !sylOpen[k]; rerenderKeepScroll(); },
  sylToggle: el => { sylOpen[el.dataset.id] = !sylOpen[el.dataset.id]; rerenderKeepScroll(); },
  planMonth: el => { planMonth = el.dataset.m; render(); },
  testsTab: el => { testsTab = el.dataset.k; render(); },
  progTab: el => { progTab = el.dataset.k; render(); },
  quizStart: el => { const s = specFromEl(el); if (el.dataset.focus) s.extra = 'Focus especially on: ' + el.dataset.focus + '.'; if (!s.ids.length && s.kind !== 'mock') { toast('No chapters selected'); return; } generate(s, 'take'); },
  quizPdf: el => generate(specFromEl(el), 'pdf'),
  quizClaude: el => { const s = specFromEl(el); claudeFlow(s, s.fixedAlloc ? splitFixed(s) : specParts(s), 'take'); },
  bGo: el => { const s = builderSpec(); const mode = el.dataset.mode; if (mode === 'claude') claudeFlow(s, s.fixedAlloc ? splitFixed(s) : specParts(s), 'take'); else generate(s, mode); },
  mistakes: () => {
    const open = Object.values(S.wrong).filter(w => !w.fixed);
    if (!open.length) { toast('Your mistake bank is empty — great!'); return; }
    const pick = open.sort(() => Math.random() - 0.5).slice(0, 25);
    startQuiz({ id: uid(), title: 'Mistake practice (' + pick.length + ')', kind: 'mistakes', ids: [], src: 'bank', local: true, qs: pick.map(w => ({ q: w.q, options: w.options, answer: w.answer, explanation: w.explanation, subtopic: w.subtopic, chapter: w.chapter, cid: w.cid })) });
  },
  caQuiz: () => { const keep = builder; builder = { kind: 'ca', n: 20, ids: [] }; const sp = builderSpec(); builder = keep; generate(sp, 'take'); },
  resumeQuiz: () => { ensureGuard(); view = 'quiz'; render(); window.scrollTo(0, 0); },
  quizExit: () => { syncElapsed(); save(); view = 'tests'; render(); toast('Test saved — tap Resume to continue later'); },
  quizSubmit: async () => { const A = S.activeQuiz; const un = A.ans.filter(x => x < 0).length; if (await confirmBox('Submit test?', un ? un + ' question(s) not answered (they count as skipped, 0 marks).' : 'All questions answered.', 'Submit')) submitQuiz(); },
  quizDone: () => { S.activeQuiz = null; save(); view = 'tests'; testsTab = 'history'; render(); },
  qPick: el => { const A = S.activeQuiz; A.ans[A.cur] = Number(el.dataset.i); syncElapsed(); save(); render(); },
  qConf: el => { const A = S.activeQuiz; A.conf = A.conf || {}; A.conf[A.cur] = A.conf[A.cur] === el.dataset.k ? undefined : el.dataset.k; save(); render(); },
  qClear: () => { const A = S.activeQuiz; A.ans[A.cur] = -1; save(); render(); },
  qMark: () => { const A = S.activeQuiz; A.mark[A.cur] = !A.mark[A.cur]; save(); render(); },
  qGo: el => { const A = S.activeQuiz; const i = Number(el.dataset.i); if (i >= 0 && i < A.qs.length) { A.cur = i; syncElapsed(); save(); render(); window.scrollTo(0, 0); } },
  review: el => { const at = S.attempts.find(a => a.id === el.dataset.id); if (at) { reviewing = at; $('#main').innerHTML = '<div class="view">' + resultBody(at, false) + '</div>'; window.scrollTo(0, 0); $('#fab').classList.add('hidden'); } },
  closeReview: () => { reviewing = null; render(); },
  attDel: async el => { if (await confirmBox('Delete this test record?', 'Its score will be removed from your progress. You can Undo right after.', 'Delete', true)) { act('Test record deleted', ['attempts'], () => { S.attempts = S.attempts.filter(a => a.id !== el.dataset.id); }); render(); } },
  attPdf: el => { const at = S.attempts.find(a => a.id === el.dataset.id); if (at) makePdf(at); },
  retryWrong: el => { const at = S.attempts.find(a => a.id === el.dataset.id); if (!at) return; const qs = at.qs.filter((q, i) => at.ans[i] !== q.answer); startQuiz({ id: uid(), title: 'Retry: ' + at.title, kind: 'retry', ids: at.ids || [], src: 'retry', local: true, qs }); },
  tagMistake: el => { const at = S.attempts.find(a => a.id === el.dataset.id); if (!at) return; let upd; act('Tagged: ' + el.dataset.t, ['attempts'], () => { const i = S.attempts.indexOf(at); upd = Object.assign({}, at, { tags: Object.assign({}, at.tags, { [el.dataset.i]: el.dataset.t }) }); S.attempts[i] = upd; }, { silent: true }); if (reviewing) { const y = window.scrollY; reviewing = upd; $('#main').innerHTML = '<div class="view">' + resultBody(upd, false) + '</div>'; window.scrollTo(0, y); } else rerenderKeepScroll(); },
  aiEval: el => { const at = S.attempts.find(a => a.id === el.dataset.id); if (at) aiTextSheet('AI analysis', P.evaluate(at)); },
  aiNotes: el => aiTextSheet('AI notes · ' + short(CH[el.dataset.id].t), P.notes(el.dataset.id), { chapter: el.dataset.id }),
  aiExplain: el => aiTextSheet('Explain simply · ' + short(CH[el.dataset.id].t), P.explain(el.dataset.id), { chapter: el.dataset.id }),
  aiVideos: el => aiTextSheet('Best videos · ' + short(CH[el.dataset.id].t), P.videos(el.dataset.id), { grounding: true, render: renderVideos }),
  chNote: el => openChNote(el.dataset.id),
  weeklyReview: () => aiTextSheet('Weekly review', weeklyPrompt()),
  logScore: el => { testsTab = 'new'; builder.kind = 'manual'; go('tests'); setTimeout(() => { const t = $('#mTitle'); if (t) t.value = el.dataset.title || ''; const n = $('#mN'); if (n && el.dataset.n) n.value = el.dataset.n; }, 30); },
  saveManual: () => { const title = ($('#mTitle').value || 'Paper test').trim(); const n = Number($('#mN').value) || 0, c = Number($('#mC').value) || 0, w = Number($('#mW').value) || 0; if (!n || c + w > n) { toast('Check the numbers (correct + wrong must be ≤ total)', 'err'); return; } act('Score saved', ['attempts'], () => { S.attempts.push({ id: uid(), ts: Date.now(), date: todayISO(), kind: 'manual', title, ids: [], src: 'manual', n, correct: c, wrong: w, skipped: n - c - w, net: round2(c - w * NEG), max: n, dur: 0 }); }); testsTab = 'history'; render(); },
  pasteClip: async () => { try { $('#pasteBox').value = await navigator.clipboard.readText(); } catch (e) { toast('Long-press the box and choose Paste.'); } },
  pasteLoad: el => {
    const r = parseQuiz($('#pasteBox').value);
    if (!r.questions.length) { toast('No questions found. Paste Claude\'s whole reply (with the ```json block).', 'err', 5000); return; }
    if (pending && pending.parts) { pending.qs = pending.qs.concat(tagQs(r.questions, pending.ids)); pending.got++; S.pending = pending; save(); $('#pasteBox').value = ''; if (pending.qs.length >= pending.n * 0.95 || pending.got >= pending.parts.length) finishPending(); else { toast('Part added (' + pending.qs.length + '/' + pending.n + ')', 'ok'); render(); } return; }
    deliver({ id: uid(), ts: Date.now(), title: r.title || 'Quiz from Claude', kind: 'custom', ids: [], src: 'claude', qs: tagQs(r.questions, []) }, el.dataset.mode);
  },
  pendingStart: () => finishPending(),
  pendingClear: () => { pending = null; S.pending = null; save(); render(); },
  pendingCopy: el => { if (pending) copyText(pending.parts[Number(el.dataset.i)].prompt, 'Prompt copied — paste it in Claude'); },
  savedTake: el => { const z = S.saved.find(x => x.id === el.dataset.id); if (z) startQuiz(z); },
  savedPdf: el => { const z = S.saved.find(x => x.id === el.dataset.id); if (z) makePdf(z); },
  savedDel: el => { act('Saved test deleted', ['saved'], () => { S.saved = S.saved.filter(x => x.id !== el.dataset.id); }); render(); },
  wrongFix: el => { act('Marked as fixed', ['wrong'], () => { S.wrong[el.dataset.k] = Object.assign({}, S.wrong[el.dataset.k], { fixed: true }); }); rerenderKeepScroll(); },
  backup: () => doBackup(),
  restore: () => openRestore(),
  onboard: () => openOnboarding(),
  openKey: () => openAiSettings(),
  openInstall: () => openInstall(),
  openHelp: () => openHelp()
};
let reviewing = null;
function nextSaturday(from) { let d = addDays(from, 1); while (DAY[d] && parseISO(d).getDay() !== 6) d = addDays(d, 1); return DAY[d] ? d : null; }
function doMove(keys, to) {
  if (!keys.length || !DAY[to]) return;
  act(keys.length + ' task' + (keys.length > 1 ? 's' : '') + ' moved to ' + fmtDate(to, true), ['moved'], () => {
    keys.forEach(k => { const orig = k.split('|')[0]; if (orig === to) delete S.moved[k]; else S.moved[k] = to; });
  });
  keys.forEach(k => { openBlk[k] = false; });
  closeAllSheets(); rerenderKeepScroll();
}
function moveOptions(on) {
  const t = todayISO(); const opts = [];
  if (DAY[t] && on !== t) opts.push([t, 'Today (' + fmtDate(t) + ')']);
  const tm = addDays(on, 1); if (DAY[tm] && tm !== t) opts.push([tm, 'Next day (' + fmtDate(tm, true) + ')']);
  const sat = nextSaturday(on); if (sat && sat !== tm) opts.push([sat, 'Saturday catch-up (' + fmtDate(sat) + ')']);
  return opts;
}
function openMoveSheet(keys, on) {
  const k0 = keys[0]; const orig = k0.split('|')[0]; const bid = k0.split('|')[1];
  const day = DAY[orig]; const b = day && day.blocks.find(x => x.id === bid);
  const opts = moveOptions(on).filter(([d]) => d !== on);
  const ov = openSheet('Move task', '<p class="small" style="margin-top:0"><b>' + esc(b ? b.t : 'Task') + '</b><br><span class="muted">Planned for ' + fmtDate(orig, true) + '</span></p>' +
    opts.map(([d, l]) => '<button class="btn block" style="justify-content:flex-start;margin-bottom:8px" data-to="' + d + '">→ ' + esc(l) + '</button>').join('') +
    (movedTo(orig, bid) ? '<button class="btn block" style="justify-content:flex-start;margin-bottom:8px" data-to="' + orig + '">↩ Put back on ' + fmtDate(orig, true) + '</button>' : '') +
    '<label class="lbl">Or pick any day</label><div class="row" style="gap:8px"><input class="input" type="date" id="mvDate" min="' + FIRST + '" max="' + LAST + '" value="' + (opts[0] ? opts[0][0] : on) + '"><button class="btn pri" data-pick>Move</button></div><p class="tiny muted">Ticks and progress move with the task. You can Undo right after.</p>');
  ov.addEventListener('click', e => { const bt = e.target.closest('[data-to]'); if (bt) doMove(keys, bt.dataset.to); if (e.target.closest('[data-pick]')) { const v = $('#mvDate', ov).value; if (DAY[v]) doMove(keys, v); else toast('Pick a date inside the plan'); } });
}
function openDayOpts(d) {
  const day = DAY[d]; const left = effBlocks(day).filter(x => x.b.k !== 'rest' && !isDone(x.d, x.b.id));
  const awayKeys = Object.keys(S.moved).filter(k => k.startsWith(d + '|'));
  const opts = moveOptions(d).filter(([dd]) => dd !== d);
  const ov = openSheet('Move tasks / buffer day', '<p class="small" style="margin-top:0">' + fmtDate(d, true) + ' · ' + left.length + ' unfinished task' + (left.length === 1 ? '' : 's') + '</p>' +
    (left.length ? '<div class="card"><b>Make this a buffer day</b><p class="small muted" style="margin:4px 0 8px">Moves all unfinished tasks to another day. This day becomes free — use the optional extras (bonus test, mistakes) only if you want.</p>' + opts.map(([dd, l]) => '<button class="btn block" style="justify-content:flex-start;margin-bottom:8px" data-to="' + dd + '">→ Move all to ' + esc(l) + '</button>').join('') + '<div class="row" style="gap:8px"><input class="input" type="date" id="dDate" min="' + FIRST + '" max="' + LAST + '" value="' + (opts[0] ? opts[0][0] : d) + '"><button class="btn pri" data-pick>Move all</button></div></div>' : '<div class="notice ok">Nothing left to move on this day.</div>') +
    (awayKeys.length ? '<button class="btn block" data-back>↩ Bring back ' + awayKeys.length + ' task' + (awayKeys.length > 1 ? 's' : '') + ' moved away from this day</button>' : '') +
    '<p class="tiny muted">Tip: to work ahead, open Today and use "Finished early? Do tomorrow\'s work now".</p>');
  const keys = left.map(x => bkey(x.d, x.b.id));
  ov.addEventListener('click', e => {
    const bt = e.target.closest('[data-to]'); if (bt) doMove(keys, bt.dataset.to);
    if (e.target.closest('[data-pick]')) { const v = $('#dDate', ov).value; if (DAY[v]) doMove(keys, v); else toast('Pick a date inside the plan'); }
    if (e.target.closest('[data-back]')) { act('Tasks brought back', ['moved'], () => { awayKeys.forEach(k => delete S.moved[k]); }); closeAllSheets(); rerenderKeepScroll(); }
  });
}

function isLastPart(id, d) { const ds = CH_DATES[id]; return !ds || ds[ds.length - 1] <= d; }
function rerenderKeepScroll() { const y = window.scrollY; const op = [...document.querySelectorAll('main details')].map(d => d.open); render(); document.querySelectorAll('main details').forEach((d, i) => { if (op[i]) d.open = true; }); window.scrollTo(0, y); }
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  if (el.closest('.overlay') && !['dayNav', 'chapter', 'quizStart', 'nav'].includes(el.dataset.act)) { /* sheet-local handlers manage themselves */ }
  const fn = H[el.dataset.act]; if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('input', e => {
  const el = e.target; const a = el.dataset && el.dataset.actInput; if (!a) return;
  if (a === 'dayNote') { S.dayNotes[el.dataset.d] = el.value; save(); }
  if (a === 'sylSearch') { sylQuery = el.value; clearTimeout(el._t); el._t = setTimeout(() => { const l = $('#sylList'); if (l) l.innerHTML = sylListHTML(); }, 250); }
  if (a === 'bN') { builder.n = Number(el.value); const v = $('#bNval'); if (v) v.textContent = el.value; }
});
document.addEventListener('change', async e => {
  const el = e.target; const a = el.dataset && el.dataset.actChange; if (!a) return;
  if (a === 'pickDate' && el.value && DAY[el.value]) go('day', el.value);
  if (a === 'bKind') { builder = { kind: el.value, subject: builder.subject, ids: [], n: 0, paper: builder.paper }; render(); }
  if (a === 'bSubject') { builder.subject = el.value; if (builder.kind !== 'custom') builder.ids = []; builder.n = 0; render(); }
  if (a === 'bChapter') { builder.ids = el.value ? [el.value] : []; builder.n = 0; render(); }
  if (a === 'bPaper') { builder.paper = el.value; render(); }
  if (a === 'bPick') { const v = el.value; if (el.checked) { if (!builder.ids.includes(v)) builder.ids.push(v); } else builder.ids = builder.ids.filter(x => x !== v); builder.n = 0; const y = window.scrollY; render(); window.scrollTo(0, y); }
  if (a === 'pasteFile' && el.files[0]) { $('#pasteBox').value = await el.files[0].text(); toast('File loaded — now tap Load'); }
});
document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => { if (view === 'quiz' && S.activeQuiz && !S.activeQuiz.submitted) syncElapsed(); if (b.dataset.v === 'today') curDate = null; go(b.dataset.v); }));
$('#aiPill').addEventListener('click', openAiSettings);
$('#menuBtn').addEventListener('click', openMenu);
$('#fab').addEventListener('click', openChat);
let fabT = 0; window.addEventListener('scroll', () => { if (fabT) return; fabT = requestAnimationFrame(() => { fabT = 0; $('#fab').classList.toggle('mini', window.scrollY > 120); }); }, { passive: true });
window.addEventListener('keydown', e => { if (e.key === 'Escape' && sheets.length) { const c = sheets[sheets.length - 1].querySelector('[data-close]'); if (c) c.click(); } });
let backHintAt = 0;
window.addEventListener('popstate', () => {
  if (sheets.length) closeSheet(sheets[sheets.length - 1]);
  else if (reviewing) { reviewing = null; render(); }
  else if (view === 'quiz') { if (S.activeQuiz && !S.activeQuiz.submitted) { syncElapsed(); save(); toast('Test saved — tap Resume to continue'); } else S.activeQuiz = null; view = 'tests'; render(); }
  else if (view !== 'today') { view = 'today'; curDate = null; smoothRender(); window.scrollTo(0, 0); }
  else { if (Date.now() - backHintAt > 2500) { backHintAt = Date.now(); toast('Press Back again to close the app'); ensureGuard(); } return; }
  if (sheets.length || view !== 'today' || reviewing) ensureGuard();
});

/* ---------------- boot ---------------- */
(async function boot() {
  await loadState();
  if (S.activeQuiz && S.activeQuiz.submitted) S.activeQuiz = null;
  pending = S.pending || null;
  render();
  if (!S.settings.onboarded) setTimeout(openOnboarding, 400);
  else requestPersist();
  // gentle weekly backup reminder on Sundays
  const t = todayISO(); if (parseISO(t).getDay() === 0 && (!S.settings.lastBackup || Date.now() - S.settings.lastBackup > 6 * 864e5) && S.settings.onboarded && Object.keys(S.blocks).length) setTimeout(() => toast('Sunday tip: download a backup from the ⋮ menu (2 seconds).', '', 6000), 1500);
  if ('serviceWorker' in navigator && location.protocol === 'https:') { try { navigator.serviceWorker.register('sw.js'); } catch (e) { } }
  window.__gpsc = { S: () => S, parseQuiz, D, DAYS, CH, flush, AI, P };
})();
})();
