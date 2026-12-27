/* All AI work of the app, on Google Gemini with the student's own key.
   Keys stay in this browser (localStorage), outside the progress data, and are sent only in the x-goog-api-key header. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.AI = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const API = 'https://generativelanguage.googleapis.com/v1beta/', K = 'gpsc_ai_keys', M = 'gpsc_ai_pick', LIST = 'gpsc_ai_models', OLD = 'gpsc_ai_key';
  const TEXT = {
    noKey: 'Add a Gemini key first.',
    badKey: 'Google did not accept this key. Check it in Google AI Studio, or add a new one.',
    minute: 'Too many requests in one minute. Wait a minute, then try again.',
    day: 'The free limit of this key is used up for today. It opens again at about 1:30 pm India time.',
    offline: 'No internet. AI needs a connection. Everything else works offline.',
    busy: 'Gemini is busy now. Try again in a minute.',
    model: 'No Gemini model works with this key now. Open AI setup and tap Test.',
    format: 'The AI answer was not usable. Try again.',
    blocked: 'Gemini did not answer this one. Try other words.'
  };
  function fail(code) { const e = new Error(TEXT[code] || TEXT.busy); e.code = code; return e; }

  /* ---------- models ---------- */
  const NOT_TEXT = /image|tts|audio|live|embed|robot|computer|vision|veo|imagen|lyria|nano|research|dialog|customtools/i;
  function usable(models) { return (models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace('models/', '')).filter(n => /^gemini-/.test(n) && !NOT_TEXT.test(n)); }
  function rank(ids) { // best default first: newest stable Flash, then Flash-Lite, then previews; others have small free limits
    const v = n => { const m = /^gemini-(\d+(?:\.\d+)?)/.exec(n); return m ? +m[1] : 0; };
    const s = n => (/flash/.test(n) ? 0 : 40) + (/lite/.test(n) ? 10 : 0) + (/preview|exp/.test(n) ? 15 : 0) + (/-\d{3}$|-\d{2}-\d{2,4}$/.test(n) ? 1 : 0) + (/latest/.test(n) ? 2 : 0);
    return ids.slice().sort((a, b) => s(a) - s(b) || v(b) - v(a) || (a < b ? -1 : 1));
  }

  /* ---------- reading AI answers: JSON that may be a little broken ---------- */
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
    const k = s.search(/"(?:questions|quiz)"\s*:\s*\[/); const from = k >= 0 ? s.indexOf('[', k) + 1 : 0;
    for (let i = from; i < s.length; i++) {
      const ch = s[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') { if (depth === 0) start = i; depth++; }
      else if (ch === '}') { depth--; if (depth === 0 && start >= 0) { try { const o = JSON.parse(repairJSON(s.slice(start, i + 1))); if (o && (o.o || o.options || o.choices)) res.push(o); } catch (e) { } start = -1; } }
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

  /* ---------- quiz from AI: same rules as the built-in bank ---------- */
  const LETTERS = /\b(all|none|both|neither|either)\b[^.]{0,25}\b(above|these|of them|options?)\b|\b(both|either|neither)\s+\(?[A-D]\)?\s+(and|or|nor)\s+\(?[A-D]\)?(\s|$)/i;
  function cleanQuiz(text, known) { // known(q) -> true when the question is already there
    const raw = []; (extractJSON(text) || []).forEach(v => { const l = Array.isArray(v) ? v : v && (v.questions || v.quiz || v.items); if (Array.isArray(l)) raw.push.apply(raw, l); });
    const seen = new Set(), out = [];
    raw.forEach(x => {
      if (!x || typeof x !== 'object') return;
      const q = String(x.q || x.question || '').trim(); let o = x.o || x.options || x.choices;
      if (!q || !Array.isArray(o) || o.length !== 4) return;
      o = o.map(s => String(s).trim()); if (o.every((s, i) => new RegExp('^\\(?' + 'ABCD'[i] + '[).:]\\s*', 'i').test(s))) o = o.map(s => s.replace(/^\(?[A-D][).:]\s*/i, ''));
      if (o.some(s => !s) || new Set(o.map(s => s.toLowerCase())).size !== 4 || o.some(s => LETTERS.test(s))) return;
      // the right option is asked for as text, so a wrong number cannot slip in
      const w = String(x.right != null ? x.right : x.answer).trim().toLowerCase(), a = o.findIndex(s => s.toLowerCase() === w); if (a < 0) return;
      const e = String(x.e || x.explanation || '').trim(); if (!e || /\boption\s*\(?[A-D]\b/i.test(e)) return;
      const key = q.toLowerCase().replace(/\s+/g, ' '); if (seen.has(key) || (known && known({ q, o }))) return; seen.add(key); out.push({ q, o, a, e });
    });
    return out;
  }
  const longest = q => { const l = q.o.map(s => s.length), m = l.slice().sort((a, b) => b - a); return l[q.a] === m[0] && m[0] > m[1] * 1.15; };
  function balance(list, n, rnd) { // no "longest option wins", right answers spread over A-D
    rnd = rnd || Math.random; const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const long = list.filter(longest), take = list.filter(q => !longest(q)).slice(0, n), room = Math.min(n - take.length, Math.ceil(take.length * 0.4));
    let spots = []; return mix(take.concat(long.slice(0, Math.max(0, room)))).map(q => {
      if (!spots.length) spots = mix([0, 1, 2, 3]); const p = spots.pop(), rest = mix(q.o.filter((_, i) => i !== q.a)); rest.splice(p, 0, q.o[q.a]); return Object.assign({}, q, { o: rest, a: p });
    });
  }

  /* ---------- requests ---------- */
  function create(env) { // env: { fetch, store (localStorage), now, sleep }
    const get = (k, d) => { try { const v = env.store.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, put = (k, v) => { try { env.store.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const keys = () => {
      let l = get(K, null);
      if (!l) { l = []; try { const o = env.store.getItem(OLD); if (o && o.trim()) l = [{ id: 'k1', label: 'My key', key: o.trim() }]; env.store.removeItem(OLD); } catch (e) { } if (l.length) put(K, l); }
      return l;
    };
    const save = l => put(K, l);
    const pacificDay = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); // free limits start again at midnight there
    const edit = (id, x) => save(keys().map(k => k.id === id ? Object.assign({}, k, x) : k));
    const usedUp = k => k.used === pacificDay(env.now()), good = k => !k.bad && !usedUp(k);
    function add(key, label) { key = String(key).trim(); const l = keys(), old = l.find(k => k.key === key); if (old) return old; const k = { id: 'k' + env.now().toString(36) + l.length, label: String(label || '').trim() || 'Key ' + (l.length + 1), key }; save(l.concat(k)); return k; }
    const remove = id => save(keys().filter(k => k.id !== id));
    const model = () => get(M, 'auto'), setModel = m => put(M, m || 'auto'), models = () => rank((get(LIST, { ids: [] }).ids || []));

    async function raw(path, key, body, signal) {
      let r; try { r = await env.fetch(API + path, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'x-goog-api-key': key }, body ? { 'Content-Type': 'application/json' } : {}), body: body && JSON.stringify(body), signal, cache: 'no-store' }); }
      catch (e) { if (e && e.name === 'AbortError') throw e; throw fail('offline'); }
      let j = null; try { j = await r.json(); } catch (e) { } return { ok: r.ok, status: r.status, j: j || {} };
    }
    function reason(r) { // which kind of refusal is this?
      const er = r.j.error || {}, d = er.details || [], all = JSON.stringify(d) + String(er.message || '');
      if (/API_KEY_INVALID|API key not valid|API key expired/i.test(all) || r.status === 401 || r.status === 403) return { code: 'badKey' };
      if (r.status === 402) return { code: 'day' };
      if (r.status === 429) { const w = d.map(x => /^([\d.]+)s$/.exec(x.retryDelay || '')).find(Boolean); return /PerDay|per day/i.test(all) ? { code: 'day' } : { code: 'minute', wait: w ? Math.ceil(+w[1]) : 20 }; }
      if (r.status === 404) return { code: 'model' };
      return { code: r.status >= 500 ? 'busy' : 'format' };
    }
    async function fetchModels(key) {
      let ids = [], page = ''; for (let i = 0; i < 5; i++) { const r = await raw('models?pageSize=200' + (page ? '&pageToken=' + encodeURIComponent(page) : ''), key); if (!r.ok) throw fail(reason(r).code); ids = ids.concat(usable(r.j.models)); page = r.j.nextPageToken; if (!page) break; }
      put(LIST, { t: env.now(), ids }); return rank(ids);
    }
    async function test(id) { // lists the models and asks one small question, so the result is sure
      const k = keys().find(x => x.id === id); if (!k) throw fail('noKey'); edit(id, { bad: 0, used: '' });
      try { const ids = await fetchModels(k.key); if (!ids.length) throw fail('model'); const r = await ask({ prompt: 'Reply with the word OK.', only: id }); return { model: r.model, models: ids }; }
      catch (e) { if (e.code === 'badKey') edit(id, { bad: 1 }); throw e; }
    }
    /* A few careful tries: another model when one is retired or busy; another key only when this key is invalid or used up. */
    async function ask(o) {
      const list = keys().filter(k => o.only ? k.id === o.only : true); if (!list.length) throw fail('noKey');
      const free = list.filter(good); if (!free.length) throw fail(list.some(usedUp) ? 'day' : 'badKey');
      const say = o.onState || (() => { }); let last = null, calls = 0;
      for (const k of free) {
        let ids = models(), fresh = false;
        if (!ids.length) { try { ids = await fetchModels(k.key); fresh = true; } catch (e) { if (e.code === 'badKey') { edit(k.id, { bad: 1 }); last = e; continue; } if (e.code === 'offline' || e.name === 'AbortError') throw e; ids = ['gemini-flash-latest']; } }
        const m = model(); let chain = [m !== 'auto' ? m : null].concat(ids).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 4), waited = false, retried = false, dayHit = false, next = false;
        for (let i = 0; i < chain.length && !next && calls < 7;) {
          calls++; const body = { contents: o.messages || [{ role: 'user', parts: [{ text: o.prompt }] }] };
          if (o.system) body.systemInstruction = { parts: [{ text: o.system }] }; if (o.json) body.generationConfig = { responseMimeType: 'application/json' };
          const r = await raw('models/' + encodeURIComponent(chain[i]) + ':generateContent', k.key, body, o.signal);
          if (r.ok) {
            const c = (r.j.candidates || [])[0], text = c && c.content && c.content.parts ? c.content.parts.filter(p => !p.thought).map(p => p.text || '').join('') : '';
            if (text.trim()) return { text, model: chain[i] }; throw fail('blocked');
          }
          const w = reason(r); last = fail(w.code);
          if (w.code === 'badKey') { edit(k.id, { bad: 1 }); next = true; }
          else if (w.code === 'day') { if (!dayHit && i + 1 < chain.length) { dayHit = true; i++; } else { edit(k.id, { used: pacificDay(env.now()) }); next = true; } } // each model has its own daily limit: one more model, then the key is done
          else if (w.code === 'minute') { if (waited || w.wait > 45) throw last; waited = true; say('Gemini asks to wait ' + w.wait + ' seconds.'); await env.sleep(w.wait * 1000, o.signal); say(''); }
          else if (w.code === 'model') { if (!fresh) { fresh = true; try { ids = await fetchModels(k.key); } catch (e) { } const done = chain.slice(0, i + 1); chain = done.concat(ids.filter(x => !done.includes(x))).slice(0, i + 4); } i++; }
          else if (w.code === 'busy') { if (!retried) { retried = true; say('Gemini is busy. Trying once more.'); await env.sleep(3000, o.signal); say(''); } else i++; }
          else throw last;
        }
      }
      throw last || fail('busy');
    }
    async function quiz(o) { // o: { prompt(n), n, known } -> clean questions; asks once more when too few are usable
      let got = [];
      for (let i = 0; i < 2; i++) {
        const r = await ask(Object.assign({}, o, { prompt: o.prompt(o.n - got.length + 2), json: true })), have = new Set(got.map(q => q.q.toLowerCase()));
        got = got.concat(cleanQuiz(r.text, o.known).filter(q => !have.has(q.q.toLowerCase()))); if (got.length >= Math.max(3, o.n * 0.7)) break;
      }
      const l = balance(got, o.n); if (l.length < Math.min(3, o.n)) throw fail('format'); return l;
    }
    return { keys, add, remove, edit, good, usedUp, test, model, setModel, models, fetchModels, ask, quiz, hasKey: () => keys().length > 0, mask: k => k.key.slice(0, 4) + '…' + k.key.slice(-3) };
  }

  /* ---------- what to ask ---------- */
  const LANG = { en: 'Write in simple English with short sentences.', gu: 'Write in simple Gujarati (Gujarati script). Keep names, article numbers and technical terms in English in brackets.', mix: 'Write in the simple mix that students in Gujarat speak: Gujarati sentences in Gujarati script with common English words. Keep names and terms in English.' };
  const about = c => 'Subject: ' + c.subject + '\nChapter: ' + c.t + '\nTopics: ' + (c.sub || []).join('; ') + (c.notes && c.notes.length ? '\nThe student already has these one-liners:\n- ' + c.notes.join('\n- ') : '');
  const newsText = n => 'News for GPSC current affairs:\n' + n.t + '\n' + (n.body || []).join('\n') + '\nExam facts: ' + (n.facts || []).join('; ');
  const P = {
    system: (exam, lang) => 'You are a patient teacher for the GPSC Class 1-2 preliminary exam. The student is an electrical engineer from Gujarat who learns better from short, clear material than from long reading. ' + exam + ' ' + (LANG[lang] || LANG.en) + ' Use only facts you are sure about. Write (check) after a number or date that may have changed. Do not invent sources. Plain text with short headings (## ) and bullets (- ). No tables.',
    explain: c => about(c) + '\n\nExplain this chapter so that it can be read in 5 minutes: the main idea first, then how the parts connect, with one everyday example. Maximum 550 words.',
    summary: c => about(c) + '\n\nWrite a one page summary for GPSC: what must be known, in the order of the topics. Bold (**) for names, years and numbers. End with "Gujarat link" if there is one. Maximum 450 words.',
    lines: c => about(c) + '\n\nWrite 12 NEW one-liners that a GPSC question can be made from. One fact per line, each line starts with "- ". Do not repeat the ones above.',
    tricks: c => about(c) + '\n\nGive 6 to 8 memory tricks for the facts that students mix up in this chapter: short words, pairs, order of years. Under each trick write the fact itself.',
    catchup: c => about(c) + '\n\nThe student is behind the plan. Say which topics of this chapter give the most marks in GPSC, what to skip, and give a 30 minute plan with minutes for each step. Then the 10 facts to know. Maximum 350 words.',
    doubt: c => about(c) + '\n\nThe student asks questions about this chapter. Answer in at most 150 words. If the question is not about studies, say so in one line.',
    news: n => newsText(n) + '\n\nExplain this news simply: what happened, why it matters, words a student may not know. Maximum 220 words. Use only the text above for what happened.',
    link: n => newsText(n) + '\n\nWhich topics of the fixed GPSC syllabus does this news touch? For each topic give the facts that never change (article, year, place, founder, ministry) that GPSC may ask because of this news. 5 to 8 bullets.',
    question: (q, pick) => 'GPSC question:\n' + q.q + '\n' + q.o.map((o, i) => 'ABCD'[i] + ') ' + o).join('\n') + '\nRight answer: ' + q.o[q.a] + (q.e ? '\nShort reason: ' + q.e : '') + '\n\n' + (pick != null && pick !== q.a && q.o[pick] ? 'The student chose "' + q.o[pick] + '". Say why that is wrong and why it looks right, then why the right answer is right, then one line to remember. Maximum 160 words.' : 'Explain why the right answer is right and why each other option is wrong, then one line to remember. Maximum 180 words.') + ' If you think the given answer is wrong, say so clearly.',
    results: r => 'Results of the student in this app:\n' + r + '\n\nSay in at most 300 words: the 3 weakest points with the likely reason, what to do this week for each (in minutes), and whether the student guesses too much with -0.3 per wrong answer. Use only these numbers.',
    aboutChapter: about, aboutNews: newsText,
    quiz: (text, old) => n => text + '\n\nWrite ' + n + ' NEW multiple choice questions in the style of GPSC: direct facts, "which statements are correct" with numbered statements, match the pairs, order in time.' + (old && old.length ? ' Do not repeat these: ' + old.slice(0, 25).map(q => q.slice(0, 90)).join(' | ') : '') + '\nRules: exactly 4 different options of similar length and style; exactly one right; never "all/none of the above"; do not write option letters; the right option must not be the longest.\nReply only with JSON: {"questions":[{"q":"question","options":["","","",""],"right":"exact text of the right option","explanation":"one or two sentences, without option letters"}]}'
  };
  return { create, rank, usable, cleanQuiz, balance, P, TEXT };
});
