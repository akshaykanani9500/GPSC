# GPSC Prelims Planner 2027

A mobile-first study planner for the **GPSC Class 1-2 Preliminary exam**. It covers 22 Nov 2026 to 1 Jun 2027.

**Open it:** https://akshaykanani9500.github.io/GPSC/ (add it to your phone's home screen)

- Day-by-day plan for 192 days. Never more than 6.5 hours a day, with rest days and festival holidays.
- 191 chapters across 10 subjects. Each chapter lists its free sources: NCERT, GSSTB and official websites, plus a YouTube search.
- One-tap AI quizzes with Gemini, and a "Copy for Claude" fallback. Questions are allocated by weightage.
- In-app tests marked the GPSC way (+1 correct, −0.3 wrong). Also PDF tests, a mistake bank, weak-area analysis and a weekly review.
- Flexible days: move any task to another day, turn any day into a buffer day, pull tomorrow's work into today, and optional extras that never count against you.
- Answer positions are rebalanced in the app, so AI-made quizzes can't have "always B" or longest-option-wins patterns.
- Everything is saved on the device in IndexedDB and localStorage, with daily snapshots, backup and restore, and undo.

## Files
- `index.html`, `app.js`: the app (vanilla JS, no build step)
- `data.js`: generated plan and syllabus (`python3 tools/build_data.py`)
- `research/`: source research the plan is built from
- `sw.js`, `manifest.webmanifest`: offline support and home-screen install
