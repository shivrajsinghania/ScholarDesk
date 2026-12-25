import json
import os
import socket
import ssl

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load_dotenv_files():
    """Load local .env / .env.local files into os.environ without overriding existing env vars."""
    for fname in (".env", ".env.local"):
        fpath = os.path.join(BASE_DIR, fname)
        if not os.path.isfile(fpath):
            continue
        try:
            with open(fpath, "r", encoding="utf-8-sig") as f:
                for raw_line in f:
                    line = raw_line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    if line.startswith("export "):
                        line = line[7:].strip()
                    key, val = line.split("=", 1)
                    key = key.strip()
                    val = val.strip()
                    if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
                        val = val[1:-1]
                    if key and key not in os.environ:
                        os.environ[key] = val
        except Exception:
            pass


_load_dotenv_files()

DATA_DIR = BASE_DIR
DB_PATH = os.environ.get("DB_PATH") or os.path.join(DATA_DIR, "database", "exam.db")
AI_KEYS_PATH = os.path.join(DATA_DIR, "config", "ai_keys.json")
WEB_DIR = os.path.join(BASE_DIR, "web")
HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "5000"))
ACTIVE_PORT = PORT
IS_CLOUD_ENV = bool(os.environ.get("PORT") or os.environ.get("HEADLESS") or os.environ.get("VERCEL"))

DEFAULT_INSTITUTE_NAME = "DIGITAL TECH"
DEFAULT_SOFTWARE_TITLE = "DIGITAL TECH"
DEFAULT_CERT_PREFIX = "CERT-2026"
USER_AGENT = "DigitalTechPortal/1.0"

DEFAULT_SUBJECTS = [
    "Computer Fundamentals",
    "MS Word",
    "MS Excel",
    "MS PowerPoint",
    "Internet",
    "Python",
    "HTML",
    "CSS",
    "JavaScript",
    "Tally Prime",
]

DEFAULT_COURSES = [
    "Class 9",
    "Class 10",
    "Class 11",
    "Class 12",
    "Foundation",
    "Competitive / SSC",
    "DCA",
    "ADCA",
    "MDCA",
    "Python",
    "Tally Prime",
    "Web Development",
]

VERIFIED_GROQ_MODELS = [
    {"id": "qwen/qwen3.8-27b", "label": "Qwen 3.8 27B (Default • Free Tier)"},
    {"id": "openai/gpt-oss-120b", "label": "GPT-OSS 120B (High Quality • Free Tier)"},
    {"id": "openai/gpt-oss-20b", "label": "GPT-OSS 20B (Ultra-Fast • Free Tier)"},
]


def get_ssl_context():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


def load_ai_keys():
    env_gem = os.environ.get("GEMINI_API_KEY", "").strip()
    env_groq = os.environ.get("GROQ_API_KEY", "").strip()
    if not os.path.isfile(AI_KEYS_PATH):
        return {"gemini_api_key": env_gem, "groq_api_key": env_groq}
    try:
        with open(AI_KEYS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        return {
            "gemini_api_key": str(data.get("gemini_api_key", "")).strip() or env_gem,
            "groq_api_key": str(data.get("groq_api_key", "")).strip() or env_groq,
        }
    except Exception:
        return {"gemini_api_key": env_gem, "groq_api_key": env_groq}


def save_ai_keys(keys):
    try:
        os.makedirs(os.path.dirname(AI_KEYS_PATH), exist_ok=True)
        with open(AI_KEYS_PATH, "w", encoding="utf-8") as f:
            json.dump(keys, f, indent=2)
        return True
    except OSError:
        # Serverless hosts (e.g. Vercel) have a read-only filesystem; keys come from env vars there.
        return False


import time as _time

_LAN_IP_CACHE = {"ip": None, "ts": 0.0}


def get_lan_ip():
    now = _time.monotonic()
    if _LAN_IP_CACHE["ip"] and (now - _LAN_IP_CACHE["ts"]) < 60.0:
        return _LAN_IP_CACHE["ip"]
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.25)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
    except Exception:
        ip = "127.0.0.1"
    _LAN_IP_CACHE["ip"] = ip
    _LAN_IP_CACHE["ts"] = now
    return ip
