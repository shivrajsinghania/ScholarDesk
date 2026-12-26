import csv
import gzip
import hashlib
import http.server
import io
import json
import logging
import mimetypes
import os
import re
import secrets
import threading
import urllib.error
import urllib.parse
import webbrowser
import zipfile
from datetime import datetime, timedelta
from xml.sax.saxutils import escape as xml_escape

import time
import backend.ai_engine as ai_engine
import backend.config as cfg
import backend.db as db

_SESSION_CACHE = {}  # token -> (session_dict, expires_at_str, cached_monotonic)
_SESSION_CACHE_LOCK = threading.Lock()
_SESSION_CACHE_TTL = 60.0
_DEFAULT_ADMIN_HASH_CACHE = {"hash": None, "is_default": False}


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
    import base64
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


class AppHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _client_ip(self):
        if cfg.IS_CLOUD_ENV:
            fwd = self.headers.get("X-Forwarded-For", "").split(",")[0].strip()
            if fwd:
                return fwd
        return self.client_address[0]

    def _public_url(self):
        proto = self.headers.get("X-Forwarded-Proto", "").split(",")[0].strip()
        host = self.headers.get("Host", "").strip()
        if cfg.IS_CLOUD_ENV and host:
            scheme = proto or "https"
            return f"{scheme}://{host}"
        return f"http://{cfg.get_lan_ip()}:{cfg.ACTIVE_PORT}"

    def _create_session(self, conn, role, user_dict):
        token = secrets.token_urlsafe(24)
        expires = (datetime.now() + timedelta(hours=12)).strftime("%Y-%m-%d %H:%M:%S")
        # Keep session payload tiny (never store 100KB+ base64 student photos in sessions table)
        slim_user = {k: v for k, v in (user_dict or {}).items() if k != "photo"}
        cur = conn.cursor()
        # Only prune expired sessions occasionally (~5% of logins) to avoid an extra DB round-trip per login
        if secrets.randbelow(20) == 0:
            cur.execute("DELETE FROM sessions WHERE expires_at < ?", (datetime.now().strftime("%Y-%m-%d %H:%M:%S"),))
        cur.execute(
            "INSERT INTO sessions (token, role, user_json, expires_at) VALUES (?, ?, ?, ?)",
            (token, role, json.dumps(slim_user), expires),
        )
        conn.commit()
        # Pre-warm in-memory session cache so the immediate next API calls skip DB lookup
        sess_obj = {"token": token, "role": role, "user": slim_user}
        with _SESSION_CACHE_LOCK:
            if len(_SESSION_CACHE) > 200:
                _SESSION_CACHE.clear()
            _SESSION_CACHE[token] = (sess_obj, expires, time.monotonic())
        return token

    def _get_token(self):
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        return ""

    def _evict_session_cache(self, token):
        if not token:
            return
        with _SESSION_CACHE_LOCK:
            _SESSION_CACHE.pop(token, None)

    def _get_session(self, conn):
        token = self._get_token()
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
            self._evict_session_cache(token)
            return None
        sess_obj = {"token": token, "role": row["role"], "user": json.loads(row["user_json"])}
        with _SESSION_CACHE_LOCK:
            if len(_SESSION_CACHE) > 200:
                _SESSION_CACHE.clear()
            _SESSION_CACHE[token] = (sess_obj, row["expires_at"], now_mono)
        return sess_obj

    def _require_role(self, conn, *allowed_roles):
        sess = self._get_session(conn)
        if not sess or sess["role"] not in allowed_roles:
            self._send_json(401, {"error": "Session expired or unauthorized. Please sign in again."})
            return None
        return sess

    def _send_json(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        use_gzip = len(body) > 1024 and "gzip" in (self.headers.get("Accept-Encoding") or "").lower()
        if use_gzip:
            body = gzip.compress(body, compresslevel=5)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        raw_len = self.headers.get("Content-Length")
        if raw_len is None or str(raw_len).strip() == "":
            return {}
        length = _safe_int(raw_len, default=-1)
        if length < 0:
            raise json.JSONDecodeError("Invalid Content-Length header", str(raw_len), 0)
        if length == 0:
            return {}
        if length > 15_000_000:
            raise ValueError("Payload too large (max 15 MB)")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self):
        try:
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path.startswith("/api/"):
                self._handle_api_get(parsed.path, urllib.parse.parse_qs(parsed.query))
            else:
                self._serve_static(parsed.path)
        except Exception:
            logging.exception("Unhandled error in GET %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def do_POST(self):
        try:
            self._handle_api_post(urllib.parse.urlparse(self.path).path)
        except Exception:
            logging.exception("Unhandled error in POST %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def do_PUT(self):
        try:
            self._handle_api_put(urllib.parse.urlparse(self.path).path)
        except Exception:
            logging.exception("Unhandled error in PUT %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def do_DELETE(self):
        try:
            parsed = urllib.parse.urlparse(self.path)
            self._handle_api_delete(parsed.path, urllib.parse.parse_qs(parsed.query))
        except Exception:
            logging.exception("Unhandled error in DELETE %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def _serve_static(self, path):
        clean = path.rstrip("/") or "/"
        rel_path = "index.html" if clean in ("/", "/admin", "/student", "/institute", "/login") else path.lstrip("/")
        safe_path = os.path.normpath(os.path.join(cfg.WEB_DIR, rel_path))
        if os.path.commonpath([cfg.WEB_DIR, safe_path]) != cfg.WEB_DIR or not os.path.isfile(safe_path):
            self.send_error(404, "File not found")
            return
        mime_type, _ = mimetypes.guess_type(safe_path)
        mime_type = mime_type or "application/octet-stream"
        with open(safe_path, "rb") as f:
            data = f.read()
        etag = f'"{hashlib.md5(data).hexdigest()[:16]}"'
        inm = (self.headers.get("If-None-Match") or "").strip()
        if inm == etag or inm == f"W/{etag}":
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "SAMEORIGIN")
            self.end_headers()
            return
        compressible = (
            mime_type.startswith("text/")
            or mime_type in ("application/javascript", "text/javascript", "application/json", "image/svg+xml")
        )
        use_gzip = compressible and len(data) > 1024 and "gzip" in (self.headers.get("Accept-Encoding") or "").lower()
        if use_gzip:
            data = gzip.compress(data, compresslevel=5)
        self.send_response(200)
        ct = f"{mime_type}; charset=utf-8" if mime_type.startswith("text/") or mime_type == "application/javascript" else mime_type
        self.send_header("Content-Type", ct)
        self.send_header("ETag", etag)
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        if rel_path.endswith((".html", ".css", ".js")):
            self.send_header("Cache-Control", "no-cache, must-revalidate")
        elif rel_path.endswith((".png", ".jpg", ".jpeg", ".webp", ".svg", ".woff", ".woff2", ".ico")):
            self.send_header("Cache-Control", "public, max-age=86400")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # ---------------- API GET ----------------
    def _handle_api_get(self, path, query):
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
            self._send_json(200, {"ok": True, "service": "digital-tech", "build_id": build_id, "commit_msg": commit_msg})
            return
        conn = db.get_db()
        try:
            cur = conn.cursor()

            if path == "/api/dev/overview":
                if not self._require_role(conn, "developer"):
                    return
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

                self._send_json(200, {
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
                return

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
                self._send_json(200, {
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
                    "lan_url": self._public_url(),
                })
                return

            if path == "/api/courses":
                courses = [r["name"] for r in cur.execute("SELECT name FROM courses ORDER BY name").fetchall()]
                self._send_json(200, {"courses": courses})
                return

            if path == "/api/public/next-reg-no":
                self._send_json(200, {"reg_no": db.generate_next_reg_no(cur)})
                return

            if path == "/api/subjects":
                if not self._require_role(conn, "admin", "student"):
                    return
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
                self._send_json(200, {"subjects": sorted(subjects), "counts": counts, "marks": marks_map, "categories": categories})
                return

            if path == "/api/dashboard":
                if not self._require_role(conn, "admin"):
                    return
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
                pub_url = self._public_url()
                settings["lan_url"] = pub_url
                settings["has_gemini_key"] = bool(keys["gemini_api_key"])
                settings["has_groq_key"] = bool(keys["groq_api_key"])
                courses_list = [r["name"] for r in cur.execute("SELECT name FROM courses ORDER BY name").fetchall()]
                self._send_json(200, {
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

            elif path == "/api/student/profile":
                sess = self._require_role(conn, "student")
                if not sess:
                    return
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
                self._send_json(200, {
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

            elif path.startswith("/api/students/") and path.endswith("/profile"):
                if not self._require_role(conn, "admin"):
                    return
                stu_id = _parse_int_id(path.split("/")[-2])
                if stu_id is None:
                    self._send_json(400, {"error": "Invalid student ID"})
                    return
                skip_photo = query.get("skip_photo", ["0"])[0] == "1"
                stu_cols = (
                    "id, student_name, father_name, mobile, course, batch, roll_no, reg_no, password, '' AS photo"
                    if skip_photo else "*"
                )
                stu = cur.execute(f"SELECT {stu_cols} FROM students WHERE id = ?", (stu_id,)).fetchone()
                if not stu:
                    self._send_json(404, {"error": "Student not found"})
                    return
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
                self._send_json(200, {"student": stu_dict, "results": results, "audit_logs": audit_logs})

            elif path == "/api/students/photos":
                if not self._require_role(conn, "admin"):
                    return
                raw_ids = query.get("ids", [""])[0].strip()
                id_list = []
                for part in raw_ids.split(","):
                    pid = _parse_int_id(part)
                    if pid is not None:
                        id_list.append(pid)
                id_list = id_list[:40]
                if not id_list:
                    self._send_json(200, {"photos": {}})
                    return
                placeholders = ",".join(["?"] * len(id_list))
                rows = cur.execute(
                    f"SELECT id, photo FROM students WHERE id IN ({placeholders})",
                    id_list,
                ).fetchall()
                photos = {str(r["id"]): (r["photo"] or "") for r in rows if r["photo"]}
                self._send_json(200, {"photos": photos})

            elif path == "/api/students/next-reg-no":
                if not self._require_role(conn, "admin"):
                    return
                self._send_json(200, {"reg_no": db.generate_next_reg_no(cur)})

            elif path == "/api/students/export":
                if not self._require_role(conn, "admin"):
                    return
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
                self.send_response(200)
                self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                self.send_header("Content-Disposition", 'attachment; filename="Digital_Tech_Students.xlsx"')
                self.send_header("Content-Length", str(len(xlsx_bytes)))
                self.end_headers()
                self.wfile.write(xlsx_bytes)

            elif path == "/api/students":
                if not self._require_role(conn, "admin"):
                    return
                compact = query.get("compact", ["0"])[0] == "1"
                pag_sql, pag_params = _pagination_clause(query)
                if compact:
                    rows = cur.execute(
                        f"SELECT id, student_name, reg_no, roll_no, course, batch FROM students ORDER BY id DESC{pag_sql}",
                        pag_params,
                    ).fetchall()
                    self._send_json(200, [dict(r) for r in rows])
                    return
                search = query.get("q", [""])[0].strip()
                include_photos = query.get("include_photos", ["1"])[0] != "0"
                select_cols = (
                    "s.*, CASE WHEN s.photo IS NOT NULL AND SUBSTR(s.photo, 1, 11) = 'data:image/' THEN 1 ELSE 0 END AS has_photo"
                    if include_photos
                    else "s.id, s.student_name, s.father_name, s.mobile, s.course, s.batch, s.roll_no, s.reg_no, s.password, '' AS photo, CASE WHEN s.photo IS NOT NULL AND SUBSTR(s.photo, 1, 11) = 'data:image/' THEN 1 ELSE 0 END AS has_photo"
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
                self._send_json(200, out)

            elif path == "/api/questions/export":
                if not self._require_role(conn, "admin"):
                    return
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
                self.send_response(200)
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", f'attachment; filename="{fname}"')
                self.send_header("Content-Length", str(len(csv_bytes)))
                self.end_headers()
                self.wfile.write(csv_bytes)

            elif path == "/api/questions":
                if not self._require_role(conn, "admin"):
                    return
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
                self._send_json(200, [dict(r) for r in rows])

            elif path == "/api/exam/questions":
                sess = self._require_role(conn, "admin", "student")
                if not sess:
                    return
                subject = query.get("subject", [""])[0].strip()
                issue = query.get("issue", ["0"])[0] == "1"
                settings = {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM settings").fetchall()}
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

                self._send_json(200, {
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

            elif path == "/api/results":
                sess = self._require_role(conn, "admin", "student")
                if not sess:
                    return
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
                self._send_json(200, [dict(r) for r in rows])

            elif path == "/api/results/export":
                if not self._require_role(conn, "admin"):
                    return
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
                self.send_response(200)
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="exam_results.csv"')
                self.send_header("Content-Length", str(len(csv_bytes)))
                self.end_headers()
                self.wfile.write(csv_bytes)

            elif path.startswith("/api/results/"):
                sess = self._require_role(conn, "admin", "student")
                if not sess:
                    return
                r_id = _parse_int_id(path.split("/")[-1])
                if r_id is None:
                    self._send_json(400, {"error": "Invalid result ID"})
                    return
                row = cur.execute("SELECT * FROM results WHERE id = ?", (r_id,)).fetchone()
                if not row:
                    self._send_json(404, {"error": "Result not found"})
                    return
                if sess["role"] == "student" and str(row["roll_no"] or "").strip() not in _student_result_keys(sess["user"]):
                    self._send_json(403, {"error": "Access denied"})
                    return
                data = dict(row)
                raw_ans = data.pop("answers_json", None)
                data["review"] = json.loads(raw_ans) if raw_ans else []
                self._send_json(200, data)

            elif path == "/api/settings":
                if not self._require_role(conn, "admin"):
                    return
                settings = {r["key"]: r["value"] for r in cur.execute("SELECT key, value FROM settings").fetchall()}
                settings.pop("dev_master_password_hash", None)
                keys = cfg.load_ai_keys()
                settings["lan_url"] = self._public_url()
                settings["has_gemini_key"] = bool(keys["gemini_api_key"])
                settings["has_groq_key"] = bool(keys["groq_api_key"])
                self._send_json(200, settings)

            elif path == "/api/ai/status":
                if not self._require_role(conn, "admin"):
                    return
                keys = cfg.load_ai_keys()
                self._send_json(200, {
                    "has_gemini_key": bool(keys["gemini_api_key"]),
                    "has_groq_key": bool(keys["groq_api_key"]),
                })

            elif path == "/api/ai/models":
                if not self._require_role(conn, "admin"):
                    return
                keys = cfg.load_ai_keys()
                refresh = query.get("refresh", ["0"])[0] == "1"
                models, source = ai_engine.fetch_live_groq_models(keys["groq_api_key"], force_refresh=refresh)
                self._send_json(200, {
                    "groq_models": models,
                    "source": source,
                    "has_gemini_key": bool(keys["gemini_api_key"]),
                    "has_groq_key": bool(keys["groq_api_key"]),
                })

            elif path == "/api/backup":
                if not self._require_role(conn, "admin"):
                    return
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
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Content-Disposition", 'attachment; filename="digital_tech_backup.json"')
                    self.send_header("Content-Length", str(len(raw)))
                    self.end_headers()
                    self.wfile.write(raw)
                    return
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                with open(cfg.DB_PATH, "rb") as f:
                    raw = f.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Disposition", 'attachment; filename="exam_backup.db"')
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            else:
                self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

    # ---------------- API POST ----------------
    def _handle_api_post(self, path):
        try:
            data = self._read_json()
        except json.JSONDecodeError:
            self._send_json(400, {"error": "Invalid JSON body"})
            return
        except ValueError as ve:
            self._send_json(413, {"error": str(ve)})
            return

        client_ip = self._client_ip()
        raw_ip = self.client_address[0]
        conn = db.get_db()
        try:
            cur = conn.cursor()

            if path == "/api/dev/login":
                if not db.check_rate_limit(f"dev:{client_ip}", max_attempts=6, window_sec=60):
                    self._send_json(429, {"error": "ERR_RATE_THROTTLE (0x0029): Runtime retry limit exceeded."})
                    return
                passkey = str(data.get("passkey", "")).strip()
                status = db.verify_dev_password(passkey)
                if status == "not_configured":
                    self._send_json(503, {"error": "ERR_ENV_BINDING_NULL (0x0053): Module runtime unavailable."})
                    return
                if status == "ok":
                    db.clear_rate_limit(f"dev:{client_ip}")
                    token = self._create_session(conn, "developer", {"username": "developer"})
                    db.log_activity(cur, "developer", "Developer", "DEV_LOGIN", "Vault", "Developer unlocked hidden panel", client_ip)
                    conn.commit()
                    self._send_json(200, {"ok": True, "token": token, "role": "developer"})
                else:
                    db.log_activity(cur, "system", "Unknown", "DEV_LOGIN_FAILED", "Vault", "Invalid developer passkey attempt", client_ip)
                    conn.commit()
                    self._send_json(401, {"error": "ERR_CHECKSUM_MISMATCH (0x0041): Unable to hydrate chunk state."})
                return

            elif path == "/api/dev/logout":
                tok = self._get_token() or str(data.get("token", "")).strip()
                if tok:
                    cur.execute("DELETE FROM sessions WHERE token = ? AND role = 'developer'", (tok,))
                    conn.commit()
                self._send_json(200, {"ok": True})
                return

            elif path == "/api/dev/admin-credentials":
                if not self._require_role(conn, "developer"):
                    return
                admin_id = data.get("id")
                new_user = str(data.get("username", "")).strip()
                new_pwd = str(data.get("password", "")).strip()
                if not new_user:
                    self._send_json(400, {"error": "Admin username is required."})
                    return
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
                self._send_json(200, {"ok": True})
                return

            elif path == "/api/admin/activity-ping":
                sess = self._require_role(conn, "admin")
                if not sess:
                    return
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
                self._send_json(200, {"ok": True})
                return

            elif path == "/api/login":
                if not db.check_rate_limit(client_ip, max_attempts=8, window_sec=60):
                    self._send_json(429, {"error": "Too many login attempts. Please wait 60 seconds."})
                    return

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
                    token = self._create_session(conn, "admin", {"username": user["username"]})
                    db.log_activity(cur, "admin", user["username"], "ADMIN_LOGIN", "Portal", "Admin signed in", client_ip)
                    conn.commit()
                    self._send_json(200, {"ok": True, "token": token, "role": "admin", "username": user["username"]})
                else:
                    db.log_activity(cur, "admin", username or "unknown", "ADMIN_LOGIN_FAILED", "Portal", "Invalid password", client_ip)
                    conn.commit()
                    self._send_json(401, {"error": "Invalid admin username or password"})

            elif path == "/api/student-login":
                if not db.check_rate_limit(client_ip, max_attempts=120):
                    self._send_json(429, {"error": "Too many login attempts. Please wait 60 seconds."})
                    return
                login_id = str(data.get("reg_no") or data.get("roll_no") or "").strip().upper()
                password = str(data.get("password", "")).strip()
                pwd_digits = re.sub(r"\D+", "", password)
                pin = str(data.get("exam_pin", "")).strip()
                pin_row = cur.execute("SELECT value FROM settings WHERE key = 'exam_pin'").fetchone()
                required_pin = pin_row["value"].strip() if pin_row else ""

                if required_pin and not secrets.compare_digest(required_pin, pin):
                    self._send_json(401, {"error": "Invalid Exam Access PIN"})
                    return
                if not login_id:
                    self._send_json(400, {"error": "Please enter your Reg No (1)."})
                    return

                stu = cur.execute("SELECT * FROM students WHERE UPPER(TRIM(reg_no)) = ?", (login_id,)).fetchone()
                if not stu:
                    self._send_json(404, {"error": f"No student registered with Reg No (1) '{login_id}'"})
                    return

                stu_mobile_digits = re.sub(r"\D+", "", str(stu["mobile"] or ""))
                stored_pwd = (stu["password"] or "").strip()
                matched = False
                if pwd_digits and stu_mobile_digits and secrets.compare_digest(stu_mobile_digits, pwd_digits):
                    matched = True
                elif stored_pwd and password and (db.verify_password(stored_pwd, password) or (pwd_digits and db.verify_password(stored_pwd, pwd_digits))):
                    matched = True
                if not matched:
                    self._send_json(401, {"error": "Invalid Reg No (1) or Mobile Number"})
                    return

                stu_dict = db.sanitize_student(stu)
                token = self._create_session(conn, "student", stu_dict)
                self._send_json(200, {"ok": True, "token": token, "role": "student", "student": stu_dict})

            elif path == "/api/student-register":
                if not db.check_rate_limit(client_ip, max_attempts=120):
                    self._send_json(429, {"error": "Too many attempts. Please wait 60 seconds."})
                    return
                name = str(data.get("student_name", "")).strip()
                father = str(data.get("father_name", "")).strip()
                mobile = str(data.get("mobile", "")).strip()
                course = str(data.get("course", "")).strip()
                batch = str(data.get("batch", "")).strip()
                roll_no = str(data.get("roll_no", "")).strip()
                mobile_digits = re.sub(r"\D+", "", mobile)
                photo = str(data.get("photo", "")).strip()
                pin = str(data.get("exam_pin", "")).strip()

                pin_row = cur.execute("SELECT value FROM settings WHERE key = 'exam_pin'").fetchone()
                required_pin = pin_row["value"].strip() if pin_row else ""
                if required_pin and not secrets.compare_digest(required_pin, pin):
                    self._send_json(401, {"error": "Invalid Exam Access PIN"})
                    return
                if len(photo) > 2_000_000:
                    self._send_json(400, {"error": "Photo is too large (max ~1.5 MB)."})
                    return
                if not all([name, father, mobile, course]):
                    self._send_json(400, {"error": "Please fill all required fields."})
                    return
                if len(mobile_digits) < 10:
                    self._send_json(400, {"error": "Please enter a valid 10-digit mobile number (used as your login password)."})
                    return
                if roll_no and cur.execute("SELECT id FROM students WHERE roll_no = ?", (roll_no,)).fetchone():
                    self._send_json(409, {"error": f"Reg No (2) '{roll_no}' is already registered."})
                    return

                reg_no = db.generate_next_reg_no(cur)
                cur.execute("INSERT OR IGNORE INTO courses (name) VALUES (?)", (course,))
                cur.execute(
                    "INSERT INTO students (student_name, father_name, mobile, course, batch, roll_no, reg_no, photo, password, password_plain) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '')",
                    (name, father, mobile, course, batch, roll_no, reg_no, photo, db.hash_password(mobile_digits)),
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
                    "has_password": True,
                }
                token = self._create_session(conn, "student", stu_dict)
                self._send_json(201, {"ok": True, "token": token, "role": "student", "student": stu_dict})

            elif path == "/api/courses":
                if not self._require_role(conn, "admin"):
                    return
                name = str(data.get("name", "")).strip()
                if not name:
                    self._send_json(400, {"error": "Course / class name is required."})
                    return
                cur.execute("INSERT OR IGNORE INTO courses (name) VALUES (?)", (name,))
                conn.commit()
                self._send_json(201, {"ok": True, "name": name})

            elif path == "/api/logout":
                tok = self._get_token()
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
                    self._evict_session_cache(tok)
                self._send_json(200, {"ok": True})

            elif path == "/api/subjects":
                sess = self._require_role(conn, "admin")
                if not sess:
                    return
                name = str(data.get("name", "")).strip()
                cat = str(data.get("category", "")).strip().lower()
                if cat not in ("", "computer", "academic", "gk", "other"):
                    cat = ""
                if not name:
                    self._send_json(400, {"error": "Subject name is required."})
                    return
                cur.execute("INSERT OR IGNORE INTO subjects (name, category) VALUES (?, ?)", (name, cat))
                if cat:
                    cur.execute("UPDATE subjects SET category = ? WHERE name = ?", (cat, name))
                db.log_activity(cur, "admin", sess["user"].get("username", "admin"), "SUBJECT_ADD", name, f"Stream: {cat or 'auto'}", client_ip)
                conn.commit()
                self._send_json(201, {"ok": True, "name": name, "category": cat})


            elif path == "/api/students":
                if not self._require_role(conn, "admin"):
                    return
                name = str(data.get("student_name", "")).strip()
                father = str(data.get("father_name", "")).strip()
                mobile = str(data.get("mobile", "")).strip()
                course = str(data.get("course", "")).strip()
                batch = str(data.get("batch", "")).strip()
                roll_no = str(data.get("roll_no", "")).strip()
                reg_no = str(data.get("reg_no", "")).strip().upper()
                photo = str(data.get("photo", "")).strip()
                mobile_digits = re.sub(r"\D+", "", mobile)
                if len(photo) > 2_000_000:
                    self._send_json(400, {"error": "Photo is too large (max ~1.5 MB)."})
                    return
                if not all([name, father, mobile, course]):
                    self._send_json(400, {"error": "Please fill all required fields."})
                    return
                if len(mobile_digits) < 10:
                    self._send_json(400, {"error": "Please enter a valid 10-digit mobile number (used as login password)."})
                    return
                if roll_no and cur.execute("SELECT id FROM students WHERE roll_no = ?", (roll_no,)).fetchone():
                    self._send_json(409, {"error": f"Reg No (2) '{roll_no}' already exists."})
                    return
                if not reg_no or cur.execute("SELECT id FROM students WHERE reg_no = ?", (reg_no,)).fetchone():
                    reg_no = db.generate_next_reg_no(cur)

                pwd_hash = db.hash_password(mobile_digits)
                cur.execute("INSERT OR IGNORE INTO courses (name) VALUES (?)", (course,))
                cur.execute(
                    "INSERT INTO students (student_name, father_name, mobile, course, batch, roll_no, reg_no, photo, password, password_plain) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '')",
                    (name, father, mobile, course, batch, roll_no, reg_no, photo, pwd_hash),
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
                    "has_password": bool(mobile_digits),
                    "edit_count": 0,
                }
                self._send_json(201, {"ok": True, "id": new_id, "reg_no": reg_no, "student": student_obj})

            elif path == "/api/students/bulk-delete":
                sess = self._require_role(conn, "admin")
                if not sess:
                    return
                raw_ids = data.get("ids") or []
                if not isinstance(raw_ids, list) or not raw_ids:
                    self._send_json(400, {"error": "No student IDs provided."})
                    return
                valid_ids = []
                for x in raw_ids:
                    sid = _parse_int_id(x)
                    if sid is not None and sid > 0:
                        valid_ids.append(sid)
                valid_ids = list(dict.fromkeys(valid_ids))
                if not valid_ids:
                    self._send_json(400, {"error": "No valid student IDs provided."})
                    return
                placeholders = ",".join("?" for _ in valid_ids)
                cur.execute(f"DELETE FROM students WHERE id IN ({placeholders})", valid_ids)
                deleted_count = cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else len(valid_ids)
                db.log_activity(cur, "admin", sess["user"].get("username", "admin"), "ADMIN_BULK_DELETE", "/api/students/bulk-delete", f"Deleted {deleted_count} student(s)", client_ip)
                conn.commit()
                self._send_json(200, {"ok": True, "deleted": deleted_count, "ids": valid_ids})

            elif path == "/api/questions/bulk":
                if not self._require_role(conn, "admin"):
                    return
                items = data.get("questions") or []
                if not isinstance(items, list) or not items:
                    self._send_json(400, {"error": "No questions provided."})
                    return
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
                self._send_json(201, {"ok": True, "inserted": inserted, "skipped": skipped})

            elif path == "/api/questions/bulk-delete":
                if not self._require_role(conn, "admin"):
                    return
                ids = [int(i) for i in (data.get("ids") or []) if str(i).isdigit()]
                if not ids:
                    self._send_json(400, {"error": "No question IDs selected."})
                    return
                deleted = 0
                for i in range(0, len(ids), 500):
                    chunk = ids[i : i + 500]
                    placeholders = ",".join("?" for _ in chunk)
                    cur.execute(f"DELETE FROM questions WHERE id IN ({placeholders})", chunk)
                    deleted += cur.rowcount
                conn.commit()
                self._send_json(200, {"ok": True, "deleted": deleted})

            elif path == "/api/questions":
                if not self._require_role(conn, "admin"):
                    return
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
                    self._send_json(400, {"error": "All question fields are required."})
                    return
                cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (subject,))
                cur.execute(
                    "INSERT INTO questions (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks),
                )
                q_id_new = cur.lastrowid
                conn.commit()
                self._send_json(201, {
                    "ok": True,
                    "id": q_id_new,
                    "question": {
                        "id": q_id_new, "subject": subject, "question": question,
                        "option_a": option_a, "option_b": option_b, "option_c": option_c, "option_d": option_d,
                        "correct_answer": correct_answer, "marks": marks,
                    },
                })

            elif path == "/api/questions/import":
                if not self._require_role(conn, "admin"):
                    return
                csv_text = str(data.get("csv_text", "")).strip()
                if not csv_text:
                    self._send_json(400, {"error": "CSV content is empty."})
                    return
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
                self._send_json(201, {"ok": True, "inserted": inserted, "skipped": skipped})

            elif path == "/api/ai-keys/reveal":
                if not self._require_role(conn, "admin"):
                    return
                username = str(data.get("username", "")).strip()
                password = str(data.get("password", "")).strip()
                key_type = str(data.get("key_type", "")).strip()
                user = cur.execute("SELECT password FROM admin WHERE username = ?", (username,)).fetchone()
                if not user or not db.verify_password(user["password"], password):
                    self._send_json(401, {"error": "Invalid admin username or password."})
                    return

                keys = cfg.load_ai_keys()
                val = keys.get("gemini_api_key" if key_type == "gemini" else "groq_api_key", "")
                if not val:
                    self._send_json(404, {"error": "No key configured."})
                    return
                self._send_json(200, {"key": val})

            elif path == "/api/ai/generate":
                if not self._require_role(conn, "admin"):
                    return

                keys = cfg.load_ai_keys()
                gem_key = keys["gemini_api_key"]
                groq_key = keys["groq_api_key"]
                provider = str(data.get("provider", "auto")).strip().lower()
                groq_model = str(data.get("groq_model", "qwen/qwen3.8-27b")).strip()
                subject = str(data.get("subject", "Computer Fundamentals")).strip()
                auto_count = bool(data.get("auto_count"))
                count = 35 if auto_count else _safe_int(data.get("count"), default=5, min_v=1, max_v=30)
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
                        self._send_json(400, {"error": "Groq API Key is not configured in Exam Settings."})
                        return
                    if effective_provider == "gemini" and not gem_key:
                        self._send_json(400, {"error": "Gemini API Key is not configured in Exam Settings."})
                        return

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
                    self._send_json(200, {"questions": questions, "provider_used": used_label})
                except ValueError as ve:
                    self._send_json(400, {"error": str(ve)})
                except urllib.error.HTTPError as e:
                    err_body = e.read().decode("utf-8", errors="ignore")
                    self._send_json(502, {"error": f"AI API Error ({e.code}): {err_body[:240]}"})
                except Exception as e:
                    self._send_json(500, {"error": f"AI Generation failed: {str(e)}"})

            elif path == "/api/exam/submit":
                sess = self._require_role(conn, "admin", "student")
                if not sess:
                    return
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
                    same_student_roll = bool(
                        att
                        and sess["role"] == "student"
                        and att["roll_no"]
                        and str(att["roll_no"]).strip() in _student_result_keys(sess["user"])
                    )
                    if not att or (not same_session and not same_student_roll):
                        self._send_json(400, {"error": "Invalid exam attempt."})
                        return
                    exam_cfg = {
                        r["key"]: r["value"]
                        for r in cur.execute("SELECT key, value FROM settings WHERE key IN ('exam_duration_minutes', 'pass_percentage', 'negative_marking')").fetchall()
                    }
                    if sess["role"] == "student":
                        dur_min = _safe_int(exam_cfg.get("exam_duration_minutes", 60), default=60, min_v=1, max_v=300)
                        try:
                            started_dt = datetime.strptime(str(att["started_at"]), "%Y-%m-%d %H:%M:%S")
                            if datetime.now() > started_dt + timedelta(minutes=dur_min, seconds=120):
                                self._send_json(400, {"error": "Exam time limit exceeded (submission window expired)."})
                                return
                        except (TypeError, ValueError):
                            pass
                    cur.execute("UPDATE exam_attempts SET submitted = 1 WHERE attempt_id = ? AND submitted = 0", (attempt_id,))
                    if cur.rowcount != 1:
                        self._send_json(409, {"error": "This exam attempt has already been submitted."})
                        return
                    subject = (att["subject"] or subject or "ALL").strip()
                    raw_question_ids = json.loads(att["question_ids_json"])
                elif sess["role"] == "student":
                    self._send_json(400, {"error": "Missing exam attempt token."})
                    return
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
                    self._send_json(400, {"error": "No questions in exam submission."})
                    return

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
                self._send_json(201, {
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


            else:
                self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

    # ---------------- API PUT ----------------
    def _handle_api_put(self, path):
        conn = db.get_db()
        client_ip = self._client_ip()
        try:

            if path == "/api/student/profile":
                if not self._require_role(conn, "student"):
                    return
                self._send_json(403, {"error": "Student profile and password edits are disabled. Please contact your Institute Admin."})
                return

            sess = self._require_role(conn, "admin")
            if not sess:
                return
            try:
                data = self._read_json()
            except json.JSONDecodeError:
                self._send_json(400, {"error": "Invalid JSON body"})
                return
            except ValueError as ve:
                self._send_json(413, {"error": str(ve)})
                return
            except Exception:
                self._send_json(400, {"error": "Invalid JSON body"})
                return
            cur = conn.cursor()

            if path.startswith("/api/students/"):
                student_id = _parse_int_id(path.split("/")[-1])
                if student_id is None:
                    self._send_json(400, {"error": "Invalid student ID"})
                    return
                name = str(data.get("student_name", "")).strip()
                father = str(data.get("father_name", "")).strip()
                mobile = str(data.get("mobile", "")).strip()
                course = str(data.get("course", "")).strip()
                batch = str(data.get("batch", "")).strip()
                roll_no = str(data.get("roll_no", "")).strip()
                reg_no = str(data.get("reg_no", "")).strip().upper()
                photo = str(data.get("photo", "")).strip()
                mobile_digits = re.sub(r"\D+", "", mobile)
                if len(photo) > 2_000_000:
                    self._send_json(400, {"error": "Photo is too large (max ~1.5 MB)."})
                    return
                if not all([name, father, mobile, course]):
                    self._send_json(400, {"error": "Please fill all required fields."})
                    return
                if len(mobile_digits) < 10:
                    self._send_json(400, {"error": "Please enter a valid 10-digit mobile number (used as login password)."})
                    return
                if roll_no and cur.execute("SELECT id FROM students WHERE roll_no = ? AND id != ?", (roll_no, student_id)).fetchone():
                    self._send_json(409, {"error": f"Reg No (2) '{roll_no}' already belongs to another student."})
                    return
                existing_row = cur.execute("SELECT reg_no, photo FROM students WHERE id = ?", (student_id,)).fetchone()
                if photo == "__KEEP__":
                    photo = (existing_row["photo"] or "") if existing_row else ""
                if not reg_no:
                    reg_no = (existing_row["reg_no"] or "").strip() if existing_row else ""
                if not reg_no:
                    reg_no = db.generate_next_reg_no(cur)
                elif cur.execute("SELECT id FROM students WHERE reg_no = ? AND id != ?", (reg_no, student_id)).fetchone():
                    self._send_json(409, {"error": f"Reg No (1) '{reg_no}' already belongs to another student."})
                    return
                cur.execute("INSERT OR IGNORE INTO courses (name) VALUES (?)", (course,))
                cur.execute(
                    "UPDATE students SET student_name=?, father_name=?, mobile=?, course=?, batch=?, roll_no=?, reg_no=?, photo=?, password=?, password_plain='' WHERE id=?",
                    (name, father, mobile, course, batch, roll_no, reg_no, photo, db.hash_password(mobile_digits), student_id),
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
                    "has_password": True, "edit_count": 0,
                }
                if updated_row:
                    sd["edit_count"] = int(updated_row["edit_count"] or 0)
                self._send_json(200, {"ok": True, "reg_no": reg_no, "student": sd})

            elif path == "/api/subjects":
                old_name = str(data.get("old_name", "")).strip()
                new_name = str(data.get("new_name", "")).strip()
                has_cat = "category" in data
                cat = str(data.get("category", "")).strip().lower() if has_cat else None
                if cat is not None and cat not in ("", "computer", "academic", "gk", "other"):
                    cat = ""
                if not old_name or not new_name:
                    self._send_json(400, {"error": "Both old_name and new_name are required."})
                    return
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
                self._send_json(200, {"ok": True, "name": new_name, "category": cat if cat is not None else ""})

            elif path.startswith("/api/questions/"):
                q_id = _parse_int_id(path.split("/")[-1])
                if q_id is None:
                    self._send_json(400, {"error": "Invalid question ID"})
                    return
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
                    self._send_json(400, {"error": "All question fields are required."})
                    return
                cur.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (subject,))
                cur.execute(
                    "UPDATE questions SET subject=?, question=?, option_a=?, option_b=?, option_c=?, option_d=?, correct_answer=?, marks=? WHERE id=?",
                    (subject, question, option_a, option_b, option_c, option_d, correct_answer, marks, q_id),
                )
                conn.commit()
                self._send_json(200, {
                    "ok": True,
                    "question": {
                        "id": q_id, "subject": subject, "question": question,
                        "option_a": option_a, "option_b": option_b, "option_c": option_c, "option_d": option_d,
                        "correct_answer": correct_answer, "marks": marks,
                    },
                })

            elif path == "/api/settings":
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
                        self._send_json(401, {"error": "Admin username and current password are required to change API keys or admin password."})
                        return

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
                    self._send_json(400, {"error": "Invalid numeric value in exam settings."})
                    return
                if "institute_logo" in data and len(str(data["institute_logo"])) > 2_000_000:
                    self._send_json(400, {"error": "Logo image is too large (max ~1.5 MB)."})
                    return
                if "auth_signature" in data and len(str(data["auth_signature"])) > 2_000_000:
                    self._send_json(400, {"error": "Signature image is too large (max ~1.5 MB)."})
                    return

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
                        self._send_json(503, {"error": "Cannot save AI keys on a read-only filesystem. Please set GEMINI_API_KEY / GROQ_API_KEY in your hosting environment variables."})
                        return

                if new_password:
                    cur.execute("UPDATE admin SET password = ?, password_plain = '' WHERE username = ?", (db.hash_password(new_password), sess["user"]["username"]))
                db.log_activity(cur, "admin", sess["user"].get("username", "admin"), "SETTINGS_UPDATE", "Settings", "Updated institute/exam settings" + (" + admin password" if new_password else ""), client_ip)
                conn.commit()
                self._send_json(200, {"ok": True})

            else:
                self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

    # ---------------- API DELETE ----------------
    def _handle_api_delete(self, path, query=None):
        query = query or {}
        conn = db.get_db()
        client_ip = self._client_ip()
        try:
            if path.startswith("/api/dev/"):
                if not self._require_role(conn, "developer"):
                    return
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
                    self._send_json(200, {"ok": True})
                    return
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
                    self._send_json(200, {"ok": True})
                    return
                self._send_json(404, {"error": "Endpoint not found"})
                return

            sess = self._require_role(conn, "admin")
            if not sess:
                return
            cur = conn.cursor()
            db.log_activity(cur, "admin", sess["user"].get("username", "admin"), "ADMIN_DELETE", path, str(dict(query))[:120], client_ip)
            if path == "/api/courses":
                course_name = query.get("name", [""])[0].strip()
                if not course_name:
                    self._send_json(400, {"error": "Course name is required."})
                    return
                cur.execute("DELETE FROM courses WHERE name = ?", (course_name,))
            elif path == "/api/subjects":
                subj_name = query.get("name", [""])[0].strip()
                delete_q = query.get("delete_questions", ["0"])[0] == "1"
                if not subj_name:
                    self._send_json(400, {"error": "Subject name is required."})
                    return
                cur.execute("DELETE FROM subjects WHERE name = ?", (subj_name,))
                if delete_q:
                    cur.execute("DELETE FROM questions WHERE subject = ?", (subj_name,))
            elif path.startswith("/api/students/"):
                sid = _parse_int_id(path.split("/")[-1])
                if sid is None:
                    self._send_json(400, {"error": "Invalid student ID"})
                    return
                cur.execute("DELETE FROM students WHERE id = ?", (sid,))
            elif path.startswith("/api/questions/"):
                qid = _parse_int_id(path.split("/")[-1])
                if qid is None:
                    self._send_json(400, {"error": "Invalid question ID"})
                    return
                cur.execute("DELETE FROM questions WHERE id = ?", (qid,))
            elif path.startswith("/api/results/"):
                rid = _parse_int_id(path.split("/")[-1])
                if rid is None:
                    self._send_json(400, {"error": "Invalid result ID"})
                    return
                cur.execute("DELETE FROM results WHERE id = ?", (rid,))
            else:
                self._send_json(404, {"error": "Endpoint not found"})
                return
            conn.commit()
            self._send_json(200, {"ok": True})
        finally:
            conn.close()


class ReuseAddrThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_http_server():
    db.init_db()
    srv = None
    ports = [cfg.PORT] if os.environ.get("PORT") else range(cfg.PORT, cfg.PORT + 11)
    for candidate_port in ports:
        try:
            srv = ReuseAddrThreadingHTTPServer((cfg.HOST, candidate_port), AppHandler)
            cfg.ACTIVE_PORT = candidate_port
            break
        except OSError:
            continue
    if srv is None:
        raise RuntimeError(f"Could not bind to port {cfg.PORT}")
    return srv


def run_server(open_browser=True):
    server = start_http_server()
    local_url = f"http://127.0.0.1:{cfg.ACTIVE_PORT}"
    lan_url = f"http://{cfg.get_lan_ip()}:{cfg.ACTIVE_PORT}"
    print(f"Local URL : {local_url}")
    print(f"LAN URL   : {lan_url}")
    print("Press Ctrl+C to stop.")
    if open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(local_url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.server_close()
