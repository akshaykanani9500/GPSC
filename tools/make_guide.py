#!/usr/bin/env python3
"""2-page beginner guide: How to use the GPSC Prelims Planner on a phone/tablet."""
import sys
from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, KeepTogether
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.units import mm

URL = sys.argv[1] if len(sys.argv) > 1 else 'https://raj11kanani.github.io/gpsc-planner/'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/home/claude/outputs/GPSC_Planner_How_to_use.pdf'
SHOTS = sys.argv[3:]  # optional screenshot paths

PRI = colors.HexColor('#4338ca'); INK = colors.HexColor('#1b1f3b'); MUTED = colors.HexColor('#5d6385'); SOFT = colors.HexColor('#eef0fb')
ss = getSampleStyleSheet()
H1 = ParagraphStyle('h1', parent=ss['Title'], fontName='Helvetica-Bold', fontSize=19, leading=23, textColor=INK, alignment=0, spaceAfter=2)
SUB = ParagraphStyle('sub', parent=ss['Normal'], fontName='Helvetica', fontSize=10, leading=13, textColor=MUTED, spaceAfter=6)
H2 = ParagraphStyle('h2', parent=ss['Heading2'], fontName='Helvetica-Bold', fontSize=12.5, leading=15, textColor=PRI, spaceBefore=7, spaceAfter=3)
B = ParagraphStyle('b', parent=ss['Normal'], fontName='Helvetica', fontSize=10.5, leading=13.6, textColor=INK)
SM = ParagraphStyle('sm', parent=B, fontSize=9.5, leading=12.2)
CELL = ParagraphStyle('cell', parent=B, fontSize=10, leading=12.6)

def steps(rows, w1=9 * mm):
    data = [[Paragraph('<b>%s</b>' % n, ParagraphStyle('n', parent=B, textColor=colors.white, alignment=1)), Paragraph(t, CELL)] for n, t in rows]
    t = Table(data, colWidths=[w1, None])
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (0, -1), PRI), ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('LEFTPADDING', (1, 0), (1, -1), 7),
                           ('TOPPADDING', (0, 0), (-1, -1), 4), ('BOTTOMPADDING', (0, 0), (-1, -1), 4), ('LINEBELOW', (0, 0), (-1, -2), 2, colors.white),
                           ('BACKGROUND', (1, 0), (1, -1), SOFT)]))
    return t

def box(title, items, bg='#eef0fb', fg='#1b1f3b'):
    inner = [Paragraph('<b>%s</b>' % title, ParagraphStyle('bt', parent=B, textColor=colors.HexColor(fg)))] + [Paragraph('• ' + i, SM) for i in items]
    t = Table([[inner]], colWidths=[None])
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), colors.HexColor(bg)), ('LEFTPADDING', (0, 0), (-1, -1), 8), ('RIGHTPADDING', (0, 0), (-1, -1), 8), ('TOPPADDING', (0, 0), (-1, -1), 6), ('BOTTOMPADDING', (0, 0), (-1, -1), 7)]))
    return t

story = []
story.append(Paragraph('GPSC Prelims Planner: how to use it on your phone', H1))
story.append(Paragraph('Your daily study plan from 22 Nov 2026 to 1 Jun 2027, with AI quizzes and score tracking. Everything is saved on your phone automatically.', SUB))
link = Table([[Paragraph('<b>Open this link:</b> <font color="#4338ca"><u>%s</u></font>' % URL, B)]], colWidths=[None])
link.setStyle(TableStyle([('BOX', (0, 0), (-1, -1), 1.2, PRI), ('LEFTPADDING', (0, 0), (-1, -1), 8), ('TOPPADDING', (0, 0), (-1, -1), 6), ('BOTTOMPADDING', (0, 0), (-1, -1), 6)]))
story.append(link)
story.append(Paragraph('Do this once (10 minutes)', H2))
story.append(steps([
    ('1', '<b>Open the link</b> in <b>Chrome</b> (Android) or <b>Safari</b> (iPhone/iPad).'),
    ('2', '<b>Add it to your home screen.</b> Android: Chrome <b>three-dot menu</b> → <b>Add to Home screen / Install app</b>. iPhone: <b>Share</b> button → <b>Add to Home Screen</b>. From now on, <b>always open it from this icon</b>. This keeps your data safe.'),
    ('3', '<b>Get a free AI key.</b> Open <b>aistudio.google.com/apikey</b>, sign in with Google, tap <b>Create API key</b>, then copy the key (it starts with <b>AIza</b>).'),
    ('4', 'In the planner, tap <b>Add AI key</b> (top-right) → paste → <b>Test &amp; auto-pick model</b> → <b>Save</b>. The dot turns green: <b>AI on</b>.'),
    ('5', 'Tap <b>Got it, let\'s start</b>. You are ready.'),
]))
story.append(Paragraph('Every day', H2))
story.append(steps([
    ('1', 'Open <b>Today</b>. Each task shows a time and what to do. <b>Tap a task</b> to open it and see where to study it. The <b>Next up</b> task opens by itself.'),
    ('2', '<b>READ:</b> tap the <b>NCERT</b> / <b>FREE</b> link to open the book or website. <b>WATCH:</b> tap the <b>YOUTUBE</b> link and pick <b>one</b> 20-40 minute video.'),
    ('3', 'When you finish a task, tap the <b>box on the right</b>. It turns green and the next task opens. Tapped by mistake? Tap it again, or tap <b>Undo</b>.'),
    ('4', 'At <b>6:00 pm</b>, tap <b>Take quiz here</b> on the AI quiz block. Answer, tap <b>Submit</b>, and read the explanations. Your score is saved by itself.'),
    ('5', 'Use <b>My notes</b> to write your one-page notes. Stuck on something? Tap <b>Ask AI</b> (bottom-right) and ask in simple words.'),
]))
story.append(Spacer(1, 4))
story.append(Table([[box('Daily timetable (6.5 h max)', ['08:30-11:30  Main chapter: read, watch, notes', '17:00-18:00  Second subject', '18:00-18:30  AI quiz', '18:30-19:30  Maths &amp; reasoning', '21:00-22:00  Current affairs + revision']),
                     box('Week rhythm', ['Mon-Fri: new chapters', 'Saturday: weekly test + catch-up', 'Sunday: light revision OR full rest (alternate)', 'Holidays: Uttarayan 14-15 Jan, Dhuleti 22 Mar'], '#ecfdf5', '#0b6b3c')]],
                   colWidths=['50%', '50%'], style=[('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0), ('RIGHTPADDING', (0, 0), (0, 0), 4), ('RIGHTPADDING', (1, 0), (1, 0), 0)]))

if SHOTS:
    imgs = []
    for p in SHOTS[:3]:
        im = Image(p); r = im.imageHeight / im.imageWidth; w = 28 * mm; im.drawWidth = w; im.drawHeight = w * r
        imgs.append(im)
    caps = ['1. Today: tap a task, tick when done', '2. One-tap AI quiz', '3. Add your AI key'][:len(imgs)]
    CAP = ParagraphStyle('cap', parent=SM, alignment=1, textColor=MUTED, fontSize=8.5)
    story.append(Spacer(1, 4))
    story.append(Table([imgs, [Paragraph(c, CAP) for c in caps]], colWidths=[60 * mm] * len(imgs), style=[('ALIGN', (0, 0), (-1, -1), 'CENTER'), ('TOPPADDING', (0, 1), (-1, 1), 1)]))

# page 2
from reportlab.platypus import PageBreak
story.append(PageBreak())
story.append(Paragraph('If the AI does not work: use Claude (free)', H2))
story.append(steps([
    ('1', 'Tap <b>Copy for Claude</b> on any quiz button. The full question request is copied.'),
    ('2', 'Tap <b>Open Claude</b> (or go to <b>claude.ai</b>). Paste it in the message box and send.'),
    ('3', 'When Claude finishes, tap the <b>Copy</b> button under its answer.'),
    ('4', 'Come back to the planner, paste into the box, and tap <b>Add this reply</b>. The quiz opens and your score is saved.'),
]))
story.append(Paragraph('Tests, PDFs and records', H2))
rows = [
    ['I want to…', 'Do this'],
    ['take a test on any chapter', 'Tests → New → choose subject and chapter → Take test here'],
    ['print / solve on paper', 'Tap PDF on any quiz. The PDF has the questions, an answer sheet and the answer key at the end'],
    ['save marks of a paper test', 'Tests → New → Type: "Log a paper score"'],
    ['practise my old mistakes', 'Tests → "My mistakes" (no internet needed)'],
    ['see where I am weak', 'Progress → Weak areas (fills itself after a few quizzes)'],
    ['open any date of the plan', 'Plan → tap the day on the calendar'],
    ['see all chapters &amp; sources', 'Syllabus → tap a subject → tap a chapter'],
    ['move a task to another day', 'Open the task → Move to another day'],
    ['take a buffer / free day', 'Today → Move tasks / buffer day → choose a day'],
    ['work ahead when I finish early', 'Today → Finished early? → Do today'],
]
t = Table([[Paragraph(c, CELL if i else ParagraphStyle('th', parent=CELL, textColor=colors.white, fontName='Helvetica-Bold')) for c in r] for i, r in enumerate(rows)], colWidths=[52 * mm, None])
t.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, 0), PRI), ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, SOFT]), ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#d9dcef')), ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('TOPPADDING', (0, 0), (-1, -1), 4), ('BOTTOMPADDING', (0, 0), (-1, -1), 4)]))
story.append(t)
story.append(Paragraph('Exam rules to remember', H2))
story.append(box('GPSC Prelims (single General Studies paper)', ['200 questions · 200 marks · 3 hours · +1 correct, <b>−0.3 wrong</b>', 'Not sure? Shade <b>E (Not attempted)</b>. A <b>blank</b> answer is also penalised', 'Answer only if you can rule out 2 options. The quiz result shows if your guesses are earning or losing marks', 'Recent General cut-off: about 90-96 out of 200. Aim for 110-120 in mocks']))
story.append(Spacer(1, 6))
story.append(Table([[box('Do', ['Open it from the home-screen icon', 'Tick blocks as you finish them', 'Download a backup every Sunday (three-dot menu at top-right → Download backup) and send it to yourself on WhatsApp/Drive', 'Check important facts in NCERT. AI can make mistakes'], '#ecfdf5', '#0b6b3c'),
                     box("Don't", ['Don\'t clear the browser\'s "site data"', 'Don\'t share your AI key with anyone', 'Don\'t study more than the plan: rest days are part of it', 'Missed a day? Don\'t panic. Unfinished tasks wait on Today; do them in the Saturday catch-up'], '#fef2f2', '#9b1c1c')]],
                   colWidths=['50%', '50%'], style=[('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0), ('RIGHTPADDING', (0, 0), (0, 0), 4), ('RIGHTPADDING', (1, 0), (1, 0), 0)]))
story.append(Spacer(1, 6))
story.append(Paragraph('<b>New phone?</b> Old phone: three-dot menu → Download backup. New phone: open the link → three-dot menu → Restore → choose the file. Everything comes back.', SM))
def footer(c, d):
    c.saveState(); c.setFont('Helvetica', 8); c.setFillColor(MUTED)
    c.drawString(15 * mm, 9 * mm, 'GPSC Prelims Planner 2027 · %s' % URL); c.drawRightString(195 * mm, 9 * mm, 'Page %d of 2' % d.page); c.restoreState()

doc = SimpleDocTemplate(OUT, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=13 * mm, bottomMargin=15 * mm, title='GPSC Prelims Planner - How to use', author='GPSC Planner')
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print('wrote', OUT)
