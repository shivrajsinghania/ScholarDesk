import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import backend.db as db
from backend.handler import AppHandler


class handler(AppHandler):
    """Vercel Serverless Python entrypoint wrapping Digital Tech's AppHandler."""

    def _ensure_ready(self):
        db.init_db()

    def do_GET(self):
        try:
            self._ensure_ready()
        except Exception as exc:
            self._send_json(500, {"error": f"Database init failed: {exc}"})
            return
        super().do_GET()

    def do_POST(self):
        try:
            self._ensure_ready()
        except Exception as exc:
            self._send_json(500, {"error": f"Database init failed: {exc}"})
            return
        super().do_POST()

    def do_PUT(self):
        try:
            self._ensure_ready()
        except Exception as exc:
            self._send_json(500, {"error": f"Database init failed: {exc}"})
            return
        super().do_PUT()

    def do_DELETE(self):
        try:
            self._ensure_ready()
        except Exception as exc:
            self._send_json(500, {"error": f"Database init failed: {exc}"})
            return
        super().do_DELETE()
