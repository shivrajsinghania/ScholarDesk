# AGENTS.md — Engineering Rules for Digital Tech MCQ

Read this before modifying any file in this repository.

## Architecture (Full-Stack App, Not Static)
- **Frontend (`web/`):** Zero-build HTML, modular CSS (`web/css/*.css`), and native ES modules (`web/app.js` thin bootstrapper + `web/js/*.js` feature modules). There is no Node/TypeScript build step on this machine.
- **Backend (`server.py`, `backend/`, `api/`):** Python 3.11 HTTP server (`backend/handler.py` thin router dispatching to `backend/routes/*.py`) backed by SQLite (`database/exam.db`) locally and deployed via Vercel (`api/index.py`, `vercel.json`). Protects authentication, exam answers, database writes, and Gemini/Groq API keys.

## Non-Negotiable Invariants
1. **Always run both verification commands after any change:**
   ```powershell
   python scripts/check_app.py
   python -m pytest tests/test_app_smoke.py -v
   ```
   Never finish a task if either check fails.
2. **Never crash `DOMContentLoaded` on a missing DOM element:**
   - Guard optional elements with `if ($("id"))` or `$("id")?.`.
   - Keep `web/app.js` wrapping every feature module init in an isolated `try/catch` error boundary.
   - When removing or renaming any `id` in `web/index.html`, remove/update all references across `web/app.js` and `web/js/*.js` in the same change.
3. **Respect canonical API contracts (`web/js/contracts.js`):**
   - `/api/subjects` returns `{ subjects: string[], counts: Record<string, number>, marks: Record<string, number>, categories: Record<string, string> }`.
   - Always use `getSubjectCount(state, subject)` and `normalizeSubjectsPayload()` instead of assuming `s.question_count` on `state.subjects`.
   - `/api/results` returns a JSON array (`list`).
   - Student login authenticates by `reg_no` (with `roll_no` payload fallback) and 10-digit mobile digits as password. `POST /api/students` returns `"has_password": bool(mobile_digits)`.
4. **Never strip IDs inside `<svg>` when cloning:**
   - Certificate and ID card artwork rely on `<linearGradient id="...">`, `<radialGradient id="...">`, `<clipPath id="...">`, and `<pattern id="...">`.
   - Always use `clonePreservingSvgIds(node)` from `web/js/contracts.js`.
5. **Single source of truth for `@media print`:**
   - Keep `#print-sandbox.print-mode-cert .cert-print-page` and all `@media print` certificate/ID card rules ONLY in `web/css/print.css`. Do not duplicate or override them in `web/css/cert-template-*.css`.
6. **Cache busting on frontend changes:**
   - Whenever you edit `web/app.js`, `web/js/*.js`, `web/styles.css`, `web/mobile.css`, or any `web/css/*.css` file, bump its `?v=...` query string in `web/index.html`, register any new JS/CSS modules in `web/sw.js` `CORE_ASSETS`, AND increment `CACHE_NAME` in `web/sw.js`.
7. **Session isolation & ID card labels:**
   - Always call `resetExamState()` in both `handleLogout()` and `enterSession()` (`web/js/auth-portal.js` -> `web/js/exam-runner.js`) so switching accounts never leaves an active exam open.
   - Student ID cards (`web/js/signature.js`) must display `Reg. No. 1` (`reg_no`) and `Reg. No. 2` (`roll_no`) — never the removed `Roll No.` label.
8. **Never mutate `database/exam.db` from tests:**
   - Tests must always point `DB_PATH` at a temporary directory (`tmp_path`).

## Modular Folder Layout
- **Backend (`backend/routes/`):**
  - `helpers.py` — shared parsing, CSV/XLSX export, image decode, session cache & static serving helpers
  - `auth.py` — `/api/health`, `/api/branding`, admin/student login & registration, dev vault, logout
  - `subjects_questions.py` — courses, subjects, question bank CRUD/import/export, AI MCQ studio
  - `students.py` — students CRUD, bulk delete, profile/audit logs, photos, Excel/CSV export
  - `exams.py` — exam question issuing, attempt tracking, anti-cheat logging, server-side grading
  - `results_settings.py` — dashboard analytics, results, answer review, settings, backup
- **Frontend JS (`web/js/`):**
  - `web/app.js` — thin SPA bootstrapper (<150 lines) with isolated `try/catch` error boundaries
  - `auth-portal.js`, `dashboard.js`, `students.js`, `questions.js`, `exam-runner.js`, `results.js`, `cert-print.js`, `settings.js` — zero-circular-import feature modules wired via dependency-injected `actions`
- **Frontend CSS (`web/css/`):**
  - Ordered cascade: `base.css` -> `components.css` -> `portal.css` -> `exam.css` -> `cards-certs.css` -> `mobile.css` -> `cert-template-*.css` -> `print.css` (single source of truth for `@media print`)
