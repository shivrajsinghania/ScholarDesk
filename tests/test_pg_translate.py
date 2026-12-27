"""Regression tests for SQLite -> PostgreSQL SQL translation in backend/db.py."""

import backend.db as db


def test_qmark_and_percent_escaping_outside_quotes():
    sql, returning_id = db._translate_sql_pg("SELECT * FROM students WHERE student_name LIKE ? AND note = '100% ok?'")
    assert "%s" in sql
    assert "ILIKE" in sql
    assert "'100%% ok?'" in sql
    assert returning_id is False


def test_insert_or_replace_settings():
    sql, returning_id = db._translate_sql_pg("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)")
    assert sql.upper().startswith("INSERT INTO SETTINGS")
    assert "ON CONFLICT (KEY) DO UPDATE SET VALUE = EXCLUDED.VALUE" in sql.upper()
    assert "%s, %s" in sql
    assert returning_id is False


def test_insert_or_ignore_courses():
    sql, returning_id = db._translate_sql_pg("INSERT OR IGNORE INTO courses (name) VALUES (?)")
    assert sql.upper().startswith("INSERT INTO COURSES")
    assert "ON CONFLICT DO NOTHING" in sql.upper()
    assert returning_id is False


def test_insert_returning_id_for_students():
    sql, returning_id = db._translate_sql_pg(
        "INSERT INTO students (student_name, father_name) VALUES (?, ?)"
    )
    assert "RETURNING id" in sql
    assert returning_id is True


def test_like_inside_string_literal_not_rewritten():
    sql, _ = db._translate_sql_pg("SELECT * FROM questions WHERE question = 'I LIKE SQL' AND subject LIKE ?")
    assert "'I LIKE SQL'" in sql
    assert "subject ILIKE %s" in sql
