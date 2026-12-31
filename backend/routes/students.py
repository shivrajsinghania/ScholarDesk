"""Students CRUD, bulk delete, profile/audit logs, photos, and Excel/CSV export routes."""

import csv
import io
import json
import re
from datetime import datetime

import backend.config as cfg
import backend.db as db
from backend.routes.helpers import (
    _build_students_xlsx,
    _csv_safe,
    _pagination_clause,
    _parse_int_id,
    _student_primary_id,
    _student_result_keys,
    find_duplicate_student,
)


def _delete_students_cascade(cur, student_ids):
    """Remove students along with their results, certificates, exam attempts, audit logs, and sessions."""
    if not student_ids:
        return 0
    placeholders = ",".join("?" for _ in student_ids)
    rows = cur.execute(
        f"SELECT id, reg_no, roll_no FROM students WHERE id IN ({placeholders})",
        student_ids,
    ).fetchall()
    result_keys = []
    for r in rows:
        for k in _student_result_keys(dict(r)):
            if k and k not in result_keys:
                result_keys.append(k)
    if result_keys:
        r_ph = ",".join("?" for _ in result_keys)
        cur.execute(f"DELETE FROM results WHERE TRIM(roll_no) IN ({r_ph})", result_keys)
        cur.execute(f"DELETE FROM exam_attempts WHERE TRIM(roll_no) IN ({r_ph})", result_keys)
    cur.execute(f"DELETE FROM student_audit_logs WHERE student_id IN ({placeholders})", student_ids)
    id_set = {int(x) for x in student_ids}
    for srow in cur.execute("SELECT token, user_json FROM sessions WHERE role = 'student'").fetchall():
        try:
            uid = int(json.loads(srow["user_json"] or "{}").get("id") or 0)
        except Exception:
            uid = 0
        if uid in id_set:
            cur.execute("DELETE FROM sessions WHERE token = ?", (srow["token"],))
    cur.execute(f"DELETE FROM students WHERE id IN ({placeholders})", student_ids)
    return cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else len(rows)


def handle_get(handler, path, query, conn, cur):
    if path == "/api/student/profile":
        sess = handler._require_role(conn, "student")
        if not sess:
            return True
        res_cols = "id, student_name, roll_no, course, subject, total_questions, correct_answers, wrong_answers, not_attempted, total_marks, percentage, result_status, tab_switches, created_at"
        stu = cur.execute("SELECT * FROM students WHERE id = ?", (sess["user"]["id"],)).fetchone()
        stu_keys = _student_result_keys(dict(stu) if stu else sess["user"])
        if stu_keys:
            ph = ",".join("?" for _ in stu_keys)
            results = [dict(r) for r in cur.execute(f"SELECT {res_cols} FROM results WHERE roll_no IN ({ph}) ORDER BY id DESC", stu_keys).fetchall()]
        else:
            results = []
        audit_rows = cur.execute(
            "SELECT id, changed_by, changes_json, changed_at FROM student_audit_logs WHERE student_id = ? ORDER BY id DESC",
            (sess["user"]["id"],),
        ).fetchall()
        audit_logs = [{**dict(r), "changes": json.loads(r["changes_json"])} for r in audit_rows]
        settings = {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM settings WHERE key IN ('institute_name','institute_tagline','institute_logo','auth_signature','cert_sign_right','certificate_prefix')").fetchall()}
        handler._send_json(200, {
            "student": db.sanitize_student(stu) if stu else db.sanitize_student(sess["user"]),
            "results": results,
            "audit_logs": audit_logs,
            "institute_name": settings.get("institute_name", cfg.DEFAULT_INSTITUTE_NAME),
            "institute_tagline": settings.get("institute_tagline", ""),
            "institute_logo": settings.get("institute_logo", ""),
            "auth_signature": settings.get("auth_signature", ""),
            "cert_sign_right": settings.get("cert_sign_right", "Director / Principal"),
            "certificate_prefix": settings.get("certificate_prefix", cfg.DEFAULT_CERT_PREFIX),
        })
        return True

    if path.startswith("/api/students/") and path.endswith("/profile"):
        if not handler._require_role(conn, "admin"):
            return True
        stu_id = _parse_int_id(path.split("/")[-2])
        if stu_id is None:
            handler._send_json(400, {"error": "Invalid student ID"})
            return True
        skip_photo = query.get("skip_photo", ["0"])[0] == "1"
        stu_cols = (
            "id, student_name, father_name, mobile, course, batch, roll_no, reg_no, password, '' AS photo, "
            "COALESCE(reg_type, 'course') AS reg_type, COALESCE(dob, '') AS dob, COALESCE(gender, '') AS gender, "
            "COALESCE(last_qualification, '') AS last_qualification, COALESCE(qualification_marks, '') AS qualification_marks, "
            "COALESCE(passing_year, '') AS passing_year"
            if skip_photo else "*"
        )
        stu = cur.execute(f"SELECT {stu_cols} FROM students WHERE id = ?", (stu_id,)).fetchone()
        if not stu:
            handler._send_json(404, {"error": "Student not found"})
            return True
        stu_dict = db.sanitize_student(stu)
        res_cols = "id, student_name, roll_no, course, subject, total_questions, correct_answers, wrong_answers, not_attempted, total_marks, percentage, result_status, tab_switches, created_at"
        stu_keys = _student_result_keys(stu_dict)
        if stu_keys:
            ph = ",".join("?" for _ in stu_keys)
            results = [dict(r) for r in cur.execute(f"SELECT {res_cols} FROM results WHERE roll_no IN ({ph}) ORDER BY id DESC", stu_keys).fetchall()]
        else:
            results = []
        audit_rows = cur.execute(
            "SELECT id, changed_by, changes_json, changed_at FROM student_audit_logs WHERE student_id = ? ORDER BY id DESC",
            (stu_id,),
        ).fetchall()
        audit_logs = [{**dict(r), "changes": json.loads(r["changes_json"])} for r in audit_rows]
        handler._send_json(200, {"student": stu_dict, "results": results, "audit_logs": audit_logs})
        return True

    if path == "/api/students/photos":
        if not handler._require_role(conn, "admin"):
            return True
        raw_ids = query.get("ids", [""])[0].strip()
        id_list = []
        for part in raw_ids.split(","):
            pid = _parse_int_id(part)
            if pid is not None:
                id_list.append(pid)
        id_list = id_list[:40]
        if not id_list:
            handler._send_json(200, {"photos": {}})
            return True
        placeholders = ",".join(["?"] * len(id_list))
        rows = cur.execute(
            f"SELECT id, photo FROM students WHERE id IN ({placeholders})",
            id_list,
        ).fetchall()
        photos = {str(r["id"]): (r["photo"] or "") for r in rows if r["photo"]}
        handler._send_json(200, {"photos": photos})
        return True

    if path == "/api/students/next-reg-no":
        if not handler._require_role(conn, "admin"):
            return True
        handler._send_json(200, {"reg_no": db.generate_next_reg_no(cur)})
        return True

    if path == "/api/students/export":
        if not handler._require_role(conn, "admin"):
            return True
        rows = cur.execute("SELECT * FROM students ORDER BY id ASC").fetchall()
        exam_counts = {
            r["roll_no"]: r["cnt"]
            for r in cur.execute("SELECT roll_no, COUNT(*) AS cnt FROM results GROUP BY roll_no").fetchall()
        }
        headers = ["S.No", "Photo", "Regd. No", "Student Name", "Roll No", "Father's Name", "Course", "Batch", "Mobile No", "Exams Taken"]
        sheet_rows = [headers]
        photo_uris = []
        for idx, r in enumerate(rows, 1):
            sd = db.sanitize_student(r, include_admin_pwd=False)
            has_img = bool(sd.get("photo") and str(sd.get("photo")).startswith("data:image/"))
            photo_uris.append(sd.get("photo") if has_img else "")
            sheet_rows.append([
                idx,
                "" if has_img else "No Photo",
                sd.get("reg_no") or "",
                sd.get("student_name") or "",
                sd.get("roll_no") or "",
                sd.get("father_name") or "",
                sd.get("course") or "",
                sd.get("batch") or "Standard",
                sd.get("mobile") or "",
                exam_counts.get(sd.get("roll_no"), 0),
            ])
        xlsx_bytes = _build_students_xlsx(sheet_rows, photo_uris)
        handler.send_response(200)
        handler.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        handler.send_header("Content-Disposition", 'attachment; filename="Digital_Tech_Students.xlsx"')
        handler.send_header("Content-Length", str(len(xlsx_bytes)))
        handler.end_headers()
        handler.wfile.write(xlsx_bytes)
        return True

    if path == "/api/students":
        if not handler._require_role(conn, "admin"):
            return True
        compact = query.get("compact", ["0"])[0] == "1"
        pag_sql, pag_params = _pagination_clause(query)
        if compact:
            rows = cur.execute(
                f"SELECT id, student_name, reg_no, roll_no, course, batch FROM students ORDER BY id DESC{pag_sql}",
                pag_params,
            ).fetchall()
            handler._send_json(200, [dict(r) for r in rows])
            return True
        search = query.get("q", [""])[0].strip()
        include_photos = query.get("include_photos", ["1"])[0] != "0"
        select_cols = (
            "s.*, CASE WHEN s.photo IS NOT NULL AND SUBSTR(s.photo, 1, 11) = 'data:image/' THEN 1 ELSE 0 END AS has_photo"
            if include_photos
            else "s.id, s.student_name, s.father_name, s.mobile, s.course, s.batch, s.roll_no, s.reg_no, s.password, '' AS photo, "
                 "COALESCE(s.reg_type, 'course') AS reg_type, COALESCE(s.dob, '') AS dob, COALESCE(s.gender, '') AS gender, "
                 "COALESCE(s.last_qualification, '') AS last_qualification, COALESCE(s.qualification_marks, '') AS qualification_marks, "
                 "COALESCE(s.passing_year, '') AS passing_year, "
                 "CASE WHEN s.photo IS NOT NULL AND SUBSTR(s.photo, 1, 11) = 'data:image/' THEN 1 ELSE 0 END AS has_photo"
        )
        base_sql = (
            f"SELECT {select_cols}, COALESCE(a.cnt, 0) AS edit_count "
            "FROM students s "
            "LEFT JOIN (SELECT student_id, COUNT(*) AS cnt FROM student_audit_logs GROUP BY student_id) a "
            "ON a.student_id = s.id "
        )
        if search:
            like = f"%{search}%"
            rows = cur.execute(
                f"{base_sql} WHERE s.student_name LIKE ? OR s.reg_no LIKE ? OR s.roll_no LIKE ? OR s.course LIKE ? OR s.mobile LIKE ? ORDER BY s.id DESC{pag_sql}",
                [like, like, like, like, like] + pag_params,
            ).fetchall()
        else:
            rows = cur.execute(f"{base_sql} ORDER BY s.id DESC{pag_sql}", pag_params).fetchall()
        out = []
        for r in rows:
            ec = int(r["edit_count"] or 0)
            hp = bool(r["has_photo"])
            sd = db.sanitize_student(r)
            sd["edit_count"] = ec
            sd["has_photo"] = hp
            out.append(sd)
        handler._send_json(200, out)
        return True
    return False


def handle_post(handler, path, data, conn, cur, client_ip, raw_ip):
    if path == "/api/students":
        if not handler._require_role(conn, "admin"):
            return True
        name = str(data.get("student_name", "")).strip()
        father = str(data.get("father_name", "")).strip()
        mobile = str(data.get("mobile", "")).strip()
        course = str(data.get("course", "")).strip()
        batch = str(data.get("batch", "")).strip()
        roll_no = str(data.get("roll_no", "")).strip()
        reg_no = str(data.get("reg_no", "")).strip().upper()
        photo = str(data.get("photo", "")).strip()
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
            handler._send_json(400, {"error": "Please enter a valid 10-digit mobile number (used as login password)."})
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
            reg_exists = bool(reg_no and cur.execute("SELECT id FROM students WHERE reg_no = ?", (reg_no,)).fetchone())
            if not reg_no or reg_exists:
                reg_no = db.generate_next_reg_no(cur)
        else:
            if not roll_no:
                handler._send_json(400, {"error": "Please enter a Registration Number for Course students."})
                return True
            if cur.execute("SELECT id FROM students WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM(?))", (roll_no,)).fetchone():
                handler._send_json(409, {"error": f"Reg No '{roll_no}' already exists."})
                return True
            reg_no = ""

        pwd_hash = db.hash_password(mobile_digits)
        cur.execute("INSERT OR IGNORE INTO courses (name, course_type) VALUES (?, ?)", (course, "class" if reg_type == "scholarship" else "course"))
        cur.execute(
            "INSERT INTO students (student_name, father_name, mobile, course, batch, roll_no, reg_no, photo, password, password_plain, reg_type, dob, gender, last_qualification, qualification_marks, passing_year) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)",
            (name, father, mobile, course, batch, roll_no, reg_no, photo, pwd_hash, reg_type, dob, gender, last_qualification, qualification_marks, passing_year),
        )
        new_id = cur.lastrowid
        conn.commit()
        student_obj = {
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
            "has_password": bool(mobile_digits),
            "edit_count": 0,
        }
        handler._send_json(201, {"ok": True, "id": new_id, "reg_no": reg_no, "student": student_obj})
        return True

    if path == "/api/students/bulk-delete":
        sess = handler._require_role(conn, "admin")
        if not sess:
            return True
        raw_ids = data.get("ids") or []
        if not isinstance(raw_ids, list) or not raw_ids:
            handler._send_json(400, {"error": "No student IDs provided."})
            return True
        valid_ids = []
        for x in raw_ids:
            sid = _parse_int_id(x)
            if sid is not None and sid > 0:
                valid_ids.append(sid)
        valid_ids = list(dict.fromkeys(valid_ids))
        if not valid_ids:
            handler._send_json(400, {"error": "No valid student IDs provided."})
            return True
        deleted_count = _delete_students_cascade(cur, valid_ids)
        db.log_activity(cur, "admin", sess["user"].get("username", "admin"), "ADMIN_BULK_DELETE", "/api/students/bulk-delete", f"Deleted {deleted_count} student(s)", client_ip)
        conn.commit()
        handler._send_json(200, {"ok": True, "deleted": deleted_count, "ids": valid_ids})
        return True
    return False


def handle_put_student_self(handler, path, conn):
    if path == "/api/student/profile":
        if not handler._require_role(conn, "student"):
            return True
        handler._send_json(403, {"error": "Student profile and password edits are disabled. Please contact your Institute Admin."})
        return True
    return False


def handle_put(handler, path, data, conn, cur, client_ip, sess):
    if path.startswith("/api/students/"):
        student_id = _parse_int_id(path.split("/")[-1])
        if student_id is None:
            handler._send_json(400, {"error": "Invalid student ID"})
            return True
        name = str(data.get("student_name", "")).strip()
        father = str(data.get("father_name", "")).strip()
        mobile = str(data.get("mobile", "")).strip()
        course = str(data.get("course", "")).strip()
        batch = str(data.get("batch", "")).strip()
        roll_no = str(data.get("roll_no", "")).strip()
        reg_no = str(data.get("reg_no", "")).strip().upper()
        photo = str(data.get("photo", "")).strip()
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
            handler._send_json(400, {"error": "Please enter a valid 10-digit mobile number (used as login password)."})
            return True
        dup = find_duplicate_student(cur, name, father, dob, exclude_id=student_id)
        if dup:
            existing_id = (dup["reg_no"] or "").strip() if dup["reg_type"] == "scholarship" else (dup["roll_no"] or dup["reg_no"] or "").strip()
            handler._send_json(409, {
                "error": "Account already exists! Another student with the same Name, Father's Name, and Date of Birth is already registered.",
                "code": "DUPLICATE_STUDENT",
                "existing_reg_no": existing_id,
            })
            return True
        existing_row = cur.execute("SELECT reg_no, photo FROM students WHERE id = ?", (student_id,)).fetchone()
        if photo == "__KEEP__":
            photo = (existing_row["photo"] or "") if existing_row else ""
        if reg_type == "scholarship":
            roll_no = ""
            if not reg_no:
                reg_no = (existing_row["reg_no"] or "").strip() if existing_row else ""
            if not reg_no:
                reg_no = db.generate_next_reg_no(cur)
            elif cur.execute("SELECT id FROM students WHERE reg_no = ? AND id != ?", (reg_no, student_id)).fetchone():
                handler._send_json(409, {"error": f"Reg No '{reg_no}' already belongs to another student."})
                return True
        else:
            if not roll_no:
                handler._send_json(400, {"error": "Please enter a Registration Number for Course students."})
                return True
            if cur.execute("SELECT id FROM students WHERE UPPER(TRIM(roll_no)) = UPPER(TRIM(?)) AND id != ?", (roll_no, student_id)).fetchone():
                handler._send_json(409, {"error": f"Reg No '{roll_no}' already belongs to another student."})
                return True
            reg_no = ""
        cur.execute("INSERT OR IGNORE INTO courses (name, course_type) VALUES (?, ?)", (course, "class" if reg_type == "scholarship" else "course"))
        cur.execute(
            "UPDATE students SET student_name=?, father_name=?, mobile=?, course=?, batch=?, roll_no=?, reg_no=?, photo=?, password=?, password_plain='', reg_type=?, dob=?, gender=?, last_qualification=?, qualification_marks=?, passing_year=? WHERE id=?",
            (name, father, mobile, course, batch, roll_no, reg_no, photo, db.hash_password(mobile_digits), reg_type, dob, gender, last_qualification, qualification_marks, passing_year, student_id),
        )
        conn.commit()
        updated_row = cur.execute(
            "SELECT s.*, COALESCE(a.cnt, 0) AS edit_count FROM students s "
            "LEFT JOIN (SELECT student_id, COUNT(*) AS cnt FROM student_audit_logs GROUP BY student_id) a ON a.student_id = s.id "
            "WHERE s.id = ?",
            (student_id,),
        ).fetchone()
        sd = db.sanitize_student(updated_row) if updated_row else {
            "id": student_id, "student_name": name, "father_name": father, "mobile": mobile,
            "course": course, "batch": batch, "roll_no": roll_no, "reg_no": reg_no, "photo": photo,
            "reg_type": reg_type, "dob": dob, "gender": gender,
            "last_qualification": last_qualification, "qualification_marks": qualification_marks,
            "passing_year": passing_year,
            "has_password": True, "edit_count": 0,
        }
        if updated_row:
            sd["edit_count"] = int(updated_row["edit_count"] or 0)
        handler._send_json(200, {"ok": True, "reg_no": reg_no, "student": sd})
        return True
    return False


def handle_delete(handler, path, query, conn, cur, client_ip):
    if path.startswith("/api/students/"):
        sid = _parse_int_id(path.split("/")[-1])
        if sid is None:
            handler._send_json(400, {"error": "Invalid student ID"})
            return True
        _delete_students_cascade(cur, [sid])
        conn.commit()
        handler._send_json(200, {"ok": True})
        return True
    return False
