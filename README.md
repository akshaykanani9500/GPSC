# GPSC Prelims Planner

A study planner for the **GPSC Class 1-2 preliminary exam**, made for phone and tablet. One subject at a time.

**Open it:** https://akshaykanani9500.github.io/GPSC/ (Chrome menu, "Add to home screen")

- First a checklist of every subject and chapter: tick what is done, the plan is built from the rest.
- Today: what to study now, with a timer. Watch, read, one-liners, quiz, next chapter.
- Undone work moves on from today. "Auto adjust" fits the plan to the real speed.
- "Official GPSC list" shows all lines of the official syllabus with the chapters that cover them.
- Daily news cards, a week and a month in one lines, a daily quiz.
- Tests from the built-in question bank: chapter, subject, mixed, mistakes, full mock (200 questions, +1 / -0.3).
- Exams written by Gemini, and previous papers: answer sheet, score, and the questions of his own PDF sorted into chapters (kept only on the devices and in the private repo).
- Works offline. Progress is saved on the device. Optional sync through the student's own private GitHub repo.
- Optional AI help with the student's own Gemini key. The key stays on the device.

The first version is on the branch `v1-backup`.

## Files

| File | Work |
| --- | --- |
| `index.html`, `style.css`, `app.js` | frame, look, start |
| `core.js` | saved state, undo, pages, sheets |
| `plan.js` | plan engine and Auto adjust, pure functions |
| `store.js` | state shape, change stamps, merge of two devices |
| `study.js`, `lists.js` | Today, Plan, Syllabus, Chapter, Recall, checklist, official list |
| `tests.js`, `results.js` | quiz player, tests, scoring, analysis |
| `exam.js` | exams by Gemini, previous year questions |
| `news.js` | current affairs |
| `recall.js` | which cards are due |
| `ai.js`, `sync.js`, `assist.js` | Gemini, GitHub sync, their screens, menu |
| `sw.js` | offline use and updates |
| `data.js`, `content/` | study data, made by `tools/build_data.py` |
| `ca/` | news files, made by a daily job |

## Change the study data

    python3 tools/build_data.py <folder with the subject files and syllabus.json>

Without a folder it uses the repo's own `content/`. Run it also after any change of a `.js` or `.css` file: it refreshes the version stamps in `index.html`. It stops if a line of the official syllabus has no chapter.

## Tests

    for t in plan store net recall; do node tools/test_$t.js; done

Fonts: Fira Sans and Bitter, SIL Open Font License (see `fonts/`).
