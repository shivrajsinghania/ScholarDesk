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


def test_health_and_static_assets(app_handler):
    status, data = _call_handler(app_handler, "GET", "/api/health")
    assert status == 200
    assert isinstance(data, dict)

    for asset in ("/", "/app.js", "/styles.css", "/sw.js", "/js/contracts.js"):
        st, _ = _call_handler(app_handler, "GET", asset)
        assert st == 200, f"Static asset failed: {asset} -> {st}"


def test_protected_routes_require_auth(app_handler):
    for route in ("/api/subjects", "/api/students", "/api/questions", "/api/results", "/api/settings"):
        st, _ = _call_handler(app_handler, "GET", route)
        assert st == 401, f"Expected 401 on unauthenticated {route}, got {st}"


def test_admin_login_subjects_exam_full_flow(app_handler):
    # Invalid admin login -> 401
    st, _ = _call_handler(app_handler, "POST", "/api/login", {"username": "admin", "password": "wrong"})
    assert st == 401

    # Valid default admin login on fresh isolated test DB -> 200 + token
    st, login_data = _call_handler(app_handler, "POST", "/api/login", {"username": "admin", "password": "1234"})
    assert st == 200
    admin_token = login_data["token"]
    assert admin_token

    # Add a question for English so exam flow has real data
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

    # Verify /api/subjects contract (string[] + counts dict)
    st, subj_data = _call_handler(app_handler, "GET", "/api/subjects", token=admin_token)
    assert st == 200
    assert isinstance(subj_data["subjects"], list)
    assert all(isinstance(s, str) for s in subj_data["subjects"])
    assert isinstance(subj_data["counts"], dict)
    assert subj_data["counts"].get("English", 0) >= 1

    # Create a student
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

    # Invalid student login -> 401
    st, _ = _call_handler(
        app_handler,
        "POST",
        "/api/student-login",
        {"reg_no": "DT-TEST-27", "password": "0000000000"},
    )
    assert st == 401

    # Valid student login -> 200 + token
    st, stu_login = _call_handler(
        app_handler,
        "POST",
        "/api/student-login",
        {"reg_no": "DT-TEST-27", "password": "9876543210"},
    )
    assert st == 200, f"Student login failed: {st} {stu_login}"
    stu_token = stu_login["token"]
    assert stu_token

    # Student can fetch exam questions for a subject AND ALL
    for target in ("English", "ALL"):
        st, exam_data = _call_handler(
            app_handler,
            "GET",
            f"/api/exam/questions?subject={target}&issue=1",
            token=stu_token,
        )
        assert st == 200, f"Exam questions failed for {target}: {st} {exam_data}"
        assert len(exam_data["questions"]) >= 1

    # Submit exam answers & verify result persists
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

    st, results_data = _call_handler(app_handler, "GET", "/api/results", token=admin_token)
    assert st == 200
    assert isinstance(results_data, list)
    assert len(results_data) >= 1
