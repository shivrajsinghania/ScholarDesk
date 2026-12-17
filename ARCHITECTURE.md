# System Architecture

## Overview

**DIGITAL TECH — Computer Training Centre** runs on a lightweight **Python HTTP backend** (`AppHandler` on `http.server.BaseHTTPRequestHandler`) paired with a **vanilla HTML5 / CSS3 / ES-Module PWA frontend** in `web/`.

- **Online Production (Vercel + Neon)**: `vercel.json` serves `web/` directly from Vercel CDN and routes `/api/*` to `api/index.py` (Vercel Python serverless function) backed by **Neon PostgreSQL** (`DATABASE_URL_POOLED` / `DATABASE_URL`). SQLite fallback is strictly disabled on Vercel.
- **Local / Offline Mode (VS Code or Lab PC)**: Running `python server.py` locally with no Postgres URL automatically uses `database/exam.db` (SQLite WAL mode) and serves `web/` directly.

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    Client Browsers & Installed PWAs                     │
│        Online Users (Vercel CDN + HTTPS)  │  Offline LAN (server.py)    │
└───────────────────┬───────────────────────┴───────────────┬─────────────┘
                    │ HTTPS /api/* + Bearer Token           │ HTTP /api/*
                    ▼                                       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│         api/index.py (Vercel)  /  server.py (Local HTTP Server)         │
│                     backend/handler.py (AppHandler)                     │
│   • Portal routes: /, /student, /institute, /admin, /login              │
│   • REST API router (/api/*) & proxy-aware IP / public URL detection    │
└─────────┬───────────────────────────────────────────┬───────────────────┘
          │                                           │
          ▼                                           ▼
┌──────────────────────────────┐           ┌──────────────────────────────┐
│        backend/db.py         │           │      backend/ai_engine.py    │
│  • PgConnWrapper (psycopg)   │           │  • Subject prompt builder    │
│    + warm connection reuse   │           │  • Groq (/openai/v1/*)       │
│  • Local sqlite3 (WAL mode)  │           │  • Gemini (v1beta)           │
│  • Auth, sessions, rate-limit│           │  • Chunking & dedup          │
└─────────┬────────────────────┘           └──────────────┬───────────────┘
          │                                               │
          ▼                                               ▼
  Neon PostgreSQL (Cloud) /                      Env Vars (Cloud) /
  database/exam.db (Local)                       config/ai_keys.json (Local)
```

---

## Module Responsibilities

| Module | Responsibility |
| :--- | :--- |
| `api/index.py` | Vercel Python serverless handler subclassing `AppHandler`, running `db.init_db()` cleanly before dispatching requests. |
| `server.py` | Local HTTP server entrypoint (`--web` / `PORT` / `HEADLESS` support for browserless or interactive local runs). |
| `backend/config.py` | Resolves paths, env vars (`PORT`, `HOST`, `DB_PATH`, `VERCEL`, `GEMINI_API_KEY`, `GROQ_API_KEY`), Digital Tech defaults, and safe `save_ai_keys()`. |
| `backend/db.py` | Unified database layer: strict `psycopg` PostgreSQL with warm connection reuse (`_WARM_PG_CONN`), 1-query `init_db()` fast-path, SQL dialect translator (`_translate_sql_pg`), `HybridRow`, local `sqlite3` WAL fallback for offline dev only, SHA-256 salted auth, and rate limiting. |
| `backend/ai_engine.py` | Queries Groq `/openai/v1/models` (cached), builds subject-aware MCQ prompts, extracts/repairs JSON, fails over between Gemini and Groq, and deduplicates across batches. |
| `backend/handler.py` | Implements `AppHandler` REST endpoints, Bearer session auth (`sessions` table), proxy-safe `_client_ip()` & `_public_url()`, CSV import/export, `/api/health`, `/api/backup` (JSON snapshot on Postgres, `.db` on SQLite), and server-side exam grading. |
| `web/index.html` | PWA meta tags, Two-Button Portal Gateway (`Institute Login` / `Student Login`), Student & Institute shells, Exam Runner, ID Card / Profile modal, Signature Studio, and `#print-sandbox`. |
| `web/manifest.json` & `web/sw.js` | PWA manifest and network-first static shell service worker (never caches `/api/*`). |
| `web/styles.css` | Light/Dark theme tokens, light-blue sidebar, shaded main cards, loading spinners/shimmers, 3D flip cards, and `#print-sandbox` `@media print` sizing (`85.6mm × 54mm` PAN/CR80 PVC & `105mm × 68mm` Student Large). |
| `web/js/branding.js` | Digital Tech branding, `ISO_BADGE_SVG`, address/phone constants, theme switcher, and live clock. |
| `web/js/signature.js` | Fast canvas auto-crop/ink/tilt signature processor and Front/Back/3D ID Card HTML renderer. |
| `web/js/illustrations.js` | Offline SVG artwork, subject card themes, and SVG pass-rate donut chart. |
| `web/js/utils.js` | Shared state, `api()` fetch helper, image compression (`420px` JPEG), lightbox, and audit log renderer. |
| `web/app.js` | SPA controller, portal routing (`popstate`), parallel `enterSession()`, loading states, exam runner, certificate grading, and sandboxed `Ctrl+P` printing. |

---

## Database Schema (PostgreSQL / SQLite)

1. **`admin`** — `id`, `username` (UNIQUE), `password`
2. **`students`** — `id`, `student_name`, `father_name`, `mobile`, `course`, `batch`, `roll_no`, `photo` (Base64 JPEG), `password`
3. **`student_audit_logs`** — `id`, `student_id`, `roll_no`, `changed_by`, `changes_json`, `changed_at`
4. **`courses`** — `id`, `name` (UNIQUE)
5. **`subjects`** — `id`, `name` (UNIQUE)
6. **`questions`** — `id`, `subject`, `question`, `option_a`, `option_b`, `option_c`, `option_d`, `correct_answer`, `marks`
7. **`exam_attempts`** — `attempt_id` (PK), `session_token`, `subject`, `question_ids_json`, `started_at`, `submitted`
8. **`results`** — `id`, `student_name`, `roll_no`, `course`, `subject`, `total_questions`, `correct_answers`, `wrong_answers`, `not_attempted`, `total_marks`, `percentage`, `result_status`, `answers_json`, `tab_switches`, `created_at`
9. **`settings`** — `key` (PK), `value` (`institute_name`, `software_title`, `institute_logo`, `auth_signature`, `certificate_template`, exam rules, etc.)
10. **`sessions`** — `token` (PK), `role`, `user_json`, `expires_at` (stored in DB for stateless serverless persistence)

---

## Key REST Endpoints

- **Public / Auth**: `GET /api/health`, `GET /api/branding`, `GET /api/courses`, `POST /api/login`, `POST /api/student-login`, `POST /api/student-register`, `POST /api/logout`
- **Student (`role = "student"`)**: `GET /api/subjects`, `GET /api/student/profile`, `PUT /api/student/profile`, `POST /api/exam/start`, `POST /api/exam/submit`, `GET /api/results`
- **Admin (`role = "admin"`)**: `GET /api/dashboard`, `/api/students*`, `/api/courses*`, `/api/subjects*`, `/api/questions*`, `/api/results*`, `/api/settings`, `/api/ai/*`, `GET /api/backup`
