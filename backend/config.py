import json
import os
import socket
import ssl
import sys

if getattr(sys, "frozen", False):
    BUNDLE_DIR = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(sys.executable)))
    DATA_DIR = os.path.join(
        os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA") or os.path.expanduser("~"),
        "EduExamSuite",
    )
else:
    BUNDLE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    DATA_DIR = BUNDLE_DIR

BASE_DIR = BUNDLE_DIR
DB_PATH = os.environ.get("DB_PATH") or os.path.join(DATA_DIR, "database", "exam.db")
AI_KEYS_PATH = os.path.join(DATA_DIR, "config", "ai_keys.json")
WEB_DIR = os.path.join(BUNDLE_DIR, "web")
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
    except OSError:
        # Serverless hosts (e.g. Vercel) have a read-only filesystem; keys come from env vars there.
        pass


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"
