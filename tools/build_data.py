#!/usr/bin/env python3
"""Builds data.js for the GPSC Prelims Planner from the research JSON files.
Generates the full day-by-day plan (22 Nov 2026 -> 1 Jun 2027) deterministically and self-checks it."""
import json, re, math, datetime as dt, sys, os

R = os.environ.get('RDIR', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'research') + '/')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data.js')
A1 = json.load(open(R + 'agent1_pattern.json'))
A3 = json.load(open(R + 'agent3_tech.json'))
SRC = []
for f in ['agent2_sources.json', 'agent4_sources.json']:
    if os.path.exists(R + f):
        SRC.append(json.load(open(R + f)))

# ---------------- canonical subjects ----------------
CANON = [
    # id, name, short, color, weight (avg Qs/200), paper-unit, keywords
    ('polity', 'Polity, Constitution & IR', 'POL', '#4f46e5', 27, 'Unit 2', ['polity', 'constitution', 'social justice', 'international']),
    ('history', 'History (India & Gujarat)', 'HIS', '#b45309', 26, 'Unit 1', ['history']),
    ('culture', 'Art, Culture & Heritage', 'CUL', '#db2777', 18, 'Unit 1', ['culture', 'heritage', 'art']),
    ('geography', 'Geography (World, India, Gujarat)', 'GEO', '#0d9488', 22, 'Unit 5', ['geograph']),
    ('economy', 'Economy (India & Gujarat)', 'ECO', '#15803d', 26, 'Unit 4', ['econom']),
    ('science', 'Science & Technology', 'SCI', '#2563eb', 18, 'Unit 6', ['science']),
    ('environment', 'Environment & Disasters', 'ENV', '#65a30d', 8, 'Unit 6', ['environment', 'disaster', 'ecology']),
    ('gma', 'Reasoning & Mental Ability', 'GMA', '#ea580c', 25, 'Unit 3', ['gma', 'reasoning', 'mental', 'aptitude', 'quant']),
    ('gujarat', 'Gujarat GK & Governance', 'GUJ', '#9333ea', 10, 'Units 1-7', ['gujarat gk', 'gujarat general', 'governance', 'gujarat-gk', 'gujgk']),
    ('ca', 'Current Affairs', 'CA', '#0891b2', 20, 'Unit 7', ['current']),
]
TIPS = {
    'polity': 'NCERT Class 11 "Indian Constitution at Work" is your base. Keep the Constitution (bare act) open for article numbers.',
    'history': 'GPSC asks a lot of Gujarat history (Solanki, Sultanate, Gaekwad, freedom struggle in Gujarat, Mahagujarat). Use GSSTB books for those.',
    'culture': 'Very Gujarat-heavy: fairs, folk arts, crafts, Gujarati literature, temples and step-wells. Make one-line fact lists.',
    'geography': 'Learn with a blank map of India and Gujarat open. Rivers, dams, sanctuaries, ports, districts.',
    'economy': 'NCERT basics first, then Economic Survey/Budget highlights and the Gujarat Socio-Economic Review.',
    'science': 'Your biology base is strong — move fast there and spend the saved time on physics/chemistry basics and space/defence/IT.',
    'environment': 'Learn Gujarat protected areas and Ramsar sites by heart; disasters link to Gujarat (2001 quake, cyclones).',
    'gma': 'Maths is your weaker side: 1 hour EVERY day, basics first, short tricks after. Never skip this block — it is ~25 marks.',
    'gujarat': 'Revise official Gujarat govt portals and schemes; many questions come straight from them.',
    'ca': '30-minute habit every night. Note 5 facts/day. Monthly compilation on the last light Sunday.',
}

def canon_of(sid, sname):
    t = (str(sid) + ' ' + str(sname)).lower()
    if 'gujarat' in t and ('gk' in t or 'general knowledge' in t or 'governance' in t): return 'gujarat'
    for c in CANON:
        for k in c[6]:
            if k in t: return c[0]
    return None

def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')[:48]

subjects = {c[0]: {'id': c[0], 'name': c[1], 'short': c[2], 'color': c[3], 'weight': c[4], 'paper': c[5], 'tip': TIPS[c[0]], 'chapters': []} for c in CANON}
seen_ids = set()
NCERT_HOME = 'https://ncert.nic.in/textbook.php'

def norm_ncert(n):
    if isinstance(n, str): return {'l': n, 'u': NCERT_HOME}
    cls = n.get('class') or n.get('cls') or ''
    book = n.get('book') or ''
    ch = n.get('chapter') or n.get('chapters') or ''
    if isinstance(ch, list): ch = ', '.join(map(str, ch))
    lab = ('Class ' + str(cls) + ' ' if cls and not str(cls).lower().startswith('class') else (str(cls) + ' ' if cls else '')) + (book + (': ' if ch else '') if book else '') + str(ch)
    u = n.get('url') or n.get('link') or ''
    if not u.startswith('http'): u = NCERT_HOME
    if 'ncert.nic.in' not in u and 'ncert' in u.lower(): pass
    return {'l': lab.strip(), 'u': u}

def norm_other(o):
    if isinstance(o, str): return {'n': o, 'u': '', 'w': ''}
    u = o.get('url') or o.get('link') or ''
    if not str(u).startswith('http'):
        m = re.search(r'https?://\S+', str(u)); u = m.group(0).rstrip(').,') if m else ''
    tag = 'FREE'
    ul = u.lower(); nl = (o.get('name') or '').lower()
    if 'gseb' in ul or 'gsstb' in nl or 'gujarat state board' in nl or 'schoolkits' in ul: tag = 'GSSTB'
    elif 'nios' in ul: tag = 'NIOS'
    elif 'pib' in ul: tag = 'PIB'
    elif '.gov.in' in ul or '.nic.in' in ul: tag = 'GOVT'
    return {'n': o.get('name') or o.get('n') or 'Source', 'u': u, 'w': o.get('what') or o.get('w') or o.get('notes') or '', 'tag': tag}

def add_ch(sid, c):
    title = c.get('title') or c.get('t') or c.get('name')
    if not title: return
    cid = c.get('id') or slug(sid + '-' + title)
    cid = slug(cid)
    base = cid; k = 2
    while cid in seen_ids: cid = base + '-' + str(k); k += 1
    seen_ids.add(cid)
    yt = c.get('youtube') or {}
    if isinstance(yt, list): yt = {'search_query': '', 'channels': yt}
    hours = c.get('est_hours') or c.get('hours') or 3
    try: hours = float(hours)
    except: hours = 3.0
    mode = c.get('mode') or 'NCERT'
    if 'other' in mode.lower() or mode.lower().startswith('youtube'): mode = 'YouTube/Other'
    elif 'youtube' in mode.lower(): mode = 'NCERT+YouTube'
    else: mode = 'NCERT'
    pr = (c.get('priority') or 'medium').lower()
    if pr not in ('high', 'medium', 'low'): pr = 'medium'
    ncert = [norm_ncert(n) for n in (c.get('ncert') or []) if n]
    if mode == 'YouTube/Other': pass
    other = [norm_other(o) for o in (c.get('other_free') or c.get('other') or []) if o]
    q = (yt.get('search_query') or yt.get('q') or '').strip() or ('GPSC ' + title)
    chs = [x if isinstance(x, str) else (x.get('name') or '') for x in (yt.get('channels') or [])]
    subjects[sid]['chapters'].append({
        'id': cid, 't': title.strip(), 'unit': c.get('unit') or '', 'sub': [str(x) for x in (c.get('subtopics') or [])][:14],
        'h': round(max(0.75, min(hours, 12)), 2), 'pr': pr, 'mode': mode, 'ncert': ncert, 'other': other,
        'yt': {'q': q, 'ch': [x for x in chs if x][:4]}, 'why': c.get('why') or c.get('notes') or ''
    })

channels, general = [], []
for src in SRC:
    for s in src.get('subjects', []):
        sid = canon_of(s.get('id', ''), s.get('name', ''))
        for c in s.get('chapters', []):
            csid = sid
            cs = c.get('subject')
            if cs:
                alt = canon_of(cs, '')
                if alt: csid = alt
            if not csid: print('WARN unmapped subject', s.get('id'), s.get('name')); continue
            add_ch(csid, c)
    for ch in src.get('channels', []):
        n = ch.get('name') or ch.get('n')
        if n and not any(x['n'].lower() == n.lower() for x in channels):
            u = ch.get('url') or ''
            if not str(u).startswith('http') and str(ch.get('handle') or '').startswith('@'): u = 'https://www.youtube.com/' + ch['handle']
            channels.append({'n': n, 'best': ch.get('best_for') or ch.get('what') or ch.get('best') or '', 'u': u if str(u).startswith('http') else '', 'lang': (ch.get('language') or ch.get('lang') or '').split(' (')[0]})
    for g in src.get('general_sources', []):
        o = norm_other(g)
        if o['u'] and not any(x['n'] == o['n'] for x in general): general.append(o)

# current affairs subject: add structured CA topics if missing (used for revision & quizzes, not daily learning)
if not subjects['ca']['chapters']:
    for t, sub in [
        ('Central government schemes & policies (last 12 months)', ['New schemes', 'Flagship schemes updates', 'Ministries']),
        ('Gujarat government schemes & decisions', ['State schemes', 'Gujarat budget 2027-28', 'CM decisions', 'Policies']),
        ('Union Budget 2027-28 & Economic Survey', ['Key numbers', 'Tax changes', 'Major allocations']),
        ('Awards & honours', ['Padma awards 2027', 'Bharat Ratna', 'Gujarati awardees', 'International awards']),
        ('Appointments & persons in news', ['Constitutional posts', 'Heads of bodies', 'Gujarat appointments']),
        ('Sports', ['Major tournaments', 'Gujarat sportspersons', 'Venues']),
        ('Science & technology in news', ['ISRO missions', 'Defence tests', 'AI/IT', 'Health']),
        ('Environment & places in news', ['Reports', 'Ramsar sites', 'Species', 'Places in news']),
        ('International relations & summits', ['G20/BRICS/SCO/QUAD', 'Bilateral visits', 'UN']),
        ('Reports & indices', ['Global indices and India\'s rank', 'Gujarat ranking']),
    ]:
        add_ch('ca', {'title': t, 'subtopics': sub, 'est_hours': 2, 'priority': 'high', 'mode': 'YouTube/Other',
                      'other_free': [{'name': 'PIB', 'url': 'https://pib.gov.in/', 'what': 'official releases'},
                                     {'name': 'Gujarat Information Dept', 'url': 'https://gujaratinformation.gujarat.gov.in/', 'what': 'Gujarat news'},
                                     {'name': 'Vision IAS monthly magazine', 'url': 'https://www.visionias.in/resources/monthly_magazine.php', 'what': 'monthly compilation'}],
                      'youtube': {'search_query': 'current affairs monthly ' + t.split('(')[0], 'channels': ['Drishti IAS English', 'Study IQ IAS']}})

LANG = {c['n'].lower(): c.get('lang', '') for c in channels}
def eng_first(name):
    l = LANG.get(name.lower(), '')
    return 0 if (not l or l.lower().startswith('english')) else (1 if 'english' in l.lower() or 'hinglish' in l.lower() else 2)
for s in subjects.values():
    for c in s['chapters']:
        c['yt']['ch'] = sorted(c['yt']['ch'], key=eng_first)
for s in subjects.values():
    if not s['chapters'] and s['id'] not in ('gujarat',):
        print('WARN: no chapters for', s['id'])
SUBJ_LIST = [s for s in subjects.values() if s['chapters']]

# ---------------- calendar ----------------
D0 = dt.date(2026, 11, 22); DEND = dt.date(2027, 6, 1)
P1_START, P1_END = dt.date(2026, 11, 23), dt.date(2027, 3, 14)
P2_START, P2_END = dt.date(2027, 3, 15), dt.date(2027, 4, 11)
P3_START, P3_END = dt.date(2027, 4, 12), dt.date(2027, 5, 30)
OFF = {dt.date(2027, 1, 14): 'Uttarayan (Makar Sankranti)', dt.date(2027, 1, 15): 'Vasi Uttarayan', dt.date(2027, 3, 22): 'Dhuleti (Holi)'}
LIGHT = {dt.date(2027, 1, 1): 'New Year', dt.date(2027, 1, 26): 'Republic Day'}
NOTES = {}
for h in A3.get('holidays', []):
    try: d = dt.date.fromisoformat(h['date'])
    except: continue
    NOTES[d] = h['name'].split(' - ')[0].split(';')[0]
NOTES[dt.date(2027, 2, 1)] = 'Union Budget day (usually 1 Feb) - note the highlights tonight'
NOTES[dt.date(2027, 1, 29)] = 'Economic Survey is usually released around 29-31 Jan'
NOTES[dt.date(2027, 5, 1)] = 'Gujarat Sthapana Divas - revise Gujarat formation (1 May 1960) and Mahagujarat movement'

def iso(d): return d.isoformat()
def week_no(d): return (d - dt.date(2026, 11, 23)).days // 7 + 1 if d >= dt.date(2026, 11, 23) else 0

# ---------------- stream packing ----------------
def order_subject(sid):
    return [c['id'] for c in subjects[sid]['chapters']] if sid in subjects else []
CH = {c['id']: dict(c, subject=s['id']) for s in SUBJ_LIST for c in s['chapters']}
# balance subjects between the morning (A, 2.75 h) and evening (B, 1 h) streams by hours
PREF = ['polity', 'culture', 'history', 'science', 'geography', 'environment', 'economy', 'gujarat']
FIX_A = {'polity', 'history'}; FIX_B = {'culture'}
loadA = loadB = 0.0; SA, SB = [], []
for sid in PREF:
    hrs = sum(CH[c]['h'] for c in order_subject(sid))
    if not hrs: continue
    if sid in FIX_A or (sid not in FIX_B and (loadA + hrs) / 2.75 <= (loadB + hrs) / 1.0):
        SA.append(sid); loadA += hrs
    else:
        SB.append(sid); loadB += hrs
print('Stream A subjects', SA, round(loadA, 1), '| Stream B subjects', SB, round(loadB, 1))
STREAM_A = [c for sid in SA for c in order_subject(sid)]
STREAM_B = [c for sid in SB for c in order_subject(sid)]
# GMA: interleave quant and reasoning so a maths-weak learner never does 2 weeks of pure maths
gma = subjects['gma']['chapters']
def is_quant(c):
    t = (c['t'] + ' ' + c['unit']).lower()
    return any(k in t for k in ['quant', 'numer', 'number', 'arith', 'percent', 'ratio', 'average', 'profit', 'interest', 'time and work', 'time & work', 'speed', 'mensur', 'algebra', 'simplif', 'probab', 'permut', 'ages', 'mixture', 'partnership', 'geometry', 'square', 'lcm', 'hcf', 'data interp', 'data suff'])
q = [c['id'] for c in gma if is_quant(c)]; r = [c['id'] for c in gma if not is_quant(c)]
STREAM_G = []
while q or r:
    if q: STREAM_G.append(q.pop(0))
    if r: STREAM_G.append(r.pop(0))

gma_cycle = sorted(STREAM_G, key=lambda c: {'high': 0, 'medium': 1, 'low': 2}[CH[c]['pr']])
learn_days = [P1_START + dt.timedelta(n) for n in range((P1_END - P1_START).days + 1)]
learn_days = [d for d in learn_days if d.weekday() < 5 and d not in OFF and d not in LIGHT]
NL = len(learn_days)
CAP = {'A': 2.75, 'B': 1.0, 'G': 1.0}
BUFFER_DAYS = 3  # keep last few learning days as catch-up buffers

def _pack(stream, cap, ndays, scale):
    days = [[] for _ in range(ndays)]
    di, room = 0, cap
    overflow = False
    for cid in stream:
        h = max(0.5, CH[cid]['h'] * scale)
        segs = []
        while h > 1e-6 and di < ndays:
            if segs == [] and ((room < 0.4 and room < cap) or len(days[di]) >= 3):
                di += 1; room = cap; continue
            take = min(h, room)
            segs.append(di); h -= take; room -= take
            if room <= 0.35: di += 1; room = cap
        if h > 1e-6:
            overflow = True; segs.append(ndays - 1)
        segs = sorted(set(segs))
        for i, d in enumerate(segs):
            days[d].append((cid, i + 1, len(segs)))
    return days, overflow

def pack(stream, cap, ndays):
    tot = sum(CH[c]['h'] for c in stream)
    avail = cap * ndays
    scale = min(1.0, avail / tot) if tot else 1
    while True:
        days, overflow = _pack(stream, cap, ndays, scale)
        if not overflow or scale < 0.3: break
        scale = round(scale * 0.98, 4)   # shrink until nothing spills onto the last day
    return days, scale, tot, avail

nA = NL - BUFFER_DAYS
A_days, sA, tA, aA = pack(STREAM_A, CAP['A'], nA)
B_days, sB, tB, aB = pack(STREAM_B, CAP['B'], nA)
G_days, sG, tG, aG = pack(STREAM_G, CAP['G'], nA)
print('Stream A hours %.1f / cap %.1f scale %.2f | B %.1f/%.1f scale %.2f | G %.1f/%.1f scale %.2f | learning days %d' % (tA, aA, sA, tB, aB, sB, tG, aG, sG, NL))

def label_for(items):
    if not items: return ''
    out = []
    for cid, p, n in items:
        out.append(CH[cid]['t'] + (' (part %d/%d)' % (p, n) if n > 1 else ''))
    return ' + '.join(out)

days = []
first_learn = {}  # cid -> first date
finished_on = {}  # date -> chapters whose last part was learnt that day

def blk(bid, s, e, k, t, ch=None, **kw):
    b = {'id': bid, 's': s, 'e': e, 'k': k, 't': t}
    if ch: b['ch'] = ch
    b.update({x: y for x, y in kw.items() if y is not None})
    return b

def mins(s, e):
    h1, m1 = map(int, s.split(':')); h2, m2 = map(int, e.split(':')); return (h2 * 60 + m2) - (h1 * 60 + m1)

learn_idx = {d: i for i, d in enumerate(learn_days)}
learned_on = {}  # date -> list of cids learned (A+B first parts)
cur = D0
day_list = []
d = D0
while d <= DEND:
    day_list.append(d); d += dt.timedelta(1)

def subj_short(cid): return subjects[CH[cid]['subject']]['short']

week_chapters = {}  # week -> list of cids learned that week
gma_week = {}
plan = []
prev_learn_chs = []
sunday_toggle = {}

def is_rest_sunday(d):
    # every 2nd Sunday is a full rest day (from 6 Dec), plus mock phase alternation
    if d.weekday() != 6 or d == D0: return False
    return ((d - dt.date(2026, 11, 29)).days // 7) % 2 == 1

# Phase 2: subject-wise revision schedule (weekdays)
p2_days = [P2_START + dt.timedelta(n) for n in range((P2_END - P2_START).days + 1)]
p2_week = [d for d in p2_days if d.weekday() < 5 and d not in OFF]
REV_ORDER = ['polity', 'history', 'culture', 'geography', 'economy', 'science', 'environment', 'gujarat', 'ca']
rev_chs = [c for sid in REV_ORDER for c in order_subject(sid)]
def split_even(items, ds):
    q, r = divmod(len(items), len(ds)); out, i = {}, 0
    for k, d in enumerate(ds):
        m = q + (1 if k < r else 0); out[d] = items[i:i + m]; i += m
    return out
P2_ALLOC = split_even(rev_chs, p2_week)
# Phase 3: revision round 2 on Tue/Wed/Fri
p3_days = [P3_START + dt.timedelta(n) for n in range((P3_END - P3_START).days + 1)]
p3_rev = [d for d in p3_days if d.weekday() in (1, 2, 4) and d not in OFF]
P3_ALLOC = split_even(rev_chs, p3_rev)
PYQ_PAPERS = ['GPSC Prelims 2026 (7 Jun 2026) - the paper you attempted', 'GPSC Prelims 2025 (20 Apr 2025)', 'GPSC 2024 GS-1 (old pattern) - first 100 Qs', 'GPSC 2024 GS-2 (old pattern) - first 100 Qs', 'GPSC 2023 GS-1 (old pattern) - first 100 Qs']
pyq_i = 0
gi = 0

for d in day_list:
    w = week_no(d)
    ph = 0 if d == D0 else (1 if d <= P1_END else (2 if d <= P2_END else (3 if d <= P3_END else 4)))
    note = NOTES.get(d, '')
    blocks = []; typ = 'learn'; label = ''; short = ''; tag = ''
    ca = blk('ca', '21:00', '21:30', 'ca', 'Current affairs: PIB + newspaper, note 5 facts')
    if d == D0:
        typ, tag, label, short = 'setup', 'Setup day', 'Setup day: get ready for tomorrow', 'Setup'
        blocks = [
            blk('s1', '08:30', '09:30', 'setup', 'Explore this website, add your free Gemini key, add it to your home screen', action='onboard', actionLabel='Open setup guide'),
            blk('s2', '09:30', '11:30', 'setup', 'Download the official GPSC syllabus and the NCERT books you need (Polity Class 11, History 6-12, Geography 11-12)', link={'n': 'GPSC official website', 'u': 'https://gpsc.gujarat.gov.in/'}),
            blk('s3', '17:00', '18:30', 'pyq', 'Baseline: attempt 50 questions from the GPSC 2025 or 2026 prelims paper (timed, 45 min)', n=50),
            blk('s4', '18:30', '19:30', 'review', 'Check answers with the official answer key; note which subjects felt hardest'),
            blk('s5', '21:00', '21:30', 'setup', 'Look at tomorrow\'s plan and keep the books ready', action='openHelp', actionLabel='How this works'),
        ]
    elif ph == 4:
        typ, tag, short = 'light', 'Final days', 'Light'
        label = 'Final days: light revision only — no new topic, no mock'
        blocks = [blk('f1', '09:00', '11:00', 'revise', 'Revise your one-page notes and the mistake bank (2 hours max)'),
                  blk('f2', '17:00', '18:00', 'review', 'Gujarat fact sheet + GMA formula sheet + last month\'s current affairs'),
                  blk('f3', '21:00', '21:30', 'ca', 'Very light current affairs, then early sleep')]
    elif d in OFF:
        typ, tag, short = 'rest', 'Festival holiday', 'Holiday'
        label = 'Holiday: ' + OFF[d]
        blocks = [blk('r1', '', '', 'rest', 'Enjoy the festival with family — no study today', note='Optional: 15 minutes of current affairs at night.')]
    elif d.weekday() == 6 and is_rest_sunday(d):
        typ, tag, short = 'rest', 'Rest day', 'Rest'
        label = 'Rest day — recharge'
        blocks = [blk('r1', '', '', 'rest', 'Full rest: sleep well, walk, meet family/friends', note='Rest is part of the plan. Optional: 15 minutes of current affairs.')]
    elif ph == 1 and d in LIGHT:
        typ, tag, short = 'light', 'Light day', 'Light'
        label = LIGHT[d] + ' — light day: catch up and revise'
        wk = week_chapters.get(w, [])
        blocks = [blk('l1', '09:00', '11:00', 'catchup', 'Catch-up: finish any unfinished chapter from this week'),
                  blk('l2', '11:00', '11:30', 'revise', 'Revise this week\'s notes', ch=wk[-6:] or None),
                  blk('l3', '18:00', '19:00', 'gma', 'Reasoning/maths practice (any weak topic)', ch=STREAM_G[:1]),
                  ca]
    elif ph == 1 and d.weekday() < 5:
        i = learn_idx[d]
        if i >= nA:
            typ, tag, short = 'learn', 'Buffer day', 'Buffer'
            label = 'Buffer day: finish everything pending before revision starts'
            blocks = [blk('k1', '08:30', '11:30', 'catchup', 'Finish all unfinished chapters (see the list on Today)'),
                      blk('k2', '17:00', '18:30', 'revise', 'Revise the notes of your weakest subject'),
                      blk('k3', '18:30', '19:30', 'gma', 'Reasoning/maths: redo your weakest GMA topic', ch=STREAM_G[-1:]),
                      ca, blk('rv', '21:30', '22:00', 'revise', 'Mistake bank practice')]
        else:
            a, b, g = A_days[i], B_days[i], G_days[i]
            aids = [x[0] for x in a]; bids = [x[0] for x in b]; gids = [x[0] for x in g]
            for cid in aids + bids:
                first_learn.setdefault(cid, d)
            for x in a + b:
                if x[1] == x[2]: finished_on.setdefault(d, []).append(x[0])
            learned_on[d] = [c for c in aids + bids]
            week_chapters.setdefault(w, [])
            for c in aids + bids:
                if c not in week_chapters[w]: week_chapters[w].append(c)
            gma_week.setdefault(w, [])
            for c in gids:
                if c not in gma_week[w]: gma_week[w].append(c)
            # spaced revision: chapters first learnt 1, 3, 7, 21 days ago
            due = []
            for back in (1, 3, 7, 21):
                for c in learned_on.get(d - dt.timedelta(back), []):
                    if c not in due and c not in aids + bids: due.append(c)
            subjA = subjects[CH[aids[0]]['subject']]['name'] if aids else ''
            subjB = subjects[CH[bids[0]]['subject']]['name'] if bids else ''
            label = (subjA.split(' (')[0] + ' + ' + subjB.split(' (')[0]) if aids and bids else (subjA or subjB or 'Study day')
            short = ' '.join(dict.fromkeys([subj_short(c) for c in aids[:1] + bids[:1]]))
            tag = 'Learning day'
            last_g = [x for x in g if x[1] == x[2]]
            blocks = [blk('b1', '08:30', '08:45', 'recall', 'Recall yesterday without the book: ' + (', '.join(CH[c]['t'] for c in prev_learn_chs[:3]) if prev_learn_chs else 'write what you remember from the setup day'), ch=prev_learn_chs[:3] or None)]
            if not aids:
                blocks += [blk('b2', '08:45', '11:30', 'revise', 'Morning: revise older chapters + finish anything pending', ch=due[:6] or None)]
            if aids:
                blocks += [blk('b2', '08:45', '10:45', 'read', 'Read: ' + label_for(a), ch=aids),
                           blk('b3', '10:45', '11:15', 'video', 'Watch one video: ' + CH[aids[0]]['t'], ch=aids[:1]),
                           blk('b4', '11:15', '11:30', 'notes', 'One-page notes: key facts, dates, lists', ch=aids)]
            if bids:
                blocks.append(blk('b5', '17:00', '18:00', 'read', 'Read + watch: ' + label_for(b), ch=bids))
            else:
                blocks.append(blk('b5', '17:00', '18:00', 'catchup', 'Catch-up / extra revision of your weakest chapter'))
            blocks.append(blk('b6', '18:00', '18:30', 'quiz', 'AI quiz on today\'s chapters', ch=(aids + bids)[:4]))
            if gids:
                blocks.append(blk('b7', '18:30', '19:30', 'gma', 'Maths/Reasoning: ' + label_for(g), ch=gids[:2], last=[x[0] for x in last_g] or None))
            else:
                gc = gma_cycle[gi % len(gma_cycle)]; gi += 1
                blocks.append(blk('b7', '18:30', '19:30', 'gma', 'Maths/Reasoning practice (timed, PYQ style): ' + CH[gc]['t'], ch=[gc]))
            blocks.append(ca)
            blocks.append(blk('b9', '21:30', '22:00', 'revise', 'Spaced revision (chapters from 1, 3, 7 and 21 days ago)', ch=due[:5] or None))
            prev_learn_chs = aids + bids
    elif ph == 1 and d.weekday() == 5:
        wk = [c for k in range(1, 8) for c in finished_on.get(d - dt.timedelta(k), [])]
        monthly = (w % 4 == 0)
        typ, tag, short = 'test', 'Monthly test' if monthly else 'Weekly test', 'Test'
        if monthly:
            mchs = [c for k in range(1, 29) for c in finished_on.get(d - dt.timedelta(k), [])]
            label = 'Monthly test (100 Qs) + review'
            blocks = [blk('t1', '08:30', '10:30', 'test', 'Monthly test: 100 questions on the last 4 weeks', ch=mchs, n=100),
                      blk('t2', '10:30', '11:30', 'review', 'Analyse mistakes; tag them Concept / Silly / Guess / Forgot')]
        else:
            label = 'Weekly test (50 Qs) + catch-up'
            blocks = [blk('t1', '08:30', '09:30', 'test', 'Weekly test: 50 questions on this week\'s chapters', ch=wk, n=50),
                      blk('t2', '09:30', '11:30', 'review', 'Analyse mistakes, re-read your 2 weakest chapters')]
        blocks += [blk('t3', '17:00', '18:15', 'catchup', 'Catch-up: finish any unfinished task of this week'),
                   blk('t4', '18:15', '19:30', 'gma', 'Reasoning/maths mixed practice: this week\'s topics', ch=gma_week.get(w, [])[:3] or STREAM_G[:1]),
                   blk('t5', '21:00', '22:00', 'ca', 'Current affairs: weekly round-up (make one page)')]
    elif d.weekday() == 6:  # light Sunday (non-rest)
        typ, tag, short = 'light', 'Light Sunday', 'Revise'
        wk = week_chapters.get(w, []) if ph == 1 else []
        label = 'Light Sunday: weekly revision'
        blocks = [blk('u1', '09:00', '10:30', 'revise', 'Revise all notes of this week' if wk else 'Revise your one-page notes of this week', ch=wk[:8] or None),
                  blk('u2', '10:30', '11:30', 'review', 'Mistake bank practice + weekly review'),
                  blk('u3', '17:00', '18:00', 'pyq', 'PYQ practice: 50 questions from a past GPSC paper (topics you have finished)', n=50),
                  blk('u4', '21:00', '21:30', 'ca', 'Current affairs round-up + look at next week\'s plan')]
        if d.day >= 24 or (d + dt.timedelta(7)).month != d.month:
            blocks.insert(3, blk('u5', '18:00', '18:30', 'ca', 'Monthly current-affairs compilation + 20-question CA quiz'))
    elif ph == 2:
        if d.weekday() < 5:
            chs = P2_ALLOC.get(d, [])
            subjn = ', '.join(dict.fromkeys(subjects[CH[c]['subject']]['name'].split(' (')[0] for c in chs)) if chs else 'Mixed'
            typ, tag, short = 'learn', 'Revision 1', 'R1 ' + '+'.join(dict.fromkeys(subj_short(c) for c in chs))
            label = 'Revision 1: ' + subjn
            gc = gma_cycle[gi % len(gma_cycle)]; gi += 1
            blocks = [blk('p1', '08:30', '11:30', 'revise', 'Revise from your notes + NCERT (fast): ' + str(len(chs)) + ' chapters', ch=chs),
                      blk('p2', '17:00', '18:00', 'test', 'Topic test: 40 questions on today\'s chapters', ch=chs, n=40),
                      blk('p3', '18:00', '18:30', 'review', 'Fix mistakes: write the correct fact in your notes'),
                      blk('p4', '18:30', '19:30', 'gma', 'Timed GMA practice: ' + CH[gc]['t'], ch=[gc]),
                      ca, blk('rv', '21:30', '22:00', 'revise', 'Mistake bank practice (no AI needed)')]
        elif d.weekday() == 5:
            paper = PYQ_PAPERS[pyq_i % len(PYQ_PAPERS)]; pyq_i += 1
            typ, tag, short = 'pyq', 'Full PYQ paper', 'PYQ'
            label = 'Full previous-year paper: ' + paper.split(' - ')[0]
            blocks = [blk('q1', '08:30', '11:30', 'pyq', 'Attempt ' + paper + ' — timed, 3 hours, on paper (use option E for skipped)', n=200 if '100' not in paper else 100),
                      blk('q2', '17:00', '18:30', 'review', 'Check with the official answer key; log your score; list 10 weak facts'),
                      blk('q3', '18:30', '19:30', 'gma', 'Redo every wrong reasoning/maths question from the paper', ch=gma_cycle[:1]),
                      blk('q4', '21:00', '22:00', 'ca', 'Current affairs + revise the 10 weak facts')]
    elif ph == 3:
        wd = d.weekday()
        if wd in (0, 3):
            typ, tag, short = 'mock', 'Full mock', 'Mock'
            label = 'Full mock test (200 Qs, GPSC pattern)'
            blocks = [blk('m1', '08:30', '11:30', 'mock', 'Full mock: 200 questions, 3 hours (AI mock or a free test series)', n=200, paper='gs'),
                      blk('m2', '17:00', '18:30', 'review', 'Mock analysis: tag every mistake; check guess accuracy; fix the top 10 concepts'),
                      blk('m3', '18:30', '19:30', 'gma', 'Redo all wrong reasoning/maths questions', ch=[gma_cycle[gi % len(gma_cycle)]]),
                      ca, blk('rv', '21:30', '22:00', 'revise', 'Mistake bank practice')]
            gi += 1
        elif wd == 5:
            paper = PYQ_PAPERS[pyq_i % len(PYQ_PAPERS)]; pyq_i += 1
            typ, tag, short = 'pyq', 'PYQ paper', 'PYQ'
            label = 'Previous-year paper (2nd attempt) + analysis'
            blocks = [blk('q1', '08:30', '11:30', 'pyq', 'Re-attempt ' + paper + ' — timed; aim to beat your Phase 2 score', n=200 if '100' not in paper else 100),
                      blk('q2', '17:00', '18:30', 'review', 'Analyse: subject-wise score; list repeated mistakes'),
                      blk('q3', '18:30', '19:30', 'gma', 'GMA speed drill (30 questions in 30 minutes)', ch=[gma_cycle[gi % len(gma_cycle)]]),
                      blk('q4', '21:00', '22:00', 'ca', 'Current affairs revision (last 12 months)')]
            gi += 1
        else:
            chs = P3_ALLOC.get(d, [])
            typ, tag, short = 'learn', 'Revision 2', 'R2 ' + '+'.join(dict.fromkeys(subj_short(c) for c in chs))
            label = 'Revision 2 + sectional test: ' + ', '.join(dict.fromkeys(subjects[CH[c]['subject']]['name'].split(' (')[0] for c in chs))
            blocks = [blk('v1', '08:30', '11:00', 'revise', 'Fast revision (one-page notes): ' + str(len(chs)) + ' chapters', ch=chs),
                      blk('v2', '11:00', '11:30', 'review', 'Weak areas from the last mock (see Progress → Weak areas)'),
                      blk('v3', '17:00', '18:00', 'test', 'Sectional test: 50 questions', ch=chs, n=50),
                      blk('v4', '18:00', '18:30', 'review', 'Fix mistakes'),
                      blk('v5', '18:30', '19:30', 'gma', 'GMA practice: ' + CH[gma_cycle[gi % len(gma_cycle)]]['t'], ch=[gma_cycle[gi % len(gma_cycle)]]),
                      ca, blk('rv', '21:30', '22:00', 'revise', 'Mistake bank practice')]
            gi += 1
    else:
        raise SystemExit('unhandled day ' + iso(d))
    hours = round(sum(mins(b['s'], b['e']) for b in blocks if b.get('s') and b.get('e')) / 60, 2)
    dd = {'d': iso(d), 'w': w, 'ph': ph, 'type': typ, 'tag': tag, 'label': label, 'short': short, 'hours': hours, 'blocks': blocks}
    if note: dd['note'] = note
    plan.append(dd)

# ---------------- self-checks ----------------
errs = []
dates = [x['d'] for x in plan]
if dates[0] != '2026-11-22' or dates[-1] != '2027-06-01' or len(dates) != (DEND - D0).days + 1 or len(set(dates)) != len(dates): errs.append('calendar continuity')
for x in plan:
    if x['hours'] > 6.5 + 1e-9: errs.append('too many hours %s %.2f' % (x['d'], x['hours']))
    ids = [b['id'] for b in x['blocks']]
    if len(ids) != len(set(ids)): errs.append('dup block ids ' + x['d'])
    for b in x['blocks']:
        for c in b.get('ch', []) or []:
            if c not in CH: errs.append('bad ch %s %s' % (x['d'], c))
learned = set()
for x in plan:
    for b in x['blocks']:
        if b['k'] in ('read', 'gma') and x['ph'] == 1 and b['id'] in ('b2', 'b5', 'b7'):
            learned.update(b.get('ch', []))
missing = [c for c in STREAM_A + STREAM_B + STREAM_G if c not in learned]
if missing: errs.append('chapters never scheduled in phase 1: %s' % missing[:10])
rev2 = set(c for x in plan if x['ph'] == 2 for b in x['blocks'] if b['k'] == 'revise' for c in b.get('ch', []))
missing2 = [c for c in rev_chs if c not in rev2]
if missing2: errs.append('not revised in phase 2: %s' % missing2[:10])
maxh = max(x['hours'] for x in plan)
rest = [x['d'] for x in plan if x['type'] == 'rest']
print('days', len(plan), 'max hours', maxh, 'rest days', len(rest), 'chapters', len(CH), 'A/B/G', len(STREAM_A), len(STREAM_B), len(STREAM_G))
if errs:
    print('ERRORS:'); [print(' -', e) for e in errs]; sys.exit(1)

# ---------------- exam + misc data ----------------
pat = A1['pattern']
exam = {
    'neg': 0.3,
    'prompt_context': 'Exam facts: GPSC Class 1-2 Preliminary (Gujarat Civil Services) - ONE General Studies paper, 200 MCQs, 200 marks, 3 hours, +1 for correct and -0.3 for wrong; bilingual (Gujarati/English); the 2025 common syllabus has 7 units (History & Heritage of India and Gujarat; Polity, Social Justice & IR; Logical & Analytical Reasoning; Economy of India & Gujarat; Geography of World, India & Gujarat; Science & Technology incl. environment; Current Events). GPSC asks many Gujarat-specific questions.',
    'papers': [{'id': 'gs', 'name': 'General Studies — full paper (single 200-Q paper)', 'subjects': ['history', 'culture', 'polity', 'gma', 'economy', 'geography', 'science', 'environment', 'gujarat', 'ca']}],
    'summary': [
        ['Paper', '1 General Studies paper (since 2025)'],
        ['Questions / marks', '200 MCQs · 200 marks'],
        ['Time', '3 hours'],
        ['Negative marking', '−0.3 per wrong answer'],
        ['Not sure?', 'Shade option E (Not attempted) — a blank is penalised'],
        ['Medium', 'Gujarati + English (bilingual paper)'],
        ['Prelims marks', 'Screening only (not in final merit)'],
        ['Recent cut-off (General)', '2026: 95.98/200 · 2025: 89.51/200'],
        ['Your target', '110–120 net in mocks'],
        ['2027 notification', 'Not out yet (expected Feb–May 2027) — plan makes you exam-ready by mid-April'],
    ],
}
pyq = [
    {'n': 'GPSC answer keys (official) — search by advt no. 05/2026-27, 240/2024-25', 'u': 'https://gpsc.gujarat.gov.in/StageDocument?name=answerkey', 'w': 'official'},
    {'n': 'GPSC 2025 prelim final answer key (Advt 240/2024-25)', 'u': 'https://gpsc.gujarat.gov.in/Documents/AdvertismentDocument/FAK-240-202425.pdf', 'w': 'official PDF'},
    {'n': 'Past GPSC question papers (2018–2025) — RIJADEJA index', 'u': 'https://www.rijadeja.com/question-papers/gpsc', 'w': 'unofficial, free'},
    {'n': 'GPSC official website', 'u': 'https://gpsc.gujarat.gov.in/', 'w': 'notifications & syllabus'},
    {'n': 'OJAS Gujarat (notifications)', 'u': 'https://ojas.gujarat.gov.in/', 'w': 'official'},
]
ca = []
for c in A3.get('current_affairs_sources', []):
    u = c.get('url', '')
    m = re.search(r'https?://[^\s)]+', u)
    if m: ca.append({'n': c['name'], 'u': m.group(0).rstrip('.,'), 'w': c.get('why', '')[:110]})
order = ['PIB', 'Gujarat Information', 'Indian Express', 'Drishti', 'Vision', 'PRS', 'Insights', 'GKToday', 'Gujarat Government']
ca.sort(key=lambda x: next((i for i, k in enumerate(order) if k.lower() in x['n'].lower()), 99))
if not general:
    general = [{'n': 'NCERT textbooks (free PDFs)', 'u': 'https://ncert.nic.in/textbook.php', 'w': 'Classes 6-12', 'tag': 'NCERT'}]
if not any('ncert' in g['u'] for g in general):
    general.insert(0, {'n': 'NCERT textbooks (free PDFs)', 'u': 'https://ncert.nic.in/textbook.php', 'w': 'Classes 6-12', 'tag': 'NCERT'})

models = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-2.5-flash']
phases = {
    '0': {'name': 'Setup', 'desc': 'Get the website, books and AI key ready; baseline test.'},
    '1': {'name': 'Learn every chapter', 'desc': '23 Nov – 14 Mar · 2 subjects a day + daily maths/reasoning + nightly current affairs; weekly tests on Saturday.'},
    '2': {'name': 'Revision 1 + previous papers', 'desc': '15 Mar – 11 Apr · revise every chapter with topic tests; one full past GPSC paper every Saturday.'},
    '3': {'name': 'Mocks + Revision 2', 'desc': '12 Apr – 30 May · 2 full mocks + 1 past paper a week, fast revision of all chapters. Exam-ready from mid-April.'},
    '4': {'name': 'Final days', 'desc': '31 May – 1 Jun · light revision, rest, no new topic.'},
}
timetable = [
    ['08:30 – 11:30', 'Morning: main chapter — read NCERT/source (2 h), one video (30 min), one-page notes'],
    ['11:30 – 17:00', 'Break: lunch + nap (no study)'],
    ['17:00 – 18:00', 'Evening: second subject — read + watch'],
    ['18:00 – 18:30', 'AI quiz on today\'s chapters (scores saved)'],
    ['18:30 – 19:30', 'Maths & reasoning practice (every day)'],
    ['21:00 – 22:00', 'Night: current affairs (30 min) + spaced revision (30 min)'],
    ['Total', '6.5 hours on learning days; less on Sundays, holidays and rest days'],
    ['Saturday', 'Weekly test (every 4th week: 100-Q monthly test) + catch-up'],
    ['Sunday', 'Alternate: light revision Sunday (~4 h) / full rest day'],
]
about = [
    'This plan covers the full GPSC Class 1-2 Prelims syllabus (2025 common GS syllabus, 7 units) using only free sources: NCERT, Gujarat state board (GSSTB) books, official government websites and free YouTube channels.',
    'Phase 1 teaches every chapter by 14 March; Phase 2 revises everything with topic tests and full previous-year papers; Phase 3 is mock tests and a second revision, so you are exam-ready from mid-April even if the exam comes early.',
    'Maths & reasoning gets 1 hour every day because it is about 25 marks and is the weaker area. Biology-heavy science chapters are given less time because of the PCB background.',
    'Rest: every second Sunday is a full rest day, plus Uttarayan (14–15 Jan) and Dhuleti off. Never more than 6.5 hours of study in a day.',
    'Missed something? Don\'t shift the whole plan — unfinished tasks appear on Today and you finish them in the Saturday catch-up slot.',
    'Exam facts were checked against GPSC result notices (−0.3 negative marking, single 200-Q paper since 2025). Always confirm with the 2027 notification when it comes out.',
]
help_ = [
    {'h': 'Every day', 'p': ['Open Today. Do the blocks from top to bottom at the times shown.', 'Tap the ✓ box on the right when a task is done. Tapped by mistake? Tap again, or use Undo.', 'Read → tap the NCERT/FREE link. Watch → tap the YOUTUBE search link and pick one 20-40 min video.', 'At 6 pm tap "Take quiz here". The AI makes questions on today\'s chapters; your score is saved automatically.']},
    {'h': 'Flexible days', 'p': ['Tap any task to open or close it. The task marked "Next up" opens by itself.', 'Can\'t do a task today? Open it → "⇄ Move to another day" (next day, Saturday catch-up, or any date).', 'Need a buffer day? Tap "⇄ Move tasks / buffer day" at the top: all unfinished tasks move to the day you choose.', 'Finished early? On Today, open "⏩ Finished early? Do tomorrow\'s work now" and tap "Do today".', '"✨ Optional extras" has a bonus test, mistake practice and your own tasks. They never count against you.']},
    {'h': 'If the AI does not work', 'p': ['Tap "Copy for Claude" → open claude.ai → paste → send.', 'Copy Claude\'s whole answer, come back and paste it in the box → "Add this reply". The quiz opens here and the score is saved.', 'No internet at all? Tests → "My mistakes" works offline.']},
    {'h': 'PDF tests', 'p': ['Any quiz button has a PDF option. The PDF has the questions, an answer sheet and the answer key at the end.', 'After solving on paper, save your marks in Tests → New test → "Log a paper score".']},
    {'h': 'Track your progress', 'p': ['Progress shows your streak, score trend, subject accuracy and weak areas.', 'Mistakes are collected automatically. Practise them on Sundays.', 'Ask AI (bottom-right button) can tell you what to do next or explain anything.']},
    {'h': 'Keep your data safe', 'p': ['Everything is saved on this phone/tablet automatically — even if you close the browser.', 'Add the site to your home screen and always open it from there.', 'Every Sunday: ⋮ menu → Download backup. To move to a new phone: ⋮ → Restore.']},
]
data = {
    'meta': {'version': '2026.11.21', 'start': '2026-11-22', 'end': '2027-06-01'},
    'exam': exam, 'ai': {'models': models, 'jspdf': 'vendor/jspdf.umd.min.js'},
    'phases': phases, 'timetable': timetable, 'about': about, 'help': help_,
    'subjects': [{k: v for k, v in s.items()} for s in SUBJ_LIST],
    'channels': channels, 'general': general, 'ca': ca, 'pyq': pyq, 'days': plan,
}
js = '/* Generated by build_data.py — GPSC Prelims Planner data */\nwindow.GPSC_DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(OUT, 'w').write(js)
print('wrote', OUT, len(js) // 1024, 'KB')
for s in SUBJ_LIST:
    print(' %-12s %3d chapters %6.1f h' % (s['id'], len(s['chapters']), sum(c['h'] for c in s['chapters'])))
