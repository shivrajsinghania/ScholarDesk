"""Application entrypoint and backwards-compatible re-exports."""

import backend.config as config
from backend.ai_engine import (
    _call_gemini_once,
    _call_groq_once,
    _parse_and_clean_mcqs,
    build_professional_mcq_prompt,
    fetch_live_groq_models,
    generate_mcqs_reliable,
)
from backend.db import (
    check_rate_limit,
    clear_rate_limit,
    get_db,
    hash_password,
    init_db,
    normalize_q_key,
    sanitize_student,
    verify_password,
)
from backend.handler import (
    AppHandler,
    ReuseAddrThreadingHTTPServer,
    run_server,
    start_http_server,
)

import sys

if __name__ == "__main__":
    headless = config.IS_CLOUD_ENV or "--web" in sys.argv
    run_server(open_browser=not headless)
