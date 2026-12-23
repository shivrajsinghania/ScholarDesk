# DIGITAL TECH — Computer Training Centre (Exam & Student Suite)

An online-first & offline-capable MCQ examination, multi-stream academic & IT question bank, student management, PAN/CR80 PVC ID card, AI question studio, and certificate publishing web application (with installable **PWA** support) powered by a lightweight **Python HTTP backend** (`PostgreSQL` in cloud production / `SQLite` in local VS Code dev) and a **vanilla HTML/CSS/ES-Module** frontend.

---

## Key Features

### 1. Online Portal + Installable PWA
- **Two-Portal Gateway (`/`)**: Displays **Digital Tech — Computer Training Centre** branding with dedicated **Institute Login** (`/admin` / `/institute`) and **Student Login** (`/student`) options.
- **Progressive Web App (PWA)**: Includes `web/manifest.json`, `web/sw.js` (fast static shell caching with live API pass-through), and custom square Digital Tech icons (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`).
- **Instant Theme Switching**: Light, Dark, and System theme support across both portals.

### 2. Cloud PostgreSQL + Offline Local Mode
- **Hosted Production (Vercel + Neon PostgreSQL)**: Reads `DATABASE_URL_POOLED` / `DATABASE_URL` / `POSTGRES_URL` via `psycopg` with warm connection pooling and fast-path startup checks. When running on Vercel (`VERCEL=1`), SQLite fallback is strictly disabled.
- **Offline / Local VS Code Development (`server.py`)**: Automatically loads local `.env` / `.env.local` files (ignored by Git) if present, and uses local `database/exam.db` (SQLite WAL mode) whenever no Postgres URL or `VERCEL` env var is set.

### 3. Multi-Stream Question Bank (Computer / IT, Academic / Matric & GK)
- **Stream Organization (`subjects.category`)**: Filter and manage subjects cleanly across **All Streams**, **Computer / IT**, **Academic / Matric** (Class 9–12 & Foundation), and **GK & Current Affairs**, each with tailored card themes and icons.
- **Notebook-Style Math, Science & Inline Graph Formatting (`web/js/math-format.js`)**:
  - Offline, XSS-safe rendering of notebook-style stacked fractions (e.g., `(1/3)`), superscripts & subscripts (`x^2`, `H2O`, `CO2`), roots, Greek letters, and chemical arrows.
  - **4-Tab Symbol Picker** inside the Question Modal (**Math**, **Science & Units**, **Fractions & Powers**, **Graphs & Charts**) with a **Live Student Preview** showing exactly how students will see the question and options.
  - **Inline SVG Diagrams**: Supports embedded `[pie:...]`, `[bar:...]`, and `[graph:...]` tags for math, statistics, and science questions with zero external dependencies.
- **AI Question Studio & File Extractor (BYOK)**: Supports **Google Gemini** and **Groq** (API keys loaded from `config/ai_keys.json` locally or `GEMINI_API_KEY` / `GROQ_API_KEY` env vars in cloud), with 15-question batching, cross-batch deduplication (`normalize_q_key`), Image/PDF/TXT extraction, and automatic notebook-equation & inline-graph generation when appropriate.
- Fast keyboard entry (`Ctrl+Enter`) and CSV bulk import/export.

### 4. Student Profiles, Audit Trail & PAN-Size PVC ID Cards
- Register, search, edit, inspect profile/photo (click-to-zoom lightbox), and delete students across both IT and Academic courses (`Class 9`–`Class 12`, `Foundation`, `Competitive / SSC`, `DCA`, `ADCA`, `MDCA`, `Python`, `Tally Prime`, `Web Development`).
- **Student Profile & ID Card Modal**: Toggle between **Profile & Exam History** and **Student ID Card**.
  - Supports **Front / Back / Interactive 3D View**, **PAN/CR80 PVC size (`85.6 mm × 54.0 mm`)** and **Student Large (`105.0 mm × 68.0 mm`)**, ISO 9001:2015 seal, institute address & helpline, and `Ctrl+P` / direct print sandbox.
  - **Authorized Signature Studio**: Upload, auto-crop, ink-enhance (Blue/Black/Original), rotate, tilt-straighten, and save either as default or per-student signature.
- Every self-service profile edit is logged to `student_audit_logs`.

### 5. Anti-Cheat Exam Engine & Official Certificates
- Server-side scoring (`exam_attempts`), question & option shuffling, negative marking, lock-previous-question rules, accidental-skip guard, and tab-switch tracking.
- **Grade System**: `<30% = E`, `30–<45% = D`, `45–<60% = C`, `60–<75% = B`, `≥75% = A` with division calculation.
- **Multi-Theme Certificates**: Classic Royal Gold, Executive Indigo, and Academic Heritage Emerald with dynamic subject/course rendering based on the attempted exam, Front / Back / 3D preview, and sandboxed `Ctrl+P` PDF/print output.

---

## Quick Start

### 1. Local Development (VS Code / Offline Lab Mode)
Requires **Python 3.10+** (zero third-party `pip` packages needed for local SQLite mode):

```bash
python python_files/main.py
```

Or run the web server directly:

```bash
python server.py
```

- Opens `http://127.0.0.1:5000/` using local `database/exam.db`.
- Pass `--web` (or set `HEADLESS=1`) to start without auto-opening a browser window.
- Other PCs on the same Wi-Fi/LAN can connect via `http://<HOST_LAN_IP>:5000/` when running offline.
- Optional local environment variables (such as `GEMINI_API_KEY` or `GROQ_API_KEY`) can be placed in a local `.env` file in the project root.

> **Default Initial Admin Credentials**: `admin` / `1234` — change immediately under **Exam Settings → Change Admin Password**.

### 2. Vercel + Neon PostgreSQL Deployment
- `vercel.json` serves `web/` via CDN (`"outputDirectory": "web"`), rewrites `/admin`, `/student`, `/institute`, `/login` to `/index.html`, and routes `/api/*` to `api/index.py` (installing `psycopg[binary]` from `requirements.txt`).
- Set `DATABASE_URL_POOLED` (and/or `DATABASE_URL`) in Vercel **Environment Variables** (plus optional `GEMINI_API_KEY` / `GROQ_API_KEY`), then push to `main` on GitHub for automatic deployment.

---

## Project Structure

```text
.
├── api/
│   └── index.py                # Vercel Serverless Python entrypoint (wraps AppHandler)
├── backend/
│   ├── __init__.py
│   ├── ai_engine.py            # Gemini & Groq MCQ generation, math/graph prompts & file extraction
│   ├── config.py               # Paths, .env loader, defaults, AI key loader
│   ├── db.py                   # PostgreSQL (Neon) + local SQLite (VS Code) data layer
│   └── handler.py              # REST API & static file HTTP handler
├── web/
│   ├── assets/                 # Digital Tech logo & PWA icons (192px, 512px, apple-touch)
│   ├── js/
│   │   ├── banner-card.js      # Promotional & institute banner card renderer
│   │   ├── branding.js         # Digital Tech branding, ISO badge, theme & dropdown sync
│   │   ├── cert-templates.js   # Multi-theme official certificate templates
│   │   ├── i18n.js             # UI text dictionary
│   │   ├── illustrations.js    # Offline SVG illustrations & IT/Academic/GK subject themes
│   │   ├── math-format.js      # Offline notebook fractions, math/science symbols & inline SVG graphs
│   │   ├── mobile-gestures.js  # Touch navigation & mobile UX helpers
│   │   ├── offline.js          # Offline sync queue & connectivity banner
│   │   ├── signature.js        # Signature Studio image processor & PAN-size ID card renderer
│   │   └── utils.js            # Auth state, fetch wrapper, lightbox, image compression
│   ├── app.js                  # SPA controller, portal routing, exam runner, print sandbox
│   ├── index.html              # Portal gateway, Student & Institute shells, modals
│   ├── manifest.json           # PWA manifest
│   ├── styles.css              # Responsive Light/Dark themes, 3D cards, @media print rules
│   └── sw.js                   # PWA service worker
├── server.py                   # Local HTTP server entrypoint
├── requirements.txt            # Python dependencies for Vercel (psycopg[binary])
├── vercel.json                 # Vercel static + serverless Python routing config
├── README.md
└── ARCHITECTURE.md
```
