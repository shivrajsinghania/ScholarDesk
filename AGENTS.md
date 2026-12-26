# AGENTS.md — Engineering Rules for Digital Tech MCQ

Read this before modifying any file in this repository.

## Architecture (Full-Stack App, Not Static)
- **Frontend (`web/`):** Zero-build HTML, CSS, and native ES modules (`web/app.js`, `web/js/*.js`). There is no Node/TypeScript build step on this machine.
- **Backend (`server.py`, `backend/`, `api/`):** Python 3.11 HTTP server backed by SQLite (`database/exam.db`) locally and deployed via Vercel (`api/index.py`, `vercel.json`). Protects authentication, exam answers, database writes, and Gemini/Groq API keys.

## Non-Negotiable Invariants
1. **Always run both verification commands after any change:**
   ```powershell
   python scripts/check_app.py
   python -m pytest tests/test_app_smoke.py -v
   ```
   Never finish a task if either check fails.
2. **Never crash `DOMContentLoaded` on a missing DOM element:**
   - Guard optional elements with `if ($("id"))` or `$("id")?.`.
   - When removing or renaming any `id` in `web/index.html`, remove/update all references in `web/app.js` and `web/js/*.js` in the same change.
3. **Respect canonical API contracts (`web/js/contracts.js`):**
   - `/api/subjects` returns `{ subjects: string[], counts: Record<string, number>, marks: Record<string, number>, categories: Record<string, string> }`.
   - Always use `getSubjectCount(state, subject)` instead of assuming `s.question_count` on `state.subjects`.
4. **Never strip IDs inside `<svg>` when cloning:**
   - Certificate and ID card artwork rely on `<linearGradient id="...">`, `<radialGradient id="...">`, `<clipPath id="...">`, and `<pattern id="...">`.
   - Always use `clonePreservingSvgIds(node)` from `web/js/contracts.js`.
5. **Single source of truth for `@media print`:**
   - Keep `#print-sandbox.print-mode-cert .cert-print-page` ONLY in `web/styles.css`. Do not duplicate/override it in `web/css/cert-template-*.css`.
6. **Cache busting on frontend changes:**
   - Whenever you edit `web/app.js`, `web/styles.css`, `web/mobile.css`, or any `web/css/*.css` file, bump its `?v=...` query string in `web/index.html` AND increment `CACHE_NAME` in `web/sw.js`.
7. **Never mutate `database/exam.db` from tests:**
   - Tests must always point `DB_PATH` at a temporary directory (`tmp_path`).

## Safe Incremental Modularization Roadmap
Do **not** rewrite `web/app.js` (~4,880 lines), `web/styles.css` (~6,400 lines), or `backend/handler.py` (~2,200 lines) in one pass. Extract one feature at a time, running both checks after every extraction:
1. `web/js/cert-print.js` — Certificate rendering, preview modal, and print sandbox helpers
2. `web/js/exam-runner.js` — Subject selection, availability checks, timer, and submission
3. `web/js/students.js` — Student CRUD, profile modal, ID card tab
4. `backend/routes/` — Split `handler.py` into auth, subjects/questions, students, exams, results/settings modules
