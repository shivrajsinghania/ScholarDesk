# System Architecture

## Overview

Exam Suite uses a zero-dependency **Python 3 standard-library HTTP backend** (`http.server.ThreadingHTTPServer` + `sqlite3`) paired with a **vanilla HTML5/CSS3/ES-Module frontend** served directly from `web/`. There is no build step or Node.js runtime required.

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         Client Browsers                              │
│  Teacher PC (127.0.0.1:5000/admin)  │  LAN Student PCs (LAN_IP:5000) │
└───────────────────┬─────────────────┴────────────────┬───────────────┘
                    │ HTTP + Bearer Token              │
                    ▼                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   backend/handler.py (AppHandler)                    │
│   • Static file server (web/, / -> student login, /admin -> admin)   │
│   • Role & Host-Only Admin Guard (localhost check for admin routes)  │
│   • REST API router (/api/*)                                         │
└─────────┬───────────────────────────────────┬────────────────────────┘
          │                                   │
          ▼                                   ▼
┌──────────────────────┐           ┌───────────────────────────────────┐
│   backend/db.py      │           │      backend/ai_engine.py         │
│   • SQLite (WAL)     │           │   • Subject prompt builder        │
│   • Auth & Sessions  │           │   • Groq (/openai/v1/*) client    │
│   • Audit Logging    │           │   • Gemini (v1beta) client        │
│   • Rate Limiter     │           │   • Chunking, dedup & failover    │
└─────────┬────────────┘           └──────────────────┬────────────────┘
          │                                           │
          ▼                                           ▼
  database/exam.db                           config/ai_keys.json
  (SQLite persistent DB)                     (BYOK keys outside DB)
```

---

## Directory & Module Responsibilities

| Module | Responsibility |
| :--- | :--- |
| `server.py` | Thin CLI/import entrypoint (`run_server`) that re-exports core symbols for backwards compatibility (`python server.py` or `python python_files/main.py`). |
| `backend/config.py` | Resolves `BUNDLE_DIR` vs writable `DATA_DIR` (supports source checkout and frozen `PyInstaller`/`Inno Setup` installs under `%LOCALAPPDATA%\EduExamSuite`), defines generic defaults, loads/saves `config/ai_keys.json`, builds SSL context, and detects LAN IP. |
| `backend/db.py` | Opens SQLite connections (`WAL` journal mode, `busy_timeout=10000`, foreign keys ON), runs idempotent schema creation and column migrations (`init_db`), handles salted SHA-256 password hashing/verification, per-IP login rate limiting, question deduplication key normalization (`normalize_q_key`), and student sanitization. |
| `backend/ai_engine.py` | Queries Groq's `/openai/v1/models` with 10-minute caching + verified fallback list, constructs subject- & language-aware MCQ prompts (`build_professional_mcq_prompt`), extracts/repairs JSON (`_parse_and_clean_mcqs`), calls Gemini (`gemini-3.5-flash-lite` -> `gemini-2.5-flash`) and Groq (`qwen/qwen3-32b` default, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`), strips `response_format` on `json_validate_failed` retries, and orchestrates 15-question chunking with cross-batch deduplication (`generate_mcqs_reliable`). |
| `backend/handler.py` | Implements `AppHandler` (GET/POST/PUT/DELETE routes, session token extraction, `admin_host_only` enforcement, CSV import/export, `.db` backup download, exam attempt creation & server-side grading) and `ReuseAddrThreadingHTTPServer`. |
| `web/index.html` | Defines the Login/Register view, Admin Shell (7 views), Student Shell (3 views), Exam Runner overlay, and all modals. |
| `web/styles.css` | Theme variables (`[data-theme="light"|"dark"]`), responsive layout, card/table styles, blurred password inputs, lightbox, and `@media print` certificate rules. |
| `web/js/i18n.js` | English (`en`) and Daily Spoken Hindi (`hi`) dictionary (`I18N`), `t()`, `applyLanguage()`, `initLanguage()`. |
| `web/js/utils.js` | Shared reactive `state`, `api()` fetch wrapper with `401` auto-logout hook, `downloadWithAuth()`, DOM/HTML helpers, `confirmDialog()`, `compressImageFile()`, `openLightbox()`, `promptAdminCredentials()`, `generateStudentPassword()`, `renderAuditLogsHtml()`. |
| `web/js/branding.js` | White-label `applyGlobalBranding()`, SVG fallback emblem, Light/Dark/System theme manager, live clock, and dynamic course/subject dropdown synchronizers. |
| `web/app.js` | Main application orchestration: login/registration flows, dashboard & LAN card, student CRUD + audit history, subject cards & fast question entry, AI generator modal, exam runner + anti-cheat, results review, certificate generator, and settings management. |

---

## Database Schema (`database/exam.db`)

1. **`students`**
   - `id` (PK), `name`, `roll_no` (UNIQUE), `father_name`, `mobile`, `course`, `photo` (Base64 data URL), `password_hash`, `created_at`
2. **`student_audit_logs`**
   - `id` (PK), `student_id` (FK -> `students.id` CASCADE), `changed_by`, `changes_json` (JSON array of `{field, old, new}`), `changed_at`
3. **`subjects`**
   - `name` (PK), `created_at`
4. **`courses`**
   - `name` (PK), `created_at`
5. **`questions`**
   - `id` (PK), `subject`, `question`, `option_a`, `option_b`, `option_c`, `option_d`, `correct_answer` (`Option A`..`Option D`), `marks`
6. **`exam_attempts`**
   - `id` (PK), `student_id` (FK -> `students.id` CASCADE), `subject`, `question_ids_json`, `status` (`in_progress` | `submitted`), `started_at`, `submitted_at`
7. **`results`**
   - `id` (PK), `student_id` (FK -> `students.id` CASCADE), `subject`, `total_questions`, `correct_answers`, `wrong_answers`, `unanswered`, `negative_marks`, `score`, `max_score`, `percentage`, `passed`, `tab_switches`, `time_taken_sec`, `answers_json`, `submitted_at`
8. **`settings`**
   - `key` (PK), `value` — stores `institute_name`, `software_title`, `institute_tagline`, `institute_logo`, `cert_sign_left`, `cert_sign_right`, `certificate_template`, `admin_username`, `admin_password_hash`, `admin_host_only`, `exam_pin`, `exam_duration_min`, `pass_percentage`, `max_questions`, `negative_marking`, `shuffle_questions`, `shuffle_options`, `lock_previous`, `require_answer`, `certificate_prefix`, `ai_provider`, `ai_groq_model`
9. **`sessions`**
   - `token` (PK), `role` (`admin` | `student`), `student_id` (nullable), `created_at`, `expires_at` (`7` days TTL)

---

## REST API Reference

### Public & Authentication
- `GET /api/health` — Server status, LAN IP, active port, and public branding summary.
- `GET /api/courses` — List configured courses/classes.
- `POST /api/login` — Admin (`username`, `password`, restricted to localhost when `admin_host_only=true`) or Student (`roll_no`, `password`, optional `exam_pin`) login.
- `POST /api/student/register` — Student self-registration (validates required fields, optional `exam_pin`, course, password).
- `POST /api/logout` — Revokes the current Bearer token.

### Admin-Only Endpoints (`role == "admin"`)
- `GET /api/dashboard` — Aggregate counts, LAN URL, and recent results.
- `GET /api/students` | `POST /api/students` | `PUT /api/students/<id>` | `DELETE /api/students/<id>` — Full student CRUD (supports password reset & audit logging).
- `GET /api/students/<id>/profile` — Full student details, exam history, and `student_audit_logs`.
- `POST /api/courses` | `DELETE /api/courses/<name>` — Manage institute courses/classes.
- `POST /api/subjects` | `DELETE /api/subjects/<name>` — Add or delete subjects (deleting cascades or blocks based on usage).
- `GET /api/questions` | `POST /api/questions` | `PUT /api/questions/<id>` | `DELETE /api/questions/<id>` — Question Bank CRUD.
- `POST /api/questions/import` — Bulk JSON/CSV question import.
- `GET /api/questions/export` — Export Question Bank as CSV.
- `GET /api/results` | `GET /api/results/<id>` | `GET /api/results/export` — View all results, inspect answer review, export CSV.
- `GET /api/settings` | `PUT /api/settings` — Read/update institute branding, exam rules, `admin_host_only`, and admin password.
- `GET /api/ai/keys` | `PUT /api/ai/keys` — Check key status (masked/configured flags) or update/remove `gemini_key` / `groq_key` in `config/ai_keys.json`.
- `GET /api/ai/models` — List available free-tier Groq models (supports `?refresh=1` live sync).
- `POST /api/ai/generate` — Generate or extract MCQs (`subject`, `count` 1–30, `difficulty`, `prompt`, `provider`, `groq_model`, `language`, optional base64 file, `existing_questions`).
- `GET /api/backup` — Download `exam.db` snapshot (excludes `config/ai_keys.json`).

### Authenticated Student & Shared Endpoints
- `GET /api/subjects` — List subjects with question counts and total marks.
- `GET /api/student/me` | `PUT /api/student/me` — View or update logged-in student's profile (logs diffs to `student_audit_logs`) and view personal exam history.
- `POST /api/exam/start` — Start an exam attempt (`exam_attempts`), returning sanitized questions (without `correct_answer`).
- `POST /api/exam/submit` — Submit answers for an `attempt_id`, grade server-side, apply negative marking, and record `results`.
- `GET /api/results/<id>` — Student can view their own result review (enforced by `student_id` ownership check).
