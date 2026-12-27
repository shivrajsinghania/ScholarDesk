"""HTTP request handler and thin API router for Digital Tech MCQ."""

import gzip
import http.server
import json
import logging
import os
import threading
import urllib.parse
import webbrowser

import backend.config as cfg
import backend.db as db
from backend.routes import (
    auth as auth_routes,
    exams as exam_routes,
    results_settings as results_settings_routes,
    students as student_routes,
    subjects_questions as sq_routes,
)
from backend.routes.helpers import (
    _safe_int,
    create_session,
    evict_session_cache,
    get_session,
    serve_static_file,
)


_CLIENT_DISCONNECT_ERRORS = (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)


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
        return create_session(conn, role, user_dict)

    def _get_token(self):
        auth = self.headers.get("Authorization", "")
        return auth[7:].strip() if auth.startswith("Bearer ") else ""

    def _evict_session_cache(self, token):
        evict_session_cache(token)

    def _get_session(self, conn):
        return get_session(conn, self._get_token())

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
        try:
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
        except _CLIENT_DISCONNECT_ERRORS:
            return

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
        except _CLIENT_DISCONNECT_ERRORS:
            return
        except Exception:
            logging.exception("Unhandled error in GET %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def do_POST(self):
        try:
            self._handle_api_post(urllib.parse.urlparse(self.path).path)
        except _CLIENT_DISCONNECT_ERRORS:
            return
        except Exception:
            logging.exception("Unhandled error in POST %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def do_PUT(self):
        try:
            self._handle_api_put(urllib.parse.urlparse(self.path).path)
        except _CLIENT_DISCONNECT_ERRORS:
            return
        except Exception:
            logging.exception("Unhandled error in PUT %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def do_DELETE(self):
        try:
            parsed = urllib.parse.urlparse(self.path)
            self._handle_api_delete(parsed.path, urllib.parse.parse_qs(parsed.query))
        except _CLIENT_DISCONNECT_ERRORS:
            return
        except Exception:
            logging.exception("Unhandled error in DELETE %s", self.path)
            self._send_json(500, {"error": "Internal server error"})

    def _serve_static(self, path):
        serve_static_file(self, path)

    def _handle_api_get(self, path, query):
        if auth_routes.handle_health(self, path):
            return
        conn = db.get_db()
        try:
            cur = conn.cursor()
            for mod in (auth_routes, sq_routes, student_routes, exam_routes, results_settings_routes):
                if mod.handle_get(self, path, query, conn, cur):
                    return
            self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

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
            for mod in (auth_routes, sq_routes, student_routes, exam_routes):
                if mod.handle_post(self, path, data, conn, cur, client_ip, raw_ip):
                    return
            self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

    def _handle_api_put(self, path):
        conn = db.get_db()
        client_ip = self._client_ip()
        try:
            if student_routes.handle_put_student_self(self, path, conn):
                return
            sess = self._require_role(conn, "admin")
            if not sess:
                return
            try:
                data = self._read_json()
            except ValueError as ve:
                self._send_json(413, {"error": str(ve)})
                return
            except Exception:
                self._send_json(400, {"error": "Invalid JSON body"})
                return
            cur = conn.cursor()
            for mod in (student_routes, sq_routes, results_settings_routes):
                if mod.handle_put(self, path, data, conn, cur, client_ip, sess):
                    return
            self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

    def _handle_api_delete(self, path, query=None):
        query = query or {}
        conn = db.get_db()
        client_ip = self._client_ip()
        try:
            cur = conn.cursor()
            if auth_routes.handle_delete(self, path, query, conn, cur, client_ip):
                return
            sess = self._require_role(conn, "admin")
            if not sess:
                return
            for mod in (sq_routes, student_routes, results_settings_routes):
                if mod.handle_delete(self, path, query, conn, cur, client_ip):
                    return
            self._send_json(404, {"error": "Endpoint not found"})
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
