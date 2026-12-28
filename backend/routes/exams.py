"""Exam question issuing, attempt tracking, anti-cheat logging, and server-side grading."""

import json
import secrets
from datetime import datetime, timedelta

import backend.db as db
from backend.routes.helpers import (
    _normalize_option_letter,
    _safe_int,
    _student_primary_id,
    _student_result_keys,
)


def handle_get(handler, path, query, conn, cur):
    if path == "/api/exam/questions":
        sess = handler._require_role(conn, "admin", "student")
        if not sess:
            return True
        subject = query.get("subject", [""])[0].strip()
        issue = query.get("issue", ["0"])[0] == "1"
        settings = {
            r["key"]: r["value"]
            for r in cur.execute(
                "SELECT key, value FROM settings WHERE key IN ('questions_per_exam','shuffle_questions','exam_duration_minutes','pass_percentage','negative_marking','shuffle_options','lock_previous_questions','require_answer_before_next')"
            ).fetchall()
        }
        limit = int(settings.get("questions_per_exam", 50))
        shuffle_q = settings.get("shuffle_questions", "1") == "1"
        order_clause = "ORDER BY RANDOM()" if shuffle_q else "ORDER BY id ASC"

        if subject and subject != "ALL":
            rows = cur.execute(
                f"SELECT id, subject, question, option_a, option_b, option_c, option_d, marks FROM questions WHERE subject = ? {order_clause} LIMIT ?",
                (subject, limit),
            ).fetchall()
        else:
            rows = cur.execute(
                f"SELECT id, subject, question, option_a, option_b, option_c, option_d, marks FROM questions {order_clause} LIMIT ?",
                (limit,),
            ).fetchall()

        q_list = [dict(r) for r in rows]
        attempt_id = None
        if issue and q_list:
            attempt_id = secrets.token_urlsafe(16)
            att_roll = _student_primary_id(sess["user"]) if sess["role"] == "student" else ""
            cur.execute(
                "INSERT INTO exam_attempts (attempt_id, session_token, roll_no, subject, question_ids_json, started_at) VALUES (?, ?, ?, ?, ?, ?)",
                (attempt_id, sess["token"], att_roll, subject or "ALL", json.dumps([q["id"] for q in q_list]), datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
            )
            conn.commit()

        handler._send_json(200, {
            "attempt_id": attempt_id,
            "questions": q_list,
            "settings": {
                "exam_duration_minutes": int(settings.get("exam_duration_minutes", 60)),
                "pass_percentage": float(settings.get("pass_percentage", 40)),
                "negative_marking": float(settings.get("negative_marking", 0)),
                "shuffle_options": settings.get("shuffle_options", "1") == "1",
                "lock_previous_questions": settings.get("lock_previous_questions", "1") == "1",
                "require_answer_before_next": settings.get("require_answer_before_next", "1") == "1",
            },
        })
        return True
    return False


def handle_post(handler, path, data, conn, cur, client_ip, raw_ip):
    if path == "/api/exam/submit":
        sess = handler._require_role(conn, "admin", "student")
        if not sess:
            return True
        if sess["role"] == "student":
            student_name = sess["user"]["student_name"]
            roll_no = _student_primary_id(sess["user"])
            course = sess["user"]["course"]
        else:
            student_name = str(data.get("student_name", "")).strip()
            roll_no = str(data.get("reg_no") or data.get("roll_no") or "").strip()
            course = str(data.get("course", "")).strip()

        subject = str(data.get("subject", "")).strip()
        answers = data.get("answers", {})
        attempt_id = str(data.get("attempt_id", "")).strip()
        tab_switches = _safe_int(data.get("tab_switches"), default=0, min_v=0)

        if attempt_id:
            att = cur.execute("SELECT * FROM exam_attempts WHERE attempt_id = ?", (attempt_id,)).fetchone()
            same_session = bool(att and att["session_token"] == sess["token"])
            student_keys_upper = {k.upper() for k in _student_result_keys(sess["user"])}
            same_student_roll = bool(
                att
                and sess["role"] == "student"
                and att["roll_no"]
                and str(att["roll_no"]).strip().upper() in student_keys_upper
            )
            if not att or (not same_session and not same_student_roll):
                handler._send_json(400, {"error": "Invalid exam attempt."})
                return True
            exam_cfg = {
                r["key"]: r["value"]
                for r in cur.execute("SELECT key, value FROM settings WHERE key IN ('exam_duration_minutes', 'pass_percentage', 'negative_marking')").fetchall()
            }
            if sess["role"] == "student":
                dur_min = _safe_int(exam_cfg.get("exam_duration_minutes", 60), default=60, min_v=1, max_v=300)
                try:
                    started_dt = datetime.strptime(str(att["started_at"]), "%Y-%m-%d %H:%M:%S")
                    if datetime.now() > started_dt + timedelta(minutes=dur_min, seconds=120):
                        handler._send_json(400, {"error": "Exam time limit exceeded (submission window expired)."})
                        return True
                except (TypeError, ValueError):
                    pass
            cur.execute("UPDATE exam_attempts SET submitted = 1 WHERE attempt_id = ? AND submitted = 0", (attempt_id,))
            if cur.rowcount != 1:
                handler._send_json(409, {"error": "This exam attempt has already been submitted."})
                return True
            subject = (att["subject"] or subject or "ALL").strip()
            raw_question_ids = json.loads(att["question_ids_json"])
        elif sess["role"] == "student":
            handler._send_json(400, {"error": "Missing exam attempt token."})
            return True
        else:
            exam_cfg = {
                r["key"]: r["value"]
                for r in cur.execute("SELECT key, value FROM settings WHERE key IN ('pass_percentage', 'negative_marking')").fetchall()
            }
            raw_question_ids = data.get("question_ids", [])
            if not isinstance(raw_question_ids, list):
                raw_question_ids = []

        question_ids = [qid for qid in (_safe_int(x, default=0) for x in raw_question_ids) if qid > 0]
        if not question_ids:
            handler._send_json(400, {"error": "No questions in exam submission."})
            return True

        placeholders = ",".join("?" for _ in question_ids)
        rows = cur.execute(f"SELECT * FROM questions WHERE id IN ({placeholders})", question_ids).fetchall()
        row_map = {r["id"]: r for r in rows}

        pass_pct = float(exam_cfg.get("pass_percentage", 40.0))
        neg_marking = float(exam_cfg.get("negative_marking", 0.0))

        correct_count, wrong_count, not_attempted = 0, 0, 0
        skipped_deleted_questions = 0
        total_marks, max_marks = 0.0, 0
        review = []

        for qid_int in question_ids:
            q = row_map.get(qid_int)
            if not q:
                skipped_deleted_questions += 1
                continue
            qid = str(q["id"])
            q_marks = q["marks"] or 1
            max_marks += q_marks
            picked = _normalize_option_letter(answers.get(qid, answers.get(q["id"], "")))
            correct_opt = q["correct_answer"]
            correct_letter = _normalize_option_letter(correct_opt, q)
            is_correct = False

            if not picked:
                not_attempted += 1
            elif picked == correct_letter:
                correct_count += 1
                total_marks += q_marks
                is_correct = True
            else:
                wrong_count += 1
                if neg_marking > 0:
                    total_marks -= neg_marking

            review.append({
                "id": q["id"],
                "question": q["question"],
                "options": {"A": q["option_a"], "B": q["option_b"], "C": q["option_c"], "D": q["option_d"]},
                "selected": picked,
                "correct_answer": correct_letter,
                "is_correct": is_correct,
                "marks": q_marks,
            })

        total_marks = max(0, round(total_marks, 2))
        percentage = round((total_marks / max_marks) * 100, 2) if max_marks > 0 else 0.0
        result_status = "PASS" if percentage >= pass_pct else "FAIL"
        created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        cur.execute(
            """INSERT INTO results (
                   student_name, roll_no, course, subject,
                   total_questions, correct_answers, wrong_answers,
                   not_attempted, total_marks, percentage, result_status,
                   answers_json, tab_switches, created_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                student_name, roll_no, course, subject,
                len(review), correct_count, wrong_count, not_attempted,
                total_marks, percentage, result_status,
                json.dumps(review), tab_switches, created_at,
            ),
        )
        db.log_activity(cur, "student", f"{student_name} ({roll_no})", "EXAM_SUBMIT", subject, f"{result_status} ({percentage}%)", client_ip)
        conn.commit()
        handler._send_json(201, {
            "id": cur.lastrowid,
            "student_name": student_name,
            "roll_no": roll_no,
            "course": course,
            "subject": subject,
            "total_questions": len(review),
            "correct_answers": correct_count,
            "wrong_answers": wrong_count,
            "not_attempted": not_attempted,
            "total_marks": total_marks,
            "max_marks": max_marks,
            "percentage": percentage,
            "result_status": result_status,
            "tab_switches": tab_switches,
            "skipped_deleted_questions": skipped_deleted_questions,
            "created_at": created_at,
            "review": review,
        })
        return True
    return False
