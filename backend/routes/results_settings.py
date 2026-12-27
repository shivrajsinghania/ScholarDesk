"""Dashboard analytics, exam results, answer review, institute settings, and backup routes."""

import csv
import io
import json
import os
from datetime import datetime

import backend.config as cfg
import backend.db as db
from backend.routes.helpers import (
    _DEFAULT_ADMIN_HASH_CACHE,
    _csv_safe,
    _pagination_clause,
    _parse_int_id,
    _safe_int,
    _student_result_keys,
)


def handle_get(handler, path, query, conn, cur):
    if path == "/api/dashboard":
        if not handler._require_role(conn, "admin"):
            return True
        # Batched aggregate queries minimize Postgres round-trips on Vercel
        counts_row = cur.execute("""
            SELECT
                (SELECT COUNT(*) FROM students) AS students_count,
                (SELECT COUNT(*) FROM questions) AS questions_count,
                (SELECT COUNT(DISTINCT subject) FROM questions) AS subjects_count
        """).fetchone()
        students_count = counts_row["students_count"] or 0
        questions_count = counts_row["questions_count"] or 0
        subjects_count = counts_row["subjects_count"] or 0

        res_agg = cur.execute("""
            SELECT
                COUNT(*) AS results_count,
                COALESCE(SUM(CASE WHEN result_status = 'PASS' THEN 1 ELSE 0 END), 0) AS pass_count,
                COALESCE(AVG(percentage), 0) AS avg_pct,
                COALESCE(SUM(CASE WHEN result_status = 'PASS' AND percentage >= 75 THEN 1 ELSE 0 END), 0) AS distinction,
                COALESCE(SUM(CASE WHEN result_status = 'PASS' AND percentage >= 60 AND percentage < 75 THEN 1 ELSE 0 END), 0) AS first_div,
                COALESCE(SUM(CASE WHEN result_status = 'PASS' AND percentage < 60 THEN 1 ELSE 0 END), 0) AS pass_only,
                COALESCE(SUM(CASE WHEN result_status != 'PASS' THEN 1 ELSE 0 END), 0) AS fail
            FROM results
        """).fetchone()
        results_count = res_agg["results_count"] or 0
        pass_count = res_agg["pass_count"] or 0
        fail_count = max(0, results_count - pass_count)
        avg_percentage = round(float(res_agg["avg_pct"] or 0), 1) if results_count else 0
        grade_tiers = {
            "distinction": res_agg["distinction"] or 0,
            "first_div": res_agg["first_div"] or 0,
            "pass_only": res_agg["pass_only"] or 0,
            "fail": res_agg["fail"] or 0,
        }

        course_rows = cur.execute(
            "SELECT COALESCE(NULLIF(TRIM(course), ''), 'General') AS course, COUNT(*) AS cnt FROM students GROUP BY COALESCE(NULLIF(TRIM(course), ''), 'General') ORDER BY cnt DESC"
        ).fetchall()

        q_stats_rows = cur.execute(
            "SELECT subject, COUNT(*) AS questions, COALESCE(SUM(marks), COUNT(*)) AS marks FROM questions GROUP BY subject ORDER BY questions DESC"
        ).fetchall()
        r_stats_rows = cur.execute("""
            SELECT subject, COUNT(*) AS attempts,
                   COALESCE(AVG(percentage), 0) AS avg_pct,
                   COALESCE(SUM(CASE WHEN result_status = 'PASS' THEN 1 ELSE 0 END), 0) AS passed
            FROM results GROUP BY subject
        """).fetchall()
        r_map = {r["subject"]: dict(r) for r in r_stats_rows}
        subject_stats = []
        for row in q_stats_rows:
            subj = row["subject"]
            rm = r_map.get(subj, {})
            att = rm.get("attempts", 0)
            subject_stats.append({
                "subject": subj,
                "questions": row["questions"],
                "marks": row["marks"],
                "attempts": att,
                "avg_pct": round(float(rm.get("avg_pct", 0)), 1) if att else 0,
                "pass_rate": round((rm.get("passed", 0) / att) * 100, 1) if att else 0,
            })

        recent_results = [dict(r) for r in cur.execute("""
            SELECT id, student_name, roll_no, course, subject, total_questions, correct_answers,
                   wrong_answers, not_attempted, total_marks, percentage, result_status, tab_switches, created_at
            FROM results ORDER BY id DESC LIMIT 6
        """).fetchall()]
        settings = {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM settings").fetchall()}
        settings.pop("dev_master_password_hash", None)
        keys = cfg.load_ai_keys()
        pub_url = handler._public_url()
        settings["lan_url"] = pub_url
        settings["has_gemini_key"] = bool(keys["gemini_api_key"])
        settings["has_groq_key"] = bool(keys["groq_api_key"])
        courses_list = [r["name"] for r in cur.execute("SELECT name FROM courses ORDER BY name").fetchall()]
        handler._send_json(200, {
            "students_count": students_count,
            "questions_count": questions_count,
            "subjects_count": subjects_count,
            "results_count": results_count,
            "pass_count": pass_count,
            "fail_count": fail_count,
            "pass_rate": round((pass_count / results_count) * 100, 1) if results_count else 0,
            "avg_percentage": avg_percentage,
            "grade_tiers": grade_tiers,
            "course_counts": [{"course": r["course"], "count": r["cnt"]} for r in course_rows],
            "subject_stats": subject_stats,
            "recent_results": recent_results,
            "settings": settings,
            "courses": courses_list,
            "lan_url": pub_url,
        })
        return True

    if path == "/api/results":
        sess = handler._require_role(conn, "admin", "student")
        if not sess:
            return True
        pag_sql, pag_params = _pagination_clause(query)
        cols = "id, student_name, roll_no, course, subject, total_questions, correct_answers, wrong_answers, not_attempted, total_marks, percentage, result_status, tab_switches, created_at"
        if sess["role"] == "student":
            stu_keys = _student_result_keys(sess["user"])
            if stu_keys:
                ph = ",".join("?" for _ in stu_keys)
                rows = cur.execute(
                    f"SELECT {cols} FROM results WHERE roll_no IN ({ph}) ORDER BY id DESC{pag_sql}",
                    stu_keys + pag_params,
                ).fetchall()
            else:
                rows = []
        else:
            rows = cur.execute(f"SELECT {cols} FROM results ORDER BY id DESC{pag_sql}", pag_params).fetchall()
        handler._send_json(200, [dict(r) for r in rows])
        return True

    if path == "/api/results/export":
        if not handler._require_role(conn, "admin"):
            return True
        rows = cur.execute("SELECT * FROM results ORDER BY id DESC").fetchall()
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["ID", "Student Name", "Roll No", "Course", "Subject", "Total Questions", "Correct", "Wrong", "Skipped", "Marks", "Percentage", "Status", "Tab Switches", "Date"])
        for r in rows:
            writer.writerow([
                r["id"], _csv_safe(r["student_name"]), _csv_safe(r["roll_no"]), _csv_safe(r["course"]), _csv_safe(r["subject"]),
                r["total_questions"], r["correct_answers"], r["wrong_answers"], r["not_attempted"],
                r["total_marks"], r["percentage"], _csv_safe(r["result_status"]), r["tab_switches"] or 0, _csv_safe(r["created_at"] or ""),
            ])
        csv_bytes = buf.getvalue().encode("utf-8")
        handler.send_response(200)
        handler.send_header("Content-Type", "text/csv; charset=utf-8")
        handler.send_header("Content-Disposition", 'attachment; filename="exam_results.csv"')
        handler.send_header("Content-Length", str(len(csv_bytes)))
        handler.end_headers()
        handler.wfile.write(csv_bytes)
        return True

    if path.startswith("/api/results/"):
        sess = handler._require_role(conn, "admin", "student")
        if not sess:
            return True
        r_id = _parse_int_id(path.split("/")[-1])
        if r_id is None:
            handler._send_json(400, {"error": "Invalid result ID"})
            return True
        row = cur.execute("SELECT * FROM results WHERE id = ?", (r_id,)).fetchone()
        if not row:
            handler._send_json(404, {"error": "Result not found"})
            return True
        if sess["role"] == "student" and str(row["roll_no"] or "").strip() not in _student_result_keys(sess["user"]):
            handler._send_json(403, {"error": "Access denied"})
            return True
        data = dict(row)
        raw_ans = data.pop("answers_json", None)
        data["review"] = json.loads(raw_ans) if raw_ans else []
        handler._send_json(200, data)
        return True

    if path == "/api/settings":
        if not handler._require_role(conn, "admin"):
            return True
        settings = {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM settings").fetchall()}
        settings.pop("dev_master_password_hash", None)
        keys = cfg.load_ai_keys()
        settings["lan_url"] = handler._public_url()
        settings["has_gemini_key"] = bool(keys["gemini_api_key"])
        settings["has_groq_key"] = bool(keys["groq_api_key"])
        handler._send_json(200, settings)
        return True

    if path == "/api/backup":
        if not handler._require_role(conn, "admin"):
            return True
        if db.IS_POSTGRES:
            snapshot = {
                "exported_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "courses": [r["name"] for r in cur.execute("SELECT name FROM courses ORDER BY name").fetchall()],
                "subjects": [r["name"] for r in cur.execute("SELECT name FROM subjects ORDER BY name").fetchall()],
                "students": [{k: v for k, v in dict(r).items() if k != "password_plain"} for r in cur.execute("SELECT * FROM students ORDER BY id DESC").fetchall()],
                "questions": [dict(r) for r in cur.execute("SELECT * FROM questions ORDER BY id DESC").fetchall()],
                "results": [dict(r) for r in cur.execute("SELECT * FROM results ORDER BY id DESC").fetchall()],
                "settings": {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM settings").fetchall()},
            }
            raw = json.dumps(snapshot, indent=2).encode("utf-8")
            handler.send_response(200)
            handler.send_header("Content-Type", "application/json; charset=utf-8")
            handler.send_header("Content-Disposition", 'attachment; filename="digital_tech_backup.json"')
            handler.send_header("Content-Length", str(len(raw)))
            handler.end_headers()
            handler.wfile.write(raw)
            return True
        conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        with open(cfg.DB_PATH, "rb") as f:
            raw = f.read()
        handler.send_response(200)
        handler.send_header("Content-Type", "application/octet-stream")
        handler.send_header("Content-Disposition", 'attachment; filename="exam_backup.db"')
        handler.send_header("Content-Length", str(len(raw)))
        handler.end_headers()
        handler.wfile.write(raw)
        return True
    return False


def handle_put(handler, path, data, conn, cur, client_ip, sess):
    if path == "/api/settings":
        new_password = str(data.get("new_password", "")).strip()
        changing_ai_keys = any([
            data.get("remove_gemini_key"),
            data.get("remove_groq_key"),
            str(data.get("gemini_api_key", "")).strip(),
            str(data.get("groq_api_key", "")).strip(),
        ])
        if changing_ai_keys or new_password:
            adm_user = str(data.get("admin_username", "")).strip()
            adm_pass = str(data.get("admin_password", "")).strip()
            user_row = cur.execute("SELECT password FROM admin WHERE username = ?", (adm_user,)).fetchone()
            if not user_row or not db.verify_password(user_row["password"], adm_pass):
                handler._send_json(401, {"error": "Admin username and current password are required to change API keys or admin password."})
                return True

        try:
            if "exam_duration_minutes" in data:
                data["exam_duration_minutes"] = str(min(300, max(1, int(data["exam_duration_minutes"]))))
            if "pass_percentage" in data:
                data["pass_percentage"] = str(min(100, max(1, int(float(data["pass_percentage"])))))
            if "questions_per_exam" in data:
                data["questions_per_exam"] = str(min(500, max(1, int(data["questions_per_exam"]))))
            if "negative_marking" in data:
                data["negative_marking"] = str(min(10.0, max(0.0, float(data["negative_marking"]))))
        except (TypeError, ValueError):
            handler._send_json(400, {"error": "Invalid numeric value in exam settings."})
            return True
        if "institute_logo" in data and len(str(data["institute_logo"])) > 2_000_000:
            handler._send_json(400, {"error": "Logo image is too large (max ~1.5 MB)."})
            return True
        if "auth_signature" in data and len(str(data["auth_signature"])) > 2_000_000:
            handler._send_json(400, {"error": "Signature image is too large (max ~1.5 MB)."})
            return True

        allowed_keys = [
            "institute_name", "software_title", "institute_tagline", "institute_logo",
            "exam_duration_minutes", "pass_percentage", "questions_per_exam",
            "negative_marking", "shuffle_questions", "shuffle_options",
            "lock_previous_questions", "require_answer_before_next",
            "exam_pin", "certificate_prefix", "certificate_template",
            "cert_sign_left", "cert_sign_right", "auth_signature",
        ]
        updates = [(key, str(data[key]).strip()) for key in allowed_keys if key in data]
        if updates:
            vals_sql = ", ".join("(?, ?)" for _ in updates)
            flat_params = [x for pair in updates for x in pair]
            cur.execute(
                f"INSERT INTO settings (key, value) VALUES {vals_sql} ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
                flat_params,
            )

        if changing_ai_keys:
            keys = cfg.load_ai_keys()
            if data.get("remove_gemini_key"):
                keys["gemini_api_key"] = ""
            elif str(data.get("gemini_api_key", "")).strip():
                keys["gemini_api_key"] = str(data["gemini_api_key"]).strip()

            if data.get("remove_groq_key"):
                keys["groq_api_key"] = ""
            elif str(data.get("groq_api_key", "")).strip():
                keys["groq_api_key"] = str(data["groq_api_key"]).strip()
            if not cfg.save_ai_keys(keys):
                conn.rollback()
                handler._send_json(503, {"error": "Cannot save AI keys on a read-only filesystem. Please set GEMINI_API_KEY / GROQ_API_KEY in your hosting environment variables."})
                return True

        if new_password:
            cur.execute("UPDATE admin SET password = ?, password_plain = '' WHERE username = ?", (db.hash_password(new_password), sess["user"]["username"]))
        db.log_activity(cur, "admin", sess["user"].get("username", "admin"), "SETTINGS_UPDATE", "Settings", "Updated institute/exam settings" + (" + admin password" if new_password else ""), client_ip)
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True
    return False


def handle_delete(handler, path, query, conn, cur, client_ip):
    if path.startswith("/api/results/"):
        rid = _parse_int_id(path.split("/")[-1])
        if rid is None:
            handler._send_json(400, {"error": "Invalid result ID"})
            return True
        cur.execute("DELETE FROM results WHERE id = ?", (rid,))
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True
    return False
