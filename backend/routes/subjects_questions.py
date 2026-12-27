"""Courses, subjects, question bank CRUD/import/export, and AI MCQ studio routes."""

import csv
import io
import json
import re
import urllib.error
from datetime import datetime

import backend.ai_engine as ai_engine
import backend.config as cfg
import backend.db as db
from backend.routes.helpers import (
    _canonical_correct_answer,
    _csv_safe,
    _pagination_clause,
    _parse_int_id,
    _safe_int,
)


def handle_get(handler, path, query, conn, cur):
    if path == "/api/courses":
        rows = cur.execute("SELECT name, COALESCE(course_type, 'course') AS course_type FROM courses ORDER BY name").fetchall()
        courses = [r["name"] for r in rows]
        course_types = {
            r["name"]: ("class" if (r["course_type"] or "").strip().lower() == "class" else "course")
            for r in rows
        }
        items = [{"name": r["name"], "type": course_types[r["name"]]} for r in rows]
        handler._send_json(200, {"courses": courses, "course_types": course_types, "items": items})
        return True

    if path == "/api/subjects":
        if not handler._require_role(conn, "admin", "student"):
            return True
        subj_rows = cur.execute("SELECT name, COALESCE(category, '') AS category FROM subjects ORDER BY name").fetchall()
        subjects = [r["name"] for r in subj_rows]
        categories = {r["name"]: (r["category"] or "").strip().lower() for r in subj_rows}
        stats_rows = cur.execute(
            "SELECT subject, COUNT(*) AS cnt, COALESCE(SUM(marks), COUNT(*)) AS total_marks FROM questions GROUP BY subject"
        ).fetchall()
        counts = {r["subject"]: r["cnt"] for r in stats_rows}
        marks_map = {r["subject"]: r["total_marks"] for r in stats_rows}
        for s in counts:
            if s not in subjects:
                subjects.append(s)
                categories.setdefault(s, "")
        handler._send_json(200, {"subjects": sorted(subjects), "counts": counts, "marks": marks_map, "categories": categories})
        return True

    if path == "/api/questions/export":
        if not handler._require_role(conn, "admin"):
            return True
        subject = query.get("subject", [""])[0].strip()
        if subject and subject != "ALL":
            rows = cur.execute("SELECT * FROM questions WHERE subject = ? ORDER BY id ASC", (subject,)).fetchall()
            fname = f"questions_{re.sub(r'[^a-zA-Z0-9_-]+', '_', subject)}.csv"
        else:
            rows = cur.execute("SELECT * FROM questions ORDER BY subject ASC, id ASC").fetchall()
            fname = "question_bank.csv"
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["subject", "question", "option_a", "option_b", "option_c", "option_d", "correct_answer", "marks"])
        for r in rows:
            writer.writerow([
                _csv_safe(r["subject"]), _csv_safe(r["question"]), _csv_safe(r["option_a"]), _csv_safe(r["option_b"]),
                _csv_safe(r["option_c"]), _csv_safe(r["option_d"]), _csv_safe(r["correct_answer"]), r["marks"] or 1,
            ])
        csv_bytes = buf.getvalue().encode("utf-8")
        handler.send_response(200)
        handler.send_header("Content-Type", "text/csv; charset=utf-8")
        handler.send_header("Content-Disposition", f'attachment; filename="{fname}"')
        handler.send_header("Content-Length", str(len(csv_bytes)))
        handler.end_headers()
        handler.wfile.write(csv_bytes)
        return True

    if path == "/api/questions":
        if not handler._require_role(conn, "admin"):
            return True
        subject = query.get("subject", [""])[0].strip()
        search = query.get("q", [""])[0].strip()
        pag_sql, pag_params = _pagination_clause(query)
        sql = "SELECT * FROM questions WHERE 1=1"
        params = []
        if subject and subject != "ALL":
            sql += " AND subject = ?"
            params.append(subject)
        if search:
            sql += " AND (question LIKE ? OR option_a LIKE ? OR option_b LIKE ? OR option_c LIKE ? OR option_d LIKE ?)"
            like = f"%{search}%"
            params.extend([like, like, like, like, like])
        sql += f" ORDER BY id DESC{pag_sql}"
        params.extend(pag_params)
        rows = cur.execute(sql, params).fetchall()
        handler._send_json(200, [dict(r) for r in rows])
        return True

    if path == "/api/ai/status":
        if not handler._require_role(conn, "admin"):
            return True
        keys = cfg.load_ai_keys()
        handler._send_json(200, {
            "has_gemini_key": bool(keys["gemini_api_key"]),
            "has_groq_key": bool(keys["groq_api_key"]),
        })
        return True

    if path == "/api/ai/models":
        if not handler._require_role(conn, "admin"):
            return True
        keys = cfg.load_ai_keys()
        refresh = query.get("refresh", ["0"])[0] == "1"
        models, source = ai_engine.fetch_live_groq_models(keys["groq_api_key"], force_refresh=refresh)
        handler._send_json(200, {
            "groq_models": models,
            "source": source,
            "has_gemini_key": bool(keys["gemini_api_key"]),
            "has_groq_key": bool(keys["groq_api_key"]),
        })
        return True
    return False


def handle_post(handler, path, data, conn, cur, client_ip, raw_ip):
    if path == "/api/courses":
        if not handler._require_role(conn, "admin"):
            return True
        name = str(data.get("name", "")).strip()
        ctype = str(data.get("type", data.get("course_type", "course"))).strip().lower()
        if ctype not in ("course", "class"):
            ctype = "course"
        if not name:
            handler._send_json(400, {"error": "Course / class name is required."})
            return True
        cur.execute("INSERT OR IGNORE INTO courses (name, course_type) VALUES (?, ?)", (name, ctype))
        cur.execute("UPDATE courses SET course_type = ? WHERE name = ?", (ctype, name))
        conn.commit()
        handler._send_json(201, {"ok": True, "name": name, "type": ctype})
        return True

    if path == "/api/subjects":
        sess = handler._require_role(conn, "admin")
        if not sess:
            return True
        name = str(data.get("name", "")).strip()
        cat = str(data.get("category", "")).strip().lower()
        if cat not in ("", "computer", "academic", "gk", "other"):
            cat = ""
        if not name:
            handler._send_json(400, {"error": "Subject name is required."})
            return True
        cur.execute("INSERT OR IGNORE INTO subjects (name, category) VALUES (?, ?)", (name, cat))
        if cat:
            cur.execute("UPDATE subjects SET category = ? WHERE name = ?", (cat, name))
        db.log_activity(cur, "admin", sess["user"].get("username", "admin"), "SUBJECT_ADD", name, f"Stream: {cat or 'auto'}", client_ip)
        conn.commit()
        handler._send_json(201, {"ok": True, "name": name, "category": cat})
        return True

    if path == "/api/questions/bulk":
        if not handler._require_role(conn, "admin"):
            return True
        items = data.get("questions") or []
        if not isinstance(items, list) or not items:
            handler._send_json(400, {"error": "No questions provided."})
            return True
        inserted, skipped = 0, 0
        existing_keys = {
            (r["subject"], db.normalize_q_key(r["question"]))
            for r in cur.execute("SELECT subject, question FROM questions").fetchall()
        }
        for item in items:
            subj = str(item.get("subject", "")).strip()
            q_txt = str(item.get("question", "")).strip()
            oa = str(item.get("option_a", "")).strip()
            ob = str(item.get("option_b", "")).strip()
            oc = str(item.get("option_c", "")).strip()
            od = str(item.get("option_d", "")).strip()
            ans = _canonical_correct_answer(item.get("correct_answer", ""), {
                "option_a": oa, "option_b": ob, "option_c": oc, "option_d": od
            })
            mks = _safe_int(item.get("marks"), default=1, min_v=1)
            q_key = (subj, db.normalize_q_key(q_txt))
            if all([subj, q_txt, oa, ob, oc, od]) and ans in ("Option A", "Option B", "Option C", "Option D") and q_key not in existing_keys:
                existing_keys.add(q_key)
                cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (subj,))
                cur.execute(
                    "INSERT INTO questions (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (subj, q_txt, oa, ob, oc, od, ans, mks),
                )
                inserted += 1
            else:
                skipped += 1
        conn.commit()
        handler._send_json(201, {"ok": True, "inserted": inserted, "skipped": skipped})
        return True

    if path == "/api/questions/bulk-delete":
        if not handler._require_role(conn, "admin"):
            return True
        ids = [int(i) for i in (data.get("ids") or []) if str(i).isdigit()]
        if not ids:
            handler._send_json(400, {"error": "No question IDs selected."})
            return True
        deleted = 0
        for i in range(0, len(ids), 500):
            chunk = ids[i : i + 500]
            placeholders = ",".join("?" for _ in chunk)
            cur.execute(f"DELETE FROM questions WHERE id IN ({placeholders})", chunk)
            deleted += cur.rowcount
        conn.commit()
        handler._send_json(200, {"ok": True, "deleted": deleted})
        return True

    if path == "/api/questions":
        if not handler._require_role(conn, "admin"):
            return True
        subject = str(data.get("subject", "")).strip()
        question = str(data.get("question", "")).strip()
        option_a = str(data.get("option_a", "")).strip()
        option_b = str(data.get("option_b", "")).strip()
        option_c = str(data.get("option_c", "")).strip()
        option_d = str(data.get("option_d", "")).strip()
        correct_answer = _canonical_correct_answer(data.get("correct_answer", ""), {
            "option_a": option_a, "option_b": option_b, "option_c": option_c, "option_d": option_d
        })
        marks = _safe_int(data.get("marks"), default=1, min_v=1)
        if not all([subject, question, option_a, option_b, option_c, option_d, correct_answer]):
            handler._send_json(400, {"error": "All question fields are required."})
            return True
        cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (subject,))
        cur.execute(
            "INSERT INTO questions (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks),
        )
        q_id_new = cur.lastrowid
        conn.commit()
        handler._send_json(201, {
            "ok": True,
            "id": q_id_new,
            "question": {
                "id": q_id_new, "subject": subject, "question": question,
                "option_a": option_a, "option_b": option_b, "option_c": option_c, "option_d": option_d,
                "correct_answer": correct_answer, "marks": marks,
            },
        })
        return True

    if path == "/api/questions/import":
        if not handler._require_role(conn, "admin"):
            return True
        csv_text = str(data.get("csv_text", "")).strip()
        if not csv_text:
            handler._send_json(400, {"error": "CSV content is empty."})
            return True
        reader = csv.DictReader(io.StringIO(csv_text))
        inserted, skipped = 0, 0
        existing_keys = {
            (r["subject"], db.normalize_q_key(r["question"]))
            for r in cur.execute("SELECT subject, question FROM questions").fetchall()
        }
        for row in reader:
            norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            subj, q_txt = norm.get("subject", ""), norm.get("question", "")
            a, b, c, d = norm.get("option_a", ""), norm.get("option_b", ""), norm.get("option_c", ""), norm.get("option_d", "")
            ans = _canonical_correct_answer(norm.get("correct_answer", ""), {
                "option_a": a, "option_b": b, "option_c": c, "option_d": d
            })
            mks = _safe_int(norm.get("marks"), default=1, min_v=1)
            q_key = (subj, db.normalize_q_key(q_txt))
            if all([subj, q_txt, a, b, c, d]) and ans in ("Option A", "Option B", "Option C", "Option D") and q_key not in existing_keys:
                existing_keys.add(q_key)
                cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (subj,))
                cur.execute(
                    "INSERT INTO questions (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (subj, q_txt, a, b, c, d, ans, mks),
                )
                inserted += 1
            else:
                skipped += 1
        conn.commit()
        handler._send_json(201, {"ok": True, "inserted": inserted, "skipped": skipped})
        return True

    if path == "/api/ai-keys/reveal":
        if not handler._require_role(conn, "admin"):
            return True
        username = str(data.get("username", "")).strip()
        password = str(data.get("password", "")).strip()
        key_type = str(data.get("key_type", "")).strip()
        user = cur.execute("SELECT password FROM admin WHERE username = ?", (username,)).fetchone()
        if not user or not db.verify_password(user["password"], password):
            handler._send_json(401, {"error": "Invalid admin username or password."})
            return True

        keys = cfg.load_ai_keys()
        val = keys.get("gemini_api_key" if key_type == "gemini" else "groq_api_key", "")
        if not val:
            handler._send_json(404, {"error": "No key configured."})
            return True
        handler._send_json(200, {"key": val})
        return True

    if path == "/api/ai/generate":
        if not handler._require_role(conn, "admin"):
            return True

        keys = cfg.load_ai_keys()
        gem_key = keys["gemini_api_key"]
        groq_key = keys["groq_api_key"]
        provider = str(data.get("provider", "auto")).strip().lower()
        groq_model = str(data.get("groq_model", "qwen/qwen3.8-27b")).strip()
        subject = str(data.get("subject", "Computer Fundamentals")).strip()
        auto_count = bool(data.get("auto_count"))
        count = 35 if auto_count else _safe_int(data.get("count"), default=15, min_v=1, max_v=30)
        difficulty = str(data.get("difficulty", "Medium")).strip()
        language = str(data.get("language", "en")).strip().lower()
        prompt_text = str(data.get("prompt", "")).strip()
        file_b64 = data.get("file_b64")
        file_mime = data.get("file_mime")
        client_existing = data.get("existing_questions") or []
        if not isinstance(client_existing, list):
            client_existing = []

        db_existing = [
            r["question"]
            for r in cur.execute("SELECT question FROM questions WHERE subject = ?", (subject,)).fetchall()
            if r["question"]
        ]
        combined_existing = [str(q) for q in client_existing if q] + db_existing

        is_binary_file = bool(
            file_b64 and file_mime and not (file_mime.startswith("text/") or file_mime == "application/csv")
        )
        effective_provider = provider
        if provider == "auto":
            if is_binary_file:
                effective_provider = "gemini"
            elif groq_key:
                effective_provider = "groq"
            else:
                effective_provider = "gemini"

        try:
            if effective_provider == "groq" and not groq_key:
                handler._send_json(400, {"error": "Groq API Key is not configured in Exam Settings."})
                return True
            if effective_provider == "gemini" and not gem_key:
                handler._send_json(400, {"error": "Gemini API Key is not configured in Exam Settings."})
                return True

            questions, used_label = ai_engine.generate_mcqs_reliable(
                provider=provider if provider != "auto" else "auto",
                groq_model=groq_model,
                gem_key=gem_key,
                groq_key=groq_key,
                subject=subject,
                count=count,
                difficulty=difficulty,
                prompt_text=prompt_text,
                file_b64=file_b64,
                file_mime=file_mime,
                existing_questions=combined_existing,
                language=language,
                auto_count=auto_count,
            )
            handler._send_json(200, {"questions": questions, "provider_used": used_label})
        except ValueError as ve:
            handler._send_json(400, {"error": str(ve)})
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            handler._send_json(502, {"error": f"AI API Error ({e.code}): {err_body[:240]}"})
        except Exception as e:
            handler._send_json(500, {"error": f"AI Generation failed: {str(e)}"})
        return True
    return False


def handle_put(handler, path, data, conn, cur, client_ip, sess):
    if path == "/api/subjects":
        old_name = str(data.get("old_name", "")).strip()
        new_name = str(data.get("new_name", "")).strip()
        has_cat = "category" in data
        cat = str(data.get("category", "")).strip().lower() if has_cat else None
        if cat is not None and cat not in ("", "computer", "academic", "gk", "other"):
            cat = ""
        if not old_name or not new_name:
            handler._send_json(400, {"error": "Both old_name and new_name are required."})
            return True
        if old_name != new_name:
            existing_row = cur.execute("SELECT COALESCE(category, '') AS category FROM subjects WHERE name = ?", (old_name,)).fetchone()
            final_cat = cat if cat is not None else ((existing_row["category"] or "") if existing_row else "")
            cur.execute("INSERT OR IGNORE INTO subjects (name, category) VALUES (?, ?)", (new_name, final_cat))
            cur.execute("UPDATE subjects SET category = ? WHERE name = ?", (final_cat, new_name))
            cur.execute("DELETE FROM subjects WHERE name = ?", (old_name,))
            cur.execute("UPDATE questions SET subject = ? WHERE subject = ?", (new_name, old_name))
            cur.execute("UPDATE results SET subject = ? WHERE subject = ?", (new_name, old_name))
            conn.commit()
        elif cat is not None:
            cur.execute("INSERT OR IGNORE INTO subjects (name, category) VALUES (?, ?)", (new_name, cat))
            cur.execute("UPDATE subjects SET category = ? WHERE name = ?", (cat, new_name))
            conn.commit()
        handler._send_json(200, {"ok": True, "name": new_name, "category": cat if cat is not None else ""})
        return True

    if path.startswith("/api/questions/"):
        q_id = _parse_int_id(path.split("/")[-1])
        if q_id is None:
            handler._send_json(400, {"error": "Invalid question ID"})
            return True
        subject = str(data.get("subject", "")).strip()
        question = str(data.get("question", "")).strip()
        option_a = str(data.get("option_a", "")).strip()
        option_b = str(data.get("option_b", "")).strip()
        option_c = str(data.get("option_c", "")).strip()
        option_d = str(data.get("option_d", "")).strip()
        correct_answer = _canonical_correct_answer(data.get("correct_answer", ""), {
            "option_a": option_a, "option_b": option_b, "option_c": option_c, "option_d": option_d
        })
        try:
            marks = max(1, int(data.get("marks") or 1))
        except (TypeError, ValueError):
            marks = 1
        if not all([subject, question, option_a, option_b, option_c, option_d, correct_answer]):
            handler._send_json(400, {"error": "All question fields are required."})
            return True
        cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (subject,))
        cur.execute(
            "UPDATE questions SET subject=?, question=?, option_a=?, option_b=?, option_c=?, option_d=?, correct_answer=?, marks=? WHERE id=?",
            (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks, q_id),
        )
        conn.commit()
        handler._send_json(200, {
            "ok": True,
            "question": {
                "id": q_id, "subject": subject, "question": question,
                "option_a": option_a, "option_b": option_b, "option_c": option_c, "option_d": option_d,
                "correct_answer": correct_answer, "marks": marks,
            },
        })
        return True
    return False


def handle_delete(handler, path, query, conn, cur, client_ip):
    if path == "/api/courses":
        course_name = query.get("name", [""])[0].strip()
        if not course_name:
            handler._send_json(400, {"error": "Course name is required."})
            return True
        cur.execute("DELETE FROM courses WHERE name = ?", (course_name,))
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True

    if path == "/api/subjects":
        subj_name = query.get("name", [""])[0].strip()
        delete_q = query.get("delete_questions", ["0"])[0] == "1"
        if not subj_name:
            handler._send_json(400, {"error": "Subject name is required."})
            return True
        cur.execute("DELETE FROM subjects WHERE name = ?", (subj_name,))
        if delete_q:
            cur.execute("DELETE FROM questions WHERE subject = ?", (subj_name,))
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True

    if path.startswith("/api/questions/"):
        qid = _parse_int_id(path.split("/")[-1])
        if qid is None:
            handler._send_json(400, {"error": "Invalid question ID"})
            return True
        cur.execute("DELETE FROM questions WHERE id = ?", (qid,))
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True
    return False
