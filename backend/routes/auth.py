"""Auth, health, branding, student login/register, and developer vault routes."""

import json
import os
import re
import secrets
from datetime import datetime, timedelta

import backend.config as cfg
import backend.db as db
from backend.routes.helpers import _DEFAULT_ADMIN_HASH_CACHE, _safe_int, find_duplicate_student


def handle_health(handler, path):
    if path == "/api/health":
        build_id = (
            os.environ.get("VERCEL_GIT_COMMIT_SHA", "")[:8]
            or os.environ.get("VERCEL_DEPLOYMENT_ID", "")[:12]
            or ""
        ).strip()
        if not build_id:
            try:
                mtimes = [
                    int(os.path.getmtime(os.path.join(cfg.WEB_DIR, fn)))
                    for fn in ("index.html", "app.js", "styles.css")
                    if os.path.isfile(os.path.join(cfg.WEB_DIR, fn))
                ]
                build_id = f"local-{max(mtimes) if mtimes else 0}"
            except Exception:
                build_id = "local"
        commit_msg = os.environ.get("VERCEL_GIT_COMMIT_MESSAGE", "").strip().splitlines()[0][:80] if os.environ.get("VERCEL_GIT_COMMIT_MESSAGE", "").strip() else ""
        handler._send_json(200, {"ok": True, "service": "digital-tech", "build_id": build_id, "commit_msg": commit_msg})
        return True
    return False


def handle_get(handler, path, query, conn, cur):
    if path == "/api/dev/overview":
        if not handler._require_role(conn, "developer"):
            return True
        keys = cfg.load_ai_keys()
        admins = [
            {"id": r["id"], "username": r["username"]}
            for r in cur.execute("SELECT id, username FROM admin ORDER BY id ASC").fetchall()
        ]
        sessions_rows = cur.execute("SELECT role, user_json, expires_at FROM sessions ORDER BY expires_at DESC LIMIT 50").fetchall()
        active_sessions = []
        for sr in sessions_rows:
            try:
                u = json.loads(sr["user_json"] or "{}")
            except Exception:
                u = {}
            active_sessions.append({"role": sr["role"], "user": u, "expires_at": sr["expires_at"]})
        logs = [dict(r) for r in cur.execute("SELECT id, actor_role, actor_name, action, target, details, ip, created_at FROM dev_activity_logs ORDER BY id DESC LIMIT 200").fetchall()]
        time_logs = [dict(r) for r in cur.execute("SELECT id, session_id, username, tool_name, day_key, started_at, last_seen_at, duration_sec, ip FROM admin_time_logs ORDER BY id DESC LIMIT 200").fetchall()]

        # Aggregate daily admin usage (total time + per-tool breakdown per day)
        daily_map = {}
        for tl in time_logs:
            dk = tl["day_key"]
            entry = daily_map.setdefault(dk, {"day_key": dk, "total_sec": 0, "tools": {}, "sessions": set(), "entries": 0})
            dur = int(tl.get("duration_sec") or 0)
            entry["total_sec"] += dur
            tname = tl.get("tool_name") or "Dashboard"
            entry["tools"][tname] = entry["tools"].get(tname, 0) + dur
            entry["sessions"].add(tl.get("session_id") or "")
            entry["entries"] += 1
        daily_usage = []
        for dk in sorted(daily_map.keys(), reverse=True):
            e = daily_map[dk]
            daily_usage.append({
                "day_key": dk,
                "total_sec": e["total_sec"],
                "tools": e["tools"],
                "sessions_count": len(e["sessions"]),
                "entries": e["entries"],
            })
        today_key = datetime.now().strftime("%Y-%m-%d")
        today_sec = daily_map.get(today_key, {}).get("total_sec", 0)

        handler._send_json(200, {
            "stats": {
                "db_engine": "PostgreSQL (Neon)" if db.IS_POSTGRES else "SQLite (Local)",
                "sessions": len(active_sessions),
                "today_admin_sec": today_sec,
                "total_logs": len(logs),
                "total_time_logs": len(time_logs),
                "has_gemini_key": bool(keys.get("gemini_api_key")),
                "has_groq_key": bool(keys.get("groq_api_key")),
                "gemini_preview": (keys.get("gemini_api_key", "")[:6] + "..." + keys.get("gemini_api_key", "")[-4:]) if len(keys.get("gemini_api_key", "")) > 10 else ("Set" if keys.get("gemini_api_key") else "Not Set"),
                "groq_preview": (keys.get("groq_api_key", "")[:6] + "..." + keys.get("groq_api_key", "")[-4:]) if len(keys.get("groq_api_key", "")) > 10 else ("Set" if keys.get("groq_api_key") else "Not Set"),
            },
            "admins": admins,
            "sessions": active_sessions,
            "daily_usage": daily_usage,
            "time_logs": time_logs,
            "logs": logs,
        })
        return True

    if path == "/api/branding":
        settings = {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM settings").fetchall()}
        adm_row = cur.execute("SELECT password FROM admin WHERE username = 'admin'").fetchone()
        adm_hash = adm_row["password"] if adm_row else ""
        if adm_hash and _DEFAULT_ADMIN_HASH_CACHE["hash"] == adm_hash:
            is_default_admin = _DEFAULT_ADMIN_HASH_CACHE["is_default"]
        else:
            is_default_admin = bool(adm_hash and db.verify_password(adm_hash, "1234"))
            _DEFAULT_ADMIN_HASH_CACHE["hash"] = adm_hash
            _DEFAULT_ADMIN_HASH_CACHE["is_default"] = is_default_admin
        handler._send_json(200, {
            "institute_name": settings.get("institute_name", cfg.DEFAULT_INSTITUTE_NAME),
            "software_title": settings.get("software_title", cfg.DEFAULT_SOFTWARE_TITLE),
            "institute_tagline": settings.get("institute_tagline", ""),
            "institute_logo": settings.get("institute_logo", ""),
            "certificate_prefix": settings.get("certificate_prefix", cfg.DEFAULT_CERT_PREFIX),
            "certificate_template": settings.get("certificate_template", "classic-gold"),
            "cert_sign_left": settings.get("cert_sign_left", "Controller of Examinations"),
            "cert_sign_right": settings.get("cert_sign_right", "Director / Principal"),
            "auth_signature": settings.get("auth_signature", ""),
            "requires_exam_pin": bool(settings.get("exam_pin", "").strip()),
            "admin_host_only": settings.get("admin_host_only", "0") == "1",
            "is_default_admin": is_default_admin,
            "lan_url": handler._public_url(),
        })
        return True

    if path == "/api/public/next-reg-no":
        handler._send_json(200, {"reg_no": db.generate_next_reg_no(cur)})
        return True
    return False


def handle_post(handler, path, data, conn, cur, client_ip, raw_ip):
    if path == "/api/dev/login":
        if not db.check_rate_limit(f"dev:{client_ip}", max_attempts=6, window_sec=60):
            handler._send_json(429, {"error": "ERR_RATE_THROTTLE (0x0029): Runtime retry limit exceeded."})
            return True
        passkey = str(data.get("passkey", "")).strip()
        status = db.verify_dev_password(passkey)
        if status == "not_configured":
            handler._send_json(503, {"error": "ERR_ENV_BINDING_NULL (0x0053): Module runtime unavailable."})
            return True
        if status == "ok":
            db.clear_rate_limit(f"dev:{client_ip}")
            token = handler._create_session(conn, "developer", {"username": "developer"})
            db.log_activity(cur, "developer", "Developer", "DEV_LOGIN", "Vault", "Developer unlocked hidden panel", client_ip)
            conn.commit()
            handler._send_json(200, {"ok": True, "token": token, "role": "developer"})
        else:
            db.log_activity(cur, "system", "Unknown", "DEV_LOGIN_FAILED", "Vault", "Invalid developer passkey attempt", client_ip)
            conn.commit()
            handler._send_json(401, {"error": "ERR_CHECKSUM_MISMATCH (0x0041): Unable to hydrate chunk state."})
        return True

    if path == "/api/dev/logout":
        tok = handler._get_token() or str(data.get("token", "")).strip()
        if tok:
            cur.execute("DELETE FROM sessions WHERE token = ? AND role = 'developer'", (tok,))
            conn.commit()
        handler._send_json(200, {"ok": True})
        return True

    if path == "/api/dev/admin-credentials":
        if not handler._require_role(conn, "developer"):
            return True
        admin_id = data.get("id")
        new_user = str(data.get("username", "")).strip()
        new_pwd = str(data.get("password", "")).strip()
        if not new_user:
            handler._send_json(400, {"error": "Admin username is required."})
            return True
        target_id = admin_id
        if not target_id:
            row = cur.execute("SELECT id FROM admin ORDER BY id ASC LIMIT 1").fetchone()
            target_id = row["id"] if row else None
        if target_id:
            if new_pwd:
                cur.execute(
                    "UPDATE admin SET username = ?, password = ?, password_plain = '' WHERE id = ?",
                    (new_user, db.hash_password(new_pwd), target_id),
                )
            else:
                cur.execute("UPDATE admin SET username = ? WHERE id = ?", (new_user, target_id))
        db.log_activity(cur, "developer", "Developer", "ADMIN_CRED_UPDATE", new_user, "Updated admin credentials" + (" (password changed)" if new_pwd else ""), client_ip)
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True

    if path == "/api/admin/activity-ping":
        sess = handler._require_role(conn, "admin")
        if not sess:
            return True
        tool_name = str(data.get("tool", "Dashboard")).strip()[:60] or "Dashboard"
        elapsed = _safe_int(data.get("elapsed_sec"), default=0, min_v=0, max_v=120)
        uname = sess["user"].get("username", "admin")
        sid = (sess.get("token") or "")[:16]
        now_dt = datetime.now()
        now_str = now_dt.strftime("%Y-%m-%d %H:%M:%S")
        day_key = now_dt.strftime("%Y-%m-%d")
        existing = cur.execute(
            "SELECT id, duration_sec FROM admin_time_logs WHERE session_id = ? AND tool_name = ? AND day_key = ? ORDER BY id DESC LIMIT 1",
            (sid, tool_name, day_key),
        ).fetchone()
        if existing:
            new_dur = int(existing["duration_sec"] or 0) + elapsed
            cur.execute(
                "UPDATE admin_time_logs SET last_seen_at = ?, duration_sec = ?, ip = ? WHERE id = ?",
                (now_str, new_dur, client_ip, existing["id"]),
            )
        else:
            cur.execute(
                "INSERT INTO admin_time_logs (session_id, username, tool_name, day_key, started_at, last_seen_at, duration_sec, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (sid, uname, tool_name, day_key, now_str, now_str, elapsed, client_ip),
            )
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True

    if path == "/api/login":
        if not db.check_rate_limit(client_ip, max_attempts=8, window_sec=60):
            handler._send_json(429, {"error": "Too many login attempts. Please wait 60 seconds."})
            return True

        username = str(data.get("username", "")).strip()
        password = str(data.get("password", "")).strip()
        user = cur.execute(
            "SELECT id, username, password FROM admin WHERE username = ?",
            (username,),
        ).fetchone()
        if user and db.verify_password(user["password"], password):
            db.clear_rate_limit(client_ip)
            stored_pwd = user["password"] or ""
            if not stored_pwd.startswith(("pbkdf2_sha256$", "sha256$")):
                cur.execute("UPDATE admin SET password = ?, password_plain = '' WHERE id = ?", (db.hash_password(password), user["id"]))
            token = handler._create_session(conn, "admin", {"username": user["username"]})
            db.log_activity(cur, "admin", user["username"], "ADMIN_LOGIN", "Portal", "Admin signed in", client_ip)
            conn.commit()
            handler._send_json(200, {"ok": True, "token": token, "role": "admin", "username": user["username"]})
        else:
            db.log_activity(cur, "admin", username or "unknown", "ADMIN_LOGIN_FAILED", "Portal", "Invalid password", client_ip)
            conn.commit()
            handler._send_json(401, {"error": "Invalid admin username or password"})
        return True

    if path == "/api/student-login":
        if not db.check_rate_limit(client_ip, max_attempts=120):
            handler._send_json(429, {"error": "Too many login attempts. Please wait 60 seconds."})
            return True
        login_id = str(data.get("reg_no") or data.get("roll_no") or "").strip().upper()
        password = str(data.get("password", "")).strip()
        pwd_digits = re.sub(r"\D+", "", password)
        pin = str(data.get("exam_pin", "")).strip()
        pin_row = cur.execute("SELECT value FROM settings WHERE key = 'exam_pin'").fetchone()
        required_pin = pin_row["value"].strip() if pin_row else ""

        if required_pin and not secrets.compare_digest(required_pin, pin):
            handler._send_json(401, {"error": "Invalid Exam Access PIN"})
            return True
        if not login_id:
            handler._send_json(400, {"error": "Please enter your Registration ID."})
            return True

        stu = cur.execute(
            "SELECT * FROM students WHERE UPPER(TRIM(reg_no)) = ? OR UPPER(TRIM(roll_no)) = ?",
            (login_id, login_id),
        ).fetchone()
        if not stu:
            handler._send_json(404, {"error": f"No student registered with Registration ID '{login_id}'"})
            return True

        stu_mobile_digits = re.sub(r"\D+", "", str(stu["mobile"] or ""))
        stored_pwd = (stu["password"] or "").strip()
        matched = False
        if pwd_digits and stu_mobile_digits and secrets.compare_digest(stu_mobile_digits, pwd_digits):
            matched = True
        elif stored_pwd and password and (db.verify_password(stored_pwd, password) or (pwd_digits and db.verify_password(stored_pwd, pwd_digits))):
            matched = True
        if not matched:
            handler._send_json(401, {"error": "Invalid Registration ID or Password"})
            return True

        stu_dict = db.sanitize_student(stu)
        token = handler._create_session(conn, "student", stu_dict)
        handler._send_json(200, {"ok": True, "token": token, "role": "student", "student": stu_dict})
        return True

    if path == "/api/student-register":
        if not db.check_rate_limit(client_ip, max_attempts=120):
            handler._send_json(429, {"error": "Too many attempts. Please wait 60 seconds."})
            return True
        name = str(data.get("student_name", "")).strip()
        father = str(data.get("father_name", "")).strip()
        mobile = str(data.get("mobile", "")).strip()
        course = str(data.get("course", "")).strip()
        batch = str(data.get("batch", "")).strip()
        roll_no = str(data.get("roll_no", "")).strip()
        reg_type = str(data.get("reg_type", "course")).strip().lower()
        if reg_type not in ("course", "scholarship"):
            reg_type = "course"
        dob = str(data.get("dob", "")).strip()
        gender = str(data.get("gender", "")).strip()
        last_qualification = str(data.get("last_qualification", "")).strip()
        qualification_marks = str(data.get("qualification_marks", "")).strip()
        passing_year = str(data.get("passing_year", "")).strip()
        if reg_type != "scholarship":
            last_qualification = qualification_marks = passing_year = ""
        mobile_digits = re.sub(r"\D+", "", mobile)
        photo = str(data.get("photo", "")).strip()
        pin = str(data.get("exam_pin", "")).strip()

        pin_row = cur.execute("SELECT value FROM settings WHERE key = 'exam_pin'").fetchone()
        required_pin = pin_row["value"].strip() if pin_row else ""
        if required_pin and not secrets.compare_digest(required_pin, pin):
            handler._send_json(401, {"error": "Invalid Exam Access PIN"})
            return True
        if len(photo) > 2_000_000:
            handler._send_json(400, {"error": "Photo is too large (max ~1.5 MB)."})
            return True
        if not all([name, father, mobile, course]):
            handler._send_json(400, {"error": "Please fill all required fields."})
            return True
        if reg_type == "scholarship" and not all([dob, gender, last_qualification, qualification_marks, passing_year]):
            handler._send_json(400, {"error": "Please fill all Scholarship details (DOB, Gender, Last Qualification, Marks, and Passing Year)."})
            return True
        if len(mobile_digits) < 10:
            handler._send_json(400, {"error": "Please enter a valid 10-digit mobile number (used as your login password)."})
            return True
        dup = find_duplicate_student(cur, name, father, dob)
        if dup:
            existing_id = (dup["reg_no"] or "").strip() if dup["reg_type"] == "scholarship" else (dup["roll_no"] or dup["reg_no"] or "").strip()
            handler._send_json(409, {
                "error": "Account already exists! A student with the same Name, Father's Name, and Date of Birth is already registered.",
                "code": "DUPLICATE_STUDENT",
                "existing_reg_no": existing_id,
            })
            return True
        if reg_type == "scholarship":
            roll_no = ""
            reg_no = db.generate_next_reg_no(cur)
        else:
            if not roll_no:
                handler._send_json(400, {"error": "Please enter your Registration Number."})
                return True
            if cur.execute("SELECT id FROM students WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM(?))", (roll_no,)).fetchone():
                handler._send_json(409, {"error": f"Reg No '{roll_no}' is already registered."})
                return True
            reg_no = ""
        cur.execute("INSERT OR IGNORE INTO courses (name, course_type) VALUES (?, ?)", (course, "class" if reg_type == "scholarship" else "course"))
        cur.execute(
            "INSERT INTO students (student_name, father_name, mobile, course, batch, roll_no, reg_no, photo, password, password_plain, reg_type, dob, gender, last_qualification, qualification_marks, passing_year) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)",
            (name, father, mobile, course, batch, roll_no, reg_no, photo, db.hash_password(mobile_digits), reg_type, dob, gender, last_qualification, qualification_marks, passing_year),
        )
        new_id = cur.lastrowid
        stu_dict = {
            "id": new_id,
            "student_name": name,
            "father_name": father,
            "mobile": mobile,
            "course": course,
            "batch": batch,
            "roll_no": roll_no,
            "reg_no": reg_no,
            "photo": photo,
            "reg_type": reg_type,
            "dob": dob,
            "gender": gender,
            "last_qualification": last_qualification,
            "qualification_marks": qualification_marks,
            "passing_year": passing_year,
            "has_password": True,
        }
        token = handler._create_session(conn, "student", stu_dict)
        handler._send_json(201, {"ok": True, "token": token, "role": "student", "student": stu_dict})
        return True

    if path == "/api/logout":
        tok = handler._get_token()
        if tok:
            srow = cur.execute("SELECT role, user_json FROM sessions WHERE token = ?", (tok,)).fetchone()
            if srow and srow["role"] == "admin":
                try:
                    uname = json.loads(srow["user_json"] or "{}").get("username", "admin")
                except Exception:
                    uname = "admin"
                sid = tok[:16]
                trow = cur.execute("SELECT COALESCE(SUM(duration_sec), 0) AS total_s FROM admin_time_logs WHERE session_id = ?", (sid,)).fetchone()
                total_s = int(trow["total_s"] or 0) if trow else 0
                mins, secs = divmod(total_s, 60)
                hrs, mins = divmod(mins, 60)
                dur_label = f"{hrs}h {mins}m" if hrs else (f"{mins}m {secs}s" if mins else f"{secs}s")
                db.log_activity(cur, "admin", uname, "ADMIN_LOGOUT", "Portal", f"Admin signed out (session active: {dur_label})", client_ip)
            cur.execute("DELETE FROM sessions WHERE token = ?", (tok,))
            conn.commit()
            handler._evict_session_cache(tok)
        handler._send_json(200, {"ok": True})
        return True
    return False


def handle_delete(handler, path, query, conn, cur, client_ip):
    if path.startswith("/api/dev/"):
        if not handler._require_role(conn, "developer"):
            return True
        cur = conn.cursor()
        if path == "/api/dev/logs":
            log_id = query.get("id", [""])[0].strip()
            older_days = query.get("older_than_days", [""])[0].strip()
            if log_id:
                cur.execute("DELETE FROM dev_activity_logs WHERE id = ?", (log_id,))
            elif older_days:
                cutoff = (datetime.now() - timedelta(days=_safe_int(older_days, default=1, min_v=1))).strftime("%Y-%m-%d %H:%M:%S")
                cur.execute("DELETE FROM dev_activity_logs WHERE created_at < ?", (cutoff,))
            else:
                cur.execute("DELETE FROM dev_activity_logs")
            conn.commit()
            handler._send_json(200, {"ok": True})
            return True
        if path == "/api/dev/time-logs":
            tid = query.get("id", [""])[0].strip()
            older_days = query.get("older_than_days", [""])[0].strip()
            if tid:
                cur.execute("DELETE FROM admin_time_logs WHERE id = ?", (tid,))
            elif older_days:
                cutoff_day = (datetime.now() - timedelta(days=_safe_int(older_days, default=1, min_v=1))).strftime("%Y-%m-%d")
                cur.execute("DELETE FROM admin_time_logs WHERE day_key < ?", (cutoff_day,))
            else:
                cur.execute("DELETE FROM admin_time_logs")
            conn.commit()
            handler._send_json(200, {"ok": True})
            return True
        handler._send_json(404, {"error": "Endpoint not found"})
        return True
    return False
