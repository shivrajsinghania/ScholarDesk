"""End-to-end API & contract smoke tests for Digital Tech MCQ.

Runs in-memory against an isolated temporary SQLite database in pytest's tmp_path —
NEVER reads or modifies database/exam.db and requires no open TCP port.

Run:
    python -m pytest tests/test_app_smoke.py -v
"""

from __future__ import annotations

import io
import json
import os
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)


class _DummyServer:
    pass


def _call_handler(handler_cls, method: str, path: str, body=None, token: str | None = None):
    """Invoke AppHandler directly in-memory without opening a TCP socket."""
    payload = json.dumps(body).encode("utf-8") if body is not None else b""
    headers = [f"{method} {path} HTTP/1.1", "Host: localhost", "Connection: close"]
    if body is not None:
        headers.append("Content-Type: application/json")
        headers.append(f"Content-Length: {len(payload)}")
    if token:
        headers.append(f"Authorization: Bearer {token}")
    raw_request = ("\r\n".join(headers) + "\r\n\r\n").encode("utf-8") + payload

    output = io.BytesIO()
    handler = handler_cls.__new__(handler_cls)
    handler.rfile = io.BytesIO(raw_request)
    handler.wfile = output
    handler.client_address = ("127.0.0.1", 55000)
    handler.server = _DummyServer()
    handler.request_version = "HTTP/1.1"
    handler.protocol_version = "HTTP/1.1"
    handler.command = method
    handler.path = path
    handler.requestline = f"{method} {path} HTTP/1.1"
    handler.headers = None
    handler._headers_buffer = []

    handler.handle_one_request()

    raw_resp = output.getvalue()
    if b"\r\n\r\n" not in raw_resp:
        raise AssertionError(f"Malformed HTTP response for {method} {path}: {raw_resp!r}")
    head, resp_body = raw_resp.split(b"\r\n\r\n", 1)
    status_line = head.split(b"\r\n", 1)[0].decode("utf-8", errors="replace")
    status_code = int(status_line.split(" ")[1])
    text = resp_body.decode("utf-8", errors="replace")
    try:
        parsed = json.loads(text)
    except ValueError:
        parsed = text
    return status_code, parsed


@pytest.fixture(scope="module")
def app_handler(tmp_path_factory):
    import backend.config as cfg
    import backend.db as db
    import backend.handler as handler

    tmp_dir = tmp_path_factory.mktemp("dt_mcq_test")
    tmp_db = str(tmp_dir / "exam_test.db")
    old_db_path = cfg.DB_PATH
    old_db_module_path = getattr(db, "DB_PATH", None)
    old_env = os.environ.get("DB_PATH")

    cfg.DB_PATH = tmp_db
    if hasattr(db, "DB_PATH"):
        db.DB_PATH = tmp_db
    os.environ["DB_PATH"] = tmp_db

    db.init_db()
    yield handler.AppHandler

    cfg.DB_PATH = old_db_path
    if old_db_module_path is not None:
        db.DB_PATH = old_db_module_path
    if old_env is None:
        os.environ.pop("DB_PATH", None)
    else:
        os.environ["DB_PATH"] = old_env


@pytest.fixture(scope="module")
def admin_token(app_handler):
    st, data = _call_handler(app_handler, "POST", "/api/login", {"username": "admin", "password": "1234"})
    assert st == 200 and data.get("token"), f"Admin login failed: {st} {data}"
    return data["token"]


def test_health_branding_and_static_assets(app_handler):
    status, data = _call_handler(app_handler, "GET", "/api/health")
    assert status == 200
    assert data.get("ok") is True

    st, brand = _call_handler(app_handler, "GET", "/api/branding")
    assert st == 200
    assert "institute_name" in brand

    assets = (
        "/",
        "/app.js",
        "/styles.css",
        "/mobile.css",
        "/sw.js",
        "/js/contracts.js",
        "/js/auth-portal.js",
        "/js/dashboard.js",
        "/js/students.js",
        "/js/questions.js",
        "/js/exam-runner.js",
        "/js/results.js",
        "/js/cert-print.js",
        "/js/settings.js",
        "/css/base.css",
        "/css/components.css",
        "/css/portal.css",
        "/css/exam.css",
        "/css/cards-certs.css",
        "/css/print.css",
    )
    for asset in assets:
        st, _ = _call_handler(app_handler, "GET", asset)
        assert st == 200, f"Static asset failed: {asset} -> {st}"


def test_protected_routes_require_auth(app_handler):
    for route in ("/api/subjects", "/api/students", "/api/questions", "/api/results", "/api/settings", "/api/dashboard"):
        st, _ = _call_handler(app_handler, "GET", route)
        assert st == 401, f"Expected 401 on unauthenticated {route}, got {st}"


def test_courses_subjects_and_questions_crud_bulk(app_handler, admin_token):
    # Invalid admin login -> 401
    st, _ = _call_handler(app_handler, "POST", "/api/login", {"username": "admin", "password": "wrong"})
    assert st == 401

    # Courses GET & POST
    st, c_data = _call_handler(app_handler, "GET", "/api/courses")
    assert st == 200 and isinstance(c_data.get("courses"), list)
    st, _ = _call_handler(app_handler, "POST", "/api/courses", {"name": "DCA-SMOKE"}, token=admin_token)
    assert st in (200, 201)

    # Create single question
    st, q_res = _call_handler(
        app_handler,
        "POST",
        "/api/questions",
        {
            "subject": "English",
            "question": "What is the synonym of 'Quick'?",
            "option_a": "Fast",
            "option_b": "Slow",
            "option_c": "Late",
            "option_d": "Weak",
            "correct_answer": "A",
            "marks": 1,
        },
        token=admin_token,
    )
    assert st in (200, 201), f"Failed creating question: {st} {q_res}"

    # Bulk create questions
    st, bulk_res = _call_handler(
        app_handler,
        "POST",
        "/api/questions/bulk",
        {
            "questions": [
                {
                    "subject": "English",
                    "question": "Antonym of 'Hot'?",
                    "option_a": "Warm",
                    "option_b": "Cold",
                    "option_c": "Dry",
                    "option_d": "Bright",
                    "correct_answer": "B",
                    "marks": 1,
                },
                {
                    "subject": "English",
                    "question": "Plural of 'Child'?",
                    "option_a": "Childs",
                    "option_b": "Childes",
                    "option_c": "Children",
                    "option_d": "Childrens",
                    "correct_answer": "C",
                    "marks": 1,
                },
            ],
        },
        token=admin_token,
    )
    assert st in (200, 201), f"Bulk create failed: {st} {bulk_res}"

    # Filter questions by subject
    st, q_list = _call_handler(app_handler, "GET", "/api/questions?subject=English", token=admin_token)
    assert st == 200 and isinstance(q_list, list) and len(q_list) >= 3

    # Update & delete one question
    target_qid = q_list[-1]["id"]
    st, _ = _call_handler(
        app_handler,
        "PUT",
        f"/api/questions/{target_qid}",
        {
            "subject": "English",
            "question": "Updated plural of 'Child'?",
            "option_a": "Childs",
            "option_b": "Childes",
            "option_c": "Children",
            "option_d": "Childrens",
            "correct_answer": "C",
            "marks": 2,
        },
        token=admin_token,
    )
    assert st == 200

    st, _ = _call_handler(app_handler, "POST", "/api/questions/bulk-delete", {"ids": [target_qid]}, token=admin_token)
    assert st == 200

    # Verify /api/subjects canonical contract
    st, subj_data = _call_handler(app_handler, "GET", "/api/subjects", token=admin_token)
    assert st == 200
    assert isinstance(subj_data["subjects"], list)
    assert all(isinstance(s, str) for s in subj_data["subjects"])
    assert isinstance(subj_data["counts"], dict)
    assert isinstance(subj_data["marks"], dict)
    assert isinstance(subj_data["categories"], dict)
    assert subj_data["counts"].get("English", 0) >= 2


def test_student_crud_login_profile_and_bulk_delete(app_handler, admin_token):
    # Create student -> must return has_password: True when 10-digit mobile provided
    st, stu_res = _call_handler(
        app_handler,
        "POST",
        "/api/students",
        {
            "student_name": "Test Student",
            "father_name": "Test Father",
            "reg_no": "DT-TEST-27",
            "mobile": "9876543210",
            "course": "ADCA",
            "batch": "Morning",
        },
        token=admin_token,
    )
    assert st in (200, 201), f"Failed creating student: {st} {stu_res}"
    assert stu_res["student"]["has_password"] is True
    stu_id = stu_res["id"]

    # Update student (PUT)
    st, _ = _call_handler(
        app_handler,
        "PUT",
        f"/api/students/{stu_id}",
        {
            "student_name": "Test Student Updated",
            "father_name": "Test Father",
            "reg_no": "DT-TEST-27",
            "mobile": "9876543210",
            "course": "ADCA",
            "batch": "Evening",
        },
        token=admin_token,
    )
    assert st == 200

    # Invalid student login -> 401
    st, _ = _call_handler(
        app_handler,
        "POST",
        "/api/student-login",
        {"reg_no": "DT-TEST-27", "password": "0000000000"},
    )
    assert st == 401

    # Valid student login with reg_no AND roll_no fallback
    for payload in (
        {"reg_no": "DT-TEST-27", "password": "9876543210"},
        {"roll_no": "DT-TEST-27", "password": "9876543210"},
    ):
        st, stu_login = _call_handler(app_handler, "POST", "/api/student-login", payload)
        assert st == 200 and stu_login.get("token"), f"Student login failed: {st} {stu_login}"

    stu_token = stu_login["token"]

    # Student profile read
    st, prof = _call_handler(app_handler, "GET", "/api/student/profile", token=stu_token)
    assert st == 200 and prof.get("student", {}).get("reg_no") == "DT-TEST-27"

    # Create two disposable students and verify DELETE + bulk-delete
    st, s2 = _call_handler(
        app_handler,
        "POST",
        "/api/students",
        {"student_name": "Temp One", "father_name": "F1", "reg_no": "DT-TMP1-27", "mobile": "9111111111", "course": "ADCA"},
        token=admin_token,
    )
    assert st in (200, 201)
    st, s3 = _call_handler(
        app_handler,
        "POST",
        "/api/students",
        {"student_name": "Temp Two", "father_name": "F2", "reg_no": "DT-TMP2-27", "mobile": "9222222222", "course": "ADCA"},
        token=admin_token,
    )
    assert st in (200, 201)
    st, _ = _call_handler(app_handler, "DELETE", f"/api/students/{s2['id']}", token=admin_token)
    assert st == 200
    st, _ = _call_handler(app_handler, "POST", "/api/students/bulk-delete", {"ids": [s3["id"]]}, token=admin_token)
    assert st == 200


def test_exam_flow_results_review_and_settings(app_handler, admin_token):
    st, stu_login = _call_handler(
        app_handler,
        "POST",
        "/api/student-login",
        {"reg_no": "DT-TEST-27", "password": "9876543210"},
    )
    assert st == 200
    stu_token = stu_login["token"]

    # Exam issuing for English & ALL
    exam_data = None
    for target in ("English", "ALL"):
        st, exam_data = _call_handler(
            app_handler,
            "GET",
            f"/api/exam/questions?subject={target}&issue=1",
            token=stu_token,
        )
        assert st == 200, f"Exam questions failed for {target}: {st} {exam_data}"
        assert len(exam_data["questions"]) >= 1

    # Submit exam
    qid = str(exam_data["questions"][0]["id"])
    st, submit_data = _call_handler(
        app_handler,
        "POST",
        "/api/exam/submit",
        {
            "subject": "English",
            "answers": {qid: "A"},
            "attempt_id": exam_data.get("attempt_id", ""),
            "tab_switches": 0,
        },
        token=stu_token,
    )
    assert st in (200, 201), f"Exam submit failed: {st} {submit_data}"

    # Verify /api/results returns a JSON list
    st, results_data = _call_handler(app_handler, "GET", "/api/results", token=admin_token)
    assert st == 200
    assert isinstance(results_data, list)
    assert len(results_data) >= 1

    # Answer review modal endpoint
    rid = results_data[0]["id"]
    st, review_data = _call_handler(app_handler, "GET", f"/api/results/{rid}", token=admin_token)
    assert st == 200 and isinstance(review_data, dict)

    # Settings read & update
    st, settings_data = _call_handler(app_handler, "GET", "/api/settings", token=admin_token)
    assert st == 200 and isinstance(settings_data, dict)
    st, _ = _call_handler(
        app_handler,
        "PUT",
        "/api/settings",
        {
            "institute_name": settings_data.get("institute_name", "DIGITAL TECH"),
            "software_title": settings_data.get("software_title", "Digital Tech MCQ"),
            "exam_duration_minutes": "25",
            "pass_percentage": "40",
        },
        token=admin_token,
    )
    assert st == 200
    st, updated_settings = _call_handler(app_handler, "GET", "/api/settings", token=admin_token)
    assert st == 200 and str(updated_settings.get("exam_duration_minutes")) == "25"


def test_scholarship_registration_course_types_and_v7_migration(app_handler, admin_token, tmp_path, monkeypatch):
    import sqlite3
    import backend.config as cfg
    import backend.db as db

    # 1. Course vs Class separation in /api/courses
    st, _ = _call_handler(app_handler, "POST", "/api/courses", {"name": "Class 10", "type": "class"}, token=admin_token)
    assert st == 201
    st, c_data = _call_handler(app_handler, "GET", "/api/courses")
    assert st == 200
    assert c_data["course_types"]["Class 10"] == "class"

    # 2. Scholarship student registration requires extra fields and persists them
    st, bad = _call_handler(
        app_handler,
        "POST",
        "/api/students",
        {"student_name": "Missing Schol", "father_name": "Father", "mobile": "9876543210", "course": "Class 10", "reg_type": "scholarship"},
        token=admin_token,
    )
    assert st == 400 and "Scholarship" in bad["error"]

    st, created = _call_handler(
        app_handler,
        "POST",
        "/api/students",
        {
            "student_name": "Scholarship Star",
            "father_name": "Father Star",
            "mobile": "9876543211",
            "course": "Class 10",
            "reg_type": "scholarship",
            "dob": "2008-05-14",
            "gender": "Female",
            "last_qualification": "9th",
            "qualification_marks": "91%",
            "passing_year": "2026",
        },
        token=admin_token,
    )
    assert st == 201
    assert created["student"]["reg_type"] == "scholarship"
    assert created["student"]["dob"] == "2008-05-14"

    # 3. Verify upgrading a legacy schema_v='7' DB adds all new columns cleanly
    legacy_db = tmp_path / "legacy_v7.db"
    conn = sqlite3.connect(legacy_db)
    conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)")
    conn.execute("INSERT INTO settings (key, value) VALUES ('schema_v', '7')")
    conn.execute("CREATE TABLE admin (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, password_plain TEXT DEFAULT '')")
    conn.execute("CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, student_name TEXT, father_name TEXT, mobile TEXT, course TEXT, batch TEXT, roll_no TEXT, photo TEXT, password TEXT DEFAULT '', password_plain TEXT DEFAULT '', reg_no TEXT DEFAULT '')")
    conn.execute("CREATE TABLE courses (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL)")
    conn.commit()
    conn.close()

    monkeypatch.setattr(cfg, "DB_PATH", str(legacy_db))
    db.init_db()

    conn2 = sqlite3.connect(legacy_db)
    stu_cols = {r[1] for r in conn2.execute("PRAGMA table_info(students)").fetchall()}
    crs_cols = {r[1] for r in conn2.execute("PRAGMA table_info(courses)").fetchall()}
    conn2.close()
    assert {"reg_type", "dob", "gender", "last_qualification", "qualification_marks", "passing_year"} <= stu_cols
    assert "course_type" in crs_cols


def test_course_student_dob_gender_and_smart_ai_prompt(app_handler, admin_token):
    import backend.ai_engine as ai_engine

    # Course student preserves DOB and Gender
    st, res = _call_handler(
        app_handler,
        "POST",
        "/api/students",
        {
            "student_name": "Course DOB User",
            "father_name": "Father Name",
            "mobile": "9876543222",
            "course": "ADCA",
            "reg_type": "course",
            "dob": "2006-03-10",
            "gender": "Male",
        },
        token=admin_token,
    )
    assert st == 201
    assert res["student"]["dob"] == "2006-03-10"
    assert res["student"]["gender"] == "Male"

    # Generic AI trigger ("go") triggers autonomous syllabus prompt + Hindi support
    sys_p, usr_p = ai_engine.build_professional_mcq_prompt("Math", 15, "Hard", "go", language="hi")
    assert "EXACTLY 15" in sys_p
    assert "Autonomous Syllabus Mode" in usr_p
    assert "Devanagari" in usr_p


def test_student_delete_cascades_results_and_certificates(app_handler, admin_token):
    # Create a question, register a student, submit an exam, then delete student -> results must be gone too
    _call_handler(
        app_handler,
        "POST",
        "/api/questions",
        {
            "subject": "CascadeSubj",
            "question": "2+2=?",
            "option_a": "3",
            "option_b": "4",
            "option_c": "5",
            "option_d": "6",
            "correct_answer": "Option B",
            "marks": 1,
        },
        token=admin_token,
    )
    st, stu_res = _call_handler(
        app_handler,
        "POST",
        "/api/student-register",
        {
            "student_name": "Cascade Kid",
            "father_name": "Cascade Dad",
            "mobile": "9876501234",
            "course": "ADCA",
            "dob": "2007-04-12",
            "gender": "Male",
        },
    )
    assert st == 201
    stu_id = stu_res["student"]["id"]
    stu_reg = stu_res["student"]["reg_no"]
    stu_tok = stu_res["token"]

    st, q_res = _call_handler(app_handler, "GET", "/api/exam/questions?subject=CascadeSubj&issue=1", token=stu_tok)
    assert st == 200 and len(q_res["questions"]) == 1
    qid = str(q_res["questions"][0]["id"])
    st, sub_res = _call_handler(
        app_handler,
        "POST",
        "/api/exam/submit",
        {"subject": "CascadeSubj", "answers": {qid: "B"}, "attempt_id": q_res["attempt_id"]},
        token=stu_tok,
    )
    assert st in (200, 201)

    st, all_res = _call_handler(app_handler, "GET", "/api/results", token=admin_token)
    assert any(r["roll_no"] == stu_reg for r in all_res)

    st, _ = _call_handler(app_handler, "DELETE", f"/api/students/{stu_id}", token=admin_token)
    assert st == 200

    st, after_res = _call_handler(app_handler, "GET", "/api/results", token=admin_token)
    assert not any(r["roll_no"] == stu_reg for r in after_res)
