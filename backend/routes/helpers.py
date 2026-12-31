"""Shared parsing, CSV/XLSX export, image decode, and session cache helpers."""

import base64
import gzip
import hashlib
import io
import json
import mimetypes
import os
import re
import secrets
import threading
import time
import zipfile
from datetime import datetime, timedelta
from xml.sax.saxutils import escape as xml_escape

import backend.config as cfg

_SESSION_CACHE = {}  # token -> (session_dict, expires_at_str, cached_monotonic)
_SESSION_CACHE_LOCK = threading.Lock()
_SESSION_CACHE_TTL = 60.0
_DEFAULT_ADMIN_HASH_CACHE = {"hash": None, "is_default": False}


def create_session(conn, role, user_dict):
    token = secrets.token_urlsafe(24)
    expires = (datetime.now() + timedelta(hours=12)).strftime("%Y-%m-%d %H:%M:%S")
    slim_user = {k: v for k, v in (user_dict or {}).items() if k != "photo"}
    cur = conn.cursor()
    if secrets.randbelow(20) == 0:
        cur.execute("DELETE FROM sessions WHERE expires_at < ?", (datetime.now().strftime("%Y-%m-%d %H:%M:%S"),))
    cur.execute(
        "INSERT INTO sessions (token, role, user_json, expires_at) VALUES (?, ?, ?, ?)",
        (token, role, json.dumps(slim_user), expires),
    )
    conn.commit()
    sess_obj = {"token": token, "role": role, "user": slim_user}
    with _SESSION_CACHE_LOCK:
        if len(_SESSION_CACHE) > 200:
            _SESSION_CACHE.clear()
        _SESSION_CACHE[token] = (sess_obj, expires, time.monotonic())
    return token


def evict_session_cache(token):
    if not token:
        return
    with _SESSION_CACHE_LOCK:
        _SESSION_CACHE.pop(token, None)


def get_session(conn, token):
    if not token:
        return None
    now_mono = time.monotonic()
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with _SESSION_CACHE_LOCK:
        cached = _SESSION_CACHE.get(token)
        if cached is not None:
            sess_obj, exp_str, ts = cached
            if (now_mono - ts) < _SESSION_CACHE_TTL and exp_str >= now_str:
                return sess_obj
            _SESSION_CACHE.pop(token, None)
    row = conn.execute("SELECT * FROM sessions WHERE token = ?", (token,)).fetchone()
    if not row:
        return None
    if row["expires_at"] < now_str:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        conn.commit()
        evict_session_cache(token)
        return None
    sess_obj = {"token": token, "role": row["role"], "user": json.loads(row["user_json"])}
    with _SESSION_CACHE_LOCK:
        if len(_SESSION_CACHE) > 200:
            _SESSION_CACHE.clear()
        _SESSION_CACHE[token] = (sess_obj, row["expires_at"], now_mono)
    return sess_obj


def serve_static_file(handler, path):
    clean = path.rstrip("/") or "/"
    rel_path = "index.html" if clean in ("/", "/admin", "/student", "/institute", "/login") else path.lstrip("/")
    safe_path = os.path.normpath(os.path.join(cfg.WEB_DIR, rel_path))
    if os.path.commonpath([cfg.WEB_DIR, safe_path]) != cfg.WEB_DIR or not os.path.isfile(safe_path):
        handler.send_error(404, "File not found")
        return
    mime_type, _ = mimetypes.guess_type(safe_path)
    mime_type = mime_type or "application/octet-stream"
    with open(safe_path, "rb") as f:
        data = f.read()
    etag = f'"{hashlib.md5(data).hexdigest()[:16]}"'
    inm = (handler.headers.get("If-None-Match") or "").strip()
    if inm == etag or inm == f"W/{etag}":
        handler.send_response(304)
        handler.send_header("ETag", etag)
        handler.send_header("X-Content-Type-Options", "nosniff")
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        handler.end_headers()
        return
    compressible = (
        mime_type.startswith("text/")
        or mime_type in ("application/javascript", "text/javascript", "application/json", "image/svg+xml")
    )
    use_gzip = compressible and len(data) > 1024 and "gzip" in (handler.headers.get("Accept-Encoding") or "").lower()
    if use_gzip:
        data = gzip.compress(data, compresslevel=5)
    try:
        handler.send_response(200)
        ct = f"{mime_type}; charset=utf-8" if mime_type.startswith("text/") or mime_type == "application/javascript" else mime_type
        handler.send_header("Content-Type", ct)
        handler.send_header("ETag", etag)
        if use_gzip:
            handler.send_header("Content-Encoding", "gzip")
            handler.send_header("Vary", "Accept-Encoding")
        handler.send_header("X-Content-Type-Options", "nosniff")
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        if rel_path.endswith((".html", ".css", ".js")):
            handler.send_header("Cache-Control", "no-cache, must-revalidate")
        elif rel_path.endswith((".png", ".jpg", ".jpeg", ".webp", ".svg", ".woff", ".woff2", ".ico")):
            handler.send_header("Cache-Control", "public, max-age=86400")
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
        return


def _col_letter(idx):
    out = ""
    while idx > 0:
        idx, rem = divmod(idx - 1, 26)
        out = chr(65 + rem) + out
    return out


def _parse_int_id(raw):
    s = str(raw or "").strip()
    return int(s) if s.isdigit() else None


def _student_primary_id(stu):
    if not stu:
        return ""
    reg = str(stu.get("reg_no", "") or "").strip()
    roll = str(stu.get("roll_no", "") or "").strip()
    return reg or roll


def _student_result_keys(stu):
    if not stu:
        return []
    keys = []
    for k in (stu.get("reg_no"), stu.get("roll_no")):
        val = str(k or "").strip()
        if val and val not in keys:
            keys.append(val)
    return keys


def _safe_int(val, default=0, min_v=None, max_v=None):
    try:
        if val is None or isinstance(val, bool):
            n = default
        elif isinstance(val, str):
            s = val.strip()
            n = int(s) if s else default
        else:
            n = int(val)
    except (TypeError, ValueError):
        n = default
    if min_v is not None and n < min_v:
        n = min_v
    if max_v is not None and n > max_v:
        n = max_v
    return n


def _pagination_clause(query):
    lim_raw = query.get("limit", [""])[0].strip()
    off_raw = query.get("offset", [""])[0].strip()
    if lim_raw:
        lim = _safe_int(lim_raw, default=50, min_v=1, max_v=1000)
        off = _safe_int(off_raw, default=0, min_v=0) if off_raw else 0
        return " LIMIT ? OFFSET ?", [lim, off]
    if off_raw:
        off = _safe_int(off_raw, default=0, min_v=0)
        return " LIMIT 1000 OFFSET ?", [off]
    return "", []


def _normalize_option_letter(val, q_row=None):
    """Extract canonical option letter 'A'|'B'|'C'|'D' from any stored format."""
    s = str(val or "").strip()
    if not s:
        return ""
    m = re.match(r"^(?:option\s*)?\(?([A-Da-d])\)?[.\s:]*$", s, re.IGNORECASE)
    if m:
        return m.group(1).upper()
    if q_row is not None:
        s_low = re.sub(r"\s+", " ", s.lower())
        for letter, col in (("A", "option_a"), ("B", "option_b"), ("C", "option_c"), ("D", "option_d")):
            opt_txt = re.sub(r"\s+", " ", str(q_row[col] or "").strip().lower())
            if opt_txt and opt_txt == s_low:
                return letter
    return s.upper()


def _canonical_correct_answer(val, q_row=None):
    letter = _normalize_option_letter(val, q_row)
    return f"Option {letter}" if letter in ("A", "B", "C", "D") else str(val or "").strip()


def _csv_safe(val):
    s = str(val if val is not None else "")
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def _decode_data_uri_image(data_uri):
    """Decode a data:image/...;base64,... string into (ext, raw_bytes) or (None, None)."""
    if not data_uri or not isinstance(data_uri, str) or not data_uri.startswith("data:image/"):
        return None, None
    try:
        header, b64 = data_uri.split(",", 1)
        mime = header.split(";", 1)[0].split(":", 1)[1].strip().lower()
        ext_map = {"image/jpeg": "jpeg", "image/jpg": "jpeg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
        ext = ext_map.get(mime)
        if not ext:
            return None, None
        raw = base64.b64decode(b64)
        return (ext, raw) if raw else (None, None)
    except Exception:
        return None, None


def _build_students_xlsx(rows, photo_uris=None):
    """Build a structured, styled .xlsx workbook with embedded student photos using Python stdlib."""
    photo_uris = photo_uris or []
    col_widths = [7, 13, 16, 24, 14, 22, 18, 15, 16, 13]
    cols_xml = "".join(
        f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>'
        for i, w in enumerate(col_widths, 1)
    )

    media_files = []
    img_counter = 0
    for idx, uri in enumerate(photo_uris):
        ext, raw = _decode_data_uri_image(uri)
        if ext and raw:
            img_counter += 1
            r_id = f"rId{img_counter}"
            fname = f"photo_{img_counter}.{ext}"
            media_files.append((idx + 1, r_id, ext, fname, raw))

    has_photos = len(media_files) > 0
    photo_row_set = {m[0] + 1 for m in media_files}

    row_xml_parts = []
    for r_idx, row in enumerate(rows, 1):
        cells = []
        for c_idx, val in enumerate(row, 1):
            ref = f"{_col_letter(c_idx)}{r_idx}"
            if r_idx == 1:
                style_id = "1"
            elif c_idx in (1, 2, 10):
                style_id = "3"
            else:
                style_id = "2"
            if isinstance(val, (int, float)) and r_idx > 1:
                cells.append(f'<c r="{ref}" s="{style_id}"><v>{val}</v></c>')
            else:
                txt = xml_escape(str(val or ""))
                cells.append(f'<c r="{ref}" t="inlineStr" s="{style_id}"><is><t>{txt}</t></is></c>')
        if r_idx == 1:
            ht = ' ht="26" customHeight="1"'
        elif r_idx in photo_row_set:
            ht = ' ht="58" customHeight="1"'
        else:
            ht = ' ht="28" customHeight="1"'
        row_xml_parts.append(f'<row r="{r_idx}"{ht}>{"".join(cells)}</row>')

    drawing_tag = '<drawing r:id="rId1"/>' if has_photos else ""
    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<cols>{cols_xml}</cols>'
        f'<sheetData>{"".join(row_xml_parts)}</sheetData>'
        f'{drawing_tag}'
        '</worksheet>'
    )
    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="2">'
        '<font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
        '</fonts>'
        '<fills count="3">'
        '<fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>'
        '</fills>'
        '<borders count="2">'
        '<border><left/><right/><top/><bottom/><diagonal/></border>'
        '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border>'
        '</borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="4">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>'
        '</cellXfs>'
        '</styleSheet>'
    )

    extra_ct = ""
    if has_photos:
        used_exts = {m[2] for m in media_files}
        mime_map = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}
        for ext in sorted(used_exts):
            extra_ct += f'<Default Extension="{ext}" ContentType="{mime_map[ext]}"/>'
        extra_ct += '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        f'{extra_ct}'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        '</Types>'
    )
    rels_root = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Students" sheetId="1" r:id="rId1"/></sheets>'
        '</workbook>'
    )
    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '</Relationships>'
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels_root)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
        zf.writestr("xl/styles.xml", styles_xml)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)

        if has_photos:
            sheet_rels = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>'
                '</Relationships>'
            )
            drawing_rels_items = []
            anchors_xml = []
            for pic_num, (row_0, r_id, ext, fname, raw) in enumerate(media_files, 1):
                zf.writestr(f"xl/media/{fname}", raw)
                drawing_rels_items.append(
                    f'<Relationship Id="{r_id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/{fname}"/>'
                )
                anchors_xml.append(
                    '<xdr:twoCellAnchor editAs="oneCell">'
                    f'<xdr:from><xdr:col>1</xdr:col><xdr:colOff>114300</xdr:colOff><xdr:row>{row_0}</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from>'
                    f'<xdr:to><xdr:col>1</xdr:col><xdr:colOff>742950</xdr:colOff><xdr:row>{row_0}</xdr:row><xdr:rowOff>695325</xdr:rowOff></xdr:to>'
                    '<xdr:pic>'
                    f'<xdr:nvPicPr><xdr:cNvPr id="{pic_num + 1}" name="Photo {pic_num}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>'
                    f'<xdr:blipFill><a:blip r:embed="{r_id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'
                    '<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>'
                    '</xdr:pic>'
                    '<xdr:clientData/>'
                    '</xdr:twoCellAnchor>'
                )
            drawing_xml = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" '
                'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                f'{"".join(anchors_xml)}'
                '</xdr:wsDr>'
            )
            drawing_rels = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                f'{"".join(drawing_rels_items)}'
                '</Relationships>'
            )
            zf.writestr("xl/worksheets/_rels/sheet1.xml.rels", sheet_rels)
            zf.writestr("xl/drawings/drawing1.xml", drawing_xml)
            zf.writestr("xl/drawings/_rels/drawing1.xml.rels", drawing_rels)

    return buf.getvalue()


def _normalize_person_text(val):
    return " ".join(str(val or "").strip().split()).lower()


def find_duplicate_student(cur, student_name, father_name, dob, exclude_id=None):
    """Return existing student row if same normalized (name, father_name, dob) exists."""
    norm_name = _normalize_person_text(student_name)
    norm_father = _normalize_person_text(father_name)
    norm_dob = str(dob or "").strip()
    if not (norm_name and norm_father and norm_dob):
        return None
    if exclude_id is not None:
        rows = cur.execute(
            "SELECT id, student_name, father_name, dob, reg_no, roll_no, reg_type FROM students WHERE TRIM(COALESCE(dob, '')) = ? AND id != ?",
            (norm_dob, exclude_id),
        ).fetchall()
    else:
        rows = cur.execute(
            "SELECT id, student_name, father_name, dob, reg_no, roll_no, reg_type FROM students WHERE TRIM(COALESCE(dob, '')) = ?",
            (norm_dob,),
        ).fetchall()
    for row in rows:
        if (
            _normalize_person_text(row["student_name"]) == norm_name
            and _normalize_person_text(row["father_name"]) == norm_father
        ):
            return row
    return None

