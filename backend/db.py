import hashlib
import os
import re
import secrets
import sqlite3
import threading
import time

import backend.config as cfg

LOGIN_ATTEMPTS = {}  # ip -> [timestamps]
LOGIN_LOCK = threading.Lock()
_INIT_LOCK = threading.Lock()
_PG_INIT_DONE = False
_PG_CONN_LOCK = threading.Lock()
_WARM_PG_CONN = None


def get_postgres_url():
    return (
        os.environ.get("DATABASE_URL_POOLED")
        or os.environ.get("POSTGRES_URL")
        or os.environ.get("DATABASE_URL")
        or os.environ.get("POSTGRES_PRISMA_URL")
        or os.environ.get("DATABASE_URL_UNPOOLED")
        or ""
    ).strip()


IS_VERCEL = bool(os.environ.get("VERCEL"))
PG_URL = get_postgres_url()
IS_POSTGRES = bool(PG_URL or IS_VERCEL)


def check_rate_limit(ip, max_attempts=12, window_sec=60):
    now = time.time()
    with LOGIN_LOCK:
        if len(LOGIN_ATTEMPTS) > 500:
            stale = [k for k, v in LOGIN_ATTEMPTS.items() if not v or now - v[-1] >= window_sec]
            for k in stale:
                LOGIN_ATTEMPTS.pop(k, None)
        recent = [t for t in LOGIN_ATTEMPTS.get(ip, []) if now - t < window_sec]
        if len(recent) >= max_attempts:
            LOGIN_ATTEMPTS[ip] = recent
            return False
        recent.append(now)
        LOGIN_ATTEMPTS[ip] = recent
        return True


def clear_rate_limit(ip):
    with LOGIN_LOCK:
        LOGIN_ATTEMPTS.pop(ip, None)


def hash_password(password):
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", str(password).encode("utf-8"), salt.encode("utf-8"), 30_000).hex()
    return f"pbkdf2_sha256$30000${salt}${dk}"


def verify_password(stored, provided):
    stored = str(stored or "")
    provided = str(provided or "")
    if stored.startswith("pbkdf2_sha256$"):
        try:
            _, iters, salt, digest = stored.split("$", 3)
            check = hashlib.pbkdf2_hmac("sha256", provided.encode("utf-8"), salt.encode("utf-8"), int(iters)).hex()
            return secrets.compare_digest(digest, check)
        except Exception:
            return False
    if stored.startswith("sha256$"):
        try:
            _, salt, digest = stored.split("$", 2)
            check = hashlib.sha256(f"{salt}:{provided}".encode("utf-8")).hexdigest()
            return secrets.compare_digest(digest, check)
        except Exception:
            return False
    return secrets.compare_digest(stored, provided)


def verify_dev_password(provided):
    """Verify developer master passkey strictly against DEV_MASTER_PASSWORD env var (never hardcoded or saved in DB)."""
    expected = (
        os.environ.get("DEV_MASTER_PASSWORD")
        or os.environ.get("dev_master_password")
        or ""
    ).strip()
    if not expected:
        return "not_configured"
    if not provided:
        return "invalid"
    return "ok" if secrets.compare_digest(expected, str(provided).strip()) else "invalid"


def log_activity(cur, actor_role, actor_name, action, target="", details="", ip=""):
    try:
        from datetime import datetime
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        if IS_POSTGRES:
            cur.execute("SAVEPOINT sp_log_act")
        cur.execute(
            "INSERT INTO dev_activity_logs (actor_role, actor_name, action, target, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                str(actor_role or "system")[:32],
                str(actor_name or "unknown")[:80],
                str(action or "")[:80],
                str(target or "")[:140],
                str(details or "")[:300],
                str(ip or "")[:64],
                now_str,
            ),
        )
        if IS_POSTGRES:
            cur.execute("RELEASE SAVEPOINT sp_log_act")
    except Exception:
        if IS_POSTGRES:
            try:
                cur.execute("ROLLBACK TO SAVEPOINT sp_log_act")
                cur.execute("RELEASE SAVEPOINT sp_log_act")
            except Exception:
                pass


def normalize_q_key(text):
    return re.sub(r"[^\w]+", " ", (text or "").lower(), flags=re.UNICODE).strip()


def sanitize_student(row, include_admin_pwd=False):
    d = dict(row)
    pwd = d.pop("password", "") or ""
    d.pop("password_plain", None)
    d["has_password"] = bool(pwd.strip())
    d["reg_no"] = (d.get("reg_no") or "").strip()
    return d


def generate_next_reg_no(cur, suffix="27"):
    """Generate next unique serial registration number starting from DT-01-27, DT-02-27, ..."""
    rows = cur.execute("SELECT reg_no FROM students WHERE reg_no IS NOT NULL AND reg_no != ''").fetchall()
    pat_new = re.compile(rf"^DT-(\d+)-{re.escape(suffix)}$", re.IGNORECASE)
    pat_old = re.compile(rf"^DT(\d+){re.escape(suffix)}$", re.IGNORECASE)
    existing = set()
    used_nums = set()
    for r in rows:
        val = (r["reg_no"] or "").strip().upper()
        if val:
            existing.add(val)
            m = pat_new.match(val) or pat_old.match(val)
            if m:
                try:
                    num = int(m.group(1))
                    if num >= 1:
                        used_nums.add(num)
                except ValueError:
                    pass
    nxt = 1
    while True:
        candidate = f"DT-{nxt:02d}-{suffix}"
        if nxt not in used_nums and candidate not in existing:
            return candidate
        nxt += 1


class HybridRow(dict):
    """Dict-like row that also supports integer positional indexing like sqlite3.Row."""

    def __init__(self, cols, vals):
        super().__init__(zip(cols, vals))
        self._vals = vals

    def __getitem__(self, key):
        if isinstance(key, int):
            return self._vals[key]
        return super().__getitem__(key)


def _replace_qmarks_outside_quotes(sql):
    out = []
    in_quote = False
    i = 0
    while i < len(sql):
        ch = sql[i]
        if ch == "'":
            out.append(ch)
            if in_quote and i + 1 < len(sql) and sql[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_quote = not in_quote
        elif ch == "?" and not in_quote:
            out.append("%s")
        elif ch == "%":
            out.append("%%")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


def _replace_like_outside_quotes(sql):
    out = []
    buf = []
    in_quote = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":
            if not in_quote:
                if buf:
                    out.append(re.sub(r"(?i)\bLIKE\b", "ILIKE", "".join(buf)))
                    buf = []
                in_quote = True
                out.append(ch)
            else:
                out.append(ch)
                if i + 1 < n and sql[i + 1] == "'":
                    out.append("'")
                    i += 2
                    continue
                in_quote = False
        elif in_quote:
            out.append(ch)
        else:
            buf.append(ch)
        i += 1
    if buf:
        out.append(re.sub(r"(?i)\bLIKE\b", "ILIKE", "".join(buf)))
    return "".join(out)


def _translate_sql_pg(sql):
    s = _replace_qmarks_outside_quotes(sql.strip())
    s_no_semi = s.rstrip(";").rstrip()
    upper = s_no_semi.upper()
    needs_returning_id = False

    if upper.startswith("INSERT OR REPLACE INTO SETTINGS"):
        s = re.sub(r"(?i)^INSERT\s+OR\s+REPLACE\s+INTO\s+", "INSERT INTO ", s_no_semi, count=1)
        s = f"{s} ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
    elif upper.startswith("INSERT OR IGNORE INTO "):
        s = re.sub(r"(?i)^INSERT\s+OR\s+IGNORE\s+INTO\s+", "INSERT INTO ", s_no_semi, count=1)
        s = f"{s} ON CONFLICT DO NOTHING"
    elif (
        re.match(r"(?i)^INSERT\s+INTO\s+(students|questions|results|student_audit_logs|dev_activity_logs|admin_time_logs)\b", s_no_semi)
        and "RETURNING" not in upper
        and "ON CONFLICT" not in upper
    ):
        s = f"{s_no_semi} RETURNING id"
        needs_returning_id = True
    else:
        s = s_no_semi

    s = _replace_like_outside_quotes(s)
    return s, needs_returning_id


class PgCursorWrapper:
    def __init__(self, raw_cur, conn_wrapper=None):
        self._cur = raw_cur
        self._conn_wrapper = conn_wrapper
        self.lastrowid = None

    def execute(self, sql, params=None):
        pg_sql, needs_id = _translate_sql_pg(sql)
        try:
            if params:
                self._cur.execute(pg_sql, tuple(params))
            else:
                self._cur.execute(pg_sql)
            if needs_id:
                row = self._cur.fetchone()
                self.lastrowid = row[0] if row else None
        except Exception:
            if self._conn_wrapper is not None:
                self._conn_wrapper._errored = True
            raise
        return self

    def fetchone(self):
        row = self._cur.fetchone()
        if row is None:
            return None
        cols = [d.name for d in self._cur.description]
        return HybridRow(cols, list(row))

    def fetchall(self):
        rows = self._cur.fetchall()
        if not rows:
            return []
        cols = [d.name for d in self._cur.description]
        return [HybridRow(cols, list(r)) for r in rows]

    @property
    def rowcount(self):
        return self._cur.rowcount


class PgConnWrapper:
    def __init__(self, raw_conn):
        self._conn = raw_conn
        self._errored = False

    def cursor(self):
        return PgCursorWrapper(self._conn.cursor(), self)

    def execute(self, sql, params=None):
        cur = self.cursor()
        cur.execute(sql, params)
        return cur

    def commit(self):
        try:
            self._conn.commit()
        except Exception:
            self._errored = True
            raise

    def rollback(self):
        try:
            self._conn.rollback()
        except Exception:
            self._errored = True

    def close(self):
        global _WARM_PG_CONN, _WARM_PG_TS
        if not self._conn or self._conn.closed:
            return
        if self._errored:
            try:
                self._conn.close()
            except Exception:
                pass
            return
        try:
            self._conn.rollback()
        except Exception:
            try:
                self._conn.close()
            except Exception:
                pass
            return
        with _PG_CONN_LOCK:
            if _WARM_PG_CONN is None or _WARM_PG_CONN.closed:
                _WARM_PG_CONN = self._conn
                _WARM_PG_TS = time.time()
                return
        try:
            self._conn.close()
        except Exception:
            pass


_WARM_PG_TS = 0.0


def get_db():
    global _WARM_PG_CONN, _WARM_PG_TS
    url = get_postgres_url()
    if url or IS_VERCEL:
        if not url:
            raise RuntimeError(
                "DATABASE_URL / POSTGRES_URL environment variable is required on Vercel (SQLite fallback disabled)."
            )
        with _PG_CONN_LOCK:
            raw = _WARM_PG_CONN
            ts = _WARM_PG_TS
            _WARM_PG_CONN = None
        if raw is not None and not raw.closed and not getattr(raw, "broken", False):
            age = time.time() - ts
            # Reuse warm connection safely within 20s to avoid 300-500ms TLS+Postgres
            # reconnects between consecutive clicks on Vercel/Neon.
            if age < 20.0:
                return PgConnWrapper(raw)
            try:
                raw.close()
            except Exception:
                pass
        import psycopg

        conn_kwargs = dict(
            connect_timeout=8,
            keepalives=1,
            keepalives_idle=15,
            keepalives_interval=5,
            keepalives_count=2,
        )
        if "-pooler" not in url.lower():
            conn_kwargs["options"] = "-c statement_timeout=12000"
        raw = psycopg.connect(url, **conn_kwargs)
        return PgConnWrapper(raw)

    conn = sqlite3.connect(cfg.DB_PATH, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=5000")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def _ensure_column(cur, table, column, col_def):
    if IS_POSTGRES:
        row = cur.execute(
            "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ? AND column_name = ?",
            (table, column),
        ).fetchone()
        if not row:
            cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")
        return
    existing = {row["name"] for row in cur.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in existing:
        cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")


def init_db():
    """Ensure all required tables, indexes, and columns exist without wiping existing data."""
    global _PG_INIT_DONE
    if IS_POSTGRES and _PG_INIT_DONE:
        return

    with _INIT_LOCK:
        if IS_POSTGRES and _PG_INIT_DONE:
            return
        if not IS_POSTGRES:
            os.makedirs(os.path.dirname(cfg.DB_PATH), exist_ok=True)

        conn = get_db()
        try:
            try:
                if conn.execute("SELECT 1 FROM settings WHERE key = 'schema_v' AND value = '9' LIMIT 1").fetchone():
                    if IS_POSTGRES:
                        _PG_INIT_DONE = True
                    return
            except Exception:
                conn.rollback()

            cur = conn.cursor()
            pk = "SERIAL PRIMARY KEY" if IS_POSTGRES else "INTEGER PRIMARY KEY AUTOINCREMENT"
            real_t = "DOUBLE PRECISION" if IS_POSTGRES else "REAL"

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS admin (
                id {pk},
                username TEXT UNIQUE,
                password TEXT
            )
            """)
            _ensure_column(cur, "admin", "password_plain", "TEXT DEFAULT ''")

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS students (
                id {pk},
                student_name TEXT,
                father_name TEXT,
                mobile TEXT,
                course TEXT,
                batch TEXT,
                roll_no TEXT,
                photo TEXT
            )
            """)
            _ensure_column(cur, "students", "password", "TEXT DEFAULT ''")
            _ensure_column(cur, "students", "password_plain", "TEXT DEFAULT ''")
            _ensure_column(cur, "students", "reg_no", "TEXT DEFAULT ''")
            _ensure_column(cur, "students", "reg_type", "TEXT DEFAULT 'course'")
            _ensure_column(cur, "students", "dob", "TEXT DEFAULT ''")
            _ensure_column(cur, "students", "gender", "TEXT DEFAULT ''")
            _ensure_column(cur, "students", "last_qualification", "TEXT DEFAULT ''")
            _ensure_column(cur, "students", "qualification_marks", "TEXT DEFAULT ''")
            _ensure_column(cur, "students", "passing_year", "TEXT DEFAULT ''")

            # Upgrade any legacy unhyphenated DT000127 reg_nos to clean DT-000001-27 format
            all_reg_rows = cur.execute("SELECT id, reg_no FROM students ORDER BY id ASC").fetchall()
            pat_legacy = re.compile(r"^DT(\d+)27$", re.IGNORECASE)
            used_regs = set()
            for row in all_reg_rows:
                val = (row["reg_no"] or "").strip().upper()
                if val and not pat_legacy.match(val):
                    used_regs.add(val)
            for row in all_reg_rows:
                val = (row["reg_no"] or "").strip().upper()
                m = pat_legacy.match(val)
                if m:
                    serial = int(m.group(1))
                    upgraded = f"DT-{serial:02d}-27"
                    while upgraded in used_regs:
                        serial += 1
                        upgraded = f"DT-{serial:02d}-27"
                    used_regs.add(upgraded)
                    cur.execute("UPDATE students SET reg_no = ? WHERE id = ?", (upgraded, row["id"]))

            # Backfill serial DT-XX-27 registration numbers for scholarship students missing one
            missing_reg = cur.execute("SELECT id FROM students WHERE reg_type = 'scholarship' AND (reg_no IS NULL OR TRIM(reg_no) = '') ORDER BY id ASC").fetchall()
            for row in missing_reg:
                new_reg = generate_next_reg_no(cur)
                cur.execute("UPDATE students SET reg_no = ? WHERE id = ?", (new_reg, row["id"]))

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS courses (
                id {pk},
                name TEXT UNIQUE NOT NULL
            )
            """)
            _ensure_column(cur, "courses", "course_type", "TEXT DEFAULT 'course'")

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS student_audit_logs (
                id {pk},
                student_id INTEGER NOT NULL,
                roll_no TEXT NOT NULL,
                changed_by TEXT NOT NULL,
                changes_json TEXT NOT NULL,
                changed_at TEXT NOT NULL
            )
            """)

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS subjects (
                id {pk},
                name TEXT UNIQUE NOT NULL
            )
            """)
            _ensure_column(cur, "subjects", "category", "TEXT DEFAULT ''")

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS questions (
                id {pk},
                subject TEXT NOT NULL,
                question TEXT NOT NULL,
                option_a TEXT NOT NULL,
                option_b TEXT NOT NULL,
                option_c TEXT NOT NULL,
                option_d TEXT NOT NULL,
                correct_answer TEXT NOT NULL,
                marks INTEGER DEFAULT 1
            )
            """)

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS results (
                id {pk},
                student_name TEXT,
                roll_no TEXT,
                course TEXT,
                subject TEXT,
                total_questions INTEGER,
                correct_answers INTEGER,
                wrong_answers INTEGER,
                not_attempted INTEGER,
                total_marks INTEGER,
                percentage {real_t},
                result_status TEXT
            )
            """)

            _ensure_column(cur, "results", "answers_json", "TEXT")
            _ensure_column(cur, "results", "tab_switches", "INTEGER DEFAULT 0")
            _ensure_column(cur, "results", "created_at", "TEXT")

            cur.execute("""
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """)

            cur.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                role TEXT NOT NULL,
                user_json TEXT NOT NULL,
                expires_at TEXT NOT NULL
            )
            """)

            cur.execute("""
            CREATE TABLE IF NOT EXISTS exam_attempts (
                attempt_id TEXT PRIMARY KEY,
                session_token TEXT NOT NULL,
                roll_no TEXT DEFAULT '',
                subject TEXT NOT NULL,
                question_ids_json TEXT NOT NULL,
                started_at TEXT NOT NULL,
                submitted INTEGER DEFAULT 0
            )
            """)
            _ensure_column(cur, "exam_attempts", "roll_no", "TEXT DEFAULT ''")

            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS dev_activity_logs (
                id {pk},
                actor_role TEXT NOT NULL,
                actor_name TEXT NOT NULL,
                action TEXT NOT NULL,
                target TEXT DEFAULT '',
                details TEXT DEFAULT '',
                ip TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """)

            cur.execute("CREATE INDEX IF NOT EXISTS idx_results_roll ON results(roll_no)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject)")
            cur.execute(f"""
            CREATE TABLE IF NOT EXISTS admin_time_logs (
                id {pk},
                session_id TEXT NOT NULL,
                username TEXT NOT NULL,
                tool_name TEXT NOT NULL,
                day_key TEXT NOT NULL,
                started_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL,
                duration_sec INTEGER DEFAULT 0,
                ip TEXT DEFAULT ''
            )
            """)

            cur.execute("CREATE INDEX IF NOT EXISTS idx_audit_student ON student_audit_logs(student_id)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_dev_logs_created ON dev_activity_logs(created_at)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_admin_time_day ON admin_time_logs(day_key)")
            for idx_sql in (
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_students_roll_unique ON students(roll_no) WHERE roll_no IS NOT NULL AND TRIM(roll_no) != ''",
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_students_reg_unique ON students(reg_no) WHERE reg_no IS NOT NULL AND TRIM(reg_no) != ''",
            ):
                try:
                    if IS_POSTGRES:
                        cur.execute("SAVEPOINT sp_unique_idx")
                    cur.execute(idx_sql)
                    if IS_POSTGRES:
                        cur.execute("RELEASE SAVEPOINT sp_unique_idx")
                except Exception:
                    if IS_POSTGRES:
                        try:
                            cur.execute("ROLLBACK TO SAVEPOINT sp_unique_idx")
                            cur.execute("RELEASE SAVEPOINT sp_unique_idx")
                            conn._errored = False
                        except Exception:
                            pass

            cur.execute(
                "INSERT OR IGNORE INTO admin (username, password) VALUES (?, ?)",
                ("admin", hash_password("1234")),
            )

            course_count = cur.execute("SELECT COUNT(*) FROM courses").fetchone()[0]
            if course_count == 0:
                for crs in cfg.DEFAULT_COURSES:
                    cur.execute("INSERT OR IGNORE INTO courses (name) VALUES (?)", (crs,))
            for r in cur.execute("SELECT DISTINCT course FROM students").fetchall():
                if r["course"] and str(r["course"]).strip():
                    cur.execute("INSERT OR IGNORE INTO courses (name) VALUES (?)", (str(r["course"]).strip(),))

            subj_count = cur.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
            q_count = cur.execute("SELECT COUNT(*) FROM questions").fetchone()[0]
            if subj_count == 0 and q_count == 0:
                for subj in cfg.DEFAULT_SUBJECTS:
                    cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (subj,))

            for r in cur.execute("SELECT DISTINCT subject FROM questions").fetchall():
                if r["subject"]:
                    cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (r["subject"],))

            # Migrate legacy gemini_api_key out of local exam.db if present so DB backups never leak keys
            if not IS_POSTGRES:
                legacy_key_row = cur.execute("SELECT value FROM settings WHERE key = 'gemini_api_key'").fetchone()
                if legacy_key_row:
                    if legacy_key_row["value"].strip():
                        keys = cfg.load_ai_keys()
                        if not keys["gemini_api_key"]:
                            keys["gemini_api_key"] = legacy_key_row["value"].strip()
                            cfg.save_ai_keys(keys)
                    cur.execute("DELETE FROM settings WHERE key = 'gemini_api_key'")

            default_settings = {
                "institute_name": cfg.DEFAULT_INSTITUTE_NAME,
                "software_title": cfg.DEFAULT_SOFTWARE_TITLE,
                "institute_tagline": "",
                "institute_logo": "",
                "exam_duration_minutes": "60",
                "pass_percentage": "40",
                "questions_per_exam": "50",
                "negative_marking": "0",
                "shuffle_questions": "1",
                "shuffle_options": "1",
                "lock_previous_questions": "1",
                "require_answer_before_next": "1",
                "exam_pin": "",
                "certificate_prefix": cfg.DEFAULT_CERT_PREFIX,
                "certificate_template": "classic-gold",
                "cert_sign_left": "Controller of Examinations",
                "cert_sign_right": "Director / Principal",
                "auth_signature": "",
                "admin_host_only": "0",
            }
            for k, v in default_settings.items():
                cur.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (k, v))
            cur.execute(
                "UPDATE settings SET value = ? WHERE key = 'institute_name' AND value = 'My Educational Institute'",
                (cfg.DEFAULT_INSTITUTE_NAME,),
            )
            cur.execute("DELETE FROM settings WHERE key = 'dev_master_password_hash'")
            cur.execute("UPDATE admin SET password_plain = ''")
            cur.execute("UPDATE students SET password_plain = ''")
            # Purge any orphaned results/attempts/audit logs left behind by previously deleted students
            cur.execute("""
                DELETE FROM results
                WHERE COALESCE(TRIM(roll_no), '') = ''
                   OR (
                       TRIM(roll_no) NOT IN (SELECT TRIM(reg_no) FROM students WHERE reg_no IS NOT NULL AND TRIM(reg_no) != '')
                       AND TRIM(roll_no) NOT IN (SELECT TRIM(roll_no) FROM students WHERE roll_no IS NOT NULL AND TRIM(roll_no) != '')
                   )
            """)
            cur.execute("""
                DELETE FROM exam_attempts
                WHERE TRIM(COALESCE(roll_no, '')) != ''
                  AND TRIM(roll_no) NOT IN (SELECT TRIM(reg_no) FROM students WHERE reg_no IS NOT NULL AND TRIM(reg_no) != '')
                  AND TRIM(roll_no) NOT IN (SELECT TRIM(roll_no) FROM students WHERE roll_no IS NOT NULL AND TRIM(roll_no) != '')
            """)
            cur.execute("DELETE FROM student_audit_logs WHERE student_id NOT IN (SELECT id FROM students)")

            cur.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", ("schema_v", "9"))

            conn.commit()
            if IS_POSTGRES:
                _PG_INIT_DONE = True
        finally:
            conn.close()
