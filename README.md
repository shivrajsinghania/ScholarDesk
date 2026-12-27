# DIGITAL TECH — Computer Training Centre (Exam & Student Suite)

An online-first & offline-capable MCQ examination, multi-stream academic & IT question bank, student management, PAN/CR80 PVC ID card, AI question studio, Export Studio, and official certificate publishing web application (with installable **PWA** support).

Built with a **zero-build vanilla HTML5 / CSS3 / native ES-Module** frontend (no Node.js, no bundler, no TypeScript build step) and a lightweight **Python 3.11 HTTP backend** (`Neon PostgreSQL` in cloud production / `SQLite` WAL mode in local dev).

---

## Key Features

### 1. Online Portal, SPA Routing & Installable PWA
- **Two-Portal Gateway (`/`)**: Displays **Digital Tech — Computer Training Centre** branding with dedicated **Institute Login** (`/admin` / `/institute`) and **Student Login** (`/student`) gateways.
- **Fault-Isolated Frontend (`web/app.js`)**: Every feature module initializes inside an isolated `try/catch` error boundary (`safeInit()`), so an error in any single secondary module cannot freeze login or crash the app.
- **Progressive Web App (PWA)**: Includes `web/manifest.json`, `web/sw.js` (network-first shell caching with all `web/js/*.js` and `web/css/*.css` modules registered in `CORE_ASSETS`, while `/api/*` always stays live), `web/js/app-updater.js`, and square Digital Tech icons (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`).
- **Instant Theme Switching**: Light, Dark, and System theme support across both portals.

### 2. Cloud PostgreSQL + Offline Local Mode
- **Hosted Production (Vercel + Neon PostgreSQL)**: Reads `DATABASE_URL_POOLED` / `DATABASE_URL` / `POSTGRES_URL` via `psycopg` with warm connection reuse (`_WARM_PG_CONN`), 1-query startup schema verification, and a 60-second in-memory session cache. When `VERCEL=1`, SQLite fallback is strictly disabled.
- **Offline / Local Development (`server.py`)**: Automatically loads local `.env` / `.env.local` files (ignored by Git) if present, and uses local `database/exam.db` (SQLite WAL mode) whenever no Postgres URL or `VERCEL` env var is set.

### 3. Multi-Stream Question Bank (Computer / IT, Academic / Matric & GK)
- **Stream Organization (`subjects.category`)**: Filter and manage subjects cleanly across **All Streams**, **Computer / IT**, **Academic / Matric** (Class 9–12 & Foundation), and **GK & Current Affairs**, each with tailored card themes and icons.
- **Notebook-Style Math, Science & Inline Graph Formatting (`web/js/math-format.js`)**:
  - Offline, XSS-safe rendering of stacked fractions (e.g., `(1/3)`), superscripts & subscripts (`x^2`, `H2O`, `CO2`), roots, Greek letters, and chemical arrows.
  - **4-Tab Symbol Picker** inside the Question Modal (**Math**, **Science & Units**, **Fractions & Powers**, **Graphs & Charts**) with a **Live Student Preview**.
  - **Inline SVG Diagrams**: Supports embedded `[pie:...]`, `[bar:...]`, and `[graph:...]` tags with zero external dependencies.
- **AI Question Studio & File Extractor (BYOK)**: Supports **Google Gemini** and **Groq** (API keys loaded from `config/ai_keys.json` locally or `GEMINI_API_KEY` / `GROQ_API_KEY` env vars in cloud), with 15-question batching, cross-batch deduplication (`normalize_q_key`), Image/PDF/TXT extraction, and automatic notebook-equation & inline-graph generation.
- **Fast Entry & Bulk Tools**: Keyboard entry (`Ctrl+Enter`), CSV bulk import/export, and course/subject filtering.

### 4. Student Profiles, Audit Trail, Export Studio & PAN-Size PVC ID Cards
- **Student Lifecycle (`web/js/students.js`)**: Register, search, edit, bulk-delete, inspect profile/photo (click-to-zoom lightbox), and export student records (CSV / Excel) across IT and Academic courses (`Class 9`–`Class 12`, `Foundation`, `Competitive / SSC`, `DCA`, `ADCA`, `MDCA`, `Python`, `Tally Prime`, `Web Development`).
- **Student Authentication**: Students log in using their **Registration Number** (`reg_no`, with `roll_no` fallback) and their **10-digit mobile number** as password.
- **Student Profile & ID Card Modal (`web/js/signature.js`)**:
  - Displays **Reg. No. 1** (`reg_no`) and **Reg. No. 2** (`roll_no`) cleanly on ID cards (legacy `Roll No.` label removed).
  - Supports **Front / Back / Interactive 3D View**, **PAN/CR80 PVC size (`85.6 mm × 54.0 mm`)** and **Student Large (`105.0 mm × 68.0 mm`)**, ISO 9001:2015 seal, institute address & helpline, and sandboxed `Ctrl+P` / direct printing.
  - **Authorized Signature Studio**: Upload, auto-crop, ink-enhance (Blue/Black/Original), rotate, tilt-straighten, and save either as default or per-student signature.
- **Export Studio (`web/js/export-studio.js`)**: Bulk printing and export workflows for student records, ID sheets, and reports.
- **Audit Trail**: Every self-service student profile edit is logged to `student_audit_logs`.

### 5. Anti-Cheat Exam Engine & Multi-Template Certificates
- **Server-Side Scoring & Security (`backend/routes/exams.py`, `web/js/exam-runner.js`)**: Server-side grading (`exam_attempts`), question & option shuffling, negative marking, lock-previous-question rules, accidental-skip guard, and tab-switch tracking.
- **Clean Session Isolation**: `resetExamState()` clears active timers, answers, and exam view state on both logout (`handleLogout()`) and login (`enterSession()`), ensuring a newly logged-in student always lands on the subject picker rather than a previous user's unfinished test.
- **Grade System**: `<30% = E`, `30–<45% = D`, `45–<60% = C`, `60–<75% = B`, `≥75% = A` with division calculation.
- **12 Official Certificate Templates (`web/js/cert-templates.js`, `web/js/cert-new-templates.js`)**:
  - 6 classic themes + 6 isolated modern templates (`spine`, `mithila`, `boarding`, `diploma`, `growth`, `blacktie`), with dynamic subject/course rendering, Front / Back / Fullscreen 3D preview, SVG gradient ID preservation (`clonePreservingSvgIds`), and sandboxed A4 landscape (`297 mm × 209 mm`) **Print / PDF** output via `web/css/print.css`.

---

## Quick Start

### 1. Local Development (Offline / VS Code Mode)
Requires **Python 3.10+** (zero third-party `pip` packages needed for local SQLite mode):

```bash
python server.py
```

- Starts on `http://127.0.0.1:5000/` using local `database/exam.db`.
- Pass `--web` (or set `HEADLESS=1`) to start without auto-opening a browser window.
- Other PCs on the same Wi-Fi/LAN can connect via `http://<HOST_LAN_IP>:5000/`.
- Optional local environment variables (`GEMINI_API_KEY`, `GROQ_API_KEY`, `PORT`, `HOST`, `DB_PATH`) can be placed in a local `.env` file in the project root.

> **Default Initial Admin Credentials**: `admin` / `1234` — change immediately under **Exam Settings → Change Admin Password**.

### 2. Vercel + Neon PostgreSQL Deployment
- `vercel.json` serves `web/` via Vercel CDN (`"outputDirectory": "web"`), rewrites `/admin`, `/student`, `/institute`, `/login` to `/index.html`, and routes `/api/*` to `api/index.py` (installing `psycopg[binary]` from `requirements.txt`).
- Configure `DATABASE_URL_POOLED` (and/or `DATABASE_URL`) in Vercel **Environment Variables** (plus optional `GEMINI_API_KEY` / `GROQ_API_KEY`), then push to `main` on GitHub for automatic deployment.

---

## Verification & Testing

Always run both checks after modifying backend or frontend code:

```bash
# 1. Static integrity audit (8 checks across all Python, JS, CSS, HTML & SW files)
python scripts/check_app.py

# 2. End-to-end API & static asset smoke tests (runs against an isolated temp DB)
python -m pytest tests/test_app_smoke.py -v
```

- `scripts/check_app.py` verifies Python syntax across all `.py` files, DOM ID references across `web/app.js` and `web/js/*.js`, duplicate HTML IDs & broken local asset links, zero circular ES-module imports, SVG ID preservation when cloning, single-source-of-truth `@media print` rules in `web/css/print.css`, and `web/sw.js` `CORE_ASSETS` parity.
- `tests/test_app_smoke.py` boots a temporary local server against `tmp_path` (never touching `database/exam.db`) and exercises health, branding, static assets, 401 auth enforcement, admin login, subjects/courses/questions CRUD, student CRUD & bulk delete, student login & profile, exam issuing & submission, results list contract, answer review, and settings.

### Frontend Cache-Busting Checklist
Whenever you edit any file under `web/app.js`, `web/js/*.js`, `web/styles.css`, `web/mobile.css`, or `web/css/*.css`:
1. Bump its `?v=...` query string in `web/index.html`.
2. Ensure any newly added JS/CSS file is listed in `CORE_ASSETS` in `web/sw.js`.
3. Increment `CACHE_NAME` in `web/sw.js`.

---

## Project Structure

```text
.
├── api/
│   └── index.py                        # Vercel Serverless Python entrypoint (wraps AppHandler)
├── backend/
│   ├── __init__.py
│   ├── ai_engine.py                    # Gemini & Groq MCQ generation, math/graph prompts & file extraction
│   ├── config.py                       # Paths, .env loader, defaults, AI key loader
│   ├── db.py                           # PostgreSQL (Neon) + local SQLite (WAL) data layer
│   ├── handler.py                      # Thin HTTP handler & API router (<250 lines)
│   └── routes/
│       ├── __init__.py
│       ├── helpers.py                  # Shared parsing, CSV/XLSX export, image decode, session cache & static serving
│       ├── auth.py                     # Health, branding, admin/student login, registration, logout
│       ├── subjects_questions.py       # Courses, subjects, question bank CRUD/import/export, AI studio
│       ├── students.py                 # Student CRUD, bulk delete, profile/audit logs, photos
│       ├── exams.py                    # Exam issuing, attempt tracking, anti-cheat logging, grading
│       └── results_settings.py         # Dashboard analytics, results, answer review, settings, backup
├── scripts/
│   └── check_app.py                    # 8-point static integrity & architecture verifier
├── tests/
│   └── test_app_smoke.py               # Isolated end-to-end API & static asset smoke tests
├── web/
│   ├── assets/                         # Digital Tech logo & PWA icons (192px, 512px, apple-touch)
│   ├── fonts/                          # Bundled local fonts for offline & print fidelity
│   ├── css/
│   │   ├── base.css                    # Theme tokens (Light/Dark), reset, typography, layout shells
│   │   ├── components.css              # Buttons, forms, modals, tables, badges, toasts, skeletons
│   │   ├── portal.css                  # Welcome pamphlet, portal chooser, ad banners
│   │   ├── exam.css                    # Subject tiles, instructions, exam runner, timer, math styles
│   │   ├── cards-certs.css             # Student ID cards, 3D flip stage, certificate sheets
│   │   ├── cert-template-*.css         # Screen styles for 6 isolated certificate templates
│   │   └── print.css                   # SINGLE SOURCE OF TRUTH for all @media print rules
│   ├── js/
│   │   ├── contracts.js                # Canonical API/state JSDoc types & safe DOM/SVG helpers
│   │   ├── utils.js                    # Shared state, api() fetch, SWR cache, lightbox, compression
│   │   ├── i18n.js                     # UI text dictionary
│   │   ├── branding.js                 # Digital Tech branding, ISO badge, theme switcher, clock
│   │   ├── illustrations.js            # Offline SVG artwork, subject themes, pass-rate donut
│   │   ├── math-format.js              # Notebook fractions, math/science symbols & inline SVG graphs
│   │   ├── custom-select.js            # Custom accessible dropdown component
│   │   ├── mobile-gestures.js          # Touch navigation & mobile UX helpers
│   │   ├── app-updater.js              # PWA service worker update prompt
│   │   ├── banner-card.js              # Promotional & institute banner card renderer
│   │   ├── signature.js                # Signature Studio & PAN/CR80 ID card renderer (Reg. No. 1 & 2)
│   │   ├── cert-templates.js           # 6 classic certificate templates
│   │   ├── cert-new-templates.js       # Registry for 6 isolated modern certificate templates
│   │   ├── cert-template-*.js          # Isolated templates (spine, mithila, boarding, diploma, growth, blacktie)
│   │   ├── export-studio.js            # Bulk print & export studio
│   │   ├── auth-portal.js              # Portal chooser, login/registration, logout, SPA history routing
│   │   ├── dashboard.js                # Admin dashboard KPIs, charts, shortcuts
│   │   ├── students.js                 # Student CRUD, search, bulk delete, profile/ID modal
│   │   ├── questions.js                # Question bank CRUD, filters, CSV tools, AI MCQ studio
│   │   ├── exam-runner.js              # Subject picker, instructions, timer, anti-cheat, submit, resetExamState
│   │   ├── results.js                  # Results table, answer review modal, CSV export
│   │   ├── cert-print.js               # Certificate preview modal, print sandbox, ID card printing
│   │   └── settings.js                 # Institute branding, exam rules, AI key settings, backups
│   ├── app.js                          # Thin SPA bootstrapper (<150 lines) with isolated try/catch inits
│   ├── index.html                      # Portal gateway, Student & Institute shells, modals, #print-sandbox
│   ├── manifest.json                   # PWA manifest
│   ├── mobile.css                      # Mobile responsive overrides
│   ├── styles.css                      # Ordered @import compatibility entrypoint
│   └── sw.js                           # PWA service worker (precaches all modular JS & CSS)
├── server.py                           # Local HTTP server entrypoint
├── requirements.txt                    # Python dependencies for Vercel (psycopg[binary])
├── vercel.json                         # Vercel static + serverless Python routing config
├── AGENTS.md                           # Engineering invariants & rules for contributors/agents
├── ARCHITECTURE.md                     # Detailed system architecture, contracts & data flows
└── README.md
```
