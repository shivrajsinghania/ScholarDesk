# Exam Suite

A multi-institute MCQ examination, student management, AI question generation, and certificate publishing web application powered by a lightweight **Python standard-library HTTP server + SQLite** backend and a **vanilla HTML/CSS/ES-Module** frontend. Designed to run locally on a single Windows/Linux/macOS machine, across a coaching center or school LAN (multiple PCs in Chrome tabs), or packaged as a desktop app via PyWebView + PyInstaller + Inno Setup.

---

## Key Features

### 1. Multi-Institute White-Label Branding
- Fully configurable **Institute Name**, **Software Title**, **Institute Tagline**, **Institute Logo** (stored compressed in SQLite), **Certificate ID Prefix**, and **Left/Right Signature Titles** under **Exam Settings**.
- Fresh installs start with neutral generic defaults (`My Educational Institute`, `Exam Suite`, `CERT-2026`), so the software can be deployed for any school, coaching center, or computer institute without code edits.
- Instant **Light / Dark / System** theme toggle and **English / Daily Spoken Hindi (`EN` / `हिन्दी`)** language switcher.

### 2. Two-Portal Authentication & Admin Security
- **Student Portal (`/`)**:
  - Students can **Log In** using their Roll Number + Password (and optional Exam PIN if configured by the admin).
  - Students can **Self-Register** from the login screen, choosing from institute-defined Courses/Classes and setting their own password.
  - Password inputs are masked (`-webkit-text-security` + blur-masking without a reveal eye button) to prevent shoulder-surfing in computer labs.
  - Self-service password reset is intentionally disabled for students; teachers/admins view or reset student passwords from the **Students** tab.
- **Hidden Admin / Teacher Portal (`/admin`)**:
  - Separated from the student login screen so teachers never have to type admin credentials next to students.
  - Protected by **Host-Only Admin Lock** (`admin_host_only`, enabled by default): only `localhost` / `127.0.0.1` (the teacher/server PC) can sign in as Admin, blocking LAN student PCs from accessing `/admin` or admin APIs.
  - Default admin credentials (`admin` / `admin123`) trigger a prompt banner until changed.
  - Per-IP login rate limiting (`5` attempts per `60s`) and SHA-256 salted password hashing (`pbkdf2`/salt format with legacy plaintext auto-upgrade).

### 3. Student Management & Profile Audit Trail
- Register, search, edit, inspect profile/photo (with click-to-zoom lightbox), and delete students.
- Dynamic **Courses / Classes** manager in Exam Settings populates student registration and profile dropdowns.
- Students can edit their own profile details in the Student Portal, and every change is recorded in `student_audit_logs` (who changed it, timestamp, field, old value → new value) visible to both the student and admin.
- Teachers can generate or reset a student's password directly in the student modal.

### 4. Structured Question Bank & Fast Keyboard Entry
- **Subject Cards View** & **Table View**: Questions are grouped into subject cards showing question count, total marks, and quick actions (`+ Add Q`, `All Questions`, `Open`), plus full edit/delete/search/filter support.
- **Fast Manual Entry**: Keyboard-friendly modal (`Ctrl+Enter` to save and immediately add the next question in the same subject, `1`–`4` shortcuts where supported, and live session counter).
- **Bulk Import / Export**: Import and export questions as CSV.

### 5. AI Question Generator & Paper Extractor (BYOK)
- Supports **Google Gemini** (`gemini-3.5-flash-lite` primary + `gemini-2.5-flash` fallback) and **Groq** (`qwen/qwen3-32b` default, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, plus live `/openai/v1/models` sync filtered to capable free-tier models).
- **BYOK Storage Outside DB**: API keys are stored locally in `config/ai_keys.json` (never included in `.db` database backups).
- **Auto-Structured Subject Prompts**: Even brief or informal operator prompts are automatically expanded into curriculum-grade MCQ instructions tailored to the selected subject and language (`en` / `hi` daily spoken Hindi).
- **Chunked Deduplicating Batch Generation**: Requests up to **30** questions per run, automatically chunking into **15-question batches** with duplicate filtering (`normalize_q_key`) across existing database questions, staged questions, and multi-call chunks.
- **Append-on-Generate**: Subsequent generations append unique questions onto the staged list instead of overwriting previous ones.
- **File Extraction**: Upload an Image, PDF, TXT, or CSV question paper/notes to extract structured MCQs.
- **Resilient JSON Recovery**: Retries without strict `response_format` on Groq `json_validate_failed` (`400`), retries on `429`/`5xx`, fails over across models/providers, and salvages complete items from truncated JSON responses.

### 6. Exam Runner, Anti-Cheat & Certificates
- Timed MCQ exam engine with **Shuffle Question Order**, **Shuffle Options (A/B/C/D)**, **Lock Previous Questions**, **Require Answer Before Next** (with accidental-skip confirmation on Enter/Next when no option is selected), **Negative Marking**, and **Tab-Switch Monitoring**.
- **Server-Side Scoring**: Exam attempts are saved when started (`exam_attempts`) and graded against stored correct answers on submit, preventing client-side answer tampering.
- **Result Reports & Review**: Detailed per-question answer review modal and CSV export.
- **Certificates**: Printable achievement certificates in multiple themes (`classic-gold`, `royal-navy`, `emerald-crest`) with institute logo, seal, serial ID, and customizable signature labels.

---

## Quick Start

### Prerequisites
- **Python 3.10+** (uses Python standard library only — no third-party `pip` packages required to run the web server).

### Run the Server
From the project root:

```bash
python server.py
```

Or launch via the desktop wrapper entrypoint (starts the server and opens the browser):

```bash
python python_files/main.py
```

### Default URLs
- **Student Portal (Local & LAN)**: `http://127.0.0.1:5000/` (or `http://<HOST_LAN_IP>:5000/` from other PCs on the same Wi-Fi/LAN)
- **Admin / Teacher Portal**: `http://127.0.0.1:5000/admin`

> **Default Admin Login** (fresh database): Username `admin`, Password `admin123` — change this immediately under **Exam Settings → Change Admin Password**.

---

## LAN Multi-PC & Desktop Packaging Notes

- **LAN Multi-PC Chrome Tabs**: When running on the teacher PC, `server.py` binds to `0.0.0.0:5000` (with automatic fallback to a free port if `5000` is busy) and displays the local LAN URL on the Dashboard. Multiple students on separate PCs can take exams concurrently in Chrome tabs against the shared SQLite database (WAL mode enabled).
- **PyWebView + PyInstaller + Inno Setup Ready**:
  - `backend/config.py` detects `sys.frozen` (`_MEIPASS`) for read-only bundled assets (`web/`, `assets/`) and stores writable runtime data (`database/exam.db`, `config/ai_keys.json`) inside `%LOCALAPPDATA%\EduExamSuite` when installed to Program Files via Inno Setup.
  - Because AI requests, live Groq model sync, and browser/LAN features run from the Python backend (`urllib.request` with `certifi`/system CA fallback) and localhost HTTP server, online AI features and LAN Chrome tabs continue working when packaged.

---

## Codebase Tree

```text
.
├── server.py                   # Entrypoint & backwards-compatible re-export facade
├── pyproject.toml              # Project metadata
├── README.md                   # Project overview, setup, and user guide
├── ARCHITECTURE.md             # Technical architecture, API reference, and DB schema
├── python_files/
│   └── main.py                 # Launcher script (opens browser on startup)
├── backend/
│   ├── __init__.py
│   ├── config.py               # Paths (PyInstaller/Inno-aware), defaults, SSL, AI keys JSON I/O
│   ├── db.py                   # SQLite connection (WAL), schema init/migrations, auth & hashing
│   ├── ai_engine.py            # Live Groq model sync, subject prompts, JSON parser, batching/failover
│   └── handler.py              # ThreadingHTTPServer & AppHandler REST API + static file server
├── web/
│   ├── index.html              # Single-page app shell (Login, Admin & Student portals, Modals)
│   ├── styles.css              # Design tokens, Light/Dark themes, responsive & print styles
│   ├── app.js                  # Main UI controller (views, exam runner, AI studio, certificates)
│   └── js/
│       ├── i18n.js             # English & Daily Spoken Hindi translations + language switcher
│       ├── utils.js            # Shared state, API client, modals, toasts, lightbox, audit renderer
│       └── branding.js         # Global white-label branding, themes, clock, course/subject sync
├── assets/                     # Static icons / bundled media
├── config/                     # Runtime AI keys storage (ai_keys.json, outside DB backups)
├── database/                   # SQLite database file (exam.db)
├── certificates/               # Exported/generated certificate artifacts
├── images/                     # Image assets
└── reports/                    # Exported CSV reports
```
