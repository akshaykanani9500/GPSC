#!/usr/bin/env python3
"""Builds the study data of the app from the chapter files.

    python3 tools/build_data.py [folder with <subject>.json files]

Default folder: /home/claude/work/content if it exists, else the repo's own content/.
Writes data.js (small, loaded at start) and content/<subject>.json (loaded when needed),
and refreshes the ?v= stamps in index.html so that browsers never mix old and new files.
Missing or broken files and chapters are skipped with a warning. Safe to run again and again."""
import hashlib, json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
WORK = '/home/claude/work/content'
SRC = sys.argv[1] if len(sys.argv) > 1 else (WORK if os.path.isdir(WORK) else os.path.join(ROOT, 'content'))
OUT = os.path.join(ROOT, 'content')

# id, name, short name, colour on light, colour on dark, questions out of 200, tip
SUBJECTS = [
    ('polity', 'Polity and schemes', 'Polity', '#3D4FA8', '#9BA9F2', 27, 'The Constitution part is done. Only recent schemes and foreign policy are left: learn year, ministry and benefit for each scheme.'),
    ('culture', 'Art and culture', 'Culture', '#A33B6B', '#EE9CC0', 18, 'Gujarat decides this subject: fairs, crafts, folk arts, writers, step-wells. Make pairs: place and thing.'),
    ('history', 'History', 'History', '#9A5B13', '#E5B06A', 26, 'GPSC asks a lot of Gujarat history: Solanki, Sultanate, Gaekwad, freedom struggle, Mahagujarat. Keep a small year list.'),
    ('geography', 'Geography', 'Geography', '#0F766E', '#6CCFC4', 22, 'Study with a map of India and of Gujarat open. Rivers, dams, ports, districts.'),
    ('economy', 'Economy', 'Economy', '#2F7A3C', '#8FD39A', 26, 'Basics first, then Budget, Economic Survey and the Gujarat Socio-Economic Review.'),
    ('environment', 'Environment and disasters', 'Environment', '#5F7A12', '#BFD46A', 8, 'Know the protected areas and Ramsar sites of Gujarat by heart.'),
    ('science', 'Science and technology', 'Science', '#1F6FA8', '#85C2EE', 18, 'Space, defence, IT and health first. School physics and chemistry only as short revision.'),
    ('gma', 'Reasoning and maths', 'Reasoning', '#B4480F', '#F2A577', 25, 'You are strong in maths, so learn the quick method and practise question types.'),
    ('gujarat', 'Gujarat GK and governance', 'Gujarat', '#7A3FA0', '#CBA0EA', 10, 'Schemes, projects, institutions and people of Gujarat. Many questions come straight from state portals.'),
]
CA = {'id': 'ca', 'name': 'Current affairs', 'short': 'Current affairs', 'color': '#0E7490', 'dark': '#7CCFE0', 'weight': 20}
EXAM = {
    'neg': 0.3, 'questions': 200, 'minutes': 180,
    'context': 'Exam facts: GPSC Class 1-2 Preliminary (Gujarat Civil Services), ONE General Studies paper, 200 MCQs, 200 marks, 3 hours, +1 for correct and -0.3 for wrong; bilingual (Gujarati/English); the 2025 common syllabus has 7 units (History and Heritage of India and Gujarat; Polity, Social Justice and IR; Logical and Analytical Reasoning; Economy of India and Gujarat; Geography of World, India and Gujarat; Science and Technology incl. environment; Current Events). GPSC asks many Gujarat-specific questions.',
    'facts': [
        ['Paper', 'One General Studies paper (since 2025), in Gujarati and English'], ['Questions', '200 questions, 200 marks, 3 hours'],
        ['Wrong answer', '0.3 marks are cut'], ['Not sure', 'Shade option E (not attempted). A blank also loses 0.3'],
        ['Prelims marks', 'Only for selection to Mains, not counted in the final merit'], ['Cut-off, General', '95.98 in 2026 and 89.51 in 2025 (out of 200)'],
        ['Your target', '110 to 120 net marks in mocks'], ['2027 date', 'GPSC has not announced it. The app uses an assumed date that you can change']],
    # pages were found by search on 27 Dec 2026; the question papers themselves are not in this repo
    'papers': [
        {'pid': 'gpsc-2026', 'name': 'GPSC 2026, 7 June', 'n': 200, 'mirror': 1, 'url': 'https://www.marugujarat.in/2026/06/gpsc-class-1-2-acf-rfo-ao-question-paper-omr-sheet-2026/', 'note': 'Advertisement 05/2026-27.'},
        {'pid': 'gpsc-2025', 'name': 'GPSC 2025, 20 April', 'n': 200, 'mirror': 1, 'url': 'https://updates.rijadeja.com/2025/04/gpsc-class-1-2-prelim-exam-paper-2025.html', 'note': 'Advertisement 240/2024-25.'},
        {'pid': 'gpsc-2024-1', 'name': 'GPSC 2024 paper 1, 7 January', 'n': 200, 'mirror': 1, 'url': 'https://www.marugujarat.in/2024/01/gpsc-class-1-and-2-advt-no-47-2023-24/', 'note': 'Advertisement 47/2023-24, old pattern with two papers.'},
        {'pid': 'gpsc-2024-2', 'name': 'GPSC 2024 paper 2, 7 January', 'n': 200, 'mirror': 1, 'url': 'https://www.marugujarat.in/2024/01/gpsc-class-1-and-2-advt-no-47-2023-24/', 'note': 'Advertisement 47/2023-24, old pattern with two papers.'},
        {'pid': 'gpsc-2021', 'name': 'GPSC 2021, 26 December', 'n': 200, 'mirror': 1, 'url': 'https://www.marugujarat.in/2021/12/gpsc-class-1-2-preliminary-exam-question-papers-advt-no-30-2021-22/', 'note': 'Advertisement 30/2021-22, paper 1 (CSP-1).'},
        {'pid': 'gpsc-old', 'name': 'Older papers, 2018 to 2021', 'n': 200, 'mirror': 1, 'url': 'https://www.rijadeja.com/question-papers/gpsc', 'note': 'A list of papers.'}],
    'links': [
        ['GPSC official website', 'https://gpsc.gujarat.gov.in/', 'Notifications and syllabus'], ['Official answer keys', 'https://gpsc.gujarat.gov.in/StageDocument?name=answerkey', 'Search by advertisement number: 05/2026-27, 240/2024-25'],
        ['2025 prelims final answer key', 'https://gpsc.gujarat.gov.in/Documents/AdvertismentDocument/FAK-240-202425.pdf', 'Official PDF'], ['Past question papers, 2018 to 2025', 'https://www.rijadeja.com/question-papers/gpsc', 'Unofficial, free'],
        ['OJAS Gujarat', 'https://ojas.gujarat.gov.in/', 'Application forms']],
}

warnings = []
def warn(msg): warnings.append(msg); print('  ! ' + msg)
def h(s): return hashlib.sha256(s.encode('utf-8')).hexdigest()

# ---- quiz: spread right answers over A-D. Same input order gives the same result, also when run on its own output. ----
LETTER_IN_TEXT = re.compile(r'\b(?:options?|answers?|choices?)\s*[:(]?\s*[A-Da-d]\b|\([a-dA-D]\)')
LETTER_IN_OPTION = re.compile(r'\b(all|none|both|neither|either)\b[^.]{0,25}\b(above|these|of them|options?)\b|\b(both|either|neither)\s+\(?[A-D]\)?\s+(and|or|nor)\s+\(?[A-D]\)?(\s|$)|^\s*\(?[A-D]\)?\s*(only|and|,)', re.I)
def fixed_order(q):
    if LETTER_IN_TEXT.search(q.get('e', '')): return True
    if re.search(r'assertion', q['q'], re.I): return any(re.search(r'\boption\b', str(o), re.I) for o in q['o'])
    return any(LETTER_IN_OPTION.search(str(o)) for o in q['o'])
def spread(cid, quiz, start):
    count = list(start); out = []
    for q in quiz:
        q = {'q': str(q['q']).strip(), 'o': [str(o).strip() for o in q['o']], 'a': q['a'], 'e': str(q['e']).strip()}
        if not fixed_order(q):
            right = q['o'][q['a']]
            rest = sorted((o for k, o in enumerate(q['o']) if k != q['a']), key=lambda o: h(q['q'] + '|' + o))
            low = min(count); best = [p for p in range(4) if count[p] == low]
            pos = best[int(h(cid + q['q']), 16) % len(best)]
            rest.insert(pos, right); q['o'], q['a'] = rest, pos
        count[q['a']] += 1; out.append(q)
    return out, count

def ok_question(q):
    return isinstance(q, dict) and q.get('q') and isinstance(q.get('o'), list) and len(q['o']) == 4 and len(set(map(str, q['o']))) == 4 and q.get('a') in (0, 1, 2, 3) and q.get('e')
def web(u): return isinstance(u, str) and re.match(r'https?://', u)

def chapter(c, sid, count):
    cid = c.get('id'); where = f'{sid}/{cid}'
    for k in ('id', 't', 'pr', 'time', 'notes', 'quiz', 'read'):
        if not c.get(k): warn(f'{where}: no "{k}", chapter skipped'); return None, count
    good = [q for q in c['quiz'] if ok_question(q)]
    if len(good) < len(c['quiz']): warn(f"{where}: {len(c['quiz']) - len(good)} broken question(s) left out")
    quiz, count = spread(cid, good, count)
    t = c['time']; time = {k: max(0, int(t.get(k) or 0)) for k in ('read', 'video', 'notes', 'quiz')}
    return {
        'id': cid, 't': c['t'].strip(), 'group': (c.get('group') or 'Chapters').strip(), 'pr': c['pr'] if c['pr'] in ('high', 'medium', 'low') else 'medium', 'done': bool(c.get('done')),
        'sub': c.get('sub') or [], 'read': [r for r in c['read'] if r.get('n') and web(r.get('u'))], 'how': c.get('how') or '',
        'vid': [v for v in c.get('vid') or [] if web(v.get('u'))], 'ytq': c.get('ytq') or c['t'], 'time': time,
        **({'opt': True} if str(c.get('how', '')).startswith('Not in the official syllabus') else {}),
        'notes': [str(n).strip() for n in c['notes'] if str(n).strip()], 'traps': [str(n).strip() for n in c.get('traps') or []], 'quiz': quiz}, count

def dump(o): return json.dumps(o, ensure_ascii=False, separators=(',', ':'))

def main():
    print('Reading ' + os.path.abspath(SRC)); os.makedirs(OUT, exist_ok=True)
    subjects, files, seen, pos = [], {}, set(), [0] * 4
    for sid, name, short, light, dark, weight, tip in SUBJECTS:
        path = os.path.join(SRC, sid + '.json')
        try: raw = json.load(open(path, encoding='utf-8'))
        except FileNotFoundError: warn(f'{sid}: no file, subject left out'); continue
        except ValueError as e: warn(f'{sid}: not valid JSON ({e}), subject left out'); continue
        chapters, count, todo = [], [0] * 4, raw.get('chapters', [])
        groups = []; [groups.append(c.get('group')) for c in todo if c.get('group') not in groups]
        together = sorted(todo, key=lambda c: groups.index(c.get('group')))
        if together != todo: warn(f'{sid}: chapters of one group are not together; they were regrouped')
        for c in together:
            if c.get('id') in seen: warn(f"{sid}/{c.get('id')}: id used twice, second one skipped"); continue
            c2, count = chapter(c, sid, count)
            if c2: chapters.append(c2); seen.add(c2['id'])
        if not chapters: warn(f'{sid}: no usable chapter, subject left out'); continue
        body = '{"id":%s,"chapters":[\n%s\n]}\n' % (dump(sid), ',\n'.join(dump(c) for c in chapters))
        open(os.path.join(OUT, sid + '.json'), 'w', encoding='utf-8').write(body); files[sid] = h(body)[:8]
        small = [dict({k: v for k, v in c.items() if k not in ('notes', 'traps', 'quiz')}, nn=len(c['notes']), nq=len(c['quiz'])) for c in chapters]
        subjects.append({'id': sid, 'name': name, 'short': short, 'color': light, 'dark': dark, 'weight': weight, 'tip': tip, 'chapters': small})
        left = sum(sum(c['time'].values()) for c in chapters if not c['done']) / 60; pos = [a + b for a, b in zip(pos, count)]
        print(f"  {sid}: {len(chapters)} chapters, {left:.1f} h to study, {sum(count)} questions, right answers A-D {count}")
    if not subjects: sys.exit('Nothing to build.')
    # every line of the official syllabus must lead to chapters
    path = os.path.join(SRC, 'syllabus.json')
    if not os.path.exists(path): sys.exit('STOP: syllabus.json is missing.')
    syl = json.load(open(path, encoding='utf-8')); wrong, used = [], set()
    for u in syl['units']:
        for l in u['lines']:
            if not l.get('ch'): wrong.append(f"line {l['id']} has no chapter")
            for i in l.get('ch', []):
                used.add(i)
                if i not in seen: wrong.append(f"line {l['id']}: unknown chapter {i}")
    if wrong: sys.exit('STOP: official syllabus not covered.\n  ' + '\n  '.join(wrong))
    for s in subjects:
        for c in s['chapters']:
            if c['id'] not in used and not c.get('opt'): warn(f"{s['id']}/{c['id']}: in no line of the official syllabus")
    open(os.path.join(OUT, 'syllabus.json'), 'w', encoding='utf-8').write(json.dumps(syl, ensure_ascii=False, indent=1) + '\n')
    print(f"  official syllabus: {len(syl['units'])} units, {sum(len(u['lines']) for u in syl['units'])} lines, all covered")
    data = {'v': 2, 'syl': syl, 'files': files, 'exam': EXAM, 'ca': CA, 'subjects': subjects}
    data['version'] = h(dump(data))[:8]
    open(os.path.join(ROOT, 'data.js'), 'w', encoding='utf-8').write('/* Made by tools/build_data.py. Do not edit by hand. */\nwindow.GPSC_DATA=' + dump(data).replace('</', '<\\/') + ';\n')
    ix = os.path.join(ROOT, 'index.html'); html = open(ix, encoding='utf-8').read()
    def mark(m):
        f = os.path.join(ROOT, m.group(1)); return m.group(1) + '?v=' + (hashlib.sha256(open(f, 'rb').read()).hexdigest()[:8] if os.path.exists(f) else '0')
    new = re.sub(r'([\w./-]+\.(?:js|css))\?v=\w*', mark, html)
    if new != html: open(ix, 'w', encoding='utf-8').write(new)
    print(f"data.js {os.path.getsize(os.path.join(ROOT, 'data.js')) // 1024} KB, all right answers A-D {pos}, {len(warnings)} warning(s)")
main()
