# System Architecture

## Overview

**DIGITAL TECH — Computer Training Centre** is a full-stack, zero-build web application built on a modular **Python 3.11 HTTP backend** (`AppHandler` on `http.server.BaseHTTPRequestHandler`) and a **vanilla HTML5 / CSS3 / native ES-Module PWA frontend** in `web/`.

- **Zero-Build Constraint**: No Node.js, no bundler, no TypeScript transpilation. Every browser asset in `web/` is served directly as native HTML, CSS, or ES modules with explicit `?v=...` cache-busting query strings.
- **Online Production (Vercel + Neon)**: `vercel.json` serves `web/` directly from Vercel's global CDN (`"outputDirectory": "web"`) and routes `/api/*` to `api/index.py` (Vercel Python serverless function) backed by **Neon PostgreSQL** (`DATABASE_URL_POOLED` / `DATABASE_URL`). SQLite fallback is strictly disabled when `VERCEL=1`.
- **Local / Offline Mode (VS Code or Lab PC)**: Running `python server.py` locally with no Postgres URL automatically uses `database/exam.db` (SQLite WAL mode) and serves `web/` directly over HTTP.

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                      Client Browsers & Installed PWAs                     │
│  web/index.html ─▶ web/css/{base,components,portal,exam,cards-certs,print}│
│                 ─▶ web/app.js (thin bootstrapper + safeInit boundaries)   │
│                      └─▶ web/js/{auth-portal,dashboard,students,questions,│
│                                  exam-runner,results,cert-print,settings} │
└───────────────────┬───────────────────────────────────────┬───────────────┘
                    │ HTTPS /api/* + Bearer Token           │ HTTP /api/*
                    ▼                                       ▼
┌───────────────────────────────────────────────────────────────────────────┐
│           api/index.py (Vercel)  /  server.py (Local HTTP Server)         │
│                   backend/handler.py (Thin Router, <250L)                 │
│  ┌─────────────┬────────────────────┬──────────┬───────┬────────────────┐ │
│  │ routes/auth │ subjects_questions │ students │ exams │results_settings│ │
│  └─────────────┴────────────────────┴──────────┴───────┴────────────────┘ │
│                    shared: backend/routes/helpers.py                      │
└─────────┬───────────────────────────────────────────────┬─────────────────┘
          │                                               │
          ▼                                               ▼
┌──────────────────────────────────┐     ┌──────────────────────────────────┐
│          backend/db.py           │     │        backend/ai_engine.py      │
│ • PgConnWrapper (psycopg)        │     │ • Subject-aware prompt builder   │
│   + warm connection reuse        │     │ • Groq (/openai/v1/*) + Gemini   │
│ • 1-query init_db() fast-path    │     │ • 15-Q batching & dedup          │
│ • Local sqlite3 (WAL mode)       │     │ • Image / PDF / TXT extraction   │
│ • SHA-256 auth, sessions, limits │     │                                  │
└─────────┬────────────────────────┘     └────────────────┬─────────────────┘
          │                                               │
          ▼                                               ▼
  Neon PostgreSQL (Cloud) /                      Env Vars (Cloud) /
  database/exam.db (Local)                       config/ai_keys.json (Local)
```

---

## Backend Architecture

### Entrypoints & Thin Router
- **`api/index.py`**: Vercel Serverless Python handler subclassing `AppHandler`. Ensures `db.init_db()` runs once per warm lambda instance before dispatching requests.
- **`server.py`**: Local HTTP server entrypoint supporting `--web`, `PORT`, `HOST`, and `HEADLESS=1` for lab or browserless local runs. Re-exports `AppHandler`, `ReuseAddrThreadingHTTPServer`, `run_server`, and `start_http_server`.
- **`backend/handler.py`** (~235 lines): Thin HTTP request handler and API router. Handles CORS/security headers, static file serving (in local mode), SPA fallback routes (`/`, `/student`, `/institute`, `/admin`, `/login`), and dispatches `/api/*` requests to focused route modules in `backend/routes/`.

### Route Modules (`backend/routes/`)
| Module | Responsibility |
| :--- | :--- |
| `backend/routes/helpers.py` | Shared JSON/query parsing, CSV/XLSX builders, base64 image validation/decoding, 60s in-memory session token cache, proxy-aware client IP/origin detection, and static file helpers. |
| `backend/routes/auth.py` | `/api/health`, `/api/branding`, admin login, student login (`reg_no` with `roll_no` fallback + 10-digit mobile digits), student self-registration, logout. |
| `backend/routes/subjects_questions.py` | Courses CRUD, subjects CRUD & canonical `/api/subjects` payload (`subjects`, `counts`, `marks`, `categories`), question bank CRUD, CSV import/export, and AI Question Studio endpoints. |
| `backend/routes/students.py` | Students CRUD (`POST` returns `"has_password": bool(mobile_digits)`), bulk delete, self-service profile read/update with `student_audit_logs`, photo handling, and Excel/CSV exports. |
| `backend/routes/exams.py` | Exam start/question issuing (`GET`/`POST` with attempt tracking in `exam_attempts`), anti-cheat event logging (tab switches), and server-side scoring & grade/division computation on submit. |
| `backend/routes/results_settings.py` | Admin dashboard KPIs, `/api/results` (returns canonical JSON `list`), per-attempt answer review, institute & exam settings read/update, admin password change, and JSON database backup. |

### Core Data & AI Modules
- **`backend/config.py`**: Resolves paths, loads local `.env` / `.env.local`, manages defaults, and provides safe `save_ai_keys()` / `load_ai_keys()`.
- **`backend/db.py`**: Unified PostgreSQL (`psycopg`) + local SQLite (WAL) layer featuring `_WARM_PG_CONN` warm connection reuse, 1-query `init_db()` fast-path, SQL dialect translation (`_translate_sql_pg`), `HybridRow` (dict + index access), salted SHA-256 password hashing, persistent `sessions` table, and login rate limiting.
- **`backend/ai_engine.py`**: Queries Groq `/openai/v1/models` (cached), builds subject-aware MCQ prompts (with math/science & inline SVG graph guidance), repairs malformed JSON, fails over between Gemini and Groq, and deduplicates questions across batches.

---

## Frontend Architecture (Zero-Build ES Modules)

### Dependency-Injected Star Pattern & Error Boundaries (`web/app.js`)
To avoid circular ES-module imports without a bundler, `web/app.js` (~114 lines) acts as a **thin bootstrapper**:
1. Imports the 8 feature modules and shared core utilities.
2. Assembles a single `actions` registry object mapping cross-module callbacks (e.g., `loadDashboard`, `loadStudents`, `resetExamState`, `openCertModal`).
3. Initializes each feature module inside an isolated `safeInit(name, fn)` `try/catch` wrapper so a runtime error in one section can **never** break portal login or other tabs.
4. Calls `bootSession()` last after all handlers are wired, and registers `web/sw.js`.

### Core & Feature Modules (`web/js/`)
| Category | Module | Responsibility |
| :--- | :--- | :--- |
| **Contracts & Shared Core** | `contracts.js` | Canonical JSDoc typedefs + `getSubjectCount()`, `normalizeSubjectsPayload()`, `safeEl()`, and `clonePreservingSvgIds()` (prevents stripping `<linearGradient>`/`<clipPath>` IDs inside `<svg>`). |
| | `utils.js` | Shared `state` object, `api()` fetch wrapper, client-side SWR cache, `navSeq` stale-response guard, `420px` JPEG image compression, lightbox, audit log renderer, `renderTableSkeleton()`, `setBtnLoading()`. |
| | `branding.js` | Digital Tech branding (`applyGlobalBranding` hardened against null payloads), `ISO_BADGE_SVG`, theme switcher (Light/Dark/System), and live header clock. |
| | `i18n.js` | UI string dictionary (`t()`). |
| | `illustrations.js` | Offline SVG artwork, IT/Academic/GK subject themes, and SVG pass-rate donut chart. |
| | `math-format.js` | XSS-safe offline notebook fraction, superscript/subscript, Greek/chemical symbol renderer, 4-tab symbol picker, and inline SVG `[pie:]`/`[bar:]`/`[graph:]` diagrams. |
| | `custom-select.js` | Accessible custom dropdown replacement synced with native `<select>` elements. |
| | `mobile-gestures.js`, `app-updater.js` | Touch UX helpers and PWA service worker update notifications. |
| **8 Feature Modules** | `auth-portal.js` | Portal chooser, admin & student login/registration, logout, SPA history routing (`/`, `/admin`, `/student`), and student header (`Reg. No.` display). |
| | `dashboard.js` | Admin dashboard KPIs, charts, recent activity, and quick-action shortcuts. |
| | `students.js` | Student CRUD, search/filter, bulk delete, profile/exam-history modal, and ID card tab integration. |
| | `questions.js` | Question bank CRUD, stream/subject filters, CSV import/export, symbol picker, and AI MCQ Studio. |
| | `exam-runner.js` | Subject picker (using `getSubjectCount`), instructions screen, countdown timer, anti-cheat tab-switch monitor, submission, and **`resetExamState()`** (called on both logout and `enterSession()` to prevent leaking an active test across accounts). |
| | `results.js` | Results table (consuming canonical array from `/api/results`), answer review modal, and CSV export. |
| | `cert-print.js` | Certificate rendering, fullscreen 3D preview modal, `#print-sandbox` orchestration via `clonePreservingSvgIds()`, and ID card printing (Print / PDF only). |
| | `settings.js` | Institute branding, logo upload, exam rules, AI key management, admin password update, and JSON backups. |
| **Cards, Certs & Export** | `signature.js` | Canvas Signature Studio (auto-crop, ink enhance, tilt/rotate) and Front/Back/3D Student ID Card renderer showing **`Reg. No. 1`** (`reg_no`) and **`Reg. No. 2`** (`roll_no`). |
| | `cert-templates.js`, `cert-new-templates.js`, `cert-template-*.js` | 6 classic + 6 isolated modern certificate templates (`spine`, `mithila`, `boarding`, `diploma`, `growth`, `blacktie`). |
| | `banner-card.js`, `export-studio.js` | Promotional banner card renderer and bulk print/export studio. |

---

## Modular CSS Cascade & Print Single Source of Truth

`web/index.html` loads stylesheets in strict cascade order (with `web/styles.css` retained as a 12-line `@import` compatibility entry):

1. `web/css/base.css` — CSS custom properties (Light/Dark tokens), reset, typography, app layout shells.
2. `web/css/components.css` — Buttons, inputs, custom selects, modals, tables, badges, toasts, tabs, skeletons.
3. `web/css/portal.css` — Welcome pamphlet, two-portal gateway, login forms, promotional banners.
4. `web/css/exam.css` — Subject tiles, instructions, question palette, timer, review view, math/graph typography.
5. `web/css/cards-certs.css` — Student ID cards (CR80 / Large), 3D flip stage, certificate sheets.
6. `web/mobile.css` — Responsive mobile/tablet overrides.
7. `web/css/cert-template-{spine,mithila,boarding,diploma,growth,blacktie}.css` — Screen-only styles for the 6 isolated certificate templates.
8. `web/css/print.css` — **THE SINGLE SOURCE OF TRUTH for all `@media print` rules** (including `#print-sandbox.print-mode-cert .cert-print-page` at A4 landscape `297mm × 209mm`, `size: A4 landscape; margin: 0;`, and CR80/Large ID card print pages). Template CSS files must never duplicate or override `@media print` certificate rules.

---

## Performance, Caching & Production Reliability

- **Static Asset Delivery**: On Vercel, `web/` is served directly from edge CDN; `web/sw.js` precaches every modular JS/CSS asset in `CORE_ASSETS` for fast repeat loads while keeping `/api/*` network-only.
- **Database Latency Optimization**: `backend/db.py` reuses a warm Neon PostgreSQL connection (`_WARM_PG_CONN`) across serverless invocations and uses a single-query `init_db()` fast-path rather than re-running full DDL migrations on every request.
- **Session & Read Caching**: `backend/routes/helpers.py` caches verified session lookups in memory for 60 seconds; the frontend `utils.js` uses stale-while-revalidate (SWR) caching and `navSeq` sequence counters to drop out-of-order async responses during fast tab switching.
- **Session & DOM Safety**: `safeInit()` isolates module startup errors, optional DOM lookups are guarded with `if ($("id"))` / `$("id")?.`, and `resetExamState()` guarantees a clean exam state on every login and logout.

---

## Database Schema (PostgreSQL / SQLite)

1. **`admin`** — `id`, `username` (UNIQUE), `password`
2. **`students`** — `id`, `student_name`, `father_name`, `mobile`, `course`, `batch`, `reg_no`, `roll_no`, `photo` (Base64 JPEG), `password`
3. **`student_audit_logs`** — `id`, `student_id`, `roll_no`, `changed_by`, `changes_json`, `changed_at`
4. **`courses`** — `id`, `name` (UNIQUE)
5. **`subjects`** — `id`, `name` (UNIQUE), `category`
6. **`questions`** — `id`, `subject`, `question`, `option_a`, `option_b`, `option_c`, `option_d`, `correct_answer`, `marks`
7. **`exam_attempts`** — `attempt_id` (PK), `session_token`, `subject`, `question_ids_json`, `started_at`, `submitted`
8. **`results`** — `id`, `student_name`, `roll_no`, `course`, `subject`, `total_questions`, `correct_answers`, `wrong_answers`, `not_attempted`, `total_marks`, `percentage`, `result_status`, `answers_json`, `tab_switches`, `created_at`
9. **`settings`** — `key` (PK), `value` (`institute_name`, `software_title`, `institute_logo`, `auth_signature`, `certificate_template`, exam rules, etc.)
10. **`sessions`** — `token` (PK), `role`, `user_json`, `expires_at` (persisted in DB for stateless serverless continuity)

---

## Key REST Endpoints

- **Public / Auth**:
  - `GET /api/health`, `GET /api/branding`, `GET /api/courses`
  - `POST /api/login`, `POST /api/student-login`, `POST /api/student-register`, `POST /api/logout`
- **Student (`role = "student"`)**:
  - `GET /api/subjects` (canonical `{ subjects, counts, marks, categories }`)
  - `GET /api/student/profile`, `PUT /api/student/profile`
  - `POST /api/exam/start`, `POST /api/exam/anti-cheat`, `POST /api/exam/submit`
  - `GET /api/results` (canonical JSON array)
- **Admin (`role = "admin"`)**:
  - `GET /api/dashboard`
  - `GET/POST/PUT/DELETE /api/students`, `POST /api/students/bulk-delete`, `GET /api/students/<id>/audit`
  - `GET/POST/DELETE /api/courses`, `GET/POST/PUT/DELETE /api/subjects`
  - `GET/POST/PUT/DELETE /api/questions`, CSV import/export, `/api/ai/*`
  - `GET/DELETE /api/results`, `GET /api/results/<id>/review`
  - `GET/PUT /api/settings`, `POST /api/admin/password`, `GET /api/backup`

---

## Automated Verification & Safeguards

| Tool | Command | What It Checks |
| :--- | :--- | :--- |
| **Static Audit** | `python scripts/check_app.py` | 1) Python syntax across all `.py` files (including `backend/routes/`), 2) Valid DOM ID lookups across `web/app.js` and `web/js/*.js`, 3) No duplicate HTML IDs & all local asset links exist, 4) Zero circular ES-module imports, 5) No unsafe `removeAttribute("id")` without SVG guard, 6) Single source of truth for `@media print` cert rules in `web/css/print.css`, 7) `web/sw.js` `CORE_ASSETS` parity with disk and all `web/js/*.js` + `web/css/*.css` modules, 8) Canonical contract sanity checks. |
| **Smoke Tests** | `python -m pytest tests/test_app_smoke.py -v` | Boots `AppHandler` against an isolated `tmp_path` SQLite DB (never touching `database/exam.db`) and tests health, branding, all modular static assets, 401 auth guards, admin login, courses/subjects/questions CRUD, student CRUD + bulk delete + login + profile, exam issuing (`English` & `ALL`), submission, results list contract, answer review, and settings read/update. |
